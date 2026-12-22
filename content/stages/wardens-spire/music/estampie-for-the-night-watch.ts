import { beat, composition, melody, once, riff } from '@prismfall/sdk';

/**
 * "Estampie for the Night Watch": the garrison dances to keep warm, D dorian at 116 BPM. It is
 * built the way the old stamping dances were: each new strain is played twice and each time runs
 * into the same refrain, which stops in the air the first time and comes home the second. A
 * recorder has the first strain over a lute, a drone and a small drum; a reed pipe takes the
 * second, higher, and the third runs in eighths; then everyone plays, the low horns hold the
 * drone, and an organ shadows the tune a fourth below, as they did before anyone thought of
 * chords. Original composition for Prismfall.
 */

/** The refrain (2 bars), open: it stops on the second note of the scale. And closed: it comes home. */
const OPEN = '5:4 4:2 3:2 4:4 2:4 | 3:2 4:2 5:4 4:4 2:4';
const CLOSED = '5:4 4:2 3:2 4:4 2:4 | 3:2 2:2 1:2 7,:2 1:8';
/** The three strains (4 bars each over i VII i VII): a long and two shorts, the stamp of the dance. */
const FIRST = '1:4 1:2 2:2 3:4 1:4 | 2:4 2:2 3:2 4:4 2:4 | 5:4 5:2 4:2 3:4 4:2 5:2 | 4:4 2:4 7,:8';
const SECOND = "5:4 5:2 6:2 7:4 5:4 | 1':4 7:2 6:2 5:4 4:4 | 5:4 3:2 4:2 5:4 1':4 | 7:4 5:4 4:8";
const THIRD = "1':2 7:2 1':2 2':2 3':4 1':4 | 2':2 1':2 7:2 6:2 5:4 7:4 | 1':2 2':2 3':2 4':2 5':4 3':4 | 4':2 3':2 2':2 1':2 7:4 5:4";
/** A strain, the refrain left open, the strain again, the refrain closed: twelve bars. */
const punctum = (strain: string): string => [strain, OPEN, strain, CLOSED].join(' | ');
const PUNCTUM_CHORDS = ['i', 'VII', 'i', 'VII', 'i', 'VII', 'i', 'VII', 'i', 'VII', 'i', 'i'];
/** Only the refrains of a punctum, for the voices that join in on them. */
const refrains = [`-:64`, OPEN, `-:64`, CLOSED].join(' | ');
/** The same line a fourth lower, note for note: the old way of thickening a tune. */
const fourthBelow = (phrase: string): string =>
  phrase
    .split('|')
    .map((bar) =>
      bar
        .trim()
        .split(/\s+/)
        .map((token) => {
          const [degree = '-', steps = '1'] = token.split(':');
          if (degree === '-') return token;
          const octaves = degree.split("'").length - degree.split(',').length;
          return `${Number(degree.replace(/[',]/g, '')) + 7 * octaves - 3}:${steps}`;
        })
        .join(' '),
    )
    .join(' | ');
/** The refrain at half speed, open and then closed (8 bars). */
const EMBERS = '5:8 4:4 3:4 | 4:8 2:8 | 3:4 4:4 5:8 | 4:8 2:8 | 5:8 4:4 3:4 | 4:8 2:8 | 3:4 2:4 1:4 7,:4 | 1:16';
/** The drum: long, short, short. */
const STAMP = 'x...x.x.x...x.x.';
/** Silence in a rhythm pattern, for so many bars. */
const still = (bars: number): string => '.'.repeat(16 * bars);
/** The ground under each chord, in the drum's rhythm, and held. */
const GROUND: Record<string, string> = { i: '1', VII: '7,' };
const stamped = (chords: readonly string[]): string => chords.map((chord) => GROUND[chord] as string).map((root) => `${root}:4 ${root}:2 ${root}:2 ${root}:4 ${root}:2 ${root}:2`).join(' | ');
const held = (chords: readonly string[]): string => chords.map((chord) => `${GROUND[chord] as string}:16`).join(' | ');

