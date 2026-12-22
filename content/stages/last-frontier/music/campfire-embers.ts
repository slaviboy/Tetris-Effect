import { arp, beat, composition, hold, melody, riff, strum } from '@prismfall/sdk';

/**
 * "Campfire Embers": a slow waltz in A minor at 66 BPM, out past the last fence. One guitar picks
 * the chords, a reed organ carries a tune that keeps coming back to the same sad note, and a low
 * drum falls once a bar like a horse shifting its weight. Original composition for Prismfall.
 */
export default composition({
  id: 'last-frontier-campfire-embers',
  title: 'Campfire Embers',
  bpm: 66,
  beatsPerBar: 3,
  key: 'A',
  scale: 'minor',
  swing: 0.06,
  space: { decay: 3.4, wet: 0.34, damping: 0.5 },
  stinger: 'guitar',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.7, cutoff: 2800, gain: 0.465, pan: -0.2, reverb: 0.4 },
    second: { kind: 'guitar', decay: 1.2, cutoff: 3800, gain: 0.279, pan: 0.3, reverb: 0.45, delay: 0.2, layer: 0.4 },
    reed: { kind: 'organ', voices: 4, cutoff: 2000, attack: 0.09, release: 0.3, gain: 0.31, pan: 0.1, reverb: 0.5 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 3, detune: 9, cutoff: 1100, attack: 1.2, release: 2.8, gain: 0.279, reverb: 0.6, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 380, envAmount: 1, decay: 0.3, gain: 0.558 },
    drum: { kind: 'tom', tone: 70, decay: 0.5, gain: 0.465, reverb: 0.4 },
    crackle: { kind: 'shaker', tone: 3800, decay: 0.03, gain: 0.124, pan: 0.3, layer: 0.2 },
  },
  sections: [
    {
      name: 'kindling',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'v', 'v'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.44, gate: 1.9, ramp: [0.5, 1] }),
        crackle: beat('..x....x...x', { vel: 0.4, prob: 0.6 }),
      },
    },
    {
      name: 'the long day',
      kind: 'verse',
      bars: 16,
      intensity: 0.36,
      chords: ['i', 'i', 'iv', 'iv', 'VII', 'VII', 'III', 'v', 'i', 'i', 'iv', 'iv', 'VI', 'v', 'i', 'i'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.44, gate: 1.9 }),
        bass: riff('x...........', [1], { octave: 2, gate: 0.9 }),
        drum: beat('x...........', { vel: 0.6 }),
        crackle: beat('..x....x...x', { vel: 0.4, prob: 0.6 }),
        reed: melody("5:8 3:4 | 1:12 | 4:8 6:4 | 5:12 | 7:8 5:4 | 4:8 2:4 | 3:8 5:4 | 2:12 | 5:8 3:4 | 1:8 3:4 | 4:8 6:4 | 1':12 | 6:8 4:4 | 5:8 2:4 | 1:12 | 1:8 -:4", { octave: 4, vel: 0.46 }),
      },
    },
    {
      name: 'sparks',
      kind: 'verse',
      bars: 16,
      intensity: 0.52,
      chords: ['VI', 'VI', 'III', 'III', 'iv', 'iv', 'v', 'v', 'VI', 'VI', 'III', 'III', 'iv', 'v', 'i', 'i'],
      parts: {
        guitar: strum('d...d.u.d...', { octave: 3, gate: 2.4, vel: 0.46, spread: 0.4 }),
        second: arp({ rate: 2, octave: 4, span: 2, order: 'updown', vel: 0.36, gate: 1.6 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        bass: riff('x.......x...', [1, 5], { octave: 2, gate: 0.9 }),
        drum: beat('x...........', { vel: 0.6 }),
        crackle: beat('..x....x...x', { vel: 0.4, prob: 0.7 }),
        reed: melody("1':8 6:4 | 3:12 | 5:8 3:4 | 1:12 | 6:8 4:4 | 1:8 4:4 | 5:8 7:4 | 2':12 | 1':8 6:4 | 3:8 6:4 | 5:8 3:4 | 7:12 | 6:8 4:4 | 5:8 2:4 | 1:12 | 1:8 -:4", { octave: 4, vel: 0.5 }),
      },
    },
    {
      name: 'staring into it',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['i', 'i', 'VI', 'VI', 'iv', 'iv', 'v', 'v'],
      parts: {
        guitar: melody("1:4 5:4 1':4 | -:12 | 6,:4 3:4 6:4 | -:12 | 4:4 6:4 1':4 | -:12 | 5:4 7:4 2':4 | -:12", { octave: 3, vel: 0.44 }),
        second: melody("-:12 | 3:6 5:6 | -:12 | 1:6 3:6 | -:12 | 6:6 4:6 | -:12 | 2:12", { octave: 5, vel: 0.36 }),
        crackle: beat('..x....x...x', { vel: 0.4, prob: 0.6 }),
      },
    },
    {
      name: 'campfire embers',
      kind: 'drop',
      bars: 16,
      intensity: 0.66,
      chords: ['i', 'i', 'iv', 'iv', 'VII', 'VII', 'III', 'v', 'i', 'i', 'iv', 'iv', 'VI', 'v', 'i', 'i'],
      parts: {
        guitar: strum('D...d.u.d.u.', { octave: 3, gate: 2.2, vel: 0.56, spread: 0.3 }),
        second: arp({ rate: 2, octave: 4, span: 2, order: 'pendulum', vel: 0.36, gate: 1.6 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        bass: riff('x.......x...', [1, 5], { octave: 2, gate: 0.9 }),
        drum: beat('x...o...x...', { vel: 0.7 }),
        crackle: beat('..x.x..x..xx', { vel: 0.5 }),
        reed: melody("5:8 3:4 | 1:12 | 4:8 6:4 | 5:12 | 7:8 5:4 | 4:8 2:4 | 3:8 5:4 | 2:12 | 5:8 3:4 | 1':8 3':4 | 1':8 6:4 | 4:12 | 6:8 1':4 | 7:8 5:4 | 1':12 | 1':8 -:4", { octave: 4, vel: 0.52 }),
      },
    },
    {
      name: 'ash',
      kind: 'outro',
      bars: 8,
      intensity: 0.2,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'i', 'i'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.42, gate: 1.9, ramp: [1, 0.4] }),
        bass: riff('x...........', [1], { octave: 2, gate: 0.9 }),
        reed: melody("5:8 3:4 | 1:12 | 4:8 6:4 | 1:12 | 5:8 3:4 | 1:12 | 1:12 | -:12", { octave: 4, vel: 0.42, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
