import { bassline, beat, composition, hold, melody, once, riff, stab, strum } from '@prismfall/sdk';

/**
 * "Night Market": the stalls are open and everybody is out, F# dorian at 126 BPM. A kick on every
 * beat and an open hat between them, a bass that jumps the octave and waits a beat before it says
 * the rest, a guitar scratching sixteenths against a clavinet, and a horn section with one lick it
 * is very pleased with; the chorus lifts to the major chords and a lead sings over disco strings.
 * Original composition for Prismfall.
 */

/** The horn lick (4 bars over i7 IV7 twice): a pickup, a held note, three notes up; then the answer from the top. */
const HOOK = "-:2 5:1 7:1 1':4 -:2 7:2 1':2 3':2 | 2':3 1':3 6:2 -:2 4:2 5:2 6:2 | -:2 5:1 7:1 1':4 -:2 3':2 2':2 1':2 | 6:3 1':3 2':2 -:2 1':6";
/** The chorus tune (8 bars: III IV i i, III IV v i). */
const CHORUS = "5:4 5:2 3:2 5:4 7:4 | 6:4 6:2 4:2 6:4 1':4 | 3':6 2':2 1':4 7:4 | 1':8 -:2 5:2 7:2 1':2 | 5:4 5:2 3:2 5:4 7:4 | 6:4 6:2 4:2 6:4 2':4 | 2':6 1':2 7:4 5:4 | 7:2 1':10 -:4";
const VAMP = ['i7', 'IV7'];
const CHORUS_CHORDS = ['III', 'IV', 'i', 'i', 'III', 'IV', 'v', 'i'];
const BASS = 'x..x..x...x.x.x.';
const BASS_DEGREES = [1, 1, 8, 7, 8, 5, 1, 1, 8, 4, 5, 7];
const SCRATCH = 'd..u.d.u..du.d.u';
const CLAV = 'x.x..x.xx..x.x..';
const CLAV_DEGREES = [1, 8, 7, 8, 1, 5, 7];
const REST_8 = '-:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16';

