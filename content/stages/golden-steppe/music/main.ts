import { beat, composition, hold, melody, once, riff, strum } from '@prismfall/sdk';

/**
 * "Open Country": the herd at a gallop and nothing in the way, E mixolydian in six at 132 BPM.
 * Low strings drum the gallop, a guitar strums two big strokes to the bar, a fiddle runs the tune
 * out over the grass, and when the ground drops away the horns take the theme in long strides
 * with the flat seventh ringing in it; an eagle's flute hangs over the quiet middle, and the last
 * ride adds a trumpet on top. Original composition for Prismfall.
 */

/** The gallop: an eighth and two sixteenths on each of the six beats. */
const GALLOP = 'x.xxx.xxx.xxx.xxx.xxx.xx';
const STRUM = 'D...d.u.d.u.D...d.u.d.u.';
/** The fiddle's tune (8 bars: I IV I VII, I IV VII I): out along the chord and back, a bar at a time. */
const RUN = "5:4 3:2 5:2 1':4 5:4 3:4 5:4 | 6:4 4:2 6:2 1':4 6:4 4:4 6:4 | 5:4 1':2 3':2 5':4 3':4 1':4 5:4 | 4:4 2:2 4:2 7:4 4:4 2:4 7,:4 | 5:4 3:2 5:2 1':4 5:4 3:4 5:4 | 6:4 1':2 4':2 6':4 4':4 1':4 6:4 | 2':4 7:2 2':2 4':4 2':4 7:4 4:4 | 5:8 3:4 1:12";
const RUN_CHORDS = ['I', 'IV', 'I', 'VII', 'I', 'IV', 'VII', 'I'];
/** The theme (8 bars: I I VII IV, I I VII I): a fifth, an octave, and the flat seventh on the way down. */
const THEME = "1:8 5:4 1':12 | 7:8 1':4 5:12 | 7:8 2':4 4':12 | 1':8 6:4 4:12 | 1:8 5:4 1':12 | 3':8 2':4 1':12 | 7:8 2':4 4':8 2':4 | 1':16 -:8";
const THEME_CHORDS = ['I', 'I', 'VII', 'IV', 'I', 'I', 'VII', 'I'];
/** Its second half (8 bars: IV I IV I, VII IV VII I): the same stride, started from the fourth. */
const THEME_ON = "4:8 6:4 1':12 | 3':8 1':4 5:12 | 6:8 1':4 4':12 | 3':8 5':4 3':12 | 2':8 4':4 7':12 | 6':8 4':4 1':12 | 7:8 2':4 4':8 2':4 | 3':12 1':12";
const THEME_ON_CHORDS = ['IV', 'I', 'IV', 'I', 'VII', 'IV', 'VII', 'I'];
/** The bass, written out so the seventh and sixth sit under the keynote: [root, fifth] of each chord. */
const BASS_NOTES: Record<string, readonly [string, string]> = { I: ['1', '5'], IV: ['4', "1'"], VII: ['7,', '4'], vi: ['6,', '3'] };
const bassBars = (chords: readonly string[], bar: (root: string, fifth: string) => string): string => chords.map((chord) => bar(...(BASS_NOTES[chord] as readonly [string, string]))).join(' | ');
const striding = (chords: readonly string[]): string => bassBars(chords, (r, f) => `${r}:12 ${f}:8 ${r}:4`);
const galloping = (chords: readonly string[]): string => bassBars(chords, (r, f) => [r, r, r, f, r, r].map((n) => `${n}:2 ${n}:1 ${n}:1`).join(' '));

