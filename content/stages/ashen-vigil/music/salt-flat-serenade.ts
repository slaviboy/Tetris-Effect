import { beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "Salt Flat Serenade": a slow dance with nobody left to dance it, Eb major in a twelve-eight sway
 * at 76 BPM. An electric piano turns the same four chords in triplets, a round bass walks under
 * brushes, a vibraphone states the tune and a theremin sings it back, sweet and a little unsteady;
 * the band stops for the light on the horizon, then plays the last chorus as if nothing had
 * happened. Original composition for Prismfall.
 */

/** The tune (8 bars over I vi IV V twice): a falling third, then the same shape a step higher. */
const TUNE = "3:6 2:2 1:4 3:2 5:2 | 6:8 5:4 3:4 | 4:6 3:2 2:4 4:2 6:2 | 7:8 6:4 4:4 | 3:6 2:2 1:4 3:2 5:2 | 1':8 7:4 6:4 | 6:6 5:2 4:4 3:2 1:2 | 2:12 -:4";

/** The bass walk, written out per chord so the sixth sits under the keynote: root, fifth, and a pickup on the last triplet. */
const WALK: Record<string, string> = { I: '1:8 5:6 7,:2', vi: '6,:8 3:6 5:2', IV: "4:8 1':6 6:2", V: "5:8 2':6 7:2", ii: '2:8 6:6 4:2', iii: '3:8 7:6 5:2' };
const walk = (chords: readonly string[]): string => chords.map((chord) => WALK[chord] as string).join(' | ');

export default composition({
  id: 'ashen-vigil-salt-flat-serenade',
  title: 'Salt Flat Serenade',
  bpm: 76,
  beatsPerBar: 4,
  key: 'Eb',
  scale: 'major',
  swing: 0.33,
  shuffle: 0.67,
  space: { decay: 3.4, wet: 0.34, damping: 0.5 },
  stinger: 'vibes',
  instruments: {
    keys: { kind: 'epiano', ratio: 2, index: 1.2, decay: 1.1, gain: 0.414, pan: -0.2, reverb: 0.35 },
    vibes: { kind: 'mallet', ratio: 4, index: 1.3, decay: 1.6, gain: 0.414, pan: 0.25, reverb: 0.55, delay: 0.25 },
    theremin: { kind: 'lead', wave: 'sine', voices: 2, detune: 7, cutoff: 3200, envAmount: 0.3, attack: 0.12, decay: 2, release: 0.35, gain: 0.469, pan: 0.05, reverb: 0.55, delay: 0.2, glide: 0.14 },
    choir: { kind: 'choir', attack: 1.2, release: 2.6, gain: 0.276, reverb: 0.75, layer: 0.3 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1400, attack: 1.2, release: 2.8, gain: 0.276, reverb: 0.65, layer: 0.45 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.718 },
    kick: { kind: 'kick', tone: 80, decay: 0.26, gain: 0.718 },
    brush: { kind: 'snare', tone: 210, decay: 0.12, gain: 0.276, reverb: 0.4 },
    ride: { kind: 'hat', tone: 6400, decay: 0.07, gain: 0.34, pan: 0.3, layer: 0.35 },
    farSun: { kind: 'impact', gain: 0.552, reverb: 0.95 },
  },
  sections: [
    {
      name: 'needle down',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.46 }),
        bass: melody('-:16 | -:16 | 4:8 4:6 6:2 | 5:8 5:4 7:4', { octave: 2, vel: 0.6 }),
      },
    },
    {
      name: 'first dance',
      kind: 'verse',
      bars: 8,
      intensity: 0.4,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.46 }),
        bass: melody(walk(['I', 'vi', 'IV', 'V']), { octave: 2, gate: 0.8, vel: 0.66 }),
        kick: beat('x.......x.......', { vel: 0.8 }),
        brush: beat('....x.......x...', { vel: 0.7 }),
        vibes: melody(TUNE, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'her hand in his',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: ['I', 'vi', 'ii', 'V', 'I', 'vi', 'IV', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.46 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        bass: melody(walk(['I', 'vi', 'ii', 'V', 'I', 'vi', 'IV', 'V']), { octave: 2, gate: 0.8, vel: 0.66 }),
        kick: beat('x.......x.....x.', { vel: 0.8 }),
        brush: beat('....x.......x...', { vel: 0.7 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        theremin: melody(TUNE, { octave: 4, vel: 0.52 }),
        vibes: melody("-:16 | -:8 3':1 1':1 6:2 3:4 | -:16 | -:8 4':1 2':1 7:2 5:4 | -:16 | -:8 3':1 1':1 6:2 1':4 | -:16 | -:4 5:1 7:1 2':2 4':8", { octave: 4, vel: 0.42 }),
      },
    },
    {
      name: 'the turn',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.48 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.38, every: 2 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: melody(walk(['IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V']), { octave: 2, gate: 0.8, vel: 0.66 }),
        kick: beat('x.......x.....x.', { vel: 0.8, ramp: [0.7, 1] }),
        brush: beat('....x.......x...', { vel: 0.7, fillLastBar: '....x...x.x.xxx.' }),
        ride: beat('xxx.xxx.xxx.xxx.', { vel: 0.45, ramp: [0.5, 1] }),
        theremin: melody("6:8 1':8 | 2':6 1':2 6:8 | 5:8 1':8 | 1':6 7:2 5:8 | 4:4 6:4 1':8 | 2':12 1':4 | 7:8 2':8 | 4':12 2':4", { octave: 4, vel: 0.52 }),
      },
    },
    {
      name: 'salt flat serenade',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.5 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(walk(['I', 'vi', 'IV', 'V']), { octave: 2, gate: 0.8, vel: 0.7 }),
        kick: beat('x.......x.....x.', { vel: 0.85 }),
        brush: beat('....x.......x...', { vel: 0.8 }),
        ride: beat('xxx.xxx.xxx.xxx.', { vel: 0.45 }),
        theremin: melody(TUNE, { octave: 5, vel: 0.5 }),
        vibes: riff('xxx.xxx.xxx.xxx.', [1, 3, 5, 8, 5, 3], { octave: 4, gate: 1.6, vel: 0.4 }),
      },
    },
    {
      name: 'a light on the horizon',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['vi', 'vi', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        keys: stab('x.......o.......', { octave: 3, voicing: 'close', gate: 7, vel: 0.46 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.48, every: 2 }),
        bass: melody('6,:16 | 6,:16 | 4:16 | 4:16 | 1:16 | 1:16 | 5:16 | 5:16', { octave: 2, gate: 0.9, vel: 0.5 }),
        farSun: once({ step: 64, dur: 16, vel: 0.55 }),
        vibes: melody("3:8 1:8 | 6,:12 -:4 | 4:8 1:8 | 6,:12 -:4 | 5:8 3:8 | 1:12 -:4 | 5:8 7:8 | 2':16", { octave: 5, vel: 0.52 }),
      },
    },
    {
      name: 'one more time around',
      kind: 'drop',
      bars: 8,
      intensity: 0.9,
      chords: ['IV', 'V', 'iii', 'vi', 'ii', 'V', 'I', 'I'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.5 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(walk(['IV', 'V', 'iii', 'vi', 'ii', 'V', 'I', 'I']), { octave: 2, gate: 0.8, vel: 0.7 }),
        kick: beat('x.......x.....x.', { vel: 0.85 }),
        brush: beat('....x.......x...', { vel: 0.8, fillLastBar: '....x...x.x.xxx.' }),
        ride: beat('xxx.xxx.xxx.xxx.', { vel: 0.45 }),
        theremin: melody("1':8 6:4 1':4 | 2':8 7:4 2':4 | 3':8 2':4 7:4 | 1':12 6:4 | 4':8 3':4 1':4 | 2':8 7:4 5:4 | 3':6 2':2 1':8 | 1':12 -:4", { octave: 4, vel: 0.54 }),
        vibes: riff('xxx.xxx.xxx.xxx.', [1, 3, 5, 8, 5, 3], { octave: 4, gate: 1.6, vel: 0.4 }),
      },
    },
    {
      name: 'lights down',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        keys: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'close', gate: 1.4, vel: 0.44 }),
        bass: melody(walk(['I', 'vi', 'IV', 'V']), { octave: 2, gate: 0.8, vel: 0.6 }),
        brush: beat('....x.......x...', { vel: 0.6, ramp: [1, 0.4] }),
        vibes: melody('3:6 2:2 1:8 | 1:8 6,:8 | 4:6 3:2 1:8 | 2:12 -:4', { octave: 5, vel: 0.46 }),
      },
    },
  ],
  loopFrom: 1,
});
