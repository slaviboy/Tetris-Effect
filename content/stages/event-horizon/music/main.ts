import { beat, composition, melody, riff } from '@prismfall/sdk';

/**
 * "Slower Near the Edge": F phrygian at 130, and time that stretches as you fall. One figure of
 * sixteen notes never changes its pitches: four little chords, each a third below the last (F, D
 * flat, B flat, G flat), so the whole harmony of the piece is in it. A clock ticks and never slows.
 * Section by section the figure's notes grow: sixteenths, triplets, eighths, triplet quarters, and
 * it seems to hang back as it nears the edge, while the bass, which begins in whole notes, goes
 * twice as fast each time, and one held chord hangs motionless over both. In the break everything
 * drops to half time and the tune is heard at double length over almost nothing. Then the figure
 * slows evenly, note by note, over a bass that tightens under it. At the last drop it moves in
 * quarters: four of its notes last one bar and one chord, so the falling clock and the clock
 * outside agree for the first time, the held chord comes into focus and moves with them, and the
 * two tunes of the piece turn out to fit each other. The flat second is its gravity: the tune and
 * every round of the bass come to rest by falling from it. The end is weightless: no drums, the
 * figure in half notes, the first five notes of the tune spread over eight bars. Original
 * composition for Prismfall.
 */

/** The figure: F minor, D flat, B flat minor and G flat, four notes each, the lowest note a third further down every time. */
const FIGURE = ['1', '5', '3', '7', '6,', '3', '1', '5', '4,', '1', '6,', '3', '2,', '6,', '1', '4'];
/** Lays notes end to end from the times `at` gives (in sixteenths), kept to exact fractions so that they fill their bars. */
const lay = (notes: readonly string[], at: (index: number) => number): string => {
  const step = (index: number): number => Math.round(at(index) * 64) / 64;
  return notes.map((note, index) => `${note}:${step(index + 1) - step(index)}`).join(' ');
};
/** Keeps one note of every four (the first is the lowest of its chord), or the other three; the rest become rests. */
const pick = (notes: readonly string[], place: number): string[] => notes.map((note, index) => (index % 4 === place ? note : '-'));
const others = (notes: readonly string[]): string[] => notes.map((note, index) => (index % 4 === 0 ? '-' : note));
const THRICE = [...FIGURE, ...FIGURE, ...FIGURE];
/** Every fifth grain of the first fast disc catches the light, once the fall has begun: five against the four of the figure. */
const GLINTS = lay(Array.from({ length: 256 }, (_, i) => (i >= 64 && i % 5 === 0 ? (FIGURE[i % 16] as string) : '-')), (i) => i);
/** The figure with every note `length` sixteenths long; three times through, so that triplets come out even with the bar. */
const falling = (length: number): readonly [string, string] => [lay(pick(THRICE, 0), (i) => i * length), lay(others(THRICE), (i) => i * length)];
/** The last approach: forty notes over eight bars, each a little longer than the one before, from triplet quarters almost to quarters. */
const APPROACH = [...FIGURE.slice(8), ...FIGURE, ...FIGURE];
const slowing = (i: number): number => (8 / 3) * i + ((128 - (8 / 3) * 40) / 780) * ((i * (i - 1)) / 2);

/** Three even notes in the time of a half. */
const three = (a: string, b: string, c: string): string => `${a}:2.65625 ${b}:2.65625 ${c}:2.6875`;

/** The tune: every phrase slows as it falls, and the first and the last come to rest from the flat second. */
const TUNE = "5:2 6:2 1:4 2:8 | 1:12 -:4 | 3:4 5:4 7:8 | 6:12 -:4 | 5:2 6:2 1':4 7:8 | 3:12 -:4 | 6:4 4:4 2:8 | 1:12 -:4";
/** The second time the third phrase leaps to the flat second above and falls from there. */
const TUNE_HIGH = "5:2 6:2 1:4 2:8 | 1:12 -:4 | 3:4 5:4 7:8 | 6:12 -:4 | 5:2 6:2 1':4 2':8 | 1':12 -:4 | 6:4 4:4 2:8 | 1:12 -:4";
/** The same tune at double length. */
const TUNE_SLOW = "5:4 6:4 1:8 2:16 | 1:24 -:8 | 3:8 5:8 7:16 | 6:24 -:8 | 5:4 6:4 1':8 7:16 | 3:24 -:8 | 6:8 4:8 2:16 | 1:24 -:8";
/** The second tune, on the falling clock: it holds where the first one moves and moves where the first one holds. */
const UNDERTOW = `7:16 | ${three('5', '7', "1'")} 3':8 | 1':16 | ${three('6', "1'", "2'")} 4':8 | 3':16 | ${three("4'", "3'", "1'")} 6:8 | 4:16 | ${three('5', '4', '3')} 2:8`;

