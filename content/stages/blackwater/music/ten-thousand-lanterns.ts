import { arp, beat, composition, hold, melody, once } from '@prismfall/sdk';

/**
 * "Ten Thousand Lanterns": a school of lanternfish moves as one animal, F dorian at 132 BPM. A
 * glass mallet plays a line that never stops, sixteen notes to the bar, running up the scale and
 * doubling back the way a school turns; at first only a bar of it at a time passes through the
 * dark, then it is unbroken, a second school joins a third below, and a slow voice sings one long
 * tune through the middle of it all. A soft kick on every beat and a bass that leaps its octave
 * keep it swimming; the second strain climbs to the brighter chords before the last pass.
 * Original composition for Prismfall.
 */

/** One bar of the run: sixteen scale degrees (8 is the octave, 0 the step below the keynote). */
type Bar = readonly number[];
const say = (bars: readonly Bar[], shift = 0): string => bars.map((bar) => bar.map((degree) => `${degree + shift}:1`).join(' ')).join(' | ');
const REST = '-:16';

/** The run (8 bars: i i IV IV i i VII v): a wave up and back in each half bar, the second always reaching further. */
const RUN: readonly Bar[] = [
  [5, 6, 7, 8, 7, 6, 5, 3, 5, 6, 7, 8, 9, 10, 9, 8],
  [7, 6, 5, 3, 1, 3, 5, 6, 7, 8, 7, 6, 5, 6, 7, 8],
  [6, 7, 8, 9, 8, 7, 6, 4, 6, 7, 8, 9, 10, 11, 10, 9],
  [8, 7, 6, 4, 2, 4, 6, 7, 8, 9, 8, 7, 6, 7, 8, 9],
  [10, 9, 8, 7, 5, 7, 8, 9, 10, 11, 12, 11, 10, 9, 8, 7],
  [5, 3, 1, 3, 5, 7, 8, 10, 12, 10, 8, 7, 5, 6, 7, 8],
  [9, 8, 7, 5, 4, 5, 7, 8, 9, 11, 9, 8, 7, 8, 9, 11],
  [12, 11, 9, 7, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0],
];
const RUN_CHORDS = ['i9', 'i9', 'IV', 'IV', 'i9', 'i9', 'VII', 'v7'];
/** The second strain (8 bars: III III VII VII IV IV v v), up among the brighter chords. */
const SHOAL: readonly Bar[] = [
  [7, 8, 9, 10, 9, 8, 7, 5, 7, 8, 9, 10, 11, 12, 11, 10],
  [12, 10, 8, 7, 5, 7, 8, 10, 12, 14, 12, 10, 8, 10, 12, 14],
  [11, 9, 7, 9, 11, 13, 11, 9, 7, 9, 11, 13, 14, 13, 11, 9],
  [11, 10, 9, 8, 7, 8, 9, 10, 11, 13, 11, 9, 7, 9, 11, 13],
  [13, 11, 8, 6, 4, 6, 8, 11, 13, 12, 11, 10, 9, 8, 6, 4],
  [6, 8, 11, 8, 6, 8, 11, 13, 11, 8, 6, 4, 6, 8, 11, 13],
  [12, 11, 9, 7, 5, 7, 9, 11, 12, 14, 12, 11, 9, 11, 12, 14],
  [12, 11, 9, 7, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0],
];
const SHOAL_CHORDS = ['III', 'III', 'VII', 'VII', 'IV', 'IV', 'v7', 'v7'];
/** The turn (8 bars: VII VII v v twice): bars of both strains that fit the two chords. */
const pick = (bars: readonly Bar[], i: number): Bar => bars[i] as Bar;
const TURN: readonly Bar[] = [pick(RUN, 6), pick(SHOAL, 2), pick(RUN, 7), pick(SHOAL, 6), pick(RUN, 6), pick(SHOAL, 3), pick(SHOAL, 6), pick(RUN, 7)];
const TURN_CHORDS = ['VII', 'VII', 'v7', 'v7', 'VII', 'VII', 'v7', 'v7'];
/** The run with every second bar left dark: a school passing, and then nothing. */
const PASSING = [0, 2, 4, 6].map((i) => `${say([pick(RUN, i)])} | ${i === 6 ? say([pick(RUN, 7)]) : REST}`).join(' | ');
/** The slow voice (8 bars over each strain). */
const SONG = "1:12 3:4 | 5:16 | 6:12 4:4 | 1':16 | 7:12 5:4 | 3:16 | 2:8 4:8 | 5:12 7:4";
const SONG_ABOVE = "3:12 5:4 | 7:16 | 2':12 7:4 | 4:16 | 6:12 1':4 | 4':16 | 2':8 7:8 | 5:16";
/** The bass, written out: three pushes on the root, and a leap to its octave on the way out of the bar. */
const ROOT: Record<string, string> = { i9: '1', III: '3', IV: '4', v7: '5,', VII: '7,' };
const leaping = (chords: readonly string[]): string => chords.map((chord) => ROOT[chord] as string).map((root) => `${root}:3 ${root}:3 ${root}:4 ${root}:2 ${root}':2 ${root}:2`).join(' | ');
const held = (chords: readonly string[]): string => chords.map((chord) => `${ROOT[chord] as string}:16`).join(' | ');
/** The lowest voice holds the same roots, every one above the keynote, where a sine can still be heard. */
const deep = (chords: readonly string[]): string => chords.map((chord) => `${(ROOT[chord] as string).replace(',', '')}:16`).join(' | ');

