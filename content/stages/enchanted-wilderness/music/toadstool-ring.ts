import { arp, beat, composition, hold, melody, stab, strum } from '@prismfall/sdk';

/**
 * "Toadstool Ring": a circle dance for small feet, nine to the bar counted two, two, two and
 * three, C mixolydian at 192 eighths a minute. A flute has the first tune, three quick pairs and a
 * hop that lands on the keynote, over a lute, a drone and a drum that goes boom, boom, boom,
 * boom-tick-tick; a fiddle answers with a second tune from the fifth of the scale, and when the
 * ring is full both play together with three hand claps on the hop. A thumb piano keeps the dance
 * going quietly while everyone gets their breath back. Beats are eighth notes. Original
 * composition for Prismfall.
 */

/** First tune (8 bars: I I VII I, I IV VII I): three pairs and a hop, then the same a step lower. */
const RING =
  "5:4 3:4 5:4 6:4 5:4 3:4 1:4 3:4 5:4 | 1':8 7:4 6:4 5:8 3:4 5:4 3:4 | 4:4 2:4 4:4 5:4 4:4 2:4 7,:4 2:4 4:4 | 3:8 5:4 3:4 1:8 1:12 | " +
  "5:4 3:4 5:4 6:4 5:4 3:4 1:4 3:4 5:4 | 6:4 4:4 6:4 1':4 6:4 4:4 1:4 4:4 6:4 | 7:8 6:4 5:4 4:8 2:4 4:4 2:4 | 1:4 3:4 5:4 3:4 1:8 1:12";
const RING_CHORDS = ['I', 'I', 'VII', 'I', 'I', 'IV', 'VII', 'I'];
/** Second tune (8 bars: v v IV I, v IV VII I): from the fifth, in longer steps. */
const SKIP =
  "2':8 7:4 5:4 2':8 7:4 2':4 4':4 | 5':8 4':4 2':4 7:8 5:12 | 1':8 6:4 4:4 1':8 6:4 1':4 4':4 | 3':8 1':4 5:4 3:8 1:12 | " +
  "2':4 7:4 2':4 4':4 2':4 7:4 5:4 7:4 2':4 | 1':4 6:4 1':4 2':4 1':4 6:4 4:4 6:4 1':4 | 7:8 2':4 7:4 4:8 2:4 4:4 7:4 | 1':8 5:4 3:4 1:8 1:12";
const SKIP_CHORDS = ['v', 'v', 'IV', 'I', 'v', 'IV', 'VII', 'I'];
/** The turn the other way (4 bars: v v VII VII): scales in sixteenths that climb a third at a time. */
const WIDDERSHINS =
  "5:2 6:2 7:2 1':2 2':2 1':2 7:2 6:2 5:2 6:2 7:2 1':2 2':4 7:4 5:4 | 7:2 1':2 2':2 3':2 4':2 3':2 2':2 1':2 7:2 1':2 2':2 3':2 4':4 2':4 7:4 | " +
  "2':2 3':2 4':2 5':2 6':2 5':2 4':2 3':2 2':2 3':2 4':2 5':2 6':4 4':4 2':4 | 4':8 5':8 6':8 7':12";
