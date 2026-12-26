import { beat, composition, once } from '@game/sdk';
import { ANSWER, BOSSA, COUNTDOWN, MIDNIGHT, MIDNIGHT_CHORDS, NIGHT, NIGHT_CHORDS, TELECOTECO, footed, held, line, silence, strummed, sung } from '../songs';

/**
 * "Open Arms": the track of the level. A guitar on the mountain, an hour before the new year, and a flute that has the
 * theme of the statue. Down below the streets fill up and somebody brings a tamborim. Ten strokes of a bell, and it is
 * midnight: a samba that a whole beach can sing. Then the view from above again, and the whole beach once more, a tone
 * higher, until the guitar is alone with the first light.
 */

const THEME = line(NIGHT);
const THEME_CHORDS = line(NIGHT_CHORDS);
const [ASKING, ASKING_CHORDS] = [line(NIGHT.slice(0, 8)), line(NIGHT_CHORDS.slice(0, 8))];
const [HOME, HOME_CHORDS] = [line(NIGHT.slice(8)), line(NIGHT_CHORDS.slice(8))];
const SONG = line(MIDNIGHT);
const SONG_CHORDS = line(MIDNIGHT_CHORDS);
const UNDER = line(ANSWER);
/** The first bar of the song on every step up to the new key. */
const CLIMB = 'E5:3 F#5:3 G5:2 B5:8 | F#5:3 G#5:3 A5:2 C#6:8 | G5:3 A5:3 B5:2 D6:8 | F#5:3 A5:3 B5:2 D#6:8';
const CLIMB_CHORDS = 'Em7:16 | F#m7:16 | Gmaj7:16 | B7sus:8 B7:8';
/** What the voices of the band's two bells say to each other. */
const AGOGO = 'D6:2 D6:2 A5:1 A5:2 D6:2 A5:2 A5:1 D6:2 D6:2';
/** The feet of a samba: the heartbeat of the bass drum. */
const HEART = 'x..xx..xx..xx..x';

