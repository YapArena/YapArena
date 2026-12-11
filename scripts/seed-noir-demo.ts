// Staging-only owner command (Decision 0019; founder, 2026-12-11: "Synthetic
// demo debates"). It writes sixteen synthetic debates, their topics and six
// speakers for the Noir home, which shows them with generated figures
// (src/features/discovery/synthetic-figures.ts). Every row it writes is
// marked demo and named with the noir-demo- prefix; it writes no coin,
// ledger, stake or window rows and changes no other row. Build first, then
// run it as the owner with the staging owner file:
//   npm run build
//   node --env-file="$HOME/yaparena-private/owner.env" scripts/seed-noir-demo.ts
//   node --env-file="$HOME/yaparena-private/owner.env" scripts/seed-noir-demo.ts --remove
// Running it again refreshes the times (a debate starting soon is due within
// a day of the run) and keeps every id, so each debate keeps its figures.
// --remove deletes the rows it wrote and nothing else. It refuses
// NODE_ENV=production, PRODUCTION_SERVICE=true, the production owner file and
// any login but the dedicated owner.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { SYNTHETIC_PREFIX } from "../dist/features/discovery/synthetic-figures.js";
import type { TopicCategory } from "../dist/features/discovery/topic-categories.js";
import type { AvatarId } from "../dist/features/identity/avatars.js";

export class SeedError extends Error {}

type Kind = "live" | "soon" | "replay" | "finished";

// [handle after the prefix, display name, avatar]
export const SPEAKERS: readonly (readonly [string, string, AvatarId])[] = [
  ["odile", "Odile", "yap-gem"],
  ["rook", "Rook", "yap-bat"],
  ["tamsin", "Tamsin", "yap-flame"],
  ["kaz", "Kaz", "yap-cactus"],
  ["juno", "Juno", "yap-axolotl"],
  ["mirelle", "Mirelle", "yap-octo"],
];

interface SeedDebate {
  key: string;
  category: TopicCategory;
  question: string;
  kind: Kind;
  /** Hours from the run: when a live debate started, a soon one starts, or an ended one ended. */
  hours: number;
  a: string;
  b: string;
}

// The prototype's questions, two to a category: three live, three starting
// soon, three replays still taking answers and seven finished.
export const DEBATES: readonly SeedDebate[] = [
  {
    key: "free-transit",
    category: "cities",
    question: "Should Montreal make public transit free for everyone in 2035?",
    kind: "live",
    hours: -0.4,
    a: "odile",
    b: "rook",
  },
  {
    key: "ai-code-review",
    category: "technology",
    question: "Should AI-written code need a human review before it ships?",
    kind: "live",
    hours: -0.7,
    a: "tamsin",
    b: "kaz",
  },
  {
    key: "online-anonymity",
    category: "society",
    question: "Should people be allowed to stay anonymous online?",
    kind: "live",
    hours: -0.2,
    a: "juno",
    b: "mirelle",
  },
  {
    key: "four-day-week",
    category: "work",
    question: "Should a four-day work week be the default?",
    kind: "soon",
    hours: 3,
    a: "kaz",
    b: "juno",
  },
  {
    key: "nuclear-net-zero",
    category: "climate",
    question: "Is nuclear power essential to reach net zero?",
    kind: "soon",
    hours: 8,
    a: "odile",
    b: "tamsin",
  },
  {
    key: "basic-income",
    category: "politics",
    question: "Should every adult get a basic income, no strings attached?",
    kind: "soon",
    hours: 20,
    a: "mirelle",
    b: "rook",
  },
  {
    key: "car-free-downtown",
    category: "cities",
    question: "Should downtown cores be closed to private cars?",
    kind: "replay",
    hours: -26,
    a: "mirelle",
    b: "rook",
  },
  {
    key: "phones-in-class",
    category: "education",
    question: "Should phones be banned from classrooms?",
    kind: "replay",
    hours: -50,
    a: "juno",
    b: "tamsin",
  },
  {
    key: "rent-cap",
    category: "economy",
    question: "Should cities cap how much rent can rise each year?",
    kind: "replay",
    hours: -74,
    a: "kaz",
    b: "odile",
  },
  {
    key: "remote-work",
    category: "work",
    question: "Is remote work better for getting things done than the office?",
    kind: "finished",
    hours: -150,
    a: "juno",
    b: "mirelle",
  },
  {
    key: "meat-tax",
    category: "climate",
    question: "Should meat carry a carbon tax?",
    kind: "finished",
    hours: -170,
    a: "rook",
    b: "odile",
  },
  {
    key: "id-to-post",
    category: "society",
    question: "Should social platforms require ID to post?",
    kind: "finished",
    hours: -200,
    a: "tamsin",
    b: "odile",
  },
  {
    key: "mandatory-voting",
    category: "politics",
    question: "Should voting be mandatory?",
    kind: "finished",
    hours: -230,
    a: "juno",
    b: "kaz",
  },
  {
    key: "end-tipping",
    category: "economy",
    question: "Should tipping be replaced by higher base pay?",
    kind: "finished",
    hours: -260,
    a: "rook",
    b: "kaz",
  },
  {
    key: "no-homework",
    category: "education",
    question: "Should homework be abolished in primary school?",
    kind: "finished",
    hours: -300,
    a: "kaz",
    b: "juno",
  },
  {
    key: "label-ai-images",
    category: "technology",
    question: "Should AI-made images carry a visible label?",
    kind: "finished",
    hours: -340,
    a: "juno",
    b: "odile",
  },
];

