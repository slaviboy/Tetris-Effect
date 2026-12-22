import { arp, bassline, beat, composition, hold, melody, once, riff, strum } from '@prismfall/sdk';

/**
 * "Stars Underfoot": the flat at night, with the whole sky lying in a hand's depth of water, Db
 * major at 106 BPM. The chords run out to the middle of each phrase and come back the way they
 * went, so the tune can be played against itself backwards: a high voice sings it forwards and a
 * low one, the reflection, sings it from the last note to the first, and the two meet in the
 * middle. Guitars ring and strum under them, the drums play a pattern that reads the same in both
 * directions, and the last time round the two voices change places. Original composition for
 * Prismfall.
 */

/** A phrase read backwards: its last note first, every note keeping its own length. */
const mirror = (phrase: string): string =>
  phrase
    .split('|')
    .map((bar) => bar.trim().split(/\s+/).reverse().join(' '))
    .reverse()
    .join(' | ');

/** The chords go out and come back: the second half is the first half in a mirror. */
const SKY_CHORDS = ['I', 'V', 'vi', 'IV', 'IV', 'vi', 'V', 'I'];
const FAR_CHORDS = ['vi', 'IV', 'I', 'V', 'V', 'I', 'IV', 'vi'];
/** The tune (8 bars). Because the chords are a mirror, it fits against itself read backwards. */
const SKY = "3:4 5:4 1':8 | 7:6 2':2 5:8 | 6:4 1':4 3':8 | 4':6 1':2 6:8 | 4:8 6:4 1':4 | 1':6 6:2 3:8 | 2:4 5:4 7:4 2':4 | 1':16";
/** The second tune (8 bars), further out, with longer notes. */
const FAR = "6:12 1':4 | 1':4 4':12 | 3':8 5':8 | 5':4 2':4 7:8 | 2':6 7:2 5:8 | 3':8 1':4 3':4 | 4':8 6:8 | 1':8 6:8";
/** One guitar rings each chord up and back down in eighths. */
const RING = 'x.x.x.x.x.x.x.x.';
const RING_DEGREES = [1, 5, 8, 10, 12, 10, 8, 5];
/** Two bars of drums that read the same from either end. */
const KICK = 'x.........x.....x.....x.........';
const SNARE = '....x.......x.......x.......x...';
const HAT = 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.';
const OPEN = '..............x...x.............';