export default composition({
  id: 'blackwater-ten-thousand-lanterns',
  title: 'Ten Thousand Lanterns',
  bpm: 132,
  beatsPerBar: 4,
  key: 'F',
  scale: 'dorian',
  swing: 0,
  space: { decay: 4.6, wet: 0.36, damping: 0.5 },
  stinger: 'school',
  instruments: {
    school: { kind: 'mallet', ratio: 4, index: 1.1, decay: 0.3, gain: 0.461, pan: -0.2, reverb: 0.45, delay: 0.3 },
    second: { kind: 'pluck', wave: 'triangle', cutoff: 1400, resonance: 1.5, envAmount: 2, decay: 0.16, gain: 0.395, pan: 0.25, reverb: 0.4, delay: 0.2, layer: 0.4 },
    song: { kind: 'lead', wave: 'triangle', voices: 2, detune: 9, cutoff: 1600, envAmount: 0.3, attack: 0.1, decay: 2, release: 0.6, gain: 0.57, pan: 0.05, reverb: 0.6, delay: 0.25, glide: 0.08 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 14, cutoff: 900, attack: 1.6, release: 3, gain: 0.219, reverb: 0.7, duck: 0.3 },
    choir: { kind: 'choir', attack: 1.4, release: 2.6, gain: 0.175, reverb: 0.85, layer: 0.5 },
    glint: { kind: 'bell', ratio: 5.6, index: 0.7, decay: 1.6, gain: 0.11, pan: 0.35, reverb: 0.85, delay: 0.4, layer: 0.3 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 420, envAmount: 1.6, decay: 0.16, gain: 0.68, duck: 0.3 },
    sub: { kind: 'sub', attack: 0.04, release: 0.4, gain: 0.439, duck: 0.3 },
    kick: { kind: 'kick', tone: 72, decay: 0.26, gain: 0.724 },
    rim: { kind: 'perc', gain: 0.263, pan: 0.2, reverb: 0.4, delay: 0.2 },
    hat: { kind: 'hat', tone: 7800, decay: 0.035, gain: 0.219, pan: 0.3, layer: 0.3 },
    krill: { kind: 'shaker', tone: 6000, decay: 0.04, gain: 0.241, pan: -0.3 },
    clap: { kind: 'clap', gain: 0.219, reverb: 0.6, layer: 0.5 },
    riser: { kind: 'riser', gain: 0.285, reverb: 0.8 },
    impact: { kind: 'impact', gain: 0.439, reverb: 0.9 },
  },
  sections: [
    {
      name: 'one light',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: ['i9'],
      parts: {
        school: melody(`5:4 -:12 | ${REST} | 5:2 6:2 7:2 8:2 -:8 | ${REST} | 5:2 6:2 7:2 8:2 7:2 6:2 5:2 3:2 | ${REST} | ${say([pick(RUN, 0)])} | ${REST}`, { octave: 4, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 4 }),
        sub: melody('-:64 | 1:64', { octave: 1, gate: 1, vel: 0.46 }),
        krill: beat('..x...x...x...x.', { vel: 0.4, ramp: [0.2, 1] }),
      },
    },
    {
      name: 'one school',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: RUN_CHORDS,
      parts: {
        school: melody(PASSING, { octave: 4, vel: 0.52 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(held(RUN_CHORDS), { octave: 2, gate: 0.9, vel: 0.6 }),
        sub: melody(deep(RUN_CHORDS), { octave: 1, gate: 0.95, vel: 0.5 }),
        rim: beat('....x.......x..x', { vel: 0.5 }),
        krill: beat('x.x.x.x.x.x.x.x.', { vel: 0.44 }),
        glint: arp({ rate: 8, octave: 5, span: 1, order: 'random', vel: 0.34, gate: 0.5 }),
      },
    },
    {
      name: 'two schools',
      kind: 'verse',
      bars: 16,
      intensity: 0.52,
      chords: RUN_CHORDS,
      parts: {
        school: melody(say(RUN), { octave: 4, vel: 0.5 }),
        song: melody(SONG, { octave: 3, gate: 0.95, vel: 0.54 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(leaping(RUN_CHORDS), { octave: 2, gate: 0.8, vel: 0.62 }),
        sub: melody(deep(RUN_CHORDS), { octave: 1, gate: 0.95, vel: 0.5 }),
        kick: beat('x...x...x...x...', { vel: 0.64 }),
        rim: beat('....x.......x..x', { vel: 0.5 }),
        hat: beat('..x...x...x...x.', { vel: 0.5 }),
        krill: beat('x.x.x.x.x.x.x.x.', { vel: 0.44 }),
      },
    },
    {
      name: 'they turn as one',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: TURN_CHORDS,
      parts: {
        school: melody(say(TURN), { octave: 4, vel: 0.5, ramp: [0.8, 1] }),
        second: melody(say(TURN, -2), { octave: 4, vel: 0.44, ramp: [0.5, 1] }),
        song: melody("2:16 | 4:16 | 5:16 | 7:16 | 2':16 | 4':16 | 5':8 7':8 | 2'':16", { octave: 3, gate: 1, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(leaping(TURN_CHORDS), { octave: 2, gate: 0.8, vel: 0.62 }),
        sub: melody(deep(TURN_CHORDS), { octave: 1, gate: 0.95, vel: 0.5 }),
        kick: beat('x...x...x...x...', { vel: 0.66, ramp: [0.7, 1] }),
        clap: beat('....x.......x...', { vel: 0.5, ramp: [0.4, 1], fillLastBar: '....x...x.x.xxxx' }),
        hat: beat('..x...x...x...x.', { vel: 0.5 }),
        krill: beat('xxxxxxxxxxxxxxxx', { vel: 0.4, ramp: [0.4, 1] }),
        riser: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'ten thousand lanterns',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: RUN_CHORDS,
      parts: {
        impact: once({ dur: 8, vel: 0.56 }),
        school: melody(say(RUN), { octave: 4, vel: 0.52 }),
        second: melody(say(RUN, -2), { octave: 4, vel: 0.46 }),
        song: melody(SONG, { octave: 3, gate: 0.95, vel: 0.58 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        glint: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 0.6 }),
        bass: melody(leaping(RUN_CHORDS), { octave: 2, gate: 0.8, vel: 0.68 }),
        sub: melody(deep(RUN_CHORDS), { octave: 1, gate: 0.95, vel: 0.54 }),
        kick: beat('x...x...x...x...', { vel: 0.76 }),
        clap: beat('....x.......x...', { vel: 0.56 }),
        rim: beat('.......x......x.', { vel: 0.46 }),
        hat: beat('..x...x...x...x.', { vel: 0.54 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.44 }),
      },
    },
    {
      name: 'the dark between',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: RUN_CHORDS,
      parts: {
        school: melody("5:4 6:4 7:4 8:4 | 7:4 6:4 5:4 3:4 | 6:4 7:4 8:4 9:4 | 8:4 7:4 6:4 4:4 | 10:4 9:4 8:4 7:4 | 5:4 7:4 8:4 10:4 | 9:4 8:4 7:4 5:4 | 4:4 5:4 7:4 9:4", { octave: 4, gate: 1.4, vel: 0.5 }),
        song: melody("1:32 | 6:32 | 7:32 | 2:16 5:16", { octave: 3, gate: 1, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        sub: melody(deep(RUN_CHORDS), { octave: 1, gate: 0.95, vel: 0.5 }),
      },
    },
    {
      name: 'the whole shoal',
      kind: 'drop',
      bars: 24,
      intensity: 0.92,
      chords: [...SHOAL_CHORDS, ...RUN_CHORDS, ...RUN_CHORDS],
      parts: {
        impact: once({ dur: 8, vel: 0.56 }),
        school: melody(say([...SHOAL, ...RUN, ...RUN]), { octave: 4, vel: 0.52 }),
        second: melody(say([...SHOAL, ...RUN, ...RUN], -2), { octave: 4, vel: 0.46 }),
        song: [melody(`${SONG_ABOVE} | ${SONG} | -:128`, { octave: 3, gate: 0.95, vel: 0.58 }), melody(`-:256 | ${SONG}`, { octave: 4, gate: 0.95, vel: 0.54 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        glint: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 0.6 }),
        bass: melody(leaping([...SHOAL_CHORDS, ...RUN_CHORDS, ...RUN_CHORDS]), { octave: 2, gate: 0.8, vel: 0.7 }),
        sub: melody(deep([...SHOAL_CHORDS, ...RUN_CHORDS, ...RUN_CHORDS]), { octave: 1, gate: 0.95, vel: 0.56 }),
        kick: beat('x...x...x...x...', { vel: 0.78 }),
        clap: beat('....x.......x...', { vel: 0.58, fillLastBar: '....x...x.x.xxxx' }),
        rim: beat('.......x......x.', { vel: 0.46 }),
        hat: beat('..x...x...x...x.', { vel: 0.56 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.46 }),
      },
    },
    {
      name: 'scattering',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: RUN_CHORDS,
      parts: {
        school: melody(`${say([pick(RUN, 0)])} | ${REST} | ${say([pick(RUN, 2)])} | ${REST} | 10:1 9:1 8:1 7:1 5:1 7:1 8:1 9:1 -:8 | ${REST} | 9:1 8:1 7:1 5:1 -:12 | ${REST}`, { octave: 4, vel: 0.5, ramp: [1, 0.6] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(held(RUN_CHORDS), { octave: 2, gate: 0.9, vel: 0.56 }),
        sub: melody(deep(RUN_CHORDS), { octave: 1, gate: 0.95, vel: 0.48 }),
        rim: beat('....x.......x..x', { vel: 0.46, ramp: [1, 0.5] }),
        krill: beat('x.x.x.x.x.x.x.x.', { vel: 0.42, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
