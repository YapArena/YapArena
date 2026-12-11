import { vapidPublicKey, vapidSigningKey } from "./web-push.ts";

const environments = new Set(["development", "test", "production"]);
const logLevels = new Set([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
]);

function parseInteger(
  value: string,
  name: string,
  { minimum, maximum }: { minimum: number; maximum: number },
) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(
      `${name} must be an integer between ${minimum} and ${maximum}`,
    );
  }

  return parsed;
}

function parseTrustProxy(value: string | undefined): number | false {
  if (value === undefined || value === "false") return false;
  return parseInteger(value, "TRUST_PROXY", { minimum: 1, maximum: 10 });
}

function parseMetricsToken(value: string | undefined) {
  if (!value) return undefined;
  if (!/^[A-Za-z0-9._~+/=-]{32,512}$/.test(value))
    throw new Error(
      "METRICS_TOKEN must be 32 to 512 URL-safe or base64 characters",
    );
  return value;
}

// The process that loads the configuration. Each one requires only the secrets
// it uses. Variables a process doesn't use are still accepted, so existing
// deployments keep starting, and the jobs worker and the encoder name them in
// a startup warning so they can be removed.
export type ConfigService = "web" | "jobs" | "encoder";

// Secret-bearing variables and the processes that read them.
const secretReaders: Readonly<Record<string, readonly ConfigService[]>> = {
  AUTH0_CLIENT_SECRET: ["web"],
  METRICS_TOKEN: ["web"],
  REDIS_SECURITY_URL: ["web"],
  REDIS_KEY_SECRET: ["web"],
  COIN_SANDBOX_WEBHOOK_SECRET: ["web"],
  TRANSCRIPTION_INGEST_SECRET: ["web"],
  MEDIA_REPLAY_SIGNING_SECRET: ["web"],
  MEDIA_ADMISSION_SECRET: ["web"],
  LIVEKIT_API_SECRET: ["web", "jobs"],
  MEDIA_EGRESS_S3_SECRET_KEY: ["web", "jobs"],
  MEDIA_S3_SECRET_KEY: ["web", "jobs", "encoder"],
  // Web reads it only while it runs the background jobs itself.
  WEB_PUSH_PRIVATE_KEY: ["web", "jobs"],
};

function unusedSecrets(
  environment: NodeJS.ProcessEnv,
  service: ConfigService,
): readonly string[] {
  return Object.freeze(
    Object.entries(secretReaders)
      .filter(
        ([name, readers]) =>
          Boolean(environment[name]) && !readers.includes(service),
      )
      .map(([name]) => name),
  );
}

const storageNames = [
  "MEDIA_S3_REGION",
  "MEDIA_S3_BUCKET",
  "MEDIA_S3_ACCESS_KEY",
  "MEDIA_S3_SECRET_KEY",
] as const;

// Only web signs replay links. The jobs worker ignores the signing secret, and
// the encoder reads only the optional room allowlist.
function parseReplayEdge(
  environment: NodeJS.ProcessEnv,
  service: ConfigService,
) {
  const signs = service === "web";
  if (
    signs &&
    Boolean(environment.MEDIA_REPLAY_EDGE_URL) !==
      Boolean(environment.MEDIA_REPLAY_SIGNING_SECRET)
  )
    throw new Error(
      "replay edge URL and signing secret must be configured together",
    );
  if (environment.MEDIA_REPLAY_EDGE_URL && service !== "encoder") {
    const edge = new URL(environment.MEDIA_REPLAY_EDGE_URL);
    if (
      edge.protocol !== "https:" ||
      edge.origin !== environment.MEDIA_REPLAY_EDGE_URL ||
      edge.username ||
      edge.password ||
      (signs && environment.MEDIA_REPLAY_SIGNING_SECRET!.length < 32)
    )
      throw new Error(
        "replay edge requires an HTTPS origin and a secret of at least 32 characters",
      );
  }
  let replayEdgeRooms: readonly string[] | undefined;
  if (environment.MEDIA_REPLAY_EDGE_ROOMS) {
    const rooms = environment.MEDIA_REPLAY_EDGE_ROOMS.split(",");
    if (
      (!environment.MEDIA_REPLAY_EDGE_URL && service !== "encoder") ||
      rooms.length > 100 ||
      rooms.some(
        (id) =>
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
            id,
          ),
      )
    )
      throw new Error(
        "replay edge rooms require a configured edge and at most 100 lower-case UUIDs",
      );
    replayEdgeRooms = Object.freeze([...new Set(rooms)]);
  }
  return {
    replayEdgeUrl: environment.MEDIA_REPLAY_EDGE_URL,
    replaySigningSecret: signs
      ? environment.MEDIA_REPLAY_SIGNING_SECRET
      : undefined,
    replayEdgeRooms,
  };
}

