import { riff, type PartGenerator } from '@prismfall/sdk';

/**
 * What the three tracks of Ozymandias are made of.
 *
 * Nobody wrote music down in the Egypt of the pharaohs: what is known are the instruments. So every tune here is this
 * level's own. One thing is not: the two trumpets from the tomb of Tutankhamun were blown again in Cairo in 1933, and
 * each has one note that comes well, the silver one the c above the middle one, the copper one the d beside it. The
 * army's calls were rhythms on a single note, and that is all the trumpets do here (`call`).
 */

export type NoteEvent = ReturnType<PartGenerator>[number];

/** The two notes of the trumpets, as MIDI has them. */
export const TRUMPETS = { silver: 72, copper: 74 } as const;

/** Bars as one phrase. */
export const line = (bars: readonly string[]): string => bars.join(' | ');
/** All of it so many half tones higher. */
export const raised = (by: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note: e.note + by }));
/** Every stroke of a rhythm on one note. */
export const struck = (note: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note }));
/** A trumpet blows a rhythm on its one note. */
export const call = (trumpet: keyof typeof TRUMPETS, rhythm: string, o: { readonly vel: number; readonly gate?: number }): PartGenerator => struck(TRUMPETS[trumpet], riff(rhythm, [1], { octave: 4, vel: o.vel, gate: o.gate ?? 0.6 }));

// ---------------------------------------------------------------- the traveller, and the king

/** What the traveller from an antique land has to tell: it goes round the fifth and comes down by the narrow step. In the degrees of D phrygian dominant (1 is d, 2 e flat, 3 f sharp), sixteen sixteenths to a bar. */
export const TRAVELLER = [
  '5:6 6:2 5:4 3:4', '4:4 3:2 2:2 1:8',
  '1:4 2:4 3:6 4:2', '5:12 -:4',
  '5:6 6:2 7:4 6:4', '5:4 4:2 3:2 4:8',
  '3:4 4:2 3:2 2:6 7,:2', '1:12 -:4',
] as const;
export const TRAVELLER_CHORDS = ['I', 'vii', 'iv', 'I', 'I7', 'iv', 'vii', 'I'] as const;

/** "My name is Ozymandias, king of kings": great steps upwards, and down again one by one. */
export const KING_OF_KINGS = [
  '1:8 5:8', '6:4 5:4 4:4 3:4',
  "4:8 1':8", '7:4 6:4 5:8',
  "5:8 2':8", "1':4 7:4 6:4 5:4",
  '4:4 5:2 4:2 3:4 2:4', '1:16',
] as const;
export const KING_CHORDS = ['I', 'iv', 'iv', 'I7', 'II', 'iv', 'II', 'I'] as const;
/** What the strings hold under it. */
export const KING_UNDER = ['3:16', '4:8 6:8', '6:16', '5:8 3:8', '4:16', '4:8 6:8', '2:8 4:8', '3:16'] as const;

// ---------------------------------------------------------------- the gang

/** A song to haul by: the leader has two bars, and in the next two the gang answers and pulls. In five notes from d (1 d, 2 f, 3 g, 4 a, 5 c). */
export const LEADER = [
  '5:4 6:2 5:2 4:4 3:4', '4:4 3:2 2:2 1:8', '-:16', '-:16',
  '5:4 6:2 7:2 8:6 7:2', '6:4 5:2 6:2 4:8', '-:16', '-:16',
] as const;
export const GANG = [
  '-:16', '-:16', '1:6 1:2 2:4 3:4', '2:4 1:12',
  '-:16', '-:16', '1:6 1:2 2:4 3:4', '4:4 3:4 1:8',
] as const;
export const GANG_CHORDS = ['i', 'i', 'iii', 'i', 'v', 'iv', 'iii', 'i'] as const;
/** Where the gang pulls: on every one of these strokes the sledge moves (sixteenths from the beginning of the eight bars). */
export const PULLS = [32, 40, 48, 96, 104, 112, 120] as const;
/** The strokes of a rhythm of eight bars that falls on the pulls. */
export const pulls = (stroke = 'X'): string => Array.from({ length: 128 }, (_, i) => ((PULLS as readonly number[]).includes(i) ? stroke : '.')).join('');

// ---------------------------------------------------------------- the feast

/** A dance in seven: two and two and three eighths to a step, two steps to a bar of twenty-eight sixteenths. In the degrees of D mixolydian. */
export const DANCE = [
  '1:2 3:2 5:2 4:2 3:2 2:2 1:2', '2:2 4:2 6:2 5:4 4:2 3:2',
  '5:2 5:2 6:2 7:2 6:2 5:4', '4:2 5:2 4:2 3:2 2:2 1:4',
  "1':2 7:2 6:2 5:2 6:2 7:4", '6:2 5:2 4:2 3:4 4:2 5:2',
  '5:4 3:2 4:2 2:6', '1:2 2:2 3:2 1:8',
] as const;
export const DANCE_CHORDS = ['I', 'v', 'IV', 'I'] as const;
/** The same after too much beer: it starts an eighth late, and has to hurry at the end. */
export function staggered(steps: readonly string[]): string {
  const notes = steps.join(' ').split(/\s+/);
  const last = notes[notes.length - 1]!;
  const [degree, long] = last.split(':') as [string, string];
  return ['-:2', ...notes.slice(0, -1), `${degree}:${Number(long) - 2}`].join(' ');
}
/** How many sixteenths a phrase is long. */
export const lengthOf = (phrase: string): number => phrase.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).reduce((n, note) => n + Number(note.split(':')[1]), 0);
