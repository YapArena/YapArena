import { createA4Router } from "./features/a4/router.ts";
import type { createPublicBotRepository } from "./features/a4/public-bots.ts";
import type { createA4Repository } from "./features/a4/repository.ts";
import cookieParser from "cookie-parser";
import express from "express";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import type { ErrorRequestHandler, Request } from "express";
import type { Pool } from "pg";
import type { Logger } from "pino";
import type { createMessageRepository } from "./features/messages/repository.ts";
import type { createDiscoveryRepository } from "./features/discovery/repository.ts";
import type { createIdentityRepository } from "./features/identity/repository.ts";
import type { createMatchingRepository } from "./features/matching/repository.ts";
import type { createMatchmaking } from "./features/matching/matchmaking.ts";
import type { PushSubscriptions } from "./features/matching/push.ts";
import type { SseResponse } from "./platform/sse.ts";
import { createMediaTelemetry } from "./features/media/telemetry.ts";
import type { createMediaRepository } from "./features/media/repository.ts";
import type { createMediaProvider } from "./features/media/provider.ts";
import { createRecordingTemplateRouter } from "./features/media/recording-template.ts";
import type { createCommunityRepository } from "./features/community/repository.ts";
import type { createCommunityStreams } from "./features/community/streams.ts";
import type { createMeasurementRepository } from "./features/measurement/repository.ts";
import type { createSessionRepository } from "./platform/auth/sessions.ts";
import type { AccountOperations } from "./platform/auth/account-operations.ts";
import type { RequestHandler } from "express";
import type { createAccountWallet } from "./features/account-wallet/repository.ts";
import type { createMediaAccountRevocation } from "./features/media/account-revocation.ts";
import { createCoinSandboxRouter } from "./features/account-wallet/sandbox-router.ts";
import { createTurnWindowRouter } from "./features/account-wallet/window-router.ts";
import { createMicRouter } from "./features/mic/router.ts";
import { createDebaterSettingsRouter } from "./features/transcription/settings-router.ts";
import { createTranscriptionIngestRouter } from "./features/transcription/ingest-router.ts";
import {
  createOutlineFlagRouter,
  createOutlineRouter,
} from "./features/outline/router.ts";
import { createEmailAuthSecurity } from "./platform/auth/browser-security.ts";
import { SessionUnavailableError } from "./platform/auth/sessions.ts";

import { createMessageRouter } from "./features/messages/router.ts";
import {
  createDiscoveryRouter,
  createPageSender,
} from "./features/discovery/router.ts";
import { createIdentityRouter } from "./features/identity/router.ts";
import { createMatchingRouter } from "./features/matching/router.ts";
import {
  createMatchmakingRouter,
  createPublicMatchmakingRouter,
} from "./features/matching/matchmaking-router.ts";
import { createCommunityRouter } from "./features/community/router.ts";
import {
  createMeasurementRouter,
  createProductActionRecorder,
} from "./features/measurement/router.ts";
import {
  createMediaRouter,
  createMediaWebhookRouter,
} from "./features/media/router.ts";
import { renderNotFound, renderUnavailable } from "./features/discovery/web.ts";
import { assetRevision } from "./features/discovery/assets.ts";
import {
  LANDING_FONT_PATH,
  serveLandingFont,
} from "./features/discovery/landing-font.ts";
import {
  createAuthRouter,
  createRequireAuthentication,
  createSessionCheck,
  type Auth0SignIn,
} from "./platform/auth/router.ts";
import { pingDatabase } from "./platform/database.ts";
import { heartbeatStaleSeconds } from "./platform/job-heartbeat.ts";
import { createHttpLogger } from "./platform/logger.ts";
import {
  createMetrics,
  createMetricsAuthorization,
} from "./platform/metrics.ts";
import type { SharedRateLimits } from "./platform/shared-abuse.ts";
import { SharedReadCapacityError } from "./platform/shared-read.ts";
import {
  createViewerAdmission,
  mediaDeliveryLane,
} from "./platform/viewer-admission.ts";
import {
  createApiRateLimiter,
  createCsrfOriginProtection,
} from "./platform/security.ts";
import { createSearchIndexing } from "./platform/search-indexing.ts";

