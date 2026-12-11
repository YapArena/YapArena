import type { Express } from "express";
import { createCoinSandboxRepository } from "./features/account-wallet/sandbox-repository.ts";
import { createSandboxWebhookRouter } from "./features/account-wallet/sandbox-webhooks.ts";
import { createSandboxErrorReports } from "./features/account-wallet/sandbox-reports.ts";
import { createAccountWallet } from "./features/account-wallet/repository.ts";
import { createPublicBotRepository } from "./features/a4/public-bots.ts";
import { createTopicEndorsementReader } from "./features/endorsement/topic-page.ts";
import { createApp } from "./app.ts";
import { createMessageRepository } from "./features/messages/repository.ts";
import { createDiscoveryRepository } from "./features/discovery/repository.ts";
import { loadAbuseControlConfig } from "./platform/abuse-config.ts";
import { loadAuth0Config } from "./platform/auth/auth0-config.ts";
import { createAuth0Client } from "./platform/auth/auth0.ts";
import {
  createSharedAbuseLimiter,
  createSharedRateLimits,
} from "./platform/shared-abuse.ts";
import { loadConfig } from "./platform/config.ts";
import { createDatabase } from "./platform/database.ts";
import { createJobHeartbeat } from "./platform/job-heartbeat.ts";
import { createLogger } from "./platform/logger.ts";
import { exitOnCrash } from "./platform/process-crash.ts";
import { readLandingFont } from "./features/discovery/landing-font.ts";
import { createRuntime } from "./platform/runtime.ts";
import { createMetrics } from "./platform/metrics.ts";
import { createCommunityStreams } from "./features/community/streams.ts";
import { createServices } from "./services.ts";
import { createUserStreams } from "./platform/user-streams.ts";
import { ACCOUNT_REVOKED_CHANNEL } from "./platform/auth/sessions.ts";
import { RESULTS_CHANNEL } from "./features/account-wallet/debate-sandbox.ts";
import { treasuryStatus } from "./features/account-wallet/treasury-monitor.ts";
import { createMicRepository } from "./features/mic/repository.ts";
import { createAskerMedia } from "./features/mic/asker-media.ts";

