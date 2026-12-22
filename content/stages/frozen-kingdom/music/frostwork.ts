import { beat, composition, hold, melody, once } from '@prismfall/sdk';

/**
 * "Frostwork": an invention for two hands, the way frost draws ferns on a window, A major at 100
 * BPM. One harpsichord states a two-bar subject, the other answers it an octave below while the
 * first runs a counter-line against it; then the two toss a figure down a circle of fifths, take
 * the subject to the fifth degree and to the minor sixth, climb a step at a time and meet over a
 * long held bass note. A celesta begins it alone at half speed, strings and voices lay a slow
 * line over the full statements, and kettledrums mark the cadences. Original composition for
 * Prismfall.
 */

/** A note: a scale degree (8 is the octave, 0 the step below the keynote; null rests) and its length in sixteenths. */
type Note = readonly [degree: number | null, steps: number];
type Line = readonly Note[];

/** Writes a line as a phrase, moved by `shift` scale steps and stretched `stretch` times, with a bar line every sixteen steps. */
const say = (line: Line, shift = 0, stretch = 1): string => {
  let at = 0;
  return line
    .map(([degree, steps]) => {
      const bar = at > 0 && at % 16 === 0 ? '| ' : '';
      at += steps * stretch;
      return `${bar}${degree === null ? '-' : degree + shift}:${steps * stretch}`;
    })
    .join(' ');
};
const join = (...phrases: readonly string[]): string => phrases.join(' | ');
const rest = (bars: number): string => `-:${16 * bars}`;

/** The subject (2 bars): four quick notes that turn back on themselves and a leap, three times, then home by the leading note. */
const SUBJECT: Line = [[1, 1], [2, 1], [3, 1], [1, 1], [5, 2], [3, 2], [6, 1], [5, 1], [4, 1], [3, 1], [4, 2], [2, 2], [3, 1], [4, 1], [5, 1], [3, 1], [8, 2], [5, 2], [4, 1], [3, 1], [2, 1], [1, 1], [0, 2], [1, 2]];
/** The counter-line (2 bars) in even eighths; it works above the subject and below it. */
const COUNTER: Line = [[1, 2], [8, 2], [7, 2], [6, 2], [4, 2], [6, 2], [5, 2], [-2, 2], [1, 2], [3, 2], [6, 2], [3, 2], [4, 2], [2, 2], [5, 2], [1, 2]];
/** The slow line laid over a full statement (2 bars). */
const CANTUS: Line = [[5, 8], [6, 4], [5, 4], [8, 8], [9, 4], [7, 2], [8, 2]];
/** The head of the subject on any degree. */
const cell = (r: number): Line => [[r, 1], [r + 1, 1], [r + 2, 1], [r, 1], [r + 4, 2], [r + 2, 2]];
/** One bar of the first episode: a chord and the chord a fifth below it, the quick notes passing from the upper hand to the lower. */
const fifths = (r: number): { upper: Line; lower: Line } => ({
  upper: [[r + 4, 1], [r + 2, 1], [r, 1], [r + 2, 1], [r + 4, 1], [r + 7, 1], [r + 4, 1], [r + 2, 1], [r + 3, 2], [r + 5, 2], [r + 7, 2], [r + 5, 2]],
  lower: [[r, 2], [r + 2, 2], [r + 4, 2], [r + 2, 2], [r + 3, 1], [r + 5, 1], [r + 7, 1], [r + 5, 1], [r + 3, 1], [r + 5, 1], [r + 3, 1], [r + 1, 1]],
});
/** One bar of the second episode: the head in the upper hand, answered at once by the lower. */
const climb = (r: number): { upper: Line; lower: Line } => ({
  upper: [...cell(r), [r + 7, 2], [r + 4, 2], [r + 2, 2], [r + 4, 2]],
  lower: [[r, 2], [r + 4, 2], [r + 2, 2], [r, 2], ...cell(r)],
});
/** The circle of fifths (4 bars: I IV, vii iii, vi ii, V I), each bar a step below the last. */
const FALL = [1, 0, -1, -2].map(fifths);
const FALL_UPPER = join(...FALL.map((bar) => say(bar.upper)));
const FALL_LOWER = join(...FALL.map((bar) => say(bar.lower)));
/** The line the strings draw through the circle: a chord note of each, falling by step. */
const FALL_STRINGS = '10:8 8:8 | 9:8 7:8 | 8:8 6:8 | 7:8 8:8';
/** The climb (4 bars: I ii iii IV). */
const RISE = [1, 2, 3, 4].map(climb);
const RISE_UPPER = join(...RISE.map((bar) => say(bar.upper)));
const RISE_LOWER = join(...RISE.map((bar) => say(bar.lower)));
/** Over the held fifth (4 bars): the head twice a bar, a step higher each bar, and a run down into the last statement. */
const PEDAL_UPPER = join(say([...cell(2), ...cell(4)]), say([...cell(3), ...cell(5)]), say([...cell(4), ...cell(6)]), say([...cell(5), [11, 1], [10, 1], [9, 1], [8, 1], [7, 1], [6, 1], [5, 1], [4, 1]]));
const PEDAL_LOWER = join(...Array.from({ length: 4 }, () => '-2:2 5:2 -2:2 5:2 -2:2 5:2 -2:2 5:2'));
/** The close (2 bars): a run, the cadence, and the chord climbed in quarters. */
const CLOSE_UPPER = '6:1 5:1 4:1 3:1 4:1 3:1 2:1 1:1 2:4 0:3 1:1 | 1:4 3:4 5:4 8:4';
const CLOSE_LOWER = '4:4 2:4 5:4 -2:4 | 1:2 5:2 3:2 5:2 1:8';

