import { beat, composition, once } from '@game/sdk';
import { COUNTED, RIDERS, RIDERS_CHORDS, STANDARDS, STANDARDS_CHORDS, footed, held, line, rolled, silence, sung, swept } from '../songs';

/**
 * "Five Fires": the signals of the Wall, played on its drums. One stroke for a hundred men, two for five hundred,
 * three for a thousand, four for five thousand, five for ten thousand, as the order of 1466 has it; then the riders
 * come, all five notes of the lute in a gallop, and the horns over them. Original composition for this game.
 */

const RIDE = line(RIDERS);
const RIDE_CHORDS = line(RIDERS_CHORDS);
const HORNS = line(STANDARDS);
const HORN_CHORDS = line(STANDARDS_CHORDS);
/** What the next tower makes of the count: the same strokes, two beats later. */
const ECHO = COUNTED.split('|').slice(0, 5).map((bar) => `........${bar.slice(0, 8)}`).join('|');
/** Over the count: a long note that climbs with every signal. */
const WARNING = 'D4:14 -:2 | F4:14 -:2 | G4:14 -:2 | A4:14 -:2 | C5:14 -:2 | D5:14 -:2 | F5:14 -:2 | E5:16';
const WARNING_CHORDS = 'Dm:16 | Dm/F:16 | Gm7:16 | F/A:16 | C:16 | Dm:16 | Bb:16 | Am7:16';
/** The same with a last bar that leads a tone higher. */
const WARNING_UP = WARNING.replace(/E5:16$/, 'E5:8 F#5:8');
const WARNING_UP_CHORDS = WARNING_CHORDS.replace(/Am7:16$/, 'Am7:8 Bm7:8');
const GALLOP = 'X..xX..xX..xX.xx';
const [RODE, STOOD, WARNED] = [['i', 'i7', 'VII', 'VII'], ['i', 'VI', 'VII', 'v7', 'i', 'VI', 'VII', 'i'], ['i', 'i', 'iv7', 'III', 'VII', 'i', 'VI', 'v7']] as const;

