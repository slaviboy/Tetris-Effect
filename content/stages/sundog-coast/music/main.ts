import { beat, composition, melody, once, type PartGenerator } from '@prismfall/sdk';

/**
 * "Three Suns": diamond dust in dead calm air at forty below, and a low sun with a mock sun on
 * either side; B lydian at 142 BPM in a quick, light three. There is one tune, and it is heard as
 * three suns. The true one stands in the middle. Its image on the left has every note a quarter of
 * a bar early, its image on the right a quarter of a bar late, both an octave up and with a few
 * notes missing, because they are only light: so each note comes up on the left, stands, and goes
 * down on the right, and the three together glitter although nobody plays anything but the tune.
 * The raised fourth is the glint in every phrase, and no image ever lacks it.
 * The chords change every fourth bar only, and under the drops the low strings have the tune as
 * well, at a quarter of the speed: the first half of it in the first drop, the second half in the
 * last. The bass and the drum go two to the bar against the tune's notes of two beats, so nothing
 * here is a waltz. The true sun is heard alone, then with its images; a stair of fifths climbs into
 * the tune, whose first three notes are its last steps; in the break the slow tune is laid bare, an
 * octave further down. In the bridge the middle sun is gone: only the images play, and everything
 * else keeps clear of the places where the tune had its notes, so that the hole has its shape. In
 * the last drop a flute draws a long arc overhead and the images close in, a sixteenth nearer with
 * every phrase, until for the last one all three strike as one.
 * Original composition for Prismfall.
 */

/** The tune in four phrases of four bars: notes of two beats laid across the bars, three quick ones, and a breath. */
const PHRASES = [
  '3:8 7,:8 4:8 5:4 3:4 1:4 2:8 -:4',
  '-:4 3:4 6:4 4:12 5:4 4:4 2:4 6,:8 -:4',
  '3:8 7,:8 4:8 5:4 7:4 6:4 3:8 -:4',
  '5:8 4:8 7,:8 3:4 2:4 7,:4 5,:8 -:4',
];
const PHRASE = 48;
const TUNE = PHRASES.join(' | ');
/** The last phrase once more, coming home. */
const HOME = '5:8 4:8 7,:8 3:4 2:4 7,:4 1:8 -:4';
/** The stair (8 bars): the scale as a chain of fifths, 1 5 2 6 3 7 4. Slowly and short of the top, then twice as fast to the raised fourth, then its first four steps once more: the tune's first notes are the other three. */
const STAIR = '1:8 5,:8 2:8 6,:8 3:8 7,:8 | 1:4 5,:4 2:4 6,:4 3:4 7,:4 4:4 -:4 1:4 5,:4 2:4 6,:4';

/** The notes that an image has not got, counted from the first note of the tune (0): different ones left and right, so that between them nothing is lost. */
const LEFT_LACKS = [1, 5, 8, 12, 15, 19, 23, 26];
const RIGHT_LACKS = [3, 7, 10, 14, 18, 21, 25];
/** All that the first half of the tune has besides the raised fourths. */
const ALL_BUT_GLINTS = [0, 1, 3, 4, 5, 6, 7, 8, 10, 12, 13];
interface Ray {
  /** Sixteenths from the start of the phrase. */
  readonly at: number;
  readonly degree: string;
  readonly steps: number;
}
/** A phrase taken apart, rests included. */
const read = (phrase: string): Ray[] => {
  let now = 0;
  return phrase.split(/[\s|]+/).map((token) => {
    const [degree, steps] = token.split(':') as [string, string];
    now += Number(steps);
    return { at: now - Number(steps), degree, steps: Number(steps) };
  });
};
/** ... and put together again, `length` sixteenths long, with rests wherever nothing sounds. */
const write = (rays: readonly Ray[], length: number): string => {
  const line: string[] = [];
  let now = 0;
  rays.forEach((ray, i) => {
    const steps = Math.min(ray.steps, (rays[i + 1]?.at ?? length) - ray.at);
    if (ray.at > now) line.push(`-:${ray.at - now}`);
    line.push(`${ray.degree}:${steps}`);
    now = ray.at + steps;
  });
  if (now < length) line.push(`-:${length - now}`);
  return line.join(' ');
};
const lengthOf = (phrase: string): number => read(phrase).reduce((sum, ray) => sum + ray.steps, 0);
/**
 * A phrase as an image shows it: every note `away` sixteenths from its true place (below zero is
 * early), and some notes not there. What is pushed over one end comes round at the other.
 */
