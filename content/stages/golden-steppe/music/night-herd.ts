import { beat, composition, hold, melody, once, strum } from '@prismfall/sdk';

/**
 * "Night Herd": the horses brought in at a trot after dark, G minor at 98 BPM. A low voice holds
 * one droning note with a jaw harp twanging over it, a fiddle that slides between its notes sings a
 * long five-note tune of pick-ups and held tones, a two-string lute strums the trot and hooves
 * answer each other on and off the beat; a flute takes the second tune when the moon comes up, and
 * in the middle there is only the fire, a whistled overtone and something calling a long way off.
 * Original composition for Prismfall.
 */

/** The long song (8 bars: i i VII i, iv iv VII i): a short note that leans into a long one, three times, each time higher. */
const SONG = "1:4 5:12 | 7:2 1':2 7:4 5:8 | 4:4 7:12 | 5:2 7:2 5:4 3:8 | 4:4 1':12 | 7:2 1':2 3':4 1':8 | 7:4 5:4 4:8 | 3:2 4:2 5:4 1:8";
const SONG_CHORDS = ['i', 'i', 'VII', 'i', 'iv', 'iv', 'VII', 'i'];
/** The moonrise tune (8 bars: III VII i i, III VII iv v), for the flute. */
const MOON = "5:4 3:4 5:4 7:4 | 1':8 7:4 4:4 | 5:12 3:4 | 4:2 5:2 4:4 1:8 | 3:4 5:4 7:4 3':4 | 4':8 1':4 7:4 | 1':8 6:4 4:4 | 5:8 7:4 5:4";
const MOON_CHORDS = ['III', 'VII', 'i', 'i', 'III', 'VII', 'iv', 'v'];
/** What the fiddle holds under the flute's tune. */
const UNDER = "3:16 | 4:16 | 3:8 5:8 | 1:16 | 5:16 | 4:16 | 4:8 6:8 | 5:8 2:8";
/** The jaw harp: one note and its overtones, in the rhythm of the trot. */
const TWANG = "1:2 5:1 1':1 1:2 1:2 1:2 5:1 1':1 1:2 1':1 5:1";
/** The bass, written out so every chord but the third sits below the keynote. */
const ROOTS: Record<string, string> = { i: '1', III: '3', iv: '4,', v: '5,', VII: '7,' };
const walk = (chords: readonly string[]): string => chords.map((chord) => `${ROOTS[chord] as string}:8 ${ROOTS[chord] as string}:8`).join(' | ');
const trot = (chords: readonly string[]): string => chords.map((chord) => Array.from({ length: 8 }, () => `${ROOTS[chord] as string}:2`).join(' ')).join(' | ');

