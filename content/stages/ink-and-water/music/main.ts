import { beat, composition, hold, melody, once, type PartGenerator } from '@prismfall/sdk';

/**
 * "One Breath of Ink": every section is a single brush stroke, A major pentatonic at 56 BPM. A
 * bamboo flute or a bowed voice sets the brush down with a clear touch, leans on it until the line
 * swells, lifts it, and runs dry: one note after another, each later, shorter and fainter than the
 * last, until only the hairs of the brush are heard and then the empty sheet. Under it lies plucked
 * water, in runs that gather speed and lose it again, and single low drops that open into a chord
 * a moment after they fall. All through the night one of the five notes is missing, the third: a
 * far mountain, then the water at its foot, are drawn in four notes, neither major nor minor, like
 * a rubbing from black stone. The loaded brush makes five starts, each shorter than the one before;
 * then the third comes at last, but too low, a C natural over an F natural that belong to no scale
 * here, and as the sheet turns to paper both rise by a half step and the piece is in colour. The
 * break is the same brush gone nearly dry, and at the end two strokes cross: the flute comes down
 * the mountain while the bow climbs out of the water, and when the flute has no ink left the bow
 * takes the same way down, an octave lower. Original composition for Prismfall.
 */

/** The notes of a line, written "degree:length:pressure"; `melody` reads the first two, `brush` all three. */
const touches = (line: string): string[] => line.split(/[\s|]+/).filter(Boolean);
/** How many steps a line lasts. */
const extent = (line: string): number => touches(line).reduce((sum, touch) => sum + Number(touch.split(':')[1]), 0);

/** Plays a line, each note as loud as the hand leans on it. */
const brush = (line: string, opts: { octave: number; vel: number; gate?: number }): PartGenerator => {
  const pressure = touches(line).filter((touch) => !touch.startsWith('-:')).map((touch) => Number(touch.split(':')[2] ?? 1));
  return (ctx) => melody(line, opts)(ctx).map((e, i) => ({ ...e, vel: e.vel * (pressure[i % pressure.length] as number) }));
};
/** The body of a stroke: only its long notes, coming in behind the touch and swelling under it. */
const swell = (line: string, opts: { octave: number; vel: number }): PartGenerator => (ctx) =>
  brush(line, opts)(ctx).filter((e) => e.dur >= 4).map((e) => ({ ...e, step: e.step + 1, dur: e.dur - 1 }));
/** The hairs of the brush: a breath of noise with every note, the louder the less ink there is. */
const hairs = (line: string, vel: number): PartGenerator => (ctx) => {
  const leaning = brush(line, { octave: 4, vel: 1 })(ctx);
  return leaning.map((e) => ({ ...e, note: 60, dur: 1, vel: vel * Math.max(0.05, 1 - Math.min(1, e.vel)) }));
};
/** Runs dry: the notes come ever later (each gap half as long again), shorter and fainter. */
const dry = (notes: string, gap = 3, from = 0.52): string =>
  notes.split(' ').map((note, i, all) => {
    const length = Math.max(0.5, 1.5 - i * 0.25);
    const touch = `${note}:${length}:${(from * (1 - i * 0.13)).toFixed(3)}`;
    return i < all.length - 1 ? `${touch} -:${Math.round(gap * 1.45 ** i) - length}` : touch;
  }).join(' ');
/** A stroke on a sheet of so many bars: whatever the brush does not reach stays white. */
const sheet = (bars: number, ...strokes: string[]): string => {
  const line = strokes.join(' | ');
  const white = bars * 16 - extent(line);
  return white > 0 ? `${line} | -:${white}` : line;
};

/** The notes in use: on black stone the third is missing, on paper all five sound. */
const NIGHT = [1, 2, 4, 5];
const PAPER = [1, 2, 3, 4, 5];
/** And at the darkest moment, under the two borrowed notes, only three. */
const VEIL = [1, 2, 4];
/** Ways across the water, in notes from where it starts: rings to both sides, a climb, a wave. */
const RINGS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5];
const CLIMB = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7];
const WAVE = [0, 2, 1, 3, 4, 5, 3, 4, 2, 3, 1, 2, 0, -1];
const SINK = [5, 3, 4, 2, 3, 1, 2, 0, 1, -1, 0, -2];
/**
 * One ripple of `steps` sixteenths: `count` notes of `way`, slow at the rim and quick where it
 * passes `rush` (0 = it only slows down, 1 = it only gathers speed), swelling and fading with it.
 */
