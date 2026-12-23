import { composition, melody, type PartGenerator } from '@prismfall/sdk';

/**
 * "The Trees Are Breathing": a cold forest under a million closed wings, C# lydian, six eighths to
 * the bar at 184 (a bar of two slow beats, or of three quicker ones). Everything in it breathes by
 * one rule: two bars in, in three and on a major chord; two bars out, in two and on the minor chord
 * a third below it. But no two layers breathe together. The cellos begin, the horns follow a bar
 * later, then the voices, then the violins, from left to right and from low to high, so there is
 * always a wave passing, and always two against three, down to the fluttering of the harp and the
 * flutes. The tune is a wing opening twice: two rising sixths, the second a step above the first;
 * asleep it takes a bar for every note. In the build the breaths fall into step until the whole
 * forest breathes in at once, holds it, and lifts, and then the tune flies, with six quick wing
 * strokes to climb and four slow ones to glide. A cloud closes the wings (the same sixths
 * backwards, and only breaths out), and in the night one tree is left: one breath, four voices, a
 * chord that opens from a single note and folds up again. In the last flight a flute follows the
 * tune a bar behind, and at the end the wings settle in smaller and smaller groups.
 * Original composition for Prismfall.
 */

type Note = ReturnType<PartGenerator>[number];
type Context = Parameters<PartGenerator>[0];