export default composition({
  id: 'golden-steppe-night-herd',
  title: 'Night Herd',
  bpm: 98,
  beatsPerBar: 4,
  key: 'G',
  scale: 'minor',
  swing: 0.04,
  space: { decay: 3.4, wet: 0.3, damping: 0.45 },
  stinger: 'lute',
  instruments: {
    fiddle: { kind: 'lead', wave: 'sawtooth', cutoff: 1500, resonance: 1.4, envAmount: 0.5, attack: 0.08, decay: 1.5, release: 0.3, gain: 0.62, pan: -0.1, reverb: 0.45, delay: 0.08, glide: 0.09 },
    flute: { kind: 'flute', index: 1.3, attack: 0.06, release: 0.3, gain: 0.5, pan: 0.2, reverb: 0.55, delay: 0.15, glide: 0.05, layer: 0.3 },
    lute: { kind: 'guitar', decay: 0.55, cutoff: 3000, gain: 0.7, pan: 0.25, reverb: 0.25 },
    twang: { kind: 'pluck', wave: 'sawtooth', cutoff: 260, resonance: 14, envAmount: 4.5, decay: 0.22, sustain: 0.3, gain: 0.42, pan: -0.25, reverb: 0.2 },
    throat: { kind: 'choir', attack: 1.6, release: 2.4, gain: 0.48, reverb: 0.5 },
    whistle: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 6000, envAmount: 0.1, attack: 0.25, decay: 2, release: 0.8, gain: 0.34, pan: 0.3, reverb: 0.8, delay: 0.3, glide: 0.15, layer: 0.3 },
    wolf: { kind: 'lead', wave: 'triangle', voices: 2, detune: 14, cutoff: 1200, envAmount: 0.2, attack: 0.7, decay: 3, release: 1.6, gain: 0.4, pan: -0.4, reverb: 0.95, delay: 0.4, glide: 0.7 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1100, attack: 1, release: 2.4, gain: 0.26, reverb: 0.6, layer: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 400, envAmount: 1.2, decay: 0.25, gain: 0.74 },
    hoof: { kind: 'tom', tone: 78, decay: 0.22, gain: 0.5, pan: -0.1, reverb: 0.3 },
    clop: { kind: 'perc', gain: 0.3, pan: 0.2, reverb: 0.3 },
    drum: { kind: 'tom', tone: 56, decay: 0.5, gain: 0.56, reverb: 0.45, layer: 0.35 },
    rattle: { kind: 'shaker', tone: 5200, decay: 0.06, gain: 0.24, pan: 0.3, layer: 0.3 },
    bells: { kind: 'hat', tone: 7400, decay: 0.03, gain: 0.2, pan: -0.3, reverb: 0.3, layer: 0.45 },
    embers: { kind: 'hat', tone: 3800, decay: 0.012, gain: 0.22, pan: 0.15, reverb: 0.4 },
    gust: { kind: 'riser', gain: 0.24, reverb: 0.7 },
  },
  sections: [
    {
      name: 'embers',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['i'],
      parts: {
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        twang: melody(['-:32', TWANG, TWANG].join(' | '), { octave: 2, gate: 0.8, vel: 0.56 }),
        lute: strum('D...............................', { octave: 2, voicing: 'open', gate: 6, vel: 0.5, spread: 0.5 }),
        hoof: beat('................................x.......x.......x.......x.......', { vel: 0.56 }),
        embers: beat('x..x.x....x..x.x', { vel: 0.5, prob: 0.45 }),
      },
    },
    {
      name: 'the herd at rest',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: SONG_CHORDS,
      parts: {
        fiddle: melody(SONG, { octave: 3, gate: 0.95, vel: 0.64 }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.36 })],
        lute: strum('D.......d.....u.', { octave: 2, voicing: 'open', gate: 3, vel: 0.58, spread: 0.3 }),
        bass: melody(SONG_CHORDS.map((chord) => `${ROOTS[chord] as string}:16`).join(' | '), { octave: 2, gate: 0.9, vel: 0.56 }),
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.44 }),
        hoof: beat('x.......x.......', { vel: 0.6 }),
        clop: melody("-:4 5:4 -:4 5:4", { octave: 4, vel: 0.44 }),
        embers: beat('x..x.x....x..x.x', { vel: 0.4, prob: 0.3 }),
      },
    },
    {
      name: 'riders',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: SONG_CHORDS,
      parts: {
        fiddle: melody(SONG, { octave: 3, gate: 0.95, vel: 0.58 }),
        flute: melody('-:128 | ' + SONG, { octave: 4, gate: 0.95, vel: 0.44 }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.36 })],
        lute: strum('D.dud.duD.dud.du', { octave: 2, voicing: 'open', gate: 1.6, vel: 0.5, spread: 0.2 }),
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.44 }),
        bass: melody(walk(SONG_CHORDS), { octave: 2, gate: 0.85, vel: 0.62 }),
        hoof: beat('x...x...x...x...', { vel: 0.62 }),
        clop: melody("-:2 5:2 -:2 1':2 -:2 5:2 -:2 1':2", { octave: 4, vel: 0.46 }),
        rattle: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'moonrise',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: MOON_CHORDS,
      parts: {
        flute: melody(MOON, { octave: 4, gate: 0.95, vel: 0.52 }),
        fiddle: melody(UNDER, { octave: 3, gate: 1, vel: 0.5 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.36 })],
        lute: strum('D.dud.duD.dud.du', { octave: 2, voicing: 'open', gate: 1.6, vel: 0.5, spread: 0.2 }),
        bass: melody(walk(MOON_CHORDS), { octave: 2, gate: 0.85, vel: 0.64 }),
        hoof: beat('x...x...x...x...', { vel: 0.62, ramp: [0.7, 1] }),
        clop: melody("-:2 5:2 -:2 1':2 -:2 5:2 -:2 1':2", { octave: 4, vel: 0.46 }),
        drum: beat('x.........x.....', { vel: 0.66, ramp: [0.5, 1], fillLastBar: 'x.....x...x.x.xx' }),
        rattle: beat('x.x.x.x.x.x.x.x.', { vel: 0.46, ramp: [0.5, 1] }),
        gust: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'night herd',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: SONG_CHORDS,
      parts: {
        fiddle: melody(SONG, { octave: 3, gate: 0.95, vel: 0.6 }),
        flute: melody(SONG, { octave: 4, gate: 0.95, vel: 0.48 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        lute: strum('D.dud.duD.dud.du', { octave: 2, voicing: 'open', gate: 1.6, vel: 0.54, spread: 0.2 }),
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.46 }),
        bass: melody(trot(SONG_CHORDS), { octave: 2, gate: 0.7, vel: 0.68 }),
        hoof: beat('x...x...x...x...', { vel: 0.66 }),
        clop: melody("-:2 5:2 -:2 1':2 -:2 5:2 -:2 1':2", { octave: 4, vel: 0.5 }),
        drum: beat('x.....x...x.....', { vel: 0.72 }),
        rattle: beat('x.xxx.xxx.xxx.xx', { vel: 0.46 }),
        bells: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, prob: 0.7 }),
      },
    },
    {
      name: 'something calling, far off',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['i', 'i', 'VII', 'i'],
      parts: {
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        whistle: melody("5:8 4:4 5:4 | 1':16 | 4:8 2:4 4:4 | 5:16 | 5:8 1':4 2':4 | 1':16 | 4:8 5:4 4:4 | 1:16", { octave: 5, gate: 1, vel: 0.46 }),
        wolf: melody("-:16 | -:4 5:4 1':8 | 1':8 7:8 | -:16 | -:16 | -:4 4:4 7:8 | 7:8 5:8 | -:16", { octave: 3, gate: 1, vel: 0.42 }),
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.44 }),
        lute: strum('D...............', { octave: 2, voicing: 'open', gate: 6, vel: 0.46, spread: 0.5 }),
        embers: beat('x..x.x....x..x.x', { vel: 0.5, prob: 0.45 }),
      },
    },
    {
      name: 'the long ride home',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...MOON_CHORDS, ...SONG_CHORDS],
      parts: {
        flute: melody(MOON + ' | ' + SONG, { octave: 4, gate: 0.95, vel: 0.5 }),
        fiddle: melody(UNDER + ' | ' + SONG, { octave: 3, gate: 0.95, vel: 0.6 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        lute: strum('D.dud.duD.dud.du', { octave: 2, voicing: 'open', gate: 1.6, vel: 0.56, spread: 0.2 }),
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.46 }),
        bass: melody(trot([...MOON_CHORDS, ...SONG_CHORDS]), { octave: 2, gate: 0.7, vel: 0.7 }),
        hoof: beat('x...x...x...x...', { vel: 0.68 }),
        clop: melody("-:2 5:2 -:2 1':2 -:2 5:2 -:2 1':2", { octave: 4, vel: 0.5 }),
        drum: beat('x.....x...x.....', { vel: 0.74, fillLastBar: 'x.....x...x.x.xx' }),
        rattle: beat('x.xxx.xxx.xxx.xx', { vel: 0.48 }),
        bells: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, prob: 0.7 }),
      },
    },
    {
      name: 'banked fire',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: ['iv', 'VII', 'i', 'i'],
      parts: {
        fiddle: melody("4:4 1':12 | 7:4 5:4 4:8 | 3:2 4:2 5:4 1:8 | 1:16", { octave: 3, gate: 0.95, vel: 0.6, ramp: [1, 0.8] }),
        throat: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.36 })],
        twang: melody(TWANG, { octave: 2, gate: 0.8, vel: 0.46, ramp: [1, 0.6] }),
        lute: strum('D.......d.....u.', { octave: 2, voicing: 'open', gate: 3, vel: 0.52, spread: 0.3 }),
        bass: melody('4,:16 | 7,:16 | 1:16 | 1:16', { octave: 2, gate: 0.9, vel: 0.56 }),
        hoof: beat('x.......x.......', { vel: 0.56, ramp: [1, 0.5] }),
        embers: beat('x..x.x....x..x.x', { vel: 0.44, prob: 0.4 }),
      },
    },
  ],
  loopFrom: 1,
});