const ripple = (ink: readonly number[], from: number, way: readonly number[], count: number, steps: number, rush: number): string => {
  const weights = Array.from({ length: count }, (_, i) => {
    const at = count > 1 ? i / (count - 1) : 0;
    const away = at === rush ? 0 : at < rush ? (rush - at) / rush : (at - rush) / (1 - rush);
    return 1 + 3.2 * away * away;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  let left = steps;
  return weights.map((weight, i) => {
    const place = from + (way[i % way.length] as number);
    const octave = Math.floor(place / ink.length);
    const degree = (ink[place - octave * ink.length] as number) + 5 * octave;
    const length = i === count - 1 ? left : Math.round((weight / sum) * steps * 8) / 8;
    left -= length;
    return `${degree}:${length}:${(1 - (0.42 * (weight - 1)) / 3.2 - 0.25 * (i / count)).toFixed(3)}`;
  }).join(' ');
};
/** Still water. */
const still = (steps: number): string => `-:${steps}`;

/** A low drop blooms: the notes of the chord open one after another, the way ink spreads after it has touched water. */
const bloom = (opts: { octave: number; vel: number; every?: number; bars?: number; opens?: readonly number[] }): PartGenerator => (ctx) => {
  const opens = opts.opens ?? [2, 4, 7, 11];
  const long = (opts.every ?? 1) * 16;
  const chord = hold({ octave: opts.octave, voicing: 'open', vel: opts.vel, every: opts.every })({ ...ctx, bars: opts.bars ?? ctx.bars });
  return chord.map((e) => {
    const place = chord.filter((other) => other.step === e.step && other.note < e.note).length;
    const late = opens[Math.min(place, opens.length - 1)] as number;
    return { ...e, step: e.step + late, dur: long - late, vel: e.vel * (1 - place * 0.08) };
  });
};

/**
 * The first stroke, a far mountain, in the four notes of the night: a low note, a flick of the
 * wrist, the summit, and two shoulders on the way down. The second slope is lower and comes home.
 */
const MOUNTAIN = "2:0.25:0.8 1:5.75:0.75 4:0.5:0.7 5:0.5:0.8 2':9:1 1':2:0.8 4:9:0.9 5:1:0.7 2:7:0.8 -:3 | 2:4:0.65 4:0.5:0.62 5:0.5:0.7 1':8:0.86 4:2:0.68 1:7:0.72 -:2";
/** The second, water at its foot, for the bow: long and level, a fourth down, one wide wave up, and a slow way back. */
const WATERLINE = "5:0.5:0.8 4:9.5:0.95 2:7:0.8 1:0.5:0.65 2:0.5:0.7 5:10:1 4:2:0.8 1:8:0.86 -:2 | 2:4:0.75 1':10:1 5:1:0.75 4:7:0.88 2:1:0.7 1:8:0.78 -:2";
/** The loaded brush: five starts, each shorter than the one before, and a sixth that stays in the air. */
const STARTS = "1:5:0.62 4:0.5:0.6 5:0.5:0.66 1':8:0.8 -:4 | 2:4:0.68 4:0.5:0.66 1':0.5:0.72 2':7:0.88 -:3 | 1:3:0.72 4:0.5:0.7 5:0.5:0.75 2':5:0.94 -:2 | 2:2.5:0.76 4:0.5:0.74 1':0.5:0.8 2':3.5:0.96 -:1 | 4:2:0.8 5:0.5:0.8 1':0.5:0.84 2':3:0.98 | 2:5:0.85 4:0.5:0.8 1':0.5:0.9";
/** The stroke on paper. It begins on the summit the last start was reaching for, a half step higher than it had got. */
const SUMMIT = "3':11:1";
const ON_PAPER = "1':2:0.8 4:9:0.95 5:1:0.75 2:7:0.86 -:2 | 3:4:0.76 4:0.5:0.72 1':0.5:0.8 2':9:1 5:2:0.82 3:8:0.92 4:1:0.7 1:5:0.8 -:2 | 4:4:0.8 5:0.5:0.75 2':0.5:0.85 3':7:1 2':1:0.88 1':7:0.92 4:2:0.75 3:8:0.8 -:2";
/** The last stroke of the flute, down from the highest summit of all. */
const DOWNHILL = "4:0.25:0.9 3:5.75:0.8 1':0.5:0.8 2':0.5:0.9 4':11:1 3':2:0.85 1':8:0.95 2':1:0.75 4:8:0.86 -:3 | 5:4:0.76 1':0.5:0.75 2':0.5:0.82 3':9:0.96 2':2:0.8 5:8:0.9 1':1:0.72 3:8:0.84 -:3 | 4:4:0.72 5:0.5:0.7 1':0.5:0.75 2':8:0.86 5:2:0.72 2:8:0.78 3:1:0.65 1:9:0.7 -:2";
/** And the bow's, up out of the water: the same turn of the wrist five times, each a step higher, and from the top the flute's own way down. */
const UPHILL = "-:9 1:6:0.7 2:0.5:0.65 3:0.5:0.7 5:8:0.82 4:2:0.7 2:7:0.76 | 3:4:0.72 4:0.5:0.7 5:0.5:0.74 1':10:0.88 5:2:0.75 3:7:0.8 | 4:4:0.78 5:0.5:0.74 1':0.5:0.8 2':10:0.94 1':2:0.8 4:5:0.84 | 5:4:0.8 1':0.5:0.8 2':0.5:0.84 3':11:0.98 2':2:0.84 5:6:0.86 | 1':4:0.84 2':0.5:0.82 3':0.5:0.88 4':16:1 3':2:0.84 1':10:0.92 2':1:0.75 4:9:0.8 -:2";

export default composition({
  id: 'ink-and-water-main',
  title: 'One Breath of Ink',
  bpm: 56,
  beatsPerBar: 4,
  key: 'A',
  scale: 'pentatonicMajor',
  swing: 0,
  space: { decay: 5.4, wet: 0.36, damping: 0.45 },
  stinger: 'water',
  instruments: {
    brush: { kind: 'flute', index: 1.7, attack: 0.05, release: 0.5, gain: 0.8, pan: 0.05, reverb: 0.6, delay: 0.12, glide: 0.07 },
    bow: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 7, cutoff: 950, envAmount: 0.7, resonance: 0.8, attack: 0.3, release: 0.9, gain: 0.8, pan: -0.12, reverb: 0.55, glide: 0.09 },
    water: { kind: 'guitar', decay: 1.7, cutoff: 3200, gain: 1, pan: 0.32, reverb: 0.5, delay: 0.12 },
    spray: { kind: 'mallet', ratio: 3, index: 0.7, decay: 1.1, gain: 0.8, pan: -0.38, reverb: 0.6, delay: 0.25, layer: 0.35 },
    drop: { kind: 'guitar', decay: 2.4, cutoff: 1500, gain: 1, pan: -0.05, reverb: 0.45 },
    deep: { kind: 'sub', attack: 0.09, release: 1.1, gain: 0.42 },
    bloom: { kind: 'pad', wave: 'triangle', voices: 3, detune: 8, cutoff: 1900, attack: 1.5, release: 3.2, gain: 0.48, pan: 0.05, reverb: 0.7 },
    mist: { kind: 'choir', attack: 2.2, release: 3.6, gain: 0.44, reverb: 0.85, layer: 0.45 },
    bristle: { kind: 'shaker', tone: 5600, decay: 0.34, gain: 1, pan: 0.12, reverb: 0.35 },
    glint: { kind: 'bell', ratio: 3.5, index: 0.9, decay: 3.2, gain: 0.24, pan: -0.3, reverb: 0.8, delay: 0.35 },
    heart: { kind: 'kick', tone: 74, decay: 0.42, gain: 0.52, reverb: 0.12, layer: 0.5 },
    drum: { kind: 'tom', tone: 65, decay: 0.7, gain: 0.7, pan: -0.2, reverb: 0.55, layer: 0.3 },
    seal: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 7, gain: 0.62, reverb: 0.7 },
    breath: { kind: 'riser', gain: 0.7, reverb: 0.6 },
  },
  sections: [
    {
      name: 'the stone, wet',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['isus2', 'isus2', 'ii', 'ii'],
      parts: {
        drop: brush("1:32:1 | 4,:32:0.95", { octave: 2, vel: 0.62 }),
        deep: brush("1:28:1 -:4 | 4,:28:1 -:4", { octave: 1, vel: 0.5 }),
        bloom: bloom({ octave: 3, vel: 0.44, every: 2 }),
        water: brush([
          still(2), ripple(NIGHT, 4, RINGS, 9, 14, 0), still(5), ripple(NIGHT, 5, WAVE, 7, 11, 0.5),
          still(2), ripple(NIGHT, 3, RINGS, 8, 14, 0), still(4), ripple(NIGHT, 1, CLIMB, 9, 12, 1),
        ].join(' '), { octave: 3, vel: 0.5 }),
        bristle: beat('o.......x.......o.......x.......', { vel: 0.8 }),
        glint: brush("-:24 4,:8:1 -:20 2:12:0.8", { octave: 5, vel: 0.44 }),
      },
    },
    {
      name: 'a far mountain',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: ['isus2', 'isus2', 'iisus4', 'iisus4', 'vsus2', 'vsus2', 'ii', 'ii'],
      parts: {
        brush: brush(sheet(8, MOUNTAIN, dry("1 2 1 1 2 4")), { octave: 4, vel: 0.62 }),
        bow: swell(sheet(8, MOUNTAIN), { octave: 3, vel: 0.56 }),
        bristle: hairs(sheet(8, MOUNTAIN, dry("1 2 1 1 2 4")), 0.9),
        drop: brush("1:24:1 4:8:0.6 | 2:24:0.95 5:8:0.55 | 5,:24:1 2:8:0.6 | 4,:24:0.95 2:8:0.6", { octave: 2, vel: 0.62 }),
        deep: brush("1:28:1 -:4 | 2:28:1 -:4 | 5,:28:1 -:4 | 4,:28:1 -:4", { octave: 1, vel: 0.52 }),
        bloom: bloom({ octave: 3, vel: 0.46, every: 2 }),
        water: brush([
          still(8), ripple(NIGHT, 4, RINGS, 6, 8, 0), still(4), ripple(NIGHT, 5, WAVE, 8, 12, 0.5),
          still(4), ripple(NIGHT, 2, CLIMB, 8, 12, 0.7), still(2), ripple(NIGHT, 6, SINK, 9, 14, 0.4),
          still(3), ripple(NIGHT, 5, RINGS, 8, 13, 0), still(3), ripple(NIGHT, 3, WAVE, 10, 13, 0.55),
          still(2), ripple(NIGHT, 4, RINGS, 10, 14, 0), still(4), ripple(NIGHT, 2, CLIMB, 10, 12, 1),
        ].join(' '), { octave: 3, vel: 0.54 }),
        spray: brush([still(70), ripple(NIGHT, 4, RINGS, 6, 10, 0), still(23), ripple(NIGHT, 5, RINGS, 7, 12, 0), still(13)].join(' '), { octave: 4, vel: 0.42 }),
        glint: brush("-:52 1:12:0.8 -:26 4,:10:0.9 -:6 2:10:0.85 1:12:0.7", { octave: 5, vel: 0.44 }),
        drum: beat('o...............................|x.....................o.........', { vel: 0.5 }),
      },
    },
    {
      name: 'the water at its foot',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: ['ii', 'vsus2', 'iisus4', 'isus4', 'isus2', 'v', 'ii', 'iisus4'],
      parts: {
        bow: brush(sheet(8, WATERLINE, dry("1 2 1", 3)), { octave: 3, vel: 0.66 }),
        brush: brush(sheet(8, still(23), "2':3:0.5 1':1.5:0.42", still(29.5), "5:2:0.45 1':3:0.5", still(14), dry("2 4 5 1' 2' 4'", 4)), { octave: 4, vel: 0.56 }),
        bristle: hairs(sheet(8, still(78), dry("2 4 5 1' 2' 4'", 4)), 0.9),
        drop: brush("4,:12:1 2:4:0.6 | 5,:16:1 | 2:12:0.95 5,:4:0.55 | 1:16:1 | 1:12:0.9 4:4:0.6 | 5,:16:0.95 | 4,:12:1 2:4:0.6 | 2:16:0.9", { octave: 2, vel: 0.64 }),
        deep: brush("4,:15:1 -:1 | 5,:15:1 -:1 | 2:15:1 -:1 | 1:30:1 -:2 | 5,:15:1 -:1 | 4,:15:1 -:1 | 2:15:1 -:1", { octave: 1, vel: 0.54 }),
        bloom: bloom({ octave: 3, vel: 0.46 }),
        mist: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        water: brush([
          still(2), ripple(NIGHT, 4, RINGS, 9, 14, 0), still(2), ripple(NIGHT, 3, WAVE, 10, 14, 0.5),
          still(1), ripple(NIGHT, 2, CLIMB, 10, 15, 0.6), still(2), ripple(NIGHT, 6, SINK, 11, 14, 0.4),
          still(2), ripple(NIGHT, 5, RINGS, 10, 14, 0), still(1), ripple(NIGHT, 3, WAVE, 12, 15, 0.45),
          still(2), ripple(NIGHT, 4, RINGS, 10, 14, 0), still(1), ripple(NIGHT, 2, CLIMB, 12, 15, 1),
        ].join(' '), { octave: 3, vel: 0.56 }),
        spray: brush([
          still(10), ripple(NIGHT, 5, RINGS, 6, 12, 0), still(20), ripple(NIGHT, 4, SINK, 7, 10, 0.5), still(12),
          still(8), ripple(NIGHT, 3, WAVE, 8, 12, 0.5), still(12), ripple(NIGHT, 5, RINGS, 8, 14, 0), still(18),
        ].join(' '), { octave: 4, vel: 0.44 }),
        glint: brush("-:12 1:20:0.8 -:8 2:24:0.85 -:14 5,:18:0.8 -:8 2:24:0.9", { octave: 5, vel: 0.46 }),
        drum: beat('x.............o.|........o.......|x...........o...|......o.........', { vel: 0.56 }),
      },
    },
    {
      name: 'the brush, loaded',
      kind: 'build',
      bars: 6,
      intensity: 0.66,
      chords: ['vsus2', 'v7', 'iisus4', 'ii', 'ii', 'ii'],
      parts: {
        brush: [brush(sheet(6, STARTS), { octave: 4, vel: 0.66 }), once({ step: 64, dur: 27, vel: 0.62, note: 84 }), once({ step: 92, dur: 4, vel: 0.5, note: 84 })],
        bow: [brush("5,:16:0.7 | 1:16:0.78 | 2:12:0.86 4:4:0.8 | 5:12:0.94 1':4:0.86 | -:32", { octave: 3, vel: 0.62 }), once({ step: 64, dur: 30, vel: 0.52, note: 65 })],
        bristle: hairs(sheet(6, STARTS), 0.95),
        drop: brush("5,:12:0.9 5:4:0.6 | 5,:10:0.95 2:6:0.7 | 2:8:1 5:8:0.75 | 4,:8:1 4:8:0.8 | -:32", { octave: 2, vel: 0.66 }),
        deep: brush("5,:15:1 -:1 | 5,:15:1 -:1 | 2:15:1 -:1 | 4:16:1 | -:32", { octave: 1, vel: 0.56 }),
        bloom: [
          bloom({ octave: 3, vel: 0.5, bars: 4, opens: [0, 2, 4, 6] }),
          once({ step: 64, dur: 28, vel: 0.52, note: 53 }),
          once({ step: 64.5, dur: 27.5, vel: 0.5, note: 57 }),
          once({ step: 65, dur: 27, vel: 0.5, note: 72 }),
          once({ step: 66, dur: 26, vel: 0.44, note: 76 }),
        ],
        mist: melody("5,:16 5,:16 2:16 4:16 1:28 -:4", { octave: 3, vel: 0.5, gate: 1 }),
        water: brush([
          ripple(NIGHT, 2, CLIMB, 11, 16, 0.6), ripple(NIGHT, 3, WAVE, 13, 16, 0.5),
          ripple(NIGHT, 4, CLIMB, 12, 12, 0.6), ripple(NIGHT, 5, WAVE, 10, 10, 0.5), ripple(NIGHT, 6, CLIMB, 10, 10, 1),
          still(5), ripple(VEIL, 5, RINGS, 7, 11, 0), ripple(VEIL, 2, CLIMB, 12, 16, 1),
        ].join(' '), { octave: 3, vel: 0.58 }),
        spray: brush([still(8), ripple(NIGHT, 4, SINK, 8, 12, 0.5), still(8), ripple(NIGHT, 5, RINGS, 9, 12, 0), ripple(NIGHT, 3, CLIMB, 10, 14, 1), still(42)].join(' '), { octave: 4, vel: 0.44 }),
        glint: brush("-:64 1:16:1 4:16:0.7", { octave: 5, vel: 0.46 }),
        drum: brush("1:12:0.5 1:10:0.54 1:8:0.58 1:6:0.62 1:5:0.66 1:4:0.7 1:3:0.72 1:3:0.75 1:2:0.78 1:2:0.8 1:2:0.83 1:1.5:0.86 1:1.5:0.88 1:1:0.9 1:1:0.93 1:1:0.96 1:1:1 | -:32", { octave: 3, vel: 0.72 }),
        breath: once({ step: 56, dur: 40, vel: 0.7 }),
      },
    },
    {
      name: 'paper',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: ['iadd9', 'v', 'iisus4', 'iv', 'iiisus4', 'vsus2', 'ii', 'ivsus4'],
      parts: {
        brush: brush(sheet(8, SUMMIT, ON_PAPER, dry("1 2 3 1 5")), { octave: 4, vel: 0.7 }),
        bow: [once({ step: 0, dur: 9, vel: 0.52, note: 66 }), swell(sheet(8, still(11), ON_PAPER), { octave: 3, vel: 0.56 })],
        bristle: hairs(sheet(8, SUMMIT, ON_PAPER, dry("1 2 3 1 5")), 1),
        drop: brush("1:10:1 4:6:0.7 | 5,:10:1 2:6:0.7 | 2:10:1 5:6:0.7 | 4,:10:1 2:6:0.7 | 3:10:1 1:6:0.7 | 5,:10:1 2:6:0.7 | 2:10:1 5:6:0.7 | 4,:10:1 4:6:0.75", { octave: 2, vel: 0.7 }),
        deep: brush("1:15:1 -:1 | 5,:15:1 -:1 | 2:15:1 -:1 | 4,:15:1 -:1 | 3:15:1 -:1 | 5,:15:1 -:1 | 2:15:1 -:1 | 4,:16:1", { octave: 1, vel: 0.6 }),
        bloom: [bloom({ octave: 3, vel: 0.5, opens: [0, 1, 3, 5] }), once({ step: 0, dur: 14, vel: 0.46, note: 54 })],
        mist: hold({ octave: 3, voicing: 'open', vel: 0.5 }),
        water: brush([
          still(1), ripple(PAPER, 5, RINGS, 10, 15, 0), ripple(PAPER, 3, CLIMB, 12, 16, 0.6), ripple(PAPER, 6, WAVE, 13, 16, 0.5), ripple(PAPER, 5, SINK, 12, 16, 0.4),
          ripple(PAPER, 2, CLIMB, 12, 16, 0.7), ripple(PAPER, 7, RINGS, 10, 16, 0), ripple(PAPER, 5, WAVE, 14, 16, 0.4), ripple(PAPER, 3, CLIMB, 12, 16, 1),
        ].join(' '), { octave: 3, vel: 0.62 }),
        spray: brush([
          still(8), ripple(PAPER, 4, WAVE, 11, 16, 0.5), ripple(PAPER, 6, SINK, 11, 16, 0.3), ripple(PAPER, 3, CLIMB, 11, 16, 0.6), ripple(PAPER, 6, RINGS, 9, 16, 0),
          ripple(PAPER, 5, WAVE, 12, 16, 0.6), ripple(PAPER, 4, CLIMB, 11, 16, 0.4), ripple(PAPER, 6, SINK, 12, 16, 0.5), ripple(PAPER, 5, RINGS, 6, 8, 0),
        ].join(' '), { octave: 4, vel: 0.46 }),
        glint: brush("3:16:1 -:12 2:12:0.8 -:14 4,:18:0.9 -:10 1:14:0.85 -:16 3:16:0.8", { octave: 5, vel: 0.5 }),
        heart: beat('x.........o.....|X.......o.......|X.........o...o.|X.....o.........', { vel: 0.74 }),
        drum: beat('x.....o.....x...|....o.......x.o.|X.......o...x...|..o...x.....x.xx', { vel: 0.66 }),
      },
    },
    {
      name: 'flying white',
      kind: 'break',
      bars: 4,
      intensity: 0.2,
      chords: ['vsus2', 'vsus2', 'ii', 'ii'],
      parts: {
        brush: brush(sheet(4, "1':0.25:0.8 2':9.75:0.7 5:2:0.5 -:2", dry("2 4 2 5 2", 3, 0.56)), { octave: 4, vel: 0.6 }),
        bristle: hairs(sheet(4, "1':0.25:0.4 2':9.75:0.3 5:2:0.3 -:2", dry("2 4 2 5 2", 3, 0.5)), 1),
        drop: brush("5,:32:1 | 4,:32:0.95", { octave: 2, vel: 0.64 }),
        deep: brush("5,:28:1 -:4 | 4,:28:1 -:4", { octave: 1, vel: 0.5 }),
        bloom: bloom({ octave: 3, vel: 0.46, every: 2 }),
        water: brush([still(3), ripple(PAPER, 5, RINGS, 8, 15, 0), still(16), still(3), ripple(PAPER, 4, RINGS, 7, 13, 0), still(2), ripple(PAPER, 1, CLIMB, 10, 12, 1)].join(' '), { octave: 3, vel: 0.54 }),
        glint: brush("-:20 1:16:0.9 -:12 2:16:0.8", { octave: 5, vel: 0.44 }),
        drum: beat('................................................|........o....o.x', { vel: 0.55 }),
      },
    },
    {
      name: 'mountains and water',
      kind: 'drop',
      bars: 10,
      intensity: 0.94,
      chords: ['vsus4', 'iadd9', 'iisus4', 'iii', 'iv', 'v', 'iisus2', 'ivsus4', 'iadd9', 'isus2'],
      parts: {
        brush: brush(sheet(10, DOWNHILL, dry("2 1 2 1 1", 3)), { octave: 4, vel: 0.68 }),
        bow: brush(sheet(10, UPHILL, dry("2 1 2", 3)), { octave: 3, vel: 0.68 }),
        bristle: hairs(sheet(10, DOWNHILL, dry("2 1 2 1 1", 3)), 0.95),
        drop: brush("5,:10:1 2:6:0.7 | 1:10:1 4:6:0.7 | 2:10:1 5:6:0.7 | 3:10:1 5:6:0.7 | 4:10:1 2:6:0.7 | 5:10:1 2:6:0.7 | 2:10:1 5:6:0.7 | 4,:10:1 2:6:0.7 | 1:10:1 4:6:0.7 | 1:16:0.9", { octave: 2, vel: 0.7 }),
        deep: brush("5,:15:1 -:1 | 1:15:1 -:1 | 2:15:1 -:1 | 3:15:1 -:1 | 4:15:1 -:1 | 5:15:1 -:1 | 2:15:1 -:1 | 4,:15:1 -:1 | 1:30:1 -:2", { octave: 1, vel: 0.6 }),
        bloom: bloom({ octave: 3, vel: 0.5, opens: [0, 1, 3, 5] }),
        mist: hold({ octave: 3, voicing: 'open', vel: 0.52 }),
        water: brush([
          ripple(PAPER, 4, CLIMB, 12, 16, 0.6), ripple(PAPER, 5, RINGS, 10, 16, 0), ripple(PAPER, 6, WAVE, 14, 16, 0.4), ripple(PAPER, 4, SINK, 12, 16, 0.5), ripple(PAPER, 3, CLIMB, 12, 16, 0.7),
          ripple(PAPER, 7, WAVE, 14, 16, 0.5), ripple(PAPER, 6, RINGS, 10, 16, 0), ripple(PAPER, 5, SINK, 12, 16, 0.6), ripple(PAPER, 3, WAVE, 13, 16, 0.4), ripple(PAPER, 5, RINGS, 9, 16, 0),
        ].join(' '), { octave: 3, vel: 0.62 }),
        spray: brush([
          still(8), ripple(PAPER, 6, SINK, 11, 16, 0.4), ripple(PAPER, 4, CLIMB, 11, 16, 0.5), ripple(PAPER, 5, WAVE, 12, 16, 0.6), ripple(PAPER, 6, RINGS, 9, 16, 0), ripple(PAPER, 3, CLIMB, 12, 16, 0.6),
          ripple(PAPER, 6, WAVE, 12, 16, 0.4), ripple(PAPER, 7, SINK, 12, 16, 0.5), ripple(PAPER, 5, RINGS, 9, 16, 0), ripple(PAPER, 4, WAVE, 11, 16, 0.5), ripple(PAPER, 5, RINGS, 5, 8, 0),
        ].join(' '), { octave: 4, vel: 0.46 }),
        glint: brush("-:7 4:17:0.8 -:20 3:20:0.9 -:18 2:14:0.85 -:12 1:20:1 -:12 5,:20:0.9", { octave: 5, vel: 0.5 }),
        heart: beat('X.........o.....|X.......o.....o.|X.........o.....|X...o.......o...|X.........o...o.', { vel: 0.76 }),
        drum: beat('X.....o.....x...|..o.....x...x.o.|x.....o.....x...|....x.o.....x.xx|X.....o...o.x...', { vel: 0.68 }),
      },
    },
    {
      name: 'a seal, and the rest left white',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: ['iadd9', 'iadd9', 'isus2', 'ii'],
      parts: {
        seal: brush("1:64:1", { octave: 3, vel: 0.62 }),
        brush: brush(sheet(4, still(12), "4:0.5:0.6 5:1.5:0.62 2:10:0.7", still(2), dry("2 2 4", 4, 0.4)), { octave: 4, vel: 0.56 }),
        bristle: hairs(sheet(4, still(12), "4:0.5:0.6 5:1.5:0.62 2:10:0.7", still(2), dry("2 2 4", 4, 0.4)), 0.9),
        drop: brush("1:32:1 | 2:16:0.8 | 4,:16:0.85", { octave: 2, vel: 0.62 }),
        deep: brush("1:28:1 -:4 | 2:14:1 -:2 | 4,:14:1 -:2", { octave: 1, vel: 0.5 }),
        bloom: bloom({ octave: 3, vel: 0.46 }),
        water: brush([still(3), ripple(PAPER, 5, RINGS, 9, 13, 0), still(6), ripple(PAPER, 6, SINK, 7, 10, 0.4), still(3), ripple(NIGHT, 4, RINGS, 8, 13, 0), still(3), ripple(NIGHT, 2, CLIMB, 9, 13, 1)].join(' '), { octave: 3, vel: 0.54 }),
        glint: brush("-:22 1:20:0.9 -:22", { octave: 5, vel: 0.44 }),
      },
    },
  ],
  loopFrom: 1,
});
