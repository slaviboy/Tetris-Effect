import { beat, composition, melody, type PartGenerator } from '@prismfall/sdk';

/**
 * "Sulphur and Sky": a hot spring under a blue morning, F# mixolydian at 102 BPM on a lazy swing.
 * One number runs the piece: how many sixteenths lie between two bubbles. A clay pot blows one
 * every five, a smaller glass one every seven, over a groove in four that never leaves the
 * keynote, and a slide horn yawns a tune over it: two short notes, a leap up to the flat seventh
 * and a slow droop. In the builds the ground itself lifts, a semitone a bar for eight bars, while
 * the gap closes from five sixteenths to one; then the geyser goes, on the chord the ground was
 * climbing to, and the water falls back in drops that come half a sixteenth apart, then one, two,
 * three, four, and at five the groove is there again as if nothing had happened. After the first
 * eruption there is only steam, two chords of it, and out of the steam the tune comes back upside
 * down; after the second one the tune and its reflection are played together, one under the other,
 * as the spring holds the sky.
 * Original composition for Prismfall.
 */

type Note = ReturnType<PartGenerator>[number];
type Context = Parameters<PartGenerator>[0];

const BAR = 16;
/** F# mixolydian by numbers, for the parts that are counted rather than written: 1 is the keynote of the octave. */
const STEPS = [0, 2, 4, 5, 7, 9, 10];
const pitch = (degree: number, octave: number): number => 12 * (octave + 1) + 6 + 12 * Math.floor((degree - 1) / 7) + (STEPS[(((degree - 1) % 7) + 7) % 7] as number);
/** The chord of the bar a step falls in. */
const chordAt = (ctx: Context, step: number): Context['chords'][number] => ctx.chords[Math.min(ctx.bars - 1, Math.floor(step / BAR))] as Context['chords'][number];
const fade = (ramp: readonly [number, number], at: number, total: number): number => ramp[0] + ((ramp[1] - ramp[0]) * at) / total;
/** The backbeat drags its feet by a hair: that is the laziness of this groove. */
const late = (part: PartGenerator, by: number): PartGenerator => (ctx) => part(ctx).map((note) => ({ ...note, step: note.step + by }));

// ---------------------------------------------------------------- the one number

const times = (count: number, gap: number): number[] => Array.from({ length: count }, () => gap);
/** At rest: a bubble every five sixteenths, or every seven, for ever. */
const FIVES = [5];
const SEVENS = [7];
/** Pressure (8 bars): the gap closes, five, four, three, two, one. */
const QUICKENING = [...times(4, 5), ...times(6, 4), ...times(8, 3), ...times(16, 2), ...times(28, 1)];
/** Release (8 bars): the drops come half a sixteenth apart, one, two, three, four and at last five, and five after the last one the clay pot is back. */
const THINNING = [...times(16, 0.5), ...times(32, 1), ...times(16, 2), ...times(8, 3), ...times(3, 4), ...times(4, 5)];

interface Pot {
  /** Sixteenths from each note of a bubble to its first. */
  readonly figure: readonly number[];
  /** Its notes, counted from the root of the chord it rises in; the bubbles take these in turn. */
  readonly bubbles: readonly (readonly number[])[];
  /** The first note of a bubble lies in the octave above this one. */
  readonly floor: number;
}
/** The clay pot: a low note and a higher one right behind it. */
const CLAY: Pot = { figure: [0, 1], bubbles: [[5, 8], [7, 10], [5, 9], [3, 8]], floor: 56 };
/** The glass pot: smaller, higher, three notes. */
const GLASS: Pot = { figure: [0, 1, 3], bubbles: [[8, 10, 12], [5, 8, 9], [7, 8, 10]], floor: 68 };

