import { beat, composition, hold, melody, once, riff } from '@game/sdk';
import { KING_CHORDS, KING_OF_KINGS, KING_UNDER, TRAVELLER, TRAVELLER_CHORDS, call, line, raised, struck } from '../songs';

/**
 * "The Lone and Level Sands": the track of the level, after the last line of Shelley's sonnet. It tells the poem
 * backwards, as the level does: it begins with nothing but wind and one harp, a traveller comes with his tale, and in
 * the middle the king of kings stands there in all his voices. The tunes are this level's own; the trumpets have only
 * the two notes that those of Tutankhamun have.
 */

const TALE = line(TRAVELLER);
const KING = line(KING_OF_KINGS);
const UNDER = line(KING_UNDER);
/** The beginning of the tale, one step higher every bar. */
const CLIMB = "5:6 6:2 5:4 3:4 | 6:6 7:2 6:4 4:4 | 7:6 1':2 7:4 5:4 | 1':6 2':2 1':4 6:4 | 2':6 3':2 2':4 7:4 | 3':6 4':2 3':4 1':4 | 5':8 4':4 3':4 | 2':8 7:8";
/** What is left of it. */
const REMAINS = '5:12 6:4 | 5:8 3:8 | 4:12 3:4 | 2:16 | 7,:12 1:4 | 2:8 4:8 | 2:12 7,:4 | 1:16';

