import { beat, composition, melody, once, type PartGenerator } from '@prismfall/sdk';

/**
 * "Ferns and Thunder": the last morning of the Cretaceous on a misty river plain, E flat dorian at
 * 74 BPM. The low drum is not a beat, it is a footfall. Something of forty tonnes walks through the
 * piece in the gait of every heavy animal, left hind, left fore, right hind, right fore, and its
 * stride takes seven eighths of a bar that has eight, so each stride comes down an eighth earlier
 * than the last. Whenever the heavy foot would land on the one, the animal stands still for a stride
 * instead and listens; nothing hurries towards the drop, the walk simply comes round to the bar
 * there, takes a whole bar to the stride for a while, and then goes its own way again.
 * Over it breathy reeds ask a question of nine notes and find an answer to it: the question leaps a
 * sixth, the answer an octave. The bass stays on the keynote under both until the drop, where it
 * moves onto the roots and the same chords turn out to be warm and major. Two marimbas, one
 * left and one right, share out the sixteenths between them and never strike together. Two low
 * horns, far left and far right, call across the valley with a turn and a long fall, one after the
 * other, and sound together only in the last bars of the last drop. And high above there is the
 * comet: it knows one note of the question in the intro and one more in every section, two, three,
 * four, until in the outro it has all nine and sings them alone, ending on the sixth, and nobody
 * down there answers.
 * Original composition for Prismfall.
 */

/** The gait in sixteenths, X and x the hind feet, x and o the fore feet, and the ferns closing behind each: seven eighths when it walks for itself ... */
const STRIDE = { hind: 'X......x......', fore: '...x......o...', ferns: '.x..o...x..o..' };
/** ... and a whole bar when it walks with the music. */
const IN_STEP = { hind: 'X.......x.......', fore: '...x.......o....', ferns: '.x..o....x..o...' };
/**
 * Its own walk through `bars` bars, the first stride starting at sixteenth `from` (below zero when it
 * began in the section before). Any later stride that would start on a bar line is left out.
 */
const walk = (part: keyof typeof STRIDE, bars: number, from: number): string => {
  const ground = Array.from({ length: bars * 16 }, () => '.');
  for (let start = from; start < ground.length; start += STRIDE[part].length) {
    if (start !== from && start % 16 === 0) continue;
    [...STRIDE[part]].forEach((foot, i) => {
      if (foot !== '.' && start + i >= 0 && start + i < ground.length) ground[start + i] = foot;
    });
  }
  return ground.join('');
};
/** A bar in which nothing moves. */
const STANDING = '.'.repeat(16);
/** The fore feet are tuned: the left one on the fifth, the right one a step lower. */
const FORE_FEET: Record<string, string> = { x: '5', o: '4' };
const tuned = (prints: string): string => [...prints].map((foot) => `${FORE_FEET[foot] ?? '-'}:1`).join(' ');

/** The question (4 bars): down a fourth, a step up, a leap of a sixth; and again from lower down, coming to rest on the sixth, the note that makes the mode. */
const QUESTION = "5:10 2:2 3:4 | 1':8 7:4 -:4 | 4:10 5:2 2:4 | 6:12 -:4";
/** The answer (4 bars): the same start, but it leaps an octave, holds the top note and comes all the way down to the keynote. */
const ANSWER = "5:10 2:2 3:4 | 3':12 -:4 | 7:6 5:2 4:8 | 2:4 1:8 -:4";
const TUNE = `${QUESTION} | ${ANSWER}`;
/** What the comet knows of the question: its first notes, and silence where the others will be. */
const comet = (known: number): string => {
  let heard = 0;
  return QUESTION.split(' ').map((note) => (/^\d/.test(note) && ++heard > known ? `-:${note.split(':')[1] as string}` : note)).join(' ');
};
/** Its voice: rubbed glass, and the same fainter an octave above. */
const shine = (phrase: string, vel: number): PartGenerator[] => [melody(phrase, { octave: 5, vel }), melody(phrase, { octave: 6, vel: vel * 0.6 })];
/** The question upside down, for the cello when the herd sets out. */
const MIRROR = '2:10 5:2 4:4 | 6,:8 7,:4 -:4 | 3:10 2:2 5:4 | 1:12 -:4';
/** A second voice under the tune, for its answer (4 bars) and for all of it (8 bars): it moves while the tune holds, and fills its rests. */
const UNDER_ANSWER = '5:8 3:8 | 7,:4 3:4 5:4 7:4 | 4:8 2:8 | 1:12 5,:4';
const UNDER = `3:8 4:4 5:4 | 5:12 3:4 | 2:8 4:8 | 1:8 3:4 4:4 | ${UNDER_ANSWER}`;
/** A line over the tune (8 bars) for the time it lies in the cello. */
const OVER = "-:4 7:8 1':4 | 3':12 1':4 | 2':12 1':4 | 1':8 5:4 -:4 | -:4 1':8 3':4 | 7:12 5:4 | 4:8 7:8 | 5:12 -:4";

