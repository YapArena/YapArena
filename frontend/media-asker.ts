// Decision 0019, founder decision 4 (built 2026-12-11): the camera and voice
// of the viewer who borrows the mic, on their own page. While the seam is
// open for their mic (frontend/seam-model.ts) this opens a second LiveKit
// Room that only publishes, as the live outline's data room only listens
// (frontend/live-outline.ts), so the asker's viewer connection never drops.
// The token comes from POST /api/debates/:id/mic/media (the mic router's
// guards) and lets them publish what the server allows now: the camera all
// through the exchange, the microphone in their own turns, nothing while the
// debate is paused. The server changes those permissions as turns move on and
// removes them at the end of the mic, at the debate's end or on an
// operator's cut; this module follows (ParticipantPermissionsChanged, as
// media-entry.ts does for speakers) and never asks again for that mic.
//
// How they go on was chosen before they fired (frontend/mic.ts asks for the
// devices first and keeps the answer in sessionStorage); the camera and mute
// keys change it. Typing their question stays open as before.
import {
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type LocalVideoTrack,
} from "livekit-client";
import { api, apiErrorStatus } from "./lib/api.js";
import { readSummary } from "./lib/coins.js";
import { onMic } from "./mic-state.js";
import { speakerCameraOptions } from "./media-speaker.js";
import { ownAskers, setLocalSeat } from "./asker-seat.js";
import {
  askerPublish,
  choiceKey,
  parseChoice,
  seamView,
  type SeamView,
} from "./seam-model.js";

interface AskerGrant {
  token: string;
  url: string;
  sources: number[];
}

/** A failed grant or connection is tried again this often, a few times. */
const RETRY_MS = 3000;
const RETRIES = 3;

