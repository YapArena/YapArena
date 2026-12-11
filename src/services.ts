import type { Pool } from "pg";
import { createA4Repository } from "./features/a4/repository.ts";
import { createCoinDebateSandbox } from "./features/account-wallet/debate-sandbox.ts";
import { createEndorsementRecorder } from "./features/endorsement/recorder.ts";
import {
  createLiveDebateMonitor,
  createTreasuryMonitor,
} from "./features/account-wallet/treasury-monitor.ts";
import { createIdentityRepository } from "./features/identity/repository.ts";
import { createMatchingRepository } from "./features/matching/repository.ts";
import { createMatchmaking } from "./features/matching/matchmaking.ts";
import {
  createPushDelivery,
  createPushSubscriptions,
} from "./features/matching/push.ts";
import { createWebPush } from "./platform/web-push.ts";
import { createMediaRepository } from "./features/media/repository.ts";
import { createMicTurns } from "./features/mic/turns.ts";
import { createMicFunds } from "./features/mic/funds.ts";
import { createMediaProvider, debateRoom } from "./features/media/provider.ts";
import { AgentDispatchClient } from "livekit-server-sdk";
import { createDebaterSettings } from "./features/transcription/debater-settings.ts";
import { createTranscriberDispatcher } from "./features/transcription/dispatch.ts";
import { createTranscriptionRepository } from "./features/transcription/repository.ts";
import { createOutlineRepository } from "./features/outline/repository.ts";
import { createMediaOperations } from "./features/media/operations.ts";
import { createMediaAccountRevocation } from "./features/media/account-revocation.ts";
import { createDebateAutoStart } from "./features/media/auto-start.ts";
import { createDebateStart } from "./features/media/debate-start.ts";
import { createReplayJobs } from "./features/media/replay-jobs.ts";
import { createCommunityRepository } from "./features/community/repository.ts";
import { createMeasurementRepository } from "./features/measurement/repository.ts";
import { createSessionRepository } from "./platform/auth/sessions.ts";
import type { AbuseControlConfig } from "./platform/abuse-config.ts";
import { createAuth0Accounts } from "./platform/auth/auth0-accounts.ts";
import { createSignInState } from "./platform/auth/sign-in-state.ts";
import { createAccountOperationRepository } from "./platform/auth/account-operations.ts";
import { createRedisAbuseStore } from "./platform/shared-abuse.ts";
import type { loadConfig } from "./platform/config.ts";
import type { createLogger } from "./platform/logger.ts";
import type { createMetrics } from "./platform/metrics.ts";
import { verifyDatabaseState } from "./platform/migrations.ts";
import { createJobHeartbeat } from "./platform/job-heartbeat.ts";
import { createRuntime } from "./platform/runtime.ts";

type ServiceOptions = {
  config: ReturnType<typeof loadConfig>;
  abuseConfig?: AbuseControlConfig;
  database: Pool;
  logger: ReturnType<typeof createLogger>;
  metrics: ReturnType<typeof createMetrics>;
};