// A browser asking for a page, not a script or API client asking for JSON.
const wantsPage = (request: Request) =>
  Boolean(request.headers?.accept?.includes("text/html")) &&
  !request.path.startsWith("/api/");

// The status of an error the client caused, such as a body parser's refusal
// of a body that is too large (413) or in an unsupported charset (415).
function clientErrorStatus(error: unknown) {
  if (
    typeof error !== "object" ||
    error === null ||
    !("status" in error) ||
    !("expose" in error)
  )
    return undefined;
  const { status, expose } = error;
  return expose === true &&
    typeof status === "number" &&
    status >= 400 &&
    status < 500
    ? status
    : undefined;
}

export const handleError: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  _next,
) => {
  void _next;
  if (error instanceof SharedReadCapacityError)
    return response
      .set("Retry-After", "1")
      .status(503)
      .json({ error: "public media temporarily busy; retry shortly" });
  if (error instanceof SessionUnavailableError)
    return response
      .set("Cache-Control", "no-store")
      .status(401)
      .json({ error: "authentication required" });

  if (error instanceof SyntaxError) {
    return response.status(400).json({
      error: "request body contains invalid JSON",
    });
  }

  // YA-13: a client's mistake is answered as one, not logged as a failure.
  const clientStatus = clientErrorStatus(error);
  if (clientStatus)
    return response.status(clientStatus).json({
      error:
        clientStatus === 413
          ? "request body is too large"
          : "request was not accepted",
    });

  request.log.error({ error }, "unhandled request error");

  if (wantsPage(request)) {
    return response
      .status(500)
      .type("html")
      .send(
        renderUnavailable(request.method === "GET" ? request.originalUrl : "/"),
      );
  }

  return response.status(500).json({
    error: "internal server error",
  });
};