/** Bubbles, `gaps` sixteenths apart; the last gap repeats to the end. A bubble that has no room for its figure hurries through it. */
const bubbling = (pot: Pot, gaps: readonly number[], opts: { vel: number; ramp?: readonly [number, number]; from?: number; until?: number }): PartGenerator => (ctx) => {
  const notes: Note[] = [];
  const total = opts.until ?? ctx.bars * BAR;
  for (let at = opts.from ?? 0, n = 0; at < total; n++) {
    const gap = gaps[Math.min(n, gaps.length - 1)] as number;
    const bubble = pot.bubbles[n % pot.bubbles.length] as readonly number[];
    const root = chordAt(ctx, at).degree;
    let lift = 0;
    const first = pitch(root + (bubble[0] as number) - 1, 3);
    while (first + lift < pot.floor) lift += 12;
    while (first + lift >= pot.floor + 12) lift -= 12;
    bubble.forEach((degree, i) => {
      const step = at + Math.min(pot.figure[i] as number, (gap * i) / bubble.length);
      if (step >= total) return;
      notes.push({ inst: ctx.inst, step, note: pitch(root + degree - 1, 3) + lift, dur: 1.5, vel: opts.vel * (i === 0 ? 0.8 : 1) * (0.94 + ctx.rand() * 0.12) * fade(opts.ramp ?? [1, 1], step, ctx.bars * BAR) });
    });
    at += gap;
  }
  return notes;
};

/** Water falling back: down the chord in sheets, each sheet starting lower than the last, `gaps` sixteenths from drop to drop. */
const falling = (gaps: readonly number[], opts: { from: number; to: number; sheet: number; vel: number; start?: number }): PartGenerator => (ctx) => {
  const notes: Note[] = [];
  const start = opts.start ?? 0;
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  let at = start;
  let top = opts.from;
  let last = top + 1;
  for (const gap of gaps) {
    const share = (at - start) / total;
    const chord = chordAt(ctx, at).tones.map((degree) => pitch(degree, 3) % 12);
    const next = (below: number): number => { let note = below - 1; while (!chord.includes(note % 12)) note--; return note; };
    let note = next(last);
    let fresh = last === top + 1;
    if (note < top - opts.sheet) {
      top = Math.round(opts.from + (opts.to - opts.from) * share);
      note = next(top + 1);
      fresh = true;
    }
    notes.push({ inst: ctx.inst, step: at, note, dur: Math.max(2, gap), vel: opts.vel * (fresh ? 1.15 : 0.95) * (1 - 0.35 * share) * (0.94 + ctx.rand() * 0.12) });
    last = note;
    at += gap;
  }
  return notes;
};

/** Steam from the crack: a puff at each of `gaps`, louder or softer as it goes. */
const puffing = (gaps: readonly number[], opts: { vel: number; ramp: readonly [number, number]; until?: number }): PartGenerator => (ctx) => {
  let at = 0;
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  return gaps.map((gap) => ({ gap, step: (at += gap) - gap })).filter(({ step }) => step < (opts.until ?? total)).map(({ gap, step }) => ({ inst: ctx.inst, step, note: 60, dur: gap, vel: opts.vel * fade(opts.ramp, step, total) }));
};
/** In the builds the steam keeps the bubbles' law at twice their distance; when the geyser goes it opens its own way, two, three, four and on to fifteen. */
const HISS = [...times(2, 10), ...times(3, 8), ...times(4, 6), ...times(8, 4), ...times(14, 2)];
const ROAR = Array.from({ length: 14 }, (_, i) => i + 2);

// ---------------------------------------------------------------- the ground

