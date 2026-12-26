import type { PartGenerator } from '@game/sdk';

/**
 * What the three tracks of Crane Castle are made of: a piece of the level's own about the night before the sun reaches
 * the keep, Rentarō Taki's "Kōjō no Tsuki" (Moon over the Ruined Castle, 1901), whose words were written with the ruins
 * of this castle in mind, and a chase over the roofs. Notes and chords are written here by their names.
 */

export type NoteEvent = ReturnType<PartGenerator>[number];

// ---------------------------------------------------------------- notes and chords by name

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Half tones over C: `F#` is 6, `Bb` is 10, `F##` is 7. */
export function pitchOf(name: string): number {
  const letter = LETTERS[name[0] ?? ''];
  if (letter === undefined || !/^[A-G](#*|b*)$/.test(name)) throw new Error(`no note is called "${name}"`);
  return letter + (name.length - 1) * (name[1] === 'b' ? -1 : 1);
}
/** `C4` is 60. */
export function midiOf(name: string): number {
  const m = /^([A-G][#b]*)(\d)$/.exec(name);
  if (!m) throw new Error(`no note is called "${name}"`);
  return 12 * (Number(m[2]) + 1) + pitchOf(m[1]!);
}

/** What each kind of chord is made of, in half tones over its root. */
const CHORDS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  9: [0, 4, 10, 14],
  maj9: [0, 4, 11, 14],
  m9: [0, 3, 10, 14],
  '69': [0, 4, 9, 14],
  '7b9': [0, 4, 10, 13],
  '7sus': [0, 5, 7, 10],
  5: [0, 7],
  13: [0, 4, 10, 21],
  m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6, 9],
};

export interface Change {
  /** Sixteenths from the beginning of the line, and how many it lasts. */
  readonly from: number;
  readonly long: number;
  /** Half tones over C: its root, its bass and all it is made of. */
  readonly root: number;
  readonly bass: number;
  readonly tones: readonly number[];
}

/** A line of chords, each with its length in sixteenths: `Dmaj7:16 | G#m7b5:8 C#7:8`; a bass of its own follows a stroke: `Bbm/Db:16`. */
export function changes(line: string): Change[] {
  let from = 0;
  return words(line).map((word) => {
    const m = /^([A-G][#b]*)([^/:]*)(?:\/([A-G][#b]*))?:(\d+)$/.exec(word);
    const kind = m && CHORDS[m[2]!];
    if (!m || !kind) throw new Error(`no chord is called "${word}"`);
    const root = pitchOf(m[1]!);
    const change: Change = { from, long: Number(m[4]), root, bass: m[3] ? pitchOf(m[3]) : root, tones: kind.map((k) => root + k) };
    from += change.long;
    return change;
  });
}

const words = (line: string): string[] => line.replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
/** Bars as one phrase. */
export const line = (bars: readonly string[]): string => bars.join(' | ');
/** How many sixteenths a phrase or a line of chords is long. */
export const lengthOf = (phrase: string): number => words(phrase).reduce((n, word) => n + Number(word.split(':')[1]), 0);
/** The same, so many times slower. */
export const slower = (phrase: string, times: number): string => phrase.replace(/:(\d+)/g, (_, n: string) => `:${Number(n) * times}`);
/** That much of silence. */
export const silence = (steps: number): string => `-:${steps}`;

interface Way {
  readonly vel?: number;
  /** How much of its time a note sounds. */
  readonly gate?: number;
  /** All of it so many half tones higher. */
  readonly up?: number;
  /** Quieter or louder on the way: from this share to that. */
  readonly ramp?: readonly [number, number];
}
const loud = (o: Way, step: number, total: number): number => (o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * Math.min(1, step / Math.max(1, total)) : 1);
/** The lowest note of this name that is not below `low`. */
const over = (pitch: number, low: number): number => low + ((((pitch - low) % 12) + 12) % 12);

/** A melody by the names of its notes: `A4:2 F#5:6 -:2 E4+C#5:4`. It begins again when it is over. */
export function sung(phrase: string, o: Way = {}): PartGenerator {
  const notes = words(phrase).map((word) => {
    const [names, long] = word.split(':');
    return { pitches: names === '-' ? [] : names!.split('+').map(midiOf), long: Number(long) };
  });
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let step = 0, i = 0; step < total; i++) {
      const note = notes[i % notes.length]!;
      const vel = (o.vel ?? 0.6) * (0.92 + ctx.rand() * 0.16) * loud(o, step, total);
      for (const pitch of note.pitches) out.push({ inst: ctx.inst, step, note: pitch + (o.up ?? 0), dur: Math.min(note.long, total - step) * (o.gate ?? 0.9), vel });
      step += note.long;
    }
    return out;
  };
}

/** Every chord of the line once, for as long as it lasts, its notes close together from `low` up. */
export function held(chords: string, o: Way & { readonly low: number }): PartGenerator {
  const line = changes(chords);
  const long = lengthOf(chords);
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = 0; start < total; start += long)
      for (const c of line) {
        const step = start + c.from;
        if (step >= total) break;
        for (const tone of c.tones) out.push({ inst: ctx.inst, step, note: over(tone, o.low) + (o.up ?? 0), dur: Math.min(c.long, total - step) * (o.gate ?? 0.98), vel: (o.vel ?? 0.4) * loud(o, step, total) });
      }
    return out;
  };
}

