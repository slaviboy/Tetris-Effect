import { arp, beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Lullaby for a Welding Arm": the last machine on the night shift hums to itself, F major in a
 * rocking six at 126 eighths a minute. A music box with a few teeth missing picks out a cradle
 * tune over servo ticks, a far press and one clank a bar; the arm hums it back an octave lower,
 * the bridge leans on the fourth chord, and then the whole yard takes it up, strings, a hall full
 * of voices and slow heavy drums, as gently as that much steel can. It ends where it began, with
 * the box and the ticking. Beats are eighth notes: two slow pulses of three to the bar. Original
 * composition for Prismfall.
 */

/** The cradle tune (8 bars: I vi IV V, I vi IV I): long-short, long-short, rocking on a third. */
const CRADLE = "5:8 3:4 5:8 3:4 | 6:8 5:4 3:12 | 4:8 6:4 1':8 6:4 | 5:8 4:4 2:12 | 5:8 3:4 5:8 1':4 | 3':8 1':4 6:12 | 4:8 6:4 5:8 4:4 | 3:12 1:12";
/** The same tune as the music box plays it now, with the teeth it has lost. */
const WORN = "5:8 3:4 5:8 -:4 | 6:8 5:4 3:12 | 4:8 -:4 1':8 6:4 | 5:8 4:4 2:12 | 5:8 3:4 -:8 1':4 | 3':8 1':4 6:12 | 4:8 6:4 5:8 -:4 | 3:12 1:12";
const CRADLE_CHORDS = ['I', 'vi', 'IV', 'V', 'I', 'vi', 'IV', 'I'];
/** The bridge (8 bars: IV I IV V, vi iii IV V). */
const BRIDGE = "6:8 1':4 6:8 4:4 | 5:8 3:4 1:12 | 6:8 1':4 2':8 1':4 | 2':12 7:12 | 1':8 6:4 3:12 | 7:8 5:4 3:12 | 4:8 6:4 1':8 6:4 | 5:12 2':12";
const BRIDGE_CHORDS = ['IV', 'I', 'IV', 'V', 'vi', 'iii', 'IV', 'V'];
/** The slow lines the strings draw under each tune, a note or two to the bar. */
const UNDER_CRADLE = '3:24 | 3:24 | 4:24 | 5:12 4:12 | 5:24 | 6:24 | 6:12 4:12 | 3:24';
const UNDER_BRIDGE = '6:24 | 5:24 | 6:24 | 7:24 | 8:24 | 7:24 | 6:24 | 5:12 7:12';
/** Each chord rolled in six eighths, like a hand on a cradle. */
const ROCK = 'x...x...x...x...x...x...';
const ROCK_DEGREES = [1, 5, 8, 10, 8, 5];
/** The servo ticks every eighth but the fourth, where the clank falls. */
const SERVO = 'x...x...x.......x...x...';
const TWO_BARS_REST = '.'.repeat(48);
/** The bass, written out: each chord's root, and its fifth for the second half of the bar. */
const LOW: Record<string, readonly [string, string]> = { I: ['1', '5'], iii: ['3', '7'], IV: ['4,', '1'], V: ['5,', '2'], vi: ['6,', '3'] };
const still = (chords: readonly string[]): string => chords.map((chord) => `${(LOW[chord] as readonly [string, string])[0]}:24`).join(' | ');
const rocking = (chords: readonly string[]): string => chords.map((chord) => LOW[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:12 ${fifth}:8 ${root}:4`).join(' | ');

export default composition({
  id: 'red-horizon-lullaby-for-a-welding-arm',
  title: 'Lullaby for a Welding Arm',
  bpm: 126,
  beatsPerBar: 6,
  key: 'F',
  scale: 'major',
  swing: 0,
  space: { decay: 4.2, wet: 0.34, damping: 0.5 },
  stinger: 'box',
  instruments: {
    box: { kind: 'bell', ratio: 5.02, index: 1.1, decay: 1.2, gain: 0.438, pan: 0.2, reverb: 0.5, delay: 0.2 },
    hum: { kind: 'lead', wave: 'triangle', voices: 2, detune: 12, cutoff: 1400, envAmount: 0.3, attack: 0.08, decay: 2, release: 0.4, gain: 0.902, pan: -0.1, reverb: 0.5, delay: 0.1, glide: 0.1 },
    keys: { kind: 'epiano', ratio: 2, index: 0.6, decay: 2, gain: 0.567, pan: -0.25, reverb: 0.45 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 14, cutoff: 900, attack: 1.8, release: 3, gain: 0.438, reverb: 0.6 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1500, attack: 0.9, release: 2.2, gain: 0.438, reverb: 0.6, layer: 0.4 },
    choir: { kind: 'choir', attack: 1.2, release: 2.6, gain: 0.31, reverb: 0.8, layer: 0.5 },
    glints: { kind: 'mallet', ratio: 4, index: 1.2, decay: 0.4, gain: 0.253, pan: 0.3, reverb: 0.5, delay: 0.3, layer: 0.45 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 380, envAmount: 1.2, decay: 0.3, gain: 1.033 },
    press: { kind: 'kick', tone: 56, decay: 0.5, gain: 0.919 },
    snare: { kind: 'snare', tone: 150, decay: 0.3, gain: 0.459, reverb: 0.7, layer: 0.5 },
    clank: { kind: 'mallet', ratio: 3.3, index: 2.4, decay: 0.25, gain: 0.344, pan: -0.3, reverb: 0.4 },
    servo: { kind: 'hat', tone: 5200, decay: 0.015, gain: 0.299, pan: 0.3 },
    hiss: { kind: 'shaker', tone: 3000, decay: 0.6, gain: 0.23, pan: -0.2, reverb: 0.4 },
    sparks: { kind: 'hat', tone: 9200, decay: 0.02, gain: 0.23, pan: 0.1, reverb: 0.3 },
    toms: { kind: 'tom', tone: 74, decay: 0.5, gain: 0.689, reverb: 0.5, layer: 0.45 },
  },
  sections: [
    {
      name: 'power-save',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        box: melody("5:8 3:4 5:8 -:4 | 6:8 5:4 3:12 | -:48", { octave: 5, vel: 0.6 }),
        pad: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        keys: riff(TWO_BARS_REST + ROCK + ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.42 }),
        bass: melody(still(['I', 'vi', 'IV', 'V']), { octave: 2, gate: 0.95, vel: 0.54 }),
        servo: beat(SERVO, { vel: 0.44, ramp: [0.4, 1] }),
        sparks: beat('x.x.xxx.x.x.xx.x.xxx.x.x', { vel: 0.4, prob: 0.2 }),
      },
    },
    {
      name: 'it hums while it works',
      kind: 'verse',
      bars: 8,
      intensity: 0.32,
      chords: CRADLE_CHORDS,
      parts: {
        box: melody(WORN, { octave: 5, vel: 0.52 }),
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.44 }),
        pad: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        bass: melody(still(CRADLE_CHORDS), { octave: 2, gate: 0.95, vel: 0.6 }),
        servo: beat(SERVO, { vel: 0.44 }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.44 }),
        press: beat('x.......................', { vel: 0.6 }),
      },
    },
    {
      name: 'nobody on the second shift',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: CRADLE_CHORDS,
      parts: {
        hum: melody(CRADLE, { octave: 3, gate: 0.95, vel: 0.56 }),
        box: melody("-:24 | -:12 5:8 3:4 | -:24 | -:12 2:8 5:4 | -:24 | -:12 6:8 1':4 | -:24 | -:12 3:8 5:4", { octave: 5, vel: 0.46 }),
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(still(CRADLE_CHORDS), { octave: 2, gate: 0.95, vel: 0.62 }),
        servo: beat(SERVO, { vel: 0.44 }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.44 }),
        press: beat('x.......................', { vel: 0.66 }),
        hiss: beat('....................x...........................', { vel: 0.5 }),
      },
    },
    {
      name: 'the bridge crane',
      kind: 'build',
      bars: 8,
      intensity: 0.6,
      chords: BRIDGE_CHORDS,
      parts: {
        hum: melody(BRIDGE, { octave: 3, gate: 0.95, vel: 0.56 }),
        strings: melody(UNDER_BRIDGE, { octave: 3, gate: 1, vel: 0.44, ramp: [0.7, 1] }),
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.46 }),
        glints: arp({ rate: 4, octave: 5, span: 1, order: 'up', vel: 0.34, gate: 1.2, ramp: [0.4, 1] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(rocking(BRIDGE_CHORDS), { octave: 2, gate: 0.9, vel: 0.64 }),
        servo: beat('x...x...x...x...x...x...', { vel: 0.44, ramp: [0.7, 1] }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.46 }),
        press: beat('x...........x...........', { vel: 0.66, ramp: [0.6, 1] }),
        toms: beat('....................x.x.', { vel: 0.6, ramp: [0.4, 1], fillLastBar: 'x...........x...x.x.x.xx' }),
        hiss: beat('....................x...........................', { vel: 0.5 }),
      },
    },
    {
      name: 'the whole yard listens',
      kind: 'drop',
      bars: 16,
      intensity: 0.84,
      chords: CRADLE_CHORDS,
      parts: {
        hiss: once({ dur: 8, vel: 0.6 }),
        hum: melody(CRADLE, { octave: 3, gate: 0.95, vel: 0.6 }),
        box: melody(CRADLE, { octave: 5, vel: 0.5 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        strings: [hold({ octave: 3, voicing: 'open', vel: 0.38 }), melody(UNDER_CRADLE, { octave: 4, gate: 1, vel: 0.46 })],
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.48 }),
        glints: arp({ rate: 2, octave: 5, span: 1, order: 'updown', vel: 0.32, gate: 1.2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(rocking(CRADLE_CHORDS), { octave: 2, gate: 0.9, vel: 0.7 }),
        press: beat('x...................x...', { vel: 0.8 }),
        snare: beat('............x...........', { vel: 0.66 }),
        toms: beat('........................................x...x...', { vel: 0.6 }),
        servo: beat('x...x...x...x...x...x...', { vel: 0.46 }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.46 }),
      },
    },
    {
      name: 'sparks',
      kind: 'break',
      bars: 4,
      intensity: 0.2,
      chords: ['IV', 'V', 'IV', 'V'],
      parts: {
        box: melody("4:8 -:4 1':8 6:4 | -:24 | 4:8 6:4 -:12 | 5:12 2':12", { octave: 5, vel: 0.56 }),
        pad: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.4 }),
        bass: melody(still(['IV', 'V', 'IV', 'V']), { octave: 2, gate: 0.95, vel: 0.52 }),
        servo: beat(SERVO, { vel: 0.42 }),
        sparks: beat('x.x.xxx.x.x.xx.x.xxx.x.x', { vel: 0.5, prob: 0.35 }),
      },
    },
    {
      name: 'lullaby for a welding arm',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...BRIDGE_CHORDS, ...CRADLE_CHORDS],
      parts: {
        hiss: once({ dur: 8, vel: 0.6 }),
        hum: melody(BRIDGE + ' | ' + CRADLE, { octave: 3, gate: 0.95, vel: 0.62 }),
        box: melody(BRIDGE + ' | ' + CRADLE, { octave: 5, vel: 0.5 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        strings: [hold({ octave: 3, voicing: 'open', vel: 0.38 }), melody(UNDER_BRIDGE + ' | ' + UNDER_CRADLE, { octave: 4, gate: 1, vel: 0.48 })],
        keys: riff(ROCK, ROCK_DEGREES, { octave: 3, gate: 2, vel: 0.5 }),
        glints: arp({ rate: 2, octave: 5, span: 1, order: 'updown', vel: 0.34, gate: 1.2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(rocking([...BRIDGE_CHORDS, ...CRADLE_CHORDS]), { octave: 2, gate: 0.9, vel: 0.72 }),
        press: beat('x...................x...', { vel: 0.82 }),
        snare: beat('............x...........', { vel: 0.68, fillLastBar: '............x...x...x.xx' }),
        toms: beat('........................................x...x...', { vel: 0.62 }),
        servo: beat('x...x...x...x...x...x...', { vel: 0.46 }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.48 }),
      },
    },
    {
      name: 'idle',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: CRADLE_CHORDS,
      parts: {
        box: melody(WORN, { octave: 5, vel: 0.5, ramp: [1, 0.7] }),
        hum: melody("-:144 | 4:8 6:4 5:8 4:4 | 3:12 1:12", { octave: 3, gate: 0.95, vel: 0.46 }),
        pad: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        bass: melody(still(CRADLE_CHORDS), { octave: 2, gate: 0.95, vel: 0.56 }),
        servo: beat(SERVO, { vel: 0.42, ramp: [1, 0.4] }),
        clank: melody('-:12 1:12', { octave: 3, vel: 0.4, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
