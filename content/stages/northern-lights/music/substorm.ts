import { bassline, beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Substorm": a quiet green arc for a long time, and then the whole sky lets go, B minor in six at
 * 156 eighths a minute. One guitar rings each chord in a slow sway and small bells pick out a tune
 * that climbs a little higher every two bars; a second guitar and soft drums set it moving, the
 * build tears, and the same tune comes back tremolo-picked on two guitars over crashing cymbals,
 * strings and voices. The second time the harmony lifts to the major and stays there. Beats are
 * eighth notes: two slow pulses of three to the bar. Original composition for Prismfall.
 */

/** Every note struck again on each step for as long as it lasts: a tremolo-picked line. */
const tremolo = (phrase: string): string =>
  phrase
    .split('|')
    .map((bar) =>
      bar
        .trim()
        .split(/\s+/)
        .map((token) => {
          const [degree = '-', steps = '1'] = token.split(':');
          return Array.from({ length: Number(steps) }, () => `${degree}:1`).join(' ');
        })
        .join(' '),
    )
    .join(' | ');

/** The arc (8 bars: i i VI VI III III VII VII): two notes rising, a long one above them, and each pair of bars begins higher. */
const ARC = "5:12 7:12 | 3':16 2':4 7:4 | 1':12 3':12 | 5':16 3':4 1':4 | 3':12 5':12 | 7':16 5':4 3':4 | 7':12 4':12 | 2':24";
const ARC_CHORDS = ['i', 'i', 'VI', 'VI', 'III', 'III', 'VII', 'VII'];
/** The lift (8 bars: VI VII i i VI VII III III): the same climb, ending on the major chord. */
const LIFT = "1':12 3':12 | 4':16 2':4 7:4 | 5':24 | 3':12 5':12 | 6':16 5':4 3':4 | 7':16 4':4 2':4 | 5':12 7':12 | 3'':24";
const LIFT_CHORDS = ['VI', 'VII', 'i', 'i', 'VI', 'VII', 'III', 'III'];
/** The slow line under the arc, a note a bar, and under the lift. */
const UNDER_ARC = '1:24 | 1:24 | 1:24 | 3:24 | 3:24 | 5:24 | 4:24 | 2:12 4:12';
const UNDER_LIFT = '3:24 | 4:24 | 5:24 | 5:24 | 6:24 | 7:24 | 7:24 | 7:12 5:12';
/** One guitar rings the chord: six eighths up and back, or twelve sixteenths. */
const SWAY = 'x...x...x...x...x...x...';
const RUN = 'x.x.x.x.x.x.x.x.x.x.x.x.';
const RING = [1, 5, 8, 10, 8, 5];
/** The second guitar, between the first one's notes. */
const BETWEEN = '..x...x...x...x...x...x.';
const BETWEEN_DEGREES = [8, 10, 12, 10, 8, 5];
/** Silence in a rhythm pattern, for so many bars. */
const still = (bars: number): string => '.'.repeat(24 * bars);

export default composition({
  id: 'northern-lights-substorm',
  title: 'Substorm',
  bpm: 156,
  beatsPerBar: 6,
  key: 'B',
  scale: 'minor',
  swing: 0,
  space: { decay: 5.2, wet: 0.36, damping: 0.4 },
  stinger: 'glock',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.6, cutoff: 4200, gain: 0.701, pan: -0.25, reverb: 0.5, delay: 0.3 },
    second: { kind: 'guitar', decay: 1.2, cutoff: 5000, gain: 0.459, pan: 0.3, reverb: 0.5, delay: 0.25, layer: 0.25 },
    tune: { kind: 'guitar', decay: 2.4, cutoff: 3600, detune: 5, gain: 0.701, pan: 0.1, reverb: 0.55, delay: 0.2 },
    glock: { kind: 'bell', ratio: 4, index: 0.8, decay: 2.2, gain: 0.229, pan: 0.2, reverb: 0.7, delay: 0.3 },
    trem: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 16, cutoff: 2400, resonance: 0.9, envAmount: 0.6, decay: 0.2, attack: 0.004, release: 0.06, gain: 0.405, pan: -0.2, reverb: 0.6, layer: 0.4 },
    tremHigh: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 12, cutoff: 3000, resonance: 0.9, envAmount: 0.5, decay: 0.2, attack: 0.004, release: 0.06, gain: 0.297, pan: 0.25, reverb: 0.65, layer: 0.5 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 16, cutoff: 1200, attack: 2, release: 3.5, gain: 0.27, reverb: 0.75 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1700, attack: 0.9, release: 2.2, gain: 0.351, reverb: 0.65, layer: 0.3 },
    choir: { kind: 'choir', attack: 1.2, release: 2.6, gain: 0.216, reverb: 0.85, layer: 0.55 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 380, envAmount: 1.4, decay: 0.3, gain: 0.89 },
    kick: { kind: 'kick', tone: 76, decay: 0.3, gain: 0.944 },
    snare: { kind: 'snare', tone: 165, decay: 0.26, gain: 0.54, reverb: 0.55 },
    rim: { kind: 'perc', gain: 0.351, pan: 0.2, reverb: 0.4 },
    ride: { kind: 'ride', gain: 0.27, pan: 0.3, layer: 0.25 },
    wash: { kind: 'openhat', tone: 7000, decay: 0.2, gain: 0.243, pan: -0.3, layer: 0.5 },
    tom: { kind: 'tom', tone: 98, decay: 0.4, gain: 0.674, reverb: 0.5, layer: 0.35 },
    crash: { kind: 'crash', tone: 4200, decay: 2.2, gain: 0.351, reverb: 0.6 },
    riser: { kind: 'riser', gain: 0.378, reverb: 0.7 },
  },
  sections: [
    {
      name: 'quiet arc',
      kind: 'intro',
      bars: 8,
      intensity: 0.15,
      chords: ARC_CHORDS,
      parts: {
        guitar: riff(SWAY, RING, { octave: 3, gate: 2.2, vel: 0.6, ramp: [0.8, 1] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        bass: melody('-:96 | 3:48 | 7:48', { octave: 1, gate: 0.95, vel: 0.54 }),
      },
    },
    {
      name: 'a green band',
      kind: 'verse',
      bars: 16,
      intensity: 0.3,
      chords: ARC_CHORDS,
      parts: {
        guitar: riff(SWAY, RING, { octave: 3, gate: 2.2, vel: 0.52 }),
        glock: melody(ARC, { octave: 4, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: bassline('x.......................', { octave: 1, gate: 0.95, vel: 0.6 }),
        rim: beat('............x...........', { vel: 0.4 }),
      },
    },
    {
      name: 'it begins to move',
      kind: 'verse',
      bars: 16,
      intensity: 0.45,
      chords: ARC_CHORDS,
      parts: {
        guitar: riff(RUN, RING, { octave: 3, gate: 1.6, vel: 0.5 }),
        second: riff(BETWEEN, BETWEEN_DEGREES, { octave: 3, gate: 1.6, vel: 0.44 }),
        tune: melody(ARC, { octave: 3, gate: 1, vel: 0.56 }),
        strings: melody(UNDER_ARC, { octave: 3, gate: 1, vel: 0.42 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: bassline('x...........x...........', { octave: 1, gate: 0.9, vel: 0.64 }),
        kick: beat('x.......................', { vel: 0.66 }),
        rim: beat('............x...........', { vel: 0.5 }),
        ride: beat('x...x...x...x...x...x...', { vel: 0.44 }),
      },
    },
    {
      name: 'the sky tears',
      kind: 'build',
      bars: 8,
      intensity: 0.65,
      chords: ['VI', 'VII', 'i', 'III', 'VI', 'VII', 'VII', 'VII'],
      parts: {
        guitar: riff(RUN, RING, { octave: 3, gate: 1.6, vel: 0.5 }),
        second: riff(BETWEEN, BETWEEN_DEGREES, { octave: 3, gate: 1.6, vel: 0.44 }),
        trem: melody(tremolo("3:24 | 4:24 | 5:24 | 7:24 | 1':24 | 2':24 | 4':24 | 4':12 5':12"), { octave: 3, vel: 0.5, ramp: [0.25, 1] }),
        strings: melody("1:24 | 2:24 | 3:24 | 5:24 | 6:24 | 7:24 | 2':24 | 2':12 4':12", { octave: 3, gate: 1, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: bassline('x...........x...........', { octave: 1, gate: 0.9, vel: 0.66 }),
        kick: beat('x...........x...........', { vel: 0.7, ramp: [0.6, 1] }),
        snare: beat('............x...........', { vel: 0.6, ramp: [0.4, 1], fillLastBar: 'x...x...x...x.x.x.x.xxxx' }),
        tom: beat('....................x.x.', { vel: 0.6, ramp: [0.4, 1] }),
        ride: beat('x...x...x...x...x...x...', { vel: 0.46, ramp: [0.6, 1] }),
        riser: once({ step: 96, dur: 96, vel: 0.65 }),
      },
    },
    {
      name: 'substorm',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: ARC_CHORDS,
      parts: {
        crash: once({ dur: 8, vel: 0.62 }),
        trem: melody(tremolo(ARC), { octave: 3, vel: 0.52 }),
        tremHigh: melody(tremolo(UNDER_ARC), { octave: 4, vel: 0.46 }),
        glock: melody(ARC, { octave: 4, vel: 0.46 }),
        strings: [hold({ octave: 3, voicing: 'open', vel: 0.4 }), melody(UNDER_ARC, { octave: 4, gate: 1, vel: 0.42 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        guitar: riff(RUN, RING, { octave: 3, gate: 1.6, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42, every: 2 }),
        bass: bassline('x...x...x...x...x...x...', { octave: 1, gate: 0.85, vel: 0.7 }),
        kick: beat('x...................x...', { vel: 0.8 }),
        snare: beat('............x...........', { vel: 0.72 }),
        wash: beat('x...x...x...x...x...x...', { vel: 0.5 }),
        ride: beat('x...x...x...x...x...x...', { vel: 0.5 }),
        tom: beat(still(3) + '........x...x...x.x.x.x.', { vel: 0.64 }),
      },
    },
    {
      name: 'afterglow',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ARC_CHORDS,
      parts: {
        guitar: riff(SWAY, RING, { octave: 3, gate: 2.2, vel: 0.5 }),
        glock: melody("5:24 | 3':24 | 1':24 | 5':24 | 3':24 | 7':24 | 7':12 4':12 | 2':24", { octave: 4, vel: 0.42 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: bassline('x.......................', { octave: 1, gate: 0.95, vel: 0.56 }),
      },
    },
    {
      name: 'the whole sky',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: [...ARC_CHORDS, ...LIFT_CHORDS],
      parts: {
        crash: once({ dur: 8, vel: 0.62 }),
        trem: melody(tremolo(ARC + ' | ' + LIFT), { octave: 3, vel: 0.54 }),
        tremHigh: melody(tremolo(UNDER_ARC + ' | ' + UNDER_LIFT), { octave: 4, vel: 0.48 }),
        glock: melody(ARC + ' | ' + LIFT, { octave: 4, vel: 0.46 }),
        strings: [hold({ octave: 3, voicing: 'open', vel: 0.42 }), melody(UNDER_ARC + ' | ' + UNDER_LIFT, { octave: 4, gate: 1, vel: 0.44 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        guitar: riff(RUN, RING, { octave: 3, gate: 1.6, vel: 0.52 }),
        second: riff(BETWEEN, BETWEEN_DEGREES, { octave: 3, gate: 1.6, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: bassline('x...x...x...x...x...x...', { octave: 1, gate: 0.85, vel: 0.72 }),
        kick: beat('x...................x...', { vel: 0.82 }),
        snare: beat('............x...........', { vel: 0.74, fillLastBar: 'x...........x...x.x.xxxx' }),
        wash: beat('x...x...x...x...x...x...', { vel: 0.52 }),
        ride: beat('x...x...x...x...x...x...', { vel: 0.5 }),
        tom: beat(still(3) + '........x...x...x.x.x.x.', { vel: 0.66 }),
      },
    },
    {
      name: 'pulsating patches',
      kind: 'outro',
      bars: 8,
      intensity: 0.25,
      chords: ['i', 'i', 'VI', 'VI', 'i', 'i', 'VII', 'VII'],
      parts: {
        guitar: riff(SWAY, RING, { octave: 3, gate: 2.2, vel: 0.5, ramp: [1, 0.6] }),
        glock: melody("5:12 7:12 | 3':24 | 1':12 3':12 | 5':24 | 5:12 7:12 | 3':24 | 7:12 4':12 | 2':24", { octave: 4, vel: 0.42, ramp: [1, 0.6] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: bassline('x.......................', { octave: 1, gate: 0.95, vel: 0.56 }),
        rim: beat('............x...........', { vel: 0.4, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
