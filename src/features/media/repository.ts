import type { Pool, PoolClient } from "pg";
import { createSharedRead } from "../../platform/shared-read.ts";
import { withTransaction } from "../../platform/transaction.ts";
import type { CompositeLayout } from "./recording-template.ts";
import { MIC_SNAPSHOT_KEY, micOn, planMicAdvance } from "../mic/engine.ts";

export class MediaConflictError extends Error {}
export class MediaNotFoundError extends Error {}

export interface MediaState {
  debateId: string;
  state: "idle" | "running" | "paused" | "ended";
  activeSide: "A" | "B" | null;
  turnNumber: number;
  turnDeadlineAt: Date | null;
  remainingMs: number | null;
  activeMs: number;
  lastResumedAt: Date | null;
  revision: number;
  incident: string | null;
  egressId: string | null;
  recordingStatus: "pending" | "recording" | "processing" | "ready" | "failed";
  recordingKey: string | null;
  hasCaptions: boolean;
  /** Where each camera sits in the recording (Decision 0016). */
  compositeLayout: CompositeLayout;
}

const fields = `debate_id AS "debateId", state, active_side AS "activeSide",
  turn_number AS "turnNumber", turn_deadline_at AS "turnDeadlineAt",
  remaining_ms AS "remainingMs", active_ms AS "activeMs",
  last_resumed_at AS "lastResumedAt", revision, incident,
  egress_id AS "egressId", recording_status AS "recordingStatus",
  recording_key AS "recordingKey", captions_vtt IS NOT NULL AS "hasCaptions",
  composite_layout AS "compositeLayout"`;

type Rules = {
  initial_speaking_time_seconds?: number;
  maximum_duration_seconds?: number;
};
/** A debate's turn length and maximum length, from its rules snapshot. */
export function timing(rules: Rules) {
  const turn = rules.initial_speaking_time_seconds;
  const maximum = rules.maximum_duration_seconds;
  if (
    !Number.isInteger(turn) ||
    !Number.isInteger(maximum) ||
    !turn ||
    !maximum ||
    turn < 10 ||
    maximum < turn * 2 ||
    maximum > 7200
  )
    throw new MediaConflictError(
      "event rules do not specify usable media timings",
    );
  return { turnMs: turn * 1000, maximumMs: maximum * 1000 };
}

/** A turn the clock started: whose microphone opens, none in an asker's turn. */
export interface TurnChange {
  debateId: string;
  side: "A" | "B" | null;
}

