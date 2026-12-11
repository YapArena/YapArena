import type { Pool } from "pg";
import { withTransaction } from "../../platform/transaction.ts";
import { assertActiveSession } from "../../platform/auth/sessions.ts";
import { CoinOperationError } from "../account-wallet/external-operations.ts";
import type { SandboxContext } from "../account-wallet/sandbox-repository.ts";
import type { PublishSource } from "../media/provider.ts";
import { askerKind, micOn, type MicTurnKind } from "./turn-kinds.ts";
import { MicError } from "./rules.ts";

// Decision 0019, founder decision 4, as built on 2026-12-11: the viewer who
// holds the live mic may show their camera and speak, from the mic's question
// to its last answer (the seam). Mounted only with NOIR_UI_ENABLED and
// MIC_ENABLED, and only a debate recorded with the seam layout gives one: its
// rules snapshot has the mic on and its recording shows the asker.
//
// The grant is a short LiveKit token for `asker-<mic id>` that publishes and
// subscribes to nothing else. What it may publish is what the durable state
// allows now, the same rule as the permission loop's (media/operations.ts):
// the camera all through the exchange, the microphone in the asker's own
// turns, nothing while the debate is paused, and no token at all once an
// operator cut them. The loop changes those permissions as the turns move on
// and removes the asker from the room when the mic ends, the debate ends or
// an operator cuts them.

export interface AskerGrant {
  token: string;
  url: string;
  sources: PublishSource[];
}

export function createAskerMedia(options: {
  database: Pool;
  publicUrl: string;
  mint: (
    debateId: string,
    micId: string,
    sources: PublishSource[],
  ) => Promise<string>;
}) {
  return Object.freeze({
    async grant(context: SandboxContext, debateId: string) {
      const seat = await withTransaction(options.database, async (client) => {
        // Session first, as every account write does.
        const session = await assertActiveSession(
          client,
          context.userId,
          context.sessionTokenHash,
        );
        if (
          context.expectedSessionId !== undefined &&
          session.id !== context.expectedSessionId
        )
          throw new CoinOperationError(
            "account context changed; refresh balances and review again",
            409,
            "session_changed",
          );
        return (
          await client.query<{
            micId: string;
            kind: MicTurnKind;
            state: "running" | "paused";
            holder: string;
            rules: unknown;
            cut: boolean;
          }>(
            `SELECT mt.mic_id AS "micId", mt.kind, m.state, mm.holder_id::text AS holder,
              d.rules_snapshot AS rules,
              EXISTS (SELECT 1 FROM event_history e WHERE e.debate_id=m.debate_id
                AND e.action='mic_asker_cut' AND e.occurred_at>=r.started_at) AS cut
            FROM debate_media m JOIN debates d ON d.id=m.debate_id
            JOIN topics t ON t.id=d.topic_id
            JOIN mic_turns mt ON mt.debate_id=m.debate_id AND mt.turn_number=m.turn_number
              AND mt.kind<>'resume'
            JOIN mic_mics mm ON mm.id=mt.mic_id AND mm.state='live'
            JOIN mic_runs r ON r.mic_id=mt.mic_id
            WHERE m.debate_id=$1 AND m.state IN ('running','paused')
              AND m.composite_layout='sides-seam-v1' AND d.status='live'
              AND d.publication_state='published' AND t.publication_state='published'`,
            [debateId],
          )
        ).rows[0];
      });
      if (!seat || !micOn(seat.rules))
        throw new MicError("no asker has a camera in this debate now");
      if (seat.holder !== context.userId)
        throw new MicError(
          "only the asker can do this while they hold the mic",
          403,
        );
      // Gone for the rest of this mic: the page stops asking.
      if (seat.cut)
        throw new MicError("a moderator turned off your camera and voice", 410);
      const sources: PublishSource[] =
        seat.state !== "running" ? [] : askerKind(seat.kind) ? [1, 2] : [1];
      return {
        token: await options.mint(debateId, seat.micId, sources),
        url: options.publicUrl,
        sources,
      } satisfies AskerGrant;
    },
  });
}
export type AskerMedia = ReturnType<typeof createAskerMedia>;
