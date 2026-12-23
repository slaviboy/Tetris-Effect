import { beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Morning at the Waterhole": the sun is up and everybody has come down to drink, B major at
 * 120 BPM, played straight. A guitar picks each chord with the thumb on the beats and the
 * fingers between them, a rim keeps a three-and-two count and the bass waits for the push before
 * the third beat. A thumb piano has the tune, which starts just after the bar line every time,
 * goes up the chord, leaps and comes down in two long steps: two lines alike, a third that comes
 * down from the top, and the first again to close. The second time a lower one sings a third
 * below it, a flute fills the ends of the lines and a marimba takes long slow steps downward
 * underneath, like a neck going down to the water. Then the flute has a tune of its own in long
 * notes while the thumb piano runs zigzags, and the first tune comes back with everyone.
 * Original composition for Prismfall.
 */

/** The guitar: thumb on the beats (root, fifth), fingers between (tenth, octave, twelfth). */
const PICK = 'x.x.x.x.x.x.x.x.';
const PICK_DEGREES = [1, 10, 5, 8, 1, 10, 5, 12];
/** Three and two: the rim's count, on the fifth of the key. */
const COUNT = '5:3 5:3 5:4 5:2 5:4';
/** The thumb piano's zigzag: low thumb, high thumb, sixteen to the bar. */
const ZIGZAG = [1, 8, 5, 10, 3, 8, 5, 12];
/** The tune's first line (4 bars: I IV vi V). Each bar waits an eighth, goes up the chord, leaps, and comes down in two long steps. */
const LINE = "-:2 3:2 5:2 2':3 1':3 6:4 | -:2 4:2 6:2 3':3 2':3 1':4 | -:2 6:2 1':2 3':3 2':3 1':2 6:2";
const LINE_UP = LINE + " | 7:3 2':3 5':6 -:4";
const LINE_DOWN = LINE + " | 2':3 7:3 5:6 -:4";
/** The third line (IV I ii7 V): down from the top instead. */
const TURN = "4':3 3':3 1':2 6:3 1':3 4':2 | 3':3 2':3 1':2 5:8 | 2':3 1':3 6:2 4:3 6:3 2':2 | 7:3 2':3 5':2 5':4 -:4";
/** The last line (I IV V I): the first one again, brought home. */
const HOME = "-:2 3:2 5:2 2':3 1':3 6:4 | -:2 4:2 6:2 3':3 2':3 1':4 | -:2 7:2 2':2 5':3 4':3 2':2 7:2 | 3':3 2':3 1':6 -:4";
const TUNE = [LINE_UP, LINE_DOWN, TURN, HOME].join(' | ');
const TUNE_CHORDS = ['I', 'IV', 'vi', 'V', 'I', 'IV', 'vi', 'V', 'IV', 'I', 'ii7', 'V', 'I', 'IV', 'V', 'I'];
/** The same a third lower (a fourth where a third would rub), for the second thumb piano. */
const UNDER_LINE = "-:2 1:2 3:2 7:3 6:3 3:4 | -:2 2:2 4:2 1':3 7:3 6:4 | -:2 4:2 6:2 1':3 7:3 6:2 4:2";
const UNDER_UP = UNDER_LINE + " | 5:3 7:3 3':6 -:4";
const UNDER_DOWN = UNDER_LINE + ' | 7:3 5:3 3:6 -:4';
const UNDER_TURN = "2':3 1':3 6:2 4:3 6:3 2':2 | 1':3 7:3 6:2 3:8 | 7:3 6:3 4:2 2:3 4:3 7:2 | 5:3 7:3 3':2 3':4 -:4";
const UNDER_HOME = "-:2 1:2 3:2 7:3 6:3 3:4 | -:2 2:2 4:2 1':3 7:3 6:4 | -:2 5:2 7:2 3':3 2':3 7:2 5:2 | 1':3 7:3 5:6 -:4";
const THIRDS = [UNDER_UP, UNDER_DOWN, UNDER_TURN, UNDER_HOME].join(' | ');
/** The flute at the ends of the lines. */
const ANSWERS = "-:16 | -:16 | -:16 | -:10 3':2 2':2 5:2 | -:16 | -:16 | -:16 | -:10 7:2 2':2 5':2 | -:16 | -:12 3':2 5':2 | -:16 | -:10 5':2 4':2 2':2 | -:16 | -:16 | -:16 | -:8 5':2 3':2 2':2 1':2";
/** The marimba's slow steps: two to the bar, downward. */
const NECKS = '3:8 2:8 | 1:8 6,:8 | 1:8 7,:8 | 7,:8 5,:8 | 3:8 2:8 | 1:8 6,:8 | 1:8 7,:8 | 7,:8 5,:8 | 4:8 6:8 | 5:8 3:8 | 4:8 2:8 | 2:8 7,:8 | 3:8 2:8 | 1:8 6,:8 | 7,:8 2:8 | 1:16';
/** The flute's own tune (8 bars: IV I V vi, IV I V I): a long note, a short one and a longer one, up; then down. */
const WATER = "6:6 1':2 4':8 | 3':6 2':2 1':4 5:4 | 7:6 2':2 5':8 | 3':6 2':2 1':4 6:4 | 6:6 1':2 4':4 6':4 | 5':6 3':2 1':8 | 2':4 7:2 2':2 5':4 4':2 2':2 | 3':4 1':12";
const WATER_CHORDS = ['IV', 'I', 'V', 'vi', 'IV', 'I', 'V', 'I'];
/** The bass, written out: [root, third, fifth] of each chord, every root but the sixth at or above the low keynote. */
const BASS: Record<string, readonly [string, string, string]> = { I: ['1', '3', '5'], ii7: ['2', '4', '6'], IV: ['4', '6', "1'"], V: ['5', '7', "2'"], vi: ['6,', '1', '3'] };
const notes = (chords: readonly string[], bar: (root: string, third: string, fifth: string) => string): string => chords.map((chord) => bar(...(BASS[chord] as readonly [string, string, string]))).join(' | ');
/** Waiting for the push: root, the root again an eighth before the third beat, and the fifth held. */
const push = (chords: readonly string[]): string => notes(chords, (r, _t, f) => `${r}:6 ${r}:2 ${f}:8`);
/** With everyone there it bounces up the chord. */
const bounce = (chords: readonly string[]): string => notes(chords, (r, t, f) => `${r}:4 ${f}:2 ${r}:2 ${t}:4 ${f}:4`);

export default composition({
  id: 'savanna-dawn-morning-at-the-waterhole',
  title: 'Morning at the Waterhole',
  bpm: 120,
  beatsPerBar: 4,
  key: 'B',
  scale: 'major',
  swing: 0,
  space: { decay: 2.2, wet: 0.26, damping: 0.45 },
  stinger: 'kalimba',
  instruments: {
    kalimba: { kind: 'mallet', ratio: 6.27, index: 0.8, decay: 0.7, gain: 0.508, pan: -0.15, reverb: 0.35, delay: 0.1 },
    second: { kind: 'mallet', ratio: 6.27, index: 0.6, decay: 0.6, gain: 0.352, pan: 0.2, reverb: 0.35, layer: 0.3 },
    marimba: { kind: 'mallet', ratio: 4, index: 1.1, decay: 0.7, gain: 0.489, pan: 0.25, reverb: 0.35, layer: 0.25 },
    guitar: { kind: 'guitar', decay: 0.9, cutoff: 3800, gain: 0.489, pan: 0.3, reverb: 0.3 },
    flute: { kind: 'flute', index: 1.1, attack: 0.04, release: 0.16, gain: 0.43, pan: -0.25, reverb: 0.5, delay: 0.12, glide: 0.03 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1500, attack: 0.9, release: 2.2, gain: 0.235, reverb: 0.6, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 500, envAmount: 1.5, decay: 0.18, gain: 0.762 },
    kick: { kind: 'kick', tone: 90, decay: 0.2, gain: 0.684 },
    rim: { kind: 'perc', gain: 0.274, pan: 0.15, reverb: 0.2 },
    shaker: { kind: 'shaker', tone: 6400, decay: 0.045, gain: 0.235, pan: -0.3 },
    clap: { kind: 'clap', gain: 0.215, reverb: 0.3, layer: 0.45 },
    conga: { kind: 'tom', tone: 207.7, decay: 0.12, gain: 0.332, pan: 0.25, reverb: 0.2, layer: 0.3 },
    lowConga: { kind: 'tom', tone: 138.6, decay: 0.18, gain: 0.371, pan: 0.1, reverb: 0.2, layer: 0.3 },
    splash: { kind: 'crash', tone: 5200, decay: 0.8, gain: 0.195, reverb: 0.4 },
  },
  sections: [
    {
      name: 'still water',
      kind: 'intro',
      bars: 4,
      intensity: 0.24,
      chords: ['I', 'IV', 'I', 'V'],
      parts: {
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.52, ramp: [0.7, 1] }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.4, ramp: [0.3, 1] }),
        rim: melody('-:32 | ' + COUNT + ' | ' + COUNT, { octave: 5, vel: 0.44 }),
        bass: melody('-:32 | 1:6 1:2 5:8 | 5:6 5:2 5:2 4:2 3:2 2:2', { octave: 1, gate: 0.8, vel: 0.6 }),
      },
    },
    {
      name: 'zebras first',
      kind: 'verse',
      bars: 16,
      intensity: 0.42,
      chords: TUNE_CHORDS,
      parts: {
        kalimba: melody(TUNE, { octave: 4, vel: 0.56 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.5 }),
        bass: melody(push(TUNE_CHORDS), { octave: 1, gate: 0.8, vel: 0.66 }),
        kick: beat('x.....x.x.......', { vel: 0.78 }),
        rim: melody(COUNT, { octave: 5, vel: 0.46 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.42 }),
      },
    },
    {
      name: 'giraffes, legs wide',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: TUNE_CHORDS,
      parts: {
        kalimba: melody(TUNE, { octave: 4, vel: 0.56 }),
        second: melody(THIRDS, { octave: 4, vel: 0.46 }),
        flute: melody(ANSWERS, { octave: 4, gate: 0.85, vel: 0.5 }),
        marimba: melody(NECKS, { octave: 3, vel: 0.52 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.5 }),
        bass: melody(push(TUNE_CHORDS), { octave: 1, gate: 0.8, vel: 0.68 }),
        kick: beat('x.....x.x.......', { vel: 0.8 }),
        rim: melody(COUNT, { octave: 5, vel: 0.46 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.44 }),
        conga: beat('..x...x.......x.', { vel: 0.54 }),
        lowConga: beat('..........x.x...', { vel: 0.56 }),
      },
    },
    {
      name: 'everyone at once',
      kind: 'build',
      bars: 4,
      intensity: 0.68,
      chords: ['IV', 'V', 'IV', 'V'],
      parts: {
        kalimba: riff('x.'.repeat(16) + 'x'.repeat(32), ZIGZAG, { octave: 3, gate: 1, vel: 0.44, ramp: [0.6, 1] }),
        flute: melody("4':16 | 5':16 | 6':8 4':8 | 7':8 5':4 7':4", { octave: 3, gate: 0.95, vel: 0.48, ramp: [0.8, 1] }),
        marimba: melody("4:8 6:8 | 5:8 7:8 | 4:4 6:4 1':4 6:4 | 5:4 7:4 2':4 5':4", { octave: 3, vel: 0.52, ramp: [0.8, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.5 }),
        bass: melody(bounce(['IV', 'V', 'IV', 'V']), { octave: 1, gate: 0.8, vel: 0.68 }),
        kick: beat('x.....x.x.......', { vel: 0.8, fillLastBar: 'x...x...x.x.x.x.' }),
        rim: melody(COUNT, { octave: 5, vel: 0.46 }),
        shaker: beat('xxxxxxxxxxxxxxxx', { vel: 0.4, ramp: [0.5, 1] }),
        conga: beat('..x...x.......x.', { vel: 0.54, fillLastBar: '..x...x.x.xxxxxx' }),
        lowConga: beat('..........x.x...', { vel: 0.56, fillLastBar: 'x...x...x.x.x.x.' }),
      },
    },
    {
      name: 'morning at the waterhole',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: WATER_CHORDS,
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        flute: melody(WATER, { octave: 4, gate: 0.92, vel: 0.6 }),
        marimba: melody('-:128 | ' + WATER, { octave: 3, vel: 0.5 }),
        kalimba: riff('xxxxxxxxxxxxxxxx', ZIGZAG, { octave: 3, gate: 1, vel: 0.36 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.52 }),
        bass: melody(bounce(WATER_CHORDS), { octave: 1, gate: 0.8, vel: 0.72 }),
        kick: beat('x.....x.x.....x.', { vel: 0.84 }),
        rim: melody(COUNT, { octave: 5, vel: 0.48 }),
        clap: beat('....x.......x...', { vel: 0.6 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.46 }),
        conga: beat('..x...x.......x.', { vel: 0.58 }),
        lowConga: beat('..........x.x...', { vel: 0.6 }),
      },
    },
    {
      name: 'oxpeckers on the rhino',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        flute: melody("-:4 5':1 5':1 -:2 3':1 3':1 -:6 | -:16 | -:4 6':1 6':1 -:2 4':1 4':1 -:6 | -:16 | -:4 5':1 5':1 -:2 3':1 3':1 -:2 5':1 5':1 -:2 | -:16 | -:4 5':1 5':1 -:2 2':1 2':1 -:6 | -:8 7:2 2':2 5':4", { octave: 4, gate: 0.7, vel: 0.5 }),
        kalimba: melody("-:16 | -:2 3:2 5:2 2':3 1':3 6:4 | -:16 | -:2 4:2 6:2 3':3 2':3 1':4 | -:16 | -:2 3:2 5:2 2':3 1':3 6:4 | -:16 | 7:3 2':3 5':6 -:4", { octave: 4, vel: 0.5 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.48 }),
        bass: melody('1:16 | 1:16 | 4:16 | 4:16 | 1:16 | 1:16 | 5:16 | 5:8 5:4 5:2 5:2', { octave: 1, gate: 0.9, vel: 0.58 }),
        rim: melody(COUNT, { octave: 5, vel: 0.4 }),
        shaker: beat('..x...x...x...x.', { vel: 0.34 }),
      },
    },
    {
      name: 'the whole plain drinks',
      kind: 'drop',
      bars: 16,
      intensity: 0.93,
      chords: [...WATER_CHORDS, 'I', 'IV', 'vi', 'V', 'I', 'IV', 'V', 'I'],
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        flute: melody(WATER + ' | ' + LINE_UP + ' | ' + HOME, { octave: 4, gate: 0.92, vel: 0.6 }),
        kalimba: [riff('x'.repeat(128) + '.'.repeat(128), ZIGZAG, { octave: 3, gate: 1, vel: 0.36 }), melody('-:128 | ' + LINE_UP + ' | ' + HOME, { octave: 4, vel: 0.58 })],
        second: melody('-:128 | ' + UNDER_UP + ' | ' + UNDER_HOME, { octave: 4, vel: 0.46 }),
        marimba: melody(WATER + ' | 3:8 2:8 | 1:8 6,:8 | 1:8 7,:8 | 7,:8 5,:8 | 3:8 2:8 | 1:8 6,:8 | 7,:8 2:8 | 1:16', { octave: 3, vel: 0.52 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.54 }),
        bass: melody(bounce([...WATER_CHORDS, 'I', 'IV', 'vi', 'V', 'I', 'IV', 'V', 'I']), { octave: 1, gate: 0.8, vel: 0.74 }),
        kick: beat('x.....x.x.....x.', { vel: 0.86 }),
        rim: melody(COUNT, { octave: 5, vel: 0.48 }),
        clap: beat('....x.......x...', { vel: 0.62, fillLastBar: '....x...x.x.x.xx' }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.48 }),
        conga: beat('..x...x.......x.', { vel: 0.6 }),
        lowConga: beat('..........x.x...', { vel: 0.62 }),
      },
    },
    {
      name: 'ripples',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'IV', 'V', 'I'],
      parts: {
        kalimba: melody(HOME, { octave: 4, vel: 0.5, ramp: [1, 0.7] }),
        guitar: riff(PICK, PICK_DEGREES, { octave: 2, gate: 1.8, vel: 0.5, ramp: [1, 0.7] }),
        bass: melody(push(['I', 'IV', 'V', 'I']), { octave: 1, gate: 0.8, vel: 0.6 }),
        rim: melody(COUNT, { octave: 5, vel: 0.42 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