// The S3 region, forced to "auto" for an R2 endpoint, after checking the
// optional custom endpoint.
function parseStorageRegion(
  environment: NodeJS.ProcessEnv,
  nodeEnvironment: string,
) {
  if (!environment.MEDIA_S3_ENDPOINT) return environment.MEDIA_S3_REGION!;
  const endpoint = new URL(environment.MEDIA_S3_ENDPOINT);
  if (
    !["http:", "https:"].includes(endpoint.protocol) ||
    (nodeEnvironment === "production" && endpoint.protocol !== "https:")
  )
    throw new Error("invalid media S3 endpoint");
  return endpoint.hostname.endsWith(".r2.cloudflarestorage.com")
    ? "auto"
    : environment.MEDIA_S3_REGION!;
}

// The encoder reads recordings and writes replay packages: it needs private
// storage and never LiveKit, the replay edge or its signing secret.
function parseReplayEncoder(
  environment: NodeJS.ProcessEnv,
  nodeEnvironment: string,
  replayEdgeRooms: readonly string[] | undefined,
) {
  if (environment.MEDIA_REPLAY_PACKAGING_ENABLED !== "true")
    throw new Error(
      "the replay encoder requires MEDIA_REPLAY_PACKAGING_ENABLED=true",
    );
  if (storageNames.some((name) => !environment[name]))
    throw new Error(`the replay encoder requires ${storageNames.join(", ")}`);
  return Object.freeze({
    endpoint: environment.MEDIA_S3_ENDPOINT,
    region: parseStorageRegion(environment, nodeEnvironment),
    bucket: environment.MEDIA_S3_BUCKET!,
    accessKey: environment.MEDIA_S3_ACCESS_KEY!,
    secretKey: environment.MEDIA_S3_SECRET_KEY!,
    replayEdgeRooms,
  });
}

// Decision 0016: the public address of the recording page that LiveKit egress
// opens (/recording-template/ on this site). Unset, recordings use LiveKit's
// own grid page, so local media without a public address still records.
function parseRecordingTemplate(
  value: string | undefined,
  nodeEnvironment: string,
) {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("MEDIA_RECORDING_TEMPLATE_URL must be a URL");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (nodeEnvironment === "production" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.endsWith("/")
  )
    throw new Error(
      "MEDIA_RECORDING_TEMPLATE_URL must be an HTTPS page address ending in / with no query",
    );
  return url.href;
}

