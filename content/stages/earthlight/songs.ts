import type { PartGenerator } from '@game/sdk';

/**
 * What the three tracks of Earthlight are made of: parts written in the names of their notes, and the three rules the
 * tracks go by. An answer comes back after the time light needs from the Moon to the Earth; a thing that bounces comes
 * back sooner every time; and a month is twenty-nine days and a half.
 */

export type NoteEvent = ReturnType<PartGenerator>[number];

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function pitchOf(name: string): number {
  const m = /^([A-G])(#|b)?$/.exec(name);
  if (!m) throw new Error(`no note is called "${name}"`);
  return LETTERS[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** "F#4" as a number, C4 being 60. */
export function midiOf(name: string): number {
  const m = /^([A-G][#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`no note is called "${name}"`);
  return 12 * (Number(m[2]) + 1) + pitchOf(m[1]!);
}

const CHORDS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], '6': [0, 4, 7, 9], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], add9: [0, 4, 7, 14], sus: [0, 5, 7], sus2: [0, 2, 7], '7sus': [0, 5, 7, 10],
};
export interface Change {
  readonly from: number;
  readonly long: number;
  readonly root: number;
  readonly bass: number;
  readonly tones: readonly number[];
}
const words = (line: string): string[] => line.replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
export const line = (bars: readonly string[]): string => bars.join(' | ');
/** Sixteenths of a phrase. */
export const lengthOf = (phrase: string): number => words(phrase).reduce((n, word) => n + Number(word.split(':')[1]), 0);

/** "Bm9:16 | G/B:8" as chords, each from when to when. */
export function changes(text: string): Change[] {
  let from = 0;
  return words(text).map((word) => {
    const m = /^([A-G][#b]?)([^/:]*)(?:\/([A-G][#b]?))?:(\d+)$/.exec(word);
    const kind = m && CHORDS[m[2]!];
    if (!m || !kind) throw new Error(`no chord is called "${word}"`);
    const root = pitchOf(m[1]!);
    const change: Change = { from, long: Number(m[4]), root, bass: m[3] ? pitchOf(m[3]) : root, tones: kind.map((k) => root + k) };
    from += change.long;
    return change;
  });
}

export interface Way {
  readonly vel?: number;
  /** Half tones it is moved. */
  readonly up?: number;
  /** How much of its length a note sounds. */
  readonly gate?: number;
  readonly ramp?: readonly [number, number];
}
const loud = (o: Way, step: number, total: number): number => (o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * Math.min(1, step / Math.max(1, total)) : 1);
/** A pitch in the octave that begins at `low`. */
const over = (pitch: number, low: number): number => low + ((((pitch - low) % 12) + 12) % 12);

export interface Told {
  readonly from: number;
  readonly long: number;
  readonly notes: readonly number[];
}
/** The notes of a phrase, "F#4:3 -:2 D4+A4:8": when each begins, how long it is, and its pitches. */
export function read(phrase: string): Told[] {
  let from = 0;
  return words(phrase).flatMap((word) => {
    const [names, long] = word.split(':') as [string, string];
    const at = from;
    from += Number(long);
    return names === '-' ? [] : [{ from: at, long: Number(long), notes: names.split('+').map(midiOf) }];
  });
}

/** A tune, over and over until the section is full. `late`: so many sixteenths after it was sung. */
export function sung(phrase: string, o: Way & { readonly late?: number } = {}): PartGenerator {
  const notes = read(phrase);
  const long = lengthOf(phrase);
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = o.late ?? 0; start < total; start += long)
      for (const n of notes) {
        const step = start + n.from;
        if (step >= total) break;
        const vel = (o.vel ?? 0.6) * (0.93 + ctx.rand() * 0.14) * loud(o, step, total);
        for (const pitch of n.notes) out.push({ inst: ctx.inst, step, note: pitch + (o.up ?? 0), dur: Math.min(n.long, total - step) * (o.gate ?? 0.92), vel });
      }
    return out;
  };
}

/** Chords that lie as long as they last, their notes from `low` up. */
export function held(chords: string, o: Way & { readonly low: number }): PartGenerator {
  const all = changes(chords);
  const long = lengthOf(chords);
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = 0; start < total; start += long)
      for (const c of all) {
        const step = start + c.from;
        if (step >= total) break;
        for (const tone of c.tones) out.push({ inst: ctx.inst, step, note: over(tone, o.low) + (o.up ?? 0), dur: Math.min(c.long, total - step) * (o.gate ?? 0.98), vel: (o.vel ?? 0.4) * loud(o, step, total) });
      }
    return out;
  };
}

