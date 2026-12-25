import { beat, composition, melody, once, type PartGenerator } from '@prismfall/sdk';

type NoteEvent = ReturnType<PartGenerator>[number];

/**
 * "Four Winds": one tune, sounding at four speeds at once. A storm is slow when it is far away and
 * fast when it is near: the wall on the horizon hardly moves, the dunes smoke, the palms bend, and
 * the sand before one's feet races. So a low horn has the tune in half bars, the strings twice as
 * fast, the reed flute twice as fast again, and the oud in running eighths. At first only the horn is
 * there; the nearer voices come in one after the other as the wall rolls up, and leave in the order
 * they came.
 *
 * What makes it work is the tune itself. Its twenty-one notes are arranged so that every second one
 * of them, read round and round, gives the same twenty-one notes again. Whenever a slow voice moves,
 * all the faster ones are just then on the same note, so that the four speeds are always one tune and
 * never four. B Phrygian over a drone, seven beats in a bar, three and two and two as the frame drum
 * has them; and through all of it gusts pass over the players from the right to the left, as they do
 * in the picture. Original composition for Prismfall.
 */

const BAR = 28;

/** The tune, in degrees of the scale (0 is the seventh below the key note). `TUNE[2 * i % 21] === TUNE[i]` for every i. */
export const TUNE = [1, 3, 3, 5, 3, 0, 5, 4, 3, 2, 0, 3, 5, 0, 4, 2, 3, 0, 2, 0, 0] as const;
/** Sixteenths a note takes in each voice, from the horizon to the ground before one's feet. */
export const SPEED = { horizon: 16, dunes: 8, palms: 4, ground: 2 } as const;

/** A degree as the language of melodies writes it, with its octave marks. */
export function written(degree: number): string {
  const step = ((((degree - 1) % 7) + 7) % 7) + 1;
  const octave = Math.floor((degree - 1) / 7);
  return `${step}${octave > 0 ? "'".repeat(octave) : ','.repeat(-octave)}`;
}

interface Voice {
  /** Sixteenths a note, and the note of the tune it begins with. */
  readonly speed: number;
  readonly from?: number;
  /** Bars it waits, and bars it sounds. */
  readonly wait?: number;
  readonly bars?: number;
  /** Steps up the scale the whole canon is moved, bar by bar. */
  readonly shift?: (bar: number) => number;
  /** Notes that come twice are held instead of struck twice. */
  readonly tie?: boolean;
  readonly octave: number;
  readonly vel: number;
  readonly gate?: number;
  readonly ramp?: readonly [number, number];
}

/** The tune as one voice has it. */
export const voice = (v: Voice): PartGenerator => (ctx) => {
  const start = (v.wait ?? 0) * BAR;
  const count = Math.floor(((v.bars ?? ctx.bars - (v.wait ?? 0)) * BAR) / v.speed);
  const notes: { degree: number; steps: number }[] = [];
  for (let i = 0; i < count; i++) {
    const degree = TUNE[((v.from ?? 0) + i) % TUNE.length]! + (v.shift?.(Math.floor((start + i * v.speed) / BAR)) ?? 0);
    const last = notes[notes.length - 1];
    if (v.tie && last && last.degree === degree) last.steps += v.speed;
    else notes.push({ degree, steps: v.speed });
  }
  const line = [...(start > 0 ? [`-:${start}`] : []), ...notes.map((n) => `${written(n.degree)}:${n.steps}`)];
  const rest = ctx.bars * BAR - start - count * v.speed;
  if (rest > 0) line.push(`-:${rest}`);
  return melody(line.join(' '), { octave: v.octave, vel: v.vel, gate: v.gate ?? 0.96, bars: ctx.bars, ...(v.ramp ? { ramp: [...v.ramp] as [number, number] } : {}) })(ctx);
};

