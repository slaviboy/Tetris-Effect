import { bassline, beat, composition, melody, once, riff, type PartGenerator } from '@prismfall/sdk';

/**
 * "Water Steps": one stairway at four speeds, F in scale at 140 BPM. Two mallets, one on the left
 * bank and one on the right, never strike together: each part is full of holes, and only the two
 * of them make the line that runs through every sixteenth. The core tune under it, on low soft
 * bells, is the left hand's own part at a quarter of the speed, so the shape that flickers past in
 * two bars takes eight to walk down, and a low bell marks each time it comes round. The answer in
 * it sets out like the question, one step up, and the whole of it moves from terrace to terrace:
 * always the same shape, from another note of the scale, and at the edge the running stops for half
 * a bar while water spills over. The left hand plays alone at first, then the right one fills the
 * holes; a terrace lower the rain sets in, written by hand and in no metre, it thickens as the
 * steps go down faster, and when everything runs at once the hands take four terraces to a round.
 * Then the rain stops in the middle of a word, and what is left is the same interlocking four times
 * slower: the core tune, and the right hand's part as its reflection. From there the steps go up.
 * At the end the harp has the shape at half speed and the bass at an eighth, so that all four
 * stairways stand in the light together. Original composition for Prismfall.
 */

/**
 * The stairway, thirty-two sixteenths: the lower steps are the left hand's, the upper ones the
 * right hand's, counted in scale steps from the terrace the hands stand on; a dot is a hole. The
 * second bar begins as the first did, one step up.
 */
export const LEFT = '0 . 1 . . -1 . 0 . -3 . . -2 . -1 . 1 . 2 . . 0 . -1 . -2 . . 0 . . .'.split(' ');
export const RIGHT = '. 2 . 3 2 . 1 . 1 . -1 0 . 0 . 0 . 3 . 4 3 . 2 . 1 . -1 1 . 1 2 3'.split(' ');
/** The two bars of the left hand, which at a quarter of the speed are the two halves of the tune. */
const QUESTION = LEFT.slice(0, 16);
const ANSWER = LEFT.slice(16);

/**
 * A hand's way over the terraces, as a line for `melody`: once round the shape on each terrace (5
 * is the top one, D flat, 4 the next one down), `pace` sixteenths to the step: 1 runs, 4 is the
 * core tune. A note sounds for `ring` steps at most, never into the next one. `edge` leaves out
 * the last steps of the way, where the water goes over.
 */
const HOLE = Number.NaN;
const walk = (hand: readonly string[], terraces: readonly number[], pace = 1, ring = 1, edge = 0): string => {
  const slots = terraces.flatMap((terrace) => hand.map((step) => (step === '.' ? HOLE : terrace + Number(step))));
  slots.fill(HOLE, slots.length - edge);
  const line: string[] = [];
  for (let i = 0; i < slots.length; ) {
    let next = i + 1;
    while (next < slots.length && Number.isNaN(slots[next])) next++;
    const sounding = Number.isNaN(slots[i]) ? 0 : Math.min(next - i, ring);
    if (sounding > 0) line.push(`${slots[i]}:${sounding * pace}`);
    if (next - i > sounding) line.push(`-:${(next - i - sounding) * pace}`);
    i = next;
  }
  return line.join(' ');
};
const rest = (bars: number): string => `-:${bars * 16}`;
/** The running stops this many sixteenths before the end of a round. */
const EDGE = 8;

/** The level of the water: it rises and sinks once in eight bars, so nothing that runs stands still. */
const tide = (part: PartGenerator, depth = 0.14): PartGenerator => (ctx) => part(ctx).map((e) => ({ ...e, vel: e.vel * (1 - depth * Math.cos((e.step / 128) * 2 * Math.PI)) }));

/** Water going over the edge of a terrace: down with little eddies, quickening as it falls. Eight sixteenths. */
const spill = (terrace: number): string => [5, 4, 3, 4, 2, 3, 1, 2, 0].map((step, i) => `${terrace + step}:${[1.5, 1, 1, 1, 1, 0.75, 0.75, 0.5, 0.5][i]}`).join(' ');
/** And thrown up again off the stones. */
const splash = (terrace: number): string => [-4, -2, -3, -1, 0, 2, 1, 3, 4].map((step, i) => `${terrace + step}:${[0.5, 0.5, 0.75, 0.75, 1, 1, 1, 1, 1.5][i]}`).join(' ');