// Builds the repositories, providers and background jobs shared by the web
// server and the background worker, so both processes run identical jobs.
export function createServices({
  config,
  abuseConfig,
  database,
  logger,
  metrics,
}: ServiceOptions) {
  const identity = createIdentityRepository(database);
  // Decision 0012: with the live outline on, debaters set a language and consent first.
  const requireDebaterSettings = config.liveOutline.enabled;
  const matching = createMatchingRepository(database, {
    requireDebaterSettings,
  });
  // Web push for "Notify me" (first-run build plan PR 10): sent by the process that runs the
  // background jobs, only with the live queue, whose reminder step queues the deliveries.
  const webPush =
    config.matchmaking.enabled && config.webPush?.sender
      ? createWebPush({
          publicKey: config.webPush.publicKey,
          privateKey: config.webPush.sender.privateKey,
          subject: config.webPush.sender.subject,
        })
      : undefined;
  const matchmaking = config.matchmaking.enabled
    ? createMatchmaking(database, {
        liveDebateCapacity: config.matchmaking.liveDebateCapacity,
        // With media configured, players check camera and microphone before queueing.
        requireDeviceCheck: Boolean(config.media),
        requireDebaterSettings,
        webPush: Boolean(webPush),
      })
    : undefined;
  const pushDelivery = webPush
    ? createPushDelivery({ database, push: webPush, logger })
    : undefined;
  // Web saves browsers' subscriptions whenever it has the public key.
  const pushSubscriptions =
    config.matchmaking.enabled && config.webPush
      ? createPushSubscriptions(database)
      : undefined;
  const community = createCommunityRepository(database);
  const measurement = createMeasurementRepository(database);
  const a4 = createA4Repository(database, config.a4Mode, config.a4Funding);
  const media = config.media
    ? createMediaRepository(
        database,
        {
          enabled: config.replayPackaging.enabled,
          allowedRooms: config.media.replayEdgeRooms,
        },
        // Decision 0018: each debate keeps the switch it started with.
        { micEnabled: config.micEnabled },
      )
    : undefined;
  const replayJobs = config.replayPackaging.enabled
    ? createReplayJobs(database)
    : undefined;
  const baseMediaProvider = config.media
    ? createMediaProvider(
        config.media,
        replayJobs
          ? (key) => replayJobs.ready(key.split("/")[1]!, key)
          : undefined,
        {
          turnMetadata: config.liveOutline.enabled,
          // Decision 0019, founder decision 4: with both switches on, a
          // debate records the seam and its asker gets a camera and a voice.
          // Set NOIR_UI_ENABLED on the jobs worker too, which starts
          // matchmade debates.
          seamRecording: config.noirUiEnabled && config.micEnabled,
        },
      )
    : undefined;
  // Decision 0012: live transcription. The settings exist whenever the live
  // outline is enabled; dispatch also needs LiveKit (required by config).
  const debaterSettings = config.liveOutline.enabled
    ? createDebaterSettings(database)
    : undefined;
  const transcription =
    config.liveOutline.enabled && config.media
      ? createTranscriptionRepository(database)
      : undefined;
  const outlines = transcription
    ? createOutlineRepository(database)
    : undefined;
  const transcriber =
    transcription && config.media
      ? createTranscriberDispatcher({
          repository: transcription,
          client: new AgentDispatchClient(
            config.media.livekitUrl,
            config.media.livekitKey,
            config.media.livekitSecret,
            { requestTimeout: 5 },
          ),
          agentName: config.liveOutline.agentName,
          roomName: debateRoom,
          logger,
        })
      : undefined;
  const mediaOperations =
    media && baseMediaProvider
      ? createMediaOperations({
          database,
          media,
          provider: baseMediaProvider,
          logger,
          count: (kind) => metrics.mediaControl.inc({ kind }),
        })
      : undefined;
  const mediaProvider = mediaOperations?.provider;
  const mediaAccountRevocation = mediaProvider
    ? createMediaAccountRevocation(database, {
        supportsTokenRevocation: mediaProvider.supportsTokenRevocation,
        mintSpeakerToken: (debateId, suffix, side) =>
          mediaProvider.token(debateId, suffix, true, side),
        removeSpeaker: (debateId, identity) =>
          mediaProvider.removeSpeaker(debateId, identity),
        timeoutMs: 6000,
        observe: ({ result, seconds }) => {
          metrics.mediaControl.inc({ kind: `speaker_revocation_${result}` });
          metrics.authLatency.observe({ phase: "speaker_revocation" }, seconds);
        },
      })
    : undefined;
  // Automatic start replaces the operator start for matchmade debates (Decision 0011).
  const debateAutoStart =
    matchmaking && media && mediaProvider
      ? createDebateAutoStart({
          database,
          startDebate: createDebateStart({
            media,
            provider: mediaProvider,
            matching,
            // Decision 0012: automatic starts dispatch the transcriber too.
            dispatchTranscriber: transcriber?.dispatch,
          }),
          logger,
        })
      : undefined;
  const matchmakingJobs = matchmaking
    ? {
        async sweep() {
          const results = await Promise.allSettled([
            matchmaking.sweep(),
            debateAutoStart?.sweep(),
          ]);
          const failed = results.find((result) => result.status === "rejected");
          if (failed) throw failed.reason;
        },
        pruneExpired: () => matchmaking.pruneExpired(),
      }
    : undefined;
  const abuseStore = abuseConfig
    ? createRedisAbuseStore({
        url: abuseConfig.redisUrl,
        observe: (outcome, seconds) => {
          metrics.redisOutcome.inc({ outcome });
          metrics.redisLatency.observe(seconds);
        },
      })
    : undefined;
  // Decision 0009: requests never call Auth0. Only the web service holds the
  // Auth0 client; mapping, linking and sign-in state need just the database.
  const auth0Accounts = createAuth0Accounts(database);
  const signInState = createSignInState(database);
  const sessions = createSessionRepository(database);
  const accountSecurity = {
    operations: createAccountOperationRepository(database),
  };
  const coinDebates = config.coinSandboxEnabled
    ? createCoinDebateSandbox(database, "simulation", {
        turnWindows: config.turnWindowsEnabled,
        duelWindows: config.duelWindowsEnabled,
        logger,
      })
    : undefined;
  // Decision 0018, PR 2b: the mic in the turn engine. Built whenever the
  // clock and the coin loop exist, not only while MIC_ENABLED, so a debate
  // that started with the mic keeps running it after the switch flips off.
  const micTurns =
    media && coinDebates
      ? createMicTurns({
          database,
          media,
          voidTurnWindow: (debateId, turnNumber, reason) =>
            coinDebates.voidTurnWindow(debateId, turnNumber, reason),
          onTurn: mediaProvider
            ? (debateId) => mediaProvider.setTurn(debateId, null)
            : undefined,
          // PR 3: keep-the-asker-on refunds and the end of a debate.
          funds: createMicFunds({ database, rail: "simulation", logger }),
          logger,
        })
      : undefined;
  // Decision 0015: the endorsement points, on the same rail as the coin loop.
  const endorsement = config.coinSandboxEnabled
    ? createEndorsementRecorder(database, "simulation")
    : undefined;

  return Object.freeze({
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
    // Everything createRuntime needs except the web-only app and community
    // streams, and the per-process background-jobs switch.
    background: {
      a4,
      coinDebates,
      endorsement,
      coinTreasury: coinDebates
        ? coinMonitor(coinDebates, config.coinTreasuryAlertUsdc, logger)
        : undefined,
      transcription:
        transcription && transcriber && outlines
          ? {
              // Warm-up dispatch, then freeze windows past their cutoff and
              // keep the frozen outline as final when no cleanup came.
              tick: async () => {
                await transcriber.tick();
                await outlines.freezeDue();
                await outlines.finalizeDue();
              },
              pruneExpired: () => transcription.pruneExpired(),
            }
          : undefined,
      database,
      sessions,
      accountSecurityCleanup: async () => {
        await Promise.all([
          accountSecurity.operations.deleteExpired(),
          signInState.deleteExpired(),
        ]);
      },
      mediaAccountRevocation,
      identity,
      matching,
      matchmaking: matchmakingJobs,
      webPush: pushDelivery,
      community,
      measurement,
      media,
      mediaProvider,
      mediaOperations,
      micTurns,
      logger,
      config,
      verifyDatabase: () =>
        verifyDatabaseState(
          database,
          new URL("../migrations", import.meta.url),
        ),
      heartbeat: createJobHeartbeat(database),
    },
    close() {
      abuseStore?.close();
    },
  });
}

