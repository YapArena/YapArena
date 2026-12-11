// Decision 0019, founder decision 4 (built 2026-12-11): the seam. While a
// viewer holds the live mic of a debate that gives askers a camera and a
// voice (the public mic read says `seam: true`), the seam between the two
// debaters opens for them: 38/24/38 upright on a phone, 36/28/36 wide. It
// opens once, at the asker's question, and closes once, after the debater's
// last answer. This module is the rules only, in plain values, so Node tests
// can check them; frontend/mic.ts opens the seam and frontend/media-asker.ts
// carries the asker's own camera and voice.
import type { MicOwn, MicPublic } from "./mic-model.js";

/** How long the seam takes to open and to close, as the prototype has it. */
export const SEAM_OPEN_MS = 700;
export const SEAM_CLOSE_MS = 600;

export interface SeamView {
  micId: string;
  /** The exchange's turn on the clock now. */
  turnNumber: number;
  /** The asker's LiveKit identity (never an account id). */
  identity: string;
  /** The asker's public handle, or null when they have none. */
  asker: string | null;
  /** Whether the signed-in viewer is the asker. */
  mine: boolean;
  /** The asker's own turn: their microphone may open. */
  askerTurn: boolean;
  /** The clock is stopped: nobody publishes. */
  paused: boolean;
}

/**
 * The seam, or null while it is closed: from the live mic's question to its
 * last answer (every mic turn but the resume turn), only where the server
 * gives the asker a camera and a voice.
 */
export function seamView(
  mic: MicPublic | null,
  own: MicOwn | null,
): SeamView | null {
  const turn = mic?.turn;
  if (!mic?.seam || !turn || turn.kind === "resume") return null;
  return {
    micId: turn.micId,
    turnNumber: turn.turnNumber,
    identity: `asker-${turn.micId}`,
    asker: turn.asker,
    mine: Boolean(own?.mics.includes(turn.micId)),
    askerTurn: turn.speaker === "asker",
    paused: turn.deadline === null,
  };
}

/**
 * How the seam moves between reads: "open" while it is open, "closing" for
 * the 0.6 s it takes to close, then null. Reduced motion skips "closing".
 */
export type SeamState = "open" | "closing" | null;
export function nextSeamState(
  current: SeamState,
  open: boolean,
  reducedMotion: boolean,
): SeamState {
  if (open) return "open";
  if (current === "open" && !reducedMotion) return "closing";
  return current === "closing" ? "closing" : null;
}

/** How the asker chose to go on, before they fired. */
export type MediaChoice = "camera" | "voice" | "text";
export const choiceKey = (debateId: string) => `yaparena-mic-media:${debateId}`;
export function parseChoice(value: string | null): MediaChoice | null {
  return value === "camera" || value === "voice" || value === "text"
    ? value
    : null;
}

/** LiveKit's track sources: 1 is the camera, 2 the microphone. */
export const CAMERA_SOURCE = 1;
export const MICROPHONE_SOURCE = 2;

/**
 * What the asker's own client publishes: what they want, within what the
 * server allows now (the token's and the room's permissions).
 */
export function askerPublish(input: {
  cameraWanted: boolean;
  microphoneWanted: boolean;
  sources: readonly number[];
}) {
  return {
    camera: input.cameraWanted && input.sources.includes(CAMERA_SOURCE),
    microphone:
      input.microphoneWanted && input.sources.includes(MICROPHONE_SOURCE),
  };
}

/** What the seat shows: the asker's camera, their voice, or their words. */
export type SeatLook = "camera" | "voice" | "typed";
export function seatLook(input: { camera: boolean; voice: boolean }): SeatLook {
  return input.camera ? "camera" : input.voice ? "voice" : "typed";
}

/** The words under the asker's picture while their voice is all there is. */
export function seatLookWords(look: SeatLook, cameraWanted: boolean) {
  if (look === "voice") return cameraWanted ? "Camera off" : "Voice only";
  if (look === "typed") return "Typed";
  return "";
}
