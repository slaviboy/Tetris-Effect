import { beat, composition, melody, once } from '@prismfall/sdk';

/**
 * "Compass and Gold Leaf": a page of a star atlas engraved by candlelight, in B flat dorian at 62.
 * Everything in it opens like a pair of compasses. The ground bass steps out from the keynote one
 * degree wider each time (up a second, down a third, up a fourth, down a fifth, up a sixth, down a
 * seventh) and is the same from the first bar to the last. Over it a plucked line in running
 * sixteenths never lifts the pen: two short strokes, a leap of four steps, then of five, six and
 * seven, each with a longer way back, so the accents drift against the beat (6, 7, 8 and 9
 * sixteenths apart) and close up again. Bare outline first; then cross-hatching, a second string in
 * groups of strokes that is the same line in a mirror; then the gold, bells on every star where a
 * line leaps. One candle burns alone, the pen goes at half speed and keeps the ground as well. Then
 * the beast steps out of the page: a bowed tune that is those four leaps written large, in phrases
 * of three bars over a ground of four, sung once in full; a bell touches each star before the tune
 * reaches it, and from the third phrase a low bowed voice moves as its reflection. At the end only
 * its first notes are left in the plucks. Original composition for Prismfall.
 */

/** The ground: keynote, 2, 7, 3, 6, 4, 5 and home. Never changed. */
const GROUND = '1:16 | 2:8 7,:8 | 3:8 6,:8 | 4:8 5,:8';
/** One chord a bar for whoever plays along; the held voices below are written out. */
const FIELD = ['iadd9', 'VII', 'IV7', 'IVadd9'];
/** The low air: the top voice stays on the keynote, like the leg of the compass that does not move, until the others have passed it. */
const AIR = [
  '3:16 | 4:16 | 5:16 | 6:8 7:8 | 3:16 | 4:16 | 5:16 | 6:8 5:8',
  "5:16 | 6:16 | 7:8 1':8 | 1':16 | 5:16 | 6:16 | 7:8 1':8 | 1':16",
  "1':16 | 1':16 | 1':8 3':8 | 4':16 | 1':16 | 1':16 | 1':8 3':8 | 4':8 3':8",
];
/** The viols under the gold: the second time the keynote carries the bright fourth chord of the mode. */
const VIOLS = [
  '3:16 | 4:16 | 5:16 | 6:8 7:8 | 4:16 | 4:16 | 5:16 | 6:8 5:8',
  "5:16 | 6:16 | 7:8 1':8 | 1':16 | 6:16 | 6:16 | 7:8 1':8 | 1':16",
  "1':16 | 1':16 | 1':8 3':8 | 4':16 | 1':16 | 2':16 | 1':8 3':8 | 4':8 3':8",
];
/** And under the beast: that bright chord waits for the long note at the bottom of the longest way down. */
const COURT = [
  '3:16 | 4:16 | 5:16 | 6:8 7:8 | 3:16 | 4:16 | 5:16 | 6:8 5:8 | 3:16 | 4:16 | 5:16 | 6:8 5:8 | 3:8 4:8 | 4:16 | 5:16 | 6:8 5:8',
  "5:16 | 6:16 | 7:8 1':8 | 1':16 | 5:16 | 6:16 | 7:8 1':8 | 1':16 | 5:16 | 6:16 | 7:8 1':8 | 1':16 | 5:8 6:8 | 6:16 | 7:8 1':8 | 1':16",
  "1':16 | 1':16 | 1':8 3':8 | 4':16 | 1':16 | 1':16 | 1':8 3':8 | 4':8 3':8 | 1':16 | 1':16 | 1':8 3':8 | 4':16 | 1':16 | 1':16 | 1':8 3':8 | 4':8 3':8",
];
/** The first four bars of a longer line. */
const page = (line: string): string => line.split(' | ').slice(0, 4).join(' | ');

// ---- the pen