export default composition({
  id: 'future-nights-night-market',
  title: 'Night Market',
  bpm: 126,
  beatsPerBar: 4,
  key: 'F#',
  scale: 'dorian',
  swing: 0.1,
  space: { decay: 1.8, wet: 0.2, damping: 0.55 },
  stinger: 'clav',
  instruments: {
    kick: { kind: 'kick', tone: 118, decay: 0.24, drive: 0.25, gain: 0.72 },
    clap: { kind: 'clap', gain: 0.279, reverb: 0.35 },
    snare: { kind: 'snare', tone: 200, decay: 0.13, gain: 0.302, reverb: 0.3, layer: 0.3 },
    hat: { kind: 'hat', tone: 9400, decay: 0.03, gain: 0.163, pan: 0.2 },
    openhat: { kind: 'openhat', tone: 8200, decay: 0.14, gain: 0.139, pan: -0.15, layer: 0.25 },
    conga: { kind: 'tom', decay: 0.16, gain: 0.279, pan: 0.3, layer: 0.35 },
    cowbell: { kind: 'bell', ratio: 1.48, index: 2.2, decay: 0.14, gain: 0.116, pan: -0.3, layer: 0.5 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 520, resonance: 3, envAmount: 2.2, decay: 0.14, gain: 0.465, duck: 0.25 },
    guitar: { kind: 'guitar', decay: 0.22, cutoff: 4600, gain: 0.302, pan: 0.3, reverb: 0.2 },
    clav: { kind: 'pluck', wave: 'square', cutoff: 1400, resonance: 3, envAmount: 2.4, decay: 0.12, gain: 0.232, pan: -0.3, reverb: 0.2, delay: 0.12 },
    organ: { kind: 'organ', voices: 4, cutoff: 3000, attack: 0.01, release: 0.1, gain: 0.232, pan: -0.1, reverb: 0.3, layer: 0.25 },
    horns: { kind: 'brass', voices: 3, detune: 10, cutoff: 2200, attack: 0.025, release: 0.12, gain: 0.348, pan: 0.1, reverb: 0.3 },
    lead: { kind: 'lead', wave: 'sawtooth', cutoff: 2400, resonance: 2.2, envAmount: 1.2, decay: 0.5, attack: 0.02, release: 0.15, gain: 0.232, reverb: 0.35, delay: 0.25, glide: 0.05 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 3000, attack: 0.25, release: 0.9, gain: 0.209, pan: 0.15, reverb: 0.5, layer: 0.4 },
    pad: { kind: 'pad', wave: 'triangle', voices: 3, detune: 10, cutoff: 1400, attack: 0.8, release: 2, gain: 0.209, reverb: 0.5 },
    riser: { kind: 'riser', gain: 0.325, reverb: 0.4 },
    crash: { kind: 'crash', gain: 0.209, reverb: 0.4 },
  },
  sections: [
    {
      name: 'stalls open',
      kind: 'intro',
      bars: 4,
      intensity: 0.3,
      chords: VAMP,
      parts: {
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.46, spread: 0.08 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.3, 1] }),
        kick: beat('................................x...x...x...x...x...x...x...x.x.', { vel: 0.8 }),
        bass: melody('-:16 | -:16 | -:16 | -:8 5,:2 7,:2 1:2 7,:2', { octave: 2, vel: 0.62 }),
      },
    },
    {
      name: 'neon and steam',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: VAMP,
      parts: {
        kick: beat('x...x...x...x...'),
        clap: beat('....x.......x...', { vel: 0.8 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        openhat: beat('..x...x...x...x.', { vel: 0.5 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.6, vel: 0.68 }),
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.46, spread: 0.08 }),
        clav: riff(CLAV, CLAV_DEGREES, { octave: 3, gate: 0.6, vel: 0.46 }),
        organ: stab('....x..x......x.', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.42 }),
        horns: melody(REST_8 + ' | ' + HOOK + ' | ' + HOOK, { octave: 4, vel: 0.5 }),
      },
    },
    {
      name: 'lanterns up',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['IV7', 'IV7', 'v7', 'v7', 'IV7', 'IV7', 'v7', 'v7'],
      parts: {
        kick: beat('x...x...x...x...', { ramp: [0.7, 1] }),
        snare: beat('....x.......x...', { ramp: [0.5, 1], fillLastBar: 'x.x.x.x.xxxxxxxx' }),
        hat: beat('xxxxxxxxxxxxxxxx', { vel: 0.42, ramp: [0.5, 1] }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.6, vel: 0.66 }),
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.46, spread: 0.08 }),
        organ: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        strings: melody("4:16 | 6:16 | 5:16 | 7:16 | 6:16 | 1':16 | 7:16 | 2':8 3':4 4':4", { octave: 4, vel: 0.46, ramp: [0.6, 1] }),
        horns: stab('X...............................', { octave: 3, voicing: 'open', gate: 3, vel: 0.5 }),
        riser: once({ vel: 0.8 }),
      },
    },
    {
      name: 'night market',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: CHORUS_CHORDS,
      parts: {
        crash: once({ dur: 4, vel: 0.6 }),
        kick: beat('x...x...x...x...'),
        clap: beat('....x.......x...', { vel: 0.85 }),
        snare: beat('....x..o.o..x..o', { vel: 0.7 }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        openhat: beat('..x...x...x...x.', { vel: 0.55 }),
        conga: melody('-:3 1:1 -:2 5:2 -:3 1:1 3:2 5:2', { octave: 3, vel: 0.55 }),
        cowbell: melody('5:4 5:4 5:4 5:4', { octave: 5, vel: 0.5 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.6, vel: 0.7 }),
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.46, spread: 0.08 }),
        clav: riff(CLAV, CLAV_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        organ: stab('....x..x......x.', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.42 }),
        horns: stab('X.....x.x.......', { octave: 3, voicing: 'open', gate: 1.4, vel: 0.5 }),
        strings: hold({ octave: 4, voicing: 'open', vel: 0.4 }),
        lead: melody(CHORUS, { octave: 4, vel: 0.54 }),
      },
    },
    {
      name: 'back alley',
      kind: 'break',
      bars: 8,
      intensity: 0.3,
      chords: VAMP,
      parts: {
        kick: beat('x...............', { vel: 0.8 }),
        clap: beat('....x.......x...', { vel: 0.6 }),
        hat: beat('..x...x...x...x.', { vel: 0.4 }),
        conga: melody('-:3 1:1 -:2 5:2 -:3 1:1 3:2 5:2', { octave: 3, vel: 0.5 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.6, vel: 0.64 }),
        clav: riff(CLAV, CLAV_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
      },
    },
    {
      name: 'last orders',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: ['i7', 'IV7', 'i7', 'IV7', 'i7', 'IV7', 'i7', 'IV7', ...CHORUS_CHORDS],
      parts: {
        crash: once({ dur: 4, vel: 0.6 }),
        kick: beat('x...x...x...x...'),
        clap: beat('....x.......x...', { vel: 0.85 }),
        snare: beat('....x..o.o..x..o', { vel: 0.7, fillLastBar: '....x..o.o..xxxx' }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        openhat: beat('..x...x...x...x.', { vel: 0.55 }),
        conga: melody('-:3 1:1 -:2 5:2 -:3 1:1 3:2 5:2', { octave: 3, vel: 0.55 }),
        cowbell: melody('5:4 5:4 5:4 5:4', { octave: 5, vel: 0.5 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.6, vel: 0.7 }),
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.48, spread: 0.08 }),
        clav: riff(CLAV, CLAV_DEGREES, { octave: 3, gate: 0.6, vel: 0.44 }),
        organ: stab('....x..x......x.', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.44 }),
        horns: [melody(HOOK + ' | ' + HOOK + ' | ' + REST_8, { octave: 4, vel: 0.52 }), stab('................'.repeat(8) + 'X.....x.x.......'.repeat(8), { octave: 3, voicing: 'open', gate: 1.4, vel: 0.5 })],
        strings: hold({ octave: 4, voicing: 'open', vel: 0.4 }),
        lead: melody(REST_8 + ' | ' + CHORUS, { octave: 4, vel: 0.56 }),
      },
    },
    {
      name: 'shutters',
      kind: 'outro',
      bars: 4,
      intensity: 0.34,
      chords: ['i7', 'IV7', 'i7', 'i7'],
      parts: {
        kick: beat('x...x...x...x...', { ramp: [1, 0.5] }),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [1, 0.3] }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.6, vel: 0.64, ramp: [1, 0.6] }),
        guitar: strum(SCRATCH, { octave: 4, voicing: 'close', gate: 0.5, vel: 0.44, spread: 0.08 }),
      },
    },
  ],
  loopFrom: 1,
});