/** The low bell: one stroke at the head of every round of eight bars, and a smaller one half way. */
const turn = (rounds: readonly number[], half: number, vel: number): PartGenerator[] => [
  melody(rounds.map((root) => `${root}:128`).join(' '), { octave: 2, vel }),
  melody(`-:64 ${half}:64`, { octave: 3, vel: vel * 0.75 }),
];

/** The rain: eight bars of first drops, eight of a shower, four of a downpour, and what it does to the leaves meanwhile. */
const DRIZZLE = '..........x.....|...x............|......x......o..|.............x..|x.......o.......|.....x.....x....|..o............x|........x..o....';
const SHOWER = '..x....x..o..x..|x..o...x.....x.o|.x...x....o.x...|...x..o..x....x.|x....o.x...x...o|..x..x....o..x..|.o..x...x..x....|x..o..x...o.x..x';
const DOWNPOUR = 'x.xo.x..xo.x.xx.|o.x.xx.o.x..xo.x|.xo.x.xx..o.xx.o|x..xo.xx.xo..x.x';
const RUSTLE = '....o.......x...|..o.......o.....|......x.......o.|o.........x.....|..x...o.......x.|....o.....x.....|x.....o.....o...|..o...x...o...x.';
const HISS = 'xoxxoxxoxoxxoxox|oxxoxoxxoxxoxxox|xxoxoxxoxxoxoxxo|xoxxoxxoxoxoxxox';
/** Which leaf each drop hits: seven in turn, so that they never fall in with the bar. */
const LEAVES = [1, 3, 0, 4, 2, 5, -1];

/** The left hand's rhythm at half speed, for the bass; and its holes, for the hand drum. */
const TREAD = 'X...x.....x...x...x.....o...x...';
const BETWEEN = '..o...x.o...x...o...x.o...o...x.';
const BETWEEN_BUSY = '..o...x.o...x...o...x.o.x.o.x.xo';

/** The chords under the tune, a bar each: on the top terrace, on the next one down, and from G flat. */
const TOP = ['vsus2', 'vsus2', 'ii7', 'ii7', 'iii', 'iii', 'isus4', 'iisus4'];
const LOWER = ['isus4', 'isus4', 'vsus2', 'iisus4', 'iii', 'isus4', 'iisus2', 'iadd9'];
const HIGH = ['ii7', 'iisus2', 'v7', 'vsus2', 'iii', 'iisus4', 'vsus2', 'iisus4'];
/** And where the bass itself walks down the stairway, half as fast as the bells: sixteen bars. */
const DEEP = ['iisus4', 'iii', 'i', 'isus4', 'iisus2', 'iv', 'vsus2', 'isus4', 'iiisus4', 'iv', 'ii7', 'iisus4', 'i', 'v7', 'iisus4', 'iisus2'];

/**
 * The haze over the water: at most three held notes to a bar (low, middle, high; "-" is none),
 * chosen so that they do not rub a half step against the tune. A voice that stays where it is is
 * not struck again.
 */
const haze = (bars: readonly string[], vel: number): PartGenerator[] =>
  [0, 1, 2].map((voice) => {
    const line: { note: string; length: number }[] = [];
    for (const bar of bars) {
      const note = bar.split(' ')[voice] ?? '-';
      const last = line[line.length - 1];
      if (last?.note === note) last.length += 16;
      else line.push({ note, length: 16 });
    }
    return melody(line.map(({ note, length }) => `${note}:${length}`).join(' '), { octave: 3, vel, gate: 1 });
  });
const OPEN = "3 - 1'";
const WARM = '3 5 -';
const FULL = "3 5 1'";
const LEVEL = "3 - 3'";
const WIDE = "3 5 3'";
const FOURTHS = "4 - 1'";
const TOP_HAZE = [OPEN, OPEN, WARM, OPEN, WIDE, OPEN, FOURTHS, FULL];
const LOWER_HAZE = [OPEN, OPEN, OPEN, FULL, FULL, FOURTHS, FULL, FOURTHS];
const HIGH_HAZE = ['2 5 -', WARM, OPEN, OPEN, OPEN, LEVEL, OPEN, WIDE];
const DEEP_HAZE = [WARM, WARM, OPEN, OPEN, LEVEL, OPEN, OPEN, FOURTHS, WARM, LEVEL, LEVEL, OPEN, OPEN, LEVEL, FULL, WIDE];
const four = (bar: string): string[] => [bar, bar, bar, bar];