/** One sweep: two short strokes, a leap `leap` steps up to a star, and the way back down. */
const sweep = (leap: number): number[] => [-2, -1, ...Array.from({ length: leap - 1 }, (_, i) => leap - 1 - i), -1];
const OPENING = [4, 5, 6, 7].flatMap(sweep);
const CLOSING = [7, 6, 5, 4].flatMap(sweep);
/** The same line with up and down exchanged, about the fourth degree. */
const mirror = (line: readonly number[]): number[] => line.map((degree) => 8 - degree);
/** First page (four bars): sweeps that open upward, then downward ones that close. Two notes join each half to the next. */
const RECTO = [...OPENING, 2, 7, ...mirror(CLOSING), 7, 8];
/** Second page: the first one in the mirror. */
const VERSO = mirror(RECTO);
/** The leaf read from the front, and held up to the light from behind: at every moment each is the other's mirror. */
const FRONT = [...RECTO, ...VERSO];
const BACK = [...VERSO, ...RECTO];
/** Both halves upward: the pen keeps to its low strings while the beast sings. */
const LOW = [...OPENING, 1, 0, ...CLOSING, 1, 0];
/** Where in the 64 sixteenths of a page each sweep starts, and how far it leaps. */
const SWEEPS = [[0, 4], [6, 5], [13, 6], [21, 7], [32, 7], [41, 6], [49, 5], [56, 4]] as const;
/** A star is the note a leap lands on. */
const star = (at: number): boolean => SWEEPS.some(([start]) => at % 64 === start + 2);
const between = (at: number): boolean => !star(at);
/** A stroke is any note of the way back from a star, the star included. */
const stroke = (at: number): boolean => SWEEPS.some(([start, leap]) => at % 64 >= start + 2 && at % 64 <= start + leap);
const all = (): boolean => true;
/** Writes out the chosen notes of a line, each `steps` sixteenths long, with rests for the others. */
const draw = (line: readonly number[], chosen: (at: number) => boolean, steps = 1): string => line.map((degree, at) => `${chosen(at) ? degree : '-'}:${steps}`).join(' ');

/** Gold dust: a few grains that fall after the widest leaps. */
const DUST = "-:24 6':1 5':1 3':1 2':1 -:4 | -:12 2':2 1':2 5:2 -:14 | -:26 5':1 3':1 2':1 5:1 -:2 | -:20 3':2 2':2 -:8";
/** The burin on the copper: a scratch for every stroke. */
const SCRATCH = '..Xoo...Xooo...Xoooo...Xooooo.....Xooooo...Xoooo...Xooo...Xoo...';

// ---- the beast

/** The tune: the same two notes, a leap of four, five, six and seven steps, and down again by falling fourths, all the way after the widest leap. */
const BEAST = "-:4 5:2 6:2 3':8 | 2':6 6:2 1':8 | 5:12 -:4 | -:4 5:2 6:2 4':8 | 3':6 7:2 2':8 | 6:12 -:4 | -:4 5:2 6:2 5':8 | 4':6 1':2 3':8 | 7:4 1':4 2':8 | -:4 5:2 6:2 6':8 | 5':6 2':2 4':6 1':2 | 3':6 7:2 2':6 6:2 | 1':4 5:8 -:4 | -:4 5:2 6:2 2':8 | 1':6 6:2 5:8 | -:4 5:2 6:2 1':8";
/** Its reflection in the page, from the third phrase on: the same rhythm with every step turned the other way. */
const REFLECTION = '-:96 | -:4 3:2 2:2 -4:8 | -3:6 0:2 -2:8 | 1:4 0:4 -1:8 | -:4 3:2 2:2 -5:8 | -4:6 -1:2 -3:6 0:2 | -2:6 1:2 -1:6 2:2 | 0:4 3:8 -:4 | -:4 3:2 2:2 -1:8 | 0:6 2:2 3:8 | -:4 3:2 2:2 0:8';
/** The gold leaf on the next star, on the downbeat before the tune leaps to it. */
const GILDING = "3':16 | -:32 | 4':16 | -:32 | 5':16 | -:32 | 6':16 | -:48 | 2':16 | -:16 | 1':16";