/** Until the clocks agree the held chord never moves (E flat, A flat, B flat): it rubs against nothing, and each new bass makes it another chord. */
const FROZEN = ['7,', '3', '4'];
/** At the last drop the harmony comes into focus: full chords, one per bar, the same as the figure's. */
const FOCUS = ['5,:16 | 6,:16 | 6,:16 | 6,:16', '7,:16 | 1:16 | 3:16 | 2:16', '3:16 | 3:16 | 4:16 | 4:16'];

/** Chords, one per bar. */
const FOUR_BARS = ['i7', 'i7', 'i7', 'i7', 'VI7', 'VI7', 'VI7', 'VI7', 'iv7', 'iv7', 'iv7', 'iv7', 'II7', 'II7', 'II7', 'II7'];
const TWO_BARS = ['i7', 'i7', 'VI7', 'VI7', 'iv7', 'iv7', 'II7', 'II7'];
const ONE_BAR = ['i7', 'VI7', 'iv7', 'II7'];

/** The bass: whole notes, halves, quarters, then eighths and sixteenths that follow the chords. The deep sine always plays the same an octave lower. */
const WHOLES = '1:16 1:16 1:16 1:16 | 6:16 6:16 6:16 6:16 | 4:16 4:16 4:16 4:16 | 2:16 2:16 2:16 2:16';
const HALVES = "1:8 1:8 1:8 1:4 5:4 | 6:8 6:8 6:8 6:4 3:4 | 4:8 4:8 4:8 4:4 1':4 | 2:8 2:8 2:8 2:4 3:4";
const QUARTERS = "4:4 4:4 4:4 1':4 | 4:4 4:4 4:4 3:4 | 4:4 4:4 4:4 1':4 | 4:4 4:4 4:4 3:4 | 2:4 2:4 2:4 6:4 | 2:4 2:4 2:4 3:4 | 2:4 2:4 2:4 6:4 | 2:4 2:4 2:4 2:4";
const EIGHTHS = ['X.x.x.X.x.x.X.x.|X.x.x.X.x.X.x.x.', [1, 1, 1, 1, 1, 1, 5, 1, 1, 1, 1, 1, 8, 1, 1, 5]] as const;
const SIXTEENTHS = ['.xxo.xxx.xxo.xxx|.xxo.xxx.xxo.xxx|.xxo.xxx.xxo.xxx|.xxo.xxx.xxx.xxX', [1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 5]] as const;
/** The whole tightening once more on the flat second, two bars of each, and half a bar of nothing at the edge. */
const TIGHTENING = `${'2:8 '.repeat(4)}| ${'2:4 '.repeat(8)}| ${'2:2 '.repeat(16)}| ${'2:1 '.repeat(24)}-:8`;

/** The clock outside: tick and tock on the beat, with a lighter stroke now and then between them. */
const CLOCK = "5:4 1:4 5:4 1:4 | 5:4 1:4 5:4 1:2 1:2 | 5:4 1:4 5:4 1:4 | 5:4 1:2 5:2 5:4 1:4";