export function createMediaRepository(
  db: Pool,
  replayPublication?: { enabled: boolean; allowedRooms?: readonly string[] },
  // Decision 0018: copied into each debate's rules snapshot when it starts,
  // so flipping MIC_ENABLED never changes a debate already live.
  options: { micEnabled?: boolean } = {},
) {
  async function pauseWithClient(
    client: PoolClient,
    debateId: string,
    actorId: string | null,
    reason: string,
  ) {
    const current = await client.query<MediaState>(
      `SELECT ${fields} FROM debate_media WHERE debate_id = $1 FOR UPDATE`,
      [debateId],
    );
    const state = current.rows[0];
    if (!state || state.state !== "running")
      throw new MediaConflictError("debate is not running");
    const result = await client.query<MediaState>(
      `UPDATE debate_media SET state = 'paused',
      remaining_ms = GREATEST(0, EXTRACT(EPOCH FROM (turn_deadline_at - CURRENT_TIMESTAMP)) * 1000)::integer,
      active_ms = active_ms + GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_resumed_at)) * 1000)::integer,
      last_resumed_at = NULL, turn_deadline_at = NULL, incident = $2,
      revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1
      AND (SELECT status FROM debates WHERE id = $1) = 'live' RETURNING ${fields}`,
      [debateId, reason],
    );
    if (!result.rows[0]) throw new MediaConflictError("debate is not live");
    await client.query(
      `INSERT INTO event_history (debate_id, actor_user_id, action, from_status, to_status, reason)
      VALUES ($1, $2, 'media_paused', 'live', 'live', $3)`,
      [debateId, actorId, reason],
    );
    return result.rows[0];
  }
  // The media clock: ends the current turn and starts the next, or ends the
  // debate at its maximum length. Locks the debate row, then its media row.
  // Without endEarly it acts only once the turn's deadline has passed; with
  // it (Decision 0018, the asker ending their own turn) it acts now, after
  // endEarly accepts the running turn.
  async function advanceWithClient(
    client: PoolClient,
    debateId: string,
    endEarly?: (state: MediaState) => Promise<void>,
  ): Promise<{ ended: true } | { ended: false; turn: TurnChange } | null> {
    const eventResult = await client.query<{
      status: string;
      rulesSnapshot: Rules;
    }>(
      `SELECT status, rules_snapshot AS "rulesSnapshot" FROM debates WHERE id = $1 FOR UPDATE`,
      [debateId],
    );
    const event = eventResult.rows[0];
    if (!event || event.status !== "live") return null;
    const stateResult = await client.query<MediaState & { databaseNow: Date }>(
      `SELECT ${fields}, clock_timestamp() AS "databaseNow" FROM debate_media WHERE debate_id = $1 FOR UPDATE`,
      [debateId],
    );
    const state = stateResult.rows[0];
    if (
      !state ||
      state.state !== "running" ||
      !state.turnDeadlineAt ||
      (!endEarly &&
        new Date(state.turnDeadlineAt).getTime() >
          new Date(state.databaseNow).getTime())
    )
      return null;
    if (endEarly) await endEarly(state);
    const { turnMs, maximumMs } = timing(event.rulesSnapshot);
    const elapsed = Math.min(
      state.remainingMs ?? turnMs,
      Math.max(
        0,
        new Date(state.databaseNow).getTime() -
          new Date(state.lastResumedAt!).getTime(),
      ),
    );
    const activeMs = state.activeMs + elapsed;
    // Decision 0018: a debate that started with the mic on runs mic turns.
    const mic = micOn(event.rulesSnapshot)
      ? await planMicAdvance(client, {
          debateId,
          turnNumber: state.turnNumber,
          activeSide: state.activeSide!,
          activeMs,
          remainingMs:
            new Date(state.turnDeadlineAt).getTime() -
            new Date(state.databaseNow).getTime(),
          turnMs,
          maximumMs,
        })
      : null;
    if (mic ? mic.end : activeMs >= maximumMs) {
      await client.query(
        `UPDATE debates SET status = 'ended', live_ended_at = CURRENT_TIMESTAMP,
        ended_reason = 'maximum_duration', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [debateId],
      );
      await client.query(
        "UPDATE event_participants SET active = false WHERE debate_id = $1",
        [debateId],
      );
      await client.query(
        `UPDATE debate_media SET state = 'ended', active_side = NULL, turn_deadline_at = NULL,
        last_resumed_at = NULL, active_ms = $2,
        recording_status = CASE WHEN recording_status = 'recording' THEN 'processing' ELSE recording_status END,
        revision = revision + 1,
        updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1`,
        [debateId, activeMs],
      );
      await client.query(
        `INSERT INTO event_history (debate_id, action, from_status, to_status, reason)
        VALUES ($1, 'automatic_end', 'live', 'ended', 'maximum duration reached')`,
        [debateId],
      );
      return { ended: true };
    }
    const next =
      mic && !mic.end ? mic.side : state.activeSide === "A" ? "B" : "A";
    const nextMs =
      mic && !mic.end ? mic.nextMs : Math.min(turnMs, maximumMs - activeMs);
    await client.query(
      `UPDATE debate_media SET active_side = $2, turn_number = turn_number + 1,
      active_ms = $3, remaining_ms = $4, last_resumed_at = CURRENT_TIMESTAMP,
      turn_deadline_at = CURRENT_TIMESTAMP + ($4::integer * INTERVAL '1 millisecond'),
      revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1`,
      [debateId, next, activeMs, nextMs],
    );
    if (mic && !mic.end) await mic.record(client, state.turnNumber + 1);
    await client.query(
      `INSERT INTO event_history (debate_id, action, from_status, to_status, reason)
      VALUES ($1, 'turn_advanced', 'live', 'live', $2)`,
      [debateId, mic && !mic.end ? mic.reason : `side ${next} turn`],
    );
    return {
      ended: false,
      turn: { debateId, side: mic && !mic.end ? mic.speaking : next },
    };
  }
  const readSnapshot = createSharedRead<{
    state:
      | (Pick<
          MediaState,
          | "debateId"
          | "state"
          | "activeSide"
          | "turnNumber"
          | "turnDeadlineAt"
          | "remainingMs"
          | "activeMs"
          | "lastResumedAt"
          | "revision"
          | "recordingStatus"
          | "hasCaptions"
        > & {
          // Decision 0018: the debater speaking; none in a viewer's turns.
          speakingSide: "A" | "B" | null;
        })
      | null;
    eventStatus: string;
    automaticReplayPublication: boolean;
    streamRevision: string;
    serverNow: Date;
  } | null>();
  return Object.freeze({
    getPublicSnapshot(debateId: string) {
      return readSnapshot(debateId, async () => {
        const result = await db.query<
          Exclude<Awaited<ReturnType<typeof readSnapshot>>, null>
        >(
          `SELECT d.status AS "eventStatus",
          COALESCE($2::boolean AND NOT d.is_demo AND d.status IN ('ended','replay','finalized')
            AND m.state='ended' AND m.recording_status='ready' AND m.egress_id IS NOT NULL
            AND m.recording_key ~ '^debates/[0-9a-f-]{36}/[a-zA-Z0-9-]+[.]mp4$'
            AND split_part(m.recording_key,'/',2)=d.id::text, false) AS "automaticReplayPublication",
          COALESCE(r.cursor::text, '0') AS "streamRevision", clock_timestamp() AS "serverNow",
          CASE WHEN m.debate_id IS NULL THEN NULL ELSE json_build_object(
            'debateId',m.debate_id,'state',m.state,'activeSide',m.active_side,
            -- Decision 0018: the debater whose microphone the turn opens; none in
            -- a viewer's own turns, where activeSide is only the clock's side.
            'speakingSide',CASE WHEN EXISTS (SELECT 1 FROM mic_turns mt
              WHERE mt.debate_id=m.debate_id AND mt.turn_number=m.turn_number
                AND mt.kind IN ('question','followup','extq'))
              THEN NULL ELSE m.active_side END,
            'turnNumber',m.turn_number,'turnDeadlineAt',m.turn_deadline_at,
            'remainingMs',m.remaining_ms,'activeMs',m.active_ms,'lastResumedAt',m.last_resumed_at,
            'revision',m.revision,'recordingStatus',m.recording_status,'hasCaptions',m.captions_vtt IS NOT NULL) END AS state
          FROM debates d JOIN topics t ON t.id=d.topic_id
          LEFT JOIN debate_media m ON m.debate_id=d.id LEFT JOIN community_rooms r ON r.room_id=d.id
          WHERE d.id=$1 AND d.publication_state='published' AND t.publication_state='published'`,
          [
            debateId,
            Boolean(
              replayPublication?.enabled &&
              (replayPublication.allowedRooms === undefined ||
                replayPublication.allowedRooms.includes(
                  debateId.toLowerCase(),
                )),
            ),
          ],
        );
        return result.rows[0] ?? null;
      });
    },
    async get(debateId: string) {
      const result = await db.query<MediaState>(
        `SELECT ${fields} FROM debate_media WHERE debate_id = $1`,
        [debateId],
      );
      return result.rows[0] ?? null;
    },
    async getPublicEvent(debateId: string) {
      const result = await db.query<{
        status: string;
        publicationState: string;
        rulesSnapshot: Rules;
      }>(
        `SELECT d.status, d.publication_state AS "publicationState", d.rules_snapshot AS "rulesSnapshot"
         FROM debates d JOIN topics t ON t.id=d.topic_id WHERE d.id = $1
         AND t.publication_state='published'`,
        [debateId],
      );
      return result.rows[0] ?? null;
    },
    async sideFor(debateId: string, userId: string) {
      const result = await db.query<{ side: "A" | "B" }>(
        "SELECT side FROM event_participants WHERE debate_id = $1 AND user_id = $2",
        [debateId, userId],
      );
      return result.rows[0]?.side ?? null;
    },
    async checkDevice(
      debateId: string,
      userId: string,
      cameraOk: boolean,
      microphoneOk: boolean,
    ) {
      return withTransaction(db, async (client) => {
        const event = await client.query<{ status: string }>(
          "SELECT status FROM debates WHERE id = $1 FOR UPDATE",
          [debateId],
        );
        if (
          !event.rows[0] ||
          !["scheduled", "ready", "live"].includes(event.rows[0].status)
        )
          throw new MediaConflictError("event is not awaiting speakers");
        const participant = await client.query(
          "SELECT 1 FROM event_participants WHERE debate_id = $1 AND user_id = $2",
          [debateId, userId],
        );
        if (!participant.rows[0])
          throw new MediaNotFoundError("event not found");
        await client.query(
          `INSERT INTO media_device_checks (debate_id, user_id, camera_ok, microphone_ok)
          VALUES ($1, $2, $3, $4) ON CONFLICT (debate_id, user_id) DO UPDATE SET
          camera_ok = EXCLUDED.camera_ok, microphone_ok = EXCLUDED.microphone_ok, checked_at = CURRENT_TIMESTAMP`,
          [debateId, userId, cameraOk, microphoneOk],
        );
        return { cameraOk, microphoneOk };
      });
    },
    // The check taken before entering the live queue; the queue requires one in the last
    // 30 minutes (Decision 0011).
    async checkAccountDevice(
      userId: string,
      cameraOk: boolean,
      microphoneOk: boolean,
    ) {
      await db.query(
        `INSERT INTO account_device_checks (user_id, camera_ok, microphone_ok)
         VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET
         camera_ok = EXCLUDED.camera_ok, microphone_ok = EXCLUDED.microphone_ok,
         checked_at = CURRENT_TIMESTAMP`,
        [userId, cameraOk, microphoneOk],
      );
      return { cameraOk, microphoneOk };
    },
    async assertDeviceReady(debateId: string, userId: string) {
      const result = await db.query(
        `SELECT 1 FROM media_device_checks WHERE debate_id = $1 AND user_id = $2
        AND camera_ok AND microphone_ok AND checked_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes'`,
        [debateId, userId],
      );
      if (!result.rows[0])
        throw new MediaConflictError(
          "camera and microphone check required before readiness",
        );
    },
    async start(
      debateId: string,
      egressId: string,
      key: string,
      layout: CompositeLayout = "livekit-grid",
    ) {
      return withTransaction(db, async (client) => {
        const result = await client.query<{
          status: string;
          rulesSnapshot: Rules;
        }>(
          `SELECT status, rules_snapshot AS "rulesSnapshot" FROM debates WHERE id = $1 FOR UPDATE`,
          [debateId],
        );
        const event = result.rows[0];
        if (!event) throw new MediaNotFoundError("event not found");
        if (event.status !== "ready")
          throw new MediaConflictError("both speakers must be ready");
        const { turnMs } = timing(event.rulesSnapshot);
        // Decision 0018: the mic switch as this debate starts. A failed
        // earlier start may have left it on; it follows the switch now.
        if (options.micEnabled)
          await client.query(
            `UPDATE debates SET rules_snapshot = rules_snapshot || jsonb_build_object($2::text, true)
            WHERE id = $1`,
            [debateId, MIC_SNAPSHOT_KEY],
          );
        else if (micOn(event.rulesSnapshot))
          await client.query(
            "UPDATE debates SET rules_snapshot = rules_snapshot - $2::text WHERE id = $1",
            [debateId, MIC_SNAPSHOT_KEY],
          );
        const state = await client.query<MediaState>(
          `INSERT INTO debate_media
          (debate_id, state, active_side, turn_number, turn_deadline_at, remaining_ms,
           last_resumed_at, egress_id, recording_status, recording_key, composite_layout)
          VALUES ($1, 'running', 'A', 1, CURRENT_TIMESTAMP + ($3::integer * INTERVAL '1 millisecond'),
                  $3, CURRENT_TIMESTAMP, $2, 'recording', $4, $5) RETURNING ${fields}`,
          [debateId, egressId, turnMs, key, layout],
        );
        return state.rows[0]!;
      });
    },
    async undoFailedStart(debateId: string) {
      await db.query(
        `DELETE FROM debate_media WHERE debate_id = $1
        AND (SELECT status FROM debates WHERE id = $1) = 'ready'`,
        [debateId],
      );
    },
    async stop(debateId: string, reason: string) {
      return withTransaction(db, async (client) => {
        const current = await client.query<MediaState>(
          `SELECT ${fields} FROM debate_media WHERE debate_id = $1 FOR UPDATE`,
          [debateId],
        );
        const state = current.rows[0];
        if (!state) throw new MediaNotFoundError("media session not found");
        if (state.state === "ended") return state;
        const result = await client.query<MediaState>(
          `UPDATE debate_media SET state = 'ended', active_side = NULL,
          active_ms = active_ms + CASE WHEN state = 'running' THEN GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_resumed_at)) * 1000)::integer ELSE 0 END,
          last_resumed_at = NULL, turn_deadline_at = NULL,
          recording_status = CASE WHEN recording_status = 'recording' THEN 'processing' ELSE recording_status END,
          incident = COALESCE(incident, $2),
          revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1 RETURNING ${fields}`,
          [debateId, reason],
        );
        return result.rows[0]!;
      });
    },
    pauseWithClient,
    async pause(debateId: string, actorId: string | null, reason: string) {
      return withTransaction(db, (client) =>
        pauseWithClient(client, debateId, actorId, reason),
      );
    },
    async resume(debateId: string, actorId: string, revision: number) {
      return withTransaction(db, async (client) => {
        const result = await client.query<MediaState>(
          `UPDATE debate_media SET state = 'running',
          turn_deadline_at = CURRENT_TIMESTAMP + (remaining_ms * INTERVAL '1 millisecond'),
          last_resumed_at = CURRENT_TIMESTAMP, incident = NULL, revision = revision + 1,
          updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1 AND state = 'paused'
          AND recording_status = 'recording' AND revision = $2
          AND (SELECT status FROM debates WHERE id = $1) = 'live' RETURNING ${fields}`,
          [debateId, revision],
        );
        if (!result.rows[0])
          throw new MediaConflictError(
            "media state changed; refresh before resuming",
          );
        await client.query(
          `INSERT INTO event_history (debate_id, actor_user_id, action, from_status, to_status, reason)
          VALUES ($1, $2, 'media_resumed', 'live', 'live', 'operator resumed after incident')`,
          [debateId, actorId],
        );
        return result.rows[0];
      });
    },
    /**
     * Decision 0019, founder decision 4: an operator turns off the camera and
     * voice of the viewer who holds the live mic, for the rest of that mic.
     * The cut is the event_history row, read by the permission loop
     * (operations.ts) and the asker's token (mic/asker-media.ts) from the
     * mic's start on; typing stays open to the asker.
     */
    async cutAsker(debateId: string, actorId: string, reason: string) {
      return withTransaction(db, async (client) => {
        const seam = (
          await client.query<{ micId: string }>(
            `SELECT mt.mic_id AS "micId" FROM debate_media m
            JOIN debates d ON d.id=m.debate_id
            JOIN mic_turns mt ON mt.debate_id=m.debate_id AND mt.turn_number=m.turn_number
              AND mt.kind<>'resume'
            JOIN mic_mics mm ON mm.id=mt.mic_id AND mm.state='live'
            WHERE m.debate_id=$1 AND m.state IN ('running','paused') AND d.status='live'
              AND m.composite_layout='sides-seam-v1'
            FOR UPDATE OF m`,
            [debateId],
          )
        ).rows[0];
        if (!seam)
          throw new MediaConflictError("no asker holds the mic in this debate");
        // clock_timestamp(): later than the mic's start even when this
        // transaction began before that start committed.
        await client.query(
          `INSERT INTO event_history (debate_id, actor_user_id, action, from_status, to_status, reason, occurred_at)
          VALUES ($1, $2, 'mic_asker_cut', 'live', 'live', $3, clock_timestamp())`,
          [debateId, actorId, reason],
        );
        // The revision tells every page to read the debate again.
        await client.query(
          `UPDATE debate_media SET revision=revision+1, updated_at=CURRENT_TIMESTAMP
          WHERE debate_id=$1`,
          [debateId],
        );
        return { micId: seam.micId };
      });
    },
    async tick() {
      const due = await db.query<{
        debateId: string;
      }>(`SELECT debate_id AS "debateId" FROM debate_media
        WHERE state = 'running' AND turn_deadline_at <= CURRENT_TIMESTAMP ORDER BY turn_deadline_at, debate_id LIMIT 50`);
      const turns: TurnChange[] = [];
      const ended: string[] = [];
      for (const { debateId } of due.rows) {
        const result = await withTransaction(db, (client) =>
          advanceWithClient(client, debateId),
        );
        if (result?.ended) ended.push(debateId);
        else if (result) turns.push(result.turn);
      }
      return { turns, ended };
    },
    advanceWithClient,
    async claimRecordingStops() {
      const result = await db.query<{ debateId: string; egressId: string }>(
        `WITH due AS (
          SELECT debate_id FROM debate_media WHERE state = 'ended' AND recording_status = 'processing'
            AND egress_id IS NOT NULL
            AND (stop_requested_at IS NULL OR stop_requested_at < CURRENT_TIMESTAMP - INTERVAL '60 seconds')
            AND (stop_retry_at IS NULL OR stop_retry_at <= CURRENT_TIMESTAMP)
          ORDER BY updated_at LIMIT 20 FOR UPDATE SKIP LOCKED
        ) UPDATE debate_media AS m SET stop_requested_at = CURRENT_TIMESTAMP,
          stop_retry_at = NULL, updated_at = CURRENT_TIMESTAMP FROM due
          WHERE m.debate_id = due.debate_id RETURNING m.debate_id AS "debateId", m.egress_id AS "egressId"`,
      );
      return result.rows;
    },
    async recordingStopFailed(debateId: string) {
      await db.query(
        `UPDATE debate_media SET stop_requested_at = NULL,
          stop_retry_at = CURRENT_TIMESTAMP + INTERVAL '30 seconds',
          incident = 'Recording stop request failed; retrying automatically.',
          revision = revision + 1, updated_at = CURRENT_TIMESTAMP
          WHERE debate_id = $1 AND state = 'ended' AND recording_status = 'processing'`,
        [debateId],
      );
    },
    async pendingRecordingResults(
      after = "00000000-0000-0000-0000-000000000000",
    ) {
      const result = await db.query<{
        debateId: string;
        egressId: string;
        key: string;
      }>(
        `SELECT debate_id AS "debateId",egress_id AS "egressId",recording_key AS key FROM debate_media
        WHERE state='ended' AND recording_status='processing' AND egress_id IS NOT NULL AND recording_key IS NOT NULL
          AND debate_id > $1
          AND updated_at < clock_timestamp()-INTERVAL '10 seconds'
        ORDER BY debate_id LIMIT 5`,
        [after],
      );
      return result.rows;
    },
    async recordingEnded(
      egressId: string,
      success: boolean,
      key: string | null,
      // Decision 0012: when the recording file starts, as LiveKit reports
      // it; replay positions are measured from it. Written first and
      // idempotently, so a retried completion still records it.
      startedAt: Date | null = null,
    ) {
      if (success && startedAt)
        await db.query(
          `INSERT INTO recording_clocks (debate_id, egress_id, started_at)
          SELECT debate_id, egress_id, $3 FROM debate_media
          WHERE egress_id = $1 AND recording_key = $2
            AND recording_status IN ('recording', 'processing', 'ready')
          ON CONFLICT (debate_id) DO NOTHING`,
          [egressId, key, startedAt],
        );
      const result = await db.query<MediaState>(
        `UPDATE debate_media SET recording_status = CASE
          WHEN $2 = 'ready' AND state <> 'ended' THEN 'failed'
          ELSE $2 END,
        recording_key = CASE
          WHEN $2 = 'ready' AND state = 'ended' THEN $3
          ELSE NULL END,
        revision = revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE egress_id = $1 AND recording_status IN ('recording', 'processing')
          AND ($2 = 'failed' OR recording_key = $3) RETURNING ${fields}`,
        [egressId, success ? "ready" : "failed", success ? key : null],
      );
      return result.rows[0] ?? null;
    },
    async recordingFailed(egressId: string) {
      const result = await db.query<MediaState>(
        `UPDATE debate_media SET recording_status = 'failed',
        revision = revision + 1 WHERE egress_id = $1 AND recording_status = 'recording' RETURNING ${fields}`,
        [egressId],
      );
      return result.rows[0] ?? null;
    },
    async captions(debateId: string) {
      const result = await db.query<{ captionsVtt: string }>(
        `SELECT captions_vtt AS "captionsVtt" FROM debate_media
        WHERE debate_id = $1 AND recording_status = 'ready'`,
        [debateId],
      );
      return result.rows[0]?.captionsVtt ?? null;
    },
    async setCaptions(debateId: string, vtt: string) {
      const result = await db.query(
        `UPDATE debate_media SET captions_vtt = $2, revision = revision + 1,
        updated_at = CURRENT_TIMESTAMP WHERE debate_id = $1 AND recording_status = 'ready' RETURNING debate_id`,
        [debateId, vtt],
      );
      if (!result.rows[0])
        throw new MediaConflictError(
          "recording must be ready before captions are published",
        );
    },
  });
}