export default composition({
  id: 'monsoon-terraces-main',
  title: 'Water Steps',
  bpm: 140,
  beatsPerBar: 4,
  key: 'F',
  scale: 'inScale',
  swing: 0,
  space: { decay: 2.8, wet: 0.3, damping: 0.4 },
  stinger: 'core',
  instruments: {
    left: { kind: 'mallet', ratio: 4, index: 0.9, decay: 0.4, gain: 0.92, pan: -0.45, reverb: 0.3, delay: 0.06 },
    right: { kind: 'mallet', ratio: 4, index: 1.05, decay: 0.36, gain: 0.88, pan: 0.45, reverb: 0.3, delay: 0.06 },
    core: { kind: 'epiano', ratio: 2, index: 1.1, decay: 2.2, gain: 0.78, pan: -0.06, reverb: 0.45, delay: 0.1 },
    mirror: { kind: 'bell', ratio: 3, index: 0.5, decay: 2.6, gain: 0.46, pan: 0.24, reverb: 0.8, delay: 0.35 },
    voice: { kind: 'organ', voices: 2, cutoff: 3200, attack: 0.06, release: 0.4, gain: 0.56, pan: 0.08, reverb: 0.55, layer: 0.5 },
    harp: { kind: 'guitar', decay: 1, cutoff: 3600, gain: 0.95, pan: 0.2, reverb: 0.4, delay: 0.12 },
    turn: { kind: 'bell', ratio: 1.41, index: 1.2, decay: 5.5, gain: 0.56, reverb: 0.6 },
    haze: { kind: 'pad', wave: 'triangle', voices: 3, detune: 9, cutoff: 1700, attack: 0.9, release: 2, gain: 0.4, reverb: 0.55 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.3, decay: 0.24, gain: 0.6, duck: 0.15 },
    pulse: { kind: 'kick', tone: 84, decay: 0.24, gain: 0.66, layer: 0.4 },
    skin: { kind: 'tom', tone: 98, decay: 0.24, gain: 0.68, pan: -0.18, reverb: 0.3, layer: 0.35 },
    rain: { kind: 'perc', gain: 0.55, pan: 0.34, reverb: 0.4, delay: 0.1 },
    hiss: { kind: 'shaker', tone: 6200, decay: 0.1, gain: 1, pan: -0.3, reverb: 0.2 },
    wind: { kind: 'riser', gain: 0.6, reverb: 0.5 },
  },
  sections: [
    {
      name: 'before the rain',
      kind: 'intro',
      bars: 8,
      intensity: 0.24,
      chords: ['vsus2', 'vsus2', 'vsus2', 'vsus2', 'ii7', 'ii7', 'iisus4', 'iisus4'],
      parts: {
        left: melody(walk(LEFT, [5, 5, 5, 5]), { octave: 4, vel: 0.56, ramp: [0.8, 1] }),
        right: melody(`${rest(4)} ${walk(RIGHT, [5, 5], 1, 1, EDGE)}`, { octave: 4, vel: 0.52 }),
        haze: haze([...four(OPEN), ...four(FULL)], 0.5),
        turn: turn([5], 2, 0.62),
        harp: melody(`-:120 ${spill(5)}`, { octave: 4, vel: 0.42 }),
      },
    },
    {
      name: 'the top terrace',
      kind: 'verse',
      bars: 16,
      intensity: 0.42,
      chords: TOP,
      parts: {
        left: tide(melody(walk(LEFT, [5, 5, 6, 5], 1, 1, EDGE), { octave: 4, vel: 0.5 })),
        // The second time round the right hand waits for two bars, and the holes can be heard.
        right: tide(melody(`${walk(RIGHT, [5, 5, 6, 5], 1, 1, EDGE)} ${rest(2)} ${walk(RIGHT, [5, 6, 5], 1, 1, EDGE)}`, { octave: 4, vel: 0.47 })),
        core: melody(walk(LEFT, [5], 4, 2), { octave: 3, vel: 0.62 }),
        haze: haze(TOP_HAZE, 0.44),
        turn: turn([5], 3, 0.54),
        bass: bassline('x...............|x.........x.....', { octave: 2, gate: 0.9, vel: 0.56 }),
        harp: melody(`-:120 ${spill(5)} -:120 ${spill(4)}`, { octave: 4, vel: 0.44 }),
        skin: beat(`${'.'.repeat(64)}|..o.......x.....|......o.........|..o.......x.....|..............o.`, { vel: 0.5 }),
        // The last three bars: a drop, two more, one.
        rain: riff(`${'.'.repeat(208)}|.........o......|....o.........x.|...........o....`, LEAVES, { octave: 5, vel: 0.44 }),
      },
    },
    {
      name: 'one step down, in the rain',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: LOWER,
      parts: {
        // This time it is the left hand that waits.
        left: tide(melody(`${walk(LEFT, [4, 4, 5, 4], 1, 1, EDGE)} ${rest(2)} ${walk(LEFT, [4, 5, 4], 1, 1, EDGE)}`, { octave: 4, vel: 0.52 })),
        right: tide(melody(walk(RIGHT, [4, 4, 5, 4], 1, 1, EDGE), { octave: 4, vel: 0.49 })),
        core: melody(walk(LEFT, [4], 4, 2), { octave: 3, vel: 0.64 }),
        haze: haze(LOWER_HAZE, 0.46),
        turn: turn([1], 3, 0.56),
        bass: bassline('x.........x.....|x...x.....x.....', { octave: 2, gate: 0.85, vel: 0.6 }),
        harp: melody(`-:120 ${spill(4)} -:120 ${spill(3)}`, { octave: 4, vel: 0.46 }),
        pulse: beat('x...............|x.........o.....', { vel: 0.6 }),
        skin: beat('..o.......x...o.|......o...x.....|..o.......x.....|..o...o...x...o.', { vel: 0.56 }),
        rain: riff(`${DRIZZLE}|${SHOWER}`, LEAVES, { octave: 5, vel: 0.46 }),
        hiss: beat(`${'.'.repeat(128)}|${RUSTLE}`, { vel: 0.5 }),
      },
    },
    {
      name: 'the rain thickens',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['iisus2', 'iisus2', 'iii', 'iii', 'v7', 'v7', 'vsus2', 'vsus2'],
      parts: {
        // A terrace every two bars now, down to the lowest, and the tune comes down with them, twice as fast.
        left: melody([3, 2, 1, 0].map((terrace) => walk(LEFT, [terrace], 1, 1, EDGE)).join(' '), { octave: 4, vel: 0.54, ramp: [0.9, 1.05] }),
        right: melody([3, 2, 1, 0].map((terrace) => walk(RIGHT, [terrace], 1, 1, EDGE)).join(' '), { octave: 4, vel: 0.51, ramp: [0.9, 1.05] }),
        core: melody([walk(QUESTION, [3], 2, 2), walk(ANSWER, [2], 2, 2), walk(QUESTION, [1], 2, 2), walk(ANSWER, [0], 2, 2)].join(' '), { octave: 4, vel: 0.62 }),
        haze: haze([...four(WARM), ...four(LEVEL)], 0.5),
        turn: melody('2:128', { octave: 2, vel: 0.58 }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.7, vel: 0.56 }),
        harp: melody(`-:24 ${spill(3)} -:24 ${spill(2)} -:24 ${spill(1)} -:16 ${spill(5)} ${spill(2)}`, { octave: 4, vel: 0.5 }),
        pulse: beat('x.......x.......|x.......x.......|x.......x.......|x.......x.......|x...x...x...x...|x...x...x...x...|x...x...x...x...|x...x...x.......', { vel: 0.62, ramp: [0.7, 1] }),
        skin: beat(BETWEEN, { vel: 0.6, ramp: [0.6, 1.1] }),
        rain: riff(`${SHOWER.split('|').slice(4).join('|')}|${DOWNPOUR}`, LEAVES, { octave: 5, vel: 0.5, ramp: [0.7, 1.1] }),
        hiss: beat(HISS, { vel: 0.56, ramp: [0.35, 1.1] }),
        wind: once({ vel: 0.7 }),
      },
    },
    {
      name: 'water steps',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...HIGH, ...TOP],
      parts: {
        // Four terraces to a round, and the second round starts one lower. It does not stop at the edge.
        left: tide(melody(`${walk(LEFT, [8, 7, 6, 5], 1, 1, EDGE)} ${walk(LEFT, [7, 6, 5, 4])}`, { octave: 4, vel: 0.58 }), 0.08),
        right: tide(melody(`${walk(RIGHT, [8, 7, 6, 5], 1, 1, EDGE)} ${walk(RIGHT, [7, 6, 5, 4])}`, { octave: 4, vel: 0.56 }), 0.08),
        core: melody(walk(LEFT, [7, 5], 4, 2), { octave: 3, vel: 0.68 }),
        voice: melody(walk(LEFT, [7, 5], 4, 3), { octave: 4, vel: 0.56 }),
        haze: haze([...HIGH_HAZE, ...TOP_HAZE], 0.5),
        turn: turn([2, 5], 3, 0.64),
        bass: bassline(TREAD, { octave: 2, gate: 0.8, vel: 0.66 }),
        harp: melody(`-:56 ${spill(6)} -:56 ${spill(5)} -:56 ${spill(5)} -:64`, { octave: 4, vel: 0.54 }),
        pulse: beat('x.......x.......|x.......x.....o.|x.......x.......|x.....o.x...o...', { vel: 0.7 }),
        skin: beat(`${BETWEEN}|${BETWEEN_BUSY}`, { vel: 0.66 }),
        rain: riff(DOWNPOUR, LEAVES, { octave: 5, vel: 0.54 }),
        hiss: beat(HISS, { vel: 0.6 }),
      },
    },
    {
      name: 'the rain stops',
      kind: 'break',
      bars: 16,
      intensity: 0.2,
      chords: ['ii7', 'ii7', 'ii7', 'ii7', 'iisus4', 'iisus4', 'iisus4', 'iisus4', 'iii', 'iii', 'iiisus4', 'iiisus4', 'iisus2', 'iisus2', 'iisus4', 'iisus4'],
      parts: {
        core: [melody(walk(LEFT, [2], 4, 3), { octave: 3, vel: 0.6 }), melody(walk(LEFT, [2], 4, 3), { octave: 4, vel: 0.42 })],
        mirror: melody(`${rest(8)} ${walk(RIGHT, [2], 4, 2)}`, { octave: 4, vel: 0.62 }),
        haze: haze([...four(LEVEL), ...four(LEVEL), ...four(LEVEL), LEVEL, LEVEL, WIDE, WIDE], 0.42),
        turn: melody('2:128 3:128', { octave: 2, vel: 0.58 }),
        bass: melody('2:60 -:68 3:60 -:4 2:60 -:4', { octave: 2, vel: 0.48 }),
      },
    },
    {
      name: 'light on the water',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: ['isus4', 'isus4', 'iisus2', 'iisus2', 'iii', 'iii', 'vsus2', 'vsus2'],
      parts: {
        left: melody([1, 2, 3, 4].map((terrace) => walk(LEFT, [terrace], 1, 1, EDGE)).join(' '), { octave: 4, vel: 0.54, ramp: [0.85, 1.05] }),
        right: melody(`${rest(4)} ${[3, 4].map((terrace) => walk(RIGHT, [terrace], 1, 1, EDGE)).join(' ')}`, { octave: 4, vel: 0.52 }),
        core: melody([walk(QUESTION, [1], 2, 2), walk(ANSWER, [2], 2, 2), walk(QUESTION, [3], 2, 2), walk(ANSWER, [4], 2, 2)].join(' '), { octave: 4, vel: 0.62 }),
        haze: haze([LEVEL, LEVEL, ...four(WARM), OPEN, LEVEL], 0.5),
        turn: melody('1:128', { octave: 2, vel: 0.54 }),
        bass: bassline('x.......x...x...|x.......x.x.x.x.', { octave: 2, gate: 0.75, vel: 0.58 }),
        harp: melody([2, 3, 4, 5].map((terrace) => `-:24 ${splash(terrace)}`).join(' '), { octave: 4, vel: 0.5 }),
        pulse: beat('x...............|x.......x.......|x.......x.......|x...x...x...x...', { vel: 0.62, ramp: [0.7, 1] }),
        skin: beat(BETWEEN, { vel: 0.58, ramp: [0.5, 1.1] }),
        hiss: beat('x...o...x...o...|x.o.x.o.x.o.x.o.', { vel: 0.5, ramp: [0.4, 1.1] }),
        wind: once({ step: 64, dur: 64, vel: 0.7 }),
      },
    },
    {
      name: 'emerald',
      kind: 'drop',
      bars: 8,
      intensity: 0.93,
      chords: TOP,
      parts: {
        left: tide(melody(walk(LEFT, [5, 5, 6, 5], 1, 1, EDGE), { octave: 4, vel: 0.62 }), 0.08),
        right: tide(melody(walk(RIGHT, [5, 5, 6, 5], 1, 1, EDGE), { octave: 4, vel: 0.6 }), 0.08),
        // Three speeds: sixteenths, the harp in eighths, the bells in quarters.
        harp: [melody(walk(LEFT, [2, 2], 2, 2, EDGE / 2), { octave: 4, vel: 0.54 }), melody(`-:120 ${splash(5)}`, { octave: 4, vel: 0.54 })],
        core: melody(walk(LEFT, [5], 4, 2), { octave: 3, vel: 0.68 }),
        voice: melody(walk(LEFT, [5], 4, 3), { octave: 4, vel: 0.58 }),
        haze: haze(TOP_HAZE, 0.52),
        turn: turn([5], 3, 0.64),
        bass: bassline(TREAD, { octave: 2, gate: 0.8, vel: 0.68 }),
        pulse: beat('x.......x.......|x.......x.....o.|x.......x.......|x.....o.x...o...', { vel: 0.72 }),
        skin: beat(BETWEEN, { vel: 0.68 }),
        hiss: beat('x.o.x.o.x.o.x.oo|x.o.x.o.x.oox.o.', { vel: 0.6 }),
      },
    },
    {
      name: 'and silver',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      chords: DEEP,
      parts: {
        // Four terraces up in each round, and the second round starts one higher.
        left: tide(melody(`${walk(LEFT, [5, 6, 7, 8], 1, 1, EDGE)} ${walk(LEFT, [6, 7, 8, 9], 1, 1, EDGE)}`, { octave: 4, vel: 0.58 }), 0.08),
        right: tide(melody(`${walk(RIGHT, [5, 6, 7, 8], 1, 1, EDGE)} ${walk(RIGHT, [6, 7, 8, 9], 1, 1, EDGE)}`, { octave: 4, vel: 0.56 }), 0.08),
        // And the fourth speed: the bass takes sixteen bars for the shape the hands run through in two.
        harp: [melody(walk(LEFT, [1, 1, 2, 2], 2, 2, EDGE / 2), { octave: 4, vel: 0.56 }), melody(`-:120 ${splash(6)} -:120 ${spill(6)}`, { octave: 4, vel: 0.54 })],
        core: melody(walk(LEFT, [6, 7], 4, 2), { octave: 3, vel: 0.7 }),
        voice: melody(walk(LEFT, [6, 7], 4, 3), { octave: 4, vel: 0.6 }),
        mirror: melody(walk(RIGHT, [6, 7], 4, 2), { octave: 4, vel: 0.44 }),
        bass: melody(walk(LEFT, [2], 8, 3), { octave: 2, gate: 0.9, vel: 0.7 }),
        haze: haze(DEEP_HAZE, 0.54),
        turn: turn([2, 3], 3, 0.66),
        pulse: beat('x.......x.......|x.......x.....o.|x.......x.......|x.....o.x...o...', { vel: 0.74 }),
        skin: beat(`${BETWEEN}|${BETWEEN_BUSY}`, { vel: 0.7 }),
        hiss: beat('x.o.x.o.x.o.x.oo|x.o.x.o.x.oox.o.', { vel: 0.64 }),
      },
    },
    {
      name: 'lanterns along the bank',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: ['iisus4', 'iisus4', 'iisus2', 'iisus2', 'vsus2', 'vsus2', 'vsus2', 'vsus2'],
      parts: {
        // The left hand alone again, and in the last three sixteenths the right one takes up its line.
        left: melody(walk(LEFT, [5, 5, 5, 5], 1, 1, EDGE / 2), { octave: 4, vel: 0.5, ramp: [1, 0.75] }),
        right: melody(`${rest(7)} -:13 6:1 7:1 8:1`, { octave: 4, vel: 0.46 }),
        core: melody(`${walk(ANSWER, [5], 4, 3)} ${rest(4)}`, { octave: 3, vel: 0.58 }),
        mirror: melody(`${rest(4)} ${walk(ANSWER, [5], 4, 3)}`, { octave: 4, vel: 0.52 }),
        haze: haze([LEVEL, LEVEL, WARM, WARM, LEVEL, LEVEL, OPEN, OPEN], 0.44),
        turn: melody('2:64 5:64', { octave: 2, vel: 0.54 }),
        bass: melody('2:28 -:36 5:28 -:36', { octave: 2, vel: 0.5 }),
      },
    },
  ],
  loopFrom: 1,
});