export default composition({
  id: 'star-atlas-main',
  title: 'Compass and Gold Leaf',
  bpm: 62,
  beatsPerBar: 4,
  key: 'Bb',
  scale: 'dorian',
  swing: 0.06,
  space: { decay: 5.2, wet: 0.36, damping: 0.55 },
  stinger: 'gold',
  instruments: {
    pen: { kind: 'guitar', decay: 1.7, cutoff: 3400, gain: 0.86, pan: -0.22, reverb: 0.4, delay: 0.08 },
    hatch: { kind: 'guitar', decay: 1.1, cutoff: 4400, gain: 0.8, pan: 0.34, reverb: 0.5, delay: 0.1, layer: 0.25 },
    ground: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.5, attack: 0.02, release: 0.5, gain: 0.5 },
    depth: { kind: 'sub', attack: 0.06, release: 0.7, gain: 0.28 },
    air: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 9, cutoff: 620, attack: 1.7, release: 3.2, gain: 0.26, reverb: 0.6 },
    gold: { kind: 'bell', ratio: 3, index: 0.9, decay: 3.2, gain: 0.27, pan: 0.12, reverb: 0.7, delay: 0.2 },
    dust: { kind: 'bell', ratio: 5.4, index: 0.6, decay: 1.8, gain: 0.23, pan: -0.4, reverb: 0.85, delay: 0.45, layer: 0.45 },
    beast: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 9, cutoff: 1500, envAmount: 0.4, attack: 0.13, decay: 0.9, release: 0.5, gain: 0.8, pan: 0.05, reverb: 0.5, delay: 0.12, glide: 0.07 },
    shadow: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 8, cutoff: 900, envAmount: 0.4, attack: 0.18, decay: 0.9, release: 0.6, gain: 0.64, pan: -0.12, reverb: 0.5, glide: 0.09 },
    viols: { kind: 'strings', voices: 4, detune: 10, cutoff: 1500, attack: 0.9, release: 1.8, gain: 0.27, reverb: 0.6, layer: 0.45 },
    heart: { kind: 'kick', tone: 60, decay: 0.32, gain: 0.55, layer: 0.3 },
    press: { kind: 'tom', decay: 0.45, gain: 0.5, pan: -0.15, reverb: 0.45, layer: 0.45 },
    burin: { kind: 'shaker', tone: 5400, decay: 0.05, gain: 0.55, pan: 0.36, reverb: 0.25, layer: 0.25 },
    leaf: { kind: 'riser', gain: 0.9, pan: 0.3, reverb: 0.5 },
  },
  sections: [
    {
      name: 'a clean sheet',
      kind: 'intro',
      bars: 4,
      intensity: 0.15,
      chords: FIELD,
      parts: {
        pen: melody('5,:4 6,:4 3:8 | -:8 5,:2 6,:2 4:4 | -:16 | -:8 5,:2 6,:2 5:4', { octave: 3, gate: 3, vel: 0.62 }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.44 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.42 }),
        air: AIR.map((voice) => melody(page(voice), { octave: 2, gate: 1, vel: 0.46 })),
        leaf: once({ step: 38, dur: 5, vel: 0.5 }),
      },
    },
    {
      name: 'outline',
      kind: 'verse',
      bars: 8,
      intensity: 0.32,
      chords: FIELD,
      parts: {
        pen: [melody(draw(FRONT, between), { octave: 3, gate: 2.4, vel: 0.5 }), melody(draw(FRONT, star), { octave: 3, gate: 4, vel: 0.7 })],
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.52 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.46 }),
        air: AIR.map((voice) => melody(voice, { octave: 2, gate: 1, vel: 0.5 })),
        leaf: once({ step: 123, dur: 5, vel: 0.46 }),
      },
    },
    {
      name: 'cross-hatching',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: FIELD,
      parts: {
        pen: [melody(draw(BACK, between), { octave: 3, gate: 2.4, vel: 0.52 }), melody(draw(BACK, star), { octave: 3, gate: 4, vel: 0.72 })],
        hatch: melody(draw(FRONT, stroke), { octave: 3, gate: 1.6, vel: 0.52 }),
        burin: beat(SCRATCH, { vel: 0.6 }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.56 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.48 }),
        air: AIR.map((voice) => melody(voice, { octave: 2, gate: 1, vel: 0.54 })),
        heart: beat('x...............|x.......o.......', { vel: 0.6 }),
        leaf: once({ step: 123, dur: 5, vel: 0.5 }),
      },
    },
    {
      name: 'gold size',
      kind: 'build',
      bars: 4,
      intensity: 0.62,
      chords: FIELD,
      parts: {
        pen: [melody(draw(RECTO, between), { octave: 3, gate: 2.4, vel: 0.54, ramp: [0.9, 1.1] }), melody(draw(RECTO, star), { octave: 3, gate: 4, vel: 0.74 })],
        hatch: melody(draw(VERSO, all), { octave: 3, gate: 1.8, vel: 0.52, ramp: [0.8, 1.1] }),
        gold: melody(draw(RECTO, star), { octave: 4, vel: 0.56, ramp: [0.7, 1] }),
        viols: AIR.map((voice) => melody(page(voice), { octave: 3, gate: 0.96, vel: 0.5, ramp: [0.4, 1.1] })),
        burin: beat(SCRATCH, { vel: 0.66, ramp: [0.8, 1.1] }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.6 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.5 }),
        air: AIR.map((voice) => melody(page(voice), { octave: 2, gate: 1, vel: 0.56 })),
        heart: beat('x.......o.......|x.......x.......', { vel: 0.64 }),
        press: melody('-:12 5,:4 | -:12 5,:4 | -:12 5,:2 5,:2 | -:8 5,:2 5,:2 5,:2 5,:2', { octave: 3, vel: 0.5, ramp: [0.6, 1.1] }),
        leaf: once({ step: 58, dur: 6, vel: 0.62 }),
      },
    },
    {
      name: 'gold leaf',
      kind: 'drop',
      bars: 8,
      intensity: 0.8,
      chords: FIELD,
      parts: {
        pen: [melody(draw(BACK, between), { octave: 3, gate: 2.4, vel: 0.54 }), melody(draw(BACK, star), { octave: 3, gate: 4, vel: 0.76 })],
        hatch: melody(draw(FRONT, all), { octave: 3, gate: 1.8, vel: 0.52 }),
        gold: [melody(draw(FRONT, star), { octave: 4, vel: 0.68 }), melody(draw(BACK, star), { octave: 4, vel: 0.44 })],
        dust: melody(DUST, { octave: 4, vel: 0.56 }),
        viols: VIOLS.map((voice) => melody(voice, { octave: 3, gate: 0.96, vel: 0.54 })),
        burin: beat(SCRATCH, { vel: 0.66 }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.64 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.54 }),
        air: AIR.map((voice) => melody(voice, { octave: 2, gate: 1, vel: 0.56 })),
        heart: beat('x.........o.....|x.......x.......|x.......x.......|x.......x.....o.', { vel: 0.68 }),
        press: melody('-:8 5,:6 5,:2 | -:12 5,:4 | -:8 5,:6 5,:2 | -:12 5,:2 5,:2', { octave: 3, vel: 0.52 }),
        leaf: once({ step: 122, dur: 6, vel: 0.5 }),
      },
    },
    {
      name: 'by one candle',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: FIELD,
      parts: {
        pen: [melody(draw(RECTO, between, 2), { octave: 3, gate: 2, vel: 0.46 }), melody(draw(RECTO, star, 2), { octave: 3, gate: 3, vel: 0.62 }), melody(GROUND, { octave: 2, gate: 1, vel: 0.5 })],
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.42 }),
        air: AIR.map((voice) => melody(voice, { octave: 2, gate: 1, vel: 0.46, ramp: [0.85, 1.15] })),
        gold: melody("-:48 4':16 | -:48 1':16", { octave: 4, vel: 0.42 }),
      },
    },
    {
      name: 'the beast steps out',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: FIELD,
      parts: {
        beast: melody(BEAST, { octave: 3, gate: 0.97, vel: 0.74 }),
        shadow: melody(REFLECTION, { octave: 3, gate: 0.97, vel: 0.7 }),
        gold: [melody(GILDING, { octave: 4, vel: 0.66 }), melody(GILDING, { octave: 3, vel: 0.5 })],
        pen: [melody(draw(LOW, between), { octave: 3, gate: 2.2, vel: 0.44 }), melody(draw(LOW, star), { octave: 3, gate: 3, vel: 0.58 })],
        hatch: melody(`-:128 | ${draw(mirror(LOW), stroke)} | ${draw(mirror(LOW), stroke)}`, { octave: 3, gate: 1.4, vel: 0.44 }),
        dust: melody(DUST, { octave: 4, vel: 0.52 }),
        viols: COURT.map((voice) => melody(voice, { octave: 3, gate: 0.96, vel: 0.47, ramp: [0.65, 1.2] })),
        burin: beat(SCRATCH, { vel: 0.62, ramp: [0.6, 1.1] }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.66, ramp: [0.9, 1.06] }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.56 }),
        air: COURT.map((voice) => melody(voice, { octave: 2, gate: 1, vel: 0.56, ramp: [0.85, 1.12] })),
        heart: beat('x.........o.....|x.......x.......|x.......x.......|x.......x.....o.', { vel: 0.7, ramp: [0.75, 1.1] }),
        press: melody('-:8 5,:6 5,:2 | -:12 5,:4 | -:8 5,:6 5,:2 | -:12 5,:2 5,:2', { octave: 3, vel: 0.56, ramp: [0.5, 1.15] }),
        leaf: once({ step: 250, dur: 6, vel: 0.46 }),
      },
    },
    {
      name: 'the ink dries',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: FIELD,
      parts: {
        pen: melody('-:4 5,:2 6,:2 3:8 | -:16 | -:4 5,:4 6,:8 | -:16', { octave: 3, gate: 3, vel: 0.62 }),
        ground: melody(GROUND, { octave: 2, gate: 0.96, vel: 0.46 }),
        depth: melody(GROUND, { octave: 1, gate: 0.96, vel: 0.44 }),
        air: AIR.map((voice) => melody(page(voice), { octave: 2, gate: 1, vel: 0.48 })),
        leaf: once({ step: 58, dur: 6, vel: 0.46 }),
      },
    },
  ],
  loopFrom: 1,
});