export default composition({
  id: 'mirror-flats-stars-underfoot',
  title: 'Stars Underfoot',
  bpm: 106,
  beatsPerBar: 4,
  key: 'Db',
  scale: 'major',
  swing: 0,
  space: { decay: 4.6, wet: 0.36, damping: 0.4 },
  stinger: 'ring',
  instruments: {
    sky: { kind: 'lead', wave: 'triangle', voices: 2, detune: 9, cutoff: 2600, envAmount: 0.3, attack: 0.07, decay: 2, release: 0.5, gain: 0.615, pan: 0.2, reverb: 0.6, delay: 0.25, glide: 0.05 },
    water: { kind: 'lead', wave: 'sine', voices: 2, detune: 7, cutoff: 1500, envAmount: 0.2, attack: 0.12, decay: 2.4, release: 0.7, gain: 0.615, pan: -0.2, reverb: 0.75, delay: 0.3, glide: 0.07 },
    ring: { kind: 'guitar', decay: 1.5, cutoff: 4600, detune: 5, gain: 0.689, pan: -0.3, reverb: 0.5, delay: 0.3 },
    strummed: { kind: 'guitar', decay: 1.1, cutoff: 3400, detune: 8, gain: 0.517, pan: 0.3, reverb: 0.45, layer: 0.25 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 16, cutoff: 1300, attack: 1.6, release: 3, gain: 0.271, reverb: 0.7 },
    choir: { kind: 'choir', attack: 1.4, release: 2.8, gain: 0.185, reverb: 0.85, layer: 0.5 },
    stars: { kind: 'bell', ratio: 5.2, index: 0.7, decay: 1.8, gain: 0.16, pan: 0.35, reverb: 0.85, delay: 0.4, layer: 0.35 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 420, envAmount: 1.4, decay: 0.22, gain: 0.812, duck: 0.2 },
    kick: { kind: 'kick', tone: 78, decay: 0.26, gain: 0.812 },
    snare: { kind: 'snare', tone: 170, decay: 0.24, gain: 0.418, reverb: 0.65, layer: 0.3 },
    hat: { kind: 'hat', tone: 7600, decay: 0.04, gain: 0.271, pan: 0.25, layer: 0.3 },
    open: { kind: 'openhat', tone: 6800, decay: 0.3, gain: 0.197, pan: -0.25, layer: 0.45 },
    tamb: { kind: 'shaker', tone: 7000, decay: 0.05, gain: 0.246, pan: -0.3 },
    crash: { kind: 'crash', tone: 4600, decay: 1.6, gain: 0.246, reverb: 0.6 },
    riser: { kind: 'riser', gain: 0.32, reverb: 0.7 },
  },
  sections: [
    {
      name: 'no horizon',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: SKY_CHORDS,
      parts: {
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.6, ramp: [0.7, 1] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.46 }),
        bass: melody('-:64 | 4:16 | 6:16 | 5:16 | 1:16', { octave: 2, gate: 0.9, vel: 0.56 }),
        stars: melody("-:16 | -:8 2':8 | -:16 | -:12 1':4 | -:16 | -:8 3':8 | -:16 | -:12 5:4", { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'stars underfoot',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: SKY_CHORDS,
      parts: {
        sky: melody(SKY, { octave: 4, gate: 0.95, vel: 0.54 }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: bassline('x...............', { octave: 2, gate: 0.9, vel: 0.62 }),
        kick: beat('x...............', { vel: 0.6 }),
        tamb: beat('....x.......x...', { vel: 0.44 }),
      },
    },
    {
      name: 'the sky, said twice',
      kind: 'verse',
      bars: 16,
      intensity: 0.52,
      chords: SKY_CHORDS,
      parts: {
        sky: melody(SKY, { octave: 4, gate: 0.95, vel: 0.54 }),
        water: melody(mirror(SKY), { octave: 3, gate: 0.95, vel: 0.5 }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.5 }),
        strummed: strum('D.....d.u...d.u.', { octave: 3, voicing: 'open', gate: 3, vel: 0.44, spread: 0.4 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: bassline('x.......x.......', { octave: 2, gate: 0.9, vel: 0.64 }),
        kick: beat(KICK, { vel: 0.7 }),
        snare: beat(SNARE, { vel: 0.56 }),
        hat: beat(HAT, { vel: 0.44 }),
        tamb: beat('....x.......x...', { vel: 0.44 }),
      },
    },
    {
      name: 'walking out on it',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['ii', 'ii', 'IV', 'IV', 'ii', 'IV', 'V', 'V'],
      parts: {
        sky: melody("2:8 4:8 | 6:16 | 4:8 6:8 | 1':16 | 2':8 4':8 | 6':16 | 5':8 7:8 | 2':16", { octave: 4, gate: 0.95, vel: 0.52 }),
        water: melody("6:16 | 4:8 2:8 | 1':16 | 6:8 4:8 | 6:16 | 4:8 1':8 | 7:16 | 5:8 2:8", { octave: 3, gate: 0.95, vel: 0.46 }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.5, ramp: [0.8, 1] }),
        strummed: strum('D.d.d.d.D.d.d.du', { octave: 3, voicing: 'open', gate: 1.8, vel: 0.44, spread: 0.3 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.8, vel: 0.62 }),
        kick: beat('x...x...x...x...', { vel: 0.68, ramp: [0.6, 1] }),
        snare: beat('....x.......x...', { vel: 0.56, ramp: [0.5, 1], fillLastBar: '....x...x.x.xxxx' }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.44, ramp: [0.5, 1] }),
        riser: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'both skies',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...FAR_CHORDS, ...SKY_CHORDS],
      parts: {
        crash: once({ dur: 8, vel: 0.6 }),
        sky: melody(FAR + ' | ' + SKY, { octave: 4, gate: 0.95, vel: 0.56 }),
        water: melody(mirror(FAR) + ' | ' + mirror(SKY), { octave: 3, gate: 0.95, vel: 0.52 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.52 }),
        strummed: strum('D.d.d.duD.d.d.du', { octave: 3, voicing: 'open', gate: 1.8, vel: 0.48, spread: 0.3 }),
        stars: arp({ rate: 2, octave: 5, span: 1, order: 'random', vel: 0.3, gate: 2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.8, vel: 0.68 }),
        kick: beat(KICK, { vel: 0.78 }),
        snare: beat(SNARE, { vel: 0.64 }),
        hat: beat(HAT, { vel: 0.48 }),
        open: beat(OPEN, { vel: 0.5 }),
        tamb: beat('x.xxx.xxx.xxx.xx', { vel: 0.4 }),
      },
    },
    {
      name: 'only the water',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: SKY_CHORDS,
      parts: {
        water: melody(mirror(SKY), { octave: 3, gate: 0.95, vel: 0.5 }),
        ring: riff('x...x...x...x...', [1, 8, 5, 10], { octave: 3, gate: 3.4, vel: 0.52 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        bass: bassline('x...............', { octave: 2, gate: 0.9, vel: 0.54 }),
        stars: melody("-:8 5:8 | -:16 | -:12 3':4 | -:16 | -:8 1':8 | -:16 | -:12 2':4 | -:16", { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'no up, no down',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...FAR_CHORDS, ...SKY_CHORDS],
      parts: {
        crash: once({ dur: 8, vel: 0.6 }),
        sky: melody(mirror(FAR) + ' | ' + SKY, { octave: 4, gate: 0.95, vel: 0.56 }),
        water: melody(FAR + ' | ' + mirror(SKY), { octave: 3, gate: 0.95, vel: 0.52 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.54 }),
        strummed: strum('D.d.d.duD.d.d.du', { octave: 3, voicing: 'open', gate: 1.8, vel: 0.5, spread: 0.3 }),
        stars: [arp({ rate: 2, octave: 5, span: 1, order: 'random', vel: 0.3, gate: 2 }), melody('-:128 | ' + SKY, { octave: 5, vel: 0.34 })],
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.8, vel: 0.7 }),
        kick: beat(KICK, { vel: 0.8 }),
        snare: beat(SNARE, { vel: 0.66 }),
        hat: beat(HAT, { vel: 0.5 }),
        open: beat(OPEN, { vel: 0.5 }),
        tamb: beat('x.xxx.xxx.xxx.xx', { vel: 0.42 }),
      },
    },
    {
      name: 'the first grey',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: SKY_CHORDS,
      parts: {
        sky: melody(SKY, { octave: 4, gate: 0.95, vel: 0.5, ramp: [1, 0.7] }),
        ring: riff(RING, RING_DEGREES, { octave: 3, gate: 1.8, vel: 0.5, ramp: [1, 0.6] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: bassline('x...............', { octave: 2, gate: 0.9, vel: 0.58 }),
        tamb: beat('....x.......x...', { vel: 0.4, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
