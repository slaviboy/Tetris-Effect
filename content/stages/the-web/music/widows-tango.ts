import { arp, beat, composition, hold, melody, riff, stab } from '@prismfall/sdk';

/**
 * "Widow's Tango": she leads, D harmonic minor at 120 BPM. A squeezebox takes the first theme over
 * a bass that walks the old dotted step, a piano marks the four and a violin answers with the slow
 * second theme; plucked strings scurry up to every other downbeat on eight quick legs, the room
 * holds still while something is wrapped, and the last time round ends the way these dances do:
 * two chords and silence. Original composition for Prismfall.
 */

/** First theme (8 bars: i iv V i, twice): a dotted pickup, a flourish up, and a stepwise way back down. */
const THEME_A = "5:3 5:1 1':4 7:2 1':2 2':2 3':2 | 4':6 3':2 2':4 1':4 | 7:3 7:1 2':4 1':2 7:2 6:2 5:2 | 5:2 4:2 3:4 -:2 1:2 3:2 5:2 | 1':3 1':1 3':4 2':2 3':2 4':2 5':2 | 6':6 5':2 4':4 2':4 | 7:3 7:1 5':4 4':2 2':2 7:2 2':2";
const THEME_A_END = "1':8 -:2 5:2 7:2 1':2";
/** Second theme (8 bars: VI iv V i, VI iv V V): long notes, the violin's. */
const THEME_B = "3':8 1':4 6:4 | 4':8 1':4 6:4 | 2':6 7:2 5:4 7:4 | 1':8 5:4 3:4 | 6:4 1':4 3':8 | 4':4 3':4 2':4 1':4 | 7:6 2':2 5':8 | 4':8 2':4 7:4";
const CHORDS_A = ['i', 'iv', 'V', 'i', 'i', 'iv', 'V', 'i'];
const CHORDS_B = ['VI', 'iv', 'V', 'i', 'VI', 'iv', 'V', 'V'];
/** The old dotted step in the bass: root, fifth, octave, fifth. */
const HABANERA = 'x..xx.x.x..xx.x.';
/** Eight legs: eight quick notes up the chord into every second downbeat. */
const SCURRY = '........................xxxxxxxx';
const SCURRY_DEGREES = [1, 3, 5, 8, 10, 12, 15, 17];