/** The ground (8 bars): it does not move. Only the light on it changes. */
const GROUND = ['I7', 'I7', 'VIIadd9', 'IVadd9', 'I7', 'v7', 'IVadd9', 'I7'];
/** Its bass: seven sixteenths of keynote and then three steps of three, down into the shade, then up into the sun. */
const SHADE = '1:5 -:2 1:2 -:1 7,:2 -:1 5,:2 -:1';
const SUN = '1:5 -:2 1:2 -:1 2:2 -:1 3:2 -:1';
const TREAD = [SHADE, SUN, SHADE, '1:5 -:2 1:2 -:1 3:2 -:1 5:2 -:1', SHADE, '1:5 -:2 1:2 -:1 5:2 -:1 7:1 5:1 -:1', SHADE, '1:5 -:2 1:1 1:1 -:1 2:2 -:1 3:1 2:1 -:1'].join(' | ');
/** The same tread upside down, for the verse in which everything is. */
const TURNED_SHADE = '1:5 -:2 1:2 -:1 2:2 -:1 4:2 -:1';
const TURNED_SUN = '1:5 -:2 1:2 -:1 7,:2 -:1 6,:2 -:1';
const TURNED_TREAD = [TURNED_SHADE, TURNED_SUN, TURNED_SHADE, '1:5 -:2 1:2 -:1 6,:2 -:1 4,:2 -:1', TURNED_SHADE, '1:5 -:2 1:2 -:1 4,:2 -:1 2:1 4:1 -:1', TURNED_SHADE, TURNED_SUN].join(' | ');
/** The steam organ: three pipes sinking a step at a time through the ground's chords, two puffs in one bar and four in the next. */
const puffs = (notes: string): string => notes.split(' ').map((note, bar) => (bar % 2 ? `${note}:5 -:2 ${note}:2 -:1 ${note}:2 -:1 ${note}:2 -:1` : `${note}:8 -:2 ${note}:5 -:1`)).join(' | ');
const PIPES = ['7 7 7 6 5 4 4 3', '5 5 4 4 3 2 1 1', '3 3 2 1 7, 7, 6, 7,'];
const TURNED_PIPES = ['6 6 5 5 4 4 4 5', '4 4 3 3 2 2 1 3', '1 1 1 7, 7, 7, 6, 7,'];
/** Whole notes, `steps` long, for the voices that only stand. */
const slow = (notes: string, steps: number): string => notes.split(' ').map((note) => `${note}:${steps}`).join(' | ');

const KICK = 'x.........x.....x......x..x.....x.........x..o..x......x..x...o.';
const SLAP = '....x.......x.......x..o....x.......x.......x.......x..o.o..x..o';
const SHAKE = 'o.xoo.xoo.xoo.xoo.xoo.xo..xoo.xxo.xoo.xoo.xoo.xoo.xoo.x.o.xoo.xo';

// ---------------------------------------------------------------- the tune

/**
 * A yawn (two short notes, the leap, and a droop that catches itself before it flops), the same yawn
 * a step higher, a smaller one that turns over, and a lazy tumble from the top. The first yawn leaves
 * its droop, seven, five, six, hanging on the third; the tumble ends with the same three notes and
 * takes them home.
 */
const YAWNS = "-:2 1:3 1:3 7:5 5:1 6:2 | 3:6 -:10 | -:2 2:3 2:3 1':5 6:1 7:2 | 4:6 -:10 | -:2 5:3 5:3 7:4 6:2 5:2 | 7,:6 1:2 -:8 | -:2 1':2 3':4 2':2 1':2 7:2 5:2";
/** The tumble ends on the flat seventh the first time, a question; then at home. */
const ASKED = `${YAWNS} | 6:2 5:2 3:2 7,:7 -:3`;
const YAWN = `${YAWNS} | 6:2 5:2 3:2 1:6 -:4`;
/** The tune upside down (a degree and its reflection add up to nine), over the chords that suit it: the yawn falls and the tumble climbs. */
const TURNED = "-:2 1':3 1':3 2:5 4:1 3:2 | 6:6 -:10 | -:2 7:3 7:3 1:5 3:1 2:2 | 5:6 -:10 | -:2 4:3 4:3 2:4 3:2 4:2 | 2':6 1':2 -:8 | -:2 1:2 6,:4 7,:2 1:2 2:2 4:2 | 3:2 4:2 6:2 1':6 -:4";
const TURNED_GROUND = ['IVadd9', 'IVadd9', 'I7', 'I7', 'VIIadd9', 'VIIadd9', 'IVadd9', 'I7'];
/** What the kettle makes of it, in the gaps. */
const PIPS = "-:16 | -:8 3:1 3:1 2':3 7:2 -:1 | -:16 | -:8 4:1 4:1 3':3 1':2 -:1 | -:16 | -:9 5:1 5:1 4':2 2':2 -:1 | -:16 | -:12 1':1 1':1 5:2";
/** A mud pot says bloop: a short note and a slide up out of it. Never twice in the same place. */
const BLOOP = '-:29 1:1 6:2 | -:32 | -:19 5,:1 3:2 -:10 | -:27 7,:1 5:2 -:2';

// ---------------------------------------------------------------- pressure