const HITS: Readonly<Record<string, number>> = { X: 1.2, x: 1, o: 0.55 };

/** The chord of the moment on every stroke of a pattern (`X` strong, `x`, `o` soft), its strings one after the other within `roll` sixteenths. */
export function strummed(chords: string, pattern: string, o: Way & { readonly low: number; readonly roll?: number; readonly long?: number }): PartGenerator {
  const line = changes(chords);
  const long = lengthOf(chords);
  const strokes = pattern.replace(/[\s|]/g, '');
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let step = 0; step < total; step++) {
      const hit = HITS[strokes[step % strokes.length]!];
      if (!hit) continue;
      const at = step % long;
      const c = line.findLast((x) => x.from <= at)!;
      const notes = c.tones.map((tone) => over(tone, o.low) + (o.up ?? 0)).sort((a, b) => a - b);
      notes.forEach((note, i) => out.push({ inst: ctx.inst, step: step + (i / notes.length) * (o.roll ?? 0.25), note, dur: o.long ?? 1.6, vel: Math.min(1.15, (o.vel ?? 0.5) * hit * (0.94 + ctx.rand() * 0.12) * loud(o, step, total) * (1 - 0.06 * i)) }));
    }
    return out;
  };
}

/** The bass under a line of chords: `1` is the note the chord stands on, `5` its fifth, `8` the octave of the first, in the octave from `low` up. */
export function footed(chords: string, pattern: string, o: Way & { readonly low: number }): PartGenerator {
  const line = changes(chords);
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
      const c = line.findLast((x) => x.from <= at)!;
      const fifth = c.tones.find((t) => [6, 7, 8].includes((((t - c.root) % 12) + 12) % 12)) ?? c.root + 7;
      const base = over(c.bass, o.low);
      const note = what === '5' ? over(fifth, o.low) : what === '8' ? base + 12 : base;
      out.push({ inst: ctx.inst, step, note: note + (o.up ?? 0), dur: next * (o.gate ?? 0.85), vel: (o.vel ?? 0.6) * (0.95 + ctx.rand() * 0.1) * loud(o, step, total) });
    }
    return out;
  };
}

/** A hand drawn over the strings of a koto: every note of the five from one to the other, within so many sixteenths; `at`: when in every `each` sixteenths. */
export function swept(from: string, to: string, steps: number, o: Way & { readonly at: number; readonly each: number; readonly five?: readonly string[] }): PartGenerator {
  const five = (o.five ?? ['D', 'Eb', 'G', 'A', 'Bb']).map(pitchOf);
  const [a, b] = [midiOf(from), midiOf(to)];
  const strings: number[] = [];
  for (let n = Math.min(a, b); n <= Math.max(a, b); n++) if (five.includes(((n % 12) + 12) % 12)) strings.push(n);
  if (a > b) strings.reverse();
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = o.at; start + steps <= total; start += o.each)
      // The hand gathers speed.
      strings.forEach((note, k) => out.push({ inst: ctx.inst, step: start + steps * (1 - (1 - k / strings.length) ** 0.8), note: note + (o.up ?? 0), dur: 3, vel: (o.vel ?? 0.4) * (0.55 + (0.5 * k) / strings.length) }));
    return out;
  };
}