/** The bass walks: `1` the lowest note of the chord, `5` its fifth, `8` the octave, `.` goes on. */
export function footed(chords: string, pattern: string, o: Way & { readonly low: number }): PartGenerator {
  const all = changes(chords);
  const long = lengthOf(chords);
  const steps = pattern.replace(/[\s|]/g, '');
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let step = 0; step < total; step++) {
      const what = steps[step % steps.length]!;
      if (what === '.') continue;
      let next = 1;
      while (next < 16 && steps[(step + next) % steps.length] === '.') next++;
      const at = step % long;
      const c = all.findLast((x) => x.from <= at)!;
      const base = over(c.bass, o.low);
      const note = what === '5' ? over(c.root + 7, o.low) : what === '8' ? base + 12 : base;
      out.push({ inst: ctx.inst, step, note: note + (o.up ?? 0), dur: next * (o.gate ?? 0.85), vel: (o.vel ?? 0.6) * (0.95 + ctx.rand() * 0.1) * loud(o, step, total) });
    }
    return out;
  };
}

/** The notes of the chords one after the other, one every `every` sixteenths, up and down again over `span` octaves from `low`. */
export function rippled(chords: string, o: Way & { readonly low: number; readonly every: number; readonly span?: number; readonly skip?: string }): PartGenerator {
  const all = changes(chords);
  const long = lengthOf(chords);
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let step = 0, i = 0; step < total; step += o.every, i++) {
      if (o.skip && o.skip[i % o.skip.length] === '.') continue;
      const c = all.findLast((x) => x.from <= step % long)!;
      const ladder = Array.from({ length: o.span ?? 1 }, (_, k) => c.tones.map((t) => over(t, o.low) + 12 * k)).flat().sort((a, b) => a - b);
      const round = Math.max(1, ladder.length * 2 - 2);
      const at = i % round;
      out.push({ inst: ctx.inst, step, note: ladder[at < ladder.length ? at : round - at]! + (o.up ?? 0), dur: o.every * (o.gate ?? 1.6), vel: (o.vel ?? 0.4) * (0.88 + ctx.rand() * 0.24) * loud(o, step, total) });
    }
    return out;
  };
}

// ---------------------------------------------------------------- One and a Quarter Seconds

/** How far the Moon is (metres, on average) and how fast light goes: an answer from there cannot come sooner. */
export const LIGHT_NEEDS = 384_400_000 / 299_792_458;
/** The pace of the track, and how many sixteenths light needs at it: two beats. */
export const PACE = 94;
export const AWAY = 8;

/** What the Moon says: half a bar each time, and then it waits. The Earth says the same half a bar later. */
export const CALL = ['F#4:3 A4:3 B4:2 -:8', 'B4:3 D5:3 F#5:2 -:8', 'E5:3 D5:3 A4:2 -:8', 'C#5:6 B4:2 -:8', 'F#4:3 A4:3 B4:2 -:8', 'D5:3 F#5:3 A5:2 -:8', 'G5:3 F#5:3 D5:2 -:8', 'E5:4 C#5:4 -:8'] as const;
/** The same when it no longer waits: the last note of every bar goes on under the answer. */
export const OPEN = ['F#4:3 A4:3 B4:10', 'B4:3 D5:3 F#5:10', 'E5:3 D5:3 A4:10', 'C#5:6 B4:2 E5:8', 'F#5:3 E5:3 D5:10', 'D5:3 F#5:3 A5:10', 'G5:3 F#5:3 D5:10', 'E5:4 C#5:12'] as const;
export const CALL_CHORDS = ['Bm9:16', 'Gmaj7:16', 'Dadd9:16', 'Asus2:8 A6:8', 'Bm9:16', 'Gmaj9:16', 'Em9:16', 'F#7sus:8 F#m7:8'] as const;
export const DAWN_CHORDS = ['Em9:16', 'Gmaj7:16', 'Asus2:16', 'A6:16', 'Em9:16', 'Gmaj7:16', 'A6:16', 'F#7sus:16'] as const;

