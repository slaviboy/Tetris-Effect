import type { PartGenerator } from '@game/sdk';

/**
 * What the three tracks of Open Arms are made of: a samba of the level's own that counts down to midnight, the first
 * song ever written for the carnival (1899), and the tango that Ernesto Nazareth named after a cinema of Rio (1909).
 * Their harmony leaves the scale at every corner, so notes and chords are written here by their names.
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

// ---------------------------------------------------------------- "Open Arms"

/** The theme of the statue: a sixth up, as arms go up, and slowly down again, three times, each time from a lower step. In D major, sixteen sixteenths to a bar. */
export const NIGHT = [
  '-:2 A4:2 F#5:6 E5:2 D5:4', 'C#5:3 D5:3 E5:2 C#5:8', '-:2 A4:2 E5:6 D5:2 C#5:4', 'B4:3 C5:3 D#5:2 B4:8',
  '-:2 G4:2 D5:6 C#5:2 B4:4', 'Bb4:3 D5:3 E5:2 Bb4:8', 'A4:6 D5:2 B4:8', '-:2 B4:2 C#5:2 E5:2 G5:8',
  '-:2 A4:2 F#5:6 E5:2 D5:4', 'C#5:3 D5:3 E5:2 C#5:8', '-:2 A4:2 E5:6 D5:2 C#5:4', 'B4:3 D#5:3 F#5:2 A5:8',
  'G5:6 F#5:2 E5:4 D5:4', 'E5:6 D5:2 Bb4:8', 'A4:3 B4:3 C#5:2 D5:4 E5:4', 'D5:12 -:4',
] as const;
export const NIGHT_CHORDS = [
  'Dmaj9:16', 'G#m7b5:8 C#7:8', 'F#m7:16', 'B7b9:16', 'Em9:16', 'Gm6:16', 'D/F#:8 Fdim:8', 'Em7:8 A7:8',
  'Dmaj9:16', 'G#m7b5:8 C#7:8', 'F#m7:16', 'B7b9:16', 'Em9:16', 'Gm6:16', 'A7sus:8 A7b9:8', 'D69:16',
] as const;

/** Midnight: what a whole beach can sing. Every bar takes two short steps and holds the third. */
export const MIDNIGHT = [
  'D5:3 E5:3 F#5:2 A5:8', 'F#5:3 E5:3 D5:2 B4:8', 'E5:3 F#5:3 G5:2 B5:8', 'G5:3 F#5:3 E5:2 C#5:8',
  'F#5:3 G5:3 A5:2 D6:8', 'C6:3 A5:3 F#5:2 D5:8', 'B5:3 A5:3 G5:2 D5:8', 'Bb5:3 A5:3 G5:2 E5:8',
  'A5:6 F#5:2 D5:8', 'F#5:3 G5:3 A5:2 D#5:8', 'G5:6 F#5:2 E5:8', 'E5:3 F#5:3 G5:2 C#5:8',
  'D5:3 E5:3 F#5:2 A5:8', 'B5:6 A5:2 G5:8', 'F#5:3 E5:3 D5:2 C#5:4 E5:4', 'D5:12 -:4',
] as const;
export const MIDNIGHT_CHORDS = [
  'D69:16', 'Bm7:16', 'Em7:16', 'A7:16', 'D:16', 'D7/C:16', 'G/B:16', 'Gm6/Bb:16',
  'D/A:16', 'B7/D#:16', 'Em7:16', 'A7:16', 'D/F#:16', 'G6:16', 'A7sus:8 A7:8', 'D69:16',
] as const;
/** The voices that answer in the long notes of the others. */
export const ANSWER = [
  '-:8 F#4:3 E4:3 D4:2', '-:8 D4:3 C#4:3 B3:2', '-:8 G4:3 F#4:3 E4:2', '-:8 E4:3 D4:3 C#4:2',
  '-:8 A4:3 G4:3 F#4:2', '-:8 F#4:3 E4:3 D4:2', '-:8 G4:3 F#4:3 G4:2', '-:8 G4:3 F4:3 E4:2',
  '-:8 A4:3 G4:3 F#4:2', '-:8 A4:3 G4:3 F#4:2', '-:8 B4:3 A4:3 G4:2', '-:8 G4:3 F#4:3 E4:2',
  '-:8 A4:3 G4:3 F#4:2', '-:8 B4:3 A4:3 G4:2', '-:8 G4:4 G4:4', 'F#4:12 -:4',
] as const;
/** Ten strokes, each higher than the last, and then it is midnight. */
export const COUNTDOWN = 'A4:4 B4:4 C#5:4 D5:4 E5:4 F#5:4 G5:4 A5:4 B5:4 C#6:4';