/** The chord of the moment broken into single strings: `1` its lowest note over `low`, `2`, `3` .. the next ones, `.` a rest. */
export function broken(chords: string, pattern: string, o: Way & { readonly low: number }): PartGenerator {
  const line = changes(chords);
  const long = lengthOf(chords);
  const strings = pattern.replace(/[\s|]/g, '');
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let step = 0; step < total; step++) {
      const which = Number(strings[step % strings.length]);
      if (!which) continue;
      const at = step % long;
      const c = line.findLast((x) => x.from <= at)!;
      const notes = c.tones.map((tone) => over(tone, o.low)).sort((x, y) => x - y);
      const k = which - 1;
      const note = notes[k % notes.length]! + 12 * Math.floor(k / notes.length);
      out.push({ inst: ctx.inst, step, note: note + (o.up ?? 0), dur: 3.5 * (o.gate ?? 1), vel: (o.vel ?? 0.45) * (step % 4 === 0 ? 1.1 : 0.88 + ctx.rand() * 0.14) * loud(o, step, total) });
    }
    return out;
  };
}

/**
 * Strokes that come closer and closer, the way a great drum is rolled in: so many of them within `steps` sixteenths, each
 * gap shorter than the one before by the same share; loud, then light as they hurry, and swelling again at the end.
 */
export function quickening(strokes: number, steps: number, o: Way & { readonly at?: number; readonly each?: number; readonly shorter?: number } = {}): PartGenerator {
  const r = o.shorter ?? 0.88;
  const whole = 1 - r ** strokes;
  return (ctx) => {
    const out: NoteEvent[] = [];
    const total = ctx.bars * ctx.beatsPerBar * 4;
    for (let start = o.at ?? 0; start + steps <= total + 1e-6; start += o.each ?? total)
      for (let k = 0; k < strokes; k++) {
        const share = k / Math.max(1, strokes - 1);
        out.push({ inst: ctx.inst, step: start + (steps * (1 - r ** k)) / whole, note: 60, dur: 1, vel: Math.min(1.15, (o.vel ?? 0.7) * (1 - 0.62 * Math.sin(Math.PI * Math.min(1, share * 1.15)) ** 2)) });
      }
    return out;
  };
}

// ---------------------------------------------------------------- "Crane Castle"

/** The white walls by moonlight: the five notes of the koto, D E flat G A B flat, at home on D. */
export const NIGHT = [
  'A4:6 Bb4:2 D5:8', 'Eb5:3 D5:3 Bb4:2 A4:8', 'G4:4 A4:2 Bb4:2 D5:4 Bb4:4', 'A4:12 -:4',
  'D5:6 Eb5:2 G5:4 Eb5:4', 'D5:3 Bb4:3 D5:2 A4:8', 'Bb4:4 A4:2 G4:2 Eb4:4 G4:4', 'D4:12 -:4',
] as const;
export const NIGHT_CHORDS = ['Dm:16', 'Gm/Bb:8 Dm/A:8', 'Eb:8 Gm:8', 'F:16', 'Gm:8 Cm:8', 'Bb:8 F/A:8', 'Gm7:8 Ebmaj7:8', 'Dm:16'] as const;
/** What moves while the tune holds its breath. */
export const BELOW = ['F4:8 F4:4 G4:4', 'G4:8 F4:8', 'Eb4:8 D4:8', 'C4:12 -:4', 'Bb4:8 C5:8', 'F4:8 C4:8', 'D4:8 Bb3:8', 'A3:12 -:4'] as const;