function parseMedia(
  environment: NodeJS.ProcessEnv,
  nodeEnvironment: string,
  replayEdge: ReturnType<typeof parseReplayEdge>,
) {
  const names = [
    "LIVEKIT_URL",
    "LIVEKIT_PUBLIC_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    ...storageNames,
  ] as const;
  // Optional key that LiveKit Egress uploads recordings with, so the app's own
  // storage key can be read-only. Without it, Egress gets MEDIA_S3_*.
  if (
    Boolean(environment.MEDIA_EGRESS_S3_ACCESS_KEY) !==
    Boolean(environment.MEDIA_EGRESS_S3_SECRET_KEY)
  )
    throw new Error(
      "MEDIA_EGRESS_S3_ACCESS_KEY and MEDIA_EGRESS_S3_SECRET_KEY must be configured together",
    );
  const set = names.filter((name) => Boolean(environment[name]));
  if (set.length === 0) {
    if (environment.MEDIA_REPLAY_EDGE_URL)
      throw new Error("replay edge requires media configuration");
    if (environment.MEDIA_EGRESS_S3_ACCESS_KEY)
      throw new Error("recording upload keys require media configuration");
    if (environment.MEDIA_RECORDING_TEMPLATE_URL)
      throw new Error("the recording template requires media configuration");
    return undefined;
  }
  if (set.length !== names.length)
    throw new Error(`media configuration requires ${names.join(", ")}`);
  const livekitUrl = new URL(environment.LIVEKIT_URL!);
  const livekitPublicUrl = new URL(environment.LIVEKIT_PUBLIC_URL!);
  if (!(
    ["http:", "https:"].includes(livekitUrl.protocol) &&
    ["ws:", "wss:"].includes(livekitPublicUrl.protocol)
  ))
    throw new Error("invalid LiveKit URLs");
  if (
    nodeEnvironment === "production" &&
    (livekitUrl.protocol !== "https:" || livekitPublicUrl.protocol !== "wss:")
  )
    throw new Error("production media requires HTTPS and WSS");
  if (environment.MEDIA_S3_ENDPOINT && !environment.MEDIA_S3_PUBLIC_ENDPOINT)
    throw new Error(
      "custom media S3 endpoint requires a public playback endpoint",
    );
  const s3Region = parseStorageRegion(environment, nodeEnvironment);
  if (environment.MEDIA_S3_PUBLIC_ENDPOINT) {
    const endpoint = new URL(environment.MEDIA_S3_PUBLIC_ENDPOINT);
    if (
      !["http:", "https:"].includes(endpoint.protocol) ||
      (nodeEnvironment === "production" && endpoint.protocol !== "https:")
    )
      throw new Error("invalid public media S3 endpoint");
  }
  const recordingTemplateUrl = parseRecordingTemplate(
    environment.MEDIA_RECORDING_TEMPLATE_URL,
    nodeEnvironment,
  );
  return Object.freeze({
    ...(recordingTemplateUrl ? { recordingTemplateUrl } : {}),
    livekitUrl: environment.LIVEKIT_URL!,
    livekitPublicUrl: environment.LIVEKIT_PUBLIC_URL!,
    livekitKey: environment.LIVEKIT_API_KEY!,
    livekitSecret: environment.LIVEKIT_API_SECRET!,
    s3Endpoint: environment.MEDIA_S3_ENDPOINT,
    s3PublicEndpoint: environment.MEDIA_S3_PUBLIC_ENDPOINT,
    s3Region,
    s3Bucket: environment.MEDIA_S3_BUCKET!,
    s3AccessKey: environment.MEDIA_S3_ACCESS_KEY!,
    s3SecretKey: environment.MEDIA_S3_SECRET_KEY!,
    s3EgressAccessKey: environment.MEDIA_EGRESS_S3_ACCESS_KEY || undefined,
    s3EgressSecretKey: environment.MEDIA_EGRESS_S3_SECRET_KEY || undefined,
    ...replayEdge,
  });
}

