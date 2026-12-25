import { arp, beat, composition, hold, melody, once, riff, stab, type PartGenerator } from '@prismfall/sdk';
import { JINGLE, later, line, own, plainHunt, slower, strap, struck, sung, until } from '../carols';

/**
 * "One Horse Open": the sleigh is heard long before it is seen. The chorus of "Jingle Bells" is made
 * of only five notes, so each of the four reindeer carries one of them on its collar, and the fifth,
 * the key note, hangs on the sleigh behind them. From far away only the leader's bell comes through
 * the snow: one note, but in a rhythm everybody knows. As the team comes nearer the others are heard
 * as well, and the tune fills up, hole by hole. Four of them can play all of it but its last note, and
 * without that it never comes home; then the sleigh is there. Later, with Christmas in the air, the
 * five ring the changes as the bells of a tower do, and the last time the same five notes stand over
 * other ground.
 *
 * Written as the song was printed: two beats in a bar. The hooves click, as those of reindeer do.
 * The tune: James Lord Pierpont, 1857. This setting was made for Prismfall.
 */

const VERSE = line(JINGLE.verse);
const CHORUS = line(JINGLE.chorus);

/** Which note each of them carries. */
export const BELLS = { leader: 3, partner: 4, wheelerLeft: 2, wheelerRight: 5, sleigh: 1 } as const;
export type Bell = keyof typeof BELLS;
export const TEAM = ['leader', 'partner', 'wheelerLeft', 'wheelerRight'] as const satisfies readonly Bell[];
const ALL: readonly Bell[] = [...TEAM, 'sleigh'];

/** A tune among some of the bells: each has its own note of it. */
const ringing = (tune: string, bells: readonly Bell[], vel: number, ramp?: [number, number]): Record<string, PartGenerator> =>
  Object.fromEntries(bells.map((b) => [b, melody(own(tune, BELLS[b]), { octave: 5, vel, ...(ramp ? { ramp } : {}) })]));

/** The changes, in eighths (or in sixteenths). */
const changes = (steps: number): string => plainHunt(13).flat().map((n) => `${n}:${steps}`).join(' ');

/** What the song stands on. */
const STROPHE = ['I', 'iii', 'vi', 'IV', 'ii', 'V', 'V7', 'I', 'I', 'iii', 'vi', 'IV', 'ii', 'V', 'V7', 'I'];
const HOME = ['I', 'I', 'vi', 'vi', 'IV', 'I', 'ii', 'V', 'I', 'I', 'vi', 'iii', 'IV', 'I', 'V7', 'I'];
/** The same five notes over other ground. */
const FAR = ['vi', 'iii', 'IV', 'I', 'ii', 'vi', 'ii', 'V', 'vi', 'iii', 'IV', 'iii', 'ii', 'I', 'V7', 'I'];

const WALK = {
  strophe: '1:4 5,:4 | 3,:4 7,:4 | 6,:4 3,:4 | 4,:4 1:4 | 2:4 6,:4 | 5,:4 2:4 | 5,:4 7,:4 | 1:4 5,:4 | 1:4 3:4 | 3:4 7,:4 | 6,:4 3,:4 | 4,:4 6,:4 | 2:4 6,:4 | 5,:4 2:4 | 5,:4 7,:4 | 1:4 5,:4',
  home: '1:4 5,:4 | 1:4 3:4 | 6,:4 3,:4 | 6,:4 1:4 | 4,:4 6,:4 | 1:4 5,:4 | 2:4 6,:4 | 5,:4 7,:4 | 1:4 5,:4 | 1:4 3:4 | 6,:4 3,:4 | 3,:4 7,:4 | 4,:4 6,:4 | 1:4 5,:4 | 5,:4 7,:4 | 1:4 5,:4',
  far: '6,:4 1:4 | 3,:4 7,:4 | 4,:4 1:4 | 1:4 5,:4 | 2:4 6,:4 | 6,:4 3,:4 | 2:4 6,:4 | 5,:4 7,:4 | 6,:4 1:4 | 3,:4 7,:4 | 4,:4 1:4 | 3,:4 7,:4 | 2:4 6,:4 | 1:4 5,:4 | 5,:4 7,:4 | 1:4 5,:4',
} as const;