/** The ground lifts (8 bars): a semitone a bar from the sixth of the key towards the fourth, which is the chord the geyser goes on. */
const LIFT = [39, 40, 41, 42, 43, 44, 45, 46];
const LIFTING = ['vi7', 'VIIadd9', 'v7', 'I7', 'I7', 'ii7', 'v7', 'I7'];
const LIFTING_PIPES = ["5 4 7 7 7 1' 2' 3'", "3 2 4 5 5 6 7 1'", '1 1 2 3 3 4 5 7'];
const lifting = (opts: { vel: number; ramp: readonly [number, number]; until?: number }): PartGenerator => (ctx) =>
  LIFT.flatMap((note, bar) => [[0, 7], [7, 3], [10, 3], [13, 3]].map(([step, dur]) => ({ inst: ctx.inst, step: bar * BAR + (step as number), note, dur: (dur as number) * 0.96, vel: opts.vel * (step === 0 ? 1 : 0.9) * fade(opts.ramp, bar, LIFT.length) }))).filter((note) => note.step < (opts.until ?? ctx.bars * BAR));
/** Before every new step of it the mud says bloop, a semitone higher each time. */
const glooping = (opts: { vel: number; until: number }): PartGenerator => (ctx) =>
  LIFT.slice(1).flatMap((note, bar) => [{ inst: ctx.inst, step: (bar + 1) * BAR - 1, note: note + 5, dur: 1, vel: opts.vel }, { inst: ctx.inst, step: (bar + 1) * BAR, note: note + 12, dur: 2, vel: opts.vel }]).filter((note) => note.step < opts.until);
/** The horn holds its breath and tries the yawn's leap, wider every time: a third, a fourth, a tritone, a seventh, and over the top. */
const WIDER = "-:2 6,:3 6,:3 1:8 | -:16 | -:2 2:3 2:3 5:8 | -:16 | -:2 3:3 3:3 7:8 | -:16 | -:2 5:3 5:3 4':8 | 5':12 -:4";
/** After the steam the leaps fall instead: a third, a fifth, a tritone, a seventh. */
const DEEPER = "-:2 3':3 3':3 1':8 | -:16 | -:2 2':3 2':3 5:8 | -:16 | -:2 7:3 7:3 3:8 | -:16 | -:2 4':3 4':3 5:8 | 3:6 -:10";
/** The kettle comes to the boil: two notes, changing places at the bubbles' own pace. */
const whistling = (gaps: readonly number[], opts: { from: number; until: number; vel: number; ramp: readonly [number, number] }): PartGenerator => (ctx) => {
  const notes: Note[] = [];
  for (let at = opts.from, n = 0; at < opts.until; n++) {
    const gap = Math.min(gaps[Math.min(n, gaps.length - 1)] as number, opts.until - at);
    notes.push({ inst: ctx.inst, step: at, note: pitch(n % 2 ? 8 : 7, 4), dur: gap * 0.96, vel: opts.vel * fade(opts.ramp, at - opts.from, opts.until - opts.from) });
    at += gap;
  }
  return notes;
};
const SIMMER = [8, 8, 6, 6, 4, 4, 3, 3, 2, 2, 2, 2, 1];

// ---------------------------------------------------------------- release

/** The eruption (8 bars): the fourth, the flat seventh, and then down by fifths until the keynote is home again. */
const ERUPTION = ['IVadd9', 'IVadd9', 'VIIadd9', 'VIIadd9', 'ii7', 'ii7', 'v7', 'v7'];
/** What it sings: the yawn at half speed, twice, with nothing left of it but the leap and the droop, and each landing the start of the next leap; then two long falls. */
const SKY = "-:4 5:6 5:6 | 4':10 2':6 | 1':6 1':5 1':5 | 7':10 5':6 | 4':8 2':8 | 6:12 -:4 | 7:8 5:8 | 4:12 -:4";
/** The open chords under it: stacked fifths and one voice above them that moves by step. */
const OPEN = ["6' 7' 6' 5'", "5 1' 1' 7", '1 4 4 2', '4, 7, 6, 5,'].map((voice) => slow(voice, 32));
/** The ground's rhythm, let off its lead: a root a bar and the octave it jumps to. */
const plunge = (roots: string): string => roots.split(' ').map((pair) => pair.split('/')).map(([root, leap]) => `${root}:5 -:2 ${root}:2 -:1 ${root}:2 -:1 ${leap}:2 -:1`).join(' | ');
const DEEP = plunge("4/4, 4/4, 7,/7 7,/7 2/2, 2/2, 5,/5 5,/5");
/** The last time round the ground does move, one chord a bar, and every chord holds a note of the tune and one of its reflection. */
const WALKING = ['I7', 'vi7', 'VIIadd9', 'IVadd9', 'v7', 'VIIadd9', 'IVadd9', 'I7'];
const WALK = plunge("1/1' 6,/6 7,/7 4/4, 5,/5 7,/7 4/4, 1/1'");
const WALKING_PIPES = ["7 5 4 6 7 7 6 7", '5 3 2 4 4 4 4 5', '3 1 7, 1 2 2 1 3'];