/** Two bars of two beats, as the tamborim of a samba school plays them. */
export const TELECOTECO = 'x.x.xx.x.x.xx.x.';
/** What a guitar plays between Copacabana and Ipanema. */
export const BOSSA = 'x..x..x...x..x..';

// ---------------------------------------------------------------- "Ó Abre Alas"

/**
 * "Ó Abre Alas" by Chiquinha Gonzaga, written for the cordon Rosa de Ouro in February 1899, the first song made for
 * the carnival: read off the score of the composer's digital archive. "Open the wings, I want to come through." In
 * F minor, sixteen sixteenths to a bar; the upbeat stands before it.
 */
export const WINGS_UPBEAT = 'Ab4:2 Ab4:2 G4:2';
export const WINGS = [
  'G4:1 F4:2 -:3 Ab4:4 G4:2 F4:2 E4:2', 'F4:8 -:2 Ab4:2 Ab4:2 G4:2', 'G4:1 F4:2 -:3 Ab4:4 G4:2 F4:2 E4:2', 'F4:8 -:2 F4:2 F4:2 Eb4:2',
  'Eb4:1 Db4:2 -:5 F4:2 F4:2 Eb4:2 Db4:2', 'C4:8 -:2 C4:2 F4:2 Ab4:2', 'C5:4 C5:2 -:2 Bb4:2 Bb4:2 G4:2 E4:2', `F4:8 -:2 ${WINGS_UPBEAT}`,
] as const;
export const WINGS_CHORDS = ['Fm:8 C7:8', 'Fm:14 C7:2', 'Fm:8 C7:8', 'Fm:16', 'Bbm/Db:16', 'Fm/C:16', 'C7:16', 'Fm:14 C7:2'] as const;
/** The two bars with which her piano waits for the singers. */
export const WINGS_VAMP = '-:2 C4+F4:1 Ab3:1 C4+F4:2 Ab3+C4+F4:2 -:2 E3+Bb3+C4:2 -:2 Bb3+C4+E4:2';
/** A second voice of this level's own: it moves where the song stands still. */
export const WINGS_OVER = [
  'C5:8 Bb4:8', 'Ab4:2 Bb4:2 C5:2 Db5:2 C5:8', 'C5:8 Bb4:8', 'Ab4:2 C5:2 F5:2 Eb5:2 C5:8',
  'Db5:8 Bb4:8', 'Ab4:2 G4:2 F4:2 G4:2 Ab4:8', 'G4:8 Bb4:4 C5:4', 'C5:2 Db5:2 C5:2 Bb4:2 Ab4:8',
] as const;

// ---------------------------------------------------------------- "Odeon"

/**
 * "Odeon", Brazilian tango by Ernesto Nazareth, 1909: read off the edition of Musica Brasilis, which follows his own
 * manuscript. In C sharp minor, eight sixteenths to a bar. The bass has the tune, the right hand only answers it.
 */