export function createApp({
  messages,
  database,
  jobHeartbeat,
  a4,
  discovery,
  identity,
  matching,
  matchmaking,
  webPush,
  userStreams,
  debateAutoStart,
  media,
  mediaProvider,
  mediaAccountRevocation,
  mediaAdmissionSecret,
  community,
  communityStreams,
  measurement,
  sessions,
  logger,
  environment = "development",
  productionService = false,
  homepageReferenceEnabled = false,
  firstRun = { welcome: false, tips: false },
  noirUi = false,
  landingFont,
  publicBots,
  topicEndorsement,
  metrics = createMetrics(),
  metricsToken,
  applicationOrigin,
  trustProxy = false,
  requestBodyLimit = "10kb",
  apiRateLimit = 300,
  coinNetworkLimit = 600,
  authRateLimit = 10,
  rateLimitWindowMs = 15 * 60 * 1_000,
  sessionDurationMs = 7 * 24 * 60 * 60 * 1_000,
  auth0,
  accountSecurity,
  coinSandbox,
  coinWebhook,
  turnWindows,
  duelWindows = false,
  debateAutoWatch = false,
  mic,
  micTurns,
  askerMedia,
  debaterSettings,
  transcriptionIngest,
  dispatchTranscriber,
  outlines,
  sharedAccountLimiter,
  sharedRateLimits,
  accountWallet,
}: {
  messages: ReturnType<typeof createMessageRepository>;
  // Readiness pings this pool. Without it the service reports not ready.
  database?: Pick<Pool, "query">;
  // Mounts /ready/jobs, which reports whether the jobs worker is beating.
  jobHeartbeat?: { age(): Promise<number | null> };
  a4?: ReturnType<typeof createA4Repository>;
  discovery?: ReturnType<typeof createDiscoveryRepository>;
  identity?: ReturnType<typeof createIdentityRepository>;
  matching?: ReturnType<typeof createMatchingRepository>;
  // Live topic queue (Decision 0011); present only when MATCHMAKING_ENABLED=true.
  matchmaking?: ReturnType<typeof createMatchmaking>;
  // Web push for "Notify me" (first-run build plan PR 10): the VAPID public key the debate page
  // hands to browsers, and the store for the subscriptions they save. Absent, push is off.
  webPush?: { publicKey: string; subscriptions: PushSubscriptions };
  debateAutoStart?: { tryStart(debateId: string): Promise<boolean> };
  // Personal live updates at /api/me/stream (interface 10); absent, clients poll.
  userStreams?: {
    subscribe(userId: string, response: SseResponse): void;
  };
  media?: ReturnType<typeof createMediaRepository>;
  mediaProvider?: ReturnType<typeof createMediaProvider>;
  mediaAccountRevocation?: ReturnType<typeof createMediaAccountRevocation>;
  mediaAdmissionSecret?: string;
  community?: ReturnType<typeof createCommunityRepository>;
  communityStreams?: Pick<
    ReturnType<typeof createCommunityStreams>,
    "subscribe"
  >;
  measurement?: ReturnType<typeof createMeasurementRepository>;
  sessions: ReturnType<typeof createSessionRepository>;
  logger: Logger;
  environment?: string;
  // PRODUCTION_SERVICE=true: the one deployment search engines may index.
  productionService?: boolean;
  homepageReferenceEnabled?: boolean;
  // The first-run guide's switches (FIRST_RUN_WELCOME_ENABLED, FIRST_RUN_TIPS_ENABLED).
  firstRun?: { welcome: boolean; tips: boolean };
  // The Noir identity's switch (NOIR_UI_ENABLED, Decision 0019).
  noirUi?: boolean;
  // The licensed landing headline font, read from LANDING_FONT_FILE at startup.
  landingFont?: Buffer;
  publicBots?: ReturnType<typeof createPublicBotRepository>;
  // Decision 0015: the topic page's last-answer figure, with Yap Coins on.
  topicEndorsement?: Parameters<
    typeof createDiscoveryRouter
  >[0]["topicEndorsement"];
  metrics?: ReturnType<typeof createMetrics>;
  metricsToken?: string;
  applicationOrigin?: string;
  trustProxy?: number | false;
  requestBodyLimit?: string;
  apiRateLimit?: number;
  /** Yap Coins requests per minute from one connection. */
  coinNetworkLimit?: number;
  authRateLimit?: number;
  rateLimitWindowMs?: number;
  sessionDurationMs?: number;
  // Auth0 sign-in (Decision 0009). Without it, sign-in is unavailable; local
  // tests sign in through the test identity entry under scripts/.
  auth0?: Auth0SignIn;
  // Sensitive operations confirmed by a fresh sign-in (Decision 0009,
  // point 8).
  accountSecurity?: { operations: AccountOperations };
  sharedAccountLimiter?: RequestHandler;
  // Backs the general, auth and account-security API limiters with the shared
  // Redis abuse store.
  sharedRateLimits?: SharedRateLimits;
  accountWallet?: ReturnType<typeof createAccountWallet>;
  coinSandbox?: Pick<
    Parameters<typeof createCoinSandboxRouter>[0],
    | "sandbox"
    | "debates"
    | "operations"
    | "reports"
    | "transfersEnabled"
    | "manualRounds"
  >;
  coinWebhook?: RequestHandler;
  // Decision 0012: public turn-window timing, mounted only when enabled.
  turnWindows?: Parameters<typeof createTurnWindowRouter>[0];
  // Decision 0017: new live windows settle by forecast duels; debate pages
  // explain their results that way.
  duelWindows?: boolean;
  // Founder, 2026-11-25: debate pages start watching as they open.
  debateAutoWatch?: boolean;
  // Decision 0018: borrow the microphone, mounted only when MIC_ENABLED.
  mic?: Parameters<typeof createMicRouter>[0]["mic"];
  // Decision 0018, PR 2b: the asker's own turn controls, with the media clock.
  micTurns?: Parameters<typeof createMicRouter>[0]["turns"];
  // Decision 0019, founder decision 4: the asker's camera and voice, only
  // with NOIR_UI_ENABLED.
  askerMedia?: Parameters<typeof createMicRouter>[0]["asker"];
  // Decision 0012: live transcription, mounted only when enabled.
  debaterSettings?: Parameters<typeof createDebaterSettingsRouter>[0];
  transcriptionIngest?: Parameters<typeof createTranscriptionIngestRouter>[0];
  dispatchTranscriber?: (debateId: string) => Promise<unknown>;
  outlines?: Parameters<typeof createOutlineRouter>[0];
}) {
  const app = express();
  const mediaUrl = mediaProvider ? new URL(mediaProvider.publicUrl) : undefined;
  const mediaHttpOrigin = mediaUrl
    ? `${mediaUrl.protocol === "wss:" ? "https:" : "http:"}//${mediaUrl.host}`
    : undefined;

  app.disable("x-powered-by");
  if (measurement)
    metrics.setProductSummaryProvider(() => measurement.summary());
  app.set("trust proxy", trustProxy);
  app.use(createHttpLogger(logger));
  app.use(metrics.middleware);
  app.use(
    mediaProvider
      ? helmet({
          contentSecurityPolicy: {
            directives: {
              "connect-src": [
                "'self'",
                mediaUrl!.origin,
                mediaHttpOrigin!,
                ...(mediaProvider.playbackOrigins ?? [
                  mediaProvider.playbackOrigin,
                ]),
              ],
              "worker-src": ["'self'", "blob:"],
              "media-src": [
                "'self'",
                "blob:",
                ...(mediaProvider.playbackOrigins ?? [
                  mediaProvider.playbackOrigin,
                ]),
              ],
              "upgrade-insecure-requests":
                environment === "production" ? [] : null,
            },
          },
        })
      : helmet(),
  );
  if (auth0)
    app.use(
      createEmailAuthSecurity(
        environment,
        mediaProvider
          ? {
              connect: [
                mediaUrl!.origin,
                mediaHttpOrigin!,
                ...(mediaProvider.playbackOrigins ?? [
                  mediaProvider.playbackOrigin,
                ]),
              ],
              playback: [
                ...(mediaProvider.playbackOrigins ?? [
                  mediaProvider.playbackOrigin,
                ]),
              ],
            }
          : undefined,
      ),
    );
  // Before every route and limiter, so 404s, 429s and errors carry the header.
  app.use(createSearchIndexing({ productionService, applicationOrigin }));
  // The transcriber agent's private ingest has its own per-debate limit.
  const internalIngest = (request: Request) =>
    request.path.startsWith("/api/internal/transcription/");
  const streamRead = (request: Request) =>
    request.method === "GET" &&
    /^\/api\/community\/events\/[^/]+\/stream$/.test(request.path);
  // LiveKit's webhooks come from a few addresses that every room event shares,
  // so they have their own limit below that counts only unverified requests.
  const mediaWebhook = (request: Request) =>
    Boolean(media && mediaProvider) && request.path === "/api/media/webhook";
  // A debate page reads the viewer's Yap Coins every turn and each answer is
  // two writes, so Yap Coins have their own budget below (per connection, then
  // per account) instead of this one. Simulated deposit webhooks keep this one.
  const coinRoute = (request: Request) =>
    Boolean(coinSandbox) &&
    request.path.startsWith("/api/coin-sandbox/") &&
    !request.path.startsWith("/api/coin-sandbox/webhook");
  app.use(
    createViewerAdmission({
      secret: mediaAdmissionSecret,
      secure: environment === "production",
      refused: (reason) =>
        metrics.mediaControl.inc({ kind: `admission_${reason}` }),
    }),
  );
  app.use(
    createApiRateLimiter({
      windowMs: rateLimitWindowMs,
      limit: apiRateLimit,
      // Live community reads are viewer-admission delivery lanes (YA-17).
      skip: (request) =>
        streamRead(request) ||
        internalIngest(request) ||
        mediaWebhook(request) ||
        coinRoute(request) ||
        Boolean(mediaDeliveryLane(request)),
      shared: sharedRateLimits?.("api", "open"),
    }),
  );
  if (media && mediaProvider) {
    app.use(
      "/api/media/webhook",
      createApiRateLimiter({
        windowMs: rateLimitWindowMs,
        limit: apiRateLimit,
        uncountedWhen: (_request, response) =>
          response.locals.webhookVerified === true,
        shared: sharedRateLimits?.("media-webhook", "open"),
      }),
      express.raw({ type: "application/webhook+json", limit: "256kb" }),
      createMediaWebhookRouter({
        media,
        provider: mediaProvider,
        accountRevocation: mediaAccountRevocation,
      }),
    );
  }
  if (coinWebhook) app.use("/api/coin-sandbox/webhook", coinWebhook);
  if (transcriptionIngest)
    app.use(
      "/api/internal/transcription",
      express.raw({ type: "application/json", limit: "32kb" }),
      createTranscriptionIngestRouter(transcriptionIngest),
    );
  app.use(express.json({ limit: requestBodyLimit }));
  app.use(cookieParser());
  // cookie-parser turns "j:"-prefixed values into objects. No cookie here is
  // JSON, so drop them rather than hand session code a non-string (YA-13).
  app.use((request, _response, next) => {
    const cookies: Record<string, unknown> = request.cookies ?? {};
    for (const [name, value] of Object.entries(cookies))
      if (typeof value !== "string") delete cookies[name];
    next();
  });
  app.use(createCsrfOriginProtection({ environment, applicationOrigin }));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.get("/ready", async (_request, response) => {
    try {
      if (!database) throw new Error("database is not configured");
      await pingDatabase(database);
      return response.json({ status: "ready" });
    } catch (error) {
      _request.log.error({ error }, "readiness check failed");

      return response.status(503).json({ status: "not ready" });
    }
  });

  // For the uptime alert on the jobs worker. Kept apart from /ready, the web
  // health check, so a stopped worker never takes web out of service. Like
  // /ready it is public and says only whether jobs run.
  if (jobHeartbeat)
    app.get("/ready/jobs", async (request, response) => {
      response.set("Cache-Control", "no-store");
      try {
        const age = await jobHeartbeat.age();
        const ageSeconds = age === null ? null : Math.max(0, Math.round(age));
        if (ageSeconds !== null && ageSeconds <= heartbeatStaleSeconds)
          return response.json({ status: "ok", ageSeconds });
        return response.status(503).json({ status: "stale", ageSeconds });
      } catch (error) {
        request.log.error({ error }, "jobs heartbeat check failed");
        return response.status(503).json({ status: "unknown" });
      }
    });

  app.get(
    "/metrics",
    createMetricsAuthorization({ token: metricsToken, environment }),
    metrics.handler,
  );

  const origin = (applicationOrigin ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );
  const pageFlags = {
    emailFirst: true,
    matchmakingEnabled: Boolean(matchmaking && identity),
    firstRunWelcome: firstRun.welcome,
    firstRunTips: firstRun.tips,
    noir: noirUi,
  };
  const recordProductAction = measurement
    ? createProductActionRecorder({ measurement, environment })
    : undefined;

  // Decision 0016: the page LiveKit egress records, with its own policy. Its
  // script and style come from /assets, which discovery serves.
  if (mediaProvider)
    app.use(
      createRecordingTemplateRouter({
        connectSources: mediaProvider.recordingConnectSources ?? [],
      }),
    );
  if (discovery) {
    app.get("/sw.js", (_request, response) => {
      response
        .set("Cache-Control", "no-cache")
        .sendFile(fileURLToPath(new URL("../public/sw.js", import.meta.url)));
    });
    const assetRoot = fileURLToPath(new URL("../public", import.meta.url));
    // Browsers request /favicon.ico from the root even without a link to it.
    app.get("/favicon.ico", (_request, response) => {
      response
        .set("Cache-Control", "public, max-age=86400")
        .sendFile("icons/favicon.ico", { root: assetRoot });
    });
    const assets = express.static(assetRoot, { maxAge: 0 });
    // Only the current revision is immutable: a stale ?v= from another
    // deploy must not pin this build's content under an old URL.
    const versionedAssets = express.static(assetRoot, {
      maxAge: "1y",
      immutable: true,
    });
    // Shared ESM chunks are imported without ?v=; their names carry an esbuild
    // content hash, so a changed chunk always gets a new URL.
    const hashedChunk = /^\/chunks\/[\w-]+-[A-Z2-7]{8}\.js$/;
    // The licensed font is not in the public repository; when the deployment
    // supplies it, serve it at the URL the landing page already uses.
    if (landingFont) app.get(LANDING_FONT_PATH, serveLandingFont(landingFont));
    app.use("/assets", (request, response, next) =>
      (request.query.v === assetRevision && request.path !== "/offline.html") ||
      hashedChunk.test(request.path)
        ? versionedAssets(request, response, next)
        : assets(request, response, next),
    );
    app.use(
      createDiscoveryRouter({
        discovery,
        publicBots,
        topicEndorsement,
        homepageReferenceEnabled:
          homepageReferenceEnabled && environment !== "production",
        a4Enabled: a4?.mode !== undefined && a4.mode !== "disabled",
        mediaEnabled: Boolean(media && mediaProvider && matching && identity),
        applicationOrigin: applicationOrigin ?? "http://localhost:3000",
        ...pageFlags,
        // The staging seed's synthetic debates on the Noir home: never on the
        // production service (Decision 0019).
        syntheticDebates: !productionService,
        signedIn: createSessionCheck({ sessions, environment }),
        liveOutline: outlines
          ? { snapshot: (id: string) => outlines.snapshot(id) }
          : undefined,
        pushKey: matchmaking ? webPush?.publicKey : undefined,
        endorsementBar: Boolean(turnWindows),
        micEnabled: Boolean(mic),
        duelWindowsEnabled: duelWindows,
        autoWatch: debateAutoWatch,
      }),
    );
  }

  app.use(
    "/api/auth",
    createAuthRouter({
      sessions,
      environment,
      applicationOrigin,
      sessionDurationMs,
      authRateLimit,
      rateLimitWindowMs,
      auth0,
      operations: accountSecurity?.operations,
      sharedRateLimits,
      recordAuth: (event, seconds, phase = "journey") => {
        metrics.authJourney.inc({ event });
        if (seconds !== undefined)
          metrics.authLatency.observe({ phase }, seconds);
      },
    }),
  );
  if (coinSandbox)
    app.use(
      "/api/coin-sandbox",
      // Enough for a household or office answering every turn together; each
      // account also has its own limit inside the router.
      createApiRateLimiter({
        windowMs: 60_000,
        limit: coinNetworkLimit,
        shared: sharedRateLimits?.("coin-network", "open"),
      }),
      createRequireAuthentication({ sessions, environment }),
      createCoinSandboxRouter({
        ...coinSandbox,
        environment,
        applicationOrigin: applicationOrigin ?? "http://localhost:3000",
        sharedWriteLimiter: sharedAccountLimiter,
        sharedRateLimits,
      }),
    );
  if (turnWindows) app.use(createTurnWindowRouter(turnWindows));
  if (mic)
    app.use(
      createMicRouter({
        mic,
        turns: micTurns,
        asker: askerMedia,
        requireAuth: createRequireAuthentication({ sessions, environment }),
        environment,
        applicationOrigin: applicationOrigin ?? "http://localhost:3000",
        sharedRateLimits,
      }),
    );
  if (outlines) {
    app.use(createOutlineRouter(outlines));
    app.use(
      createOutlineFlagRouter(
        outlines,
        createRequireAuthentication({ sessions, environment }),
      ),
    );
  }
  if (a4)
    app.use(
      "/api/a4",
      createRequireAuthentication({ sessions, environment }),
      createA4Router(a4, environment, sharedRateLimits),
    );
  if (accountWallet)
    app.get(
      "/api/account-wallet",
      createRequireAuthentication({ sessions, environment }),
      async (request, response) => {
        response
          .set("Cache-Control", "private, no-store")
          .set("Vary", "Cookie");
        // While Yap Coins run on the coin sandbox, the live ledger holds
        // nothing in phase 1 (founder D2); browsers read the sandbox summary
        // instead, so this reports itself off rather than showing zeros.
        return response.json({
          enabled: Boolean(auth0) && !coinSandbox,
          withdrawalsEnabled: false,
          ...(await accountWallet.balances(request.user!.id)),
        });
      },
    );
  // A development scaffold that local checks and the database isolation
  // verifier still use; production has no use for it (YA-14).
  if (environment !== "production")
    app.use(
      "/api/messages",
      createRequireAuthentication({ sessions, environment }),
      createMessageRouter({ messages }),
    );
  // Personal live updates for the signed-in player, one stream per tab (interface 10).
  if (userStreams)
    app.get(
      "/api/me/stream",
      createRequireAuthentication({ sessions, environment }),
      (request, response) => {
        response.set("Cache-Control", "no-store");
        userStreams.subscribe(request.user!.id, response);
      },
    );
  if (debaterSettings)
    app.use(
      "/api/me/debater-settings",
      createRequireAuthentication({ sessions, environment }),
      createDebaterSettingsRouter(debaterSettings),
    );
  if (identity) {
    app.use(
      "/api/me",
      createRequireAuthentication({ sessions, environment }),
      createIdentityRouter({
        identity,
        recordProductAction,
        exportSources: auth0
          ? { signInMethods: (userId) => auth0.accounts.methods(userId) }
          : {},
      }),
    );
  }
  if (matching && identity) {
    app.use(
      "/api/matching",
      createRequireAuthentication({ sessions, environment }),
      createMatchingRouter({
        matching,
        identity,
        media,
        recordProductAction,
        debateAutoStart,
        liveQueue: Boolean(matchmaking),
        pushSubscriptions: matchmaking ? webPush?.subscriptions : undefined,
      }),
    );
  }
  if (matchmaking && identity) {
    // GET /api/matchmaking/waiting is public; every other queue route needs sign-in.
    app.use("/api/matchmaking", createPublicMatchmakingRouter({ matchmaking }));
    app.use(
      "/api/matchmaking",
      createRequireAuthentication({ sessions, environment }),
      createMatchmakingRouter({
        matchmaking,
        identity,
        recordProductAction,
        // The queue's own stream address, kept as an alias of /api/me/stream.
        streams: userStreams,
      }),
    );
  }
  if (media && mediaProvider && matching && identity) {
    app.use(
      "/api/media",
      createMediaRouter({
        media,
        provider: mediaProvider,
        accountRevocation: mediaAccountRevocation,
        environment,
        recordPlayback: createMediaTelemetry(metrics.registry),
        matching,
        identity,
        requireAuth: createRequireAuthentication({ sessions, environment }),
        dispatchTranscriber,
        askerCut: Boolean(askerMedia),
      }),
    );
  }
  if (community && identity) {
    app.use(
      createCommunityRouter({
        community,
        identity,
        requireAuth: createRequireAuthentication({ sessions, environment }),
        applicationOrigin: applicationOrigin ?? "http://localhost:3000",
        recordProductAction,
        streams: communityStreams,
        emailFirst: true,
      }),
    );
  }
  if (measurement && identity) {
    app.use(
      createMeasurementRouter({
        measurement,
        sessions,
        identity,
        requireAuth: createRequireAuthentication({ sessions, environment }),
        environment,
        emailFirst: true,
      }),
    );
  }

  // Browsers get the styled page when the site's pages and assets are served.
  const sendPage = discovery ? createPageSender(pageFlags) : undefined;
  app.use((request, response) => {
    if (sendPage && wantsPage(request))
      return sendPage(response, renderNotFound(origin), 404);
    response.status(404).json({
      error: "resource not found",
    });
  });

  app.use(handleError);

  return app;
}
