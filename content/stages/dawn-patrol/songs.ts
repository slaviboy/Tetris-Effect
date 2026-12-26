import { melody, type PartGenerator } from '@prismfall/sdk';

/**
 * What the three tracks of Dawn Patrol are made of: a theme of the level's own that keeps rising, the most famous
 * song there is about balloons, as it was printed in 1868, and a tune that finds its way back as a balloon does.
 */

export type NoteEvent = ReturnType<PartGenerator>[number];

/** Bars as one phrase. */
export const line = (bars: readonly string[]): string => bars.join(' | ');
/** All of it so many half tones higher. */
export const raised = (by: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note: e.note + by }));
/** How many sixteenths a phrase is long. */
export const lengthOf = (phrase: string): number => phrase.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).reduce((n, note) => n + Number(note.split(':')[1]), 0);
/** A melody that may leave the scale: `2#` is half a tone over the second step. */
export function sung(phrase: string, opts: Parameters<typeof melody>[1] = {}): PartGenerator {
  const notes = phrase.replace(/\|/g, ' ').split(/\s+/).filter((t) => t && !t.startsWith('-'));
  const plain = melody(phrase.replace(/#/g, ''), opts);
  return (ctx) => plain(ctx).map((e, i): NoteEvent => (notes[i % notes.length]!.includes('#') ? { ...e, note: e.note + 1 } : e));
}
/** The same phrase, so many times slower. */
export const slower = (phrase: string, times: number): string => phrase.replace(/:(\d+)/g, (_, n: string) => `:${Number(n) * times}`);

// ---------------------------------------------------------------- lighter than air

/** The theme of the ground crew: small steps up, and it never quite comes down. In the degrees of F lydian (1 f, 2 g, 3 a, 4 b, 5 c, 6 d, 7 e), sixteen sixteenths to a bar. */
export const LAUNCH = [
  '5:6 6:2 7:8', "1':6 7:2 5:8", '4:6 5:2 6:8', '5:16',
  '3:6 4:2 5:8', '7:6 6:2 4:8', '3:4 2:4 3:4 5:4', '2:12 -:4',
] as const;
export const LAUNCH_CHORDS = ['I', 'vi', 'II', 'V', 'iii', 'vii', 'I', 'II'] as const;

/** Lift-off: every bar begins low and lets go upwards. Eight bars that stay in the air, and eight that come home. */
export const LIFT = [
  "5:4 1':4 3':8", "2':6 1':2 7:8", "6:4 1':4 4':8", "3':6 2':2 1':8",
  "5:4 1':4 3':8", "5':6 4':2 3':8", "2':4 1':4 7:4 5:4", "2':16",
  "5:4 1':4 3':8", "2':6 1':2 7:8", "6:4 1':4 4':8", "3':6 4':2 5':8",
  "6':6 5':2 3':8", "5':6 4':2 3':8", "2':4 3':4 2':4 7:4", "1':16",
] as const;
export const LIFT_CHORDS = ['I', 'vii', 'II', 'vi', 'I', 'iii', 'V', 'II', 'I', 'vii', 'II', 'I', 'vi', 'iii', 'V', 'I'] as const;
/** What the strings hold under it. */
export const LIFT_UNDER = ['3:16', '2:16', '4:16', '3:16', '3:16', '5:16', '5:8 7:8', '6:16', '3:16', '2:16', '4:16', '5:16', "1':16", '7:16', '7:8 5:8', '5:16'] as const;

// ---------------------------------------------------------------- "Up in a Balloon"

/**
 * "Up in a Balloon", words and music by G. W. Hunt, London 1868, sung by George Leybourne: read off a printed edition
 * of the time. In the degrees of B flat major. The verse is in 6/8, twelve sixteenths to a bar; the upbeat stands
 * before it (`UPBEAT`) and before its second line in its eighth bar.
 */
export const UPBEAT = '5,:2';
export const VERSE = [
  '5,:4 1:2 1:4 3:2', '2:2 3:2 4:2 6,:4 1:1 1:1', '7,:2 1:2 2:2 6,:2 6,:2 7,:2', '1:2 2:2 3:2 5,:4 5,:1 5,:1',
  '5,:4 1:2 1:2 1:2 3:2', '2:2 3:2 4:2 6,:4 6,:2', '6,:2 7,:2 6,:2 6,:2 5,:2 1:2', '7,:2 3:2 2:2 1:4 2:2',
  '2:2 2:2 2:2 2:2 2:2 2:2', '1:2 7,:2 6,:2 2:2 2:2 2:1 2:1', '2:2 3:2 2:2 2:2 3:2 2:2', '1:2 7,:2 6,:2 5,:4 2:2',
  '2:2 3:2 2:2 2:2 3:2 2:2', '1:2 7,:2 6,:2 2:4 2:1 2:1', '3:2 4:2 3:2 2:2 1:2 7,:2', '1:2 7,:2 6,:2 5,:6',
] as const;
export const VERSE_CHORDS = ['I', 'ii', 'V7', 'I', 'I', 'ii', 'V7', 'I', 'V', 'ii7', 'V', 'V', 'V', 'ii7', 'I', 'V'] as const;
/** The chorus is printed in 2/4, with dotted eighths and sixteenths; here it keeps the lilt of the verse, long and short as two to one. */
export const CHORUS = [
  '5,:4 3,:2 5,:4 1:2', '3:6 3:4 -:2', '2:4 1#:2 2:4 4:2', '6,:6 6,:4 -:2',
  '7,:4 6#,:2 7,:4 1:2', '2:4 7,:2 6,:4 5,:2', '1:4 7,:2 1:4 3:2', '5,:6 5,:4 -:2',
  '5,:4 3,:2 5,:4 1:2', '3:6 3:4 -:2', '2:4 1#:2 2:4 4:2', '6:6 6:4 6:2',
  '6,:4 7,:2 1:4 6,:2', '5,:4 3,:2 5,:4 1:2', '3:4 4:2 2:4 3:2', '1:6 1:4 -:2',
] as const;
export const CHORUS_CHORDS = ['I', 'I', 'ii', 'ii', 'V7', 'V7', 'I', 'V', 'I', 'I', 'ii', 'ii', 'IV', 'I', 'V7', 'I'] as const;
/** A second voice of this level's own that floats over the chorus: long notes, out of the chords. */
export const FLOATING = [
  '5:12', "1':12", "2':6 6:6", '4:12', '2:6 4:6', '5:12', '5:6 3:6', '2:12',
  '5:12', "1':12", "2':6 6:6", "2':12", "4':12", "3':12", "2':6 7:6", "1':12",
] as const;

// ---------------------------------------------------------------- the box

/**
 * "The box" is what the winds of Albuquerque do on many mornings: low over the valley they blow to the south, higher
 * up to the north, so that a balloon can drift out low, climb, and come back to where it took off. The tune does the
 * same: it goes out low, and comes home high, note for note backwards. Played together the two fit, for the chords
 * read the same from both ends. In the degrees of A dorian.
 */
export const OUT = [
  '1:4 3:4 5:8', '4:6 2:2 7,:8', '1:4 4:4 6:8', '5:6 7:2 5:8',
  '2:4 5:4 7:8', '6:6 4:2 6:8', '7:4 4:4 2:8', '3:6 2:2 1:8',
] as const;
export const BOX_CHORDS = ['i', 'VII', 'IV', 'v', 'v', 'IV', 'VII', 'i'] as const;
/** The same phrase from its last note to its first. */
export const backwards = (phrase: string): string => phrase.split(/\s+/).filter(Boolean).reverse().join(' ');
