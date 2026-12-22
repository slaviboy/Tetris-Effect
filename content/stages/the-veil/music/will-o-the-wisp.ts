import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Will-o'-the-Wisp": a light that keeps its distance, F# minor in three at 92 BPM. A bell figure
 * circles without landing, a breathy flute follows it a bar behind, low strings sway underneath and
 * a single soft drum marks every other bar; in the middle the light splits in two and they dance.
 * Original composition for Prismfall.
 */
export default composition({
  id: 'the-veil-will-o-the-wisp',
  title: "Will-o'-the-Wisp",
  bpm: 92,
  beatsPerBar: 3,
  key: 'F#',
  scale: 'minor',
  swing: 0.05,
  space: { decay: 5, wet: 0.46, damping: 0.4 },
  stinger: 'wisp',
  instruments: {
    wisp: { kind: 'bell', ratio: 4.3, index: 1.1, decay: 2, gain: 0.23, pan: -0.25, reverb: 0.65, delay: 0.4 },
    twin: { kind: 'bell', ratio: 5.7, index: 0.8, decay: 1.6, gain: 0.161, pan: 0.3, reverb: 0.7, delay: 0.5, layer: 0.4 },
    flute: { kind: 'flute', index: 2.2, attack: 0.12, release: 0.4, gain: 0.253, pan: 0.1, reverb: 0.7, glide: 0.1 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 14, cutoff: 1000, attack: 1.4, release: 3, gain: 0.253, reverb: 0.7 },
    harp: { kind: 'guitar', decay: 2, cutoff: 3600, gain: 0.207, pan: 0.2, reverb: 0.6, layer: 0.3 },
    choir: { kind: 'choir', attack: 2, release: 3.6, gain: 0.161, reverb: 0.8, layer: 0.5 },
    bass: { kind: 'sub', attack: 0.05, release: 0.7, gain: 0.367 },
    drum: { kind: 'tom', tone: 64, decay: 0.6, gain: 0.321, reverb: 0.55 },
    reeds: { kind: 'shaker', tone: 4200, decay: 0.16, gain: 0.092, pan: -0.3, layer: 0.35 },
  },
  sections: [
    {
      name: 'a light on the marsh',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: ['i', 'i', 'VI', 'VI', 'i', 'i', 'v', 'v'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        wisp: melody("5:4 1':4 7:4 | 5:12 | 6:4 1':4 3':4 | 1':12 | 5:4 1':4 7:4 | 3':12 | 2':4 7:4 5:4 | 2:12", { octave: 5, vel: 0.44 }),
      },
    },
    {
      name: 'follow',
      kind: 'verse',
      bars: 16,
      intensity: 0.36,
      chords: ['i', 'i', 'VI', 'VI', 'iv', 'iv', 'v', 'v'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        bass: riff('x.......................', [1], { octave: 2, gate: 0.95, vel: 0.55 }),
        drum: beat('x.......................', { vel: 0.6 }),
        wisp: melody("5:4 1':4 7:4 | 5:12 | 6:4 1':4 3':4 | 1':12 | 4:4 6:4 1':4 | 6:12 | 5:4 7:4 2':4 | 7:12 | 1':4 3':4 2':4 | 1':12 | 6:4 1':4 3':4 | 6:12 | 4:4 1':4 6:4 | 4:12 | 5:4 2':4 7:4 | 5:12", { octave: 5, vel: 0.46 }),
        flute: melody("-:12 | 5:4 1':4 7:4 | 5:12 | 6:4 1':4 3':4 | 1':12 | 4:4 6:4 1':4 | 6:12 | 5:4 7:4 2':4 | 7:12 | 1':4 3':4 2':4 | 1':12 | 6:4 1':4 3':4 | 6:12 | 4:4 1':4 6:4 | 4:12 | 5:12", { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'two lights',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: ['VI', 'VI', 'III', 'III', 'iv', 'iv', 'v', 'v'],
      parts: {
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.36, gate: 2 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.38, every: 2 }),
        bass: riff('x...........', [1], { octave: 2, gate: 0.95, vel: 0.55 }),
        drum: beat('x.......................', { vel: 0.6 }),
        reeds: beat('....x...x...', { vel: 0.45 }),
        wisp: melody("1':4 6:4 3':4 | 1':8 6:4 | 7:4 5:4 3':4 | 7:8 5:4 | 6:4 4:4 1':4 | 6:8 4:4 | 5:4 2':4 7:4 | 5:12", { octave: 5, vel: 0.48 }),
        twin: melody("-:4 3':4 1':4 | 3':8 1':4 | -:4 3':4 7:4 | 3':8 7:4 | -:4 1':4 6:4 | 1':8 6:4 | -:4 7:4 5:4 | 2':12", { octave: 5, vel: 0.38 }),
        flute: melody("6:12 | 3:8 6:4 | 5:12 | 3:8 7:4 | 4:12 | 6:8 1':4 | 7:12 | 5:12 | 1':12 | 6:8 3:4 | 7:12 | 5:8 3:4 | 6:12 | 4:8 1:4 | 2:12 | 2:12", { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'gone',
      kind: 'break',
      bars: 8,
      intensity: 0.16,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'v', 'v'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        flute: melody("5:12 | 3:12 | 4:12 | 1:12 | 5:12 | 7:12 | 2':12 | 7:12", { octave: 4, vel: 0.42 }),
        reeds: beat('....x...x...', { vel: 0.4 }),
      },
    },
    {
      name: "will-o'-the-wisp",
      kind: 'drop',
      bars: 16,
      intensity: 0.72,
      chords: ['i', 'VI', 'iv', 'v', 'i', 'VI', 'III', 'v'],
      parts: {
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        harp: arp({ rate: 1, octave: 3, span: 2, order: 'updown', vel: 0.46, gate: 1.4, accent: 0.2 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        bass: riff('x.......x...', [1, 5], { octave: 2, gate: 0.95, vel: 0.6 }),
        drum: beat('x.......o...', { vel: 0.7 }),
        reeds: beat('....x...x.x.', { vel: 0.55 }),
        wisp: melody("5:4 1':4 7:4 | 6:4 1':4 3':4 | 4:4 6:4 1':4 | 5:4 7:4 2':4 | 1':4 3':4 5':4 | 3':4 1':4 6:4 | 7:4 5:4 3:4 | 2:12 | 5:4 1':4 3':4 | 1':4 3':4 6:4 | 6:4 1':4 4':4 | 2':4 7:4 5:4 | 3':4 5':4 3':4 | 1':4 6:4 3:4 | 5:4 7:4 3':4 | 2':12", { octave: 5, vel: 0.5 }),
        twin: arp({ rate: 4, octave: 6, span: 1, order: 'down', vel: 0.3, gate: 3 }),
        flute: melody("1:12 | 6,:12 | 4:12 | 5:12 | 3:12 | 1:12 | 3:12 | 2:12 | 5:12 | 6:12 | 4:12 | 7:12 | 1':12 | 6:12 | 7:12 | 7:12", { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'only fog',
      kind: 'outro',
      bars: 8,
      intensity: 0.18,
      chords: ['i', 'i', 'VI', 'VI', 'i', 'i', 'i', 'i'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        wisp: melody("5:4 1':4 7:4 | 5:12 | 6:4 1':4 3':4 | 1':12 | 5:4 1':4 7:4 | 5:12 | 1:12 | -:12", { octave: 5, vel: 0.42, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