export function startAskerMedia(arena: HTMLElement, debateId: string) {
  const keys = arena.querySelector<HTMLElement>("[data-mic-media]");
  const cameraKey = keys?.querySelector<HTMLButtonElement>("[data-mic-camera]");
  const muteKey = keys?.querySelector<HTMLButtonElement>("[data-mic-mute]");
  const note = keys?.querySelector<HTMLElement>("[data-mic-media-note]");
  const picture = arena.querySelector<HTMLElement>("[data-mic-seat-picture]");
  const cut = document.querySelector<HTMLButtonElement>(
    '[data-media-action="cut-asker"]',
  );
  if (!keys || !cameraKey || !muteKey || !note || !picture) return;

  let view: SeamView | null = null;
  let room: Room | null = null;
  let joining = false;
  let joinedMic: string | null = null;
  // The mic this page stopped trying for: the server removed or refused it.
  let stopped: { micId: string; words: string } | null = null;
  let failures = 0;
  let retryTimer = 0;
  let cameraWanted = false;
  let microphoneWanted = false;
  let preview: HTMLVideoElement | null = null;
  let previewTrack: LocalVideoTrack | null = null;
  let failedTurn = -1;

  const setText = (node: Element, text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };

  onMic(debateId, (shared) => {
    view = seamView(shared.mic, shared.own);
    // The operator's cut shows while an asker holds the seam.
    if (cut) cut.hidden = !view;
    void sync();
  });
  window.addEventListener("pagehide", () => void leave());

  async function sync() {
    const mine = view?.mine && view.micId !== stopped?.micId ? view : null;
    if (!mine) {
      if (view?.mine && stopped) paint(stopped.words);
      else keys!.hidden = true;
      if (room || joinedMic) await leave();
      if (!view?.mine) setLocalSeat(null);
      return;
    }
    keys!.hidden = false;
    if (joinedMic !== mine.micId) {
      // A new mic: start from how they chose to go on before firing.
      await leave();
      joinedMic = mine.micId;
      let choice = null;
      try {
        choice = parseChoice(sessionStorage.getItem(choiceKey(debateId)));
      } catch {
        // Without storage they start with their camera and mic off.
      }
      cameraWanted = choice === "camera";
      microphoneWanted = choice === "camera" || choice === "voice";
    }
    // Each turn of the exchange may try a few times; no more.
    if (failedTurn !== mine.turnNumber) {
      failedTurn = mine.turnNumber;
      failures = 0;
    }
    if (!room && !joining && failures <= RETRIES && !retryTimer)
      await join(mine);
    apply();
  }

  async function join(want: SeamView) {
    joining = true;
    paint("Connecting your camera and mic…");
    let next: Room | null = null;
    try {
      const summary = await readSummary(15_000);
      const grant = await api<AskerGrant>(
        `/api/debates/${encodeURIComponent(debateId)}/mic/media`,
        {
          method: "POST",
          cache: "no-store",
          headers: { "X-YapArena-Session": summary.sessionId },
          json: {},
          timeout: 15_000,
        },
      );
      if (view?.micId !== want.micId || !view.mine) return;
      next = new Room({ adaptiveStream: false, dynacast: false });
      const current = next;
      ownAskers.add(want.identity);
      current
        .on(RoomEvent.ParticipantPermissionsChanged, (_prior, participant) => {
          if (room === current && participant === current.localParticipant)
            apply();
        })
        .on(RoomEvent.LocalTrackPublished, () => room === current && paint())
        .on(RoomEvent.LocalTrackUnpublished, () => room === current && paint())
        .on(RoomEvent.TrackMuted, () => room === current && paint())
        .on(RoomEvent.TrackUnmuted, () => room === current && paint())
        .on(RoomEvent.Disconnected, (reason) => {
          if (room !== current) return;
          room = null;
          stopPreview();
          if (reason === DisconnectReason.PARTICIPANT_REMOVED)
            stopped = {
              micId: want.micId,
              words:
                "Your camera and mic are off for the rest of this mic. You can still type.",
            };
          else if (reason === DisconnectReason.DUPLICATE_IDENTITY)
            stopped = {
              micId: want.micId,
              words: "Your camera and mic moved to another tab.",
            };
          if (stopped?.micId === want.micId) void sync();
          else retryLater();
        });
      await current.connect(grant.url, grant.token, { autoSubscribe: false });
      if (view?.micId !== want.micId || !view.mine) {
        await current.disconnect(true);
        return;
      }
      room = current;
      failures = 0;
    } catch (error) {
      if (next && room !== next) void next.disconnect(true);
      ownAskers.delete(want.identity);
      const status = apiErrorStatus(error);
      if (status === 410)
        stopped = {
          micId: want.micId,
          words:
            "A moderator turned off your camera and mic. You can still type.",
        };
      // Refused: not theirs now, or not yet. The next turn tries again.
      else if (status === 403 || status === 409) failures = RETRIES;
      if (stopped?.micId !== want.micId) retryLater();
    } finally {
      joining = false;
    }
    if (stopped?.micId === want.micId) void sync();
    else paint();
  }

  function retryLater() {
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    if (++failures > RETRIES) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      void sync();
    }, RETRY_MS);
  }

  async function leave() {
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    const current = room;
    room = null;
    stopPreview();
    if (current) {
      ownAskers.delete(current.localParticipant.identity);
      await current.disconnect(true).catch(() => {});
    }
    if (!joining) joinedMic = null;
  }

  /** Publishes what they want, within what the server allows now. */
  function apply() {
    const current = room;
    if (!current) return paint();
    const permission = current.localParticipant.permissions;
    const want = askerPublish({
      cameraWanted,
      microphoneWanted,
      sources: permission?.canPublish ? permission.canPublishSources : [],
    });
    const local = current.localParticipant;
    void local
      .setCameraEnabled(want.camera, speakerCameraOptions())
      .catch((error: unknown) => refused(error, "camera"));
    void local
      .setMicrophoneEnabled(want.microphone)
      .catch((error: unknown) => refused(error, "microphone"));
    paint();
  }

  function refused(error: unknown, device: "camera" | "microphone") {
    if (device === "camera") cameraWanted = false;
    else microphoneWanted = false;
    paint(
      error instanceof Error && error.name === "NotAllowedError"
        ? `Your browser didn't allow the ${device}. You can still type.`
        : `Your ${device} isn't available. You can still type.`,
    );
    apply();
  }

  function stopPreview() {
    if (preview) {
      previewTrack?.detach(preview);
      preview.remove();
    }
    preview = null;
    previewTrack = null;
  }

  function on(publication: LocalTrackPublication | undefined) {
    return Boolean(publication?.track && !publication.isMuted);
  }

  /** The keys, the line under them and the seat, from what is sent now. */
  function paint(words?: string) {
    const current = room;
    const local = current?.localParticipant;
    const permission = local?.permissions;
    const sources = permission?.canPublish ? permission.canPublishSources : [];
    const camera = local?.getTrackPublication(Track.Source.Camera);
    const microphone = local?.getTrackPublication(Track.Source.Microphone);
    const cameraOn = on(camera);
    const microphoneOn = on(microphone);
    const canCamera = Boolean(current) && sources.includes(1);
    const canMicrophone = Boolean(current) && sources.includes(2);

    cameraKey!.disabled = !canCamera;
    setText(cameraKey!, cameraOn ? "Camera on" : "Camera off");
    cameraKey!.setAttribute("aria-pressed", String(!cameraOn));
    muteKey!.disabled = !canMicrophone;
    setText(muteKey!, microphoneOn ? "Mic on" : "Muted");
    muteKey!.setAttribute("aria-pressed", String(!microphoneOn));
    setText(
      note!,
      words ??
        (stopped && stopped.micId === view?.micId
          ? stopped.words
          : !current
            ? joining
              ? "Connecting your camera and mic…"
              : "Your camera and mic aren't available now. You can still type."
            : view?.paused
              ? "The debate is paused. Nobody is on air."
              : view?.askerTurn
                ? microphoneOn
                  ? "You are live. The room sees and hears you."
                  : cameraOn
                    ? "You are on screen, muted."
                    : "You are off camera and muted. You can still type."
                : "The debater answers. Your mic opens in your own turns."),
    );

    // Their own camera, mirrored like a speaker's own, in their seat.
    const track = cameraOn ? camera?.videoTrack : undefined;
    if (track && previewTrack !== track) {
      stopPreview();
      const element = document.createElement("video");
      element.dataset.asker = "";
      element.dataset.self = "";
      element.muted = true;
      element.autoplay = true;
      element.setAttribute("playsinline", "");
      track.attach(element);
      picture!.append(element);
      preview = element;
      previewTrack = track;
    } else if (!track) stopPreview();
    setLocalSeat(
      view?.mine
        ? {
            camera: cameraOn,
            voice: microphoneOn,
            muted: Boolean(microphone?.track) && !microphoneOn && canMicrophone,
            cameraWanted: cameraWanted || Boolean(camera),
          }
        : null,
    );
  }

  cameraKey.addEventListener("click", () => {
    cameraWanted = !on(
      room?.localParticipant.getTrackPublication(Track.Source.Camera),
    );
    apply();
  });
  muteKey.addEventListener("click", () => {
    microphoneWanted = !on(
      room?.localParticipant.getTrackPublication(Track.Source.Microphone),
    );
    apply();
  });
}