const image = (phrase: string, away: (at: number) => number, lacks: readonly number[] = []): string => {
  const length = lengthOf(phrase);
  const seen = read(phrase)
    .filter((ray) => ray.degree !== '-')
    .filter((_, i) => !lacks.includes(i))
    .map((ray) => ({ ...ray, at: (ray.at + away(ray.at) + length) % length }));
  return write(seen.sort((a, b) => a.at - b.at), length);
};
/** A line with a hole in it: wherever the tune would strike a note, it rests. */
const hollow = (line: string): string => {
  const struck = new Set(read(TUNE).filter((ray) => ray.degree !== '-').map((ray) => ray.at));
  return write(read(line).filter((ray) => ray.degree !== '-' && !struck.has(ray.at)), lengthOf(line));
};
/** A quarter of a bar early, a quarter of a bar late. */
const EARLY = (): number => -3;
const LATE = (): number => 3;
const LEFT = image(TUNE, EARLY, LEFT_LACKS);
const RIGHT = image(TUNE, LATE, RIGHT_LACKS);
/** The last time: three sixteenths away in the first phrase, then two, then one, then none, and in the last phrase nothing is missing. */
const nearer = (at: number): number => 3 - Math.floor(at / PHRASE);
const LEFT_CLOSING = image(TUNE, (at) => -nearer(at), [0, 1, 5, 8, 12, 15, 19]);
const RIGHT_CLOSING = image(TUNE, nearer, [3, 7, 10, 14, 18]);
/** On the stair the left image already sees the sun it is climbing to: what comes round at its end is the first note of the tune. */
const LEFT_STAIR = image(STAIR.replace('1', '3'), EARLY);
const RIGHT_STAIR = image(STAIR, LATE);
/** A phrase at a quarter of its speed. */
const slowly = (phrase: string): string => phrase.replace(/:(\d+)/g, (_, steps: string) => `:${Number(steps) * 4}`);

/** The arc (32 bars): it rises for more than half of its way, touches the top once and comes down. */
const ARC = '3,:36 5,:12 | 6,:36 7,:12 | 7,:36 2:12 | 2:36 -:12 | 3:36 5:12 | 4:24 2:24 | 7,:48 | 2,:36 -:12';

/** A chord lasts four bars. */
const long = (...chords: readonly string[]): string[] => chords.flatMap((chord) => [chord, chord, chord, chord]);
const FIRST = ['I9', 'IIadd9', 'vi7', 'Vadd9'];
const SECOND = ['I9', 'IIadd9', 'iii7', 'Vadd9'];
const BOTH = [...FIRST, ...SECOND];
/** Without the sun the first chord is a darker one. */
const SHADED = ['vi7', 'IIadd9', 'iii7', 'Vadd9'];
/** Five notes for every chord, low to high and close to those of the next. */
const FACETS: Record<string, readonly string[]> = {
  I9: ['5,', '7,', '2', '3', '5'],
  IIadd9: ['6,', '2', '3', '4', '6'],
  iii7: ['5,', '7,', '2', '3', '5'],
  Vadd9: ['5,', '7,', '2', '5', '6'],
  vi7: ['6,', '1', '3', '5', '6'],
};
const facet = (chord: string, number: number): string => (FACETS[chord] as readonly string[])[number - 1] as string;
/** Running eighths, four bars to a chord (a digit is a note of the chord, an eighth each): a figure of five over six to the bar, with a breath at the end or going on without one. */
const RUN = '132451 324513 24513. 2451..';
const RUN_ON = '132451 324513 245132 451324';
/** Only the off-beats: a second hand an octave up in the drops. */
const SPRAY = '.5.4.2 .5.3.4 .2.5.4 .3.5..';
const run = (chords: readonly string[], ...figures: readonly string[]): string =>
  chords.map((chord, i) => [...(figures[i % figures.length] as string).replace(/ /g, '')].map((digit) => (digit === '.' ? '-:2' : `${facet(chord, Number(digit))}:2`)).join(' ')).join(' | ');