export default composition({
  id: 'the-web-widows-tango',
  title: "Widow's Tango",
  bpm: 120,
  beatsPerBar: 4,
  key: 'D',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 3, wet: 0.3, damping: 0.5 },
  stinger: 'pizz',
  instruments: {
    squeezebox: { kind: 'organ', voices: 4, cutoff: 2600, attack: 0.02, release: 0.12, gain: 0.48, pan: -0.15, reverb: 0.4 },
    violin: { kind: 'lead', wave: 'sawtooth', cutoff: 2400, resonance: 1.4, envAmount: 0.5, attack: 0.06, decay: 1.2, release: 0.2, gain: 0.367, pan: 0.2, reverb: 0.5, delay: 0.1, glide: 0.07 },
    piano: { kind: 'epiano', ratio: 2, index: 1.6, decay: 0.5, gain: 0.424, pan: 0.1, reverb: 0.3 },
    pizz: { kind: 'guitar', decay: 0.4, cutoff: 3200, gain: 0.424, pan: -0.3, reverb: 0.45, delay: 0.15 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 12, cutoff: 1100, attack: 0.9, release: 2.2, gain: 0.283, reverb: 0.6, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 400, envAmount: 1.4, decay: 0.22, gain: 0.706 },
    thump: { kind: 'kick', tone: 72, decay: 0.22, gain: 0.791 },
    brush: { kind: 'shaker', tone: 5200, decay: 0.05, gain: 0.184, pan: 0.25, layer: 0.3 },
    legs: { kind: 'perc', gain: 0.226, pan: 0.3, reverb: 0.4, layer: 0.25 },
  },
  sections: [
    {
      name: 'a thread comes down',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['i', 'i', 'iv', 'V'],
      parts: {
        bass: riff(HABANERA, [1, 5, 8, 5], { octave: 2, gate: 0.7, vel: 0.6, ramp: [0.6, 1] }),
        pizz: riff(SCURRY, SCURRY_DEGREES, { octave: 3, gate: 0.6, vel: 0.46 }),
        squeezebox: melody("-:16 | -:16 | -:16 | 5:8 7:4 2':4", { octave: 4, vel: 0.46 }),
      },
    },
    {
      name: 'the parlour',
      kind: 'verse',
      bars: 8,
      intensity: 0.44,
      chords: CHORDS_A,
      parts: {
        squeezebox: melody(THEME_A + ' | ' + THEME_A_END, { octave: 4, vel: 0.52 }),
        bass: riff(HABANERA, [1, 5, 8, 5], { octave: 2, gate: 0.7, vel: 0.66 }),
        piano: stab('X.......x.......', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.44 }),
        pizz: riff(SCURRY, SCURRY_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        thump: beat('x...............', { vel: 0.7 }),
      },
    },
    {
      name: 'she leads',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: CHORDS_B,
      parts: {
        violin: melody(THEME_B, { octave: 4, vel: 0.52 }),
        squeezebox: stab('x.......x.......', { octave: 3, voicing: 'close', gate: 6, vel: 0.36 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: riff(HABANERA, [1, 5, 8, 5], { octave: 2, gate: 0.7, vel: 0.66 }),
        piano: stab('X...x...x...x...', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.42 }),
        pizz: riff(SCURRY, SCURRY_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        thump: beat('x.......x.......', { vel: 0.7 }),
        brush: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'closer',
      kind: 'build',
      bars: 4,
      intensity: 0.7,
      chords: ['iv', 'iv', 'V', 'V'],
      parts: {
        violin: melody("4:2 4:2 4:2 4:2 6:2 6:2 6:2 6:2 | 1':2 1':2 1':2 1':2 4':2 4':2 4':2 4':2 | 5:2 5:2 5:2 5:2 7:2 7:2 7:2 7:2 | 2':2 2':2 2':2 2':2 5':4 -:4", { octave: 4, gate: 0.7, vel: 0.5, ramp: [0.6, 1] }),
        squeezebox: stab('X...x...x...x...', { octave: 3, voicing: 'close', gate: 1.6, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: riff('x...x...x...x...', [1, 1, 5, 5], { octave: 2, gate: 0.7, vel: 0.68 }),
        piano: stab('X...x...x...x...', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.44 }),
        thump: beat('x...x...x...x...', { vel: 0.7, ramp: [0.6, 1], fillLastBar: 'x...x...x.......' }),
        legs: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.4, 1], fillLastBar: 'x.x.x.x.xxxx....' }),
        brush: beat('..x...x...x...x.', { vel: 0.5, ramp: [0.5, 1], fillLastBar: '..x...x...x.....' }),
      },
    },
    {
      name: "widow's tango",
      kind: 'drop',
      bars: 8,
      intensity: 0.88,
      chords: CHORDS_A,
      parts: {
        squeezebox: melody(THEME_A + ' | ' + THEME_A_END, { octave: 4, vel: 0.56 }),
        violin: melody("5:8 3:8 | 4:8 6:8 | 5:8 7:8 | 1':12 -:4 | 3':8 1':8 | 1':8 6:8 | 7:8 2':8 | 1':12 -:4", { octave: 4, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        bass: riff('x...x...x...x.x.', [1, 5, 1, 5, 5], { octave: 2, gate: 0.7, vel: 0.7 }),
        piano: stab('X..x..x.x...x...', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.48 }),
        pizz: riff(SCURRY, SCURRY_DEGREES, { octave: 3, gate: 0.6, vel: 0.46 }),
        thump: beat('x.......x.......', { vel: 0.8 }),
        brush: beat('..x...x...x...x.', { vel: 0.55 }),
        legs: beat('......x.......xx', { vel: 0.5 }),
      },
    },
    {
      name: 'the embrace',
      kind: 'drop',
      bars: 8,
      intensity: 0.9,
      chords: CHORDS_B,
      parts: {
        violin: melody(THEME_B, { octave: 5, vel: 0.5 }),
        squeezebox: stab('X..x..x.x...x...', { octave: 3, voicing: 'close', gate: 1.6, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: riff('x...x...x...x.x.', [1, 5, 1, 5, 5], { octave: 2, gate: 0.7, vel: 0.7 }),
        piano: stab('X...x...x...x...', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.46 }),
        pizz: arp({ rate: 2, octave: 4, span: 1, order: 'updown', vel: 0.36, gate: 0.6 }),
        thump: beat('x.......x.......', { vel: 0.8 }),
        brush: beat('..x...x...x...x.', { vel: 0.55 }),
        legs: beat('......x.......xx', { vel: 0.5 }),
      },
    },
    {
      name: 'wrapped',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['iv', 'i', 'iv', 'i', 'VI', 'ii', 'V', 'V'],
      parts: {
        pizz: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.44, gate: 1.8 }),
        squeezebox: hold({ octave: 3, voicing: 'close', vel: 0.36 }),
        bass: riff('x...............', [1], { octave: 2, gate: 0.9, vel: 0.6 }),
        violin: melody("-:16 | 5:8 3:8 | -:16 | 1':8 5:8 | 6:8 1':8 | 4:8 2:8 | 7:6 2':2 5':8 | 4':8 2':4 7:4", { octave: 4, vel: 0.48 }),
      },
    },
    {
      name: 'the last turn',
      kind: 'drop',
      bars: 8,
      intensity: 0.95,
      chords: CHORDS_A,
      parts: {
        squeezebox: melody(THEME_A + " | 1':3 -:13", { octave: 4, vel: 0.58 }),
        violin: melody(THEME_A + " | 1':3 -:13", { octave: 5, vel: 0.46 }),
        strings: stab('x...............'.repeat(7) + '................', { octave: 3, voicing: 'spread', gate: 15, vel: 0.42 }),
        bass: riff('x...x...x...x.x.'.repeat(7) + 'x...............', [1, 5, 1, 5, 5], { octave: 2, gate: 0.7, vel: 0.72 }),
        piano: stab('X..x..x.x...x...'.repeat(6) + 'X..x..x.x...X...' + 'X...............', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.5 }),
        pizz: riff('x.x.x.x.x.x.x.x.'.repeat(7) + 'x...............', [1, 3, 5, 8, 5, 3, 5, 8], { octave: 4, gate: 0.6, vel: 0.4 }),
        thump: beat('x.......x.......', { vel: 0.82, fillLastBar: 'X...............' }),
        brush: beat('..x...x...x...x.', { vel: 0.55, fillLastBar: '................' }),
        legs: beat('......x.......xx', { vel: 0.5, fillLastBar: '................' }),
      },
    },
    {
      name: 'she waits',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['i', 'iv', 'V', 'V'],
      parts: {
        bass: riff(HABANERA, [1, 5, 8, 5], { octave: 2, gate: 0.7, vel: 0.62, ramp: [0.8, 1] }),
        pizz: riff(SCURRY, SCURRY_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        squeezebox: melody("-:16 | -:8 4:4 6:4 | 5:8 7:4 2':4 | 4':8 2':4 7:4", { octave: 4, vel: 0.44 }),
        thump: beat('x...............', { vel: 0.6 }),
      },
    },
  ],
  loopFrom: 1,
});