// Decision 0012: live transcription, captions and the AI outline. The
// transcriber agent runs on LiveKit Cloud, so the server needs media
// configured, and the agent authenticates to ingest with its own secret.
// Only web receives the agent's requests; the jobs worker dispatches the agent
// with LiveKit credentials and never reads the ingest secret.
function parseLiveOutline(
  environment: NodeJS.ProcessEnv,
  media: boolean,
  service: ConfigService,
) {
  const enabled = environment.LIVE_OUTLINE_ENABLED ?? "false";
  if (!["true", "false"].includes(enabled))
    throw new Error("LIVE_OUTLINE_ENABLED must be true or false");
  const agentName =
    environment.TRANSCRIBER_AGENT_NAME ?? "yaparena-transcriber";
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(agentName))
    throw new Error(
      "TRANSCRIBER_AGENT_NAME must be lowercase letters, digits and dashes",
    );
  const ingestSecret = environment.TRANSCRIPTION_INGEST_SECRET;
  const ingests = enabled === "true" && service === "web";
  if (enabled === "true" && service !== "encoder" && !media)
    throw new Error(
      "LIVE_OUTLINE_ENABLED requires LiveKit media configuration",
    );
  if (ingests && (!ingestSecret || Buffer.byteLength(ingestSecret) < 32))
    throw new Error(
      "LIVE_OUTLINE_ENABLED requires TRANSCRIPTION_INGEST_SECRET of at least 32 bytes",
    );
  return Object.freeze({
    enabled: enabled === "true",
    agentName,
    ingestSecret: ingests ? ingestSecret! : undefined,
  });
}

