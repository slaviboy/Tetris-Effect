/**
 * When the steam hammer strikes, and where its ram is in between: worked out from the place in the music
 * alone, so that every blow lands on its beat, whichever track plays.
 */

/** How hard the hammer works: it rests, or it strikes once, twice or on every beat of a bar. */
export type Work = 'rest' | 'slow' | 'steady' | 'full';

/** What it does in each part of a track. */
export function workOf(kind: string): Work {
  if (kind === 'drop') return 'full';
  if (kind === 'break' || kind === 'outro') return 'rest';
  if (kind === 'intro' || kind === 'bridge') return 'slow';
  return 'steady';
}

/** Whether a beat of the bar carries a blow. A bar of five is counted three and two, as the track that has them counts. */
export function strikes(work: Work, beatInBar: number, beatsPerBar: number): boolean {
  if (work === 'rest') return false;
  if (work === 'full') return true;
  if (work === 'slow' || beatInBar === 0) return beatInBar === 0;
  return beatsPerBar === 5 ? beatInBar === 3 : beatsPerBar % 2 === 0 ? beatInBar % 2 === 0 : false;
}

/** Beats from the last blow, and beats to the next one (Infinity: none within two bars). */
export function between(work: Work, beatInBar: number, phase: number, beatsPerBar: number): readonly [since: number, until: number] {
  const n = Math.max(1, Math.round(beatsPerBar));
  let [since, until] = [Infinity, Infinity];
  for (let k = 0; k <= 2 * n; k++) {
    if (since === Infinity && strikes(work, (((beatInBar - k) % n) + n) % n, n)) since = k + phase;
    if (until === Infinity && k > 0 && strikes(work, (beatInBar + k) % n, n)) until = k - phase;
  }
  return [since, until];
}

/** Seconds the steam needs to throw the ram down, and to lift it again. */
export const FALL = 0.13;
export const RISE = 0.3;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How high the ram is, 0 on the iron .. 1 at the top, so many seconds after a blow and before the next. It
 * is thrown down ever faster, jumps back a little from the iron, lies there for a moment and is lifted. A
 * hammer that works fast is not lifted all the way.
 */
export function ramAt(since: number, until: number): number {
  // What there is time for between two blows.
  const room = since + until;
  const top = Math.min(1, Math.max(0.35, (room - FALL) / (0.1 + RISE)));
  const back = since < 0.1 ? 0.07 * Math.sin((Math.max(0, since) / 0.1) * Math.PI) : 0;
  const up = Math.max(back, smooth(0.09, 0.09 + RISE, since) * top);
  if (until >= FALL) return up;
  // From where it is, falling faster and faster.
  const t = 1 - Math.max(0, until) / FALL;
  return Math.max(0, up * (1 - t * t));
}
