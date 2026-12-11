import type { Track } from "livekit-client";

type AttachedTrack = Track;
type Observer = (
  node: HTMLMediaElement,
  track: AttachedTrack,
  identity: string,
) => void | (() => void);

export type TrackSide = "A" | "B";

/** A speaker token's side, from its participant metadata `{"side":"A"}`. */
export function sideFromMetadata(metadata: string | undefined) {
  if (!metadata) return null;
  try {
    const value: unknown = JSON.parse(metadata);
    if (
      value &&
      typeof value === "object" &&
      "side" in value &&
      (value.side === "A" || value.side === "B")
    )
      return value.side;
  } catch {
    // Viewers and agents carry no side.
  }
  return null;
}

/**
 * Decision 0019: whether a participant is the viewer who borrows the mic,
 * from the metadata `{"role":"asker"}` their token carries.
 */
export function askerFromMetadata(metadata: string | undefined) {
  if (!metadata) return false;
  try {
    const value: unknown = JSON.parse(metadata);
    return Boolean(
      value &&
      typeof value === "object" &&
      "role" in value &&
      value.role === "asker",
    );
  } catch {
    return false;
  }
}

// Side A's video sits left of side B's, whatever order the tracks arrive in;
// videos without a side follow.
const sideRank = (side: string | null) =>
  side === "A" ? 0 : side === "B" ? 1 : 2;

export function createMediaTracks(
  container: HTMLElement,
  observe: Observer = () => {},
  // Decision 0019: the asker's seat between the debaters, which takes their
  // camera; their sound stays with the others'.
  seat: HTMLElement | null = null,
) {
  const attached = new Map<
    AttachedTrack,
    { node: HTMLMediaElement; identity: string; cleanup: void | (() => void) }
  >();

  function detach(track: AttachedTrack) {
    const entry = attached.get(track);
    if (!entry) return;
    entry.cleanup?.();
    track.detach(entry.node);
    entry.node.remove();
    attached.delete(track);
  }

  return {
    attach(
      track: AttachedTrack,
      identity: string,
      side: TrackSide | null = null,
      // The speaker's own camera on their own screen. CSS mirrors it, like a
      // phone's selfie preview; what others see and the recording stay true.
      self = false,
      // Decision 0019: the viewer who borrows the mic.
      asker = false,
    ) {
      if (
        (track.kind !== "video" && track.kind !== "audio") ||
        attached.has(track)
      )
        return;
      for (const [previous, entry] of attached)
        if (entry.identity === identity && previous.kind === track.kind)
          detach(previous);
      const node = track.attach();
      node.dataset.participant = identity;
      if (side) node.dataset.side = side;
      if (self && track.kind === "video") node.dataset.self = "";
      if (asker) node.dataset.asker = "";
      node.autoplay = true;
      if (track.kind === "video") node.setAttribute("playsinline", "");
      attached.set(track, {
        node,
        identity,
        cleanup: observe(node, track, identity),
      });
      if (asker && seat && track.kind === "video") {
        seat.append(node);
        return;
      }
      const after =
        track.kind === "video"
          ? [...container.children].find(
              (child) =>
                child.tagName === "VIDEO" &&
                sideRank(child.getAttribute("data-side")) > sideRank(side),
            )
          : undefined;
      if (after) container.insertBefore(node, after);
      else container.append(node);
    },
    detach,
    removeParticipant(identity: string) {
      for (const [track, entry] of attached)
        if (entry.identity === identity) detach(track);
    },
    clear() {
      for (const track of attached.keys()) detach(track);
      container.replaceChildren();
    },
  };
}