const HOUR = 3_600_000;
// A debate that ended ran this long, as a short real one does.
const RAN_MS = 40 * 60_000;
const status: Record<Kind, string> = {
  live: "live",
  soon: "scheduled",
  replay: "replay",
  finished: "finalized",
};

/** A debate's id from its slug, so a debate keeps its id, and its figures, across runs. */
export function debateId(slug: string) {
  const hex = createHash("sha256")
    .update(`yaparena:${slug}`)
    .digest("hex")
    .slice(0, 32)
    .split("");
  // An RFC 9562 version 8 (custom) id.
  hex[12] = "8";
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const text = hex.join("");
  return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`;
}

/** Every row the seed writes, for a run at `now`. */
export function seedRows(now: Date) {
  const at = now.getTime();
  const name = (key: string) => `${SYNTHETIC_PREFIX}${key}`;
  return {
    profiles: SPEAKERS.map(([key, displayName, avatarId]) => ({
      handle: name(key),
      displayName,
      bio: "Synthetic demo speaker on staging, not a real person.",
      avatarId,
    })),
    topics: DEBATES.map((debate) => ({
      slug: name(debate.key),
      title: debate.question,
      summary:
        "Synthetic demo on staging: this question, its debate, its speakers and the figures the home shows for it are made up.",
      // Side A answers yes (Decision 0015).
      sideALabel: "Yes",
      sideBLabel: "No",
      category: debate.category,
    })),
    debates: DEBATES.map((debate) => {
      const moment = new Date(at + debate.hours * HOUR);
      const ended = debate.kind === "replay" || debate.kind === "finished";
      const started =
        debate.kind === "live"
          ? moment
          : ended
            ? new Date(moment.getTime() - RAN_MS)
            : null;
      return {
        id: debateId(name(debate.key)),
        slug: name(debate.key),
        topicSlug: name(debate.key),
        proposition: debate.question,
        speakerA: name(debate.a),
        speakerB: name(debate.b),
        status: status[debate.kind],
        scheduledAt: started ?? moment,
        liveStartedAt: started,
        liveEndedAt: ended ? moment : null,
      };
    }),
  };
}

interface Queryable {
  query<Row extends object = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

// The seed's marks, as the app reads them (src/features/discovery/repository.ts).
const pattern = `'${SYNTHETIC_PREFIX}%'`;

/** Writes (or refreshes) every synthetic row, refusing to touch a row that is not the seed's. */
export async function seed(client: Queryable, now = new Date()) {
  const rows = seedRows(now);
  for (const profile of rows.profiles) {
    const written = await client.query(
      `INSERT INTO public_profiles (handle, display_name, bio, publication_state, is_demo, avatar_id)
       VALUES ($1, $2, $3, 'published', true, $4)
       ON CONFLICT (handle) DO UPDATE SET display_name = EXCLUDED.display_name,
         bio = EXCLUDED.bio, avatar_id = EXCLUDED.avatar_id,
         publication_state = 'published', updated_at = CURRENT_TIMESTAMP
       WHERE public_profiles.is_demo AND public_profiles.user_id IS NULL
       RETURNING id`,
      [profile.handle, profile.displayName, profile.bio, profile.avatarId],
    );
    if (!written.rows.length)
      throw new SeedError(`handle ${profile.handle} belongs to a real profile`);
  }
  for (const topic of rows.topics) {
    const written = await client.query(
      `INSERT INTO topics (slug, title, summary, side_a_label, side_b_label,
         publication_state, is_demo, category)
       VALUES ($1, $2, $3, $4, $5, 'published', true, $6)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title,
         summary = EXCLUDED.summary, side_a_label = EXCLUDED.side_a_label,
         side_b_label = EXCLUDED.side_b_label, publication_state = 'published',
         category = EXCLUDED.category, updated_at = CURRENT_TIMESTAMP
       WHERE topics.is_demo AND topics.creator_user_id IS NULL
       RETURNING id`,
      [
        topic.slug,
        topic.title,
        topic.summary,
        topic.sideALabel,
        topic.sideBLabel,
        topic.category,
      ],
    );
    if (!written.rows.length)
      throw new SeedError(`topic ${topic.slug} belongs to a real topic`);
  }
  for (const debate of rows.debates) {
    const written = await client.query(
      `INSERT INTO debates (id, slug, topic_id, proposition, speaker_a_profile_id,
         speaker_b_profile_id, status, publication_state, rules_version, rules_snapshot,
         scheduled_at, live_started_at, live_ended_at, is_demo)
       SELECT $1, $2, t.id, $4, a.id, b.id, $7, 'published', r.version, r.rules,
         $8, $9, $10, true
       FROM topics t, public_profiles a, public_profiles b, event_rule_versions r
       WHERE t.slug = $3 AND t.is_demo AND a.handle = $5 AND a.is_demo
         AND b.handle = $6 AND b.is_demo AND r.version = 'preview-1'
       ON CONFLICT (slug) DO UPDATE SET topic_id = EXCLUDED.topic_id,
         proposition = EXCLUDED.proposition,
         speaker_a_profile_id = EXCLUDED.speaker_a_profile_id,
         speaker_b_profile_id = EXCLUDED.speaker_b_profile_id,
         status = EXCLUDED.status, publication_state = 'published',
         scheduled_at = EXCLUDED.scheduled_at,
         live_started_at = EXCLUDED.live_started_at,
         live_ended_at = EXCLUDED.live_ended_at, updated_at = CURRENT_TIMESTAMP
       WHERE debates.is_demo
       RETURNING id`,
      [
        debate.id,
        debate.slug,
        debate.topicSlug,
        debate.proposition,
        debate.speakerA,
        debate.speakerB,
        debate.status,
        debate.scheduledAt,
        debate.liveStartedAt,
        debate.liveEndedAt,
      ],
    );
    if (!written.rows.length)
      throw new SeedError(
        `debate ${debate.slug} was not written: it belongs to a real debate, or the rules version preview-1 is missing`,
      );
  }
  return {
    profiles: rows.profiles.length,
    topics: rows.topics.length,
    debates: rows.debates.length,
  };
}

/** Deletes the seed's rows: marked demo and carrying the prefix, nothing else. */
export async function remove(client: Queryable) {
  const debates = await client.query(
    `DELETE FROM debates WHERE is_demo AND slug LIKE ${pattern} RETURNING slug`,
  );
  const topics = await client.query(
    `DELETE FROM topics WHERE is_demo AND slug LIKE ${pattern}
       AND creator_user_id IS NULL RETURNING slug`,
  );
  const profiles = await client.query(
    `DELETE FROM public_profiles WHERE is_demo AND handle LIKE ${pattern}
       AND user_id IS NULL RETURNING handle`,
  );
  return {
    profiles: profiles.rows.length,
    topics: topics.rows.length,
    debates: debates.rows.length,
  };
}

export function parseArguments(argv: readonly string[]) {
  const [flag, ...extra] = argv;
  if ((flag !== undefined && flag !== "--remove") || extra.length)
    throw new SeedError("usage: seed-noir-demo.ts [--remove]");
  return { remove: flag === "--remove" };
}

/** Refuses anything that looks like production: the seed is for staging and local work only. */
export function refuseProduction(
  environment: Readonly<Record<string, string | undefined>>,
) {
  if (environment.NODE_ENV === "production")
    throw new SeedError(
      "synthetic demo debates cannot be seeded in production",
    );
  if (environment.PRODUCTION_SERVICE === "true")
    throw new SeedError(
      "synthetic demo debates cannot be seeded on the production service",
    );
  // The production owner file and its certificate live in this folder
  // (docs/production-rollout.md, step 6.4); its URL names it.
  const url = environment.DATABASE_URL;
  if (!url) throw new SeedError("DATABASE_URL (the owner URL) is required");
  let named = url;
  try {
    named = decodeURIComponent(url);
  } catch {
    // An undecodable URL is checked as written.
  }
  if (/yaparena-private\/production\//.test(named))
    throw new SeedError(
      "this DATABASE_URL is the production owner file's: the seed is for staging",
    );
  return url;
}

export async function runCommand(input: {
  argv: readonly string[];
  environment: Readonly<Record<string, string | undefined>>;
}) {
  const command = parseArguments(input.argv);
  const connectionString = refuseProduction(input.environment);
  const client = new pg.Client({
    connectionString,
    options:
      "-c search_path=pg_catalog,yaparena,pg_temp -c statement_timeout=15000 -c lock_timeout=10000",
  });
  await client.connect();
  try {
    const identity = (
      await client.query<{ safe: boolean }>(
        "SELECT current_user='yaparena_owner' AND session_user='yaparena_owner' AS safe",
      )
    ).rows[0];
    if (!identity?.safe)
      throw new SeedError("the dedicated owner login is required");
    await client.query("BEGIN");
    try {
      const counts = command.remove ? await remove(client) : await seed(client);
      await client.query("COMMIT");
      return { removed: command.remove, ...counts };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const result = await runCommand({
      argv: process.argv.slice(2),
      environment: process.env,
    });
    console.log(
      result.removed
        ? `Removed ${result.debates} synthetic debates, ${result.topics} topics and ${result.profiles} speakers.`
        : `Synthetic demo debates are ready: ${result.debates} debates, ${result.topics} topics and ${result.profiles} speakers.`,
    );
  } catch (error) {
    console.error(
      error instanceof SeedError
        ? error.message
        : error instanceof Error && "code" in error && error.code === "23503"
          ? "A row the seed did not write still refers to a synthetic debate, topic or speaker, so nothing changed."
          : error,
    );
    process.exitCode = 1;
  }
}
