// Decision 0019, founder decision 4: the seam opens for a viewer who holds the
// mic, with their camera and voice (frontend/seam-model.ts), and the page
// egress records shows them between the debaters
// (frontend/recording-template-model.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const {
  SEAM_CLOSE_MS,
  SEAM_OPEN_MS,
  askerPublish,
  choiceKey,
  nextSeamState,
  parseChoice,
  seamView,
  seatLook,
  seatLookWords,
} = await import("../public/seam-model.js");
const { SEAM_LAYOUT, seamAsker, seamLook } =
  await import("../public/recording-template-model.js");

const micId = "44444440-4444-4444-8444-444444444444";
const turn = (kind, extra = {}) => ({
  turnNumber: 4,
  micId,
  kind,
  speaker: ["question", "followup", "extq"].includes(kind) ? "asker" : "A",
  side: "A",
  asker: "jordan-k",
  target: "A",
  text: "Who pays for the buses?",
  deadline: "2026-12-11T12:00:00.000Z",
  ...extra,
});
const mic = (current, seam = true) => ({
  debateId: "d",
  enabled: true,
  list: null,
  mics: [],
  fund: null,
  turn: current,
  turns: [],
  ...(seam ? { seam: true } : {}),
});

describe("the seam", () => {
  it("opens from the question to the last answer, never on resume", () => {
    for (const kind of ["question", "answer", "followup", "answer2", "extq"])
      assert.ok(seamView(mic(turn(kind)), null), kind);
    assert.equal(seamView(mic(turn("resume")), null), null);
    assert.equal(seamView(mic(null), null), null);
    assert.equal(seamView(null, null), null);
  });

  it("stays shut where the server gives askers no camera (Noir off)", () => {
    assert.equal(seamView(mic(turn("question"), false), null), null);
  });

  it("names the asker by the mic, never by an account", () => {
    const view = seamView(mic(turn("question")), { mics: [micId] });
    assert.deepEqual(view, {
      micId,
      turnNumber: 4,
      identity: `asker-${micId}`,
      asker: "jordan-k",
      mine: true,
      askerTurn: true,
      paused: false,
    });
    const answer = seamView(mic(turn("answer", { deadline: null })), {
      mics: [],
    });
    assert.equal(answer.mine, false);
    assert.equal(answer.askerTurn, false);
    assert.equal(answer.paused, true);
  });

  it("opens once and closes once, with no closing under reduced motion", () => {
    assert.equal(SEAM_OPEN_MS, 700);
    assert.equal(SEAM_CLOSE_MS, 600);
    assert.equal(nextSeamState(null, true, false), "open");
    assert.equal(nextSeamState("open", true, false), "open");
    assert.equal(nextSeamState("open", false, false), "closing");
    assert.equal(nextSeamState("closing", false, false), "closing");
    assert.equal(nextSeamState("closing", true, false), "open");
    assert.equal(nextSeamState("open", false, true), null);
    assert.equal(nextSeamState(null, false, false), null);
  });
});

describe("the asker's camera and voice", () => {
  it("keeps the choice made before Fire for this debate only", () => {
    assert.equal(choiceKey("d1"), "yaparena-mic-media:d1");
    for (const choice of ["camera", "voice", "text"])
      assert.equal(parseChoice(choice), choice);
    for (const other of [null, "", "screen", "CAMERA"])
      assert.equal(parseChoice(other), null);
  });

  it("publishes only what the asker wants and the server allows", () => {
    const want = { cameraWanted: true, microphoneWanted: true };
    assert.deepEqual(askerPublish({ ...want, sources: [1, 2] }), {
      camera: true,
      microphone: true,
    });
    // The debater's answer: the camera stays, the microphone closes.
    assert.deepEqual(askerPublish({ ...want, sources: [1] }), {
      camera: true,
      microphone: false,
    });
    // Paused: nothing.
    assert.deepEqual(askerPublish({ ...want, sources: [] }), {
      camera: false,
      microphone: false,
    });
    assert.deepEqual(
      askerPublish({
        cameraWanted: false,
        microphoneWanted: true,
        sources: [1, 2],
      }),
      { camera: false, microphone: true },
    );
  });

  it("shows their camera, else their voice, else their typed words", () => {
    assert.equal(seatLook({ camera: true, voice: true }), "camera");
    assert.equal(seatLook({ camera: false, voice: true }), "voice");
    assert.equal(seatLook({ camera: false, voice: false }), "typed");
    assert.equal(seatLookWords("voice", true), "Camera off");
    assert.equal(seatLookWords("voice", false), "Voice only");
    assert.equal(seatLookWords("typed", false), "Typed");
    assert.equal(seatLookWords("camera", true), "");
  });
});

describe("the recorded seam", () => {
  const seats = { A: "speaker-a", B: "speaker-b" };

  it("opens for the asker the seated speakers name", () => {
    assert.equal(SEAM_LAYOUT, "sides-seam-v1");
    const named = { "speaker-a": { seam: "asker-1" }, "speaker-b": {} };
    assert.equal(
      seamAsker(seats, (identity) => named[identity]),
      "asker-1",
    );
    const onlyB = { "speaker-b": { seam: "asker-2" } };
    assert.equal(
      seamAsker(seats, (identity) => onlyB[identity]),
      "asker-2",
    );
  });

  it("stays shut with no name, an empty one or a speaker's name", () => {
    for (const seam of [undefined, "", "speaker-b", "user-1"])
      assert.equal(
        seamAsker(seats, () => (seam === undefined ? {} : { seam })),
        null,
        `${seam}`,
      );
    assert.equal(
      seamAsker({ A: null, B: null }, () => ({ seam: "asker-1" })),
      null,
    );
  });

  it("records the asker's camera, else an orange ring for their voice", () => {
    assert.equal(seamLook({ camera: true, voice: true }), "camera");
    assert.equal(seamLook({ camera: false, voice: true }), "voice");
    assert.equal(seamLook({ camera: false, voice: false }), "none");
    assert.equal(seamLook(null), "none");
  });
});
