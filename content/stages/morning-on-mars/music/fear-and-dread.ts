import { arp, beat, composition, euclid, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Fear and Dread": the two little moons of Mars bear the names of the war god's sons, Phobos and Deimos.
 * Phobos races round so close to the ground that he comes up in the west and is through with the sky in
 * four hours; Deimos takes four times as long for his way. So both of them sing one and the same tune
 * here, and one sings it four times while the other gets through it once: an old kind of canon, in which
 * the slow voice is the bass of the quick one. Drums as on a long march over hard sand.
 *
 * D dorian at 126. Original composition for Prismfall.
 */

/** The tune, sixteen notes. */
export const TUNE = [1, 5, 4, 3, 5, 7, 5, 4, 8, 7, 5, 7, 4, 5, 3, 1] as const;
/** As one of the moons sings it: every note so many sixteenths long. */
export const sung = (steps: number): string => TUNE.map((d) => `${d}:${steps}`).join(' ');

const MARCH = 'x..x..x.x..x..x.';

export default composition({
  id: 'morning-on-mars-fear-and-dread',
  title: 'Fear and Dread',
  bpm: 126,
  beatsPerBar: 4,
  key: 'D',
  scale: 'dorian',
  swing: 0.04,
  space: { decay: 2.8, wet: 0.28, damping: 0.45 },
  stinger: 'phobos',
  instruments: {
    phobos: { kind: 'pluck', wave: 'sawtooth', cutoff: 2600, resonance: 2.5, envAmount: 2, decay: 0.32, gain: 1.05, pan: 0.32, reverb: 0.3, delay: 0.28 },
    deimos: { kind: 'bass', wave: 'sawtooth', cutoff: 720, resonance: 1.6, envAmount: 1.1, attack: 0.01, release: 0.24, gain: 0.7, drive: 0.25 },
    shadow: { kind: 'brass', attack: 0.09, release: 0.5, cutoff: 1800, gain: 0.72, pan: -0.15, reverb: 0.45, layer: 0.45 },
    haze: { kind: 'pad', attack: 1.1, release: 2.2, cutoff: 1800, detune: 12, gain: 0.5, reverb: 0.6, duck: 0.4 },
    glint: { kind: 'mallet', ratio: 4, index: 0.8, decay: 0.5, gain: 0.7, pan: -0.38, reverb: 0.4, delay: 0.3, layer: 0.35 },
    strings: { kind: 'strings', attack: 0.25, release: 0.8, cutoff: 4400, gain: 0.66, reverb: 0.5, layer: 0.5 },
    kick: { kind: 'kick', tone: 54, decay: 0.3, gain: 0.54 },
    skins: { kind: 'tom', tone: 118, decay: 0.24, gain: 0.68, pan: -0.25, reverb: 0.25 },
    deep: { kind: 'tom', tone: 74, decay: 0.36, gain: 0.5, pan: 0.2, reverb: 0.3 },
    snap: { kind: 'clap', tone: 1500, decay: 0.16, gain: 0.5, reverb: 0.3, layer: 0.5 },
    grit: { kind: 'shaker', tone: 7200, decay: 0.06, gain: 0.4, pan: 0.35, layer: 0.25 },
    hat: { kind: 'hat', tone: 8200, decay: 0.05, gain: 0.34, pan: -0.3, layer: 0.55 },
    wind: { kind: 'riser', gain: 0.15, reverb: 0.4 },
    dust: { kind: 'crash', tone: 4600, decay: 1.9, gain: 0.28, reverb: 0.4 },
  },
  sections: [
    {
      name: 'tracks in the sand',
      kind: 'intro',
      bars: 8,
      intensity: 0.3,
      chords: ['i', 'i', 'i', 'i', 'VII', 'VII', 'IV', 'IV'],
      parts: {
        deep: beat(MARCH, { vel: 0.55, ramp: [0.4, 1] }),
        grit: beat('..x...x...x...x.', { vel: 0.6 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        deimos: melody('1:32 | 1:32 | 7,:32 | 4,:32', { octave: 2, vel: 0.5, gate: 0.92 }),
      },
    },
    {
      name: 'Phobos comes up in the west',
      kind: 'verse',
      bars: 16,
      intensity: 0.48,
      chords: ['i', 'i', 'IV', 'IV', 'i', 'i', 'VII', 'i'],
      parts: {
        phobos: melody(sung(2), { octave: 4, vel: 0.5, gate: 0.8 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        kick: beat('x.......x.......', { vel: 0.8 }),
        deep: beat('...x..x....x..o.', { vel: 0.6 }),
        grit: beat('..x...x...x...x.', { vel: 0.65 }),
        glint: euclid(5, 16, { vel: 0.3 }),
      },
    },
    {
      name: 'Deimos hangs over the canyon',
      kind: 'verse',
      bars: 16,
      intensity: 0.62,
      chords: ['i', 'v', 'IV', 'v', 'VII', 'VII', 'IV', 'i'],
      parts: {
        phobos: melody(sung(2), { octave: 4, vel: 0.5, gate: 0.8 }),
        deimos: melody(sung(8), { octave: 2, vel: 0.66, gate: 0.86 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.32 }),
        kick: beat('x...x...x...x...', { vel: 0.8 }),
        skins: beat('......x...x..x..', { vel: 0.55 }),
        deep: beat('...x.......x....', { vel: 0.6 }),
        grit: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        glint: arp({ rate: 4, octave: 5, span: 1, order: 'pendulum', vel: 0.34, gate: 1.2 }),
      },
    },
    {
      name: 'an eclipse',
      kind: 'break',
      bars: 8,
      intensity: 0.28,
      chords: ['vi', 'vi', 'III', 'III', 'IV', 'IV', 'v', 'v'],
      parts: {
        haze: hold({ octave: 3, voicing: 'spread', vel: 0.62, every: 2 }),
        phobos: melody(sung(4), { octave: 5, vel: 0.6, gate: 1.4 }),
        deep: beat('x...............', { vel: 0.6 }),
        wind: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'dust devil',
      kind: 'drop',
      bars: 32,
      intensity: 0.88,
      chords: ['i', 'v', 'IV', 'v', 'VII', 'VII', 'IV', 'i'],
      parts: {
        phobos: melody(sung(2), { octave: 4, vel: 0.56, gate: 0.8 }),
        deimos: melody(sung(8), { octave: 2, vel: 0.72, gate: 0.86 }),
        shadow: melody(sung(8), { octave: 3, vel: 0.44, gate: 0.96 }),
        strings: melody("5:32 | 7:16 5:16 | 4:32 | 5:16 1':16 | 7:32 | 2':16 7:16 | 6:32 | 5:16 3:16", { octave: 5, vel: 0.4, gate: 0.98 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        kick: beat('X...x...x...x.x.', { vel: 0.85 }),
        skins: beat('..o...x...x..xo.', { vel: 0.62, fillLastBar: 'x.xxx.xxx.xxxxxx' }),
        deep: beat('...x.......x..o.', { vel: 0.65 }),
        snap: beat('....x.......x...', { vel: 0.7 }),
        grit: beat('x.x.x.x.x.x.x.x.', { vel: 0.55 }),
        hat: beat('..x...x...x...x.', { vel: 0.6 }),
        glint: arp({ rate: 2, octave: 5, span: 1, order: 'updown', vel: 0.32, gate: 0.9 }),
        dust: once({ vel: 0.7, dur: 16 }),
      },
    },
    {
      name: 'both go down',
      kind: 'bridge',
      bars: 8,
      intensity: 0.46,
      chords: ['i', 'i', 'VII', 'VII', 'IV', 'IV', 'i', 'i'],
      parts: {
        deimos: riff('x..x..x.........', [1, 1, 5], { octave: 2, gate: 0.8, vel: 0.6 }),
        phobos: melody(sung(4), { octave: 4, vel: 0.44, gate: 1.1, ramp: [1, 0.6] }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        kick: beat('x.......x.......', { vel: 0.75 }),
        deep: beat(MARCH, { vel: 0.5, ramp: [1, 0.6] }),
        grit: beat('..x...x...x...x.', { vel: 0.55 }),
      },
    },
  ],
  loopFrom: 1,
});
