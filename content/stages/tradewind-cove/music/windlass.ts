import { beat, composition, hold, melody, once, strum } from '@prismfall/sdk';

/**
 * "Windlass": the cove after dark, and a crew heaving the anchor up by hand, E minor at 104 BPM.
 * One voice calls a line and the rest answer it: a fiddle sings two bars of short stamped notes,
 * and the crew and a squeezebox give two bars back, over boots on the deck, a bass on root and
 * fifth and a guitar chopping the chords. Everybody has the chorus, which starts up on the major
 * chord and comes down; a whistle takes the call the second time and floats over the last chorus,
 * and in the middle the squeezebox plays it once, slowly, to the water. Original composition for
 * Prismfall.
 */

/** The verse, bar by bar (8 bars: i VII i v, i VII iv i): bars one, two, five and six are the call, the others the answer. */
const VERSE = ['5:3 5:1 5:2 4:2 3:4 1:4', '2:3 2:1 2:2 4:2 2:4 7,:4', '1:4 3:4 5:4 3:4', '2:6 7,:2 5,:8', "5:3 5:1 5:2 7:2 1':4 5:4", '4:3 4:1 4:2 2:2 7,:4 2:4', "4:4 6:4 1':4 6:4", '5:6 3:2 1:8'];
const VERSE_CHORDS = ['i', 'VII', 'i', 'v', 'i', 'VII', 'iv', 'i'];
const only = (bars: readonly number[]): string => VERSE.map((bar, i) => (bars.includes(i) ? bar : '-:16')).join(' | ');
const CALL = only([0, 1, 4, 5]);
const ANSWER = only([2, 3, 6, 7]);
/** The chorus (8 bars: III VII i i, III VII iv i): up on the major chord, and down to the keynote. */
const CHORUS = "7:8 5:4 3:4 | 2':8 7:4 4:4 | 1':6 7:2 5:4 3:4 | 5:12 -:4 | 7:8 5:4 7:4 | 2':8 4':4 2':4 | 1':4 6:4 4:4 6:4 | 5:4 3:4 1:8";
const CHORUS_CHORDS = ['III', 'VII', 'i', 'i', 'III', 'VII', 'iv', 'i'];
/** The whistle's line over the last chorus. */
const DESCANT = "3':16 | 4':16 | 5':8 3':8 | 5':16 | 3':8 5':8 | 4':8 2':8 | 6':8 4':8 | 5':16";
/** The first half of the chorus at half speed (8 bars: III III VII VII i i i i). */
const SLOWLY = "7:16 | 5:8 3:8 | 2':16 | 7:8 4:8 | 1':12 7:4 | 5:8 3:8 | 5:16 | 5:8 -:8";
/** The bass, written out: each chord's root and fifth, below the keynote where they fit. */
const HAUL: Record<string, readonly [string, string]> = { i: ['1', '5,'], III: ['3', '7,'], iv: ['4,', '1'], v: ['5,', '2'], VII: ['7,', '4,'] };
const twoBeat = (chords: readonly string[]): string => chords.map((chord) => HAUL[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:4 -:4 ${fifth}:4 -:4`).join(' | ');
const walking = (chords: readonly string[]): string => chords.map((chord) => HAUL[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:4 ${root}:4 ${fifth}:4 ${root}:2 ${fifth}:2`).join(' | ');
/** The ship's bell: strokes in pairs. */
const BELLS = '5:3 5:5 5:3 5:5';

export default composition({
  id: 'tradewind-cove-windlass',
  title: 'Windlass',
  bpm: 104,
  beatsPerBar: 4,
  key: 'E',
  scale: 'minor',
  swing: 0.04,
  space: { decay: 2.2, wet: 0.26, damping: 0.5 },
  stinger: 'guitar',
  instruments: {
    fiddle: { kind: 'lead', wave: 'sawtooth', cutoff: 2400, resonance: 1.5, envAmount: 0.6, decay: 0.6, attack: 0.02, release: 0.1, gain: 0.455, pan: -0.15, reverb: 0.4, glide: 0.03 },
    whistle: { kind: 'flute', index: 1.3, attack: 0.04, release: 0.14, gain: 0.414, pan: 0.2, reverb: 0.5, delay: 0.1, glide: 0.03, layer: 0.3 },
    crew: { kind: 'choir', attack: 0.06, release: 0.3, gain: 0.414, reverb: 0.45 },
    squeeze: { kind: 'organ', voices: 3, cutoff: 2200, attack: 0.03, release: 0.12, gain: 0.311, pan: 0.25, reverb: 0.35 },
    guitar: { kind: 'guitar', decay: 0.6, cutoff: 3400, gain: 0.58, pan: 0.3, reverb: 0.25 },
    low: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 900, attack: 0.6, release: 1.6, gain: 0.248, reverb: 0.5, layer: 0.5 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 440, envAmount: 1.3, decay: 0.24, gain: 0.787 },
    stomp: { kind: 'kick', tone: 90, decay: 0.22, gain: 0.766 },
    clap: { kind: 'clap', gain: 0.269, reverb: 0.3, layer: 0.25 },
    drum: { kind: 'tom', tone: 112, decay: 0.14, gain: 0.455, pan: -0.2, reverb: 0.3, layer: 0.35 },
    spoons: { kind: 'perc', gain: 0.248, pan: 0.3, reverb: 0.2, layer: 0.45 },
    pawls: { kind: 'hat', tone: 5000, decay: 0.012, gain: 0.207, pan: -0.3 },
    bell: { kind: 'bell', ratio: 3.6, index: 1.6, decay: 2.2, gain: 0.207, pan: 0.1, reverb: 0.6 },
    spray: { kind: 'crash', tone: 3600, decay: 1.8, gain: 0.207, reverb: 0.7 },
  },
  sections: [
    {
      name: 'eight bells',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['i'],
      parts: {
        bell: melody(BELLS + ' | ' + BELLS + ' | -:32', { octave: 4, vel: 0.5 }),
        squeeze: [melody('-:32 | 1:32', { octave: 3, gate: 1, vel: 0.5 }), melody('-:32 | 5:32', { octave: 3, gate: 1, vel: 0.44 })],
        stomp: beat('................................x.......x.......x.......x...x...', { vel: 0.7 }),
        pawls: beat('x.x.x.x.x.x.x.x.', { vel: 0.4, ramp: [0.2, 1] }),
        spray: once({ dur: 8, vel: 0.5 }),
      },
    },
    {
      name: 'the call',
      kind: 'verse',
      bars: 8,
      intensity: 0.4,
      chords: VERSE_CHORDS,
      parts: {
        fiddle: melody(CALL, { octave: 4, gate: 0.85, vel: 0.56 }),
        crew: melody(ANSWER, { octave: 3, gate: 0.9, vel: 0.56 }),
        squeeze: melody(ANSWER, { octave: 4, gate: 0.9, vel: 0.46 }),
        guitar: strum('D.......d.......', { octave: 3, voicing: 'open', gate: 3, vel: 0.5, spread: 0.3 }),
        bass: melody(twoBeat(VERSE_CHORDS), { octave: 2, gate: 0.8, vel: 0.64 }),
        stomp: beat('x.......x.......', { vel: 0.78 }),
        clap: beat('....x.......x...', { vel: 0.5 }),
        pawls: beat('..x...x...x...x.', { vel: 0.44 }),
      },
    },
    {
      name: 'all hands',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: CHORUS_CHORDS,
      parts: {
        crew: melody(CHORUS, { octave: 3, gate: 0.9, vel: 0.58 }),
        fiddle: melody(CHORUS, { octave: 4, gate: 0.9, vel: 0.52 }),
        squeeze: hold({ octave: 3, voicing: 'close', vel: 0.44 }),
        guitar: strum('D...d.u.D...d.u.', { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        bass: melody(walking(CHORUS_CHORDS), { octave: 2, gate: 0.8, vel: 0.68 }),
        stomp: beat('x.......x.......', { vel: 0.8 }),
        clap: beat('....x.......x...', { vel: 0.54 }),
        drum: beat('x.xxx.xxx.xxx.xx', { vel: 0.5 }),
        pawls: beat('..x...x...x...x.', { vel: 0.44 }),
      },
    },
    {
      name: 'the answer',
      kind: 'verse',
      bars: 8,
      intensity: 0.5,
      chords: VERSE_CHORDS,
      parts: {
        whistle: melody(CALL, { octave: 5, gate: 0.85, vel: 0.5 }),
        fiddle: melody(CALL, { octave: 4, gate: 0.85, vel: 0.5 }),
        crew: melody(ANSWER, { octave: 3, gate: 0.9, vel: 0.58 }),
        squeeze: melody(ANSWER, { octave: 4, gate: 0.9, vel: 0.46 }),
        guitar: strum('D...d.u.D...d.u.', { octave: 3, voicing: 'open', gate: 2, vel: 0.5, spread: 0.25 }),
        bass: melody(twoBeat(VERSE_CHORDS), { octave: 2, gate: 0.8, vel: 0.66 }),
        stomp: beat('x.......x.......', { vel: 0.8 }),
        clap: beat('....x.......x...', { vel: 0.54 }),
        spoons: beat('..xx..x...xx..x.', { vel: 0.5 }),
        pawls: beat('..x...x...x...x.', { vel: 0.44 }),
      },
    },
    {
      name: 'she breaks ground',
      kind: 'build',
      bars: 4,
      intensity: 0.66,
      chords: ['v', 'v', 'VII', 'VII'],
      parts: {
        fiddle: melody("5:4 7:4 2':4 7:4 | 5:2 7:2 2':2 7:2 5:2 7:2 2':2 4':2 | 7:4 2':4 4':4 2':4 | 7:2 2':2 4':2 2':2 4':2 5':2 7':4", { octave: 4, gate: 0.85, vel: 0.52, ramp: [0.8, 1] }),
        crew: melody("5:16 | 5:8 7:8 | 7:16 | 7:8 2':8", { octave: 3, gate: 0.95, vel: 0.54, ramp: [0.7, 1] }),
        squeeze: hold({ octave: 3, voicing: 'close', vel: 0.46 }),
        guitar: strum('D.d.D.d.D.d.D.du', { octave: 3, voicing: 'open', gate: 1.6, vel: 0.5, spread: 0.2 }),
        bass: melody(walking(['v', 'v', 'VII', 'VII']), { octave: 2, gate: 0.8, vel: 0.68 }),
        stomp: beat('x...x...x...x...', { vel: 0.78, ramp: [0.7, 1] }),
        drum: beat('x.xxx.xxx.xxx.xx', { vel: 0.5, ramp: [0.6, 1], fillLastBar: 'x.xxx.xxxxxxXXXX' }),
        pawls: beat('xxxxxxxxxxxxxxxx', { vel: 0.44, ramp: [0.3, 1] }),
      },
    },
    {
      name: 'windlass',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: CHORUS_CHORDS,
      parts: {
        spray: once({ dur: 8, vel: 0.6 }),
        crew: melody(CHORUS, { octave: 3, gate: 0.9, vel: 0.6 }),
        fiddle: melody(CHORUS, { octave: 4, gate: 0.9, vel: 0.54 }),
        whistle: melody('-:128 | ' + DESCANT, { octave: 4, gate: 0.95, vel: 0.46 }),
        squeeze: [hold({ octave: 3, voicing: 'close', vel: 0.44 }), melody(CHORUS, { octave: 4, gate: 0.9, vel: 0.4 })],
        low: hold({ octave: 2, voicing: 'open', vel: 0.42 }),
        guitar: strum('D...d.u.D...d.u.', { octave: 3, voicing: 'open', gate: 2, vel: 0.54, spread: 0.25 }),
        bass: melody(walking(CHORUS_CHORDS), { octave: 2, gate: 0.8, vel: 0.72 }),
        stomp: beat('x.......x.....x.', { vel: 0.84 }),
        clap: beat('....x.......x...', { vel: 0.6 }),
        drum: beat('x.xxx.xxx.xxx.xx', { vel: 0.54 }),
        spoons: beat('..xx..x...xx..x.', { vel: 0.5 }),
        pawls: beat('x.x.x.x.x.x.x.x.', { vel: 0.44 }),
      },
    },
    {
      name: 'slack water',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['III', 'III', 'VII', 'VII', 'i', 'i', 'i', 'i'],
      parts: {
        squeeze: [melody(SLOWLY, { octave: 4, gate: 1, vel: 0.5 }), hold({ octave: 3, voicing: 'close', vel: 0.36, every: 2 })],
        bell: melody('-:96 | ' + BELLS + ' | -:16', { octave: 4, vel: 0.42 }),
        bass: melody('3:32 | 7,:32 | 1:32 | 1:16 5,:16', { octave: 2, gate: 0.95, vel: 0.54 }),
        spray: once({ dur: 8, vel: 0.5 }),
        pawls: beat('........x.......', { vel: 0.36 }),
      },
    },
    {
      name: 'homeward',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: [...VERSE_CHORDS, ...CHORUS_CHORDS],
      parts: {
        spray: once({ dur: 8, vel: 0.6 }),
        fiddle: melody(CALL + ' | ' + CHORUS, { octave: 4, gate: 0.9, vel: 0.56 }),
        whistle: [melody(CALL + ' | -:128', { octave: 5, gate: 0.85, vel: 0.48 }), melody('-:128 | ' + DESCANT, { octave: 4, gate: 0.95, vel: 0.46 })],
        crew: melody(ANSWER + ' | ' + CHORUS, { octave: 3, gate: 0.9, vel: 0.62 }),
        squeeze: [hold({ octave: 3, voicing: 'close', vel: 0.44 }), melody(ANSWER + ' | ' + CHORUS, { octave: 4, gate: 0.9, vel: 0.42 })],
        low: hold({ octave: 2, voicing: 'open', vel: 0.44 }),
        guitar: strum('D...d.u.D...d.u.', { octave: 3, voicing: 'open', gate: 2, vel: 0.56, spread: 0.25 }),
        bass: melody(walking([...VERSE_CHORDS, ...CHORUS_CHORDS]), { octave: 2, gate: 0.8, vel: 0.74 }),
        stomp: beat('x.......x.....x.', { vel: 0.86 }),
        clap: beat('....x.......x...', { vel: 0.62 }),
        drum: beat('x.xxx.xxx.xxx.xx', { vel: 0.56, fillLastBar: 'x.xxx.xxxxxxXXXX' }),
        spoons: beat('..xx..x...xx..x.', { vel: 0.52 }),
        pawls: beat('x.x.x.x.x.x.x.x.', { vel: 0.46 }),
      },
    },
    {
      name: 'made fast',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['iv', 'i', 'i', 'i'],
      parts: {
        crew: melody("4:4 6:4 1':4 6:4 | 5:6 3:2 1:8 | -:32", { octave: 3, gate: 0.9, vel: 0.52 }),
        squeeze: [melody('1:64', { octave: 3, gate: 1, vel: 0.46 }), melody('5:64', { octave: 3, gate: 1, vel: 0.4 })],
        bell: melody('-:32 | ' + BELLS + ' | ' + BELLS, { octave: 4, vel: 0.46 }),
        bass: melody(twoBeat(['iv', 'i', 'i', 'i']), { octave: 2, gate: 0.8, vel: 0.6 }),
        stomp: beat('x.......x.......', { vel: 0.7, ramp: [1, 0.6] }),
        pawls: beat('..x...x...x...x.', { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
