import { beat, composition, hold, melody, once, type PartGenerator } from '@prismfall/sdk';

/**
 * "What the Dark Says Back": a canon with a cave, C Phrygian at 86 BPM. A voice close by sings a
 * phrase of six beats and stops on a question, a note its own chord does not have; the cave says
 * the same phrase back, later, lower, darker and from the other side, and under every answer the
 * ground slides up a step (the flat second), where that last note is at home. The echo comes back
 * sooner each time: after eight beats, after six, closer and closer through the build, and in the
 * drop after four, so that the two overlap, and the water drops, which are in canon too and have
 * fallen unevenly until now, close up into one rhythm. Then the voice calls and nothing answers.
 * When the answers return they have a throat of their own and a note or two are not what was sung:
 * something is thinking about them. At the end the cave speaks first, the ground comes down a step
 * instead of up, and the near voice follows in the cave's words, which for the first time let every
 * phrase end at home; a small bell in the roof joins as the third voice. Original composition for
 * Prismfall.
 */

/** Every phrase lasts six beats, over bars of four. */
const PHRASE = 24;
/** The tune: four questions. Three move by a fourth first and hold their last note to listen; the third goes higher, in even steps. */
export const CALLS = ["5:6 1':2 7:4 4:12", "5:6 1':2 2':4 6:12", "1':4 4':4 3':4 4':4 2':8", "1':6 5:2 4:4 3:12"] as const;
/** What the cave makes of them: the same words with a note or two of its own. */
export const THOUGHTS = ["5:6 1':2 7:4 3:12", "5:6 1':2 2':4 1':12", "1':4 4':4 5':4 4':4 3':8", "1':6 5:2 2:4 1:12"] as const;
/** The tune where the echo overlaps it: a held note gives way before the answer can rub against it. */
export const OVERLAPPED = ["5:6 1':2 7:4 4:12", "5:6 1':2 2':4 6:4 4:8", "1':4 4':4 3':4 4':2 2':2 7:8", "1':6 5:2 4:4 3:12"] as const;
/** The same the second time round, with something to say while the cave answers. */
export const ANSWERING = ["5:6 1':2 7:4 4:4 5:4 3:4", "5:6 1':2 2':4 6:4 4:4 5:4", "1':4 4':4 3':4 4':2 2':2 7:4 1':4", "1':6 5:2 4:4 3:4 5:8"] as const;
/** What is left of an echo by the time the roof returns it: two notes from near the end. */
export const LAST_WORDS = ['-:8 7:4 4:12', "-:8 2':4 6:12", "-:8 3':4 4':12", '-:8 4:4 3:12'] as const;
/** Six drops in two bars, each always from the same place in the roof. */
export const DROPS = '1:3 5,:7 3:9 5,:3 7,:7 4,:3';
/** The same drops once the cave is thinking: the last two have changed places. */
export const DROPS_CHANGED = '1:3 5,:7 3:9 5,:3 4,:7 7,:3';

/** Phrases one after another, a new one every `every` steps, with silence for what is left. */
export const spaced = (phrases: readonly string[], every: number): string => phrases.map((p) => (every > PHRASE ? `${p} -:${every - PHRASE}` : p)).join(' | ');

/** The canon: the same part again, `steps` later. An answer that would only begin after the section is not given. */
const later = (steps: number, part: PartGenerator): PartGenerator => (ctx) =>
  part(ctx)
    .map((e) => ({ ...e, step: e.step + steps }))
    .filter((e) => e.step < ctx.bars * ctx.beatsPerBar * 4);

/** Water drops ring like a bubble closing: an all but silent note a third below starts each one, and it snaps up to its pitch. */
const drops = (line: string, octave: number, vel: number): PartGenerator => (ctx) =>
  melody(line, { octave, vel })(ctx).flatMap((e) => [
    { ...e, note: e.note - 4, dur: 0.1, vel: 0.02 },
    { ...e, step: e.step + 0.1, dur: 0.15 },
  ]);