const BPM = 184;
const BAR = 24;
/** One breath: two bars in and two bars out. */
const BREATH = 4 * BAR;
/** C# lydian by numbers: 1 is the keynote of the octave. */
const STEPS = [0, 2, 4, 6, 7, 9, 11];
const pitch = (degree: number, octave: number): number => 12 * (octave + 1) + 1 + 12 * Math.floor((degree - 1) / 7) + (STEPS[(((degree - 1) % 7) + 7) % 7] as number);
/** A written degree, such as "6," or "2'", in an octave. */
const written = (text: string, octave: number): number => pitch(Number(text.replace(/[',]/g, '')), octave + (text.match(/'/g) ?? []).length - (text.match(/,/g) ?? []).length);
const chordAt = (ctx: Context, step: number): string => (ctx.chords[Math.min(ctx.bars - 1, Math.floor(step / BAR))] as Context['chords'][number]).symbol;

/** The three breaths of the piece: in on the first, second or fifth, out a third lower on the sixth, seventh or third. */
const ONE = ['I', 'I', 'vi7', 'vi7'];
const TWO = ['II', 'II', 'vii7', 'vii7'];
const FIVE = ['V', 'V', 'iii7', 'iii7'];
/** The one the last flight ends on: no seventh, so that the keynote can stand on it. */
const HOME = ['I', 'I', 'vi', 'vi'];
/** The whole forest breathing in. */
const IN = ['II', 'II', 'II', 'II'];

// ---------------------------------------------------------------- breath

/** Where in its breath a layer is that breathes `late` bars after the cellos: 0 to 96. */
const place = (step: number, late: number): number => (((step - late * BAR) % BREATH) + BREATH) % BREATH;
/** How far open it is: shut at both ends of the breath, wide where it turns. */
const open = (step: number, late: number): number => Math.sin((Math.PI * place(step, late)) / BREATH) ** 2;

/** One swell a breath (`-` for none): the slow attack of the instrument is the way in, its release the way out. */
const swelling = (degrees: string, opts: { late: number; octave: number; vel: number }): PartGenerator => (ctx) => {
  const notes = degrees.split(' ');
  return Array.from({ length: (ctx.bars * BAR) / BREATH }, (_, breath) => ({ step: breath * BREATH + opts.late * BAR, degree: notes[breath % notes.length] as string }))
    .filter(({ degree }) => degree !== '-')
    .map(({ step, degree }) => ({ inst: ctx.inst, step, note: written(degree, opts.octave), dur: 4, vel: opts.vel }));
};
/** Before a flight: a swell still `late`, a swell on the bar with everybody else, and a last one that is full exactly on the first beat of the flight. */
const gathering = (degrees: string, opts: { late: number; octave: number; vel: number; attack: number }): PartGenerator => (ctx) => {
  const steps = [opts.late * BAR, BREATH, ctx.bars * BAR - (opts.attack * BPM * 4) / 60];
  return degrees.split(' ').map((degree, i) => ({ inst: ctx.inst, step: steps[i] as number, note: written(degree, opts.octave), dur: 4, vel: opts.vel * 0.85 }));
};

// ---------------------------------------------------------------- wings

/** The four notes a cluster of wings uses on each chord: more air than chord, and never a semitone from the tune. */
const LIGHT: Readonly<Record<string, readonly number[]>> = { I: [1, 2, 3, 6], II: [2, 3, 4, 7], V: [3, 5, 6, 7], vi7: [2, 3, 6, 7], vii7: [2, 3, 4, 7], iii7: [3, 4, 6, 7], vi: [1, 2, 3, 6] };
const ladder = (chord: string, from: number): number[] => {
  const kept = (LIGHT[chord] as readonly number[]).map((degree) => pitch(degree, 3) % 12);
  return Array.from({ length: 30 }, (_, i) => from + i).filter((note) => kept.includes(note % 12));
};
/** How far up the ladder a cluster is (0 to 1), and how far into that rung: three rungs to the bar and climbing on the way in, two to the bar and sinking on the way out. */
const rung = (step: number, late: number): { height: number; within: number } => {
  const at = place(step, late);
  if (at < BREATH / 2) return { height: Math.floor(at / 8) / 5, within: at % 8 };
  return { height: 1 - Math.floor((at - BREATH / 2) / 12) / 3, within: (at - BREATH / 2) % 12 };
};

interface Cluster {
  readonly late: number;
  /** Steps from one beat of a wing to the next. */
  readonly rate: number;
  readonly vel: number;
  /** Below this much of a breath the cluster is shut: high, and it only shivers. */
  readonly still?: number;
  /** How loud it stays at the ends of its breath, 0 to 1. */
  readonly low?: number;
  readonly start?: number;
  readonly until?: number;
  /** One long breath in from `start` to `until`, and none out. */
  readonly gather?: boolean;
}
/** Every beat of a cluster that is open: when, how loud, how high, and which beat of its rung it is. */
const beats = (ctx: Context, opts: Cluster): { step: number; vel: number; height: number; beat: number }[] => {
  const { start = 0, until = ctx.bars * BAR, low = 0, still = 0 } = opts;
  return Array.from({ length: Math.ceil((until - start) / opts.rate) }, (_, i) => start + i * opts.rate).flatMap((step) => {
    const share = (step - start) / (until - start);
    const wide = opts.gather ? share : open(step, opts.late);
    if (wide < still) return [];
    const { height, within } = rung(step, opts.late);
    const beat = Math.round(within / opts.rate);
    return [{ step, vel: opts.vel * (low + (1 - low) * wide) * (beat === 0 ? 1.15 : 1), height: opts.gather ? share : height, beat }];
  });
};
/** Two neighbouring notes changing places at every beat, up to `reach` rungs above `from`. */
const fluttering = (opts: Cluster & { from: number; reach?: number }): PartGenerator => (ctx) =>
  beats(ctx, opts).map(({ step, vel, height, beat }) => ({ inst: ctx.inst, step, note: ladder(chordAt(ctx, step), opts.from)[Math.round(height * (opts.reach ?? 3)) + (beat % 2)] as number, dur: opts.rate * 0.85, vel: vel * (0.92 + ctx.rand() * 0.16) }));
/** In flight every breath begins with the harp unfolding: the major chord from its root to the sixth above the octave, one note after the other. */
const unfolding = (opts: { vel: number }): PartGenerator => (ctx) =>
  Array.from({ length: (ctx.bars * BAR) / BREATH }, (_, breath) => breath * BREATH).flatMap((start) => {
    const root = ctx.chords[start / BAR]?.degree ?? 1;
    return [0, 4, 7, 9, 12].map((up, i) => ({ inst: ctx.inst, step: start + i, note: pitch(root + up, root > 3 ? 2 : 3), dur: 16, vel: opts.vel * (1 - i * 0.05) }));
  });
/** The rustle of the same wings: noise that opens and closes with them. */
const rustling = (opts: Cluster): PartGenerator => (ctx) =>
  beats(ctx, opts).map(({ step, vel }) => ({ inst: ctx.inst, step, note: 60, dur: 1, vel: vel * (0.85 + ctx.rand() * 0.3) })).filter((note) => note.vel > 0.08);
/** Small groups of wings on their own: [bar, how many beats, the lower note, the upper note]. */
type Group = readonly [number, number, string, string];
const stirring = (groups: readonly Group[], opts: { vel: number }): PartGenerator => (ctx) =>
  groups.flatMap(([bar, count, low, high]) => Array.from({ length: count }, (_, i): Note => ({ inst: ctx.inst, step: bar * BAR + i * 2, note: written(i % 2 ? high : low, 4), dur: 1.7, vel: opts.vel * (1 - (0.4 * i) / count) })));

/** Wing strokes: down on the kick, up on the drum, in turn. Asleep, one to the bar; in flight, six quick ones to climb and four slow ones to glide. */
const RESTING = [24, 24, 24, 24];
const FLYING = [8, 8, 8, 8, 8, 8, 12, 12, 12, 12];
/** The start of a flight (8 bars): two to the bar, three, four, six, a whirr, and nothing at all for the last half bar. */
const STARTING = [12, 12, 12, 12, 12, 12, 12, 12, 8, 8, 8, 6, 6, 6, 6, 4, 4, 4, 4, 4, 4, 3, 3, 2, 2, 14];
const DRUM: Readonly<Record<string, number>> = { I: 5, II: 6, V: 5, vi7: 3, vii7: 4, iii7: 3, vi: 3 };
const stroking = (stroke: 'down' | 'up', gaps: readonly number[], opts: { vel: number; ramp?: readonly [number, number] }): PartGenerator => (ctx) => {
  const notes: Note[] = [];
  const total = ctx.bars * BAR;
  for (let step = 0, n = 0; step < total; step += gaps[n % gaps.length] as number, n++) {
    if ((n % 2 === 0) !== (stroke === 'down')) continue;
    // Harder towards the turn of the breath and softer away from it, or on one long slope before a flight.
    const force = opts.ramp ? opts.ramp[0] + ((opts.ramp[1] - opts.ramp[0]) * step) / total : step === 0 ? 1.12 : 0.92 + 0.18 * open(step, 0);
    notes.push({ inst: ctx.inst, step, note: pitch(DRUM[chordAt(ctx, step)] as number, 3), dur: 1, vel: opts.vel * force });
  }
  return notes;
};

// ---------------------------------------------------------------- the tune

/** Asleep: a call and its echo a step higher, hardly more than the two sixths. */
const CALLS = "3:24 1':48 -:24 | 4:24 2':48 -:24";
/** Half awake: the first phrase of the tune, a bar to every note. */
const DROWSY = "3:24 1':24 4:24 2':24 | 7:24 6:36 -:36";
/** Awake (16 bars): the wing opens twice and drifts down; again from a step higher; two wide calls, climbing; and a long glide from the top. */
const FLIGHT = "3:16 1':16 4:16 | 2':24 7:12 6:12 | 4:16 2':16 6:16 | 3':24 2':12 -:12 | 5:16 3':24 -:8 | 6:12 4':24 -:12 | 5':32 4':8 3':8 | 7:24 -:24";
/** What answers it at the very end (8 bars): the calls again, falling, and home. */
const LANDING = "4':16 6:24 -:8 | 2':12 4:24 -:12 | 1':16 3:24 -:8 | 5:12 1:28 -:8";
/** The flute, a bar behind (24 bars). It gives way at the top, where the tune has the sky to itself. */
const FOLLOWING = "-:24 3:16 1':16 4:16 2':24 | 7:12 6:12 4:16 2':16 6:16 3':24 | 2':12 -:12 5:16 3':24 -:8 6:12 4':12 | -:72 3':12 2':12 | -:24 4':16 6:24 -:8 2':12 4:12 | -:24 1':16 3:24 -:8 5:12 1:12";
/** Before a flight: the two wide calls, held. */
const LOOKING_UP = "5:24 3':60 -:12 | 6:24 4':60 -:12";
/** The first sixths backwards: wings closing. */
const CLOSING = "2':24 4:48 -:24 | 1':24 3:48 -:24";
/** The bass of a breath: up through the major chord in three, down through the minor one in two. */
const LIFTS = { one: "1:14 -:2 5:14 -:2 1':14 -:2 | 6:22 -:2 3:22 -:2", two: "2:14 -:2 6:14 -:2 2':14 -:2 | 7:22 -:2 4:22 -:2", five: '5,:14 -:2 2:14 -:2 5:14 -:2 | 3:22 -:2 7,:22 -:2' };
/** The same, asleep. */
const HEAVY = '1:22 -:2 5:22 -:2 6,:22 -:2 3:22 -:2 | 2:22 -:2 6:22 -:2 7,:22 -:2 4:22 -:2';
const RISING = '5,:22 -:2 2:22 -:2 3:22 -:2 7,:22 -:2 | 2:22 -:2 3:22 -:2 4:22 -:2 6:12 -:12';

/** One tree at night (8 bars): four voices leave one note in both directions and come back the way they went, the lowest by a third deeper, through the shade. */
const NIGHT = ["5 7 2' 3' 3' 2' 7 5", '5 6 6 7 7 6 6 5', '5 5 4 5 5 4 5 5', '5 3 2 1 6, 7, 3 5'];
const BREATH_OF_ONE = [0.42, 0.74, 0.88, 1, 0.94, 0.82, 0.68, 0.38];
const chorale = (opts: { vel: number }): PartGenerator => (ctx) =>
  NIGHT.flatMap((voice, i) => voice.split(' ').map((degree, bar) => ({ inst: ctx.inst, step: bar * BAR, note: written(degree, 4), dur: BAR * 0.92, vel: opts.vel * (BREATH_OF_ONE[bar] as number) * (i === 0 ? 1.1 : 0.92) })));

export default composition({
  id: 'monarch-grove-main',
  title: 'The Trees Are Breathing',
  bpm: BPM,
  beatsPerBar: 6,
  key: 'C#',
  scale: 'lydian',
  swing: 0,
  space: { decay: 3.6, wet: 0.32, damping: 0.45 },
  stinger: 'harp',
  instruments: {
    tune: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 8, cutoff: 1500, resonance: 0.7, envAmount: 0.5, attack: 0.07, decay: 0.8, release: 0.45, glide: 0.06, gain: 0.84, pan: 0.02, reverb: 0.4, delay: 0.1 },
    air: { kind: 'flute', index: 1.4, attack: 0.08, release: 0.4, gain: 0.7, pan: 0.16, reverb: 0.55, delay: 0.12 },
    harp: { kind: 'guitar', decay: 0.8, cutoff: 4200, gain: 0.8, pan: -0.34, reverb: 0.45 },
    wings: { kind: 'flute', index: 0.5, attack: 0.012, release: 0.06, gain: 0.5, pan: 0.36, reverb: 0.5 },
    violas: { kind: 'strings', wave: 'sawtooth', voices: 2, detune: 9, cutoff: 1600, attack: 0.03, release: 0.12, gain: 0.62, pan: -0.14, reverb: 0.4, layer: 0.35 },
    cellos: { kind: 'strings', wave: 'sawtooth', voices: 3, detune: 9, cutoff: 900, attack: 3.3, release: 4.2, gain: 0.6, pan: -0.42, reverb: 0.4 },
    horns: { kind: 'brass', voices: 3, detune: 8, cutoff: 1100, attack: 3, release: 4, gain: 0.82, pan: -0.14, reverb: 0.5 },
    voices: { kind: 'choir', attack: 3.1, release: 4.2, gain: 1.5, pan: 0.16, reverb: 0.6 },
    violins: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 12, cutoff: 2400, attack: 3.3, release: 4.2, gain: 0.54, pan: 0.42, reverb: 0.6 },
    roots: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 0.8, attack: 0.05, decay: 0.3, release: 0.4, gain: 0.6 },
    down: { kind: 'kick', tone: 74, decay: 0.3, gain: 0.74, layer: 0.15 },
    up: { kind: 'tom', decay: 0.3, gain: 0.85, pan: 0.1, reverb: 0.35, layer: 0.15 },
    rustleWest: { kind: 'shaker', tone: 5600, decay: 0.05, gain: 1, pan: -0.6, reverb: 0.2, layer: 0.12 },
    rustleEast: { kind: 'shaker', tone: 7000, decay: 0.05, gain: 1, pan: 0.6, reverb: 0.2, layer: 0.12 },
  },
  sections: [
    {
      name: 'frost',
      kind: 'intro',
      bars: 8,
      intensity: 0.16,
      chords: [...ONE, ...ONE],
      parts: {
        harp: stirring([[0, 3, '6', "1'"], [2.5, 5, "1'", "2'"], [5.5, 8, "2'", "3'"]], { vel: 0.6 }),
        wings: stirring([[1.5, 4, "1'", "3'"], [4, 6, "3'", "6'"]], { vel: 0.46 }),
        cellos: [swelling('1', { late: 0, octave: 3, vel: 0.6 }), swelling('5', { late: 0, octave: 3, vel: 0.56 })],
        horns: [swelling('3', { late: 1, octave: 3, vel: 0.5 }), swelling('6', { late: 1, octave: 3, vel: 0.5 })],
        voices: [swelling('1', { late: 2, octave: 4, vel: 0.44 }), swelling('3', { late: 2, octave: 4, vel: 0.44 })],
        violins: [swelling("1'", { late: 3, octave: 4, vel: 0.44 }), swelling("3'", { late: 3, octave: 4, vel: 0.44 })],
        roots: melody('1:46 -:2 6,:46 -:2', { octave: 2, gate: 1, vel: 0.48 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.3 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.3 }),
      },
    },
    {
      name: 'wings closed',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: [...ONE, ...TWO],
      parts: {
        air: melody(CALLS, { octave: 4, gate: 0.95, vel: 0.54 }),
        harp: fluttering({ from: 70, rate: 2, late: 0, vel: 0.5, still: 0.6 }),
        wings: fluttering({ from: 77, rate: 1, late: 2, vel: 0.42, still: 0.7 }),
        cellos: [swelling('1 2', { late: 0, octave: 3, vel: 0.62 }), swelling('5 6', { late: 0, octave: 3, vel: 0.58 })],
        horns: [swelling('3 4', { late: 1, octave: 3, vel: 0.54 }), swelling('6 7', { late: 1, octave: 3, vel: 0.54 })],
        voices: [swelling('6, 6,', { late: 2, octave: 4, vel: 0.48 }), swelling('3 2', { late: 2, octave: 4, vel: 0.48 })],
        violins: [swelling("2' 3'", { late: 3, octave: 4, vel: 0.46 }), swelling("4' 6'", { late: 3, octave: 4, vel: 0.42 })],
        roots: melody('1:46 -:2 6,:46 -:2 | 2:46 -:2 7,:46 -:2', { octave: 2, gate: 1, vel: 0.54 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.36 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.36 }),
      },
    },
    {
      name: 'a shiver goes through them',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: [...ONE, ...TWO],
      parts: {
        tune: melody(DROWSY, { octave: 4, gate: 0.96, vel: 0.56 }),
        air: melody("-:96 | -:60 4:12 2':24", { octave: 4, gate: 0.95, vel: 0.5 }),
        harp: fluttering({ from: 70, rate: 2, late: 0, vel: 0.54, still: 0.25 }),
        wings: fluttering({ from: 77, rate: 1, late: 2, vel: 0.44, still: 0.4 }),
        cellos: [swelling('1 2', { late: 0, octave: 3, vel: 0.64 }), swelling('5 6', { late: 0, octave: 3, vel: 0.6 })],
        horns: [swelling('3 4', { late: 1, octave: 3, vel: 0.56 }), swelling('6 7', { late: 1, octave: 3, vel: 0.56 })],
        voices: [swelling('6, 7,', { late: 2, octave: 4, vel: 0.5 }), swelling('3 2', { late: 2, octave: 4, vel: 0.5 })],
        violins: [swelling("2' 7", { late: 3, octave: 4, vel: 0.48 }), swelling("4' 2'", { late: 3, octave: 4, vel: 0.44 })],
        roots: melody(HEAVY, { octave: 2, gate: 1, vel: 0.58 }),
        down: stroking('down', RESTING, { vel: 0.52 }),
        up: stroking('up', RESTING, { vel: 0.46 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.44, low: 0.15 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.44, low: 0.15 }),
      },
    },
    {
      name: 'the sun reaches the tree',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: [...FIVE, ...IN],
      parts: {
        tune: melody(LOOKING_UP, { octave: 4, gate: 0.96, vel: 0.56, ramp: [0.9, 1.1] }),
        air: melody("-:96 | -:24 4':72", { octave: 4, gate: 1, vel: 0.42 }),
        harp: [fluttering({ from: 70, rate: 2, late: 0, vel: 0.54, low: 0.2, until: 96 }), fluttering({ from: 70, rate: 2, late: 0, vel: 0.66, low: 0.3, start: 96, until: 180, gather: true, reach: 5 })],
        wings: [fluttering({ from: 77, rate: 1, late: 1, vel: 0.44, still: 0.1, until: 96 }), fluttering({ from: 77, rate: 1, late: 0, vel: 0.52, low: 0.3, start: 96, until: 180, gather: true })],
        cellos: [gathering('5, 2 2', { late: 0, octave: 3, vel: 0.64, attack: 3.3 }), gathering('2 6 6', { late: 0, octave: 3, vel: 0.62, attack: 3.3 })],
        horns: [gathering('7, 4 3', { late: 0.5, octave: 3, vel: 0.6, attack: 3 }), gathering('3 6 6', { late: 0.5, octave: 3, vel: 0.6, attack: 3 })],
        voices: [gathering('7, 2 2', { late: 1, octave: 4, vel: 0.54, attack: 3.1 }), gathering('2 4 3', { late: 1, octave: 4, vel: 0.54, attack: 3.1 })],
        violins: [gathering("7 2' 6", { late: 1.5, octave: 4, vel: 0.52, attack: 3.3 }), gathering("2' 4' 3'", { late: 1.5, octave: 4, vel: 0.5, attack: 3.3 })],
        roots: melody(RISING, { octave: 2, gate: 1, vel: 0.6, ramp: [0.9, 1.05] }),
        down: stroking('down', STARTING, { vel: 0.68, ramp: [0.7, 1.1] }),
        up: stroking('up', STARTING, { vel: 0.6, ramp: [0.7, 1.1] }),
        rustleWest: [rustling({ rate: 2, late: 0, vel: 0.44, until: 96 }), rustling({ rate: 1, late: 0, vel: 0.62, low: 0.3, start: 96, until: 180, gather: true })],
        rustleEast: [rustling({ rate: 2, late: 1, vel: 0.44, until: 96 }), rustling({ rate: 1, late: 0, vel: 0.62, low: 0.3, start: 96, until: 180, gather: true })],
      },
    },
    {
      name: 'the whole tree lifts',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: [...ONE, ...TWO, ...FIVE, ...ONE],
      parts: {
        tune: melody(FLIGHT, { octave: 4, gate: 0.96, vel: 0.72 }),
        air: melody(FLIGHT, { octave: 4, gate: 0.94, vel: 0.5 }),
        harp: [unfolding({ vel: 0.66 }), fluttering({ from: 70, rate: 2, late: 0, vel: 0.66, low: 0.55 })],
        wings: fluttering({ from: 77, rate: 1, late: 2, vel: 0.5, low: 0.5 }),
        violas: fluttering({ from: 56, rate: 2, late: 1, vel: 0.62, low: 0.45 }),
        cellos: [swelling('1 2 2 1', { late: 0, octave: 3, vel: 0.7 }), swelling('5 6 5 5', { late: 0, octave: 3, vel: 0.66 })],
        horns: [swelling('3 4 7 3', { late: 1, octave: 3, vel: 0.66 }), swelling("6 7 3' 6", { late: 1, octave: 3, vel: 0.66 })],
        voices: [swelling('6, 7, 3 6,', { late: 2, octave: 4, vel: 0.58 }), swelling('3 2 6 3', { late: 2, octave: 4, vel: 0.58 })],
        violins: [swelling("2' 7 3' 2'", { late: 3, octave: 4, vel: 0.56 }), swelling("4' 2' 6' 3'", { late: 3, octave: 4, vel: 0.52 })],
        roots: melody([LIFTS.one, LIFTS.two, LIFTS.five, LIFTS.one].join(' | '), { octave: 2, gate: 1, vel: 0.7 }),
        down: stroking('down', FLYING, { vel: 0.8 }),
        up: stroking('up', FLYING, { vel: 0.62 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.6, low: 0.4 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.6, low: 0.4 }),
      },
    },
    {
      name: 'a cloud over the sun',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['iii7', 'iii7', 'iii7', 'iii7', 'vi7', 'vi7', 'vi7', 'vi7'],
      parts: {
        air: melody(CLOSING, { octave: 4, gate: 0.95, vel: 0.48 }),
        harp: fluttering({ from: 60, rate: 2, late: 1, vel: 0.44, still: 0.8 }),
        cellos: [swelling('3 3', { late: 0, octave: 3, vel: 0.54 }), swelling("7 1'", { late: 0, octave: 3, vel: 0.5 })],
        voices: [swelling('7, -', { late: 2, octave: 4, vel: 0.44 }), swelling('3 -', { late: 2, octave: 4, vel: 0.44 })],
        roots: melody('3:92 -:4 | 6,:92 -:4', { octave: 2, gate: 1, vel: 0.42 }),
        rustleWest: rustling({ rate: 2, late: 0, vel: 0.3 }),
      },
    },
    {
      name: 'one tree at night',
      kind: 'bridge',
      bars: 8,
      intensity: 0.12,
      chords: ['V', 'iii7', 'II', 'I', 'vi7', 'vii7', 'iii7', 'V'],
      parts: {
        air: chorale({ vel: 0.36 }),
      },
    },
    {
      name: 'the first ray',
      kind: 'verse',
      bars: 8,
      intensity: 0.45,
      chords: [...ONE, ...TWO],
      parts: {
        tune: melody(DROWSY, { octave: 3, gate: 0.96, vel: 0.62 }),
        air: melody("-:96 | -:60 2':12 4:24", { octave: 4, gate: 0.95, vel: 0.48 }),
        harp: fluttering({ from: 70, rate: 2, late: 0, vel: 0.52, still: 0.5 }),
        wings: fluttering({ from: 77, rate: 1, late: 2, vel: 0.42, still: 0.5 }),
        cellos: [swelling('1 2', { late: 0, octave: 3, vel: 0.62 }), swelling('5 6', { late: 0, octave: 3, vel: 0.58 })],
        horns: [swelling('3 4', { late: 1, octave: 3, vel: 0.54 }), swelling('6 7', { late: 1, octave: 3, vel: 0.54 })],
        voices: [swelling('6, 7,', { late: 2, octave: 4, vel: 0.5 }), swelling('3 2', { late: 2, octave: 4, vel: 0.5 })],
        violins: [swelling("2' 7", { late: 3, octave: 4, vel: 0.5 }), swelling("4' 2'", { late: 3, octave: 4, vel: 0.46 })],
        roots: melody(HEAVY, { octave: 2, gate: 1, vel: 0.56 }),
        down: stroking('down', RESTING, { vel: 0.5 }),
        up: stroking('up', RESTING, { vel: 0.44 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.42 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.42 }),
      },
    },
    {
      name: 'every tree at once',
      kind: 'build',
      bars: 8,
      intensity: 0.72,
      chords: [...FIVE, ...IN],
      parts: {
        tune: melody(LOOKING_UP, { octave: 4, gate: 0.96, vel: 0.58, ramp: [0.9, 1.1] }),
        air: melody("5:24 3':72 | 6:24 4':72", { octave: 4, gate: 1, vel: 0.42 }),
        harp: [fluttering({ from: 70, rate: 2, late: 0, vel: 0.56, low: 0.2, until: 96 }), fluttering({ from: 70, rate: 2, late: 0, vel: 0.68, low: 0.3, start: 96, until: 180, gather: true, reach: 5 })],
        wings: [fluttering({ from: 77, rate: 1, late: 1, vel: 0.46, still: 0.1, until: 96 }), fluttering({ from: 77, rate: 1, late: 0, vel: 0.54, low: 0.3, start: 96, until: 180, gather: true })],
        violas: fluttering({ from: 56, rate: 2, late: 0, vel: 0.6, low: 0.1, start: 96, until: 180, gather: true }),
        cellos: [gathering('5, 2 2', { late: 0, octave: 3, vel: 0.66, attack: 3.3 }), gathering('2 6 6', { late: 0, octave: 3, vel: 0.64, attack: 3.3 })],
        horns: [gathering('7, 4 3', { late: 0.5, octave: 3, vel: 0.62, attack: 3 }), gathering('3 6 6', { late: 0.5, octave: 3, vel: 0.62, attack: 3 })],
        voices: [gathering('7, 2 2', { late: 1, octave: 4, vel: 0.56, attack: 3.1 }), gathering('2 4 3', { late: 1, octave: 4, vel: 0.56, attack: 3.1 })],
        violins: [gathering("7 2' 6", { late: 1.5, octave: 4, vel: 0.54, attack: 3.3 }), gathering("2' 4' 3'", { late: 1.5, octave: 4, vel: 0.52, attack: 3.3 })],
        roots: melody(RISING, { octave: 2, gate: 1, vel: 0.62, ramp: [0.9, 1.05] }),
        down: stroking('down', STARTING, { vel: 0.7, ramp: [0.7, 1.1] }),
        up: stroking('up', STARTING, { vel: 0.62, ramp: [0.7, 1.1] }),
        rustleWest: [rustling({ rate: 2, late: 0, vel: 0.46, until: 96 }), rustling({ rate: 1, late: 0, vel: 0.66, low: 0.3, start: 96, until: 180, gather: true })],
        rustleEast: [rustling({ rate: 2, late: 1, vel: 0.46, until: 96 }), rustling({ rate: 1, late: 0, vel: 0.66, low: 0.3, start: 96, until: 180, gather: true })],
      },
    },
    {
      name: 'the mountain takes off',
      kind: 'drop',
      bars: 24,
      intensity: 0.95,
      chords: [...ONE, ...TWO, ...FIVE, ...ONE, ...TWO, ...HOME],
      parts: {
        tune: melody(`${FLIGHT} | ${LANDING}`, { octave: 4, gate: 0.96, vel: 0.74 }),
        air: melody(FOLLOWING, { octave: 5, gate: 0.94, vel: 0.52 }),
        harp: [unfolding({ vel: 0.7 }), fluttering({ from: 70, rate: 2, late: 0, vel: 0.68, low: 0.55, reach: 4, until: 564 })],
        wings: fluttering({ from: 77, rate: 1, late: 2, vel: 0.52, low: 0.5, until: 552 }),
        violas: fluttering({ from: 56, rate: 2, late: 1, vel: 0.64, low: 0.45, until: 528 }),
        cellos: [swelling('1 2 2 1 2 1', { late: 0, octave: 3, vel: 0.72 }), swelling('5 6 5 5 6 5', { late: 0, octave: 3, vel: 0.68 })],
        horns: [swelling('3 4 7 3 4 6', { late: 1, octave: 3, vel: 0.66 }), swelling("6 7 3' 6 7 1'", { late: 1, octave: 3, vel: 0.66 }), swelling("1' 2' 2' 1' 2' 3'", { late: 1, octave: 3, vel: 0.6 })],
        voices: [swelling('6, 7, 3 6, 6, 1', { late: 2, octave: 4, vel: 0.6 }), swelling('3 2 6 3 2 3', { late: 2, octave: 4, vel: 0.6 })],
        violins: [swelling("2' 7 3' 2' 3' 1'", { late: 3, octave: 4, vel: 0.58 }), swelling("4' 2' 6' 4' 6' 3'", { late: 3, octave: 4, vel: 0.54 })],
        roots: melody([LIFTS.one, LIFTS.two, LIFTS.five, LIFTS.one, LIFTS.two, LIFTS.one].join(' | '), { octave: 2, gate: 1, vel: 0.72 }),
        down: stroking('down', [...FLYING, ...FLYING, ...FLYING, ...FLYING, ...FLYING, ...RESTING], { vel: 0.84 }),
        up: stroking('up', [...FLYING, ...FLYING, ...FLYING, ...FLYING, ...FLYING, ...RESTING], { vel: 0.66 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.64, low: 0.4 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.64, low: 0.4 }),
      },
    },
    {
      name: 'the wings settle',
      kind: 'outro',
      bars: 8,
      intensity: 0.25,
      chords: [...ONE, ...ONE],
      parts: {
        air: melody("-:48 3:24 1':24 | -:96", { octave: 4, gate: 0.95, vel: 0.5 }),
        harp: stirring([[0, 8, "2'", "3'"], [2.5, 5, "1'", "2'"], [5, 3, '6', "1'"], [7, 1, '3', '6']], { vel: 0.6 }),
        wings: stirring([[1.25, 6, "3'", "6'"], [3.75, 4, "1'", "3'"], [6, 2, "1'", "2'"]], { vel: 0.46 }),
        cellos: [swelling('1', { late: 0, octave: 3, vel: 0.6 }), swelling('5', { late: 0, octave: 3, vel: 0.56 })],
        horns: [swelling('3', { late: 1, octave: 3, vel: 0.5 }), swelling('6', { late: 1, octave: 3, vel: 0.5 })],
        voices: [swelling('1', { late: 2, octave: 4, vel: 0.46 }), swelling('3', { late: 2, octave: 4, vel: 0.46 })],
        violins: [swelling("1'", { late: 3, octave: 4, vel: 0.46 }), swelling("3'", { late: 3, octave: 4, vel: 0.46 })],
        roots: melody('1:46 -:2 6,:46 -:2', { octave: 2, gate: 1, vel: 0.5 }),
        rustleWest: rustling({ rate: 2, late: 1, vel: 0.34 }),
        rustleEast: rustling({ rate: 2, late: 3, vel: 0.34 }),
      },
    },
  ],
  loopFrom: 1,
});