/** A chord held for its four bars, one voice to each note. */
const held = (chords: readonly string[], notes: readonly number[], octave: number, vel: number): PartGenerator[] =>
  notes.map((note) => melody(chords.map((chord) => `${facet(chord, note)}:${PHRASE}`).join(' | '), { octave, gate: 0.84, vel }));
const sky = (chords: readonly string[], vel: number): PartGenerator[] => held(chords, [1, 2, 3, 4], 3, vel);
const halo = (chords: readonly string[], vel: number): PartGenerator[] => held(chords, [1, 2, 3], 4, vel);

/** Roots and fifths of the bass, all in the octave under the strings. */
const GROUND: Record<string, readonly [string, string]> = { I9: ['1', '5,'], IIadd9: ['2', '6,'], iii7: ['3,', '7,'], Vadd9: ['5,', '2'], vi7: ['6,', '3'] };
/** The bass under a chord of four bars, R its root and F its fifth. */
const ground = (chords: readonly string[], steps: string): string =>
  chords.map((chord) => steps.replace(/R/g, (GROUND[chord] as readonly [string, string])[0]).replace(/F/g, (GROUND[chord] as readonly [string, string])[1])).join(' | ');
const WIDE = 'R:18 F:6 | R:18 R:6';
const STILL = '-:2 R:40 -:6';
const TWO_TO_THE_BAR = 'R:6 R:6 | R:6 F:6 | R:6 R:6 | R:6 F:4 R:2';
/** The drum on the bass, two to the bar; the brush a quarter of a bar later each time, where the images are. */
const DRUM = 'X.....x.....x.....x.....X.....x.....x.....x...o.';
const BRUSH = '...x.....x.....x.....x.....x.....x.....x..o..x.o';
/** Diamond dust: grains that are there or not. */
const DUST = 'o..o.oo..o.o|.oo..o.oo..o|o.o..o.o.oo.|..oo.o..o..o';
/** Fewer of them, and none on an eighth. */
const THIN_DUST = '.o.o...o.o..|...o.o.o...o|.o...o.o.o..|...o...o.o.o';

