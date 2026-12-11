// Generated figures for the synthetic demo debates the Noir home shows on
// staging (Decision 0019; founder, 2026-12-11: "Synthetic demo debates").
// scripts/seed-noir-demo.ts writes those debates, their topics and their
// speakers with is_demo set and a slug (or handle) that starts with
// SYNTHETIC_PREFIX. Only a debate carrying both marks gets these numbers,
// and only on the Noir home: a real debate shows its revealed windows and
// nothing else. None of these numbers is a real share, count or coin amount.
//
// Every figure is drawn from the debate's id with the prototype's seeded
// generator, so a debate shows the same numbers on every load. Browser-safe:
// the server draws the home with them and frontend/home-list.ts moves the
// live ones on.
import type { HomeKind } from "./home-list-model.ts";

/** The seed's mark on every slug and handle it writes. */
export const SYNTHETIC_PREFIX = "noir-demo-";

/** Whether a debate is one of the seed's: marked demo, its slug and its topic's slug carrying the prefix. */
export const isSynthetic = (debate: {
  slug: string;
  isDemo: boolean;
  topic: { slug: string };
}) =>
  debate.isDemo &&
  debate.slug.startsWith(SYNTHETIC_PREFIX) &&
  debate.topic.slug.startsWith(SYNTHETIC_PREFIX);

/** FNV-1a, 32-bit, over the text's UTF-16 code units, as the prototype hashes. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The prototype's seeded generator (xorshift32): numbers from 0 up to 1. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

// The share stays between 6 and 94 percent, as the prototype's walk does.
const LOWEST = 6;
const HIGHEST = 94;

export interface SyntheticFigures {
  /** The share who said yes in each window, in window order, ending at the shown percentage. */
  series?: number[];
  /** How many people are watching, for a live debate. */
  watching?: number;
  /** Yap Coins staked, where stakes could exist: not before a debate starts. */
  volume?: number;
}

/**
 * A synthetic debate's figures for the part of the home it is in. As with a
 * real debate, nothing is shown before its windows would be revealed: a
 * debate starting soon has no figure, and a replay still taking answers only
 * its volume. A live debate has its share (12 to 24 windows), its watchers
 * and its volume; a finished one its share and its volume.
 */
export function syntheticFigures(id: string, kind: HomeKind): SyntheticFigures {
  if (kind === "soon") return {};
  const random = seededRandom(hashText(id));
  const points = 12 + Math.floor(random() * 13);
  const shown = 22 + Math.floor(random() * 57);
  const step = kind === "live" ? 3 : 2;
  // A walk back from the shown share, then read forwards: the last window is
  // the shown one, as the prototype draws its history.
  const walk = [shown];
  for (let index = 1; index < points; index += 1)
    walk.push(
      clamp(
        Math.round(walk[index - 1]! + (random() - 0.5) * 2 * step),
        LOWEST,
        HIGHEST,
      ),
    );
  const watching = 12 + Math.floor(random() * 48);
  const volume = Math.round((2_500 + random() * 13_500) / 100) * 100;
  if (kind === "replay") return { volume };
  return {
    series: walk.reverse(),
    ...(kind === "live" ? { watching } : {}),
    volume,
  };
}

/**
 * A live synthetic debate one step on: the share moves by up to two points,
 * the series keeps its length, and the watchers come and go. The same id and
 * step always give the same move.
 */
export function driftFigures(
  id: string,
  figures: { series: readonly number[]; watching: number },
  step: number,
): { series: number[]; watching: number; yes: number } {
  const random = seededRandom(hashText(`${id}:${step}`));
  const last = figures.series.at(-1) ?? 50;
  const yes = clamp(last + Math.round((random() - 0.5) * 4), LOWEST, HIGHEST);
  return {
    series: [...figures.series.slice(1), yes],
    watching: Math.max(5, figures.watching + Math.round((random() - 0.45) * 4)),
    yes,
  };
}

/**
 * "15k YC", "9.1k YC" or "850 YC", as the prototype writes a volume, with a
 * no-break space so a narrow row never leaves "YC" alone on a line.
 */
export function volumeText(volume: number) {
  const amount =
    volume >= 1000
      ? `${(volume / 1000).toFixed(volume >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`
      : String(volume);
  return `${amount}\u00a0YC`;
}
