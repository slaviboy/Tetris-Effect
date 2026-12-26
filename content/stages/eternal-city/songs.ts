import { riff, type PartGenerator } from '@prismfall/sdk';

/** What the three tracks of Eternal City are made of: an ancient song, an ancient metre and a thread. */

export type NoteEvent = ReturnType<PartGenerator>[number];

/** Bars as one phrase. */
export const line = (bars: readonly string[]): string => bars.join(' | ');
/** All of it so many half tones higher. */
export const raised = (by: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note: e.note + by }));
/** Every stroke of a rhythm on one note. */
export const struck = (note: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note }));
/** The part comes in so many bars after the section has begun. */
export const later = (bars: number, part: PartGenerator): PartGenerator => (ctx) => part({ ...ctx, bars: ctx.bars - bars, chords: ctx.chords.slice(bars) }).map((e): NoteEvent => ({ ...e, step: e.step + bars * ctx.beatsPerBar * 4 }));

// ---------------------------------------------------------------- the song on the stone

/**
 * The song that Seikilos had cut into a gravestone at Tralles in the first or second century: the oldest
 * piece of music that has come down to us whole, note signs and words. In the degrees of A mixolydian (1 is
 * the a in the middle), two sixteenths to the short unit of the metre, twelve to a bar.
 *
 * "As long as you live, shine; have no grief at all. Life is there for a short while, and time asks for its due."
 */
export const SHINE = [
  '1:2 5:4 5:6', '3:2 4:2 5:2 4:6',
  '3:4 4:2 5:2 4:2 3:2', '2:2 1:4 2:2 7,:4',
  '1:2 3:2 5:2 4:2 3:2 4:2', '3:2 1:4 2:2 7,:4',
  '1:2 3:2 2:2 4:2 5:2 3:2', '1:2 1:4 1:2 6,:2 5,:2',
] as const;
/** The chords this level puts under it: the song itself has none. */
export const SHINE_CHORDS = ['I', 'IV', 'I', 'VII', 'I', 'v', 'vi7', 'IV'] as const;

// ---------------------------------------------------------------- the metre of the hymn

/**
 * Horace wrote the hymn for the games of the centuries in the metre of Sappho: three lines of eleven
 * syllables and one of five, each of them long (4 sixteenths) or short (2). The last syllable of a line is
 * held until the line fills three bars.
 */
export const SAPPHIC = [4, 2, 4, 4, 4, 2, 2, 4, 2, 4, 16] as const;
export const ADONIC = [4, 2, 2, 4, 4] as const;
/** The notes of a line, one to a syllable, in its metre. */
export function sung(degrees: string, metre: readonly number[]): string {
  const notes = degrees.trim().split(/\s+/);
  if (notes.length !== metre.length) throw new Error(`${notes.length} notes for ${metre.length} syllables`);
  return notes.map((d, i) => `${d}:${metre[i]!}`).join(' ');
}

// ---------------------------------------------------------------- the thread of the Fates

/** Sixteenths of silence at the end of every thread: from the cut to the next bar. */
export const SILENCE = 6;

/** Where threads of so many bars each begin and end (steps). */
export function threads(lengths: readonly number[], bar = 16): readonly { readonly from: number; readonly to: number }[] {
  let at = 0;
  return lengths.map((n) => {
    const from = at;
    at += n * bar;
    return { from, to: at };
  });
}

/** What each of the three strands goes round, counted from the root of the bar's chord. */
export const STRANDS = [[1, 3, 5], [5, 8, 6, 8], [10, 9, 8, 12, 9]] as const;

/**
 * One of the three strands a thread is spun from: it has every third sixteenth, and goes round its own few
 * notes: three, four and five. Together they come back to where they began only after sixty rounds, and no
 * thread is that long. Every thread begins anew. `from`: the bar in which the strand comes in.
 */
export const strand = (k: 0 | 1 | 2, lengths: readonly number[], o: { readonly octave: number; readonly vel: number; readonly from?: number; readonly ramp?: readonly [number, number] }): PartGenerator => (ctx) => {
  const bar = ctx.beatsPerBar * 4;
  const total = ctx.bars * bar;
  const spin = riff('x..', STRANDS[k], { octave: o.octave, gate: 0.8, vel: o.vel });
  return threads(lengths, bar).flatMap((t, i) =>
    spin({ ...ctx, bars: lengths[i]!, chords: ctx.chords.slice(t.from / bar, t.to / bar) })
      .map((e, n): NoteEvent => {
        const step = e.step + t.from + k;
        const swell = o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * (step / total) : 1;
        return { ...e, step, dur: Math.min(e.dur, t.to - SILENCE - step), vel: Math.min(1, e.vel * swell * (n % STRANDS[k].length === 0 ? 1.18 : 0.92)) };
      })
      .filter((e) => e.dur > 0 && e.step >= (o.from ?? 0) * bar),
  );
};

/** The cut: one stroke where each thread ends. */
export const cuts = (lengths: readonly number[], o: { readonly vel: number; readonly note: number; readonly dur?: number }): PartGenerator => (ctx) =>
  threads(lengths, ctx.beatsPerBar * 4).map((t): NoteEvent => ({ inst: ctx.inst, step: t.to - SILENCE, note: o.note, dur: o.dur ?? 4, vel: o.vel }));

/** What else sounds is cut off with the thread. */
export const cut = (lengths: readonly number[], part: PartGenerator): PartGenerator => (ctx) => {
  const all = threads(lengths, ctx.beatsPerBar * 4);
  return part(ctx).flatMap((e): NoteEvent[] => {
    const t = all.find((o) => e.step >= o.from && e.step < o.to);
    const end = (t?.to ?? Infinity) - SILENCE;
    return e.step >= end ? [] : [{ ...e, dur: Math.min(e.dur, end - e.step) }];
  });
};

/** One chord to each thread. */
export const chordsOf = (lengths: readonly number[], names: readonly string[]): string[] => lengths.flatMap((n, i) => Array.from({ length: n }, () => names[i % names.length]!));