export const ODEON_UPBEAT = 'G#3:1 G3:1 F#3:1';
export const ODEON_BASS = [
  'E3:3 E3:1 D#3:3 D#3:1', 'C#3:3 C#3:1 B2:3 B2:1', 'A2:3 A2:1 G#2:3 G#2:1', 'F#2:3 A2:1 C#3:1 F#3:1 A3:1 C#4:1',
  'F#4:3 F#4:1 E4:3 E4:1', 'D#4:3 D#4:1 C#4:3 C#4:1', 'B#3:3 B#3:1 G#3:2 B#3:2', `C#3:4 -:1 ${ODEON_UPBEAT}`,
  'E3:3 E3:1 D#3:3 D#3:1', 'C#3:3 C#3:1 B2:3 B2:1', 'A2:3 A2:1 G#2:3 G#2:1', 'F#2:3 F#2:1 E2:3 E2:1',
  'D#2:3 D#2:1 G#2:3 G#2:1', 'C#2:3 C#2:1 F#2:3 F##2:1', 'G#2:3 G#2:1 G#1:3 G#1:1', `C#2:4 -:1 ${ODEON_UPBEAT}`,
] as const;
export const ODEON_RIGHT = [
  '-:2 G#3+C#4+E4+G#4:2 -:2 G#3+B#3+F#4:2', '-:2 G#3+C#4+E4:2 -:2 E#3+G#3+C#4:2', '-:2 F#3+A3+C#4:2 -:2 E#3+B3+C#4:2', '-:2 F#3+A3+C#4:2 -:4',
  '-:2 A4+C#5:2 -:2 F#4+A4+C#5:2', '-:2 F#4+A4:2 -:2 E4+G4+A4:2', '-:2 D#4+F#4+G#4:2 -:1 G#4:1 E5:1 B#4:1', 'D#5:1 C#5:1 E5:1 C#5:1 G#4:1 E4:1 C#4:1 B#3+D#4:1',
  '-:2 G#3+C#4+E4+G#4:2 -:2 G#3+B#3+F#4:2', '-:2 G#3+C#4+E4:2 -:2 E#3+G#3+C#4:2', '-:2 F#3+A3+C#4:2 -:2 E#3+B3+C#4:2', '-:2 F#3+A3+C#4:2 -:2 F#3+A3+C4:2',
  '-:1 B#3+F#4+A4:2 B#3+F#4+G#4:1 -:1 F#4+B#4+E5:2 F#4+B#4+D#5:1', '-:1 E4+G#4+D#5:2 E4+G#4+C#5:1 -:1 C#4+F#4+B4:2 C#4+F#4+A4:1',
  '-:1 C#4+E4+A4:2 C#4+E4+G#4:1 -:1 F#3+B#3+E4:2 F#3+B#3+D#4:1', 'E3+C#4:2 G#3+E4:2 E3+C#4:4',
] as const;
/** The same harmony as a line of chords, for the instruments that this level adds. */
export const ODEON_CHORDS = [
  'C#m:4 G#7/D#:4', 'C#m:4 C#7/B:4', 'F#m/A:4 C#7/G#:4', 'F#m:8', 'F#m:8', 'D#m7b5:4 A7/C#:4', 'G#7/B#:8', 'C#m:8',
  'C#m:4 G#7/D#:4', 'C#m:4 C#7/B:4', 'F#m/A:4 C#7/G#:4', 'F#m:4 F#dim/E:4', 'D#m7b5:4 G#7:4', 'C#m:4 F#m:4', 'C#m/G#:4 G#7:4', 'C#m:8',
] as const;
/** The high answer of the right hand in its last bars, one note at a time. */
export const ODEON_SIGH = ['-:1 A4:2 G#4:1 -:1 E5:2 D#5:1', '-:1 D#5:2 C#5:1 -:1 B4:2 A4:1', '-:1 A4:2 G#4:1 -:1 E4:2 D#4:1', 'C#4:2 E4:2 C#4:4'] as const;

/** The second part, in E major: now the tune is above. Its upbeat stands before it. */
export const ODEON_B_UPBEAT = 'C#5:2 B4:1';
const FIRST_HALF = [
  'A#4:1 G#5:2 F#5:1 A4:1 G#5:2 F#5:1', 'G#4:1 F#5:2 E5:1 -:1 F#5:2 E5:1', 'D#5:1 C#6:2 B5:1 D#5:1 C#6:2 B5:1', 'D5:1 C#6:2 B5:1 -:1 C#6:2 B5:1',
  '-:1 B5:2 A5:1 -:1 G#5:2 F#5:1', '-:1 F#5:2 E5:1 -:1 D#5:2 C#5:1',
] as const;
export const ODEON_B = [...FIRST_HALF, '-:1 C#5:2 B4:1 -:1 F#4:2 F##4:1', `G#4:1 E4:2 C#4:1 B3:1 ${ODEON_B_UPBEAT}`, ...FIRST_HALF, '-:1 B4:2 A#4:1 A4:1 G#4:2 F#4:1', `E4:2 E5:2 -:1 ${ODEON_B_UPBEAT}`] as const;
const SECOND_VOICE = [
  '-:1 E5:2 E5:1 -:1 D#5:2 D#5:1', '-:1 B4:2 B4:1 -:4', '-:1 A5:2 A5:1 -:1 A5:2 A5:1', '-:1 G#5:2 G#5:1 -:1 G#5:2 G#5:1',
  '-:1 F#5:2 F#5:1 -:1 C5:2 C5:1', '-:1 B4:2 B4:1 -:1 G4:2 G4:1',
] as const;
export const ODEON_B_UNDER = [...SECOND_VOICE, '-:1 F#4:2 F#4:1 -:1 D#4:2 D#4:1', '-:8', ...SECOND_VOICE, '-:1 D#4:2 D#4:1 D#4:1 D#4:2 D#4:1', '-:2 B4:2 -:4'] as const;
const HALF_CHORDS = ['F#7/C#:4 B7/D#:4', 'E:4 E/G#:4', 'B7/F#:8', 'G#dim/F:8', 'F#m/A:4 Am:2 A#dim:2', 'E/B:4 A#dim/B:4'] as const;
export const ODEON_B_CHORDS = [...HALF_CHORDS, 'B7:8', 'E:4 E/B:4', ...HALF_CHORDS, 'B7:8', 'E:8'] as const;