/** The harmony of the tune, one chord a bar. */
const VALLEY = ['III', 'i', 'VII', 'IVadd9', 'i', 'III', 'VII', 'iadd9'];
const TWICE = [...VALLEY, ...VALLEY];
/** The last time the tune comes home and the chord under it does not. */
const NOT_HOME = [...VALLEY, ...VALLEY.slice(0, 7), 'IVadd9'];
/** The ground that does not move (4 bars). */
const PEDAL = '1:14 -:2 | 1:12 1:4 | 1:14 -:2 | 1:8 1:6 -:2';
/** The ground that does (8 bars): the roots, with the sixth under the fourth chord, and a step towards the next one. */
const roots = (last: string): string => `3:8 3:4 7,:4 | 1:8 1:6 -:2 | 7,:8 7,:6 -:2 | 6,:8 6,:4 7,:4 | 1:8 1:4 7,:4 | 3:8 3:4 1:4 | 7,:8 7,:6 -:2 | ${last}`;
const ROOTS = roots('1:8 1:4 7,:4');
const ROOTS_NOT_HOME = roots('6,:8 6,:6 -:2');

/** Five leaves for every chord, low to high, chosen so that nobody has to move far when the harmony changes. */
const LEAVES: Record<string, readonly string[]> = {
  i: ['5,', '1', '3', '5', "1'"],
  iadd9: ['5,', '1', '3', '5', "2'"],
  ii7: ['6,', '2', '4', '6', "1'"],
  III: ['5,', '7,', '3', '5', '7'],
  IVadd9: ['6,', '1', '4', '5', '6'],
  VII: ['4,', '7,', '2', '4', '7'],
  VIIsus4: ['4,', '7,', '3', '4', '7'],
};
/** The left marimba, a bar at a time (a digit is a leaf, a sixteenth each) ... */
const MOSS = ['1.32.41.3.24.15.', '1.34.2.31.4.52.3', '2.41.35.2.4.1.3.'];
/** ... and the right one, exactly in its gaps. */
const FRONDS = ['.4..3..5.2..4..3', '.5..4.2..3.4..5.', '.3..5..4.2.5.3.4'];
/** The last bar before a drop: both stop a beat early, and only a foot comes down in the gap. */
const HUSH = { moss: '1.32.41.3.24....', fronds: '.4..3..5.2......' };
/** What is left of the left one when it is quiet. */
const DRIPS = ['1.....4..3......', '..2...5.....3...', '1..4......2...5.'];
const leaf = (chord: string, number: number): string => (LEAVES[chord] as readonly string[])[number - 1] as string;
const leaves = (chords: readonly string[], figures: readonly string[]): string =>
  chords.map((chord, bar) => [...(figures[bar % figures.length] as string)].map((digit) => (digit === '.' ? '-:1' : `${leaf(chord, Number(digit))}:1`)).join(' ')).join(' | ');
/** The same leaves held, one voice to each, breathing once a bar: the mist all but the lowest, the choir three of them an octave higher. */
const held = (chords: readonly string[], voices: readonly number[], octave: number, vel: number): PartGenerator[] =>
  voices.map((voice) => melody(chords.map((chord) => `${leaf(chord, voice)}:16`).join(' | '), { octave, gate: 0.66, vel }));