export default composition({
  id: 'ozymandias-lone-and-level',
  title: 'The Lone and Level Sands',
  bpm: 92,
  beatsPerBar: 4,
  key: 'D',
  scale: 'phrygianDominant',
  swing: 0,
  space: { decay: 4.4, wet: 0.38, damping: 0.4 },
  stinger: 'gong',
  instruments: {
    harp: { kind: 'guitar', decay: 2.1, cutoff: 2700, gain: 0.95, pan: -0.16, reverb: 0.42 },
    lute: { kind: 'guitar', decay: 0.85, cutoff: 2900, gain: 0.56, pan: 0.3, reverb: 0.3 },
    pipes: { kind: 'lead', wave: 'square', voices: 2, detune: 9, attack: 0.05, release: 0.18, cutoff: 1350, envAmount: 0.5, resonance: 1.2, glide: 0.04, gain: 0.55, pan: 0.1, reverb: 0.5 },
    drone: { kind: 'pad', wave: 'triangle', attack: 1.6, release: 2.8, cutoff: 900, detune: 8, gain: 0.42, reverb: 0.6 },
    priests: { kind: 'choir', attack: 0.28, release: 1.3, gain: 0.58, reverb: 0.7 },
    strings: { kind: 'strings', attack: 0.4, release: 1.3, cutoff: 3100, gain: 0.6, reverb: 0.55 },
    trumpet: { kind: 'brass', attack: 0.03, release: 0.2, cutoff: 3200, gain: 0.42, pan: 0.24, reverb: 0.6 },
    horns: { kind: 'brass', attack: 0.07, release: 0.35, cutoff: 1500, gain: 0.49, pan: -0.12, reverb: 0.55 },
    low: { kind: 'sub', attack: 0.03, release: 0.5, gain: 0.36 },
    drum: { kind: 'tom', tone: 74, decay: 0.55, gain: 0.61, pan: -0.05, reverb: 0.36 },
    rim: { kind: 'tom', tone: 192, decay: 0.12, gain: 0.41, pan: 0.22, reverb: 0.3 },
    hands: { kind: 'mallet', ratio: 2.4, index: 2.6, decay: 0.07, gain: 0.24, pan: -0.34, reverb: 0.3, layer: 0.4 },
    sistrum: { kind: 'shaker', tone: 7600, decay: 0.1, gain: 0.28, pan: 0.36, layer: 0.45 },
    gong: { kind: 'bell', ratio: 1.41, index: 2.4, decay: 4.5, gain: 0.2, pan: 0.1, reverb: 0.7 },
    sand: { kind: 'crash', tone: 3800, decay: 3.4, gain: 0.23, reverb: 0.65 },
    wind: { kind: 'riser', gain: 0.15, reverb: 0.5 },
  },
  sections: [
    {
      name: 'nothing beside remains',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I'],
      parts: {
        drone: melody('1:128', { octave: 3, vel: 0.44, gate: 1 }),
        harp: melody('1:8 5:8 | -:16 | 5:6 6:2 5:4 3:4 | 1:16 | 1:8 5:8 | -:16 | 3:4 4:2 3:2 2:6 7,:2 | 1:16', { octave: 4, vel: 0.62, gate: 1 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.4 }),
        gong: struck(62, once({ vel: 0.4, dur: 16 })),
      },
    },
    {
      name: 'a traveller',
      kind: 'verse',
      bars: 8,
      intensity: 0.38,
      chords: TRAVELLER_CHORDS,
      parts: {
        pipes: melody(TALE, { octave: 4, vel: 0.6 }),
        harp: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.5, vel: 0.5 }),
        drone: melody('1:128', { octave: 3, vel: 0.36, gate: 1 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.5 }),
        drum: beat('x.......o.......', { vel: 0.6 }),
      },
    },
    {
      name: 'half sunk',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: TRAVELLER_CHORDS,
      parts: {
        pipes: melody(TALE, { octave: 5, vel: 0.44 }),
        harp: melody(TALE, { octave: 4, vel: 0.62, gate: 1 }),
        lute: riff('x.xxx.x.x.xxx.x.', [1, 8, 5, 8, 10, 8, 5, 8, 12, 8], { octave: 3, gate: 0.9, vel: 0.5 }),
        priests: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        drone: melody('1:128', { octave: 3, vel: 0.3, gate: 1 }),
        low: riff('x.......x.......', [1, 5], { octave: 1, gate: 0.9, vel: 0.56 }),
        drum: beat('X.....x.o...x...', { vel: 0.74 }),
        rim: beat('....x.....x.x...', { vel: 0.56 }),
        sistrum: beat('..o...x...o...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'the stars turn back',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['I', 'iv', 'I7', 'iv', 'vii', 'I', 'I', 'vii'],
      parts: {
        strings: melody(CLIMB, { octave: 4, vel: 0.5, gate: 0.96, ramp: [0.7, 1.15] }),
        pipes: melody(CLIMB, { octave: 4, vel: 0.46, ramp: [0.7, 1.15] }),
        lute: riff('xxxxxxxxxxxxxxxx', [1, 5, 8, 5, 10, 5, 8, 5], { octave: 3, gate: 0.8, vel: 0.46, ramp: [0.7, 1.15] }),
        priests: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        low: riff('x.......x...x...', [1, 1, 5], { octave: 1, gate: 0.85, vel: 0.58 }),
        drum: beat('X...o.x.x...o.x.', { vel: 0.82, ramp: [0.65, 1.1] }),
        rim: beat('..x...x...x.x.x.', { vel: 0.6, ramp: [0.4, 1.1] }),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.48, ramp: [0.4, 1.15] }),
        trumpet: call('copper', '................|................|................|x...x.xxx.......|................|x...x.xxx.......|x...x.xxx...x.xx|x...............', { vel: 0.56 }),
        wind: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'king of kings',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: KING_CHORDS,
      parts: {
        horns: melody(KING, { octave: 3, vel: 0.68, gate: 0.96 }),
        priests: [melody(KING, { octave: 4, vel: 0.6, gate: 0.96 }), melody(UNDER, { octave: 3, vel: 0.4, gate: 0.98 })],
        strings: melody(UNDER, { octave: 4, vel: 0.44, gate: 0.98 }),
        harp: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.5, vel: 0.54 }),
        lute: riff('x.xxx.xxx.xxx.xx', [1, 8, 5, 8, 10, 8, 5, 8, 12, 8, 10, 8], { octave: 4, gate: 0.8, vel: 0.44 }),
        low: riff('x.......x..x....', [1, 1, 5], { octave: 1, gate: 0.85, vel: 0.64 }),
        drum: beat('X...o.x.X..x..x.', { vel: 0.94 }),
        rim: beat('..x...x...x.x.x.', { vel: 0.68 }),
        hands: struck(76, beat('....x.......x...|....x.....x.x...', { vel: 0.6 })),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.58 }),
        trumpet: call('copper', '................|................|................|x..xx.x.x.......|................|................|................|x..xx.x.x...x.xx', { vel: 0.58 }),
        sand: once({ vel: 0.62, dur: 16 }),
        gong: struck(50, once({ vel: 0.6, dur: 16 })),
      },
    },
    {
      name: 'round the decay',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['I', 'I', 'iv', 'II', 'vii', 'II', 'vii', 'I'],
      parts: {
        pipes: melody(REMAINS, { octave: 4, vel: 0.52, gate: 0.98 }),
        drone: melody('1:128', { octave: 3, vel: 0.42, gate: 1 }),
        harp: riff('x.......x.......', [1, 8, 5, 10], { octave: 3, gate: 1.8, vel: 0.5 }),
        gong: struck(62, beat('x...............|................|................|................', { vel: 0.36 })),
      },
    },
    {
      name: 'the hand that mocked them',
      kind: 'build',
      bars: 4,
      intensity: 0.62,
      chords: ['I', 'iv', 'I7', 'vii'],
      parts: {
        strings: melody("5:6 6:2 5:4 3:4 | 6:6 7:2 6:4 4:4 | 1':6 2':2 1':4 7:4 | 2':8 7:8", { octave: 4, vel: 0.54, gate: 0.96, ramp: [0.8, 1.15] }),
        priests: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        lute: riff('xxxxxxxxxxxxxxxx', [1, 5, 8, 5, 10, 5, 8, 5], { octave: 3, gate: 0.8, vel: 0.5, ramp: [0.7, 1.15] }),
        low: riff('x...x...x...x...', [1], { octave: 1, gate: 0.8, vel: 0.58 }),
        drum: beat('X...x...X.x.x.x.', { vel: 0.86, ramp: [0.7, 1.1] }),
        rim: beat('x.x.x.x.x.xxx.xx', { vel: 0.6, ramp: [0.4, 1.15] }),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.55, ramp: [0.5, 1.15] }),
        trumpet: call('silver', '................|................|x..xx.x.x.......|x..xx.x.x.x.x.xx', { vel: 0.58 }),
        wind: once({ dur: 64, vel: 0.65 }),
      },
    },
    {
      // A whole tone higher: the king once more, and then the tale of the traveller with all that he has seen.
      name: 'look on my works',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      up: 2,
      chords: [...KING_CHORDS, ...TRAVELLER_CHORDS],
      parts: {
        horns: raised(2, melody(`${KING} | ${TALE}`, { octave: 3, vel: 0.7, gate: 0.96 })),
        priests: raised(2, melody(`${KING} | ${TALE}`, { octave: 4, vel: 0.66, gate: 0.96 })),
        strings: raised(2, melody(`${UNDER} | ${TALE}`, { octave: 5, vel: 0.44, gate: 0.98 })),
        pipes: raised(2, melody(`${line(Array.from({ length: 8 }, () => '-:16'))} | ${TALE}`, { octave: 5, vel: 0.46 })),
        harp: raised(2, riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.5, vel: 0.56 })),
        lute: raised(2, riff('x.xxx.xxx.xxx.xx', [1, 8, 5, 8, 10, 8, 5, 8, 12, 8, 10, 8], { octave: 4, gate: 0.8, vel: 0.46 })),
        low: raised(2, riff('x.......x..x....', [1, 1, 5], { octave: 1, gate: 0.85, vel: 0.66 })),
        drum: beat('X...o.x.X..x.xx.', { vel: 0.98 }),
        rim: beat('..x...x.x.x.x.x.', { vel: 0.72 }),
        hands: struck(78, beat('....x.......x...|....x...x...x.x.', { vel: 0.64 })),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.62 }),
        sand: once({ vel: 0.64, dur: 16 }),
        gong: struck(52, once({ vel: 0.6, dur: 16 })),
      },
    },
    {
      name: 'stretch far away',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: ['I', 'vii', 'iv', 'I', 'I7', 'iv', 'vii', 'I'],
      parts: {
        harp: melody(TALE, { octave: 4, vel: 0.56, gate: 1, ramp: [1, 0.55] }),
        drone: melody('1:128', { octave: 3, vel: 0.42, gate: 1 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.42 }),
        drum: beat('x.......o.......', { vel: 0.44, ramp: [1, 0.3] }),
        trumpet: call('silver', '................|................|................|x...x.xxx.......|................|................|................|................', { vel: 0.26 }),
      },
    },
  ],
  loopFrom: 0,
});