/** Steam (8 bars): two chords, B major with its ninth and the same chord a whole step lower, each breathed out twice. */
const STEAM = [[47, 54, 61, 63], [47, 58, 61, 66], [45, 52, 59, 61], [45, 56, 59, 64]];
/** Water a long way off, which keeps no time at all. */
const FAR_WATER = [13, 9, 17, 11, 15, 8, 19];
const breaths = (opts: { vel: number }): PartGenerator => (ctx) => STEAM.flatMap((chord, i) => chord.map((note) => ({ inst: ctx.inst, step: i * 32, note, dur: 24, vel: opts.vel * (i % 2 ? 0.92 : 1) })));

export default composition({
  id: 'painted-springs-main',
  title: 'Sulphur and Sky',
  bpm: 102,
  beatsPerBar: 4,
  key: 'F#',
  scale: 'mixolydian',
  swing: 0.26,
  space: { decay: 2.6, wet: 0.28, damping: 0.5 },
  stinger: 'glass',
  instruments: {
    horn: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 7, cutoff: 1300, resonance: 0.8, envAmount: 0.7, attack: 0.045, decay: 0.5, release: 0.18, glide: 0.12, gain: 0.95, pan: -0.06, reverb: 0.3 },
    kettle: { kind: 'flute', index: 1.6, attack: 0.03, release: 0.2, glide: 0.05, gain: 0.75, pan: 0.2, reverb: 0.5, delay: 0.15 },
    clay: { kind: 'mallet', ratio: 2, index: 1.5, decay: 0.4, gain: 1.1, pan: -0.36, reverb: 0.25 },
    glass: { kind: 'mallet', ratio: 3, index: 0.9, decay: 0.4, gain: 0.8, pan: 0.4, reverb: 0.4, delay: 0.12, layer: 0.1 },
    organ: { kind: 'organ', voices: 3, cutoff: 1500, attack: 0.05, release: 0.22, gain: 0.4, pan: 0.14, reverb: 0.35, duck: 0.15 },
    sky: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 13, cutoff: 2200, attack: 0.3, release: 2.6, gain: 0.55, reverb: 0.7, duck: 0.15 },
    fall: { kind: 'guitar', decay: 1.1, cutoff: 5200, gain: 1.05, pan: -0.28, reverb: 0.5, delay: 0.2, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 520, envAmount: 1.5, decay: 0.2, gain: 0.6 },
    mud: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 1400, envAmount: 0.1, attack: 0.004, decay: 0.2, release: 0.07, glide: 0.09, gain: 0.8, pan: -0.45, reverb: 0.35, delay: 0.1 },
    kick: { kind: 'kick', tone: 84, decay: 0.26, gain: 0.66 },
    slap: { kind: 'snare', tone: 165, decay: 0.15, gain: 0.9, pan: 0.06, reverb: 0.3, layer: 0.2 },
    shaker: { kind: 'shaker', tone: 6400, decay: 0.07, gain: 1.1, pan: 0.32, layer: 0.15 },
    steam: { kind: 'flute', index: 14, attack: 0.9, release: 2.2, gain: 0.35, pan: 0.3, reverb: 0.7 },
    vent: { kind: 'shaker', tone: 5000, decay: 1.6, gain: 0.9, pan: -0.3, reverb: 0.5 },
  },
  sections: [
    {
      name: 'a crack in the crust',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I7', 'I7', 'IVadd9', 'I7'],
      parts: {
        clay: bubbling(CLAY, FIVES, { vel: 0.66, ramp: [0.8, 1] }),
        vent: beat('x...............................................x...............', { vel: 0.6 }),
        organ: [melody(slow('5 5 4 3', 32), { octave: 3, vel: 0.44 }), melody(slow('3 3 1 1', 32), { octave: 3, vel: 0.44 })],
        shaker: beat('.'.repeat(32) + SHAKE.slice(32) + SHAKE.slice(0, 32) + SHAKE.slice(32), { vel: 0.6, ramp: [0.5, 1] }),
        bass: melody(`-:64 | ${SHADE} | ${SUN} | ${SHADE} | ${SUN}`, { octave: 2, gate: 1, vel: 0.6 }),
        kick: beat('.'.repeat(96) + KICK.slice(0, 32), { vel: 0.7 }),
        mud: melody('-:29 1:1 6:2 | -:32 | -:19 5,:1 3:2 -:10 | -:28 7,:1 5:1 6:2', { octave: 3, gate: 1, vel: 0.6 }),
      },
    },
    {
      name: 'warm ground',
      kind: 'verse',
      bars: 8,
      intensity: 0.42,
      chords: GROUND,
      parts: {
        horn: melody(ASKED, { octave: 3, vel: 0.62 }),
        clay: bubbling(CLAY, FIVES, { vel: 0.56 }),
        organ: PIPES.map((pipe) => melody(puffs(pipe), { octave: 3, vel: 0.42 })),
        bass: melody(TREAD, { octave: 2, gate: 1, vel: 0.64 }),
        kick: beat(KICK, { vel: 0.8 }),
        slap: late(beat(SLAP, { vel: 0.64 }), 0.14),
        shaker: beat(SHAKE, { vel: 0.7 }),
        mud: melody(BLOOP, { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
    {
      name: 'two pots',
      kind: 'verse',
      bars: 8,
      intensity: 0.5,
      chords: GROUND,
      parts: {
        horn: melody(YAWN, { octave: 3, vel: 0.64 }),
        kettle: melody(PIPS, { octave: 4, vel: 0.5 }),
        clay: bubbling(CLAY, FIVES, { vel: 0.56 }),
        glass: bubbling(GLASS, SEVENS, { vel: 0.5 }),
        organ: PIPES.map((pipe) => melody(puffs(pipe), { octave: 3, vel: 0.44 })),
        bass: melody(TREAD, { octave: 2, gate: 1, vel: 0.66 }),
        kick: beat(KICK, { vel: 0.82 }),
        slap: late(beat(SLAP, { vel: 0.68 }), 0.14),
        shaker: beat(SHAKE, { vel: 0.74 }),
        mud: melody(BLOOP, { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
    {
      name: 'the ground lifts',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: LIFTING,
      parts: {
        bass: lifting({ vel: 0.63, ramp: [0.88, 1.12] }),
        mud: glooping({ vel: 0.6, until: 128 }),
        clay: bubbling(CLAY, QUICKENING, { vel: 0.62, ramp: [0.8, 1.05] }),
        glass: bubbling(GLASS, SEVENS, { vel: 0.5, ramp: [0.8, 1.15] }),
        horn: melody(WIDER, { octave: 3, vel: 0.64, ramp: [0.9, 1.1] }),
        kettle: melody("-:64 | 7:16 | 1':16 | 2':16 | 3':16", { octave: 4, gate: 0.98, vel: 0.46, ramp: [0.6, 1.1] }),
        organ: LIFTING_PIPES.map((pipe) => melody(puffs(pipe), { octave: 3, vel: 0.48, ramp: [0.85, 1.2] })),
        kick: beat(KICK.repeat(2).slice(0, 112) + 'x...x...x.x.x.x.', { vel: 0.82, ramp: [0.95, 1.08] }),
        slap: late(beat(SLAP.repeat(2).slice(0, 112) + '....x.......x.oo', { vel: 0.68, ramp: [0.9, 1.1] }), 0.14),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.74, ramp: [0.7, 1.1] }),
        vent: puffing(HISS, { vel: 0.58, ramp: [0.4, 1.2] }),
      },
    },
    {
      name: 'sulphur and sky',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...ERUPTION, ...GROUND],
      parts: {
        vent: puffing(ROAR, { vel: 0.95, ramp: [1, 0.35] }),
        sky: OPEN.map((voice) => melody(`${voice} | -:128`, { octave: 3, gate: 0.95, vel: 0.58 })),
        fall: falling(THINNING, { from: 90, to: 66, sheet: 21, vel: 0.62 }),
        kettle: melody(`${SKY} | ${PIPS}`, { octave: 4, gate: 0.95, vel: 0.56 }),
        horn: melody(`-:128 | ${YAWN}`, { octave: 3, vel: 0.66 }),
        clay: bubbling(CLAY, FIVES, { vel: 0.58, from: 128 }),
        glass: bubbling(GLASS, SEVENS, { vel: 0.52, from: 128 }),
        organ: PIPES.map((pipe) => melody(`-:128 | ${puffs(pipe)}`, { octave: 3, vel: 0.46 })),
        bass: melody(`${DEEP} | ${TREAD}`, { octave: 2, gate: 1, vel: 0.7 }),
        kick: beat(('X.........x.....' + 'x.........x.....'.repeat(7)) + KICK.repeat(2), { vel: 0.86 }),
        slap: late(beat('........x...............x.....o.'.repeat(4) + SLAP.repeat(2), { vel: 0.74 }), 0.14),
        shaker: beat('x.oxo.oxo.oxo.ox'.repeat(8) + SHAKE.repeat(2), { vel: 0.8 }),
        mud: melody('-:128 | ' + BLOOP, { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
    {
      name: 'steam',
      kind: 'break',
      bars: 8,
      intensity: 0.16,
      chords: ['IV9', 'IV9', 'IV9', 'IV9', 'v7', 'v7', 'v7', 'v7'],
      parts: {
        sky: breaths({ vel: 0.46 }),
        steam: melody("1':20 -:12 | 5':12 -:20 | -:8 4':16 -:8 | 7:24 -:8", { octave: 4, gate: 1, vel: 0.62 }),
        vent: beat('x.....................x...............x.........................' + '......x.......................x.....................x...........', { vel: 0.74 }),
        glass: [melody("-:22 5':3 1':7 | -:41 2':3 -:20 | -:10 4':3 7:19", { octave: 4, vel: 0.4 }), bubbling(GLASS, FAR_WATER, { vel: 0.25 })],
        mud: melody('-:77 1:1 5:2 -:48', { octave: 3, gate: 1, vel: 0.5 }),
        clay: bubbling(CLAY, FIVES, { vel: 0.44, from: 100, ramp: [0, 1] }),
      },
    },
    {
      name: 'the same yawn upside down',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: TURNED_GROUND,
      parts: {
        horn: melody(TURNED, { octave: 3, vel: 0.64 }),
        kettle: melody("-:16 | -:9 6:1 6:1 5':3 -:2 | -:16 | -:9 5:1 5:1 3':2 1':2 -:1 | -:16 | -:9 4:1 4:1 2':3 -:2 | -:32", { octave: 4, vel: 0.5 }),
        clay: bubbling(CLAY, SEVENS, { vel: 0.6 }),
        glass: bubbling(GLASS, FIVES, { vel: 0.48 }),
        organ: TURNED_PIPES.map((pipe) => melody(puffs(pipe), { octave: 3, vel: 0.44 })),
        bass: melody(TURNED_TREAD, { octave: 2, gate: 1, vel: 0.66 }),
        kick: beat(KICK, { vel: 0.8 }),
        slap: late(beat(SLAP, { vel: 0.66 }), 0.14),
        shaker: beat(SHAKE, { vel: 0.72 }),
        mud: melody(BLOOP, { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
    {
      name: 'the kettle',
      kind: 'build',
      bars: 8,
      intensity: 0.72,
      chords: LIFTING,
      parts: {
        bass: lifting({ vel: 0.65, ramp: [0.88, 1.12], until: 120 }),
        mud: (ctx) => [...glooping({ vel: 0.6, until: 120 })(ctx), ...melody('-:124 1:1 5:2 -:1', { octave: 3, gate: 1, vel: 0.75 })(ctx)],
        clay: bubbling(CLAY, QUICKENING, { vel: 0.64, ramp: [0.8, 1.05], until: 120 }),
        glass: bubbling(GLASS, QUICKENING.map((gap) => gap + (gap > 1 ? 1 : 0)), { vel: 0.54, ramp: [0.8, 1.15], until: 120 }),
        horn: melody(DEEPER, { octave: 3, vel: 0.64, ramp: [0.9, 1.1] }),
        kettle: whistling(SIMMER, { from: 48, until: 120, vel: 0.52, ramp: [0.6, 1.15] }),
        organ: LIFTING_PIPES.map((pipe) => melody(puffs(pipe).replace(/(-:1 \S+ ){2}-:1$/, '-:7'), { octave: 3, vel: 0.5, ramp: [0.85, 1.2] })),
        kick: beat('x...x...x...x...'.repeat(7) + 'x...x...........', { vel: 0.8, ramp: [0.95, 1.08] }),
        slap: late(beat(SLAP.repeat(2).slice(0, 112) + '....x...........', { vel: 0.7, ramp: [0.9, 1.1] }), 0.14),
        shaker: beat('xoxoxoxoxoxoxoxo'.repeat(7) + 'xoxoxoxo........', { vel: 0.76, ramp: [0.7, 1.1] }),
        vent: puffing(HISS, { vel: 0.62, ramp: [0.4, 1.2], until: 119 }),
      },
    },
    {
      name: 'the whole basin goes',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: [...ERUPTION, ...WALKING],
      parts: {
        vent: puffing(ROAR, { vel: 1, ramp: [1, 0.35] }),
        sky: OPEN.map((voice) => melody(`${voice} | -:128`, { octave: 3, gate: 0.95, vel: 0.6 })),
        fall: falling(THINNING, { from: 90, to: 66, sheet: 21, vel: 0.66 }),
        kettle: [melody(`${SKY} | -:128`, { octave: 4, gate: 0.95, vel: 0.58 }), melody(`-:128 | ${TURNED}`, { octave: 4, vel: 0.56 })],
        horn: [melody(`${SKY} | -:128`, { octave: 3, gate: 0.95, vel: 0.56 }), melody(`-:128 | ${YAWN}`, { octave: 3, vel: 0.68 })],
        clay: bubbling(CLAY, FIVES, { vel: 0.6, from: 128 }),
        glass: [falling(THINNING.slice(8), { from: 92, to: 72, sheet: 16, vel: 0.5, start: 4 }), bubbling(GLASS, SEVENS, { vel: 0.54, from: 128 })],
        organ: WALKING_PIPES.map((pipe) => melody(`-:128 | ${puffs(pipe)}`, { octave: 3, vel: 0.48 })),
        bass: melody(`${DEEP} | ${WALK}`, { octave: 2, gate: 1, vel: 0.72 }),
        kick: beat(('X.........x.....' + 'x.........x.....'.repeat(7)) + KICK.repeat(2), { vel: 0.88 }),
        slap: late(beat('........x...............x.....o.'.repeat(4) + SLAP.repeat(2), { vel: 0.78 }), 0.14),
        shaker: beat('x.oxo.oxo.oxo.ox'.repeat(8) + SHAKE.repeat(2), { vel: 0.84 }),
        mud: melody('-:128 | ' + BLOOP, { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
    {
      name: 'puddles',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I7', 'I7', 'IVadd9', 'I7'],
      parts: {
        horn: melody('-:2 1:3 1:3 7:8 | 5:3 6:3 3:10 | -:32', { octave: 3, vel: 0.58 }),
        clay: bubbling(CLAY, FIVES, { vel: 0.56 }),
        glass: melody("-:7 5':5 1':8 7:12 | -:4 6:28", { octave: 4, vel: 0.42 }),
        organ: [melody(slow('5 5 4 3', 16), { octave: 3, vel: 0.42 }), melody(slow('3 3 1 1', 16), { octave: 3, vel: 0.42 })],
        bass: melody([SHADE, SUN, SHADE, SUN].join(' | '), { octave: 2, gate: 1, vel: 0.6 }),
        kick: beat(KICK, { vel: 0.7 }),
        shaker: beat(SHAKE, { vel: 0.6 }),
        mud: melody('-:46 1:1 6:2 -:15', { octave: 3, gate: 1, vel: 0.56 }),
      },
    },
  ],
  loopFrom: 1,
});