/** The whole invention, 24 bars, hand by hand. */
const UPPER = { opening: join(say(SUBJECT), say(COUNTER), FALL_UPPER), middle: join(say(SUBJECT, 4), say(COUNTER, 5), RISE_UPPER), pedal: PEDAL_UPPER, ending: join(say(SUBJECT), CLOSE_UPPER) };
const LOWER = { opening: join(rest(2), say(SUBJECT), FALL_LOWER), middle: join(say(COUNTER, 4), say(SUBJECT, 5), RISE_LOWER), pedal: PEDAL_LOWER, ending: join(say(COUNTER), CLOSE_LOWER) };

export default composition({
  id: 'frozen-kingdom-frostwork',
  title: 'Frostwork',
  bpm: 100,
  beatsPerBar: 4,
  key: 'A',
  scale: 'major',
  swing: 0,
  space: { decay: 2.6, wet: 0.28, damping: 0.35 },
  stinger: 'celesta',
  instruments: {
    right: { kind: 'guitar', decay: 0.55, cutoff: 6800, detune: 4, gain: 0.618, pan: 0.25, reverb: 0.3 },
    left: { kind: 'guitar', decay: 0.7, cutoff: 5200, detune: 4, gain: 0.642, pan: -0.25, reverb: 0.3 },
    celesta: { kind: 'bell', ratio: 4, index: 0.9, decay: 1.4, gain: 0.285, pan: 0.1, reverb: 0.6, delay: 0.15 },
    cello: { kind: 'bass', wave: 'sawtooth', cutoff: 520, envAmount: 1, decay: 0.3, gain: 0.594, pan: -0.1, layer: 0.3 },
    pedal: { kind: 'sub', attack: 0.05, release: 0.5, gain: 0.475 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 11, cutoff: 1500, attack: 0.5, release: 1.6, gain: 0.357, reverb: 0.6, layer: 0.3 },
    choir: { kind: 'choir', attack: 0.6, release: 1.8, gain: 0.238, reverb: 0.8, layer: 0.5 },
    horn: { kind: 'brass', voices: 2, detune: 6, cutoff: 1100, attack: 0.06, release: 0.3, sustain: 0.85, gain: 0.357, pan: -0.15, reverb: 0.5, layer: 0.55 },
    timp: { kind: 'tom', decay: 0.5, gain: 0.594, reverb: 0.5, layer: 0.35 },
    kick: { kind: 'kick', tone: 80, decay: 0.24, gain: 0.594, layer: 0.4 },
    tick: { kind: 'hat', tone: 9000, decay: 0.02, gain: 0.19, pan: 0.3 },
    tamb: { kind: 'shaker', tone: 7400, decay: 0.05, gain: 0.238, pan: -0.3, layer: 0.35 },
    crack: { kind: 'crash', tone: 6200, decay: 1.2, gain: 0.19, reverb: 0.6 },
  },
  sections: [
    {
      name: 'the first crystal',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['I'],
      parts: {
        celesta: melody(say(SUBJECT, 0, 2), { octave: 4, gate: 1, vel: 0.62 }),
        left: melody(say(COUNTER, 0, 2), { octave: 3, gate: 0.9, vel: 0.44, ramp: [0.7, 1] }),
        pedal: melody('1:64', { octave: 1, gate: 1, vel: 0.44 }),
        tick: beat('........x.......', { vel: 0.4, ramp: [0.4, 1] }),
      },
    },
    {
      name: 'two lines on the glass',
      kind: 'verse',
      bars: 8,
      intensity: 0.42,
      chords: ['I', 'I', 'I', 'I', 'I', 'vii', 'vi', 'V'],
      parts: {
        right: melody(UPPER.opening, { octave: 4, gate: 0.85, vel: 0.56 }),
        left: melody(LOWER.opening, { octave: 3, gate: 0.85, vel: 0.56 }),
        pedal: melody('1:32 | 1:32 | 1:8 4:8 | 0:8 3:8 | -1:8 2:8 | -2:8 1:8', { octave: 1, gate: 0.95, vel: 0.5 }),
        tick: beat('....x.......x...', { vel: 0.4 }),
      },
    },
    {
      name: 'it branches',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: ['V', 'V', 'vi', 'vi', 'I', 'ii', 'iii', 'IV'],
      parts: {
        right: melody(UPPER.middle, { octave: 4, gate: 0.85, vel: 0.56 }),
        left: melody(LOWER.middle, { octave: 3, gate: 0.85, vel: 0.56 }),
        celesta: melody(join(say(SUBJECT, 4), rest(6)), { octave: 4, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        cello: melody('5:16 | 5:8 5:8 | 6:16 | 6:8 6:8 | 1:8 1:8 | 2:8 2:8 | 3:8 3:8 | 4:8 4:8', { octave: 2, gate: 0.9, vel: 0.56 }),
        pedal: melody('-2:32 | -1:32 | 1:16 | 2:16 | 3:16 | 4:16', { octave: 1, gate: 0.95, vel: 0.5 }),
        tick: beat('..x...x...x...x.', { vel: 0.4 }),
      },
    },
    {
      name: 'the pane fills',
      kind: 'build',
      bars: 4,
      intensity: 0.66,
      chords: ['V7'],
      parts: {
        right: melody(UPPER.pedal, { octave: 4, gate: 0.85, vel: 0.56, ramp: [0.8, 1] }),
        left: melody(LOWER.pedal, { octave: 3, gate: 0.8, vel: 0.54 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        cello: melody('-2:4 -2:4 -2:4 -2:4', { octave: 2, gate: 0.8, vel: 0.58 }),
        pedal: melody('-2:64', { octave: 1, gate: 1, vel: 0.52 }),
        timp: melody('-2:8 -:8 | -2:8 -2:8 | -2:4 -2:4 -2:4 -2:4 | -2:2 -2:2 -2:2 -2:2 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1', { octave: 3, vel: 0.6, ramp: [0.5, 1] }),
        tick: beat('x.x.x.x.x.x.x.x.', { vel: 0.4, ramp: [0.5, 1] }),
        tamb: beat('xxxxxxxxxxxxxxxx', { vel: 0.36, ramp: [0.3, 1] }),
      },
    },
    {
      name: 'frostwork',
      kind: 'drop',
      bars: 8,
      intensity: 0.88,
      chords: ['I', 'I', 'I', 'I', 'I', 'vii', 'vi', 'V'],
      parts: {
        crack: once({ dur: 8, vel: 0.6 }),
        right: melody(join(say(SUBJECT), say(COUNTER), FALL_UPPER), { octave: 4, gate: 0.85, vel: 0.58 }),
        left: melody(join(say(COUNTER), say(SUBJECT), FALL_LOWER), { octave: 3, gate: 0.85, vel: 0.58 }),
        celesta: melody(join(say(SUBJECT), rest(6)), { octave: 5, vel: 0.44 }),
        strings: melody(join(say(CANTUS), say(CANTUS), FALL_STRINGS), { octave: 3, gate: 1, vel: 0.5 }),
        choir: melody(join(rest(2), say(CANTUS), FALL_STRINGS), { octave: 3, gate: 1, vel: 0.46 }),
        cello: melody(join(say(COUNTER), '1:4 6:4 4:4 5:4 | 1:4 6:4 4:4 5:2 1:2', '1:8 4:8 | 0:8 3:8 | -1:8 2:8 | -2:8 1:8'), { octave: 2, gate: 0.85, vel: 0.62 }),
        pedal: melody('1:32 | 1:32 | 1:8 4:8 | 0:8 3:8 | -1:8 2:8 | -2:8 1:8', { octave: 1, gate: 0.95, vel: 0.54 }),
        timp: melody('1:4 -:8 -2:4 | 1:4 -:8 -2:2 1:2 | 1:4 -:8 -2:4 | 1:4 -:8 -2:2 1:2 | 1:8 -:8 | -:16 | -:16 | -2:4 -2:2 -2:2 1:8', { octave: 3, vel: 0.62 }),
        kick: beat('x.......x.......', { vel: 0.7 }),
        tick: beat('x.x.x.x.x.x.x.x.', { vel: 0.42 }),
        tamb: beat('..x...x...x...x.', { vel: 0.46 }),
      },
    },
    {
      name: 'one pane, one candle',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'I', 'I', 'I', 'vi', 'vi', 'vi', 'vi'],
      parts: {
        celesta: melody(join(say(SUBJECT, 0, 2), say(SUBJECT, 5, 2)), { octave: 4, gate: 1, vel: 0.6 }),
        left: melody(join(say(COUNTER, 0, 2), say(COUNTER, 5, 2)), { octave: 3, gate: 0.9, vel: 0.5 }),
        pedal: melody('1:64 | -1:64', { octave: 1, gate: 1, vel: 0.44 }),
        tick: beat('........x.......', { vel: 0.36 }),
      },
    },
    {
      name: 'the whole window',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: ['V', 'V', 'vi', 'vi', 'I', 'ii', 'iii', 'IV', 'V7', 'V7', 'V7', 'V7', 'I', 'I', 'IV', 'I'],
      parts: {
        crack: once({ dur: 8, vel: 0.6 }),
        right: melody(join(UPPER.middle, UPPER.pedal, UPPER.ending), { octave: 4, gate: 0.85, vel: 0.62 }),
        left: melody(join(LOWER.middle, LOWER.pedal, LOWER.ending), { octave: 3, gate: 0.85, vel: 0.62 }),
        celesta: [melody(join(say(SUBJECT, 4), rest(14)), { octave: 4, vel: 0.46 }), melody(join(rest(12), say(SUBJECT), rest(2)), { octave: 5, vel: 0.44 })],
        strings: melody(join(say(CANTUS, 4), say(CANTUS, 5), '3:16 | 4:16 | 5:16 | 6:16', '5:16 | 7:16 | 9:16 | 11:16', say(CANTUS), '9:8 7:8 | 8:16'), { octave: 3, gate: 1, vel: 0.5 }),
        choir: melody(join(rest(2), say(CANTUS, 5), rest(8), say(CANTUS), '9:8 7:8 | 8:16'), { octave: 3, gate: 1, vel: 0.46 }),
        horn: melody(join(say(CANTUS, 4), rest(6), '5:16 | 5:16 | 5:8 5:8 | 5:4 5:4 5:4 5:4', say(CANTUS), '6:8 5:8 | 5:16'), { octave: 3, gate: 0.95, vel: 0.5 }),
        cello: melody(join(say(COUNTER, 4), '6:4 4:4 2:4 3:4 | 6:4 4:4 2:4 3:2 6:2', '1:8 1:8 | 2:8 2:8 | 3:8 3:8 | 4:8 4:8', '-2:4 -2:4 -2:4 -2:4 | -2:4 -2:4 -2:4 -2:4 | -2:4 -2:4 -2:4 -2:4 | -2:4 -2:4 -2:2 -2:2 -2:2 -2:2', say(COUNTER), CLOSE_LOWER), { octave: 2, gate: 0.85, vel: 0.62 }),
        pedal: melody('-2:32 | -1:32 | 1:16 | 2:16 | 3:16 | 4:16 | -2:64 | 1:32 | 4:8 2:8 | 1:16', { octave: 1, gate: 0.95, vel: 0.54 }),
        timp: melody(join(rest(8), '-2:8 -:8 | -2:8 -2:8 | -2:4 -2:4 -2:4 -2:4 | -2:2 -2:2 -2:2 -2:2 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1 -2:1', '1:4 -:8 -2:4 | 1:4 -:8 -2:2 1:2 | -:8 -2:4 -2:4 | 1:4 -2:4 1:8'), { octave: 3, vel: 0.62 }),
        kick: beat('x.......x.......', { vel: 0.78 }),
        tick: beat('x.x.x.x.x.x.x.x.', { vel: 0.44 }),
        tamb: beat('x.x.x.x.x.x.x.x.', { vel: 0.46 }),
      },
    },
    {
      name: 'the thaw line',
      kind: 'outro',
      bars: 4,
      intensity: 0.28,
      chords: ['I', 'V', 'I', 'I'],
      parts: {
        celesta: melody(join(say(SUBJECT.slice(12), 0, 2), '8:8 5:8 | 3:8 1:8'), { octave: 4, gate: 1, vel: 0.48, ramp: [1, 0.7] }),
        left: melody(join(say(COUNTER.slice(8), 0, 2), '1:16 | 1:16'), { octave: 3, gate: 0.9, vel: 0.44, ramp: [1, 0.7] }),
        pedal: melody('1:64', { octave: 1, gate: 1, vel: 0.44 }),
        tick: beat('........x.......', { vel: 0.36, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