export default composition({
  id: 'event-horizon-main',
  title: 'Slower Near the Edge',
  bpm: 130,
  beatsPerBar: 4,
  key: 'F',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 4.4, wet: 0.34, damping: 0.5 },
  stinger: 'spark',
  instruments: {
    grain: { kind: 'pluck', wave: 'sawtooth', cutoff: 950, envAmount: 1.6, resonance: 1.2, decay: 0.6, sustain: 0.34, release: 0.25, gain: 1, pan: -0.22, reverb: 0.35, delay: 0.3 },
    spark: { kind: 'bell', ratio: 2, index: 0.8, decay: 1.8, gain: 0.3, pan: 0.36, reverb: 0.6, delay: 0.4 },
    voice: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 10, cutoff: 1250, envAmount: 0.6, attack: 0.05, decay: 0.7, release: 0.4, gain: 0.8, pan: 0.06, reverb: 0.5, delay: 0.22, glide: 0.08 },
    horn: { kind: 'brass', voices: 3, detune: 9, cutoff: 1000, attack: 0.12, release: 0.4, gain: 0.8, pan: -0.12, reverb: 0.5 },
    mass: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 760, attack: 1.2, release: 2.4, gain: 0.36, reverb: 0.55, duck: 0.3 },
    far: { kind: 'choir', attack: 1.4, release: 2.6, gain: 0.34, reverb: 0.8, layer: 0.45, duck: 0.2 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 300, envAmount: 1.7, decay: 0.2, release: 0.12, gain: 0.5, duck: 0.35 },
    depth: { kind: 'sub', attack: 0.012, release: 0.2, gain: 0.33, duck: 0.35 },
    kick: { kind: 'kick', tone: 130, decay: 0.3, gain: 0.52 },
    clock: { kind: 'perc', gain: 0.46, pan: 0.2, reverb: 0.3 },
    snare: { kind: 'snare', tone: 165, decay: 0.2, gain: 0.42, reverb: 0.35, layer: 0.4 },
    debris: { kind: 'tom', decay: 0.4, gain: 0.42, pan: -0.3, reverb: 0.5, layer: 0.4 },
    hat: { kind: 'hat', decay: 0.04, gain: 0.28, pan: 0.28, layer: 0.3 },
    dust: { kind: 'shaker', tone: 6200, decay: 0.05, gain: 0.4, pan: -0.3, reverb: 0.2, layer: 0.25 },
  },
  sections: [
    {
      name: 'far out',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['i7', 'i7', 'i7', 'i7', 'II7', 'II7', 'II7', 'II7'],
      parts: {
        grain: [melody(lay(pick(FIGURE, 0), (i) => i), { octave: 4, gate: 0.9, vel: 0.6, ramp: [0.03, 1] }), melody(lay(others(FIGURE), (i) => i), { octave: 4, gate: 0.8, vel: 0.46, ramp: [0.03, 1] })],
        spark: melody('5:2 6:2 -:44 | 5:2 6:2 -:44 | 1:2 2:2 -:28', { octave: 5, vel: 0.52 }),
        mass: FROZEN.map((note) => melody(`${note}:64`, { octave: 3, gate: 0.98, vel: 0.5 })),
        depth: melody('1:32 1:32 | 2:32 2:32', { octave: 1, gate: 0.98, vel: 0.5 }),
        clock: melody(CLOCK, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'a hundred thousand grains',
      kind: 'verse',
      bars: 16,
      intensity: 0.42,
      chords: FOUR_BARS,
      parts: {
        grain: [melody(lay(pick(FIGURE, 0), (i) => i), { octave: 4, gate: 0.9, vel: 0.64 }), melody(lay(others(FIGURE), (i) => i), { octave: 4, gate: 0.8, vel: 0.5 })],
        spark: melody(GLINTS, { octave: 5, vel: 0.46 }),
        horn: melody('-:32 1:16 2:16 | 1:32 -:32 | -:32 3:16 2:16 | 1:32 -:32', { octave: 3, gate: 0.96, vel: 0.5 }),
        mass: FROZEN.map((note) => melody(`${note}:64`, { octave: 3, gate: 0.98, vel: 0.52 })),
        bass: melody(WHOLES, { octave: 2, gate: 0.94, vel: 0.56 }),
        depth: melody(WHOLES, { octave: 1, gate: 0.96, vel: 0.5 }),
        kick: beat('x.........o.....', { vel: 0.66 }),
        clock: melody(CLOCK, { octave: 5, vel: 0.52 }),
        dust: beat('..o...o...o...oo', { vel: 0.6 }),
        hat: beat('....o.......o...', { vel: 0.6 }),
      },
    },
    {
      name: 'the first lag',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: TWO_BARS,
      parts: {
        grain: [melody(falling(4 / 3)[0], { octave: 4, gate: 0.9, vel: 0.64 }), melody(falling(4 / 3)[1], { octave: 4, gate: 0.8, vel: 0.5 })],
        voice: melody(`${TUNE} | ${TUNE_HIGH}`, { octave: 4, gate: 0.95, vel: 0.66 }),
        mass: FROZEN.map((note) => melody(`${note}:32`, { octave: 3, gate: 0.98, vel: 0.54 })),
        bass: melody(HALVES, { octave: 2, gate: 0.88, vel: 0.6 }),
        depth: melody(HALVES, { octave: 1, gate: 0.92, vel: 0.52 }),
        kick: beat('x.....o...x.....|x.....o...x...o.', { vel: 0.72 }),
        snare: beat('............o...|............x..o', { vel: 0.6 }),
        clock: melody(CLOCK, { octave: 5, vel: 0.52 }),
        dust: beat('o.o.x.o.o.o.x.oo', { vel: 0.6 }),
        hat: beat('....x.......x.o.', { vel: 0.6 }),
      },
    },
    {
      name: 'time leans over',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: ['iv7', 'iv7', 'iv7', 'iv7', 'II7', 'II7', 'II7', 'II7'],
      parts: {
        grain: [melody(lay(pick(FIGURE, 0), (i) => i * 2), { octave: 4, gate: 0.95, vel: 0.68, ramp: [0.9, 1.1] }), melody(lay(others(FIGURE), (i) => i * 2), { octave: 4, gate: 0.9, vel: 0.54, ramp: [0.9, 1.1] })],
        voice: melody("5:2 6:2 1':12 | -:16 | 5:2 6:2 1':12 | -:16 | 5:2 6:2 1':12 | 5:2 6:2 1':12 | 5:2 6:2 1':4 2':8 | 1':12 -:4", { octave: 4, gate: 0.95, vel: 0.62, ramp: [0.85, 1.1] }),
        horn: melody('-:32 | 4:16 3:16 | -:32 | 3:16 2:16', { octave: 3, gate: 0.96, vel: 0.6, ramp: [0.7, 1.1] }),
        mass: FROZEN.map((note) => melody(`${note}:32`, { octave: 3, gate: 0.98, vel: 0.58 })),
        far: ['3', '4'].map((note) => melody(`${note}:32`, { octave: 4, gate: 0.95, vel: 0.6, ramp: [0.7, 1.1] })),
        bass: melody(QUARTERS, { octave: 2, gate: 0.85, vel: 0.66 }),
        depth: melody(QUARTERS, { octave: 1, gate: 0.9, vel: 0.56 }),
        kick: beat('x.....x...x...o.', { vel: 0.74 }),
        snare: beat('............x...|............x..o|............x...|........o.o.x.xx', { vel: 0.66, ramp: [0.8, 1.1] }),
        clock: melody(CLOCK, { octave: 5, vel: 0.54 }),
        dust: beat('xoooxoooxoooxooo', { vel: 0.6, ramp: [0.6, 1.1] }),
        hat: beat('..x...x...x...xo', { vel: 0.62 }),
      },
    },
    {
      name: 'the bright ring',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: TWO_BARS,
      parts: {
        grain: [melody(falling(8 / 3)[0], { octave: 4, gate: 0.98, vel: 0.72 }), melody(falling(8 / 3)[1], { octave: 4, gate: 0.95, vel: 0.58 })],
        spark: melody(lay(pick(THRICE, 1), (i) => (i * 8) / 3), { octave: 5, vel: 0.56 }),
        horn: melody(UNDERTOW, { octave: 3, gate: 0.96, vel: 0.78 }),
        voice: melody(`-:128 | ${UNDERTOW}`, { octave: 4, gate: 0.96, vel: 0.5 }),
        mass: FROZEN.map((note) => melody(`${note}:32`, { octave: 3, gate: 0.98, vel: 0.6 })),
        far: ['3', '4', '7'].map((note) => melody(`${note}:32`, { octave: 4, gate: 0.95, vel: 0.6 })),
        bass: riff(...EIGHTHS, { octave: 2, gate: 0.8, vel: 0.68 }),
        depth: riff(...EIGHTHS, { octave: 1, gate: 0.85, vel: 0.6 }),
        kick: beat('X.....x...x.....|X.....x...x..o..', { vel: 0.8 }),
        snare: beat('........X.......|........X.....o.|........X.......|........X..o.xo.', { vel: 0.8 }),
        debris: melody(`-:32 | -:24 ${three("1'", '5', '3')} | -:32 | -:16 ${three("1'", '7', '5')} ${three('4', '3', '2')}`, { octave: 3, vel: 0.62 }),
        clock: melody(CLOCK, { octave: 5, vel: 0.54 }),
        dust: beat('xoooxoooxoooxooo', { vel: 0.62 }),
        hat: beat('..x...x...x...x.|..x...x...x.o.x.', { vel: 0.68 }),
      },
    },
    {
      name: 'almost nothing moves',
      kind: 'break',
      bars: 16,
      intensity: 0.16,
      chords: FOUR_BARS,
      parts: {
        voice: melody(TUNE_SLOW, { octave: 4, gate: 0.96, vel: 0.56 }),
        grain: melody(lay(THRICE, (i) => (i * 16) / 3), { octave: 4, gate: 0.6, vel: 0.34 }),
        mass: FROZEN.map((note) => melody(`${note}:64`, { octave: 3, gate: 0.98, vel: 0.36 })),
        depth: melody('1:64 | 6:64 | 4:64 | 2:64', { octave: 1, gate: 0.98, vel: 0.4 }),
        clock: melody('5:8 1:8', { octave: 5, vel: 0.4 }),
      },
    },
    {
      name: 'one second, one year',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: ['II7'],
      parts: {
        grain: [melody(lay(pick(APPROACH, 0), slowing), { octave: 4, gate: 0.98, vel: 0.68, ramp: [0.85, 1.15] }), melody(lay(others(APPROACH), slowing), { octave: 4, gate: 0.95, vel: 0.56, ramp: [0.85, 1.15] })],
        horn: melody('2:32 | 3:32 | 4:32 | 6:24 -:8', { octave: 3, gate: 0.97, vel: 0.7, ramp: [0.65, 1.15] }),
        mass: FROZEN.map((note) => melody(`${note}:32`, { octave: 3, gate: 0.98, vel: 0.6, ramp: [0.7, 1.1] })),
        far: ['3', '4', '7'].map((note) => melody(`${note}:32`, { octave: 4, gate: 0.95, vel: 0.6, ramp: [0.5, 1.15] })),
        bass: melody(TIGHTENING, { octave: 2, gate: 0.8, vel: 0.76, ramp: [0.85, 1.05] }),
        depth: melody(TIGHTENING, { octave: 1, gate: 0.85, vel: 0.64, ramp: [0.9, 1.05] }),
        kick: beat('x...............|x...............|x.......x.......|x.......x.......|x...x...x...x...|x...x...x...x...|x...x...x...x...|x...x...........', { vel: 0.72, ramp: [0.7, 1.05] }),
        clock: melody(CLOCK, { octave: 5, vel: 0.54 }),
        dust: beat(`${'xoooxoooxoooxooo'.repeat(7)}xoooxooo........`, { vel: 0.6, ramp: [0.2, 1.1] }),
        hat: beat('................|................|................|................|..x...x...x...x.|..x...x...x...x.|..x...x...x...x.|..x...x.........', { vel: 0.62 }),
      },
    },
    {
      name: 'the clocks agree',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: ONE_BAR,
      parts: {
        grain: [melody(lay(pick(FIGURE, 0), (i) => i * 4), { octave: 4, gate: 0.98, vel: 0.8 }), melody(lay(others(FIGURE), (i) => i * 4), { octave: 4, gate: 0.95, vel: 0.68 })],
        spark: melody(lay(others(FIGURE), (i) => i * 4), { octave: 5, vel: 0.5 }),
        voice: melody(`${TUNE} | ${TUNE_HIGH}`, { octave: 4, gate: 0.95, vel: 0.76 }),
        horn: melody(`-:128 | ${UNDERTOW}`, { octave: 3, gate: 0.96, vel: 0.76 }),
        mass: FOCUS.map((voice) => melody(voice, { octave: 3, gate: 0.98, vel: 0.57 })),
        far: ['3:16 | 3:16 | 4:16 | 4:16', "5:16 | 1':16 | 1':16 | 6:16"].map((voice) => melody(voice, { octave: 4, gate: 0.95, vel: 0.64 })),
        bass: riff(...SIXTEENTHS, { octave: 2, gate: 0.75, vel: 0.72 }),
        depth: riff(...SIXTEENTHS, { octave: 1, gate: 0.8, vel: 0.64 }),
        kick: beat('X...X...X...X...', { vel: 0.8 }),
        snare: beat('....X.......X...|....X.......X..o|....X.......X...|....X..o....X.oo', { vel: 0.74 }),
        debris: melody("-:64 | -:48 1':4 5:4 3:4 1:4", { octave: 3, vel: 0.6 }),
        clock: melody(lay(FIGURE, (i) => i * 4), { octave: 5, vel: 0.6 }),
        dust: beat('xoooxoooxoooxooo', { vel: 0.64 }),
        hat: beat('..x...x...x...x.|..x...x...x.o.xo', { vel: 0.72 }),
      },
    },
    {
      name: 'weightless',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: ['i7', 'i7', 'II7', 'II7', 'i7', 'i7', 'II7', 'II7'],
      parts: {
        voice: melody('5:8 6:8 1:16 | 2:32 | 1:64', { octave: 4, gate: 0.96, vel: 0.56 }),
        grain: [melody(lay(FIGURE, (i) => i * 8), { octave: 5, gate: 0.9, vel: 0.52 }), melody('-:64 | ' + `${lay(FIGURE, (i) => i)} `.repeat(4), { octave: 4, gate: 0.8, vel: 0.44, ramp: [-0.9, 1] })],
        mass: FROZEN.map((note) => melody(`${note}:64`, { octave: 3, gate: 0.98, vel: 0.46 })),
        depth: melody('1:32 | 2:32 | 1:32 | 2:32', { octave: 1, gate: 0.98, vel: 0.5 }),
        clock: melody(CLOCK, { octave: 5, vel: 0.4 }),
      },
    },
  ],
  loopFrom: 1,
});