/** The horns under the chorus: down the whole scale, and up again to meet the last bell on its note. */
const DESCANT = '1:8 | 7,:8 | 6,:8 | 5,:8 | 4,:8 | 3,:8 | 2,:8 | 7,:8 | 1:8 | 3:8 | 6:8 | 5:8 | 6:4 4:4 | 5:8 | 4:4 2:4 | 1:8';
const DESCANT_FAR = '6,:8 | 5,:8 | 4,:8 | 3,:8 | 2,:8 | 1,:8 | 2,:8 | 5,:8 | 6,:8 | 7,:8 | 1:8 | 3:8 | 4:8 | 5:8 | 4:4 2:4 | 1:8';
/** The reed runs while the tune holds its long notes. */
const RUNS = '1:8 | 3:2 2:2 1:2 7,:2 | 6,:8 | 4:2 3:2 2:2 1:2 | 2:8 | 5:2 4:2 3:2 2:2 | 7,:4 5,:4 | 1:2 2:2 3:2 5:2 | 3:8 | 5:2 4:2 3:2 2:2 | 1:8 | 4:2 3:2 2:2 1:2 | 2:8 | 7,:4 2:4 | 4:4 7,:4 | 1:8';

/** While the song draws breath, a bell answers. */
const ANSWER = "-:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | -:8 | -:8 | 3:2 3:2 3:4";
const ANSWERS = "-:8 | 3:2 3:2 3:4 | -:8 | 4:2 4:2 4:4 | -:8 | 2:2 2:2 2:4 | -:8 | 3:2 3:2 3:4 | -:8 | 3:2 3:2 3:4 | -:8 | 4:2 4:2 4:4 | -:8 | -:8 | -:8 | 2:2 3:2 4:4";
const HILL = '2:2 2:2 2:4 | 3:2 3:2 3:4 | 4:2 4:2 4:4 | 5:2 5:2 5:4 | 4:2 4:2 5:2 5:2 | 4:2 4:2 5:2 5:2 | 5:1 5:1 5:1 5:1 5:1 5:1 5:1 5:1 | 5:1 5:1 5:1 5:1 5:1 5:1 5:1 5:1';

/** A trot: two feet at a time, eight steps in two bars. `clicks`: the sinews of a reindeer's feet. */
const trot = (vel: number, ramp?: [number, number]): { hoofs: PartGenerator; clicks: PartGenerator } => ({
  hoofs: beat('x.o.x.o.', { vel, ...(ramp ? { ramp } : {}) }),
  clicks: struck(91, beat('..x...o.', { vel: vel * 0.8, prob: 0.85, ...(ramp ? { ramp } : {}) })),
});

