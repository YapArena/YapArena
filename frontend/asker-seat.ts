// Decision 0019, founder decision 4: what the asker's seat shows on this
// page. The asker's own page shows their own camera and voice as they send
// them (frontend/media-asker.ts); every other page shows what arrives from
// the room (frontend/media-entry.ts). Both run in the media bundle and share
// this module.
import { seatLook, seatLookWords } from "./seam-model.js";

/** The asker identities this page publishes as; its viewer never plays them. */
export const ownAskers = new Set<string>();

export interface SeatState {
  camera: boolean;
  voice: boolean;
  /** Their microphone is on air but muted. */
  muted: boolean;
  /** Whether they have a camera at all (off) or speak only. */
  cameraWanted: boolean;
}

const nobody: SeatState = {
  camera: false,
  voice: false,
  muted: false,
  cameraWanted: false,
};
let local: SeatState | null = null;
let remote: SeatState = nobody;

/** The asker's own state on their own page, or null on anyone else's. */
export function setLocalSeat(state: SeatState | null) {
  local = state;
  paintSeat();
}

/** What arrives from the room. */
export function setRemoteSeat(state: SeatState) {
  remote = state;
  paintSeat();
}

function paintSeat() {
  const seat = document.querySelector<HTMLElement>("[data-mic-seat]");
  if (!seat) return;
  const state = local ?? remote;
  const look = seatLook(state);
  if (seat.dataset.look !== look) seat.dataset.look = look;
  seat.toggleAttribute("data-muted", state.muted);
  const words = seat.querySelector("[data-mic-seat-look]");
  const said = seatLookWords(look, state.cameraWanted);
  if (words && words.textContent !== said) words.textContent = said;
  const tag = seat.querySelector("[data-mic-seat-tag]");
  const named = state.muted ? "Muted" : local ? "On air" : "Yapper";
  if (tag && tag.textContent !== named) tag.textContent = named;
}
