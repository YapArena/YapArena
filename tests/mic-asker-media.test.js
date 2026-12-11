// Decision 0019, founder decision 4: the token that lets the viewer who holds
// the live mic show their camera and speak (src/features/mic/asker-media.ts),
// against a fake database. The SQL itself runs in CI's PostgreSQL suites.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAskerMedia } from "../dist/features/mic/asker-media.js";

const debateId = "33333333-3333-4333-8333-333333333333";
const micId = "44444444-4444-4444-8444-444444444444";
const context = {
  userId: "7",
  sessionTokenHash: "hash",
  expectedSessionId: "9",
};

function fixture(seat, session = { id: "9" }) {
  const queries = [];
  const minted = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (sql.includes("FROM sessions s"))
        return { rows: session ? [session] : [] };
      if (sql.includes("FROM debate_media m"))
        return { rows: seat ? [seat] : [] };
      return { rows: [] };
    },
    release() {},
  };
  const media = createAskerMedia({
    database: { connect: async () => client },
    publicUrl: "wss://live.example",
    mint: async (...args) => {
      minted.push(args);
      return "synthetic.asker.token";
    },
  });
  return { media, queries, minted };
}
const seat = (extra = {}) => ({
  micId,
  kind: "question",
  state: "running",
  holder: "7",
  rules: { mic_enabled: true },
  cut: false,
  ...extra,
});

describe("the asker's camera and voice grant", () => {
  it("lets the holder publish their camera and microphone in their own turns", async () => {
    const { media, queries, minted } = fixture(seat());
    assert.deepEqual(await media.grant(context, debateId), {
      token: "synthetic.asker.token",
      url: "wss://live.example",
      sources: [1, 2],
    });
    assert.deepEqual(minted, [[debateId, micId, [1, 2]]]);
    const read = queries.find(({ sql }) => sql.includes("FROM debate_media m"));
    assert.deepEqual(read.values, [debateId]);
    // Only a seam-layout recording, a live published debate and a live mic.
    assert.match(read.sql, /composite_layout='sides-seam-v1'/);
    assert.match(read.sql, /mm\.state='live'/);
    assert.match(read.sql, /kind<>'resume'/);
  });

  it("keeps the camera only in the debater's answers, and nothing while paused", async () => {
    for (const kind of ["followup", "extq"])
      assert.deepEqual(
        (await fixture(seat({ kind })).media.grant(context, debateId)).sources,
        [1, 2],
      );
    for (const kind of ["answer", "answer2", "exta"])
      assert.deepEqual(
        (await fixture(seat({ kind })).media.grant(context, debateId)).sources,
        [1],
      );
    assert.deepEqual(
      (await fixture(seat({ state: "paused" })).media.grant(context, debateId))
        .sources,
      [],
    );
  });

  it("refuses anyone else, a cut asker, a debate without the mic and a changed session", async () => {
    for (const [current, status] of [
      [seat({ holder: "8" }), 403],
      [seat({ cut: true }), 410],
      [seat({ rules: {} }), 409],
      [null, 409],
    ]) {
      const { media, minted } = fixture(current);
      await assert.rejects(media.grant(context, debateId), (error) => {
        assert.equal(error.status, status);
        return true;
      });
      assert.deepEqual(minted, []);
    }
    const { media, minted } = fixture(seat(), { id: "10" });
    await assert.rejects(media.grant(context, debateId), (error) => {
      assert.equal(error.code, "session_changed");
      return true;
    });
    await assert.rejects(
      fixture(seat(), null).media.grant(context, debateId),
      /session is unavailable/,
    );
    assert.deepEqual(minted, []);
  });
});