const near = (line: string, vel = 0.56): PartGenerator => melody(line, { octave: 4, gate: 0.95, vel });
const cave = (line: string, vel = 0.54): PartGenerator => melody(line, { octave: 3, gate: 1, vel });
const throat = (line: string, vel = 0.54): PartGenerator => melody(line, { octave: 3, gate: 0.95, vel });

/**
 * The chords are what hangs in the air above the ground, not the ground itself: under most answers
 * it is Bb, Eb and F, which the ground's flat second turns into a wide Db major. They leave out
 * whatever would rub against the tune, so its questions are open without being harsh.
 */
const UP = ['i7', 'viisus4', 'vii', 'viisus4', 'VIsus2', 'viisus2', 'viisus4', 'i7'];
/** When the cave speaks first the ground comes down again. */
const DOWN = ['viisus4', 'i7', 'viisus4', 'i7', 'viisus2', 'VI7', 'viisus4', 'III'];
/** The last time home, by way of Ab and Eb major. */
const HOME = ['viisus4', 'i7', 'viisus4', 'VIsus2', 'viisus4', 'III', 'viisus4', 'III'];

export default composition({
  id: 'echo-hollow-main',
  title: 'What the Dark Says Back',
  bpm: 86,
  beatsPerBar: 4,
  key: 'C',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 7, wet: 0.5, damping: 0.55 },
  stinger: 'roof',
  instruments: {
    near: { kind: 'flute', index: 1.1, attack: 0.07, release: 0.3, glide: 0.05, gain: 0.78, pan: -0.22, reverb: 0.3, delay: 0.06 },
    cave: { kind: 'lead', wave: 'triangle', voices: 2, detune: 9, cutoff: 760, resonance: 0.6, envAmount: 0.4, attack: 0.16, decay: 1.6, release: 1.3, glide: 0.1, gain: 0.72, pan: 0.45, reverb: 1.3, delay: 0.35 },
    throat: { kind: 'choir', attack: 0.3, release: 1.4, gain: 0.95, pan: 0.35, reverb: 1.1, delay: 0.2 },
    roof: { kind: 'bell', ratio: 3.5, index: 1, decay: 2.8, gain: 0.46, pan: 0.12, reverb: 0.9, delay: 0.4, layer: 0.35 },
    drip: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 5200, resonance: 0.5, envAmount: 0, attack: 0.002, decay: 0.1, release: 0.34, glide: 0.045, gain: 0.8, pan: -0.5, reverb: 0.55, delay: 0.2 },
    farDrip: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 3000, resonance: 0.5, envAmount: 0, attack: 0.004, decay: 0.1, release: 0.42, glide: 0.05, gain: 0.84, pan: 0.6, reverb: 1.2, delay: 0.3 },
    glow: { kind: 'organ', voices: 1, cutoff: 6000, attack: 1.2, release: 2.4, gain: 0.22, pan: 0.1, reverb: 0.9, layer: 0.25 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 11, cutoff: 600, attack: 1.4, release: 3.2, gain: 0.4, reverb: 0.55, duck: 0.15 },
    ground: { kind: 'lead', wave: 'triangle', voices: 2, detune: 0, cutoff: 280, resonance: 0.5, envAmount: 0.6, attack: 0.03, decay: 0.5, release: 0.4, glide: 0.32, gain: 0.65, duck: 0.15 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.59, layer: 0.35, duck: 0.15 },
    pulse: { kind: 'kick', tone: 62, decay: 0.42, gain: 0.58 },
    stone: { kind: 'snare', tone: 92, decay: 0.3, gain: 0.46, pan: 0.15, reverb: 0.95, layer: 0.2 },
    lake: { kind: 'shaker', tone: 1500, decay: 1.7, gain: 0.95, pan: -0.3, reverb: 0.7 },
    spray: { kind: 'shaker', tone: 5600, decay: 0.05, gain: 0.7, pan: -0.35, reverb: 0.35 },
    breath: { kind: 'riser', gain: 0.45, reverb: 0.9 },
  },
  sections: [
    {
      name: 'the lamp goes out',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['i7', 'i7', 'viisus4', 'viisus4'],
      parts: {
        // Six drops close by, and the same six from somewhere across the water.
        drip: drops(`${DROPS} -:32`, 6, 0.5),
        spray: beat('x..x......x.....|...x..x......x..|................|................', { vel: 0.5 }),
        farDrip: later(32, drops(`${DROPS} -:32`, 5, 0.48)),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        ground: melody('1:22 1:10 | 2:32', { octave: 2, gate: 0.98, vel: 0.56 }),
        lake: beat('x...............................|........o.......................', { vel: 0.5 }),
      },
    },
    {
      name: 'a voice, and the same voice',
      kind: 'verse',
      bars: 8,
      intensity: 0.3,
      chords: ['i7', 'i7', 'viisus4', 'viisus4', 'vii', 'vii', 'viisus4', 'viisus4'],
      parts: {
        near: near(spaced(CALLS.slice(0, 2), 64)),
        cave: later(32, cave(spaced(CALLS.slice(0, 2), 64))),
        drip: drops(`${DROPS} -:32`, 6, 0.48),
        spray: beat('x..x......x.....|...x..x......x..|................|................', { vel: 0.46 }),
        farDrip: later(32, drops(`${DROPS} -:32`, 5, 0.46)),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        ground: melody('1:22 1:10 | 2:22 2:10', { octave: 2, gate: 0.98, vel: 0.6 }),
        pulse: beat('x...............................|x.........o.....................', { vel: 0.62 }),
        stone: beat('................................|........................o.......', { vel: 0.7 }),
        lake: beat('................|........x.......|................|....o...........', { vel: 0.46 }),
      },
    },
    {
      name: 'it knows the words',
      kind: 'verse',
      bars: 12,
      intensity: 0.46,
      chords: ['i7', 'i7', 'IIadd9', 'vii', 'vii', 'IIadd9', 'VI7', 'VIsus2', 'vii7', 'viisus2', 'viisus2', 'i7'],
      parts: {
        near: near(spaced(CALLS, 48)),
        cave: later(24, cave(spaced(CALLS, 48))),
        drip: drops(`${DROPS} -:16`, 6, 0.48),
        spray: beat('x..x..o...x...o.|...x..x...o..x..|....o...o.o...o.', { vel: 0.5 }),
        farDrip: later(24, drops(`${DROPS} -:16`, 5, 0.46)),
        glow: [melody('-:8 5:40 | -:8 4:40 | -:8 3:40 | -:8 5:40', { octave: 5, vel: 0.4 }), melody('-:28 1:20 | -:28 3:20 | -:28 1:20 | -:28 7,:20', { octave: 6, vel: 0.36 })],
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        ground: melody('1:22 1:10 2:16 | 1:22 1:10 2:16 | 6,:22 6,:10 7,:16 | 7,:22 7,:10 1:16', { octave: 2, gate: 0.98, vel: 0.62 }),
        bass: melody('1:10 5,:6 1:16 2:16 | 1:10 5,:6 1:16 2:16 | 6,:10 3,:6 6,:16 7,:16 | 7,:10 4,:6 7,:16 1:16', { octave: 3, gate: 0.7, vel: 0.46 }),
        pulse: beat('x...............|x.........o.....|x...............', { vel: 0.68 }),
        stone: beat('................|........x.......|........o.......', { vel: 0.66 }),
        lake: beat('........x.......|................|....o...........', { vel: 0.44 }),
      },
    },
    {
      name: 'closer',
      kind: 'build',
      bars: 4,
      intensity: 0.62,
      chords: ['ivsus2', 'III', 'i7', 'II9'],
      parts: {
        // The echo is three beats behind, then two, then one, while the calls get shorter and climb.
        near: melody("5:6 1':2 7:4 -:12 | 5:6 1':2 -:8 | 5:2 1':2 -:4 7:2 3':2 -:4 1':2 4':2 -:4", { octave: 4, gate: 0.95, vel: 0.58, ramp: [0.9, 1.08] }),
        cave: melody("-:12 5:6 1':2 7:4 | -:8 5:6 1':2 | -:4 5:2 1':2 -:4 7:2 3':2 -:4 1':2 4':2", { octave: 3, gate: 1, vel: 0.58, ramp: [0.9, 1.1] }),
        drip: drops('1:3 5,:3 3:6 -:12 | 1:3 5,:5 -:8 | 7,:4 -:4 1:4 -:4 3:4 -:4', 6, 0.5),
        farDrip: drops('-:12 1:3 5,:3 3:6 | -:8 1:3 5,:5 | -:4 7,:4 -:4 1:4 -:4 3:4', 5, 0.52),
        glow: melody('1:16 | 3:16 | 4:16 | 5:16', { octave: 5, gate: 1.05, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        ground: melody("4:10 4:6 | 6:10 6:6 | 1':10 1':6 | 2':10 2':6", { octave: 2, gate: 0.98, vel: 0.6 }),
        bass: melody('4,:8 4,:8 | 6,:8 6,:8 | 1:4 1:4 1:4 1:4 | 2:4 2:4 2:2 2:2 2:2 2:2', { octave: 3, gate: 0.7, vel: 0.54, ramp: [0.8, 1.05] }),
        pulse: beat('x.......x.......|x.......x.......|x...x...x...x...|x...x...x.x.x.x.', { vel: 0.72, ramp: [0.7, 1] }),
        stone: beat('................|........o.......|........x.......|........x...x...', { vel: 0.7 }),
        spray: beat('o.x.o.x.o.x.o.x.', { vel: 0.6, ramp: [0.6, 1], fillLastBar: 'oxoxoxoxoxxxxxxx' }),
        breath: once({ dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'the whole hall sings',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: UP,
      parts: {
        near: near(spaced([...OVERLAPPED, ...ANSWERING], 32), 0.6),
        cave: later(16, cave(spaced(CALLS, 32), 0.6)),
        roof: later(32, melody(`-:128 | ${spaced(LAST_WORDS, 32)}`, { octave: 5, vel: 0.5 })),
        drip: drops(DROPS, 6, 0.54),
        farDrip: later(16, drops(DROPS, 5, 0.54)),
        glow: melody('5:32 | 4:32 | 3:16 4:16 | 4:16 5:16', { octave: 5, gate: 1.05, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.46 }),
        ground: melody('1:10 1:6 | 2:10 2:6 | 1:10 1:6 | 2:16 | 6,:10 6,:6 | 7,:10 7,:6 | 7,:10 7,:6 | 1:16', { octave: 2, gate: 0.98, vel: 0.64 }),
        bass: melody('1:6 1:4 5,:6 | 2:6 2:4 6,:6 | 1:6 1:4 5,:3 7,:3 | 2:6 2:4 7,:6 | 6,:6 6,:4 3,:6 | 7,:6 7,:4 4,:6 | 7,:6 7,:4 2:3 7,:3 | 1:6 1:4 7,:6', { octave: 3, gate: 0.8, vel: 0.62 }),
        pulse: beat('X.........x.....|x.....o...x.....', { vel: 0.84 }),
        // A slab and a wave as the light comes back from the walls, then the slow beat.
        stone: [once({ dur: 1, vel: 0.9 }), beat('........X.......|........x.....o.', { vel: 0.8 })],
        lake: [once({ dur: 1, vel: 0.95 }), beat('....x...........................', { vel: 0.5 })],
        spray: beat('o.ox.ox.o.xo.x.o|o.ox..x.o.xo.xo.', { vel: 0.64 }),
      },
    },
    {
      name: 'nothing answers',
      kind: 'break',
      bars: 4,
      intensity: 0.16,
      chords: ['VIsus2', 'VIsus2', 'viisus4', 'viisus4'],
      parts: {
        near: near(`-:16 ${CALLS[1]} -:24`),
        drip: drops('-:44 1:20', 6, 0.46),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.46, every: 2 }),
        ground: melody('6,:32 | -:32', { octave: 2, gate: 0.9, vel: 0.5 }),
        lake: beat('........x.......................|................o...............', { vel: 0.5 }),
      },
    },
    {
      name: 'something is thinking about it',
      kind: 'bridge',
      bars: 12,
      intensity: 0.42,
      chords: ['i7', 'i7', 'III', 'vii', 'vii', 'VI7', 'VI7', 'VIsus2', 'ivsus2', 'viisus2', 'viisus2', 'VI'],
      parts: {
        near: near(spaced(CALLS, 48)),
        cave: later(24, cave(spaced(THOUGHTS, 48))),
        throat: later(24, throat(spaced(THOUGHTS, 48))),
        drip: drops(`${DROPS} -:16`, 6, 0.46),
        spray: beat('x..x......x.....|...x..x......x..|................', { vel: 0.46 }),
        farDrip: later(24, drops(`${DROPS_CHANGED} -:16`, 5, 0.46)),
        glow: [melody('-:8 5:40 | -:8 5:40 | -:8 3:40 | -:8 4:40', { octave: 5, vel: 0.4 }), melody('-:32 7,:16 | -:32 1:16 | -:32 1:16 | -:32 1:16', { octave: 6, vel: 0.36 })],
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        ground: melody('1:22 1:10 3:16 | 1:22 1:10 6,:16 | 6,:22 6,:10 4,:16 | 7,:22 7,:10 2:16', { octave: 2, gate: 0.98, vel: 0.62 }),
        pulse: beat('x...............|................|x...............', { vel: 0.64 }),
        stone: beat('................|........x.......|................', { vel: 0.6 }),
        lake: beat('........x.......|................|....o...........', { vel: 0.44 }),
      },
    },
    {
      name: 'the cave draws breath',
      kind: 'build',
      bars: 4,
      intensity: 0.66,
      chords: ['III', 'VI', 'VI7', 'viisus2'],
      parts: {
        // How its four answers ended, one after another: the notes that are its own.
        cave: melody("7:4 3:12 | 2':4 1':12 | 5':4 4':4 3':8 | 2':4 1':12", { octave: 3, gate: 1, vel: 0.6, ramp: [0.9, 1.1] }),
        throat: melody("7:4 3:12 | 2':4 1':12 | 5':4 4':4 3':8 | 2':4 1':12", { octave: 3, gate: 1, vel: 0.56, ramp: [0.9, 1.15] }),
        farDrip: drops('1:3 5,:3 3:4 5,:3 7,:3 | 1:3 5,:3 3:4 5,:3 4,:3', 5, 0.52),
        drip: later(16, drops('1:3 5,:3 3:4 5,:3 7,:3 | 1:3 5,:3 3:4 5,:3 4,:3', 6, 0.48)),
        glow: melody('3:16 | 4:16 | 5:16 | 7:16', { octave: 5, gate: 1.05, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        ground: melody('3:10 3:6 | 4:10 4:6 | 6:10 6:6 | 7:10 7:6', { octave: 2, gate: 0.98, vel: 0.62 }),
        bass: melody('3,:8 3,:8 | 4,:8 4,:8 | 6,:4 6,:4 6,:4 6,:4 | 7,:4 7,:4 7,:2 7,:2 7,:2 7,:2', { octave: 3, gate: 0.7, vel: 0.56, ramp: [0.8, 1.05] }),
        pulse: beat('x.......x.......|x.......x.......|x...x...x...x...|x...x...x.x.x.x.', { vel: 0.76, ramp: [0.7, 1] }),
        stone: beat('........o.......|........o.......|........x.......|........x...x...', { vel: 0.72 }),
        spray: beat('o.x.o.x.o.x.o.x.', { vel: 0.6, ramp: [0.6, 1], fillLastBar: 'oxoxoxoxoxxxxxxx' }),
        breath: once({ dur: 64, vel: 0.66 }),
      },
    },
    {
      name: 'the dark speaks first',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: [...DOWN, ...HOME],
      parts: {
        cave: cave(spaced(THOUGHTS, 32), 0.64),
        throat: throat(spaced(THOUGHTS, 32), 0.6),
        near: later(16, near(spaced(THOUGHTS, 32), 0.62)),
        roof: later(32, melody(`-:128 | ${spaced(THOUGHTS, 32)}`, { octave: 5, vel: 0.52 })),
        farDrip: drops(`${DROPS} | ${DROPS} | ${DROPS_CHANGED} | ${DROPS}`, 5, 0.54),
        drip: later(16, drops(`${DROPS} | ${DROPS} | ${DROPS_CHANGED} | ${DROPS}`, 6, 0.54)),
        glow: melody('4:16 5:16 | 4:16 3:16 | 4:16 5:16 | 4:16 3:16', { octave: 5, gate: 1.05, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.48 }),
        ground: melody('2:10 2:6 | 1:16 | 2:10 2:6 | 1:10 1:6 | 7,:10 7,:6 | 6,:16 | 2:10 2:6 | 1:16 | 2:10 2:6 | 1:16 | 2:10 2:6 | 6,:10 6,:6 | 7,:16 | 3:10 3:6 | 2:10 2:6 | 1:16', { octave: 2, gate: 0.98, vel: 0.66 }),
        bass: melody('2:6 2:4 6,:6 | 1:6 1:4 5,:3 1:3 | 2:6 2:4 6,:6 | 1:6 1:4 7,:6 | 7,:6 7,:4 4,:6 | 6,:6 6,:4 3,:6 | 2:6 2:4 6,:3 7,:3 | 1:6 1:4 5,:6 | 2:6 2:4 6,:6 | 1:6 1:4 5,:3 1:3 | 2:6 2:4 6,:6 | 6,:6 6,:4 3,:6 | 7,:6 7,:4 4,:6 | 3,:6 3,:4 5,:3 7,:3 | 2:6 2:4 6,:6 | 1:6 1:4 5,:6', { octave: 3, gate: 0.8, vel: 0.64 }),
        pulse: beat('X.........x.....|x..x......x.....', { vel: 0.86 }),
        stone: [once({ dur: 1, vel: 0.95 }), beat('........X.......|........X....o..', { vel: 0.84 })],
        lake: [once({ dur: 1, vel: 1 }), beat('....x...........................', { vel: 0.52 })],
        spray: beat('o.ox.ox.o.xo.x.o|o.ox..x.o.xo.xo.', { vel: 0.68 }),
      },
    },
    {
      name: 'it keeps the last word',
      kind: 'outro',
      bars: 4,
      intensity: 0.24,
      chords: ['i7', 'viisus4', 'i7', 'i7'],
      parts: {
        // The last answer once more, at half the speed.
        cave: cave("1':12 5:4 2:8 1:24 -:16"),
        throat: throat("1':12 5:4 2:8 1:24 -:16", 0.5),
        farDrip: drops(`${DROPS} -:32`, 5, 0.48),
        drip: later(32, drops(`${DROPS} -:32`, 6, 0.46)),
        spray: beat('................|................|x..x......x.....|...x..x......x..', { vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        ground: melody('1:10 1:6 | 2:10 2:6 | 1:32', { octave: 2, gate: 0.98, vel: 0.56 }),
        pulse: beat('x...............................', { vel: 0.66 }),
        lake: beat('........x.......|................|....o...........|................', { vel: 0.46 }),
      },
    },
  ],
  loopFrom: 1,
});