/** Its answer, when the sun has found the topmost roof and the blossom with it. */
export const BLOSSOM = [
  'D5:4 F5:2 G5:2 A5:8', 'Bb5:3 A5:3 G5:2 A5:8', 'C6:4 A5:2 G5:2 F5:4 G5:4', 'A5:12 -:4',
  'Bb5:6 A5:2 G5:4 F5:4', 'G5:3 F5:3 Eb5:2 D5:8', 'Eb5:4 F5:2 G5:2 F5:4 D5:4', 'D5:12 -:4',
] as const;
export const BLOSSOM_CHORDS = ['Dm:16', 'Gm7:8 Dm/F:8', 'F/C:8 Bb:8', 'F:16', 'Eb:8 Cm7:8', 'Eb/G:8 Bb/F:8', 'Cm:8 Bb:8', 'Dm:16'] as const;
export const BELOW_BLOSSOM = ['F4:8 D5:8', 'D5:8 A4:8', 'A4:8 Bb4:8', 'C5:12 -:4', 'G4:8 Bb4:8', 'Bb4:8 F4:8', 'G4:8 F4:8', 'F4:12 -:4'] as const;

/** Somebody climbs the wall: the same step again and again, each time from a higher stone. */
export const CLIMB = [
  'D4:2 -:2 D4:2 Eb4:2 G4:4 A4:4', 'Eb4:2 -:2 Eb4:2 G4:2 A4:4 Bb4:4', 'G4:2 -:2 G4:2 A4:2 Bb4:4 D5:4', 'A4:2 -:2 A4:2 Bb4:2 D5:4 Eb5:4',
  'Bb4:2 -:2 Bb4:2 D5:2 Eb5:4 G5:4', 'D5:2 -:2 D5:2 Eb5:2 G5:4 A5:4', 'Eb5:2 G5:2 Eb5:2 G5:2 A5:2 G5:2 A5:2 Bb5:2', 'A5:16',
] as const;
export const CLIMB_CHORDS = ['Dm:16', 'Cm7:16', 'Gm/Bb:16', 'F7/A:16', 'Bb:16', 'Gm/D:16', 'Eb:16', 'A7sus:8 A7:8'] as const;

/** Water in a stone basin: a few strings that fall, and a rest. */
export const DROPS = 'D6:2 Bb5:2 A5:2 G5:2 -:8 | Bb5:2 A5:2 G5:2 Eb5:2 -:8 | A5:2 G5:2 Eb5:2 D5:2 -:8 | G5:2 Eb5:2 D5:2 Bb4:2 -:8';

// ---------------------------------------------------------------- "Kōjō no Tsuki"

/**
 * "Kōjō no Tsuki" (荒城の月, Moon over the Ruined Castle) by Rentarō Taki, 1901, as he wrote it: with the raised fourth
 * step in the third bar, which later editions leave out. A feast under the blossom, a cup that goes round, moonlight
 * through the old pines: where is the light of that time now? In D minor, sixteen sixteenths to a bar.
 */
export const MOON = [
  'A4:4 A4:4 D5:4 E5:4', 'F5:4 E5:4 D5:8', 'Bb4:4 Bb4:4 A4:4 G#4:4', 'A4:12 -:4',
  'A4:4 A4:4 D5:4 E5:4', 'F5:4 E5:4 D5:8', 'Bb4:4 G4:4 A4:6 A4:2', 'D4:12 -:4',
  'F4:6 F4:2 E4:4 D4:4', 'Bb4:4 Bb4:4 A4:8', 'G4:4 A4:4 Bb4:6 Bb4:2', 'A4:12 -:4',
  'A4:4 A4:4 D5:4 E5:4', 'F5:4 E5:4 D5:8', 'Bb4:4 G4:4 A4:6 A4:2', 'D4:12 -:4',
] as const;
/** The harmony is this level's own. */
export const MOON_CHORDS = [
  'Dm:16', 'Dm:8 Dm/C:8', 'Gm/Bb:8 Dm/A:4 E7/G#:4', 'A:16', 'Dm:8 A7/C#:8', 'Dm/C:8 Gm/Bb:8', 'Em7b5:8 A7:8', 'Dm:16',
  'F:8 C/E:4 Dm:4', 'Gm7:8 F/A:8', 'C:8 Gm/Bb:8', 'A7sus:8 A7:8', 'Dm:8 A7/C#:8', 'Dm/C:8 Gm/Bb:8', 'Em7b5:8 A7:8', 'Dm:16',
] as const;
/** A second voice of this level's own. */
export const MOON_OVER = [
  'F4:8 F4:4 G4:4', 'A4:8 A4:4 F4:4', 'D4:8 F4:4 E4:4', 'E4:4 C#4:4 E4:4 G4:4', 'F4:8 G4:8', 'A4:8 Bb4:8', 'E4:8 E4:4 G4:4', 'F4:4 E4:4 D4:4 C4:4',
  'A4:8 G4:4 F4:4', 'D5:8 C5:8', 'E5:8 D5:8', 'D5:8 C#5:8', 'F4:8 G4:8', 'A4:8 Bb4:8', 'E4:8 C#4:8', 'D4:12 -:4',
] as const;

