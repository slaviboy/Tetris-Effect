import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Moss and Moonlight": a lullaby for the forest in F major at 72 BPM. A soft guitar rocks between
 * two chords, a flute sings the tune and a wordless choir hums underneath; small bells answer from
 * the trees, and there are no drums at all until a heartbeat in the last verse. Original
 * composition for Prismfall.
 */
export default composition({
  id: 'enchanted-wilderness-moss-and-moonlight',
  title: 'Moss and Moonlight',
  bpm: 72,
  beatsPerBar: 4,
  key: 'F',
  scale: 'major',
  swing: 0.05,
  space: { decay: 4.4, wet: 0.42, damping: 0.4 },
  stinger: 'guitar',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.8, cutoff: 2600, gain: 0.369, pan: -0.2, reverb: 0.5, delay: 0.15 },
    flute: { kind: 'flute', index: 1.2, gain: 0.32, pan: 0.1, reverb: 0.65, glide: 0.06 },
    choir: { kind: 'choir', attack: 1.6, release: 3, gain: 0.221, reverb: 0.75 },
    bells: { kind: 'bell', ratio: 4.2, index: 1, decay: 2.4, gain: 0.135, pan: 0.3, reverb: 0.7, delay: 0.35, layer: 0.3 },
    harp: { kind: 'guitar', decay: 2.4, cutoff: 5000, gain: 0.197, pan: 0.25, reverb: 0.65, layer: 0.45 },
    bass: { kind: 'sub', attack: 0.04, release: 0.5, gain: 0.394 },
    heart: { kind: 'kick', tone: 70, decay: 0.3, gain: 0.418, layer: 0.5 },
    leaves: { kind: 'shaker', tone: 5200, decay: 0.12, gain: 0.123, pan: -0.3, layer: 0.4 },
  },
  sections: [
    {
      name: 'dusk',
      kind: 'intro',
      bars: 4,
      intensity: 0.18,
      chords: ['I', 'IV', 'I', 'IV'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.42, gate: 1.8, ramp: [0.5, 1] }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.3, every: 2 }),
      },
    },
    {
      name: 'the clearing',
      kind: 'verse',
      bars: 16,
      intensity: 0.34,
      chords: ['I', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.42, gate: 1.8 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.32 }),
        bass: riff('x...............', [1], { octave: 2, gate: 0.95, vel: 0.55 }),
        flute: melody("3:8 5:4 3:4 | 4:8 6:8 | 5:8 3:4 1:4 | 2:12 -:4 | 1:8 3:4 6:4 | 6:8 4:8 | 5:6 3:2 2:4 1:4 | 2:12 -:4 | 3:8 5:4 1':4 | 6:8 4:8 | 5:8 3:4 5:4 | 2:12 -:4 | 6:8 5:4 3:4 | 4:8 1:8 | 3:6 2:2 1:8 | 1:12 -:4", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'fireflies wake',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: ['IV', 'I', 'IV', 'V', 'vi', 'iii', 'IV', 'V'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'pendulum', vel: 0.42, gate: 1.8 }),
        harp: arp({ rate: 4, octave: 5, span: 1, order: 'up', vel: 0.34, gate: 3 }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.34 }),
        bass: riff('x.........x.....', [1, 5], { octave: 2, gate: 0.9, vel: 0.55 }),
        leaves: beat('....x.......x...', { vel: 0.5 }),
        bells: melody("-:12 5:4 | -:12 3:4 | -:12 6:4 | -:8 5:4 2:4 | -:12 3:4 | -:12 5:4 | -:12 4:4 | -:8 7:4 5:4", { octave: 5, vel: 0.36 }),
        flute: melody("6:8 4:4 1:4 | 5:8 3:8 | 6:8 1':4 6:4 | 5:12 -:4 | 3:8 1:4 6,:4 | 5:8 3:8 | 4:6 6:2 4:4 1:4 | 2:12 -:4 | 6:8 4:4 6:4 | 5:8 1':8 | 1':8 6:4 4:4 | 5:12 -:4 | 6:8 3:4 1:4 | 7:8 5:8 | 4:6 3:2 2:4 1:4 | 2:12 -:4", { octave: 5, vel: 0.48 }),
      },
    },
    {
      name: 'holding still',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['vi', 'vi', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.36, every: 2 }),
        harp: melody("1:4 3:4 6:8 | -:16 | 1:4 4:4 6:8 | -:16 | 1:4 3:4 5:8 | -:16 | 2:4 5:4 7:8 | -:16", { octave: 4, vel: 0.4 }),
        bells: melody("-:16 | 3:8 1:8 | -:16 | 6:8 4:8 | -:16 | 5:8 3:8 | -:16 | 2:16", { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'moonlight',
      kind: 'drop',
      bars: 16,
      intensity: 0.66,
      chords: ['I', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'],
      parts: {
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.44, gate: 1.8 }),
        harp: arp({ rate: 2, octave: 5, span: 1, order: 'updown', vel: 0.32, gate: 2 }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.36 }),
        bass: riff('x.........x.....', [1, 5], { octave: 2, gate: 0.9, vel: 0.6 }),
        heart: beat('x..x............', { vel: 0.7 }),
        leaves: beat('....x.......x...', { vel: 0.5 }),
        bells: melody("-:12 5:4 | -:12 6:4 | -:12 3:4 | -:8 5:4 2:4 | -:12 3:4 | -:12 6:4 | -:12 5:4 | -:8 7:4 5:4", { octave: 5, vel: 0.36 }),
        flute: melody("3:8 5:4 3:4 | 4:8 6:8 | 5:8 3:4 1:4 | 2:12 -:4 | 1:8 3:4 6:4 | 6:8 4:8 | 5:6 3:2 2:4 1:4 | 2:12 -:4 | 3:8 5:4 1':4 | 6:8 4:8 | 5:8 3:4 5:4 | 2:12 -:4 | 6:8 5:4 3:4 | 4:8 1:8 | 3:6 2:2 1:8 | 1:12 -:4", { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'asleep',
      kind: 'outro',
      bars: 8,
      intensity: 0.2,
      chords: ['I', 'IV', 'I', 'IV', 'I', 'IV', 'I', 'I'],
      parts: {
        guitar: arp({ rate: 4, octave: 3, span: 2, order: 'updown', vel: 0.4, gate: 3.5, ramp: [1, 0.5] }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.32, every: 2 }),
        flute: melody("3:8 5:8 | 4:12 -:4 | 3:8 1:8 | 6,:12 -:4 | 3:8 5:8 | 4:8 6:8 | 5:8 3:8 | 1:16", { octave: 5, vel: 0.42, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