export default composition({
  id: 'open-arms-main',
  title: 'Open Arms',
  bpm: 100,
  beatsPerBar: 4,
  key: 'D',
  scale: 'major',
  swing: 0,
  space: { decay: 3.2, wet: 0.3, damping: 0.44 },
  stinger: 'bells',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.1, cutoff: 2600, gain: 0.62, pan: -0.2, reverb: 0.24 },
    cavaquinho: { kind: 'guitar', decay: 0.34, cutoff: 5200, gain: 0.42, pan: 0.34, reverb: 0.2 },
    flute: { kind: 'flute', gain: 0.6, pan: 0.14, reverb: 0.42 },
    keys: { kind: 'epiano', ratio: 2, index: 0.6, decay: 1.9, gain: 0.42, pan: 0.22, reverb: 0.34 },
    voices: { kind: 'choir', attack: 0.09, release: 0.6, gain: 0.62, reverb: 0.6 },
    crowd: { kind: 'choir', attack: 0.02, release: 0.22, gain: 0.5, pan: -0.1, reverb: 0.5 },
    brass: { kind: 'brass', attack: 0.03, release: 0.18, cutoff: 3200, gain: 0.5, pan: 0.06, reverb: 0.36 },
    strings: { kind: 'strings', attack: 0.24, release: 1, cutoff: 3600, gain: 0.52, pan: -0.08, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2.4, cutoff: 1200, detune: 8, gain: 0.4, reverb: 0.6 },
    bells: { kind: 'bell', ratio: 3.5, index: 1, decay: 1.6, gain: 0.3, pan: 0.16, reverb: 0.55 },
    agogo: { kind: 'bell', ratio: 1.51, index: 1.8, decay: 0.24, gain: 0.16, pan: 0.42, reverb: 0.22 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 520, envAmount: 1.1, decay: 0.3, gain: 0.62 },
    surdo: { kind: 'tom', tone: 62, decay: 0.5, gain: 0.72, pan: -0.06, reverb: 0.18 },
    third: { kind: 'tom', tone: 92, decay: 0.28, gain: 0.42, pan: 0.2, reverb: 0.2 },
    kick: { kind: 'kick', tone: 104, decay: 0.2, gain: 0.55 },
    tamborim: { kind: 'perc', tone: 1500, decay: 0.07, gain: 0.34, pan: 0.3, reverb: 0.2 },
    caixa: { kind: 'snare', tone: 220, decay: 0.11, gain: 0.28, pan: -0.24, reverb: 0.26 },
    ganza: { kind: 'shaker', tone: 7600, decay: 0.05, gain: 0.26, pan: -0.36 },
    hands: { kind: 'clap', gain: 0.24, pan: 0.05, reverb: 0.4 },
    rise: { kind: 'riser', gain: 0.18, reverb: 0.4 },
    cymbal: { kind: 'crash', tone: 4600, decay: 2.8, gain: 0.22, reverb: 0.55 },
  },
  sections: [
    {
      name: 'an hour before midnight',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'I', 'V7'],
      parts: {
        guitar: strummed(ASKING_CHORDS, BOSSA, { low: 55, vel: 0.44, long: 2.6 }),
        bass: footed(ASKING_CHORDS, '1.......5.......', { low: 33, vel: 0.34, gate: 0.9 }),
        air: held(ASKING_CHORDS, { low: 57, vel: 0.26 }),
        keys: sung('-:8 F#5:8 | -:16 | -:8 E5:8 | -:16 | -:8 D5:8 | -:16 | -:8 A5:8 | -:16', { vel: 0.36, gate: 1.4 }),
      },
    },
    {
      name: 'over the lagoon',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: ['I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'I', 'V7', 'I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'V7', 'I'],
      parts: {
        flute: sung(THEME, { vel: 0.6 }),
        guitar: strummed(THEME_CHORDS, BOSSA, { low: 55, vel: 0.5, long: 2.2 }),
        bass: footed(THEME_CHORDS, '1.....5.5.....1.', { low: 33, vel: 0.5 }),
        air: held(THEME_CHORDS, { low: 57, vel: 0.22 }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.36 }),
        kick: beat('x......xx......x', { vel: 0.44 }),
      },
    },
    {
      name: 'the streets fill up',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: ['I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'I', 'V7'],
      parts: {
        strings: sung(ASKING, { vel: 0.5, gate: 0.96 }),
        flute: sung(ASKING, { vel: 0.4, up: 12 }),
        guitar: strummed(ASKING_CHORDS, BOSSA, { low: 55, vel: 0.52, long: 2 }),
        cavaquinho: strummed(ASKING_CHORDS, 'x.xx.x.xx.xx.x.x', { low: 66, vel: 0.42, roll: 0.3, long: 0.8 }),
        keys: strummed(ASKING_CHORDS, '...x..x.......x.', { low: 62, vel: 0.3, roll: 0, long: 1.4 }),
        bass: footed(ASKING_CHORDS, '1..15..51..15..5', { low: 33, vel: 0.54, gate: 0.8 }),
        kick: beat(HEART, { vel: 0.5 }),
        surdo: beat('....x.......X...', { vel: 0.6 }),
        tamborim: beat(TELECOTECO, { vel: 0.5 }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.5 }),
      },
    },
    {
      // Sixteen beats: a deep breath, and then the ten that everybody counts.
      name: 'ten, nine, eight',
      kind: 'build',
      bars: 4,
      intensity: 0.7,
      chords: ['ii', 'V7', 'V7', 'V7'],
      parts: {
        bells: sung(`${silence(24)} | ${COUNTDOWN}`, { vel: 0.7, gate: 1.2, ramp: [0.8, 1.15] }),
        crowd: sung(`${silence(24)} | ${COUNTDOWN}`, { vel: 0.66, gate: 0.42, ramp: [0.7, 1.2] }),
        strings: sung('G4+B4:16 | G4+D5+E5:16 | A4+D5+G5:16 | B4+D5+G5:8 Bb4+C#5+G5:8', { vel: 0.42, gate: 0.98, ramp: [0.6, 1.2] }),
        guitar: strummed('Em9:16 | A7sus:32 | A7sus:8 A7b9:8', 'x..x..x...x..x..', { low: 55, vel: 0.44, long: 2, ramp: [1, 0.7] }),
        bass: footed('Em9:16 | A7sus:32 | A7sus:8 A7b9:8', '1...1...1...1...', { low: 33, vel: 0.5, gate: 0.7, ramp: [0.7, 1.1] }),
        surdo: beat('................|........X...X...|X...X...X...X...|X...X...X...X...', { vel: 0.72, ramp: [0.7, 1.15] }),
        caixa: beat('................|................|..............oo|oooooooooooooxxx', { vel: 0.8, ramp: [0.5, 1.15] }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.46, ramp: [0.6, 1.1] }),
        rise: once({ step: 24, dur: 40, vel: 0.66 }),
      },
    },
    {
      name: 'midnight',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: ['I', 'vi7', 'ii7', 'V7', 'I', 'I', 'IV', 'IVsus2', 'I', 'visus4', 'ii7', 'V7', 'I', 'IV', 'V7', 'I'],
      parts: {
        voices: sung(SONG, { vel: 0.66, gate: 0.94, up: -12 }),
        brass: sung(SONG, { vel: 0.56, gate: 0.84 }),
        flute: sung(SONG, { vel: 0.36 }),
        strings: sung(UNDER, { vel: 0.54, gate: 0.95 }),
        guitar: strummed(SONG_CHORDS, 'x..xx.x..x.xx.x.', { low: 55, vel: 0.52, long: 1.4 }),
        cavaquinho: strummed(SONG_CHORDS, 'X.xx.X.xX.xx.X.x', { low: 66, vel: 0.5, roll: 0.3, long: 0.8 }),
        keys: held(SONG_CHORDS, { low: 57, vel: 0.28 }),
        bass: footed(SONG_CHORDS, '1..15..51..15..8', { low: 33, vel: 0.66, gate: 0.78 }),
        kick: beat(HEART, { vel: 0.72 }),
        surdo: beat('o...X...o...X...', { vel: 0.86 }),
        third: beat('..x...x...x.x.x.', { vel: 0.56 }),
        tamborim: beat(TELECOTECO, { vel: 0.72 }),
        caixa: beat('ooxoxooxooxoxoox', { vel: 0.62 }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.66 }),
        agogo: sung(AGOGO, { vel: 0.6, gate: 0.8 }),
        hands: beat('....x.......x...', { vel: 0.7 }),
        cymbal: once({ vel: 0.7, dur: 16 }),
      },
    },
    {
      name: 'seen from the mountain',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'V7', 'I'],
      parts: {
        flute: sung(HOME, { vel: 0.52, gate: 0.98 }),
        air: held(HOME_CHORDS, { low: 57, vel: 0.4 }),
        keys: strummed(HOME_CHORDS, 'x...............', { low: 62, vel: 0.42, roll: 1.6, long: 12 }),
        bass: footed(HOME_CHORDS, '1...............', { low: 33, vel: 0.36 }),
        // Far below they go on.
        tamborim: beat(TELECOTECO, { vel: 0.13 }),
        surdo: beat('....o.......x...', { vel: 0.2 }),
      },
    },
    {
      name: 'the way down',
      kind: 'build',
      bars: 4,
      intensity: 0.68,
      chords: ['ii7', 'iii7', 'IV', 'visus4'],
      parts: {
        strings: sung(CLIMB, { vel: 0.56, gate: 0.95, ramp: [0.8, 1.15] }),
        voices: sung(CLIMB, { vel: 0.5, gate: 0.95, up: -12, ramp: [0.7, 1.15] }),
        guitar: strummed(CLIMB_CHORDS, 'x..xx.x..x.xx.x.', { low: 55, vel: 0.5, long: 1.4, ramp: [0.8, 1.1] }),
        cavaquinho: strummed(CLIMB_CHORDS, 'x.xx.x.xx.xx.x.x', { low: 66, vel: 0.44, roll: 0.3, long: 0.8, ramp: [0.6, 1.15] }),
        bass: footed(CLIMB_CHORDS, '1..15..51..15..5', { low: 33, vel: 0.6, gate: 0.78 }),
        kick: beat(HEART, { vel: 0.66, ramp: [0.7, 1.1] }),
        surdo: beat('....x.......X...|....x.......X...|....x...x...X...|X...X...X.X.XXXX', { vel: 0.8 }),
        tamborim: beat(TELECOTECO, { vel: 0.6, ramp: [0.5, 1.2] }),
        caixa: beat('................|........o...o.o.|o...o...o.o.o.o.|oooooooooooxxxxx', { vel: 0.76 }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.6, ramp: [0.6, 1.1] }),
        rise: once({ dur: 64, vel: 0.6 }),
      },
    },
    {
      // A tone higher, in E major.
      name: 'a new year',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: ['I', 'vi7', 'ii7', 'V7', 'I', 'I', 'IV', 'IVsus2', 'I', 'visus4', 'ii7', 'V7', 'I', 'IV', 'V7', 'I'],
      parts: {
        voices: [sung(SONG, { vel: 0.72, gate: 0.94, up: -10 }), sung(UNDER, { vel: 0.5, gate: 0.94, up: 2 })],
        crowd: sung(SONG, { vel: 0.46, gate: 0.8, up: -10 }),
        brass: sung(SONG, { vel: 0.62, gate: 0.84, up: 2 }),
        flute: sung(SONG, { vel: 0.36, up: 14 }),
        strings: [sung(UNDER, { vel: 0.5, gate: 0.95, up: 14 }), held(SONG_CHORDS, { low: 57, vel: 0.26, up: 2 })],
        guitar: strummed(SONG_CHORDS, 'x..xx.x..x.xx.x.', { low: 55, vel: 0.54, long: 1.4, up: 2 }),
        cavaquinho: strummed(SONG_CHORDS, 'X.xx.X.xX.xx.X.x', { low: 66, vel: 0.54, roll: 0.3, long: 0.8, up: 2 }),
        bass: footed(SONG_CHORDS, '1..15..51..15..8', { low: 33, vel: 0.7, gate: 0.78, up: 2 }),
        kick: beat(HEART, { vel: 0.78 }),
        surdo: beat('o...X...o...X...', { vel: 0.92 }),
        third: beat('..x...x...x.x.x.|..x.x.x...x.x.xx', { vel: 0.64 }),
        tamborim: beat(TELECOTECO, { vel: 0.8 }),
        caixa: beat('ooxoxooxooxoxoox', { vel: 0.7, fillLastBar: 'ooxoxooxxoxxxxxx' }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.7 }),
        agogo: sung(AGOGO, { vel: 0.66, gate: 0.8, up: 2 }),
        hands: beat('....x.......x...', { vel: 0.8 }),
        cymbal: beat(`x...............${'................'.repeat(7)}`, { vel: 0.7 }),
      },
    },
    {
      name: 'the first light',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: ['I', 'vi', 'iii', 'vi', 'ii', 'IVsus2', 'V7', 'I'],
      parts: {
        flute: sung(HOME, { vel: 0.5, ramp: [1, 0.75] }),
        guitar: strummed(HOME_CHORDS, BOSSA, { low: 55, vel: 0.46, long: 2.4, ramp: [1, 0.7] }),
        bass: footed(HOME_CHORDS, '1.......5.......', { low: 33, vel: 0.36 }),
        air: held(HOME_CHORDS, { low: 57, vel: 0.3 }),
        ganza: beat('XooxXooxXooxXoox', { vel: 0.3, ramp: [1, 0.1] }),
      },
    },
  ],
  loopFrom: 0,
});