/** The drum's count: two, two, two and three. */
const BOOM = 'X.......x.......x.......X...........';
const TICK = '....x.......x.......x.......x...x...';
const HOP_CLAPS = '........................x...x...x...';
/** The lute: a stroke for each pair and three for the hop; then every eighth. */
const STROLL = 'D.......d.......d.......D...d...u...';
const STRUM = 'D...u...d...u...d...u...D...d...u...';
const EIGHTHS = 'x...x...x...x...x...x...x...x...x...';
/** Silence in a rhythm pattern, for so many bars. */
const still = (bars: number): string => '.'.repeat(36 * bars);
/** The bass, written out: the root for the first two pairs, the fifth for the third, the root for the hop. */
const STEPS: Record<string, readonly [string, string]> = { I: ['1', '5'], IV: ['4', '1'], v: ['5', '2'], VII: ['7,', '4'] };
const bass = (chords: readonly string[]): string => chords.map((chord) => STEPS[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:16 ${fifth}:8 ${root}:12`).join(' | ');

export default composition({
  id: 'enchanted-wilderness-toadstool-ring',
  title: 'Toadstool Ring',
  bpm: 192,
  beatsPerBar: 9,
  key: 'C',
  scale: 'mixolydian',
  swing: 0,
  space: { decay: 2.6, wet: 0.28, damping: 0.5 },
  stinger: 'kalimba',
  instruments: {
    flute: { kind: 'flute', index: 1.2, attack: 0.04, release: 0.12, gain: 0.545, pan: 0.15, reverb: 0.4, delay: 0.1, glide: 0.02 },
    fiddle: { kind: 'lead', wave: 'sawtooth', cutoff: 2400, resonance: 1.5, envAmount: 0.6, decay: 0.6, attack: 0.02, release: 0.08, gain: 0.477, pan: -0.15, reverb: 0.4, glide: 0.03 },
    lute: { kind: 'guitar', decay: 0.6, cutoff: 3600, gain: 0.704, pan: 0.3, reverb: 0.25 },
    pizz: { kind: 'guitar', decay: 0.3, cutoff: 2800, gain: 0.477, pan: -0.3, reverb: 0.3, layer: 0.3 },
    kalimba: { kind: 'mallet', ratio: 4, index: 1, decay: 0.8, gain: 0.798, pan: -0.1, reverb: 0.5, delay: 0.2 },
    drone: { kind: 'organ', voices: 3, cutoff: 1500, attack: 0.3, release: 0.8, gain: 0.227, reverb: 0.5 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1200, attack: 0.7, release: 1.8, gain: 0.272, reverb: 0.6, layer: 0.45 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 440, envAmount: 1.3, decay: 0.22, gain: 0.84 },
    boom: { kind: 'tom', tone: 68, decay: 0.3, gain: 0.704, reverb: 0.3 },
    tick: { kind: 'tom', tone: 190, decay: 0.1, gain: 0.386, pan: 0.2, reverb: 0.25 },
    riq: { kind: 'shaker', tone: 6800, decay: 0.05, gain: 0.284, pan: -0.25 },
    zills: { kind: 'bell', ratio: 6.1, index: 0.5, decay: 0.6, gain: 0.114, pan: 0.35, reverb: 0.5, layer: 0.4 },
    clap: { kind: 'clap', gain: 0.295, reverb: 0.3, layer: 0.5 },
    firefly: { kind: 'bell', ratio: 5.5, index: 0.7, decay: 1.8, gain: 0.136, pan: 0.3, reverb: 0.8, delay: 0.4, layer: 0.25 },
  },
  sections: [
    {
      name: 'one, two, three, hop',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['I'],
      parts: {
        boom: beat(BOOM, { vel: 0.66, ramp: [0.6, 1] }),
        tick: beat(TICK, { vel: 0.5, ramp: [0.4, 1] }),
        riq: beat(EIGHTHS, { vel: 0.42, ramp: [0.3, 1] }),
        drone: [melody('-:72 | 1:72', { octave: 2, gate: 1, vel: 0.5 }), melody('-:72 | 5:72', { octave: 2, gate: 1, vel: 0.44 })],
        lute: strum(still(2) + STROLL + STROLL, { octave: 3, voicing: 'open', gate: 3, vel: 0.46, spread: 0.3 }),
      },
    },
    {
      name: 'the ring',
      kind: 'verse',
      bars: 8,
      intensity: 0.4,
      chords: RING_CHORDS,
      parts: {
        flute: melody(RING, { octave: 5, gate: 0.85, vel: 0.58 }),
        lute: strum(STROLL, { octave: 3, voicing: 'open', gate: 3, vel: 0.56, spread: 0.3 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        bass: melody(bass(RING_CHORDS), { octave: 2, gate: 0.8, vel: 0.6 }),
        boom: beat(BOOM, { vel: 0.68 }),
        tick: beat(TICK, { vel: 0.52 }),
        riq: beat(EIGHTHS, { vel: 0.44 }),
      },
    },
    {
      name: 'small feet',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: SKIP_CHORDS,
      parts: {
        fiddle: melody(SKIP, { octave: 4, gate: 0.9, vel: 0.54 }),
        lute: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        bass: melody(bass(SKIP_CHORDS), { octave: 2, gate: 0.8, vel: 0.66 }),
        boom: beat(BOOM, { vel: 0.68 }),
        tick: beat(TICK, { vel: 0.52 }),
        riq: beat('x...x...x...x...x...x...x...x.x.x...', { vel: 0.44 }),
      },
    },
    {
      name: 'hand in hand',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: RING_CHORDS,
      parts: {
        flute: melody(RING, { octave: 5, gate: 0.85, vel: 0.54 }),
        fiddle: melody(RING, { octave: 4, gate: 0.85, vel: 0.5 }),
        pizz: stab('....x.......x.......x.......x...x...', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.46 }),
        lute: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        bass: melody(bass(RING_CHORDS), { octave: 2, gate: 0.8, vel: 0.66 }),
        boom: beat(BOOM, { vel: 0.7 }),
        tick: beat(TICK, { vel: 0.54 }),
        riq: beat('x...x...x...x...x...x...x...x.x.x...', { vel: 0.46 }),
        zills: melody("1:8 1:8 1:8 1:12", { octave: 6, vel: 0.4 }),
      },
    },
    {
      name: 'widdershins',
      kind: 'build',
      bars: 4,
      intensity: 0.68,
      chords: ['v', 'v', 'VII', 'VII'],
      parts: {
        fiddle: melody(WIDDERSHINS, { octave: 4, gate: 0.85, vel: 0.52, ramp: [0.8, 1] }),
        flute: melody(WIDDERSHINS, { octave: 4, gate: 0.85, vel: 0.5, ramp: [0.8, 1] }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        lute: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        bass: melody(bass(['v', 'v', 'VII', 'VII']), { octave: 2, gate: 0.8, vel: 0.68 }),
        boom: beat(BOOM, { vel: 0.7, ramp: [0.7, 1], fillLastBar: 'X.......x.......x...x...X...X...X.x.' }),
        tick: beat(TICK, { vel: 0.54, ramp: [0.6, 1] }),
        riq: beat('x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.', { vel: 0.42, ramp: [0.4, 1] }),
        clap: beat(HOP_CLAPS, { vel: 0.56, ramp: [0.4, 1] }),
      },
    },
    {
      name: 'toadstool ring',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...RING_CHORDS, ...SKIP_CHORDS],
      parts: {
        flute: melody(RING + ' | ' + SKIP, { octave: 5, gate: 0.85, vel: 0.56 }),
        fiddle: melody(RING + ' | ' + SKIP, { octave: 4, gate: 0.85, vel: 0.54 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        pizz: stab('....x.......x.......x.......x...x...', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.48 }),
        lute: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.54, spread: 0.25 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        bass: melody(bass([...RING_CHORDS, ...SKIP_CHORDS]), { octave: 2, gate: 0.8, vel: 0.72 }),
        boom: beat(BOOM, { vel: 0.76 }),
        tick: beat(TICK, { vel: 0.58 }),
        riq: beat('x.x.x...x.x.x...x.x.x...x...x.x.x...', { vel: 0.46 }),
        zills: melody("1:8 1:8 1:8 1:12", { octave: 6, vel: 0.42 }),
        clap: beat(HOP_CLAPS, { vel: 0.6 }),
      },
    },
    {
      name: 'the ring at rest',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: RING_CHORDS,
      parts: {
        kalimba: melody(RING, { octave: 4, gate: 0.9, vel: 0.6 }),
        lute: strum('D...................................', { octave: 3, voicing: 'open', gate: 6, vel: 0.44, spread: 0.5 }),
        bass: melody(RING_CHORDS.map((chord) => `${(STEPS[chord] as readonly [string, string])[0]}:36`).join(' | '), { octave: 2, gate: 0.9, vel: 0.54 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        firefly: arp({ rate: 12, octave: 5, span: 1, order: 'random', vel: 0.34, gate: 0.6 }),
        riq: beat('........................x...........', { vel: 0.36 }),
      },
    },
    {
      name: 'round again',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: [...SKIP_CHORDS, ...RING_CHORDS],
      parts: {
        flute: melody(SKIP + ' | ' + RING, { octave: 5, gate: 0.85, vel: 0.56 }),
        fiddle: melody(SKIP + ' | ' + RING, { octave: 4, gate: 0.85, vel: 0.54 }),
        kalimba: melody('-:288 | ' + RING, { octave: 5, gate: 0.9, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        pizz: stab('....x.......x.......x.......x...x...', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.48 }),
        lute: strum(STRUM, { octave: 3, voicing: 'open', gate: 2, vel: 0.56, spread: 0.25 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.46 }), melody('5:72', { octave: 2, gate: 1, vel: 0.4 })],
        bass: melody(bass([...SKIP_CHORDS, ...RING_CHORDS]), { octave: 2, gate: 0.8, vel: 0.74 }),
        boom: beat(BOOM, { vel: 0.78, fillLastBar: 'X.......x.......x...x...X...X...X.x.' }),
        tick: beat(TICK, { vel: 0.6 }),
        riq: beat('x.x.x...x.x.x...x.x.x...x...x.x.x...', { vel: 0.48 }),
        zills: melody("1:8 1:8 1:8 1:12", { octave: 6, vel: 0.42 }),
        clap: beat(HOP_CLAPS, { vel: 0.62 }),
      },
    },
    {
      name: 'the grass springs back',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'I', 'VII', 'I'],
      parts: {
        flute: melody("-:72 | 7:8 6:4 5:4 4:8 2:4 4:4 2:4 | 1:4 3:4 5:4 3:4 1:8 1:12", { octave: 5, gate: 0.85, vel: 0.48 }),
        lute: strum(STROLL, { octave: 3, voicing: 'open', gate: 3, vel: 0.46, spread: 0.3 }),
        drone: [melody('1:72', { octave: 2, gate: 1, vel: 0.44 }), melody('5:72', { octave: 2, gate: 1, vel: 0.38 })],
        boom: beat(BOOM, { vel: 0.62, ramp: [1, 0.6] }),
        tick: beat(TICK, { vel: 0.48, ramp: [1, 0.5] }),
        riq: beat(EIGHTHS, { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