/** The wild geese over the camp, of this level's own: the turn of the song's ninth bar, each time from a higher step. */
export const GEESE = [
  'F4:6 F4:2 E4:4 D4:4', 'G4:6 G4:2 F4:4 E4:4', 'A4:6 A4:2 G4:4 F4:4', 'Bb4:6 Bb4:2 A4:4 G4:4',
  'C5:6 C5:2 Bb4:4 A4:4', 'D5:6 D5:2 C5:4 Bb4:4', 'E5:6 E5:2 D5:4 C#5:4', 'A4:8 C#5:4 E5:4',
] as const;
export const GEESE_CHORDS = ['Dm:16', 'C:16', 'F:16', 'Gm:16', 'F/C:16', 'Bb:16', 'A7sus:8 A7:8', 'A7:16'] as const;

// ---------------------------------------------------------------- "Shinobi"

/** Feet on the tiles: a shamisen that never stops. */
export const TILES = [
  'D4:1 D4:1 Eb4:1 D4:1 G4:1 D4:1 A4:1 D4:1 Bb4:1 A4:1 G4:1 A4:1 Eb4:1 D4:1 G4:1 D4:1',
  'D4:1 D4:1 Eb4:1 D4:1 G4:1 D4:1 A4:1 D4:1 D5:1 Bb4:1 A4:1 G4:1 A4:1 G4:1 Eb4:1 G4:1',
  'C4:1 C4:1 D4:1 C4:1 Eb4:1 C4:1 G4:1 C4:1 A4:1 G4:1 Eb4:1 G4:1 D4:1 C4:1 Eb4:1 C4:1',
  'D4:1 Eb4:1 G4:1 A4:1 Bb4:1 A4:1 G4:1 Eb4:1 D4:1 A3:1 D4:1 Eb4:1 G4:1 Eb4:1 D4:1 A3:1',
] as const;
export const TILES_CHORDS = ['Dm:16', 'Gm:16', 'Cm:16', 'Dm:16'] as const;
/** The leap itself, for the bamboo flute. */
export const LEAP = [
  'A5:6 G5:2 A5:8', 'Bb5:3 A5:3 G5:2 D5:8', 'Eb5:6 F5:2 G5:4 Bb5:4', 'A5:12 -:4',
  'D6:6 C6:2 A5:8', 'Bb5:3 A5:3 G5:2 A5:4 F5:4', 'G5:4 Eb5:2 F5:2 G5:4 Bb5:4', 'A5:12 -:4',
] as const;
export const LEAP_CHORDS = ['Dm:16', 'Gm:16', 'Eb:16', 'F:16', 'Dm:8 F:8', 'Gm:8 Dm:8', 'Cm:8 Eb:8', 'Dm:16'] as const;
/** Breath held behind a ridge: three notes, and nothing. */
export const HIDING = 'D4:2 -:2 Eb4:2 -:2 D4:2 -:6 | -:16 | G4:2 -:2 A4:2 -:2 Eb4:2 -:6 | -:16';
/** One by one they come over the wall: each joins a third higher. */
export const GATHER = [
  'D4:4 -:12', 'D4:4 -:4 Eb4:4 -:4', 'G4:4 -:4 A4:4 -:4', 'Bb4:4 A4:4 G4:4 A4:4', 'D5:4 -:4 Eb5:4 -:4', 'G5:4 Eb5:4 D5:4 Eb5:4', 'G5:2 A5:2 G5:2 A5:2 Bb5:2 A5:2 Bb5:2 C6:2', 'A5:16',
] as const;
export const GATHER_CHORDS = ['Dm:16', 'Dm:8 Cm:8', 'Gm:8 F:8', 'Gm:16', 'Bb:8 Cm:8', 'Eb:16', 'Gm:16', 'A7sus:8 A7:8'] as const;
