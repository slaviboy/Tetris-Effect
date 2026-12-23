import { beat, composition, hold, melody, once, type PartGenerator } from '@prismfall/sdk';

/**
 * "Sleeper to the Coast": the drum kit is the train, G Mixolydian at 152 BPM, and so is the tune.
 * Brushes run in sixteenths, and through them a carriage goes over the rail joints: two quick
 * knocks from its front wheels, light and heavy, two from the back, then a longer gap. The tune is
 * that same knock four times slower: two notes across a bar line, two more a bar and a half later,
 * then time to look out of the window. Its first two notes are the bell of the level crossing that
 * goes by in the dark fields and falls a semitone as it passes from left to right. They open every
 * phrase, always the same, and what answers them reaches a little further each time. The points
 * between two regions throw the wheels a beat later in the bar, and with them the tune a whole bar:
 * the fields have one phrase of it over a held bass, the villages two, and on the frozen lake,
 * where the drums thin out, the crossing bells play the third. In the pass wheels and tune walk
 * right across the bars and climb, until the two notes hang at the summit the wrong way up and the
 * tunnel swallows all but the knock and the hum. At the coast both come to rest on the first beat:
 * the harmony opens and the tune is whole, its last answer the same two notes an octave higher;
 * and the second time a horn comes down the scale to meet it. Original composition for Prismfall.
 */

const BAR = 16;

/** Two wheels over a rail joint, the first light and the second heavy, on sixteenth `at` of every `cycle`. */
const wheels = (at: number, cycle = BAR): string => Array.from({ length: cycle }, (_, i) => (i === at % cycle ? 'o' : i === (at + 1) % cycle ? 'x' : '.')).join('');
/** The back wheels of a carriage come six sixteenths after the front ones. */
export const AXLES = 6;
/** Where in the bar the front wheels knock: every set of points throws them a beat on. */
export const KNOCK = { fields: 3, villages: 7, lake: 11, tunnel: 11, coast: 15 } as const;
/** The whole train clattering over the points, in the last bar of a region. */
const POINTS_FRONT = 'ox..xo..ox.ox.ox';
const POINTS_BACK = '..ox..ox..xo.xo.';

/** The tune is the same knock, this many times slower. */
export const SLOW = 4;
/** Its front wheels, light and heavy, are the two notes of the crossing bell. Every phrase begins with them. */
export const BELL = '4:4 3:16 -:4';
/** Its back wheels: a fourth up, then a sixth, a seventh, and at last the first two notes again, an octave higher. Then the way back. */
export const REACH = ['6:4 5:16 4:8 1:8 -:4', "1':4 7:16 5:8 6:8 -:4", "2':4 1':16 7:8 4:8 -:4", "4':4 3':16 2':4 7:4 1':12"] as const;
/** The tune as the coast has it (16 bars), the heavy note on the first beat: each light one is still in the bar before. */
export const WHOLE = REACH.map((reach) => `3:16 -:4 ${reach} 4:4`).join(' | ');
/** The horn that meets it: one step lower every two bars, with a turn before each; near the end it starts again, and climbs. */
export const DESCENT = '3:16 | 2:24 4:4 2:4 | 1:24 3:4 1:4 | 7,:24 2:4 7,:4 | 6,:24 1:4 3:4 | 2:24 4:4 2:4 | 1:24 2:4 3:4 | 5:24 3:8 | 1:16';

/**
 * A level crossing goes by at step `at`: a bell every three sixteenths, louder and louder as the
 * carriage comes up to it, then dying away behind. One instrument has it coming, the other going.
 */
const crossing = (side: 'coming' | 'going', at: number, degree: string, vel: number): PartGenerator => (ctx) => {
  const rings = 11;
  const total = ctx.bars * ctx.beatsPerBar * 4;
  const bell = `${degree}:3 `.repeat(rings);
  const line = side === 'coming' ? `-:${at - rings * 3} ${bell} -:${total - at}` : `-:${at} ${bell} -:${total - at - rings * 3}`;
  return melody(line, { octave: 5, gate: 1 })(ctx).map((e) => ({ ...e, vel: vel / (1 + ((e.step - at + 1.5) / 11) ** 2) }));
};