export default composition({
  id: 'ten-thousand-li-five-fires',
  title: 'Five Fires',
  bpm: 112,
  beatsPerBar: 4,
  key: 'D',
  scale: 'minor',
  swing: 0,
  space: { decay: 2.8, wet: 0.26, damping: 0.46 },
  stinger: 'bells',
  instruments: {
    lute: { kind: 'guitar', decay: 0.36, cutoff: 5200, gain: 0.8, pan: -0.24, reverb: 0.24 },
    zither: { kind: 'guitar', decay: 1.2, cutoff: 3800, gain: 0.77, pan: 0.3, reverb: 0.32 },
    horns: { kind: 'brass', attack: 0.04, release: 0.22, cutoff: 1900, gain: 0.44, pan: 0.06, reverb: 0.42 },
    erhu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2400, envAmount: 0.5, resonance: 1.6, attack: 0.05, release: 0.16, glide: 0.06, gain: 0.59, pan: -0.1, reverb: 0.36 },
    whistle: { kind: 'flute', attack: 0.04, release: 0.14, glide: 0.03, gain: 0.53, pan: 0.2, reverb: 0.4 },
    strings: { kind: 'strings', attack: 0.16, release: 0.7, cutoff: 3200, gain: 0.38, reverb: 0.42 },
    voices: { kind: 'choir', attack: 0.1, release: 0.6, gain: 0.43, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.2, release: 2, cutoff: 1000, detune: 8, gain: 0.28, reverb: 0.56 },
    deep: { kind: 'bass', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.48, reverb: 0.08 },
    gong: { kind: 'bell', ratio: 1.41, index: 2.6, decay: 5, gain: 0.25, reverb: 0.56 },
    drum: { kind: 'tom', tone: 52, decay: 0.62, gain: 0.74, reverb: 0.32 },
    far: { kind: 'tom', tone: 62, decay: 0.7, gain: 0.47, pan: 0.42, reverb: 0.8 },
    small: { kind: 'tom', tone: 188, decay: 0.1, gain: 0.62, pan: 0.16, reverb: 0.24 },
    clap: { kind: 'perc', gain: 0.7, pan: -0.2, reverb: 0.24 },
    cymbal: { kind: 'crash', tone: 5400, decay: 0.8, gain: 0.33, pan: 0.12, reverb: 0.34 },
    rise: { kind: 'riser', gain: 0.16, reverb: 0.36 },
  },
  sections: [
    {
      name: 'one, two, three, four, five',
      kind: 'intro',
      bars: 8,
      intensity: 0.3,
      chords: [...WARNED],
      parts: {
        drum: beat(COUNTED, { vel: 0.8 }),
        far: beat(`${ECHO}|................|................|................`, { vel: 0.7 }),
        horns: sung(WARNING, { vel: 0.34, gate: 0.94, ramp: [0.6, 1.2] }),
        air: held(WARNING_CHORDS, { low: 53, vel: 0.34 }),
      },
    },
    {
      name: 'riders',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: [...RODE, ...RODE],
      parts: {
        lute: sung(RIDE, { vel: 0.56, gate: 0.9 }),
        deep: footed(RIDE_CHORDS, '1..1..1.1..1..5.', { low: 38, vel: 0.56, gate: 0.6 }),
        drum: beat('X.....x...x.....', { vel: 0.72 }),
        clap: beat('....x.......x...', { vel: 0.6 }),
        air: held(RIDE_CHORDS, { low: 57, vel: 0.26 }),
      },
    },
    {
      name: 'the horns answer',
      kind: 'verse',
      bars: 8,
      intensity: 0.66,
      chords: [...RODE, ...RODE],
      parts: {
        lute: sung(RIDE, { vel: 0.58, gate: 0.9 }),
        horns: sung('-:8 D4:2 A4:6 | -:4 A4:2 D5:6 -:4 | -:8 C4:2 G4:6 | -:4 G4:2 C5:4 A4:6', { vel: 0.52, gate: 0.9 }),
        zither: swept('D3', 'D5', 3, { at: 60, each: 64, vel: 0.4 }),
        strings: held(RIDE_CHORDS, { low: 57, vel: 0.28 }),
        deep: footed(RIDE_CHORDS, '1..1..1.1..1..5.', { low: 38, vel: 0.6, gate: 0.6 }),
        drum: beat('X..x..x...x...x.', { vel: 0.8 }),
        small: beat('..o.o.oo..o.o.oo', { vel: 0.6 }),
        clap: beat('....x.......x...', { vel: 0.64 }),
      },
    },
    {
      name: 'the count',
      kind: 'build',
      bars: 8,
      intensity: 0.78,
      chords: [...WARNED],
      parts: {
        drum: beat(COUNTED, { vel: 0.96, ramp: [0.8, 1.05] }),
        far: beat(`${ECHO}|................|................|................`, { vel: 0.8 }),
        lute: rolled(WARNING, { vel: 0.5, every: 1, ramp: [0.5, 1.15] }),
        horns: sung(WARNING, { vel: 0.5, gate: 0.94, ramp: [0.6, 1.2] }),
        strings: held(WARNING_CHORDS, { low: 57, vel: 0.36, ramp: [0.5, 1.2] }),
        deep: footed(WARNING_CHORDS, '1.......1.......', { low: 38, vel: 0.6, gate: 0.5 }),
        rise: once({ step: 80, dur: 48, vel: 0.64 }),
      },
    },
    {
      name: 'ten thousand',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...STOOD, ...STOOD],
      parts: {
        horns: sung(HORNS, { vel: 0.66, gate: 0.9 }),
        erhu: sung(HORNS, { vel: 0.56, up: 12, gate: 0.94 }),
        strings: [sung(HORNS, { vel: 0.4, gate: 0.96 }), held(HORN_CHORDS, { low: 57, vel: 0.3 })],
        voices: held(HORN_CHORDS, { low: 57, vel: 0.34 }),
        lute: rolled(HORNS, { vel: 0.4, every: 1, up: 12 }),
        deep: footed(HORN_CHORDS, '1..11..11..11.5.', { low: 38, vel: 0.7, gate: 0.6 }),
        drum: beat(GALLOP, { vel: 0.94 }),
        small: beat('..o.o.oo..o.o.oo', { vel: 0.7, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clap: beat('....x.......x...', { vel: 0.76 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.7 }),
        gong: sung(`D2:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      name: 'from the last tower',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: [...WARNED],
      parts: {
        far: beat(COUNTED, { vel: 0.74 }),
        whistle: sung('A4:6 C5:2 D5:6 -:2 | C5:3 A4:3 G4:2 A4:6 -:2 | D5:6 F5:2 G5:6 -:2 | F5:3 D5:3 C5:2 D5:6 -:2 | -:64', { vel: 0.5, gate: 0.96 }),
        air: held(WARNING_CHORDS, { low: 53, vel: 0.42 }),
        zither: swept('D3', 'D5', 5, { at: 26, each: 32, vel: 0.36 }),
      },
    },
    {
      name: 'and nearer',
      kind: 'build',
      bars: 8,
      intensity: 0.76,
      chords: [...WARNED],
      parts: {
        drum: beat(COUNTED, { vel: 0.98, ramp: [0.6, 1.05] }),
        lute: sung(RIDE, { vel: 0.5, gate: 0.9, ramp: [0.4, 1.15] }),
        horns: sung(WARNING_UP, { vel: 0.52, gate: 0.94, ramp: [0.5, 1.2] }),
        strings: held(WARNING_UP_CHORDS, { low: 57, vel: 0.36, ramp: [0.5, 1.2] }),
        small: beat('................|..o...o...o...o.|..o...o...o...o.|..o.o.o...o.o.o.|..o.o.o...o.o.o.|oooooooooooooooo|oooooooooooooooo|xxxxxxxxxxxxxxxx', { vel: 0.7, ramp: [0.5, 1.15] }),
        deep: footed(WARNING_UP_CHORDS, '1.......1.......', { low: 38, vel: 0.6, gate: 0.5 }),
        rise: once({ step: 64, dur: 64, vel: 0.66 }),
      },
    },
    {
      name: 'the whole Wall',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: [...STOOD, ...STOOD],
      parts: {
        horns: [sung(HORNS, { vel: 0.7, up: 2, gate: 0.9 }), held(HORN_CHORDS, { low: 50, vel: 0.26, up: 2 })],
        erhu: sung(HORNS, { vel: 0.6, up: 14, gate: 0.94 }),
        whistle: sung(HORNS, { vel: 0.46, up: 14, gate: 0.92 }),
        strings: [sung(HORNS, { vel: 0.44, up: 2, gate: 0.96 }), held(HORN_CHORDS, { low: 57, vel: 0.32, up: 2 })],
        voices: [sung(HORNS, { vel: 0.5, up: 2, gate: 0.96 }), held(HORN_CHORDS, { low: 57, vel: 0.3, up: 2 })],
        lute: rolled(HORNS, { vel: 0.44, every: 1, up: 14 }),
        deep: footed(HORN_CHORDS, '1..11..11..11.5.', { low: 38, vel: 0.74, gate: 0.6, up: 2 }),
        drum: beat('X..xX..xX..xX.xx|X..xX..xX.xxX.xx', { vel: 1 }),
        small: beat('o.o.x.ooo.o.x.oo', { vel: 0.78, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clap: beat('....x.......x...', { vel: 0.8 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.74 }),
        gong: sung(`E2:16 ${silence(112)}`, { vel: 0.54 }),
      },
    },
    {
      name: 'they are gone',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: [...RODE, ...RODE],
      parts: {
        lute: sung(RIDE, { vel: 0.44, gate: 0.9, ramp: [1, 0.35] }),
        deep: footed(RIDE_CHORDS, '1.......1.......', { low: 38, vel: 0.5, gate: 0.5, ramp: [1, 0.4] }),
        far: beat('X...............|................|X.......x.......|................', { vel: 0.66 }),
        air: held(RIDE_CHORDS, { low: 57, vel: 0.3 }),
      },
    },
  ],
  loopFrom: 0,
});