export default composition({
  id: 'christmas-eve-main',
  title: 'One Horse Open',
  bpm: 104,
  beatsPerBar: 2,
  key: 'F',
  scale: 'major',
  swing: 0,
  space: { decay: 3.8, wet: 0.36, damping: 0.4 },
  stinger: 'box',
  instruments: {
    leader: { kind: 'bell', ratio: 3, index: 1.05, decay: 1.7, gain: 0.5, pan: -0.5, reverb: 0.5, delay: 0.06 },
    partner: { kind: 'bell', ratio: 3, index: 1.2, decay: 1.6, gain: 0.48, pan: 0.52, reverb: 0.45, delay: 0.06 },
    wheelerLeft: { kind: 'bell', ratio: 3, index: 0.95, decay: 1.8, gain: 0.5, pan: -0.24, reverb: 0.45, delay: 0.06 },
    wheelerRight: { kind: 'bell', ratio: 3, index: 1.3, decay: 1.5, gain: 0.46, pan: 0.28, reverb: 0.45, delay: 0.06 },
    sleigh: { kind: 'bell', ratio: 3, index: 0.9, decay: 2.2, gain: 0.54, pan: 0, reverb: 0.5, delay: 0.06 },
    great: { kind: 'bell', ratio: 2.76, index: 1.5, decay: 5, gain: 0.34, pan: 0.2, reverb: 0.95 },
    strap: { kind: 'bell', ratio: 1.41, index: 1.5, decay: 0.16, gain: 0.2, pan: 0.12, reverb: 0.25 },
    reed: { kind: 'lead', wave: 'square', voices: 1, cutoff: 1250, envAmount: 0.6, resonance: 0.8, attack: 0.03, decay: 0.3, release: 0.14, glide: 0.018, gain: 0.5, pan: -0.16, reverb: 0.35 },
    violins: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 2700, attack: 0.07, release: 0.35, gain: 0.44, pan: -0.22, reverb: 0.55 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 11, cutoff: 1500, attack: 0.35, release: 1.1, gain: 0.4, pan: 0.15, reverb: 0.6 },
    choir: { kind: 'choir', attack: 0.5, release: 1.3, gain: 0.3, reverb: 0.85 },
    horns: { kind: 'brass', voices: 3, detune: 7, cutoff: 1250, resonance: 0.8, attack: 0.07, release: 0.35, sustain: 0.85, gain: 0.5, pan: 0.24, reverb: 0.55 },
    box: { kind: 'bell', ratio: 4, index: 0.75, decay: 1.5, gain: 0.44, pan: 0.18, reverb: 0.55, delay: 0.2 },
    celesta: { kind: 'mallet', ratio: 5, index: 0.8, decay: 0.8, gain: 0.26, pan: 0.36, reverb: 0.55, delay: 0.1 },
    pizz: { kind: 'guitar', decay: 0.4, cutoff: 2300, gain: 0.44, pan: -0.34, reverb: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.4, decay: 0.24, gain: 0.56, reverb: 0.1 },
    kick: { kind: 'kick', tone: 92, decay: 0.24, gain: 0.5 },
    brush: { kind: 'snare', tone: 210, decay: 0.1, gain: 0.2, pan: -0.08, reverb: 0.25 },
    hoofs: { kind: 'tom', tone: 128, decay: 0.09, gain: 0.46, pan: 0.06, reverb: 0.2 },
    clicks: { kind: 'perc', gain: 0.2, pan: 0.2, reverb: 0.25 },
    crash: { kind: 'crash', tone: 5200, decay: 2.2, gain: 0.2, reverb: 0.6 },
    riser: { kind: 'riser', gain: 0.32, reverb: 0.6 },
    fall: { kind: 'impact', gain: 0.36, reverb: 0.7 },
  },
  sections: [
    {
      name: 'a bell in the snow',
      kind: 'intro',
      bars: 16,
      intensity: 0.16,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V', 'I', 'I', 'iii', 'iii', 'IV', 'IV', 'V', 'V'],
      parts: {
        ...ringing(CHORUS, ['leader'], 0.6, [0.62, 1]),
        strings: hold({ octave: 4, voicing: 'open', vel: 0.44, every: 2 }),
        celesta: arp({ rate: 3, octave: 6, span: 1, order: 'random', vel: 0.32, accent: 0 }),
        great: melody('1:64 | 1:64', { octave: 3, vel: 0.4 }),
        hoofs: later(6, beat('x.o.x.o.', { vel: 0.6, ramp: [0.1, 1] })),
        strap: later(6, strap('x.o.x.o.', { vel: 0.5, ramp: [0.1, 1] })),
      },
    },
    {
      name: 'dashing through the snow',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: STROPHE,
      parts: {
        reed: melody(VERSE, { octave: 4, vel: 0.66, gate: 0.92 }),
        ...ringing(ANSWER, ['leader'], 0.56),
        bass: melody(WALK.strophe, { octave: 2, gate: 0.75, vel: 0.62 }),
        pizz: stab('..x...x.', { octave: 4, voicing: 'close', gate: 1.2, vel: 0.44 }),
        strings: later(8, hold({ octave: 3, voicing: 'open', vel: 0.4 })),
        ...trot(0.66),
        strap: strap('x.o.x.o.', { vel: 0.5 }),
      },
    },
    {
      name: 'bells on bobtail ring',
      kind: 'verse',
      bars: 16,
      intensity: 0.52,
      chords: STROPHE,
      parts: {
        violins: melody(VERSE, { octave: 5, vel: 0.6, gate: 0.95 }),
        celesta: melody(VERSE, { octave: 6, vel: 0.36 }),
        reed: melody(RUNS, { octave: 4, vel: 0.52, gate: 0.92 }),
        ...ringing(ANSWERS, ['leader', 'partner', 'wheelerLeft'], 0.6),
        bass: melody(WALK.strophe, { octave: 2, gate: 0.75, vel: 0.68 }),
        pizz: stab('..x...x.', { octave: 4, voicing: 'close', gate: 1.2, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        kick: beat('x.......', { vel: 0.7 }),
        brush: beat('....x...', { vel: 0.6 }),
        ...trot(0.7),
        strap: strap('x.o.x.o.', { vel: 0.58 }),
      },
    },
    {
      name: 'four of them',
      kind: 'verse',
      bars: 16,
      intensity: 0.62,
      // Where the tune should come home there is a hole, and the harmony steps aside.
      chords: [...HOME.slice(0, 15), 'vi'],
      parts: {
        ...ringing(CHORUS, TEAM, 0.68),
        bass: melody(`${WALK.home.split(' | ').slice(0, 15).join(' | ')} | 6,:8`, { octave: 2, gate: 0.75, vel: 0.7 }),
        pizz: riff('x.x.x.x.', [1, 5, 3, 5], { octave: 4, gate: 0.6, vel: 0.5 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.46 }),
        kick: beat('x...x...', { vel: 0.66 }),
        brush: beat('..x...x.', { vel: 0.56 }),
        ...trot(0.7),
        strap: strap('x.x.x.x.', { vel: 0.58 }),
      },
    },
    {
      name: 'up the hill',
      kind: 'build',
      bars: 8,
      intensity: 0.74,
      chords: ['ii', 'ii', 'IV', 'IV', 'V', 'V', 'V7', 'V7'],
      parts: {
        ...ringing(HILL, TEAM, 0.76, [0.75, 1]),
        violins: melody("2:8 | 2:4 4:4 | 4:8 | 6:8 | 7:8 | 2':8 | 4':16", { octave: 4, vel: 0.62, gate: 1, ramp: [0.7, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.5 }),
        horns: later(4, stab('x...x...', { octave: 3, voicing: 'open', gate: 3, vel: 0.5 })),
        bass: melody('2:4 2:4 | 2:4 2:4 | 4,:4 4,:4 | 4,:4 4,:4 | 5,:4 5,:4 | 5,:4 5,:4 | 5,:2 5,:2 5,:2 5,:2 | 5,:2 5,:2 5,:2 5,:2', { octave: 2, gate: 0.7, vel: 0.7 }),
        kick: beat('x...x...|x...x...|x...x...|x...x...|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.....', { vel: 0.7, ramp: [0.7, 1] }),
        brush: beat('x...x...|x...x...|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|xxxxxxxx|xxxxxxxx', { vel: 0.8, ramp: [0.3, 1] }),
        strap: strap('x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx', { vel: 0.6, ramp: [0.6, 1] }),
        riser: once({ step: 24, dur: 40, vel: 0.7 }),
      },
    },
    {
      name: 'all five',
      kind: 'drop',
      bars: 32,
      intensity: 0.92,
      chords: HOME,
      parts: {
        ...ringing(CHORUS, ALL, 0.84),
        great: melody('1:32 | 1:32', { octave: 3, vel: 0.62 }),
        violins: later(16, melody(CHORUS, { octave: 4, vel: 0.5, gate: 0.94 })),
        horns: later(16, melody(DESCANT, { octave: 4, vel: 0.62, gate: 0.98 })),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.52 }),
        celesta: later(16, arp({ rate: 1, octave: 6, span: 1, order: 'pendulum', vel: 0.3 })),
        pizz: stab('..x...x.', { octave: 4, voicing: 'close', gate: 1.2, vel: 0.56 }),
        bass: melody(WALK.home, { octave: 2, gate: 0.78, vel: 0.8 }),
        kick: beat('x...x...', { vel: 0.86, fillLastBar: 'x...x.x.' }),
        brush: beat('..x...x.', { vel: 0.8, fillLastBar: '..x.xxxx' }),
        ...trot(0.6),
        strap: strap('x.x.x.x.', { vel: 0.74 }),
        crash: [once({ step: 0, dur: 16, vel: 0.7 }), once({ step: 128, dur: 16, vel: 0.6 })],
        fall: once({ step: 0, dur: 16, vel: 0.7 }),
      },
    },
    {
      name: 'the moon comes out',
      kind: 'break',
      bars: 16,
      intensity: 0.2,
      chords: ['I', 'I', 'iii', 'iii', 'vi', 'vi', 'IV', 'IV', 'ii', 'ii', 'V', 'V', 'V7', 'V7', 'I', 'I'],
      parts: {
        // The song at half its pace; the deer stand and shake their heads.
        box: melody(slower(line(JINGLE.verse.slice(0, 8)), 2), { octave: 5, vel: 0.62 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.44, every: 2 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        bass: melody('1:16 | 3,:16 | 6,:16 | 4,:16 | 2:16 | 5,:16 | 5,:16 | 1:16', { octave: 2, gate: 0.9, vel: 0.42 }),
        great: melody('1:64 | -:64', { octave: 3, vel: 0.44 }),
        strap: strap('........|....o.o.|........|........|..o.....|........|........|o.oo....', { vel: 0.44 }),
        celesta: arp({ rate: 6, octave: 6, span: 1, order: 'random', vel: 0.26, accent: 0 }),
      },
    },
    {
      name: 'ringing the changes',
      kind: 'verse',
      bars: 16,
      intensity: 0.6,
      chords: STROPHE,
      parts: {
        horns: melody(VERSE, { octave: 4, vel: 0.62, gate: 0.94 }),
        ...ringing(changes(2), ALL, 0.5),
        reed: melody(RUNS, { octave: 5, vel: 0.44, gate: 0.92 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.46 }),
        bass: melody(WALK.strophe, { octave: 2, gate: 0.75, vel: 0.7 }),
        pizz: stab('..x...x.', { octave: 4, voicing: 'close', gate: 1.2, vel: 0.46 }),
        kick: beat('x...x...', { vel: 0.68 }),
        brush: beat('..x...x.', { vel: 0.6 }),
        ...trot(0.68),
        strap: strap('x.o.x.o.', { vel: 0.6 }),
      },
    },
    {
      name: 'up and over the trees',
      kind: 'build',
      bars: 8,
      intensity: 0.8,
      chords: ['vi', 'vi', 'IV', 'IV', 'ii', 'ii', 'V7', 'V7'],
      parts: {
        ...ringing(changes(1), ALL, 0.6, [0.6, 1]),
        violins: melody("6,:8 | 1:8 | 4:8 | 6:8 | 2':8 | 4':8 | 5':16", { octave: 4, vel: 0.64, gate: 1, ramp: [0.7, 1] }),
        horns: stab('x...x...', { octave: 3, voicing: 'open', gate: 3, vel: 0.56 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.52 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.42 }),
        bass: melody('6,:4 6,:4 | 6,:4 6,:4 | 4,:4 4,:4 | 4,:4 4,:4 | 2:4 2:4 | 2:4 2:4 | 5,:2 5,:2 5,:2 5,:2 | 5,:2 5,:2 5,:2 5,:2', { octave: 2, gate: 0.7, vel: 0.74 }),
        kick: beat('x...x...|x...x...|x...x...|x...x...|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.....', { vel: 0.76, ramp: [0.7, 1] }),
        brush: beat('x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx', { vel: 0.84, ramp: [0.3, 1] }),
        strap: strap('x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx', { vel: 0.66, ramp: [0.6, 1] }),
        riser: once({ step: 16, dur: 48, vel: 0.8 }),
      },
    },
    {
      name: 'one horse open',
      kind: 'drop',
      bars: 32,
      intensity: 1,
      chords: [...FAR, ...HOME],
      parts: {
        ...ringing(CHORUS, ALL, 0.9),
        great: melody('6,:32 | 2:32 | 6,:32 | 2:32 | 1:32 | 1:32 | 1:32 | 1:32', { octave: 3, vel: 0.66 }),
        horns: [until(16, melody(DESCANT_FAR, { octave: 4, vel: 0.68, gate: 0.98 })), later(16, melody(DESCANT, { octave: 4, vel: 0.68, gate: 0.98 }))],
        violins: [until(16, melody(CHORUS, { octave: 4, vel: 0.54, gate: 0.94 })), later(16, melody(DESCANT, { octave: 5, vel: 0.56, gate: 0.98 }))],
        choir: hold({ octave: 4, voicing: 'close', vel: 0.5 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.54 }),
        celesta: arp({ rate: 1, octave: 6, span: 1, order: 'pendulum', vel: 0.32 }),
        pizz: stab('..x...x.', { octave: 4, voicing: 'close', gate: 1.2, vel: 0.58 }),
        bass: melody(`${WALK.far} | ${WALK.home}`, { octave: 2, gate: 0.78, vel: 0.84 }),
        kick: beat('x...x...', { vel: 0.92, fillLastBar: 'x...x...' }),
        brush: beat('..x...x.', { vel: 0.86, fillLastBar: '..x.x.x.' }),
        ...trot(0.6),
        strap: strap('x.x.x.x.', { vel: 0.8 }),
        crash: [once({ step: 0, dur: 16, vel: 0.8 }), once({ step: 128, dur: 16, vel: 0.7 })],
        fall: [once({ step: 0, dur: 16, vel: 0.8 }), once({ step: 128, dur: 16, vel: 0.5 })],
      },
    },
    {
      name: 'home',
      kind: 'outro',
      bars: 16,
      intensity: 0.22,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'I', 'ii', 'V', 'I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        // They fall silent in the order they came, and the leader is heard last.
        sleigh: until(4, sung(JINGLE.chorus.slice(0, 4).map((b) => own(b, BELLS.sleigh)), { octave: 5, vel: 0.6 })),
        wheelerRight: until(8, sung(JINGLE.chorus.slice(0, 8).map((b) => own(b, BELLS.wheelerRight)), { octave: 5, vel: 0.56 })),
        wheelerLeft: until(8, sung(JINGLE.chorus.slice(0, 8).map((b) => own(b, BELLS.wheelerLeft)), { octave: 5, vel: 0.56 })),
        leader: melody(own(CHORUS, BELLS.leader), { octave: 5, vel: 0.6, ramp: [1, 0.6] }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        choir: until(8, hold({ octave: 4, voicing: 'close', vel: 0.38 })),
        box: later(8, melody('5,:2 3:2 2:2 1:2 | 5,:8 | 5,:2 3:2 2:2 1:2 | 6,:8 | -:16 | 2:2 4:2 3:2 2:2 | 5,:8', { octave: 5, vel: 0.5 })),
        bass: melody('1:8 | 1:8 | 6,:8 | 6,:8 | 4,:8 | 1:8 | 2:8 | 5,:8 | 1:16 | 6,:16 | 4,:16 | 5,:16', { octave: 2, gate: 0.9, vel: 0.42 }),
        hoofs: beat('x.o.x.o.', { vel: 0.6, ramp: [1, 0.1] }),
        strap: strap('x.o.x.o.', { vel: 0.54, ramp: [1, 0.1] }),
      },
    },
  ],
  loopFrom: 1,
});