/** A gust: the bar it reaches the first player in, how many bars it takes to pass, how strong it is. */
type Gust = readonly [bar: number, bars: number, strength: number];
/** Bars it takes from the player on the far right to the one on the far left. */
const ACROSS = 0.5;

/** How strongly the gusts blow at a step where a player sits: quickly up, slowly down. */
export function gustAt(gusts: readonly Gust[], step: number, left: number): number {
  let sum = 0;
  for (const [bar, bars, strength] of gusts) {
    const t = (step / BAR - bar - left * ACROSS) / bars;
    if (t > 0 && t < 1) sum = Math.max(sum, strength * (t < 0.35 ? Math.sin((t / 0.35) * (Math.PI / 2)) ** 2 : Math.cos(((t - 0.35) / 0.65) * (Math.PI / 2)) ** 2));
  }
  return sum;
}

/** Whoever plays is louder while a gust passes over them. `left`: 0 on the far right .. 1 on the far left. */
const blown = (gusts: readonly Gust[], left: number, calm: number, part: PartGenerator): PartGenerator => (ctx) =>
  part(ctx).map((e): NoteEvent => ({ ...e, vel: e.vel * (calm + (1 - calm) * gustAt(gusts, e.step, left)) }));

/** Small notes before some of the flute's long ones, from the step above, as breath makes them. */
const graced = (part: PartGenerator): PartGenerator => (ctx) =>
  part(ctx).flatMap((e, i): NoteEvent[] => (i % 5 === 3 && e.dur > 3 ? [{ ...e, note: e.note + 2, dur: 0.6, vel: e.vel * 0.5 }, { ...e, step: e.step + 0.6, dur: e.dur - 0.6 }] : [e]));

/** Sand: sixteenths that never stop, three heaps of it from the right to the left. */
const SAND = 'xoooxoxoooxooo';
const sand = (gusts: readonly Gust[], left: number, vel: number, calm = 0.18): PartGenerator => blown(gusts, left, calm, beat(SAND, { vel }));

/** The frame drum: three and two and two, the bow of the hand on the skin and the rim. */
const DUM = 'x.....x...x...';
const DUM_FULL = 'x..o..x..ox..o';
const TEK = '..o.x...o...x.';
const TEK_FULL = '..oox.o.oox.xo';

/** Under the far voice's twelve bars: the chord that holds the most of what sounds above it. */
const LONG = ['i', 'III', 'III', 'v', 'vii', 'vii', 'III', 'III', 'vii', 'i', 'vii', 'v'];
const SHORT = ['i', 'III', 'vii', 'III', 'vii', 'v'];

const drone = (vel: number, degree = '1'): PartGenerator => melody(`${degree}:${BAR * 2}`, { octave: 2, gate: 1, vel });
/** The bass walks with the far voice, two notes a bar, and rests on the drone in between. */
const ground = (line: string, vel: number): PartGenerator => melody(line, { octave: 1, gate: 0.9, vel });

/** In the last storm the whole canon goes up a fourth for half of it, and comes home. */
const climb = (bar: number): number => (bar < 6 ? 3 : 0);

