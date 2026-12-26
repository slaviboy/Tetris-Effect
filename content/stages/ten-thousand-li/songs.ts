import type { PartGenerator } from '@game/sdk';

/**
 * What the three tracks of Ten Thousand Li are made of: a piece of the level's own about a night on the Wall, the old
 * song of Meng Jiangnü, whose tears brought it down, and a piece for drums that counts the signals of its towers.
 * Notes and chords are written here by their names.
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

/**
 * A phrase as the five fingers of a pipa player roll it: every note struck again and again for as long as it lasts,
 * swelling a little towards its end. `every`: sixteenths between two strokes.
 */
export function rolled(phrase: string, o: Way & { readonly every?: number } = {}): PartGenerator {
  const whole = sung(phrase, { ...o, gate: 1 });
  const every = o.every ?? 0.75;
  return (ctx) =>
    whole(ctx).flatMap((e) => {
      const strokes = Math.max(1, Math.floor(e.dur / every + 1e-6));
      return Array.from({ length: strokes }, (_, k) => ({ ...e, step: e.step + k * every, dur: every * 0.95, vel: Math.min(1.15, e.vel * (k === 0 ? 1.12 : 0.62 + (0.3 * k) / strokes)) }));
    });
}

/** A hand drawn over the strings of a guzheng: every note of the five from one to the other, within so many sixteenths; `at`: when in every `each` sixteenths. */
export function swept(from: string, to: string, steps: number, o: Way & { readonly at: number; readonly each: number; readonly five?: readonly string[] }): PartGenerator {
  const five = (o.five ?? ['D', 'F', 'G', 'A', 'C']).map(pitchOf);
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

// ---------------------------------------------------------------- "Ten Thousand Li"

/**
 * The night watch, in the mode of the old songs of the frontier: the five notes D F G A C, at home on D. It climbs
 * like the Wall does, a step, a step and a long look, and comes down by another way.
 */
export const WATCH = [
  'A4:6 C5:2 D5:8', 'C5:3 A4:3 G4:2 A4:8', 'D5:6 F5:2 G5:4 F5:4', 'D5:3 C5:3 A4:2 C5:8',
  'A4:6 C5:2 D5:4 F5:4', 'G5:6 F5:2 D5:8', 'C5:4 D5:2 C5:2 A4:4 G4:4', 'A4:2 G4:2 F4:2 G4:2 D4:8',
] as const;
export const WATCH_CHORDS = ['Dm7:16', 'F:16', 'Bb6:16', 'C:16', 'Dm:16', 'Gm7:16', 'Am7:8 C:8', 'Dm:16'] as const;

/** Its answer, a hill higher: the Wall in the sun. */
export const SUNLIT = [
  'D5:4 F5:2 G5:2 A5:8', 'G5:3 F5:3 D5:2 C5:8', 'A4:4 C5:2 D5:2 F5:8', 'G5:3 A5:3 G5:2 F5:4 D5:4',
  'C6:4 A5:2 G5:2 A5:8', 'G5:3 F5:3 G5:2 D5:8', 'F5:4 D5:4 C5:4 A4:4', 'C5:2 D5:2 F5:2 C5:2 D5:8',
] as const;
export const SUNLIT_CHORDS = ['Bbmaj7:16', 'C:16', 'F/A:16', 'Gm7:8 Bb:8', 'F:16', 'Gm:16', 'Dm/A:8 Am7:8', 'Dm:16'] as const;

/** What moves while the tune rests: a voice below it, in long steps. */
export const BELOW = [
  'F4:8 A4:8', 'A4:8 F4:8', 'F4:8 D4:4 F4:4', 'E4:8 G4:8', 'F4:8 A4:8', 'Bb4:8 G4:8', 'E4:8 E4:8', 'F4:8 D4:8',
] as const;
export const BELOW_SUNLIT = [
  'F4:8 D5:8', 'E5:8 G4:8', 'F4:8 A4:8', 'Bb4:8 Bb4:8', 'A4:8 F5:8', 'Bb4:8 G4:8', 'A4:8 G4:8', 'A4:8 F4:8',
] as const;

/** Up the steps of the Wall: the same step again and again, each time from a higher one. */
export const CLIMB = ['D4:4 D4:4 F4:4 G4:4', 'F4:4 F4:4 G4:4 A4:4', 'G4:4 G4:4 A4:4 C5:4', 'A4:4 A4:4 C5:4 D5:4', 'C5:4 C5:4 D5:4 F5:4', 'D5:4 D5:4 F5:4 G5:4', 'F5:2 G5:2 F5:2 G5:2 A5:2 G5:2 A5:2 C6:2', 'A5:16'] as const;
export const CLIMB_CHORDS = ['Dm:16', 'Dm/F:16', 'C/E:16', 'F:16', 'Bb:16', 'Gm7:16', 'C:16', 'Am7:16'] as const;

/** The horn of the watch: one tower calls, the next one answers, further away. */
export const CALL = 'D4:2 A4:6 -:8 | D4:2 A4:2 D5:8 -:4';
export const ANSWER = '-:8 D4:2 A4:6 | -:12 A4:4';

// ---------------------------------------------------------------- "Meng Jiangnü"

/**
 * "Meng Jiangnü" (孟姜女), a song of Jiangsu to one of the most widely sung tunes of China, the "tune of spring": as it
 * was written down in Wuxi (Essen folk song collection, Han 1, no. 470). In winter she carried warm clothes to her
 * husband, whom the emperor had taken to build the Wall; he was dead, and where she wept the Wall fell down. Do is F;
 * sixteen sixteenths to a bar.
 */
export const MENG = [
  'F4:2 F4:4 G4:2 A4:3 G4:1 A4:4', 'C5:3 D5:1 C5:2 A4:2 G4:8', 'G4:2 C5:2 A4:2 G4:2 F4:2 G4:2 A4:4', 'G4:3 F4:1 D4:2 F4:2 C4:8',
  'C4:3 D4:1 F4:4 G4:4 A4:3 C5:1', 'G4:2 F4:4 C4:2 D4:8', 'D4:2 G4:2 F4:2 D4:2 C4:3 D4:1 F4:4', 'G4:3 F4:1 D4:2 F4:2 C4:8',
] as const;
/** The harmony is this level's own. */
export const MENG_CHORDS = ['F:16', 'Am7:8 C:8', 'Dm7:8 F/A:8', 'Bb:8 C:8', 'F:8 C/E:8', 'Dm:16', 'Gm7:8 F/A:8', 'Bb:8 C:8'] as const;
/** A second voice of this level's own: it moves where the song holds its breath. */
export const MENG_OVER = [
  'C5:8 C5:4 D5:4', 'E5:8 D5:2 E5:2 G5:4', 'F5:8 C5:8', 'D5:8 -:2 E4:2 G4:2 C5:2',
  'A4:8 G4:8', 'A4:8 -:2 F4:2 A4:2 D5:2', 'Bb4:8 A4:8', 'D5:8 E5:8',
] as const;
/** The snow she walked through: a few notes that fall, over and over. */
export const SNOW = 'C6:2 A5:2 G5:2 F5:2 -:8 | A5:2 G5:2 F5:2 D5:2 -:8 | G5:2 F5:2 D5:2 C5:2 -:8 | F5:2 D5:2 C5:2 A4:2 -:8';

/** The way north, of this level's own: the turn of her fifth line, each time from a higher step, over a bass that walks. */
export const NORTH = [
  'C4:3 D4:1 F4:4 G4:8', 'D4:3 F4:1 G4:4 A4:8', 'F4:3 G4:1 A4:4 C5:8', 'G4:3 A4:1 C5:4 D5:8',
  'A4:3 C5:1 D5:4 F5:8', 'C5:3 D5:1 F5:4 G5:8', 'D5:2 F5:2 G5:2 A5:2 G5:4 F5:4', 'G5:16',
] as const;
export const NORTH_CHORDS = ['F:16', 'Dm7:16', 'F/A:16', 'C:16', 'Dm7:16', 'F/C:16', 'Bb:16', 'C:16'] as const;

// ---------------------------------------------------------------- "Five Fires"

/** The signals as strokes of the great drum: one for a hundred men, two for five hundred, three for a thousand, four for five thousand, five for ten thousand; a bar each, and the next tower's answer in the bar after it. */
export const COUNT = ['X...............', 'X...X...........', 'X...X...X.......', 'X...X...X...X...', 'X..X..X..X..X...'] as const;
/** The whole count, a bar for each signal, and three bars that run on to the next. */
export const COUNTED = [...COUNT, 'x...x.x.x...x.x.', 'x.x.x.x.x.x.x.x.', 'xxx.xxx.xxxxxxxx'].join('|');

/** The riders: the same five notes, close together, in a hurry. */
export const RIDERS = [
  'D4:1 D4:1 A4:1 D4:1 G4:1 D4:1 A4:1 D4:1 C5:1 D4:1 A4:1 D4:1 G4:1 D4:1 F4:1 D4:1',
  'D4:1 D4:1 A4:1 D4:1 G4:1 D4:1 A4:1 D4:1 D5:1 D4:1 C5:1 D4:1 A4:1 G4:1 F4:1 G4:1',
  'C4:1 C4:1 G4:1 C4:1 F4:1 C4:1 G4:1 C4:1 C5:1 C4:1 G4:1 C4:1 F4:1 C4:1 D4:1 C4:1',
  'C4:1 C4:1 G4:1 C4:1 F4:1 G4:1 A4:1 C5:1 D5:1 C5:1 A4:1 G4:1 A4:1 G4:1 F4:1 D4:1',
] as const;
export const RIDERS_CHORDS = ['Dm:16', 'Dm7:16', 'C:16', 'C:8 Am7:8'] as const;
/** The tune that is blown over them. */
export const STANDARDS = [
  'D5:6 A4:2 D5:8', 'F5:3 G5:3 F5:2 D5:8', 'C5:6 G4:2 C5:8', 'E5:3 D5:3 C5:2 A4:8',
  'D5:6 A4:2 D5:4 F5:4', 'G5:6 A5:2 F5:8', 'E5:3 F5:3 G5:2 E5:4 C5:4', 'D5:12 -:4',
] as const;
export const STANDARDS_CHORDS = ['Dm:16', 'Bb:16', 'C:16', 'Am7:16', 'Dm:16', 'Bb6:16', 'C:16', 'Dm:16'] as const;
