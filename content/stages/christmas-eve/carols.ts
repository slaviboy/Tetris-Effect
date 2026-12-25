import { beat, melody, type PartGenerator } from '@prismfall/sdk';

/**
 * The carols of Christmas Eve, note for note as they are sung, and what a few reindeer, a mountain
 * and a guitar make of them. The tunes are all far older than any copyright; the settings are this
 * level's own. Each tune is a list of bars, so that a voice can enter anywhere.
 */

export type NoteEvent = ReturnType<PartGenerator>[number];

/** "Jingle Bells", printed in Boston in 1857 as "The One Horse Open Sleigh" (James Lord Pierpont): two beats in a bar, an eighth for a syllable. */
export const JINGLE = {
  verse: [
    '5,:2 3:2 2:2 1:2', '5,:6 5,:1 5,:1', '5,:2 3:2 2:2 1:2', '6,:8',
    '6,:2 4:2 3:2 2:2', '7,:8', '5:2 5:2 4:2 2:2', '3:8',
    '5,:2 3:2 2:2 1:2', '5,:8', '5,:2 3:2 2:2 1:2', '6,:6 6,:2',
    '6,:2 4:2 3:2 2:2', '5:2 5:2 5:2 5:2', '6:2 5:2 4:2 2:2', '1:4 5:4',
  ],
  chorus: [
    '3:2 3:2 3:4', '3:2 3:2 3:4', '3:2 5:2 1:3 2:1', '3:8',
    '4:2 4:2 4:3 4:1', '4:2 3:2 3:2 3:1 3:1', '3:2 2:2 2:2 3:2', '2:4 5:4',
    '3:2 3:2 3:4', '3:2 3:2 3:4', '3:2 5:2 1:3 2:1', '3:8',
    '4:2 4:2 4:3 4:1', '4:2 3:2 3:2 3:1 3:1', '5:2 5:2 4:2 2:2', '1:8',
  ],
} as const;

/** "God Rest You Merry, Gentlemen" (English, 18th century or older; the tune first printed in 1829): four beats in a bar. The upbeat to the next verse stands in the last bar. */
export const TIDINGS = [
  '1:4 5:4 5:4 4:4', '3:4 2:4 1:4 7,:4', '1:4 2:4 3:4 4:4', '5:12 1:4',
  '1:4 5:4 5:4 4:4', '3:4 2:4 1:4 7,:4', '1:4 2:4 3:4 4:4', '5:12 5:4',
  '6:4 4:4 5:4 6:4', "7:4 1':4 5:4 4:4", '3:4 1:4 2:4 3:4', '4:8 3:4 4:4',
  '5:8 6:4 5:4', '5:4 4:4 3:4 2:4', '1:8 3:2 2:2 1:4', '4:8 3:4 4:4',
  "5:4 6:4 7:4 1':4", '5:4 4:4 3:4 2:4', '1:16', '-:12 1:4',
] as const;

/** "Stille Nacht" (Franz Xaver Gruber, Oberndorf near Salzburg, 1818): three beats in a bar. `low`: the second voice of the duet it was written as. */
export const STILLE = {
  high: [
    '5:6 6:2 5:4', '3:12', '5:6 6:2 5:4', '3:12', "2':8 2':4", '7:12', "1':8 1':4", '5:12',
    '6:8 6:4', "1':6 7:2 6:4", '5:6 6:2 5:4', '3:12', '6:8 6:4', "1':6 7:2 6:4", '5:6 6:2 5:4', '3:12',
    "2':8 2':4", "4':6 2':2 7:4", "1':12", "3':12", "1':4 5:4 3:4", '5:6 4:2 2:4', '1:12', '1:8 -:4',
  ],
  low: [
    '3:6 4:2 3:4', '1:12', '3:6 4:2 3:4', '1:12', '7:8 7:4', '5:12', '5:8 5:4', '3:12',
    '4:8 4:4', '6:6 5:2 4:4', '3:6 4:2 3:4', '1:12', '4:8 4:4', '6:6 5:2 4:4', '3:6 4:2 3:4', '1:12',
    '7:8 7:4', "2':6 7:2 5:4", '3:12', '5:12', '3:4 3:4 1:4', '7,:6 2:2 7,:4', '1:12', '1:8 -:4',
  ],
} as const;

/** Bars as one phrase. */
export const line = (bars: readonly string[]): string => bars.join(' | ');

/** What one bell has of a tune: its own note, and rests while the others ring. */
export const own = (tune: string, bell: number): string =>
  tune
    .split(/\s+/)
    .map((t) => (t === '|' || t.startsWith(`${bell}:`) ? t : t.replace(/^[^:]+/, '-')))
    .join(' ');

/** The same phrase, so many times slower. */
export const slower = (tune: string, times: number): string => tune.replace(/:(\d+)/g, (_, n: string) => `:${Number(n) * times}`);

/**
 * Plain hunt on five bells, as ringers in a church tower have rung it since the 17th century: from one
 * row to the next each bell changes places with a neighbour, no row comes twice, and after ten of them
 * they are back in rounds, from the highest bell down to the lowest.
 */
export function plainHunt(rows: number): number[][] {
  const out: number[][] = [];
  let row = [5, 4, 3, 2, 1];
  for (let r = 0; r < rows; r++) {
    out.push(row);
    const next = [...row];
    for (let i = r % 2; i + 1 < next.length; i += 2) [next[i], next[i + 1]] = [next[i + 1]!, next[i]!];
    row = next;
  }
  return out;
}

const stepsOf = (ctx: Parameters<PartGenerator>[0]): number => ctx.beatsPerBar * 4;

/** The part comes in so many bars after the section has begun. */
export const later = (bars: number, part: PartGenerator): PartGenerator => (ctx) =>
  part({ ...ctx, bars: ctx.bars - bars, chords: ctx.chords.slice(bars) }).map((e): NoteEvent => ({ ...e, step: e.step + bars * stepsOf(ctx) }));

/** It plays the first so many bars and then leaves off. */
export const until = (bars: number, part: PartGenerator): PartGenerator => (ctx) => part({ ...ctx, bars, chords: ctx.chords.slice(0, bars) });

/** All of it so many half tones higher. */
export const raised = (by: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note: e.note + by }));

/** Every stroke of a rhythm on one note. */
export const struck = (note: number, part: PartGenerator): PartGenerator => (ctx) => part(ctx).map((e): NoteEvent => ({ ...e, note }));

/** A harness full of small round bells: every step shakes three of them, and never the same three. */
export const strap = (pattern: string, opts: { vel?: number; prob?: number; ramp?: readonly [number, number] } = {}): PartGenerator => (ctx) =>
  beat(pattern, opts)(ctx).flatMap((e) => [0, 1, 2].map((i): NoteEvent => ({ ...e, step: e.step + i * 0.12, note: 96 + Math.floor(ctx.rand() * 14), vel: e.vel * (1 - i * 0.24) })));

/** A phrase from its `from`th bar on, round and round: how a voice that began that much later stands when a verse begins anew. */
export const turnedBy = <T>(bars: readonly T[], from: number): T[] => bars.map((_, i) => bars[(((i + from) % bars.length) + bars.length) % bars.length]!);

/** The tune of some bars as a part. */
export const sung = (bars: readonly string[], opts: Parameters<typeof melody>[1] = {}): PartGenerator => melody(line(bars), opts);