// The worker's once-a-minute Yap Coins check: low treasuries (founder D1)
// and debates stuck in live past their maximum duration.
function coinMonitor(
  coinDebates: ReturnType<typeof createCoinDebateSandbox>,
  thresholdUsdc: number,
  logger: { warn(details: object, message: string): void },
) {
  const treasury = createTreasuryMonitor({
    read: () => coinDebates.treasury(),
    thresholdUsdc,
    logger,
  });
  const live = createLiveDebateMonitor({
    read: () => coinDebates.overdueLive(),
    logger,
  });
  return Object.freeze({
    async check() {
      await Promise.all([treasury.check(), live.check()]);
    },
  });
}

// The dedicated worker runs every background job regardless of
// RUN_BACKGROUND_JOBS; it never listens for HTTP or starts community streams.
export function createBackgroundWorker({
  config,
  database,
  logger,
  metrics,
  ...runtimeOptions
}: ServiceOptions &
  Partial<
    Pick<
      Parameters<typeof createRuntime>[0],
      "verifyDatabase" | "setIntervalFn" | "clearIntervalFn"
    >
  >) {
  // The jobs worker needs no sign-in or Redis settings (Decision 0009,
  // point 11): it never serves a request.
  const services = createServices({ config, database, logger, metrics });
  const runtime = createRuntime({ ...services.background, ...runtimeOptions });
  return Object.freeze({
    start: runtime.start,
    async stop() {
      await runtime.stop();
      services.close();
    },
  });
}