// Web push for "Notify me" (first-run build plan PR 10). Off unless WEB_PUSH_PUBLIC_KEY is set,
// so a version can deploy before the keys exist. Web gives browsers the public key; the process
// that runs the background jobs (the jobs worker, or web with RUN_BACKGROUND_JOBS=true) signs
// and sends with the private key, naming APP_ORIGIN as its contact. A private key is always
// checked against the public one, so a pasting mistake stops the deploy instead of every push.
function parseWebPush(
  environment: NodeJS.ProcessEnv,
  service: ConfigService,
  backgroundJobs: boolean,
) {
  if (service === "encoder") return undefined;
  const publicKey = environment.WEB_PUSH_PUBLIC_KEY || undefined;
  const privateKey = environment.WEB_PUSH_PRIVATE_KEY || undefined;
  if (!publicKey) {
    if (privateKey)
      throw new Error("WEB_PUSH_PRIVATE_KEY requires WEB_PUSH_PUBLIC_KEY");
    return undefined;
  }
  const key = vapidPublicKey(publicKey);
  if (privateKey) vapidSigningKey(publicKey, privateKey);
  else if (service === "jobs")
    throw new Error(
      "the jobs worker sends web push: set WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY together",
    );
  const sends = service === "jobs" || backgroundJobs;
  if (!sends || !privateKey)
    return Object.freeze({ publicKey: key, sender: undefined });
  let subject: string;
  try {
    const origin = new URL(environment.APP_ORIGIN ?? "");
    if (origin.protocol !== "https:" && origin.protocol !== "http:")
      throw new Error();
    subject = origin.origin;
  } catch {
    throw new Error("sending web push requires APP_ORIGIN as its contact");
  }
  return Object.freeze({
    publicKey: key,
    sender: Object.freeze({ privateKey, subject }),
  });
}

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
  { service = "web" }: { service?: ConfigService } = {},
) {
  const nodeEnvironment = environment.NODE_ENV ?? "development";
  const homepageReference = environment.HOMEPAGE_REFERENCE_ENABLED ?? "false";
  const coinSandbox = environment.COIN_SANDBOX_ENABLED ?? "false";
  if (!["true", "false"].includes(coinSandbox))
    throw new Error("COIN_SANDBOX_ENABLED must be true or false");
  const coinSandboxWebhookSecret = environment.COIN_SANDBOX_WEBHOOK_SECRET;
  if (
    coinSandboxWebhookSecret &&
    (coinSandbox !== "true" || Buffer.byteLength(coinSandboxWebhookSecret) < 32)
  )
    throw new Error(
      "COIN_SANDBOX_WEBHOOK_SECRET requires enabled simulation and a secret of at least 32 bytes",
    );
  // Decision 0012: one Yap Coins trading window per live speaking turn.
  const turnWindows = environment.TURN_WINDOWS_ENABLED ?? "false";
  if (!["true", "false"].includes(turnWindows))
    throw new Error("TURN_WINDOWS_ENABLED must be true or false");
  if (turnWindows === "true" && coinSandbox !== "true")
    throw new Error("TURN_WINDOWS_ENABLED requires COIN_SANDBOX_ENABLED");
  // Decision 0017: new live turn windows open under forecast duels.
  const duelWindows = environment.DUEL_WINDOWS_ENABLED ?? "false";
  if (!["true", "false"].includes(duelWindows))
    throw new Error("DUEL_WINDOWS_ENABLED must be true or false");
  if (duelWindows === "true" && turnWindows !== "true")
    throw new Error("DUEL_WINDOWS_ENABLED requires TURN_WINDOWS_ENABLED");
  // Decision 0018: borrow the microphone, the list and its coin holds.
  const mic = environment.MIC_ENABLED ?? "false";
  if (!["true", "false"].includes(mic))
    throw new Error("MIC_ENABLED must be true or false");
  if (mic === "true" && coinSandbox !== "true")
    throw new Error("MIC_ENABLED requires COIN_SANDBOX_ENABLED");
  // Founder, 2026-11-25: opening a debate page is watching it: a live debate
  // is joined as a viewer and a replay starts without pressing a button. On
  // by default where NODE_ENV is production (staging and production); off in
  // development and tests, where pages are loaded without a media provider
  // and browser checks press the buttons themselves.
  const autoWatch =
    environment.DEBATE_AUTO_WATCH ??
    (nodeEnvironment === "production" ? "true" : "false");
  if (!["true", "false"].includes(autoWatch))
    throw new Error("DEBATE_AUTO_WATCH must be true or false");
  // The simulated purchase, withdrawal and error-report flows (financial
  // brief F06, founder D2/D3): off by default, and never on the production
  // service, where Yap Coins can't be bought or withdrawn.
  const coinTransfers = environment.COIN_SANDBOX_TRANSFERS_ENABLED ?? "false";
  if (!["true", "false"].includes(coinTransfers))
    throw new Error("COIN_SANDBOX_TRANSFERS_ENABLED must be true or false");
  if (coinTransfers === "true" && coinSandbox !== "true")
    throw new Error(
      "COIN_SANDBOX_TRANSFERS_ENABLED requires COIN_SANDBOX_ENABLED",
    );
  if (coinTransfers === "true" && environment.PRODUCTION_SERVICE === "true")
    throw new Error(
      "simulated Yap Coins purchases and withdrawals are not allowed on the production service",
    );
  // The worker warns, and /metrics flags, a center or promotional treasury
  // below this many USDC-equivalent (docs/coin-sandbox-operations.md).
  const coinTreasuryAlertUsdc = parseInteger(
    environment.COIN_SANDBOX_TREASURY_ALERT_USDC ?? "200000",
    "COIN_SANDBOX_TREASURY_ALERT_USDC",
    { minimum: 0, maximum: 1_000_000_000 },
  );
  if (!["true", "false"].includes(homepageReference))
    throw new Error("HOMEPAGE_REFERENCE_ENABLED must be true or false");
  if (homepageReference === "true" && nodeEnvironment === "production")
    throw new Error("homepage reference data is development/test only");
  // The licensed landing headline font, kept out of the public repository
  // (docs/landing-page.md). On Render this is a secret file under /etc/secrets.
  const landingFontFile = environment.LANDING_FONT_FILE || undefined;
  if (landingFontFile !== undefined && !landingFontFile.startsWith("/"))
    throw new Error("LANDING_FONT_FILE must be an absolute path");
  const host = environment.HOST ?? "0.0.0.0";
  const rawPort = environment.PORT ?? "3000";
  const port = parseInteger(rawPort, "PORT", { minimum: 1, maximum: 65535 });
  const databaseUrl = environment.DATABASE_URL;
  const logLevel = environment.LOG_LEVEL ?? "info";
  const applicationOrigin = environment.APP_ORIGIN;
  const trustProxy = parseTrustProxy(environment.TRUST_PROXY);
  const metricsToken = parseMetricsToken(environment.METRICS_TOKEN);
  const requestBodyLimit = environment.REQUEST_BODY_LIMIT ?? "10kb";
  const apiRateLimit = parseInteger(
    environment.API_RATE_LIMIT ?? "300",
    "API_RATE_LIMIT",
    {
      minimum: 1,
      maximum: 100_000,
    },
  );
  const authRateLimit = parseInteger(
    environment.AUTH_RATE_LIMIT ?? "10",
    "AUTH_RATE_LIMIT",
    {
      minimum: 1,
      maximum: 10_000,
    },
  );
  const rateLimitWindowMs = parseInteger(
    environment.RATE_LIMIT_WINDOW_MS ?? "900000",
    "RATE_LIMIT_WINDOW_MS",
    { minimum: 1_000, maximum: 86_400_000 },
  );
  const sessionDurationMs = parseInteger(
    environment.SESSION_DURATION_MS ?? "604800000",
    "SESSION_DURATION_MS",
    { minimum: 60_000, maximum: 31_536_000_000 },
  );
  const replayEdge = parseReplayEdge(environment, service);
  // The encoder never talks to LiveKit; it gets replayEncoder below instead.
  const media =
    service === "encoder"
      ? undefined
      : parseMedia(environment, nodeEnvironment, replayEdge);
  const packagingEnabled =
    environment.MEDIA_REPLAY_PACKAGING_ENABLED ?? "false";
  if (!["true", "false"].includes(packagingEnabled))
    throw new Error("MEDIA_REPLAY_PACKAGING_ENABLED must be true or false");
  // Web serves packaged replays through the edge. The jobs worker doesn't use
  // packaging, and the encoder needs only storage.
  if (packagingEnabled === "true" && service === "web" && !media?.replayEdgeUrl)
    throw new Error(
      "automatic replay packaging requires configured media and private replay edge",
    );
  const replayEncoder =
    service === "encoder"
      ? parseReplayEncoder(
          environment,
          nodeEnvironment,
          replayEdge.replayEdgeRooms,
        )
      : undefined;
  // Signs viewer-admission cookies. A dedicated secret keeps the LiveKit
  // project secret to LiveKit; without one, web keeps using that secret.
  const admissionSecret = environment.MEDIA_ADMISSION_SECRET || undefined;
  if (
    service === "web" &&
    admissionSecret &&
    Buffer.byteLength(admissionSecret) < 32
  )
    throw new Error("MEDIA_ADMISSION_SECRET must be at least 32 bytes");
  const mediaAdmissionSecret =
    service === "web" ? (admissionSecret ?? media?.livekitSecret) : undefined;
  const replayPackaging = Object.freeze({
    enabled: packagingEnabled === "true",
    concurrency: parseInteger(
      environment.MEDIA_REPLAY_CONCURRENCY ?? "1",
      "MEDIA_REPLAY_CONCURRENCY",
      { minimum: 1, maximum: 2 },
    ),
    pollMs: 5000,
    leaseMs: 60000,
    heartbeatMs: 15000,
    maxJobMs:
      parseInteger(
        environment.MEDIA_REPLAY_MAX_JOB_SECONDS ?? "1800",
        "MEDIA_REPLAY_MAX_JOB_SECONDS",
        { minimum: 60, maximum: 7200 },
      ) * 1000,
    maxInputBytes:
      parseInteger(
        environment.MEDIA_REPLAY_MAX_INPUT_MIB ?? "2048",
        "MEDIA_REPLAY_MAX_INPUT_MIB",
        { minimum: 1, maximum: 2048 },
      ) *
      1024 ** 2,
    maxOutputBytes:
      parseInteger(
        environment.MEDIA_REPLAY_MAX_OUTPUT_MIB ?? "4096",
        "MEDIA_REPLAY_MAX_OUTPUT_MIB",
        { minimum: 1, maximum: 4096 },
      ) *
      1024 ** 2,
    maxDurationSeconds: 7200,
    maxFiles: 11000,
  });
  const a4Mode = environment.A4_MODE ?? "disabled";
  if (!["disabled", "yap-coins", "bots"].includes(a4Mode))
    throw new Error(
      "A4_MODE must be disabled, yap-coins or bots; real funds are unavailable",
    );
  const a4Funding = Object.freeze({
    starterCoins: parseInteger(
      environment.A4_STARTER_COINS ?? "1000",
      "A4_STARTER_COINS",
      { minimum: 1, maximum: 1000000 },
    ),
    refillCoins: parseInteger(
      environment.A4_REFILL_COINS ?? "1000",
      "A4_REFILL_COINS",
      { minimum: 1, maximum: 1000000 },
    ),
    botCoins: parseInteger(environment.A4_BOT_COINS ?? "1000", "A4_BOT_COINS", {
      minimum: 105,
      maximum: 1000000,
    }),
  });
  const backgroundJobs = environment.RUN_BACKGROUND_JOBS ?? "true";
  const liveOutline = parseLiveOutline(environment, Boolean(media), service);
  const streamEnabled = environment.COMMUNITY_STREAM_ENABLED ?? "false";
  if (!["true", "false"].includes(streamEnabled))
    throw new Error("COMMUNITY_STREAM_ENABLED must be true or false");
  const communityStream = Object.freeze({
    enabled: streamEnabled === "true",
    maxStreams: parseInteger(
      environment.COMMUNITY_MAX_STREAMS ?? "500",
      "COMMUNITY_MAX_STREAMS",
      { minimum: 1, maximum: 10000 },
    ),
    maxRooms: parseInteger(
      environment.COMMUNITY_MAX_ROOMS ?? "50",
      "COMMUNITY_MAX_ROOMS",
      { minimum: 1, maximum: 1000 },
    ),
    maxConcurrentReads: 4,
    reconcileMs: 5000,
    heartbeatMs: 15000,
    bufferBytes: 65536,
  });

  const matchmakingEnabled = environment.MATCHMAKING_ENABLED ?? "false";
  if (!["true", "false"].includes(matchmakingEnabled))
    throw new Error("MATCHMAKING_ENABLED must be true or false");
  const matchmaking = Object.freeze({
    enabled: matchmakingEnabled === "true",
    liveDebateCapacity: parseInteger(
      environment.LIVE_DEBATE_CAPACITY ?? "2",
      "LIVE_DEBATE_CAPACITY",
      { minimum: 1, maximum: 1000 },
    ),
  });
  // Personal live updates at /api/me/stream (interface 10): always on with the live queue; with
  // it off, only on request, so an always-open stream per signed-in tab stays a choice.
  const userStreamEnabled = environment.USER_STREAM_ENABLED ?? "false";
  if (!["true", "false"].includes(userStreamEnabled))
    throw new Error("USER_STREAM_ENABLED must be true or false");
  const userStream = Object.freeze({
    enabled: matchmaking.enabled || userStreamEnabled === "true",
  });
  // First-run guide (first-run plan PRs 11 and 12), off by default: the
  // welcome screen on the handle pop-up's last step, and the one-time tips on
  // the debate page with the coin menu's two lines. Each is its own switch.
  const onOffSwitch = (name: string) => {
    const value = environment[name] ?? "false";
    if (!["true", "false"].includes(value))
      throw new Error(`${name} must be true or false`);
    return value === "true";
  };
  const firstRun = Object.freeze({
    welcome: onOffSwitch("FIRST_RUN_WELCOME_ENABLED"),
    tips: onOffSwitch("FIRST_RUN_TIPS_ENABLED"),
  });
  // The Noir identity (Decision 0019), off by default: with it on, pages carry
  // data-noir and load noir.css after today's stylesheets. With MIC_ENABLED
  // also on, a debate records the seam and its asker gets a camera and a voice
  // (founder decision 4); the jobs worker reads it for the debates it starts.
  const noirUiEnabled = onOffSwitch("NOIR_UI_ENABLED");

  if (!environments.has(nodeEnvironment)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }
  if (backgroundJobs !== "true" && backgroundJobs !== "false") {
    throw new Error("RUN_BACKGROUND_JOBS must be true or false");
  }
  const webPush = parseWebPush(environment, service, backgroundJobs === "true");

  if (host.trim() === "") {
    throw new Error("HOST must not be empty");
  }

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  if (communityStream.enabled && new URL(databaseUrl).port === "6543")
    throw new Error(
      "community LISTEN requires a direct or session-pooler connection",
    );
  if (matchmaking.enabled && new URL(databaseUrl).port === "6543")
    throw new Error(
      "live queue LISTEN requires a direct or session-pooler connection",
    );
  if (userStream.enabled && new URL(databaseUrl).port === "6543")
    throw new Error(
      "live updates LISTEN requires a direct or session-pooler connection",
    );
  if (
    environment.DATABASE_MIGRATION_URL ||
    environment.DATABASE_ADMIN_URL ||
    environment.DATABASE_OWNER_PASSWORD ||
    environment.DATABASE_RUNTIME_PASSWORD ||
    environment.DATABASE_ENCODER_PASSWORD ||
    environment.DATABASE_FIXTURE_URL ||
    environment.DATABASE_INSPECTION_URL ||
    environment.COIN_SANDBOX_OWNER_DATABASE_URL
  ) {
    throw new Error(
      "runtime must not receive database provisioning or migration secrets",
    );
  }

  if (!logLevels.has(logLevel)) {
    throw new Error("LOG_LEVEL is invalid");
  }

  if (nodeEnvironment === "production") {
    try {
      const origin = new URL(applicationOrigin ?? "");
      if (origin.origin !== applicationOrigin || origin.protocol !== "https:")
        throw new Error();
    } catch {
      throw new Error("APP_ORIGIN must be an HTTPS origin in production");
    }
  }

  if (!/^\d+(?:\.\d+)?(?:kb|mb)$/iu.test(requestBodyLimit)) {
    throw new Error("REQUEST_BODY_LIMIT must use kb or mb units");
  }

  return Object.freeze({
    environment: nodeEnvironment,
    // Set only on the production web service. Its Auth0 check rejects any
    // other value; every other deployment asks search engines not to index it.
    productionService: environment.PRODUCTION_SERVICE === "true",
    homepageReferenceEnabled: homepageReference === "true",
    landingFontFile,
    coinSandboxEnabled: coinSandbox === "true",
    turnWindowsEnabled: turnWindows === "true",
    duelWindowsEnabled: duelWindows === "true",
    micEnabled: mic === "true",
    debateAutoWatch: autoWatch === "true",
    coinSandboxWebhookSecret,
    coinSandboxTransfersEnabled: coinTransfers === "true",
    coinTreasuryAlertUsdc,
    host,
    port,
    databaseUrl,
    logLevel,
    applicationOrigin,
    trustProxy,
    metricsToken,
    requestBodyLimit,
    apiRateLimit,
    authRateLimit,
    rateLimitWindowMs,
    sessionDurationMs,
    media,
    mediaAdmissionSecret,
    replayPackaging,
    replayEncoder,
    unusedSecrets: unusedSecrets(environment, service),
    backgroundJobs: backgroundJobs === "true",
    communityStream,
    matchmaking,
    userStream,
    firstRun,
    noirUiEnabled,
    liveOutline,
    webPush,
    a4Funding,
    a4Mode: a4Mode as "disabled" | "yap-coins" | "bots",
  });
}