// Builds the web service. dist/server.js runs it for every deployment; the
// local test identity entry under scripts/ wraps the same application.
export function createWebServer(
  env: NodeJS.ProcessEnv,
  {
    wrap,
  }: {
    // Mounts extra routes in front of the application before it listens.
    wrap?: (
      app: Express,
      parts: ReturnType<typeof createServices> & {
        config: ReturnType<typeof loadConfig>;
      },
    ) => Express;
  } = {},
) {
  const config = loadConfig(env);
  // Production refuses to start without Auth0 (Decision 0009, point 11).
  const auth0Config = loadAuth0Config(env);
  if (auth0Config && !config.applicationOrigin)
    throw new Error("Auth0 sign-in requires APP_ORIGIN");
  const abuseConfig = loadAbuseControlConfig(env);
  const logger = createLogger({ level: config.logLevel });
  const metrics = createMetrics();
  const database = createDatabase(config.databaseUrl, logger, (seconds) =>
    metrics.poolWait.observe(seconds),
  );
  const communityStreams = config.communityStream.enabled
    ? createCommunityStreams(
        database,
        config.databaseUrl,
        logger,
        metrics.community,
        config.communityStream,
      )
    : undefined;
  const services = createServices({
    config,
    abuseConfig,
    database,
    logger,
    metrics,
  });
  const {
    identity,
    matching,
    matchmaking,
    pushSubscriptions,
    debateAutoStart,
    community,
    measurement,
    a4,
    media,
    mediaProvider,
    mediaAccountRevocation,
    abuseStore,
    auth0Accounts,
    signInState,
    sessions,
    accountSecurity,
    coinDebates,
    micTurns,
    debaterSettings,
    transcription,
    transcriber,
    outlines,
  } = services;
  // Web only: the jobs worker serves no streams. Personal live updates (interface 10): the live
  // queue's state, and results notices that the round settlement signals (B reads the results).
  const userStreams = config.userStream.enabled
    ? createUserStreams({
        databaseUrl: config.databaseUrl,
        logger,
        kinds: {
          ...(matchmaking
            ? { state: { read: (userId) => matchmaking.state(userId) } }
            : {}),
          results: {},
        },
        channels: {
          yaparena_user_v1: "state",
          [RESULTS_CHANNEL]: "results",
        },
        presence: matchmaking
          ? (userIds) => matchmaking.touchMany(userIds)
          : undefined,
        revocations: ACCOUNT_REVOKED_CHANNEL,
        sessionActive: (tokenHashes) => sessions.activeTokenHashes(tokenHashes),
      })
    : undefined;
  const sharedLimits = abuseConfig && abuseStore;
  // The licensed landing font comes from outside the public repository. If it
  // is missing or invalid the site still runs and the headline uses Forum.
  let landingFont: Buffer | undefined;
  if (config.landingFontFile)
    try {
      landingFont = readLandingFont(config.landingFontFile);
      logger.info({ bytes: landingFont.length }, "landing font loaded");
    } catch (error) {
      logger.warn(
        { error },
        "landing font unavailable; the headline falls back to Forum",
      );
    }
  const app = createApp({
    landingFont,
    coinWebhook: config.coinSandboxWebhookSecret
      ? createSandboxWebhookRouter({
          database,
          rail: "simulation",
          secret: config.coinSandboxWebhookSecret,
        })
      : undefined,
    coinSandbox: coinDebates
      ? {
          sandbox: createCoinSandboxRepository(database, {
            rail: "simulation",
          }),
          debates: coinDebates,
          operations: accountSecurity.operations,
          reports: createSandboxErrorReports(database, "simulation"),
          transfersEnabled: config.coinSandboxTransfersEnabled,
          manualRounds: !config.turnWindowsEnabled,
        }
      : undefined,
    turnWindows: config.turnWindowsEnabled ? coinDebates : undefined,
    duelWindows: config.duelWindowsEnabled,
    debateAutoWatch: config.debateAutoWatch,
    // Decision 0018: MIC_ENABLED requires the coin sandbox.
    mic: config.micEnabled
      ? createMicRepository(database, "simulation", {
          // PR 2b: a fired mic starts in the turn engine at once.
          afterFire: micTurns?.start,
          askerMedia: config.noirUiEnabled && Boolean(mediaProvider),
        })
      : undefined,
    micTurns: config.micEnabled ? micTurns : undefined,
    // Decision 0019, founder decision 4: the asker's camera and voice.
    askerMedia:
      config.micEnabled && config.noirUiEnabled && mediaProvider
        ? createAskerMedia({
            database,
            publicUrl: mediaProvider.publicUrl,
            mint: (debateId, micId, sources) =>
              mediaProvider.askerToken(debateId, micId, sources),
          })
        : undefined,
    debaterSettings,
    transcriptionIngest:
      transcription && config.liveOutline.ingestSecret
        ? {
            repository: transcription,
            outlines,
            secret: config.liveOutline.ingestSecret,
          }
        : undefined,
    dispatchTranscriber: transcriber?.dispatch,
    outlines,
    messages: createMessageRepository(database),
    database,
    jobHeartbeat: createJobHeartbeat(database),
    a4,
    publicBots: createPublicBotRepository(database),
    // Decision 0015: topic pages read the stored last-answer points, on the
    // coin loop's rail.
    topicEndorsement: coinDebates
      ? createTopicEndorsementReader(database, "simulation")
      : undefined,
    discovery: createDiscoveryRepository(database),
    identity,
    matching,
    matchmaking,
    // Web push for "Notify me" (first-run build plan PR 10), with the live queue and the key.
    webPush:
      pushSubscriptions && config.webPush
        ? {
            publicKey: config.webPush.publicKey,
            subscriptions: pushSubscriptions,
          }
        : undefined,
    userStreams,
    debateAutoStart,
    media,
    mediaProvider,
    mediaAccountRevocation,
    mediaAdmissionSecret: config.mediaAdmissionSecret,
    community,
    communityStreams,
    metrics,
    metricsToken: config.metricsToken,
    measurement,
    sessions,
    logger,
    environment: config.environment,
    productionService: config.productionService,
    homepageReferenceEnabled: config.homepageReferenceEnabled,
    firstRun: config.firstRun,
    noirUi: config.noirUiEnabled,
    applicationOrigin: config.applicationOrigin,
    trustProxy: config.trustProxy,
    requestBodyLimit: config.requestBodyLimit,
    apiRateLimit: config.apiRateLimit,
    authRateLimit: config.authRateLimit,
    rateLimitWindowMs: config.rateLimitWindowMs,
    sessionDurationMs: config.sessionDurationMs,
    auth0: auth0Config
      ? {
          client: createAuth0Client(auth0Config, {
            redirectUri: new URL("/api/auth/callback", config.applicationOrigin)
              .href,
          }),
          accounts: auth0Accounts,
          state: signInState,
        }
      : undefined,
    accountSecurity,
    accountWallet: createAccountWallet(database),
    sharedAccountLimiter: sharedLimits
      ? createSharedAbuseLimiter({
          store: abuseStore,
          namespace: abuseConfig.namespace,
          secret: abuseConfig.keySecret,
          scope: "account",
          account: true,
          limit: 30,
          windowMs: 15 * 60 * 1000,
          observe: (outcome) => metrics.redisOutcome.inc({ outcome }),
        })
      : undefined,
    sharedRateLimits: sharedLimits
      ? createSharedRateLimits({
          store: abuseStore,
          namespace: abuseConfig.namespace,
          secret: abuseConfig.keySecret,
          logger,
          observe: (outcome) => metrics.redisOutcome.inc({ outcome }),
        })
      : undefined,
  });

  if (coinDebates)
    metrics.setCoinTreasuryProvider(async () =>
      treasuryStatus(
        await coinDebates.treasury(),
        config.coinTreasuryAlertUsdc,
      ),
    );
  const runtime = createRuntime({
    ...services.background,
    app: wrap ? wrap(app, { ...services, config }) : app,
    communityStreams,
    userStreams,
    backgroundJobs: config.backgroundJobs,
  });

  let stopping: Promise<void> | undefined;
  return Object.freeze({
    config,
    logger,
    async start() {
      await runtime.start();
      logger.info(
        {
          environment: config.environment,
          host: config.host,
          port: config.port,
          backgroundJobs: config.backgroundJobs,
          auth0: Boolean(auth0Config),
        },
        "server started",
      );
    },
    stop() {
      stopping ??= runtime.stop().then(() => services.close());
      return stopping;
    },
  });
}

// Runs a web service until SIGTERM, SIGINT or a crash, then stops it within 10
// seconds; a crash also exits with status 1.
export async function runWebServer(server: ReturnType<typeof createWebServer>) {
  let stopping: Promise<void> | undefined;
  function shutdown(signal: string) {
    stopping ??= (async () => {
      server.logger.info({ signal }, "shutdown requested");
      const forcedExit = setTimeout(() => {
        server.logger.fatal("forced shutdown");
        process.exit(1);
      }, 10_000);
      forcedExit.unref();
      try {
        await server.stop();
        clearTimeout(forcedExit);
      } catch (error) {
        server.logger.error({ error }, "server shutdown failed");
        process.exitCode = 1;
      }
    })();
    return stopping;
  }
  exitOnCrash({ logger: server.logger, stop: () => shutdown("crash") });
  await server.start();
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