/** The wires beside the line: four notes of each chord, from the pole down to where they hang lowest. */
export const WIRES: Readonly<Record<string, readonly [string, string, string, string]>> = {
  I: ['5', '3', '1', '5,'],
  Isus2: ['5', '2', '1', '5,'],
  Isus4: ['5', '4', '1', '5,'],
  ii7: ['6', '4', '2', '1'],
  IVadd9: ['6', '5', '4', '1'],
  IVsus4: ['7', '4', '1', '7,'],
  v7: ['5', '4', '2', '7,'],
  vi7: ['6', '5', '3', '1'],
  VII: ['7', '4', '2', '7,'],
  VIIadd9: ['7', '4', '2', '1'],
};
/** They sink and rise from pole to pole, a span of six notes against the bar of eight. */
const wires = (rate: number, vel: number, octave = 3): PartGenerator => (ctx) => {
  const notes = Array.from({ length: (ctx.bars * ctx.beatsPerBar * 4) / rate }, (_, n) => {
    const chord = WIRES[ctx.chords[Math.floor((n * rate) / BAR)]?.symbol ?? ''];
    return `${chord?.[[0, 1, 2, 3, 2, 1][n % 6] as number] ?? '-'}:${rate}`;
  });
  return melody(notes.join(' '), { octave, gate: 1.6, vel })(ctx);
};

/** Deep ice sings when it cracks: each note falls into place from two octaves above, from an all but silent start. */
const ice = (line: string, vel: number): PartGenerator => (ctx) =>
  melody(line, { octave: 4, vel })(ctx).flatMap((e) => [
    { ...e, note: e.note + 26, dur: 0.1, vel: 0.02 },
    { ...e, step: e.step + 0.15, dur: 1.2 },
  ]);

/** On the lake the tune goes by as the crossing did: of every two notes the first is on the left, the second on the right. */
const passing = (side: 'coming' | 'going', line: string, vel: number): PartGenerator => (ctx) =>
  melody(line, { octave: 5, gate: 1, vel })(ctx).filter((_, i) => i % 2 === (side === 'coming' ? 0 : 1));

const tune = (line: string, vel = 0.58): PartGenerator => melody(line, { octave: 4, gate: 0.96, vel });
const ground = (line: string, vel = 0.62): PartGenerator => melody(line, { octave: 2, gate: 0.82, vel });
const hum = (line: string, vel = 0.5): PartGenerator => melody(line, { octave: 2, gate: 0.98, vel });

/** The low sun on the water (8 bars), never on a beat and never twice the same way: the crossing bells, far apart now. */
const GLINTS_LEFT = "-:10 5:22 | -:14 1':18 | -:10 5:22 | -:6 2':26";
const GLINTS_RIGHT = "-:26 2:6 | -:30 5:2 | -:26 2:6 | -:22 1':10";
/** The backbeat of the coast (8 bars), on the third beat: half the speed of the train. */
const BACKBEAT = `${'........x.......|........x......o|'.repeat(3)}........x.......|........x..o.xox`;

/** The lake (16 bars): the third phrase twice, eight bars apart as the knock is now two, and only ice between them. */
const FAR_BELLS = `-:${SLOW * KNOCK.lake} ${BELL} ${REACH[2]} | -:64 | ${BELL} 2':4 1':16 7:8 5:12 | -:20`;

/** The coast (16 bars): the tune's first two notes never change, but they fall by turns into the major chord and the minor one. */
const DAWN = ['I', 'IVadd9', 'IVadd9', 'ii7', 'vi7', 'v7', 'v7', 'IVadd9', 'I', 'VIIadd9', 'VIIadd9', 'IVadd9', 'vi7', 'Isus2', 'I', 'ii7'];
/** The same tune with the two the other way round; under the last phrase the bass walks down to the key note. */
const SEA = ['vi7', 'ii7', 'ii7', 'Isus4', 'I', 'v7', 'v7', 'IVadd9', 'vi7', 'VIIadd9', 'VIIadd9', 'IVadd9', 'I', 'Isus2', 'I', 'Isus4'];