export default composition({
  id: 'wardens-spire-estampie-for-the-night-watch',
  title: 'Estampie for the Night Watch',
  bpm: 116,
  beatsPerBar: 4,
  key: 'D',
  scale: 'dorian',
  swing: 0,
  space: { decay: 3, wet: 0.3, damping: 0.5 },
  stinger: 'lute',
  instruments: {
    recorder: { kind: 'flute', index: 1.4, attack: 0.03, release: 0.1, gain: 0.667, pan: 0.15, reverb: 0.45, glide: 0.02 },
    reed: { kind: 'lead', wave: 'square', voices: 1, cutoff: 2600, resonance: 2, envAmount: 0.5, decay: 0.5, attack: 0.02, release: 0.08, gain: 0.48, pan: -0.15, reverb: 0.4, glide: 0.02 },
    organ: { kind: 'organ', voices: 2, cutoff: 3000, attack: 0.02, release: 0.12, gain: 0.4, pan: 0.25, reverb: 0.45, layer: 0.25 },
    lute: { kind: 'guitar', decay: 0.5, cutoff: 3600, gain: 0.827, pan: -0.3, reverb: 0.3 },
    harp: { kind: 'guitar', decay: 1.6, cutoff: 4200, gain: 1.055, pan: 0.2, reverb: 0.55, delay: 0.15 },
    drone: { kind: 'strings', wave: 'sawtooth', voices: 2, detune: 6, cutoff: 900, attack: 0.5, release: 1.2, gain: 0.4, reverb: 0.45 },
    horns: { kind: 'brass', voices: 3, detune: 8, cutoff: 800, attack: 0.05, release: 0.25, sustain: 0.85, gain: 0.533, reverb: 0.5, layer: 0.5 },
    ground: { kind: 'bass', wave: 'triangle', cutoff: 380, envAmount: 1.2, decay: 0.24, gain: 0.96, layer: 0.2 },
    tabor: { kind: 'tom', tone: 124, decay: 0.16, gain: 0.667, pan: -0.1, reverb: 0.35 },
    great: { kind: 'tom', tone: 58, decay: 0.45, gain: 0.827, reverb: 0.5, layer: 0.3 },
    tamb: { kind: 'shaker', tone: 7000, decay: 0.05, gain: 0.32, pan: 0.3, layer: 0.3 },
    bells: { kind: 'hat', tone: 8600, decay: 0.04, gain: 0.213, pan: -0.3, layer: 0.4 },
    clap: { kind: 'clap', gain: 0.347, reverb: 0.4, layer: 0.5 },
    spark: { kind: 'crash', tone: 5200, decay: 1.2, gain: 0.213, reverb: 0.6 },
  },
  sections: [
    {
      name: 'tuning by the brazier',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['i'],
      parts: {
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.6 }), melody('5:64', { octave: 2, gate: 1, vel: 0.52 })],
        ground: melody('1:64', { octave: 2, gate: 1, vel: 0.5 }),
        tabor: beat(STAMP, { vel: 0.6, ramp: [0.5, 1] }),
        lute: riff(STAMP + STAMP + STAMP + 'x...x.x.x.x.x.x.', [1, 5, 8, 5, 1, 5], { octave: 3, gate: 1.6, vel: 0.52, ramp: [0.6, 1] }),
      },
    },
    {
      name: 'first punctum',
      kind: 'verse',
      bars: 12,
      intensity: 0.4,
      chords: PUNCTUM_CHORDS,
      parts: {
        recorder: melody(punctum(FIRST), { octave: 4, gate: 0.85, vel: 0.56 }),
        organ: melody(refrains, { octave: 4, gate: 0.9, vel: 0.44 }),
        lute: riff(STAMP, [1, 5, 8, 5, 1, 5], { octave: 3, gate: 1.6, vel: 0.52 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        ground: melody(held(PUNCTUM_CHORDS), { octave: 2, gate: 0.9, vel: 0.56 }),
        tabor: beat(STAMP, { vel: 0.6 }),
      },
    },
    {
      name: 'second punctum',
      kind: 'verse',
      bars: 12,
      intensity: 0.52,
      chords: PUNCTUM_CHORDS,
      parts: {
        reed: melody(punctum(SECOND), { octave: 4, gate: 0.85, vel: 0.52 }),
        recorder: melody(refrains, { octave: 5, gate: 0.85, vel: 0.46 }),
        organ: melody(fourthBelow(refrains), { octave: 4, gate: 0.9, vel: 0.44 }),
        lute: riff(STAMP, [1, 5, 8, 5, 1, 5], { octave: 3, gate: 1.6, vel: 0.52 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        ground: melody(stamped(PUNCTUM_CHORDS), { octave: 2, gate: 0.8, vel: 0.62 }),
        tabor: beat(STAMP, { vel: 0.62 }),
        great: beat('x...............', { vel: 0.66 }),
        tamb: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'third punctum',
      kind: 'build',
      bars: 12,
      intensity: 0.66,
      chords: PUNCTUM_CHORDS,
      parts: {
        recorder: melody(punctum(THIRD), { octave: 4, gate: 0.85, vel: 0.54 }),
        reed: melody(punctum(THIRD), { octave: 4, gate: 0.85, vel: 0.46, ramp: [0.7, 1] }),
        organ: melody(fourthBelow(refrains), { octave: 4, gate: 0.9, vel: 0.46 }),
        lute: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 5, 1, 5, 8, 5], { octave: 3, gate: 1.4, vel: 0.5 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        ground: melody(stamped(PUNCTUM_CHORDS), { octave: 2, gate: 0.8, vel: 0.64 }),
        tabor: beat(STAMP, { vel: 0.62, ramp: [0.8, 1], fillLastBar: 'x.x.x.x.x.xxxxxx' }),
        great: beat('x.......x.......', { vel: 0.66, ramp: [0.6, 1] }),
        tamb: beat('x.xxx.xxx.xxx.xx', { vel: 0.44, ramp: [0.5, 1] }),
        bells: beat('x...x...x...x...', { vel: 0.5, ramp: [0.4, 1] }),
        clap: beat(still(4) + STAMP + STAMP + still(4) + STAMP + 'x...x.x.x.x.x.x.', { vel: 0.56 }),
      },
    },
    {
      name: 'the whole garrison',
      kind: 'drop',
      bars: 12,
      intensity: 0.88,
      chords: PUNCTUM_CHORDS,
      parts: {
        spark: once({ dur: 8, vel: 0.6 }),
        reed: melody(punctum(FIRST), { octave: 4, gate: 0.85, vel: 0.54 }),
        recorder: melody(punctum(FIRST), { octave: 5, gate: 0.85, vel: 0.5 }),
        organ: melody(fourthBelow(punctum(FIRST)), { octave: 4, gate: 0.9, vel: 0.48 }),
        horns: melody(held(PUNCTUM_CHORDS), { octave: 3, gate: 0.95, vel: 0.52 }),
        lute: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 5, 1, 5, 8, 5], { octave: 3, gate: 1.4, vel: 0.54 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        ground: melody(stamped(PUNCTUM_CHORDS), { octave: 2, gate: 0.8, vel: 0.7 }),
        tabor: beat(STAMP, { vel: 0.66 }),
        great: beat('x.......x.....x.', { vel: 0.76 }),
        tamb: beat('x.xxx.xxx.xxx.xx', { vel: 0.46 }),
        bells: beat('x...x...x...x...', { vel: 0.52 }),
        clap: beat('....x.......x...', { vel: 0.56 }),
      },
    },
    {
      name: 'the ember bed',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['i', 'i', 'VII', 'VII', 'i', 'i', 'i', 'i'],
      parts: {
        harp: [melody(EMBERS, { octave: 4, gate: 1, vel: 0.6 }), riff('x.......x.......', [1, 5, 8, 5], { octave: 2, gate: 5, vel: 0.5 })],
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.54 }), melody('5:64', { octave: 2, gate: 1, vel: 0.46 })],
        ground: melody(held(['i', 'i', 'VII', 'VII', 'i', 'i', 'i', 'i']), { octave: 2, gate: 0.95, vel: 0.52 }),
        tabor: beat('x...............................', { vel: 0.4 }),
      },
    },
    {
      name: 'until the watch changes',
      kind: 'drop',
      bars: 24,
      intensity: 0.94,
      chords: PUNCTUM_CHORDS,
      parts: {
        spark: once({ dur: 8, vel: 0.6 }),
        reed: melody(punctum(SECOND) + ' | ' + punctum(THIRD), { octave: 4, gate: 0.85, vel: 0.54 }),
        recorder: [melody(punctum(SECOND) + ' | -:192', { octave: 5, gate: 0.85, vel: 0.5 }), melody('-:192 | ' + punctum(THIRD), { octave: 4, gate: 0.85, vel: 0.54 })],
        organ: melody(fourthBelow(punctum(SECOND) + ' | ' + punctum(THIRD)), { octave: 4, gate: 0.9, vel: 0.48 }),
        horns: melody(held(PUNCTUM_CHORDS), { octave: 3, gate: 0.95, vel: 0.54 }),
        lute: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 5, 1, 5, 8, 5], { octave: 3, gate: 1.4, vel: 0.56 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        ground: melody(stamped(PUNCTUM_CHORDS), { octave: 2, gate: 0.8, vel: 0.72 }),
        tabor: beat(STAMP, { vel: 0.68, fillLastBar: 'x.x.x.x.x.xxxxxx' }),
        great: beat('x.......x.....x.', { vel: 0.78 }),
        tamb: beat('x.xxx.xxx.xxx.xx', { vel: 0.48 }),
        bells: beat('x...x...x...x...', { vel: 0.54 }),
        clap: beat('....x.......x...', { vel: 0.58 }),
      },
    },
    {
      name: 'back to the wall',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['i', 'VII', 'i', 'i'],
      parts: {
        recorder: melody(OPEN + ' | ' + CLOSED, { octave: 4, gate: 0.85, vel: 0.56, ramp: [1, 0.8] }),
        organ: melody(fourthBelow(OPEN + ' | ' + CLOSED), { octave: 4, gate: 0.9, vel: 0.42 }),
        lute: riff(STAMP, [1, 5, 8, 5, 1, 5], { octave: 3, gate: 1.6, vel: 0.52, ramp: [1, 0.7] }),
        ground: melody(held(['i', 'VII', 'i', 'i']), { octave: 2, gate: 0.95, vel: 0.54 }),
        drone: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        tabor: beat(STAMP, { vel: 0.54, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