export default composition({
  id: 'sundog-coast-main',
  title: 'Three Suns',
  bpm: 142,
  beatsPerBar: 3,
  key: 'B',
  scale: 'lydian',
  swing: 0,
  space: { decay: 3.4, wet: 0.3, damping: 0.3 },
  stinger: 'sun',
  instruments: {
    sun: { kind: 'mallet', ratio: 3, index: 1.3, decay: 1.1, gain: 0.86, reverb: 0.35, delay: 0.1 },
    left: { kind: 'bell', ratio: 7, index: 0.5, decay: 0.9, gain: 0.42, pan: -0.78, reverb: 0.45 },
    right: { kind: 'bell', ratio: 7.02, index: 0.5, decay: 0.9, gain: 0.42, pan: 0.78, reverb: 0.45 },
    glass: { kind: 'organ', voices: 2, attack: 0.09, release: 0.4, cutoff: 3000, gain: 0.44, pan: 0.05, reverb: 0.6 },
    ice: { kind: 'pluck', wave: 'triangle', cutoff: 1200, resonance: 1.5, envAmount: 1.6, decay: 0.2, sustain: 0.15, gain: 0.56, pan: -0.2, reverb: 0.3, delay: 0.12 },
    sky: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 9, cutoff: 1300, attack: 0.9, release: 3, gain: 0.3, reverb: 0.7, duck: 0.15 },
    deep: { kind: 'strings', voices: 3, detune: 7, cutoff: 800, attack: 0.5, release: 1.4, gain: 0.62, pan: -0.12, reverb: 0.5 },
    halo: { kind: 'choir', attack: 1.2, release: 2.6, gain: 0.4, reverb: 0.85, layer: 0.55, duck: 0.15 },
    arc: { kind: 'flute', index: 1.2, attack: 0.25, release: 0.7, glide: 0.12, gain: 0.4, pan: 0.2, reverb: 0.7, delay: 0.2 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.4, decay: 0.22, release: 0.18, gain: 0.76, duck: 0.15 },
    kick: { kind: 'kick', tone: 92, decay: 0.24, gain: 0.7 },
    brush: { kind: 'shaker', tone: 6400, decay: 0.06, gain: 0.34, pan: -0.25, reverb: 0.15 },
    frost: { kind: 'hat', tone: 9500, decay: 0.03, gain: 0.3, pan: 0.35, reverb: 0.3 },
    crystals: { kind: 'crash', tone: 6000, decay: 1.5, gain: 0.22, reverb: 0.5 },
  },
  sections: [
    {
      name: 'forty below, and no wind',
      kind: 'intro',
      bars: 8,
      intensity: 0.16,
      chords: long('I9', 'IIadd9'),
      parts: {
        left: melody(image(PHRASES.slice(0, 2).join(' '), EARLY, ALL_BUT_GLINTS), { octave: 5, vel: 0.58 }),
        right: melody(image(PHRASES.slice(0, 2).join(' '), LATE, ALL_BUT_GLINTS), { octave: 5, vel: 0.58 }),
        sky: sky(['I9', 'IIadd9'], 0.5),
        deep: melody('1:48 | 2:42 -:6', { octave: 2, vel: 0.6 }),
        ice: melody(`-:48 | ${run(['IIadd9'], RUN)}`, { octave: 3, vel: 0.44, ramp: [0.4, 1] }),
        frost: beat(DUST, { vel: 0.8, prob: 0.6 }),
      },
    },
    {
      name: 'one low sun',
      kind: 'verse',
      bars: 16,
      intensity: 0.32,
      chords: long(...FIRST),
      parts: {
        sun: melody(TUNE, { octave: 4, vel: 0.56 }),
        sky: sky(FIRST, 0.42),
        ice: melody(run(FIRST, RUN), { octave: 3, vel: 0.44 }),
        bass: melody(ground(FIRST, WIDE), { octave: 2, gate: 0.9, vel: 0.56 }),
        kick: beat('x.................x.....', { vel: 0.64 }),
        frost: beat(DUST, { vel: 0.8, prob: 0.6 }),
      },
    },
    {
      name: 'and one on either side',
      kind: 'verse',
      bars: 16,
      intensity: 0.48,
      chords: long(...SECOND),
      parts: {
        sun: melody(TUNE, { octave: 4, vel: 0.6 }),
        left: melody(LEFT, { octave: 5, vel: 0.48 }),
        right: melody(RIGHT, { octave: 5, vel: 0.48 }),
        sky: sky(SECOND, 0.44),
        ice: melody(run(SECOND, RUN), { octave: 3, vel: 0.46 }),
        bass: melody(ground(SECOND, TWO_TO_THE_BAR), { octave: 2, gate: 0.8, vel: 0.6 }),
        kick: beat(DRUM, { vel: 0.68 }),
        brush: beat(BRUSH, { vel: 0.6 }),
        frost: beat(DUST, { vel: 0.84, prob: 0.7 }),
      },
    },
    {
      name: 'the light climbs the dust',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: long('IIadd9', 'Vadd9'),
      parts: {
        sun: melody(STAIR, { octave: 4, vel: 0.62, ramp: [0.92, 1.08] }),
        left: melody(LEFT_STAIR, { octave: 5, vel: 0.5, ramp: [0.9, 1.1] }),
        right: melody(RIGHT_STAIR, { octave: 5, vel: 0.5, ramp: [0.9, 1.1] }),
        sky: sky(['IIadd9', 'Vadd9'], 0.48),
        halo: halo(['IIadd9', 'Vadd9'], 0.42),
        ice: melody(run(['IIadd9', 'Vadd9'], RUN_ON), { octave: 3, vel: 0.5, ramp: [0.9, 1.15] }),
        bass: melody(ground(['IIadd9'], 'R:6 R:6 '.repeat(4)) + ' | ' + ground(['Vadd9'], 'R:6 R:6 | R:6 R:6 | R:3 R:3 R:3 R:3 | R:3 R:3 -:6'), { octave: 2, gate: 0.8, vel: 0.62, ramp: [0.95, 1.05] }),
        kick: beat('x.....x.....'.repeat(6) + 'x..x..x..x..x..x........', { vel: 0.74, ramp: [0.9, 1.1] }),
        brush: beat('...x.....x..', { vel: 0.66, ramp: [0.8, 1.2] }),
        frost: beat('o.oo.oo.oo.o', { vel: 0.9, prob: 0.9, ramp: [0.7, 1.1] }),
      },
    },
    {
      name: 'three suns',
      kind: 'drop',
      bars: 32,
      intensity: 0.86,
      chords: long(...BOTH),
      parts: {
        crystals: once({ vel: 0.6 }),
        sun: melody(TUNE, { octave: 4, vel: 0.68 }),
        left: melody(LEFT, { octave: 5, vel: 0.56 }),
        right: melody(RIGHT, { octave: 5, vel: 0.56 }),
        glass: melody(`-:192 | ${TUNE}`, { octave: 4, gate: 0.95, vel: 0.56 }),
        deep: melody(slowly(PHRASES.slice(0, 2).join(' ')), { octave: 3, gate: 0.94, vel: 0.62 }),
        sky: sky(BOTH, 0.46),
        halo: halo(BOTH, 0.46),
        ice: [melody(run(BOTH, RUN_ON, RUN), { octave: 3, vel: 0.5 }), melody(run(BOTH, SPRAY), { octave: 4, vel: 0.36 })],
        bass: melody(ground(BOTH, TWO_TO_THE_BAR), { octave: 2, gate: 0.82, vel: 0.68 }),
        kick: beat(DRUM, { vel: 0.8 }),
        brush: beat(BRUSH, { vel: 0.76 }),
        frost: beat('o.oo.oo.oo.o', { vel: 0.95, prob: 0.8 }),
      },
    },
    {
      name: 'how slowly it turns',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: long('I9', 'IIadd9'),
      parts: {
        deep: melody(slowly('3:8 7,:8 4:8'), { octave: 2, gate: 0.96, vel: 0.74 }),
        sky: sky(['I9', 'IIadd9'], 0.44),
        frost: beat(DUST, { vel: 0.8, prob: 0.5 }),
      },
    },
    {
      name: 'only the images',
      kind: 'bridge',
      bars: 16,
      intensity: 0.42,
      chords: long(...SHADED),
      parts: {
        left: melody(LEFT, { octave: 5, vel: 0.58 }),
        right: melody(RIGHT, { octave: 5, vel: 0.58 }),
        sky: sky(SHADED, 0.44),
        ice: melody(hollow(run(SHADED, RUN_ON)), { octave: 3, vel: 0.46 }),
        bass: melody(ground(SHADED, STILL), { octave: 2, vel: 0.56 }),
        frost: beat(THIN_DUST, { vel: 0.9, prob: 0.8 }),
      },
    },
    {
      name: 'the same stair, and the sun on it',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: long('IIadd9', 'Vadd9'),
      parts: {
        sun: melody(STAIR, { octave: 4, vel: 0.64, ramp: [0.92, 1.08] }),
        left: melody(LEFT_STAIR, { octave: 5, vel: 0.52, ramp: [0.9, 1.1] }),
        right: melody(RIGHT_STAIR, { octave: 5, vel: 0.52, ramp: [0.9, 1.1] }),
        glass: melody('4:48 | 5:24 7:24', { octave: 4, gate: 0.96, vel: 0.5, ramp: [0.7, 1.1] }),
        sky: sky(['IIadd9', 'Vadd9'], 0.48),
        halo: halo(['IIadd9', 'Vadd9'], 0.44),
        ice: melody(run(['IIadd9', 'Vadd9'], RUN_ON), { octave: 3, vel: 0.5, ramp: [0.9, 1.15] }),
        bass: melody(ground(['IIadd9'], 'R:6 R:6 '.repeat(4)) + ' | ' + ground(['Vadd9'], 'R:6 R:6 | R:6 R:6 | R:3 R:3 R:3 R:3 | R:3 R:3 -:6'), { octave: 2, gate: 0.8, vel: 0.64, ramp: [0.95, 1.05] }),
        kick: beat('x.....x.....'.repeat(6) + 'x..x..x..x..x..x........', { vel: 0.76, ramp: [0.9, 1.1] }),
        brush: beat('...x.....x..', { vel: 0.68, ramp: [0.8, 1.2] }),
        frost: beat('o.oo.oo.oo.o', { vel: 0.92, prob: 0.9, ramp: [0.7, 1.1] }),
      },
    },
    {
      name: 'the whole halo',
      kind: 'drop',
      bars: 32,
      intensity: 0.93,
      chords: long(...BOTH),
      parts: {
        crystals: [once({ vel: 0.64 }), once({ step: 7 * PHRASE, vel: 0.5 })],
        sun: melody(TUNE, { octave: 4, vel: 0.7 }),
        left: melody(`${LEFT} | ${LEFT_CLOSING}`, { octave: 5, vel: 0.58 }),
        right: melody(`${RIGHT} | ${RIGHT_CLOSING}`, { octave: 5, vel: 0.58 }),
        glass: melody(TUNE, { octave: 4, gate: 0.95, vel: 0.58 }),
        arc: melody(ARC, { octave: 5, gate: 0.97, vel: 0.52 }),
        deep: melody(slowly(PHRASES.slice(2).join(' ')), { octave: 3, gate: 0.94, vel: 0.64 }),
        sky: sky(BOTH, 0.46),
        halo: halo(BOTH, 0.5),
        ice: [melody(run(BOTH, RUN_ON, RUN), { octave: 3, vel: 0.52 }), melody(run(BOTH, SPRAY), { octave: 4, vel: 0.4 })],
        bass: melody(ground(BOTH, TWO_TO_THE_BAR), { octave: 2, gate: 0.82, vel: 0.7 }),
        kick: beat(DRUM, { vel: 0.82 }),
        brush: beat(BRUSH, { vel: 0.8 }),
        frost: beat('o.oo.oo.oo.o', { vel: 1, prob: 0.85 }),
      },
    },
    {
      name: 'one sun',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: long('I9', 'IIadd9'),
      parts: {
        sun: melody(`${HOME} | -:24 4:16 -:8`, { octave: 4, vel: 0.58, ramp: [1, 0.85] }),
        sky: sky(['I9', 'IIadd9'], 0.44),
        ice: melody(run(['I9', 'IIadd9'], RUN), { octave: 3, vel: 0.44 }),
        bass: melody(ground(['I9', 'IIadd9'], WIDE), { octave: 2, gate: 0.9, vel: 0.56 }),
        kick: beat('x.................x.....', { vel: 0.64 }),
        frost: beat(DUST, { vel: 0.8, prob: 0.6 }),
      },
    },
  ],
  loopFrom: 1,
});