const mist = (chords: readonly string[], vel: number): PartGenerator[] => held(chords, [2, 3, 4, 5], 3, vel);
const choir = (chords: readonly string[], vel: number): PartGenerator[] => held(chords, [2, 4, 5], 4, vel);

/** Chords of the parts without the tune. */
const DARK = ['iadd9', 'iadd9', 'IVadd9', 'IVadd9'];
const TURNING = ['IVadd9', 'IVadd9', 'VIIsus4', 'VII'];
const SETTING_OUT = ['ii7', 'IVadd9', 'III', 'i', 'IVadd9', 'i', 'VIIsus4', 'VII'];
/** A call turns up a step and falls back for a long time; the answer from the other side is the same a third higher, slower and further off. */
const CALL = '5:3 6:6 5:9';
const REPLY = '7,:4 1:6 7,:12';
/** In the end the two are heard together, and the very last time neither falls back. */
const TOGETHER = { call: `${CALL} -:14 5:4 6:12`, reply: '7,:3 1:6 7,:9 -:14 7,:4 1:12' };

export default composition({
  id: 'valley-of-giants-main',
  title: 'Ferns and Thunder',
  bpm: 74,
  beatsPerBar: 4,
  key: 'Eb',
  scale: 'dorian',
  swing: 0,
  space: { decay: 4.8, wet: 0.34, damping: 0.55 },
  stinger: 'marimba',
  instruments: {
    hind: { kind: 'kick', tone: 66, decay: 0.5, gain: 0.64, reverb: 0.18 },
    fore: { kind: 'tom', decay: 0.34, gain: 0.44, pan: 0.08, reverb: 0.3 },
    ferns: { kind: 'shaker', tone: 5200, decay: 0.2, gain: 0.52, pan: 0.18, reverb: 0.3 },
    marimba: { kind: 'mallet', ratio: 4, index: 0.9, decay: 0.42, gain: 0.88, pan: -0.28, reverb: 0.3 },
    undergrowth: { kind: 'mallet', ratio: 4, index: 0.7, decay: 0.34, gain: 0.68, pan: 0.32, reverb: 0.35, layer: 0.4 },
    bull: { kind: 'brass', voices: 3, detune: 8, cutoff: 780, resonance: 0.8, attack: 0.26, release: 0.9, sustain: 0.85, gain: 0.5, pan: -0.75, reverb: 0.8 },
    answer: { kind: 'brass', voices: 2, detune: 7, cutoff: 700, resonance: 0.8, attack: 0.34, release: 1.1, sustain: 0.85, gain: 0.52, pan: 0.78, reverb: 0.95 },
    reeds: { kind: 'flute', index: 2.6, attack: 0.09, release: 0.35, glide: 0.05, gain: 0.58, pan: -0.06, reverb: 0.5, delay: 0.12 },
    cello: { kind: 'strings', voices: 3, detune: 8, cutoff: 1300, attack: 0.22, release: 0.7, gain: 0.54, pan: 0.14, reverb: 0.45 },
    choir: { kind: 'choir', attack: 1.3, release: 2.6, gain: 0.38, reverb: 0.8, layer: 0.55, duck: 0.3 },
    mist: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 950, attack: 1.2, release: 2.6, gain: 0.36, reverb: 0.6, duck: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 400, envAmount: 1.2, decay: 0.3, attack: 0.02, release: 0.3, gain: 0.78, duck: 0.3 },
    comet: { kind: 'organ', voices: 2, cutoff: 6000, attack: 0.16, release: 1.6, gain: 0.34, pan: 0.05, reverb: 0.9, delay: 0.3 },
    thunder: { kind: 'impact', gain: 0.42, reverb: 0.8 },
  },
  sections: [
    {
      name: 'one light over the river',
      kind: 'intro',
      bars: 8,
      intensity: 0.16,
      chords: DARK,
      parts: {
        comet: shine(comet(1), 0.56),
        thunder: once({ vel: 0.4 }),
        mist: mist(DARK, 0.44),
        hind: beat(walk('hind', 8, 28), { vel: 0.76, ramp: [0.6, 1] }),
        fore: melody(tuned(walk('fore', 8, 28)), { octave: 3, vel: 0.58, ramp: [0.6, 1] }),
        ferns: beat(walk('ferns', 8, 28), { vel: 0.6, ramp: [0.6, 1] }),
        bass: melody('-:32 | 1:30 -:2 | 1:30 -:2 | 1:30 -:2', { octave: 2, vel: 0.5 }),
        answer: melody(`-:10 ${REPLY} -:96`, { octave: 3, vel: 0.5 }),
        bull: melody(`-:110 ${CALL}`, { octave: 2, vel: 0.56 }),
        marimba: melody(`-:64 | ${leaves(DARK, DRIPS)}`, { octave: 3, vel: 0.44 }),
      },
    },
    {
      name: 'something very large is walking',
      kind: 'verse',
      bars: 8,
      intensity: 0.32,
      chords: VALLEY,
      parts: {
        reeds: melody(`${QUESTION} | -:64`, { octave: 4, gate: 0.94, vel: 0.56 }),
        comet: shine(`-:64 | ${comet(2)}`, 0.54),
        mist: mist(VALLEY, 0.42),
        bass: melody(PEDAL, { octave: 2, vel: 0.58 }),
        marimba: melody(leaves(VALLEY, MOSS), { octave: 3, vel: 0.42 }),
        hind: beat(walk('hind', 8, -2), { vel: 0.8 }),
        fore: melody(tuned(walk('fore', 8, -2)), { octave: 3, vel: 0.6 }),
        ferns: beat(walk('ferns', 8, -2), { vel: 0.64 }),
        bull: melody(`-:74 ${CALL} -:36`, { octave: 2, vel: 0.58 }),
        answer: melody(`-:98 ${REPLY} -:8`, { octave: 3, vel: 0.52 }),
      },
    },
    {
      name: 'reeds in the mist',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: VALLEY,
      parts: {
        reeds: melody(TUNE, { octave: 4, gate: 0.94, vel: 0.6 }),
        cello: melody(`-:64 | ${UNDER_ANSWER}`, { octave: 3, gate: 0.95, vel: 0.48 }),
        comet: shine(`-:64 | ${comet(3)}`, 0.54),
        mist: mist(VALLEY, 0.44),
        bass: melody(PEDAL, { octave: 2, vel: 0.62 }),
        marimba: melody(leaves(VALLEY, MOSS), { octave: 3, vel: 0.46 }),
        undergrowth: melody(leaves(VALLEY, FRONDS), { octave: 4, vel: 0.36 }),
        hind: beat(walk('hind', 8, -4), { vel: 0.84 }),
        fore: melody(tuned(walk('fore', 8, -4)), { octave: 3, vel: 0.62 }),
        ferns: beat(walk('ferns', 8, -4), { vel: 0.68 }),
        bull: melody(`-:26 ${CALL} -:84`, { octave: 2, vel: 0.52 }),
        answer: melody(`-:80 ${REPLY} -:26`, { octave: 3, vel: 0.5 }),
      },
    },
    {
      name: 'the ground begins to answer',
      kind: 'build',
      bars: 4,
      intensity: 0.62,
      chords: TURNING,
      parts: {
        reeds: melody("5:6 2:2 3:8 | 6:6 3:2 4:8 | 7:6 4:2 5:8 | 1':8 2':8", { octave: 4, gate: 0.96, vel: 0.6, ramp: [0.9, 1.1] }),
        cello: melody('1:16 | 3:12 4:4 | 4:16 | 4:8 2:8', { octave: 3, gate: 0.98, vel: 0.52, ramp: [0.85, 1.15] }),
        comet: shine(comet(4), 0.56),
        choir: choir(TURNING, 0.4),
        mist: mist(TURNING, 0.48),
        bass: melody('1:8 1:8 | 1:4 1:4 1:4 1:4 | 7,:4 7,:4 7,:4 7,:4 | 7,:2 7,:2 7,:2 7,:2 7,:2 7,:2 -:4', { octave: 2, gate: 0.86, vel: 0.64, ramp: [0.94, 1.06] }),
        marimba: melody(leaves(TURNING, [...MOSS, HUSH.moss]), { octave: 3, vel: 0.5, ramp: [0.9, 1.15] }),
        undergrowth: melody(leaves(TURNING, [...FRONDS, HUSH.fronds]), { octave: 4, vel: 0.42, ramp: [0.85, 1.2] }),
        hind: beat(walk('hind', 4, -6), { vel: 0.88 }),
        fore: melody(tuned(walk('fore', 4, -6)), { octave: 3, vel: 0.68 }),
        ferns: [beat(walk('ferns', 4, -6), { vel: 0.72 }), beat('..o...o...o...o.', { vel: 0.7, ramp: [0.3, 1] })],
      },
    },
    {
      name: 'ferns and thunder',
      kind: 'drop',
      bars: 16,
      intensity: 0.84,
      chords: VALLEY,
      parts: {
        thunder: once({ vel: 0.76 }),
        reeds: [melody(TUNE, { octave: 4, gate: 0.95, vel: 0.64, bars: 8 }), melody(`-:128 | ${OVER}`, { octave: 4, gate: 0.95, vel: 0.5 })],
        cello: [melody(TUNE, { octave: 3, gate: 0.96, vel: 0.6, bars: 8 }), melody(`-:128 | ${TUNE}`, { octave: 3, gate: 0.96, vel: 0.74 })],
        comet: shine(`-:64 | ${comet(5)}`, 0.6),
        choir: choir(VALLEY, 0.46),
        mist: mist(VALLEY, 0.48),
        bass: melody(ROOTS, { octave: 2, gate: 0.92, vel: 0.7 }),
        marimba: melody(leaves(TWICE, MOSS), { octave: 3, vel: 0.54 }),
        undergrowth: melody(leaves(TWICE, FRONDS), { octave: 4, vel: 0.46 }),
        hind: beat(IN_STEP.hind.repeat(8) + walk('hind', 7, 0) + STANDING, { vel: 0.94 }),
        fore: melody(tuned(IN_STEP.fore.repeat(8) + walk('fore', 7, 0) + STANDING), { octave: 3, vel: 0.74 }),
        ferns: [beat(IN_STEP.ferns.repeat(8) + walk('ferns', 7, 0) + STANDING, { vel: 0.8 }), beat('..o...o...o..oo...o...o..oo...o.', { vel: 0.7, prob: 0.85 })],
        bull: melody(`-:178 ${CALL} -:60`, { octave: 2, vel: 0.6 }),
        answer: melody(`-:234 ${REPLY}`, { octave: 3, vel: 0.58 }),
      },
    },
    {
      name: 'they stand and look up',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: VALLEY,
      parts: {
        comet: shine(`${comet(6)} | -:64`, 0.58),
        reeds: melody(`-:64 | ${ANSWER}`, { octave: 4, gate: 0.96, vel: 0.54 }),
        mist: mist(VALLEY, 0.44),
        bass: melody('1:60 -:4 | 1:60 -:4', { octave: 2, vel: 0.5 }),
        marimba: melody(leaves(VALLEY, DRIPS), { octave: 3, vel: 0.42 }),
        bull: melody(`-:44 ${CALL} -:66`, { octave: 2, vel: 0.52 }),
        thunder: once({ step: 2, vel: 0.34 }),
      },
    },
    {
      name: 'the herd sets out',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: SETTING_OUT,
      parts: {
        cello: melody(`${MIRROR} | 1:12 4:4 | 5:12 3:4 | 4:8 3:8 | 2:8 4:8`, { octave: 3, gate: 0.96, vel: 0.56, ramp: [0.95, 1.1] }),
        comet: shine(`-:64 | ${comet(7)}`, 0.58),
        reeds: melody("-:64 | 6:16 | 5:16 | 4:8 5:8 | 7:8 2':8", { octave: 4, gate: 0.98, vel: 0.58, ramp: [0.7, 1.1] }),
        choir: choir(SETTING_OUT, 0.42),
        mist: mist(SETTING_OUT, 0.48),
        bass: melody('2:14 -:2 | 4:14 -:2 | 3:12 3:4 | 1:8 1:8 | 6,:8 6,:8 | 1:4 1:4 1:4 1:4 | 7,:4 7,:4 7,:4 7,:4 | 7,:2 7,:2 7,:2 7,:2 7,:2 7,:2 -:4', { octave: 2, gate: 0.88, vel: 0.64, ramp: [0.92, 1.06] }),
        marimba: melody(`${leaves(SETTING_OUT.slice(0, 4), MOSS)} | ${leaves(SETTING_OUT.slice(4), [...MOSS, HUSH.moss])}`, { octave: 3, vel: 0.5, ramp: [0.85, 1.15] }),
        undergrowth: melody(`-:64 | ${leaves(SETTING_OUT.slice(4), [...FRONDS, HUSH.fronds])}`, { octave: 4, vel: 0.44, ramp: [0.7, 1.15] }),
        hind: beat(walk('hind', 8, 30), { vel: 0.9 }),
        fore: melody(tuned(walk('fore', 8, 30)), { octave: 3, vel: 0.7 }),
        ferns: [beat(walk('ferns', 8, 30), { vel: 0.74 }), beat('..o...o...o...o.', { vel: 0.7, ramp: [0.1, 1] })],
        bull: melody(`-:14 ${CALL} -:34 ${CALL} -:44`, { octave: 2, vel: 0.56 }),
        answer: melody(`-:44 ${REPLY} -:18 ${REPLY} -:22`, { octave: 3, vel: 0.54 }),
      },
    },
    {
      name: 'the last morning',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: NOT_HOME,
      parts: {
        thunder: once({ vel: 0.8 }),
        reeds: [melody(TUNE, { octave: 4, gate: 0.95, vel: 0.66, bars: 8 }), melody(`-:128 | ${TUNE}`, { octave: 5, gate: 0.95, vel: 0.52 })],
        cello: [melody(UNDER, { octave: 3, gate: 0.96, vel: 0.62, bars: 8 }), melody(`-:128 | ${TUNE}`, { octave: 4, gate: 0.96, vel: 0.62 })],
        comet: shine(`-:64 | ${comet(8)}`, 0.62),
        choir: choir(NOT_HOME, 0.5),
        mist: mist(NOT_HOME, 0.48),
        bass: melody(`${ROOTS} | ${ROOTS_NOT_HOME}`, { octave: 2, gate: 0.92, vel: 0.72 }),
        marimba: melody(leaves(NOT_HOME, MOSS), { octave: 3, vel: 0.56 }),
        undergrowth: melody(leaves(NOT_HOME, FRONDS), { octave: 4, vel: 0.48 }),
        hind: beat(IN_STEP.hind.repeat(12) + walk('hind', 4, 0), { vel: 0.96 }),
        fore: [melody(tuned(IN_STEP.fore.repeat(12) + walk('fore', 4, 0)), { octave: 3, vel: 0.76 }), melody('1:3 5,:3 1:3 7,:3 '.repeat(20) + '-:16', { octave: 4, vel: 0.5 })],
        ferns: [beat(IN_STEP.ferns.repeat(12) + walk('ferns', 4, 0), { vel: 0.82 }), beat('..o...o...o..oo...o...o..oo...o.', { vel: 0.74, prob: 0.9 })],
        bull: melody(`-:208 ${TOGETHER.call}`, { octave: 2, vel: 0.62 }),
        answer: melody(`-:208 ${TOGETHER.reply}`, { octave: 3, vel: 0.6 }),
      },
    },
    {
      name: 'what the comet was saying',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: VALLEY.slice(0, 4),
      parts: {
        comet: shine(comet(9), 0.62),
        mist: mist(VALLEY.slice(0, 4), 0.44),
        bass: melody(PEDAL, { octave: 2, vel: 0.54 }),
        marimba: melody(leaves(VALLEY.slice(0, 4), DRIPS), { octave: 3, vel: 0.44 }),
        hind: beat(walk('hind', 4, -8), { vel: 0.8, ramp: [1, 0.9] }),
        fore: melody(tuned(walk('fore', 4, -8)), { octave: 3, vel: 0.6 }),
        ferns: beat(walk('ferns', 4, -8), { vel: 0.64 }),
      },
    },
  ],
  loopFrom: 1,
});