// ---------------------------------------------------------------- One Sixth

/** When a thing that falls onto the first beat strikes again: every time after `kept` times as long as before, so that it lies still exactly `whole` sixteenths later. */
export function strikes(whole: number, kept: number, least = 0.7): number[] {
  const at: number[] = [];
  let [when, gap] = [0, whole * (1 - kept)];
  while (gap >= least) {
    at.push(when);
    when += gap;
    gap *= kept;
  }
  return at;
}
/** A ball on the notes of a chord: it lets fall one note after the other, softer each time it strikes. */
export function bounced(chords: string, whole: number, kept: number, o: Way & { readonly low: number; readonly span?: number; readonly from?: number; readonly down?: boolean }): PartGenerator {
  const all = changes(chords);
  const long = lengthOf(chords);
  const hits = strikes(whole, kept);
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = o.from ?? 0; start < total; start += whole) {
      const c = all.findLast((x) => x.from <= start % long)!;
      const ladder = Array.from({ length: o.span ?? 2 }, (_, k) => c.tones.map((t) => over(t, o.low) + 12 * k)).flat().sort((a, b) => (o.down ? b - a : a - b));
      for (const [i, at] of hits.entries()) {
        const step = start + at;
        if (step >= total) break;
        const here = all.findLast((x) => x.from <= step % long)!;
        // Where the harmony has moved on under it, it takes the nearest note of the new chord.
        const wish = ladder[Math.min(i, ladder.length - 1)]!;
        const note = here === c ? wish : [0, 1, -1, 2, -2, 3, -3].map((d) => wish + d).find((n) => here.tones.some((t) => (((n - t) % 12) + 12) % 12 === 0)) ?? wish;
        out.push({ inst: ctx.inst, step, note: note + (o.up ?? 0), dur: Math.max(0.5, (hits[i + 1] ?? whole) - at) * (o.gate ?? 0.9), vel: (o.vel ?? 0.6) * (0.35 + 0.65 * kept ** (i * 0.6)) * loud(o, step, total) });
      }
    }
    return out;
  };
}
export const HOP_CHORDS = ['Emaj9:32', 'C#m9:32', 'Aadd9:32', 'B7sus:16 B6:16'] as const;
export const RISE_CHORDS = ['Amaj7:16', 'B6:16', 'C#m7:16', 'E/G#:16', 'Amaj7:16', 'B6:16', 'B7sus:16', 'B7:16'] as const;
/** The tune over the bouncing: large steps, with much air between them. */
export const LEAP = ['B4:6 E5:6 G#5:12 F#5:8', 'E5:6 G#5:6 B5:12 G#5:8', 'C#6:6 B5:6 E5:12 A5:8', 'F#5:6 E5:6 B4:12 D#5:8'] as const;

// ---------------------------------------------------------------- Twenty-Nine and a Half

/** A month from full Earth to full Earth has twenty-nine days and a half: this ring of notes has as many eighths, and so it never stands twice at the same place of the bar until it has gone round sixteen times. */
export const MONTH = 'C#5:10 F#5:8 G#5:6 D#5:12 A#4:7 C#5:6 F#4:10';
/** Under it goes the slow way of the sun round the horizon. */
export const YEAR_CHORDS = ['F#add9:32', 'D#m9:32', 'Bmaj9:32', 'C#sus:16 C#:16'] as const;
export const NIGHT_CHORDS = ['Bmaj9:32', 'F#/A#:32', 'G#m9:32', 'C#7sus:32'] as const;
/** What somebody might sing who stands there alone. */
export const ALONE = ['A#4:12 C#5:4 F#5:16', 'F#5:8 E#5:4 D#5:4 A#4:16', 'D#5:12 F#5:4 C#5:16', 'G#4:12 F#4:4 G#4:16'] as const;