export default composition({
  id: 'golden-steppe-open-country',
  title: 'Open Country',
  bpm: 132,
  beatsPerBar: 6,
  key: 'E',
  scale: 'mixolydian',
  swing: 0,
  space: { decay: 3, wet: 0.3, damping: 0.45 },
  stinger: 'guitar',
  instruments: {
    horns: { kind: 'brass', voices: 4, detune: 10, cutoff: 1500, attack: 0.06, release: 0.3, gain: 0.73, pan: -0.05, reverb: 0.5, layer: 0.45 },
    trumpet: { kind: 'brass', voices: 2, detune: 6, cutoff: 2400, attack: 0.04, release: 0.2, gain: 0.403, pan: 0.15, reverb: 0.45, layer: 0.55 },
    fiddle: { kind: 'lead', wave: 'sawtooth', cutoff: 2400, resonance: 1.4, envAmount: 0.6, decay: 0.7, attack: 0.03, release: 0.1, gain: 0.378, pan: 0.1, reverb: 0.4, glide: 0.04 },
    flute: { kind: 'flute', index: 1.2, attack: 0.06, release: 0.3, gain: 0.453, pan: 0.2, reverb: 0.6, delay: 0.15, glide: 0.05 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1900, attack: 0.03, release: 0.15, gain: 0.327, pan: -0.2, reverb: 0.4, layer: 0.25 },
    celli: { kind: 'strings', wave: 'sawtooth', voices: 3, detune: 8, cutoff: 900, attack: 0.03, release: 0.15, gain: 0.428, pan: 0.15, reverb: 0.35 },
    pad: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1300, attack: 0.9, release: 2.4, gain: 0.252, reverb: 0.6, layer: 0.25 },
    choir: { kind: 'choir', attack: 0.8, release: 2.2, gain: 0.302, reverb: 0.7, layer: 0.5 },
    guitar: { kind: 'guitar', decay: 0.8, cutoff: 3400, gain: 0.453, pan: 0.25, reverb: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 460, envAmount: 1.5, decay: 0.2, gain: 0.705 },
    kick: { kind: 'kick', tone: 90, decay: 0.26, gain: 0.781 },
    snare: { kind: 'snare', tone: 190, decay: 0.11, gain: 0.327, reverb: 0.35, layer: 0.2 },
    timpani: { kind: 'tom', decay: 0.5, gain: 0.755, reverb: 0.45, layer: 0.3 },
    hooves: { kind: 'perc', gain: 0.302, pan: -0.25, reverb: 0.3 },
    jingle: { kind: 'shaker', tone: 7400, decay: 0.05, gain: 0.201, pan: 0.3, layer: 0.25 },
    cymbal: { kind: 'crash', gain: 0.227, reverb: 0.5 },
    wind: { kind: 'riser', gain: 0.327, reverb: 0.6 },
  },
  sections: [
    {
      name: 'hoofbeats',
      kind: 'intro',
      bars: 4,
      intensity: 0.24,
      chords: ['I'],
      parts: {
        hooves: melody('1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1', { octave: 4, vel: 0.56, ramp: [0.6, 1] }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.52, ramp: [0.5, 1] }),
        guitar: strum('................................................' + STRUM + STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
      },
    },
    {
      name: 'the herd',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: RUN_CHORDS,
      parts: {
        fiddle: melody(RUN, { octave: 4, vel: 0.52 }),
        guitar: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.48, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.46 }),
        bass: melody(striding(RUN_CHORDS), { octave: 2, gate: 0.8, vel: 0.66 }),
        kick: beat('x...........x...........', { vel: 0.82 }),
        snare: beat('o.ooo.ooX.ooo.ooo.ooX.oo', { vel: 0.46 }),
        jingle: beat('....x...x.......x...x...', { vel: 0.5 }),
      },
    },
    {
      name: 'wind in the manes',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: RUN_CHORDS,
      parts: {
        fiddle: melody(RUN, { octave: 4, vel: 0.52 }),
        flute: melody("1':24 | 6:24 | 3':24 | 2':12 7:12 | 1':24 | 4':24 | 2':24 | 1':12 5:12", { octave: 4, vel: 0.42 }),
        strings: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5, 3, 3, 3, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.42 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        guitar: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.48, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.46 }),
        bass: melody(striding(RUN_CHORDS), { octave: 2, gate: 0.8, vel: 0.66 }),
        kick: beat('x...........x...........', { vel: 0.82 }),
        snare: beat('o.ooo.ooX.ooo.ooo.ooX.oo', { vel: 0.5 }),
        timpani: riff('x.......................', [1], { octave: 3, gate: 0.8, vel: 0.5 }),
        jingle: beat('....x...x.......x...x...', { vel: 0.5 }),
      },
    },
    {
      name: 'over the rise',
      kind: 'build',
      bars: 4,
      intensity: 0.7,
      chords: ['IV', 'IV', 'VII', 'VII'],
      parts: {
        horns: melody("4:24 | 6:24 | 7:24 | 2':12 4':12", { octave: 3, vel: 0.5, ramp: [0.7, 1] }),
        strings: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5, 3, 3, 3, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.44, ramp: [0.6, 1] }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        guitar: strum('D...D...D...D...D...D...', { octave: 3, voicing: 'open', gate: 2.5, vel: 0.48, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.5, ramp: [0.7, 1] }),
        bass: melody(galloping(['IV', 'IV', 'VII', 'VII']), { octave: 2, gate: 0.7, vel: 0.64 }),
        kick: beat('x.......x.......x.......', { vel: 0.8, ramp: [0.6, 1] }),
        snare: beat(GALLOP, { vel: 0.6, ramp: [0.3, 1], fillLastBar: 'x.xxx.xxx.xxxxxxxxxxxxxx' }),
        timpani: riff('x...........x...........', [1, 1], { octave: 3, gate: 0.8, vel: 0.56, ramp: [0.6, 1] }),
        wind: once({ vel: 0.8 }),
      },
    },
    {
      name: 'open country',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...THEME_CHORDS, ...THEME_ON_CHORDS],
      parts: {
        cymbal: once({ dur: 6, vel: 0.6 }),
        horns: melody(THEME + ' | ' + THEME_ON, { octave: 3, vel: 0.58 }),
        strings: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5, 3, 3, 3, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        guitar: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.5 }),
        bass: melody(galloping([...THEME_CHORDS, ...THEME_ON_CHORDS]), { octave: 2, gate: 0.7, vel: 0.68 }),
        kick: beat('x.......x...x...........', { vel: 0.88 }),
        snare: beat('o.ooo.ooX.ooo.ooo.ooX.oo', { vel: 0.6 }),
        timpani: riff('x...........x.......x...', [1, 1, 5], { octave: 3, gate: 0.8, vel: 0.6 }),
        jingle: beat('....x...x.......x...x...', { vel: 0.55 }),
      },
    },
    {
      name: 'an eagle, very high',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'IV', 'I', 'VII', 'I', 'IV', 'VII', 'VII'],
      parts: {
        flute: melody("5:12 1':12 | 6:8 4:4 1':12 | 3':12 1':12 | 2':8 7:4 4:12 | 5:12 3':12 | 4':8 1':4 6:12 | 2':12 7:12 | 4:24", { octave: 4, vel: 0.5 }),
        guitar: strum('D...........d...........', { octave: 3, voicing: 'open', gate: 9, vel: 0.5, spread: 0.6 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        bass: melody(bassBars(['I', 'IV', 'I', 'VII', 'I', 'IV', 'VII', 'VII'], (r) => `${r}:24`), { octave: 2, gate: 0.9, vel: 0.56 }),
        hooves: melody('1:2 5:1 5:1 -:20 | -:24', { octave: 4, vel: 0.36 }),
      },
    },
    {
      name: 'full gallop',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: [...THEME_ON_CHORDS, ...THEME_CHORDS],
      parts: {
        cymbal: once({ dur: 6, vel: 0.6 }),
        horns: melody(THEME_ON + ' | ' + THEME, { octave: 3, vel: 0.6 }),
        trumpet: melody(THEME_ON + ' | ' + THEME, { octave: 4, vel: 0.46 }),
        fiddle: riff(GALLOP, [8, 8, 8, 10, 10, 10, 12, 12, 12, 10, 10, 10, 8, 8, 8, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.36 }),
        strings: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5, 3, 3, 3, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        guitar: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.5 }),
        bass: melody(galloping([...THEME_ON_CHORDS, ...THEME_CHORDS]), { octave: 2, gate: 0.7, vel: 0.7 }),
        kick: beat('x.......x...x...........', { vel: 0.9 }),
        snare: beat('o.ooo.ooX.ooo.ooo.ooX.oo', { vel: 0.62, fillLastBar: 'o.ooo.ooX.ooxxxxxxxxXXXX' }),
        timpani: riff('x...........x.......x...', [1, 1, 5], { octave: 3, gate: 0.8, vel: 0.62 }),
        jingle: beat('....x...x.......x...x...', { vel: 0.55 }),
      },
    },
    {
      name: 'dust on the wind',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'IV', 'I', 'I'],
      parts: {
        guitar: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.46, spread: 0.25 }),
        celli: riff(GALLOP, [1], { octave: 2, gate: 0.6, vel: 0.44, ramp: [1, 0.4] }),
        bass: melody(striding(['I', 'IV', 'I', 'I']), { octave: 2, gate: 0.8, vel: 0.6 }),
        hooves: melody('1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1 1:2 5:1 5:1', { octave: 4, vel: 0.46, ramp: [1, 0.3] }),
        kick: beat('x...........x...........', { vel: 0.7, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
