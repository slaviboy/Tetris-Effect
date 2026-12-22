import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Sea Glass": slow and wide, E major in six at 68 BPM. A harp rolls a figure that rises for three
 * beats and falls for three, a choir holds one chord per bar and a bell marks where the wave turns;
 * a low string line arrives in the second half. Almost no percussion: one low drum, twice a bar,
 * when the tide is highest. Original composition for Prismfall.
 */
export default composition({
  id: 'luminous-tide-sea-glass',
  title: 'Sea Glass',
  bpm: 68,
  beatsPerBar: 6,
  key: 'E',
  scale: 'major',
  swing: 0,
  space: { decay: 5, wet: 0.46, damping: 0.35 },
  stinger: 'harp',
  instruments: {
    harp: { kind: 'guitar', decay: 2.4, cutoff: 4400, gain: 0.452, pan: -0.2, reverb: 0.6, delay: 0.2 },
    glass: { kind: 'bell', ratio: 5.6, index: 0.8, decay: 3, gain: 0.191, pan: 0.3, reverb: 0.75, delay: 0.3, layer: 0.3 },
    choir: { kind: 'choir', attack: 1.8, release: 3.4, gain: 0.33, reverb: 0.75 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 8, cutoff: 1200, attack: 2, release: 4, gain: 0.348, reverb: 0.7 },
    cello: { kind: 'strings', wave: 'sawtooth', voices: 2, detune: 5, cutoff: 700, attack: 0.5, release: 1.6, gain: 0.452, reverb: 0.55, layer: 0.35 },
    flute: { kind: 'flute', index: 1, attack: 0.1, gain: 0.348, pan: 0.15, reverb: 0.7, glide: 0.08, layer: 0.45 },
    sub: { kind: 'sub', attack: 0.05, release: 0.8, gain: 0.521 },
    drum: { kind: 'tom', tone: 66, decay: 0.5, gain: 0.5, reverb: 0.5, layer: 0.4 },
    tide: { kind: 'shaker', tone: 2600, decay: 0.5, gain: 0.122, reverb: 0.6, layer: 0.4 },
  },
  sections: [
    {
      name: 'low tide',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['I', 'vi', 'IV', 'V'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.42, gate: 2, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'the tideline',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.34 }),
        sub: riff('x.......................', [1], { octave: 1, gate: 0.95, vel: 0.55 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.42, gate: 2 }),
        glass: melody("5:12 3:12 | 1':12 6:12 | 6:12 4:12 | 7:12 5:12 | 5:12 1':12 | 7:12 5:12 | 6:12 1':12 | 2':24", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'what the water kept',
      kind: 'verse',
      bars: 8,
      intensity: 0.5,
      chords: ['IV', 'I', 'IV', 'V', 'vi', 'iii', 'IV', 'V'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        sub: riff('x...........x...........', [1, 5], { octave: 1, gate: 0.95, vel: 0.55 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'pendulum', vel: 0.42, gate: 2 }),
        cello: melody("4:12 6:12 | 5:12 3:12 | 4:12 1':12 | 7:12 5:12 | 6:12 3:12 | 5:12 7:12 | 6:12 4:12 | 5:24", { octave: 3, vel: 0.44 }),
        tide: beat('............x...........', { vel: 0.5 }),
        flute: melody("6:8 1':8 6:8 | 5:12 3:12 | 6:8 4:8 1':8 | 2':12 7:12 | 1':8 3':8 1':8 | 7:12 5:12 | 6:8 4:8 6:8 | 5:24", { octave: 5, vel: 0.42 }),
      },
    },
    {
      name: 'slack water',
      kind: 'break',
      bars: 4,
      intensity: 0.18,
      chords: ['vi', 'IV', 'I', 'V'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        glass: melody("3:12 1:12 | 6:12 4:12 | 5:12 3:12 | 2:24", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'sea glass',
      kind: 'drop',
      bars: 8,
      intensity: 0.66,
      chords: ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        sub: riff('x...........x...........', [1, 5], { octave: 1, gate: 0.95, vel: 0.6 }),
        harp: arp({ rate: 1, octave: 3, span: 3, order: 'updown', vel: 0.5, gate: 1.4, accent: 0.25 }),
        cello: melody("1:12 3:12 | 6,:12 1:12 | 4:12 6:12 | 5:12 7:12 | 1:12 5:12 | 3:12 7:12 | 4:12 1':12 | 5:24", { octave: 3, vel: 0.46 }),
        tide: beat('....x...x...x...x...x...', { vel: 0.5 }),
        drum: beat('x...........x...........', { vel: 0.7 }),
        glass: arp({ rate: 2, octave: 5, span: 1, order: 'down', vel: 0.36, gate: 1.6 }),
        flute: melody("5:8 3:8 5:8 | 1':12 6:12 | 6:8 4:8 6:8 | 2':12 7:12 | 3':8 1':8 5:8 | 7:12 5:12 | 6:8 1':8 4':8 | 2':24", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'the tide goes out',
      kind: 'outro',
      bars: 4,
      intensity: 0.18,
      chords: ['I', 'vi', 'IV', 'I'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.32 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.4, gate: 2, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