export default composition({
  id: 'night-train-main',
  title: 'Sleeper to the Coast',
  bpm: 152,
  beatsPerBar: 4,
  key: 'G',
  scale: 'mixolydian',
  swing: 0,
  space: { decay: 3.4, wet: 0.36, damping: 0.5 },
  stinger: 'wires',
  instruments: {
    voice: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 9, cutoff: 1250, resonance: 0.8, envAmount: 0.9, attack: 0.05, decay: 0.5, release: 0.4, glide: 0.07, gain: 0.92, pan: -0.06, reverb: 0.45, delay: 0.2 },
    horn: { kind: 'brass', voices: 2, detune: 7, cutoff: 950, attack: 0.09, release: 0.4, gain: 0.74, pan: 0.18, reverb: 0.6, layer: 0.35 },
    wires: { kind: 'guitar', decay: 1.1, cutoff: 2800, gain: 0.7, pan: 0.34, reverb: 0.3, delay: 0.15 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1300, attack: 0.7, release: 1.8, gain: 0.45, pan: -0.15, reverb: 0.6, layer: 0.2, duck: 0.2 },
    bellComing: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 1.3, gain: 0.38, pan: -0.75, reverb: 0.45, delay: 0.1 },
    bellGoing: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 1.3, gain: 0.38, pan: 0.75, reverb: 0.45, delay: 0.1 },
    ice: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 7000, resonance: 0.5, envAmount: 0, attack: 0.004, decay: 0.2, release: 0.6, glide: 0.17, gain: 0.34, pan: -0.35, reverb: 1.3, delay: 0.5 },
    hum: { kind: 'organ', voices: 3, cutoff: 480, attack: 0.35, release: 0.6, gain: 0.56 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 480, envAmount: 1.3, decay: 0.25, gain: 0.66, duck: 0.2 },
    front: { kind: 'tom', tone: 146, decay: 0.17, gain: 0.95, pan: -0.32, reverb: 0.18 },
    back: { kind: 'tom', tone: 122, decay: 0.19, gain: 0.95, pan: 0.32, reverb: 0.18 },
    wall: { kind: 'tom', tone: 90, decay: 0.21, gain: 0.95, reverb: 1.2, delay: 0.25 },
    brush: { kind: 'shaker', tone: 5600, decay: 0.05, gain: 0.66, pan: 0.1, reverb: 0.12 },
    kick: { kind: 'kick', tone: 76, decay: 0.26, gain: 0.56 },
    slap: { kind: 'snare', tone: 196, decay: 0.13, gain: 0.54, reverb: 0.35, layer: 0.3 },
    riser: { kind: 'riser', gain: 0.5, reverb: 0.7 },
    crash: { kind: 'crash', tone: 4600, decay: 2.2, gain: 0.3, reverb: 0.7 },
  },
  sections: [
    {
      name: 'lights out',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I', 'I', 'IVadd9', 'IVadd9', 'I', 'I', 'VII', 'VII'],
      parts: {
        front: beat(wheels(KNOCK.fields), { vel: 0.6, ramp: [0.5, 1] }),
        back: beat(wheels(KNOCK.fields + AXLES), { vel: 0.6, ramp: [0.5, 1] }),
        brush: beat('o.ooxoo.ooxo.ooo|oo.oxooo.oxoo.oo', { vel: 0.56, ramp: [0.2, 1] }),
        hum: [hum('1:128'), hum('5:128', 0.4)],
        strings: hold({ octave: 2, voicing: 'open', vel: 0.38, every: 2 }),
        wires: melody('-:64 | 5:8 1:8 | 3:8 5,:8 | 4:8 7,:8 | 2:16', { octave: 3, vel: 0.44 }),
      },
    },
    {
      name: 'dark fields',
      kind: 'verse',
      bars: 16,
      intensity: 0.38,
      chords: ['Isus4', 'I', 'IVadd9', 'IVadd9', 'Isus4', 'Isus4', 'I', 'I', 'Isus4', 'I', 'IVadd9', 'IVadd9', 'I', 'I', 'VII', 'VII'],
      parts: {
        // One phrase, and once more with an open end.
        voice: tune(`-:${SLOW * KNOCK.fields} ${BELL} ${REACH[0]} | -:64 | ${BELL} 6:4 5:16 4:8 2:12 | -:52`),
        // The bell passes on the bar line where its fourth becomes the third of the chord.
        bellComing: crossing('coming', 96, '4', 0.6),
        bellGoing: crossing('going', 96, '3', 0.6),
        wires: wires(4, 0.48),
        strings: hold({ octave: 2, voicing: 'open', vel: 0.38 }),
        hum: [hum('1:256'), hum('5:256', 0.4)],
        bass: ground('1:4 1:6 1:6 | 1:4 1:6 7,:6 | 1:4 1:6 1:6 | 1:4 5,:6 7,:6'),
        kick: beat('x...............', { vel: 0.72 }),
        front: beat(wheels(KNOCK.fields), { vel: 0.64, fillLastBar: POINTS_FRONT }),
        back: beat(wheels(KNOCK.fields + AXLES), { vel: 0.64, fillLastBar: POINTS_BACK }),
        brush: beat('o.ooxoo.ooxo.ooo|oo.oxooo.oxoo.oo', { vel: 0.6 }),
      },
    },
    {
      name: 'villages',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: ['I', 'Isus4', 'I', 'IVadd9', 'IVadd9', 'ii7', 'vi7', 'v7', 'v7', 'IVadd9', 'IVsus4', 'IVsus4', 'IVadd9', 'ii7', 'v7', 'v7'],
      parts: {
        // Two phrases; then another crossing, with another bell.
        voice: tune(`-:${SLOW * KNOCK.villages} ${BELL} ${REACH[0]} | ${BELL} ${REACH[1]} | -:100`),
        bellComing: crossing('coming', 192, '7', 0.5),
        bellGoing: crossing('going', 192, '6', 0.5),
        wires: wires(2, 0.46),
        strings: hold({ octave: 2, voicing: 'open', vel: 0.42 }),
        hum: hum('1:48 | 4,:32 | 6,:32 | 5,:32 | 4,:80 | 5,:32'),
        bass: ground('1:8 1:6 1:2 | 1:8 5,:6 1:2 | 1:8 5,:6 3:2 | 4:8 4:6 4:2 | 4:8 1:6 3:2 | 2:8 2:6 1:2 | 6,:8 3:6 6,:2 | 5,:8 5,:6 5,:2 | 5,:8 2:6 3:2 | 4:8 4:6 4:2 | 4:8 1:6 4:2 | 4:8 4:6 4:2 | 4:8 1:6 3:2 | 2:8 2:6 6,:2 | 5,:8 5,:6 5,:2 | 5,:8 2:6 5,:2'),
        kick: beat('x.........o.....|x...........o...', { vel: 0.76 }),
        slap: beat('........o.......|........o.....o.', { vel: 0.7 }),
        front: beat(wheels(KNOCK.villages), { vel: 0.66, fillLastBar: POINTS_FRONT }),
        back: beat(wheels(KNOCK.villages + AXLES), { vel: 0.66, fillLastBar: POINTS_BACK }),
        brush: beat('ooo.oo.oxoo.ooxo|o.ooo.ooxo.oo.xo', { vel: 0.62 }),
      },
    },
    {
      name: 'the frozen lake',
      kind: 'bridge',
      bars: 16,
      intensity: 0.28,
      chords: ['IV7', 'IV7', 'IV7', 'IV7', 'VII7', 'VII7', 'IV7', 'IV7', 'v7', 'v7', 'vi7', 'vi7', 'VII7', 'VII7', 'v7', 'v7'],
      parts: {
        bellComing: passing('coming', FAR_BELLS, 0.64),
        bellGoing: passing('going', FAR_BELLS, 0.64),
        // The light note before the pass.
        voice: tune('-:252 4:4', 0.54),
        ice: ice("-:20 5:24 | -:72 1':32 | 2':108", 0.52),
        hum: [hum('4,:64 | 7,:32 | 4,:32 | 5,:32 | 6,:32 | 7,:32 | 5,:32', 0.52), hum('1:64 | 4:32 | 1:32 | 2:32 | 3:32 | 4:32 | 2:32', 0.42)],
        front: beat(wheels(KNOCK.lake, 2 * BAR), { vel: 0.5 }),
        back: beat(wheels(KNOCK.lake + AXLES, 2 * BAR), { vel: 0.5 }),
        brush: beat('................|....o.....o...o.', { vel: 0.5 }),
      },
    },
    {
      name: 'the pass',
      kind: 'build',
      bars: 12,
      intensity: 0.6,
      chords: ['I', 'I', 'I', 'ii7', 'ii7', 'ii7', 'v7', 'v7', 'v7', 'vi7', 'vi7', 'vi7'],
      parts: {
        // The first phrase climbs a step every three bars: two notes and two notes, without the gap, and later without a breath.
        voice: melody("3:16 -:4 6:4 5:16 -:4 5:4 | 4:16 -:4 7:4 6:16 -:4 6:4 | 5:20 1':4 7:20 7:4 | 6:20 2':4 1':20 3':4", { octave: 4, gate: 0.96, vel: 0.58, ramp: [0.9, 1.08] }),
        horn: melody('3:48 | 4:48 | 5:48 | 6:48', { octave: 3, gate: 0.98, vel: 0.5, ramp: [0.8, 1.1] }),
        wires: wires(2, 0.48),
        strings: hold({ octave: 2, voicing: 'open', vel: 0.48 }),
        hum: [hum('5,:192'), hum('2:192', 0.4)],
        // The wheels now come every six sixteenths, and the bass with them.
        front: beat(wheels(5, 2 * AXLES), { vel: 0.68 }),
        back: beat(wheels(5 + AXLES, 2 * AXLES), { vel: 0.68 }),
        bass: melody('5,:6', { octave: 2, gate: 0.8, vel: 0.68, ramp: [0.9, 1.06] }),
        kick: beat('x...............|x.......o.......', { vel: 0.8 }),
        slap: beat('........o.......', { vel: 0.7, ramp: [0.5, 1] }),
        brush: beat('xoo.ooxooo.o', { vel: 0.64, ramp: [0.8, 1] }),
      },
    },
    {
      name: 'the summit',
      kind: 'build',
      bars: 4,
      intensity: 0.72,
      chords: ['v7', 'v7', 'IVadd9', 'v7'],
      parts: {
        // The two notes an octave up, but turned round: they cannot get down on this side.
        voice: melody("4':12 3':4 | 4':12 3':4 | 4':12 3':4 | 4':16", { octave: 4, gate: 0.98, vel: 0.58 }),
        horn: melody("7:32 | 1':16 | 2':16", { octave: 3, gate: 0.98, vel: 0.56 }),
        wires: wires(2, 0.52, 4),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        hum: [hum('5,:64', 0.54), hum('2:64', 0.44)],
        front: beat(wheels(3, 8), { vel: 0.66 }),
        back: beat(wheels(7, 8), { vel: 0.66 }),
        bass: melody('5,:4', { octave: 2, gate: 0.7, vel: 0.6 }),
        kick: beat('x...x...x...x...', { vel: 0.74 }),
        slap: beat('x...x...x...x...|x...x...x...x...|x.x.x.x.x.x.x.x.|x.x.x.x.xxxxxxxx', { vel: 0.56, ramp: [0.6, 1.1] }),
        brush: beat('xoxoxoxoxoxoxoxo', { vel: 0.68 }),
        riser: once({ dur: 64, vel: 0.62 }),
      },
    },
    {
      name: 'the tunnel',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: ['v7'],
      parts: {
        // The mouth of it, then every knock from the walls as well.
        wall: [once({ dur: 1, vel: 0.9 }), beat('.ox........ox...', { vel: 0.8 })],
        front: beat(wheels(KNOCK.tunnel), { vel: 0.46, fillLastBar: POINTS_FRONT }),
        back: beat(wheels(KNOCK.tunnel + AXLES), { vel: 0.46, fillLastBar: POINTS_BACK }),
        hum: [hum('5,:128', 0.52), hum('2:128', 0.42)],
        riser: once({ step: 64, dur: 64, vel: 0.62 }),
        // The first of the two notes is still in the dark; the second is outside.
        voice: tune('-:124 4:4', 0.6),
      },
    },
    {
      name: 'the coast at dawn',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: DAWN,
      parts: {
        crash: once({ dur: 8, vel: 0.8 }),
        voice: tune(WHOLE, 0.64),
        wires: wires(2, 0.52),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.48 }),
        bellComing: melody(GLINTS_LEFT, { octave: 5, vel: 0.4 }),
        bellGoing: melody(GLINTS_RIGHT, { octave: 5, vel: 0.4 }),
        hum: hum('1:16 | 4,:32 | 6,:32 | 5,:32 | 4,:16 | 1:16 | 7,:32 | 4,:16 | 6,:16 | 1:32 | 6,:16', 0.52),
        bass: ground('1:6 1:4 5,:4 3:2 | 4:6 4:4 1:4 4:2 | 4:6 4:4 1:4 3:2 | 2:6 2:4 6,:4 1:2 | 6,:6 6,:4 1:4 6,:2 | 5,:6 5,:4 2:4 5,:2 | 5,:6 5,:4 1:4 3:2 | 4:6 4:4 1:4 2:2 | 1:6 1:4 5,:4 1:2 | 7,:6 7,:4 4:4 7,:2 | 7,:6 7,:4 2:4 3:2 | 4:6 4:4 1:4 7,:2 | 6,:6 6,:4 3:4 2:2 | 1:6 1:4 5,:4 1:2 | 1:6 1:4 3:4 1:2 | 2:6 2:4 6,:4 1:2', 0.68),
        kick: beat('X.....x...o.....|x.....x.....x.o.', { vel: 0.84 }),
        slap: beat(BACKBEAT, { vel: 0.74 }),
        front: beat(wheels(KNOCK.coast), { vel: 0.7 }),
        back: beat(wheels(KNOCK.coast + AXLES), { vel: 0.7 }),
        brush: beat('xooo.oxo.oooxo.o|xo.ooox.ooo.xooo', { vel: 0.68 }),
      },
    },
    {
      name: 'the sea',
      kind: 'drop',
      bars: 16,
      intensity: 0.96,
      chords: SEA,
      parts: {
        crash: once({ dur: 8, vel: 0.8 }),
        voice: tune(WHOLE, 0.66),
        // The other voice: a step lower every two bars, each time after a look back up; at the end it turns and climbs.
        horn: melody(DESCENT, { octave: 3, gate: 0.96, vel: 0.68 }),
        wires: wires(2, 0.54),
        // The held note is no longer at the bottom but at the top: the line of the horizon.
        strings: [hold({ octave: 3, voicing: 'open', vel: 0.48 }), melody("5':64", { octave: 4, gate: 0.98, vel: 0.46 })],
        bellComing: melody(GLINTS_LEFT, { octave: 5, vel: 0.42 }),
        bellGoing: melody(GLINTS_RIGHT, { octave: 5, vel: 0.42 }),
        hum: hum('6,:16 | 2:32 | 1:32 | 5,:32 | 4,:16 | 6,:16 | 7,:32 | 4:16 | 3:16 | 2:16 | 1:32', 0.52),
        bass: ground('6,:6 6,:4 3:4 1:2 | 2:6 2:4 6,:4 2:2 | 2:6 2:4 4:4 7,:2 | 1:6 1:4 5,:4 1:2 | 1:6 1:4 3:4 1:2 | 5,:6 5,:4 2:4 5,:2 | 5,:6 5,:4 1:4 3:2 | 4:6 4:4 1:4 7,:2 | 6,:6 6,:4 3:4 6,:2 | 7,:6 7,:4 4:4 7,:2 | 7,:6 7,:4 2:4 3:2 | 4:6 4:4 1:4 4:2 | 3:6 3:4 1:4 3:2 | 2:6 2:4 5,:4 2:2 | 1:6 1:4 3:4 5,:2 | 1:6 1:4 5,:4 7,:2', 0.7),
        kick: beat('X.....x...o.....|x.....x...x...o.', { vel: 0.86 }),
        slap: beat(BACKBEAT, { vel: 0.8 }),
        front: beat(wheels(KNOCK.coast), { vel: 0.72 }),
        back: beat(wheels(KNOCK.coast + AXLES), { vel: 0.72 }),
        brush: beat('xooo.oxo.oooxo.o|xo.ooox.ooo.xooo', { vel: 0.72 }),
      },
    },
    {
      name: 'the next night',
      kind: 'outro',
      bars: 8,
      intensity: 0.32,
      chords: ['I', 'IVadd9', 'IVadd9', 'Isus4', 'Isus4', 'I', 'VII', 'I'],
      parts: {
        // The first phrase once more, slowing down.
        voice: tune('3:16 -:4 6:4 5:20 4:12 1:24 | -:48', 0.56),
        bellComing: crossing('coming', 80, '4', 0.36),
        bellGoing: crossing('going', 80, '3', 0.36),
        wires: wires(4, 0.46),
        strings: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        hum: [hum('1:128'), hum('5:128', 0.4)],
        bass: ground('1:6 1:10 | 1:6 1:4 7,:6', 0.6),
        kick: beat('x...............', { vel: 0.7 }),
        front: beat(wheels(KNOCK.coast), { vel: 0.64, fillLastBar: POINTS_FRONT }),
        back: beat(wheels(KNOCK.coast + AXLES), { vel: 0.64, fillLastBar: POINTS_BACK }),
        brush: beat('xo.o.oxo.oo.xo.o|xo.o.ox.oo.oxo.o', { vel: 0.6 }),
      },
    },
  ],
  loopFrom: 1,
});