export default composition({
  id: 'wall-of-sand-main',
  title: 'Four Winds',
  bpm: 118,
  beatsPerBar: 7,
  key: 'B',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 4, wet: 0.36, damping: 0.55 },
  stinger: 'oud',
  instruments: {
    horizon: { kind: 'brass', voices: 3, detune: 8, cutoff: 720, resonance: 0.8, attack: 0.3, release: 1.1, sustain: 0.85, gain: 0.52, pan: 0.3, reverb: 0.95 },
    dunes: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 9, cutoff: 1500, attack: 0.16, release: 0.7, gain: 0.5, pan: -0.12, reverb: 0.55 },
    high: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 11, cutoff: 2600, attack: 0.1, release: 0.6, gain: 0.36, pan: 0.16, reverb: 0.6, layer: 0.45 },
    palms: { kind: 'flute', index: 2.2, attack: 0.07, release: 0.35, glide: 0.05, gain: 0.6, pan: -0.38, reverb: 0.6, delay: 0.16 },
    oud: { kind: 'guitar', decay: 0.75, cutoff: 2500, gain: 0.92, pan: 0.22, reverb: 0.3, delay: 0.08 },
    qanun: { kind: 'pluck', wave: 'triangle', cutoff: 3000, envAmount: 1.8, decay: 0.24, sustain: 0.05, gain: 0.34, pan: -0.45, reverb: 0.4, delay: 0.1 },
    drone: { kind: 'organ', voices: 3, cutoff: 430, attack: 0.9, release: 1.8, gain: 0.46, reverb: 0.3 },
    voices: { kind: 'choir', attack: 1.1, release: 2.2, gain: 0.34, reverb: 0.85, pan: -0.1 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 440, envAmount: 1.1, decay: 0.3, gain: 0.62, duck: 0.2 },
    dum: { kind: 'tom', tone: 76, decay: 0.42, gain: 1, pan: 0.08, reverb: 0.3 },
    tek: { kind: 'perc', gain: 0.42, pan: -0.16, reverb: 0.3 },
    slap: { kind: 'tom', tone: 210, decay: 0.09, gain: 0.5, pan: 0.2, reverb: 0.25 },
    sandRight: { kind: 'shaker', tone: 6200, decay: 0.05, gain: 1.1, pan: 0.72, reverb: 0.15 },
    sandMiddle: { kind: 'shaker', tone: 5400, decay: 0.055, gain: 0.9, pan: 0, reverb: 0.15 },
    sandLeft: { kind: 'shaker', tone: 4800, decay: 0.06, gain: 1.1, pan: -0.72, reverb: 0.15 },
    kick: { kind: 'kick', tone: 58, decay: 0.36, gain: 0.72 },
    gust: { kind: 'riser', gain: 0.5, reverb: 0.6 },
    fall: { kind: 'impact', gain: 0.52, reverb: 0.8 },
    crash: { kind: 'crash', tone: 4200, decay: 2.4, gain: 0.26, reverb: 0.7 },
  },
  sections: [
    {
      name: 'the horizon',
      kind: 'intro',
      bars: 6,
      intensity: 0.18,
      chords: LONG.slice(0, 6),
      parts: {
        // The first half of the tune, as slowly as the wall moves.
        horizon: voice({ speed: SPEED.horizon, octave: 3, vel: 0.5, tie: true, ramp: [0.7, 1] }),
        drone: [drone(0.5), drone(0.34, '5')],
        sandRight: sand([[0.5, 3, 0.7], [3.5, 3, 1]], 0, 0.42),
        sandMiddle: sand([[0.5, 3, 0.7], [3.5, 3, 1]], 0.5, 0.42),
        sandLeft: sand([[0.5, 3, 0.7], [3.5, 3, 1]], 1, 0.42),
        dum: beat(`x...........................|${'.'.repeat(28)}`, { vel: 0.5 }),
        oud: melody(`-:${BAR * 2 + 20} 3:2 5:2 3:4 | -:${BAR * 2} | -:20 4:2 3:2 2:4`, { octave: 3, vel: 0.44 }),
      },
    },
    {
      name: 'the dunes',
      kind: 'verse',
      bars: 12,
      intensity: 0.36,
      chords: LONG,
      parts: {
        horizon: voice({ speed: SPEED.horizon, octave: 3, vel: 0.52, tie: true }),
        dunes: voice({ speed: SPEED.dunes, octave: 4, vel: 0.46, tie: true, ramp: [0.75, 1] }),
        drone: [drone(0.46), drone(0.32, '5')],
        bass: ground(`1:${BAR} | 3:14 1:14 | 3:${BAR} | 5,:${BAR} | 7,:${BAR} | 7,:14 2:14 | 3:${BAR} | 3:14 5,:14 | 7,:${BAR} | 1:${BAR} | 7,:${BAR} | 5,:14 7,:14`, 0.5),
        dum: beat(DUM, { vel: 0.62 }),
        tek: beat(TEK, { vel: 0.44, prob: 0.8 }),
        sandRight: sand([[0, 4, 0.8], [4, 4, 0.9], [8, 4, 1]], 0, 0.46),
        sandMiddle: sand([[0, 4, 0.8], [4, 4, 0.9], [8, 4, 1]], 0.5, 0.46),
        sandLeft: sand([[0, 4, 0.8], [4, 4, 0.9], [8, 4, 1]], 1, 0.46),
      },
    },
    {
      name: 'the palms',
      kind: 'verse',
      bars: 12,
      intensity: 0.54,
      chords: LONG,
      parts: {
        horizon: voice({ speed: SPEED.horizon, octave: 3, vel: 0.52, tie: true }),
        dunes: voice({ speed: SPEED.dunes, octave: 4, vel: 0.42, tie: true }),
        palms: graced(blown([[0, 3, 0.8], [3, 3, 0.9], [6, 3, 0.9], [9, 3, 1]], 0.9, 0.62, voice({ speed: SPEED.palms, octave: 5, vel: 0.62, tie: true }))),
        // The oud waits, then tries the first notes of its own speed.
        oud: voice({ speed: SPEED.ground, wait: 9, bars: 3, octave: 3, vel: 0.5, ramp: [0.4, 1], gate: 0.9 }),
        drone: [drone(0.44), drone(0.3, '5')],
        bass: ground(`1:14 1:8 5,:6 | 3:14 3:8 1:6 | 3:14 5:8 3:6 | 5,:14 5,:8 7,:6 | 7,:14 7,:8 2:6 | 7,:14 4,:14 | 3:14 3:8 5:6 | 3:14 3:8 5,:6 | 7,:14 2:14 | 1:14 1:8 5,:6 | 7,:14 7,:8 5,:6 | 5,:14 7,:14`, 0.56),
        dum: beat(DUM, { vel: 0.7, fillLastBar: DUM_FULL.repeat(2) }),
        tek: beat(TEK, { vel: 0.54, fillLastBar: TEK_FULL.repeat(2) }),
        sandRight: sand([[0, 3, 0.8], [3, 3, 0.9], [6, 3, 0.9], [9, 3, 1]], 0, 0.52, 0.26),
        sandMiddle: sand([[0, 3, 0.8], [3, 3, 0.9], [6, 3, 0.9], [9, 3, 1]], 0.5, 0.52, 0.26),
        sandLeft: sand([[0, 3, 0.8], [3, 3, 0.9], [6, 3, 0.9], [9, 3, 1]], 1, 0.52, 0.26),
      },
    },
    {
      name: 'the light goes',
      kind: 'build',
      bars: 6,
      intensity: 0.68,
      chords: SHORT,
      parts: {
        // The far voices are lost behind the dust; the near one has the tune to itself.
        oud: voice({ speed: SPEED.ground, octave: 3, vel: 0.62, gate: 0.9, ramp: [0.7, 1] }),
        qanun: voice({ speed: SPEED.ground, wait: 3, octave: 5, vel: 0.5, gate: 0.7, ramp: [0.3, 1] }),
        dunes: voice({ speed: SPEED.dunes, octave: 3, vel: 0.44, tie: true, ramp: [0.5, 1] }),
        drone: [drone(0.44), drone(0.32, '5')],
        bass: beatBass('x.............', '1', 0.5),
        dum: beat(DUM_FULL, { vel: 0.72, ramp: [0.6, 1] }),
        tek: beat(TEK_FULL, { vel: 0.6, ramp: [0.5, 1] }),
        slap: beat(`${'.'.repeat(BAR * 4)}x...x...x...x.|x...x...x...x.|x.x.x.x.x.x.x.|xxxxxxxxxxxxxx`, { vel: 0.6, ramp: [0.3, 1] }),
        sandRight: sand([[0, 2, 0.8], [2, 2, 0.9], [4, 2.4, 1]], 0, 0.6, 0.34),
        sandMiddle: sand([[0, 2, 0.8], [2, 2, 0.9], [4, 2.4, 1]], 0.5, 0.6, 0.34),
        sandLeft: sand([[0, 2, 0.8], [2, 2, 0.9], [4, 2.4, 1]], 1, 0.6, 0.34),
        gust: once({ step: BAR * 3, dur: BAR * 3, vel: 0.8 }),
      },
    },
    {
      name: 'under the wall',
      kind: 'drop',
      bars: 12,
      intensity: 0.94,
      chords: LONG,
      parts: {
        // All four speeds: whenever one of them moves, they are on the same note.
        horizon: [voice({ speed: SPEED.horizon, octave: 3, vel: 0.66, tie: true }), voice({ speed: SPEED.horizon, octave: 2, vel: 0.5, tie: true })],
        dunes: voice({ speed: SPEED.dunes, octave: 4, vel: 0.56, tie: true }),
        high: voice({ speed: SPEED.dunes, octave: 5, vel: 0.46, tie: true, wait: 6 }),
        palms: graced(voice({ speed: SPEED.palms, octave: 5, vel: 0.66, tie: true })),
        oud: voice({ speed: SPEED.ground, octave: 3, vel: 0.64, gate: 0.85 }),
        qanun: voice({ speed: SPEED.ground, octave: 5, vel: 0.44, gate: 0.6 }),
        drone: [drone(0.4), drone(0.3, '5')],
        bass: ground(`1:6 1:8 1:6 5,:8 | 3:6 3:8 3:6 1:8 | 3:6 3:8 5:6 3:8 | 5,:6 5,:8 5,:6 7,:8 | 7,:6 7,:8 7,:6 2:8 | 7,:6 7,:8 4,:6 7,:8 | 3:6 3:8 3:6 5:8 | 3:6 3:8 5:6 3:8 | 7,:6 7,:8 2:6 7,:8 | 1:6 1:8 1:6 5,:8 | 7,:6 7,:8 7,:6 5,:8 | 5,:6 5,:8 7,:6 7,:8`, 0.66),
        kick: beat('x.....x...x...', { vel: 0.86, fillLastBar: 'x.....x...x...x...x.x.x.x.x.' }),
        dum: beat(DUM_FULL, { vel: 0.78 }),
        tek: beat(TEK_FULL, { vel: 0.66 }),
        slap: beat('......x.......|......x...x.o.', { vel: 0.62 }),
        sandRight: sand([[0, 2, 1], [2, 2, 0.9], [4, 2, 1], [6, 2, 0.9], [8, 2, 1], [10, 2, 1]], 0, 0.66, 0.42),
        sandMiddle: sand([[0, 2, 1], [2, 2, 0.9], [4, 2, 1], [6, 2, 0.9], [8, 2, 1], [10, 2, 1]], 0.5, 0.66, 0.42),
        sandLeft: sand([[0, 2, 1], [2, 2, 0.9], [4, 2, 1], [6, 2, 0.9], [8, 2, 1], [10, 2, 1]], 1, 0.66, 0.42),
        fall: once({ step: 0, dur: 24, vel: 0.9 }),
        crash: [once({ step: 0, dur: 24, vel: 0.7 }), once({ step: BAR * 6, dur: 24, vel: 0.5 })],
      },
    },
    {
      name: 'inside',
      kind: 'break',
      bars: 6,
      intensity: 0.3,
      chords: SHORT,
      parts: {
        // Nothing to be seen, and nothing near: the slowest voice and the sand.
        horizon: voice({ speed: SPEED.horizon, octave: 2, vel: 0.58, tie: true }),
        voices: voice({ speed: SPEED.horizon, octave: 3, vel: 0.42, tie: true }),
        drone: [drone(0.5), drone(0.34, '5')],
        dum: beat(`x...........................|x.....x.....................`, { vel: 0.56 }),
        oud: melody(`-:${BAR + 6} 3:2 5:2 3:4 -:14 | -:${BAR + 14} 4:2 3:2 2:4 -:6 | -:${BAR} | -:12 3:2 5:2 7,:4 -:8`, { octave: 3, vel: 0.42 }),
        sandRight: sand([[0, 1.5, 1], [1.5, 1.5, 0.8], [3, 1.5, 1], [4.5, 1.5, 0.9]], 0, 0.62, 0.36),
        sandMiddle: sand([[0, 1.5, 1], [1.5, 1.5, 0.8], [3, 1.5, 1], [4.5, 1.5, 0.9]], 0.5, 0.62, 0.36),
        sandLeft: sand([[0, 1.5, 1], [1.5, 1.5, 0.8], [3, 1.5, 1], [4.5, 1.5, 0.9]], 1, 0.62, 0.36),
      },
    },
    {
      name: 'it turns',
      kind: 'build',
      bars: 3,
      intensity: 0.74,
      chords: ['iv', 'VI', 'III'],
      parts: {
        oud: voice({ speed: SPEED.ground, octave: 3, vel: 0.6, gate: 0.85, shift: () => 3, ramp: [0.6, 1] }),
        palms: voice({ speed: SPEED.palms, octave: 4, vel: 0.56, tie: true, shift: () => 3, ramp: [0.5, 1] }),
        drone: [melody(`4,:${BAR * 3}`, { octave: 2, gate: 1, vel: 0.46 }), melody(`1:${BAR * 3}`, { octave: 2, gate: 1, vel: 0.34 })],
        dum: beat(DUM_FULL, { vel: 0.74, ramp: [0.6, 1] }),
        slap: beat('x...x...x...x.|x...x...x...x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|xxxxxxxxxxxxxx|xxxxxxxxxxxxxx', { vel: 0.6, ramp: [0.35, 1] }),
        sandRight: beat(SAND, { vel: 0.6, ramp: [0.4, 1] }),
        sandLeft: beat(SAND, { vel: 0.6, ramp: [0.4, 1] }),
        gust: once({ step: 0, dur: BAR * 3, vel: 0.85 }),
      },
    },
    {
      name: 'all its wind',
      kind: 'drop',
      bars: 12,
      intensity: 1,
      chords: ['iv', 'VI', 'VI', 'i', 'III', 'III', 'III', 'III', 'vii', 'i', 'vii', 'v'],
      parts: {
        horizon: [voice({ speed: SPEED.horizon, octave: 3, vel: 0.7, tie: true, shift: climb }), voice({ speed: SPEED.horizon, octave: 2, vel: 0.52, tie: true, shift: climb })],
        voices: voice({ speed: SPEED.horizon, octave: 4, vel: 0.5, tie: true, shift: climb }),
        dunes: voice({ speed: SPEED.dunes, octave: 4, vel: 0.58, tie: true, shift: climb }),
        high: voice({ speed: SPEED.dunes, octave: 5, vel: 0.5, tie: true, shift: climb }),
        palms: graced(voice({ speed: SPEED.palms, octave: 5, vel: 0.68, tie: true, shift: climb })),
        oud: voice({ speed: SPEED.ground, octave: 3, vel: 0.66, gate: 0.85, shift: climb }),
        // One voice more, nearer than near: the sand itself has the tune.
        qanun: voice({ speed: 1, octave: 5, vel: 0.4, gate: 0.7, shift: climb }),
        drone: [melody(`4,:${BAR * 6} 1:${BAR * 6}`, { octave: 2, gate: 1, vel: 0.42 }), melody(`1:${BAR * 6} 5:${BAR * 6}`, { octave: 2, gate: 1, vel: 0.3 })],
        bass: ground(`4,:6 4,:8 4,:6 1:8 | 6,:6 6,:8 6,:6 4,:8 | 6,:6 6,:8 1:6 6,:8 | 1:6 1:8 1:6 3:8 | 3:6 3:8 3:6 5:8 | 3:6 3:8 7,:6 3:8 | 3:6 3:8 3:6 5:8 | 3:6 3:8 5:6 3:8 | 7,:6 7,:8 2:6 7,:8 | 1:6 1:8 1:6 5,:8 | 7,:6 7,:8 7,:6 5,:8 | 5,:6 5,:8 7,:6 7,:8`, 0.68),
        kick: beat('x.....x...x...|x.....x...x.x.', { vel: 0.9, fillLastBar: 'x.....x...x...x.............' }),
        dum: beat(DUM_FULL, { vel: 0.8 }),
        tek: beat(TEK_FULL, { vel: 0.7 }),
        slap: beat('......x.......|......x...x.o.', { vel: 0.7 }),
        sandRight: sand([[0, 1.5, 1], [1.5, 1.5, 0.9], [3, 1.5, 1], [4.5, 1.5, 0.9], [6, 1.5, 1], [7.5, 1.5, 0.9], [9, 1.5, 1], [10.5, 1.5, 0.9]], 0, 0.7, 0.5),
        sandMiddle: sand([[0, 1.5, 1], [1.5, 1.5, 0.9], [3, 1.5, 1], [4.5, 1.5, 0.9], [6, 1.5, 1], [7.5, 1.5, 0.9], [9, 1.5, 1], [10.5, 1.5, 0.9]], 0.5, 0.7, 0.5),
        sandLeft: sand([[0, 1.5, 1], [1.5, 1.5, 0.9], [3, 1.5, 1], [4.5, 1.5, 0.9], [6, 1.5, 1], [7.5, 1.5, 0.9], [9, 1.5, 1], [10.5, 1.5, 0.9]], 1, 0.7, 0.5),
        fall: [once({ step: 0, dur: 24, vel: 1 }), once({ step: BAR * 6, dur: 24, vel: 0.7 })],
        crash: [once({ step: 0, dur: 24, vel: 0.8 }), once({ step: BAR * 6, dur: 24, vel: 0.6 })],
      },
    },
    {
      name: 'clear air',
      kind: 'outro',
      bars: 8,
      intensity: 0.22,
      chords: [...SHORT, 'i', 'i'],
      parts: {
        // The tune once, whole, in the speed of a song; and at last the key note it was going to.
        palms: [graced(voice({ speed: SPEED.dunes, bars: 6, octave: 4, vel: 0.6, tie: true })), melody(`-:${BAR * 6} 1:${BAR} -:${BAR}`, { octave: 4, vel: 0.52 })],
        horizon: voice({ speed: SPEED.horizon, bars: 6, octave: 3, vel: 0.4, tie: true, ramp: [1, 0.6] }),
        drone: [drone(0.44), drone(0.3, '5')],
        dum: beat(`x...........................|${'.'.repeat(28)}`, { vel: 0.46 }),
        sandRight: sand([[0, 4, 0.8], [5, 3, 0.4]], 0, 0.42, 0.1),
        sandMiddle: sand([[0, 4, 0.8], [5, 3, 0.4]], 0.5, 0.42, 0.1),
        sandLeft: sand([[0, 4, 0.8], [5, 3, 0.4]], 1, 0.42, 0.1),
      },
    },
  ],
  loopFrom: 1,
});

/** One low note on a rhythm. */
function beatBass(pattern: string, degree: string, vel: number): PartGenerator {
  const steps = [...pattern.replace(/[^xo.]/g, '')];
  const notes: string[] = [];
  for (let i = 0; i < steps.length; ) {
    let n = 1;
    while (i + n < steps.length && steps[i + n] === '.') n++;
    notes.push(`${steps[i] === '.' ? '-' : degree}:${n}`);
    i += n;
  }
  return melody(notes.join(' '), { octave: 1, gate: 0.9, vel });
}
