import { beat, composition, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "Hammock Hour": the hot part of the afternoon, C major at 84 BPM. An organ skanks on the
 * off-beats, the bass waits for the third beat and then says its piece, steel pans carry a tune
 * that never hurries and a rim click sits where a snare would; nothing builds, it just sways.
 * Original composition for Prismfall.
 */
export default composition({
  id: 'tradewind-cove-hammock-hour',
  title: 'Hammock Hour',
  bpm: 84,
  beatsPerBar: 4,
  key: 'C',
  scale: 'major',
  swing: 0.2,
  space: { decay: 2.2, wet: 0.26, damping: 0.5 },
  stinger: 'pans',
  instruments: {
    pans: { kind: 'bell', ratio: 2, index: 2.4, decay: 0.9, gain: 0.372, pan: -0.15, reverb: 0.4, delay: 0.2 },
    pans2: { kind: 'bell', ratio: 2, index: 1.8, decay: 0.8, gain: 0.232, pan: 0.3, reverb: 0.4, layer: 0.45 },
    organ: { kind: 'organ', voices: 4, cutoff: 2600, release: 0.06, gain: 0.31, pan: 0.2, reverb: 0.25 },
    guitar: { kind: 'guitar', decay: 0.35, cutoff: 2400, gain: 0.279, pan: -0.3, reverb: 0.25, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 340, envAmount: 1, decay: 0.3, gain: 0.681 },
    kick: { kind: 'kick', tone: 100, decay: 0.3, gain: 0.836 },
    rim: { kind: 'perc', gain: 0.279, pan: 0.1, reverb: 0.3 },
    hat: { kind: 'hat', tone: 8200, decay: 0.035, gain: 0.201, pan: 0.25 },
    shaker: { kind: 'shaker', tone: 5600, gain: 0.201, pan: -0.25, layer: 0.3 },
    conga: { kind: 'tom', tone: 180, decay: 0.16, gain: 0.341, pan: 0.3, layer: 0.5 },
    surf: { kind: 'crash', tone: 2800, decay: 2.4, gain: 0.108, reverb: 0.5 },
  },
  sections: [
    {
      name: 'shade',
      kind: 'intro',
      bars: 4,
      intensity: 0.26,
      chords: ['I', 'IV', 'I', 'V'],
      parts: {
        surf: once({ dur: 16, vel: 0.5 }),
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 0.9, vel: 0.46 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.45, ramp: [0.3, 1] }),
      },
    },
    {
      name: 'the sway',
      kind: 'verse',
      bars: 16,
      intensity: 0.44,
      chords: ['I', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'],
      parts: {
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 0.9, vel: 0.48 }),
        bass: riff('........x.x..x..', [1, 3, 5], { octave: 2, gate: 0.9 }),
        kick: beat('........x.......'),
        rim: beat('....x.......x...', { vel: 0.6 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
        pans: melody("5:6 3:2 1:4 3:4 | 6:4 4:4 1':8 | 5:6 3:2 1:8 | 7:4 5:4 2:8 | 6:6 3:2 1:4 3:4 | 6:4 4:4 1':8 | 5:4 3:4 2:4 1:4 | 2:12 -:4", { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'a breeze',
      kind: 'verse',
      bars: 16,
      intensity: 0.56,
      chords: ['IV', 'I', 'IV', 'V', 'vi', 'iii', 'IV', 'V'],
      parts: {
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 0.9, vel: 0.48 }),
        guitar: stab('..x..x....x..x..', { octave: 3, voicing: 'close', gate: 0.7, vel: 0.44 }),
        bass: riff('........x.x..x..', [1, 3, 5], { octave: 2, gate: 0.9 }),
        kick: beat('........x.......'),
        rim: beat('....x.......x...', { vel: 0.6 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
        shaker: beat('..x...x...x...x.', { vel: 0.5 }),
        pans: melody("6:6 4:2 1:4 4:4 | 5:4 3:4 1':8 | 6:6 1':2 6:4 4:4 | 7:4 5:4 2':8 | 1':6 6:2 3:4 6:4 | 5:4 3:4 7:8 | 6:4 4:4 1':4 6:4 | 5:12 -:4", { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'eyes closed',
      kind: 'break',
      bars: 4,
      intensity: 0.22,
      chords: ['vi', 'IV', 'I', 'V'],
      parts: {
        surf: once({ dur: 16, vel: 0.5 }),
        organ: stab('x...............', { octave: 3, voicing: 'open', gate: 12, vel: 0.44 }),
        pans: melody("3:8 1:8 | 6:8 4:8 | 5:8 3:8 | 2:16", { octave: 5, vel: 0.44 }),
      },
    },
    {
      name: 'hammock hour',
      kind: 'drop',
      bars: 16,
      intensity: 0.76,
      chords: ['I', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'],
      parts: {
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 0.9, vel: 0.5 }),
        guitar: stab('..x..x....x..x..', { octave: 3, voicing: 'close', gate: 0.7, vel: 0.44 }),
        bass: riff('........x.x..x.x', [1, 3, 5, 6], { octave: 2, gate: 0.9 }),
        kick: beat('........x.......'),
        rim: beat('....x.......x...', { vel: 0.6 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
        shaker: beat('..x...x...x...x.', { vel: 0.5 }),
        conga: melody("-:6 5:2 -:2 3:2 5:4 | -:6 5:2 3:2 1:2 3:4", { octave: 3, vel: 0.5 }),
        pans: melody("5:6 3:2 1:4 3:4 | 6:4 4:4 1':8 | 5:6 3:2 1:8 | 7:4 5:4 2:8 | 6:6 3:2 1:4 3:4 | 6:4 4:4 1':8 | 5:4 3:4 2:4 1:4 | 1:12 -:4", { octave: 5, vel: 0.52 }),
        pans2: melody("3:6 1:2 5,:4 1:4 | 4:4 1:4 6:8 | 3:6 1:2 5,:8 | 5:4 2:4 7,:8 | 3:6 1:2 6,:4 1:4 | 4:4 1:4 6:8 | 3:4 1:4 7,:4 5,:4 | 5,:12 -:4", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'the sun goes round',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: ['I', 'IV', 'I', 'V', 'I', 'IV', 'I', 'I'],
      parts: {
        surf: once({ step: 64, dur: 16, vel: 0.5 }),
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 0.9, vel: 0.44 }),
        bass: riff('........x.x.....', [1, 5], { octave: 2, gate: 0.9 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.45, ramp: [1, 0.2] }),
        pans: melody("5:8 3:8 | 6:8 4:8 | 5:8 3:8 | 2:16 | 5:8 3:8 | 6:8 4:8 | 3:8 1:8 | 1:16", { octave: 5, vel: 0.44, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
