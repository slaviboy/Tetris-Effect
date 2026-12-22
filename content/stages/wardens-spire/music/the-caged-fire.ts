import { arp, beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "The Caged Fire": a passacaglia, F harmonic minor in three at 84 BPM. An organ pedal walks the
 * same eight notes down the scale from start to finish, and each time round something more is
 * built on them: a harp, a flute with the tune, strings turning like the stone rings, then the
 * full organ with brass, choir and kettledrums; it burns down to flute and harp once, and comes
 * back larger. Original composition for Prismfall.
 */

/** The ground (8 bars): the whole scale downward from the keynote, then the dominant. */
const GROUND = '1:12 | 7,:12 | 6,:12 | 5,:12 | 4,:12 | 3,:12 | 2,:12 | 5,:12';
const GROUND_STRIDING = '1:8 1:4 | 7,:8 7,:4 | 6,:8 6,:4 | 5,:8 5,:4 | 4,:8 4,:4 | 3,:8 3,:4 | 2,:8 2,:4 | 5,:4 5,:4 5,:4';
/** The chords the ground carries: several of its notes are a third or a fifth of the chord, not the root. */
const CHORDS = ['i', 'V', 'VI', 'V', 'iv', 'i', 'ii', 'V'];
/** The tune: short then long, up to the third and all the way back down. */
const TUNE = "5:4 1':8 | 7:4 2':6 1':2 | 1':4 3':8 | 2':8 7:4 | 1':4 6:8 | 5:4 3:8 | 4:4 2:6 4:2 | 5:8 7,:4";
/** The last variation's tune: the same harmony taken in strides. */
const STRIDES = "1':4 3':4 5':4 | 5':6 4':2 2':4 | 3':4 1':4 6:4 | 5:4 7:4 2':4 | 4':6 3':2 1':4 | 3':6 1':2 5:4 | 6:4 4:4 2:4 | 5:6 7:2 2':4";
/** Kettledrums on the keynote and the fifth, whichever the chord allows. */
const DRUMS = '1:4 -:8 | 5,:4 -:8 | 1:4 -:8 | 5,:4 -:8 | 1:4 -:8 | 1:4 -:8 | -:12 | 5,:4 -:4 5,:2 5,:2';
const DRUMS_FULL = '1:4 -:4 1:4 | 5,:4 -:4 5,:4 | 1:4 -:4 1:4 | 5,:4 -:4 5,:4 | 1:4 -:4 1:4 | 1:4 -:4 1:4 | 5,:4 -:4 5,:4 | 5,:2 5,:2 5,:2 5,:2 5,:2 5,:2';

export default composition({
  id: 'wardens-spire-the-caged-fire',
  title: 'The Caged Fire',
  bpm: 84,
  beatsPerBar: 3,
  key: 'F',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 4, wet: 0.3, damping: 0.5 },
  stinger: 'harp',
  instruments: {
    organ: { kind: 'organ', voices: 5, cutoff: 3600, attack: 0.02, release: 0.3, gain: 0.198, reverb: 0.5 },
    reed: { kind: 'organ', voices: 4, cutoff: 4200, attack: 0.03, release: 0.25, gain: 0.316, pan: 0.15, reverb: 0.5, layer: 0.35 },
    pedal: { kind: 'organ', voices: 3, cutoff: 800, attack: 0.06, release: 0.5, gain: 0.659, reverb: 0.4 },
    sub: { kind: 'sub', attack: 0.05, release: 0.5, gain: 0.527 },
    harp: { kind: 'guitar', decay: 1.5, cutoff: 4200, gain: 0.817, pan: -0.25, reverb: 0.35, delay: 0.1 },
    flute: { kind: 'flute', index: 1.2, attack: 0.08, release: 0.3, gain: 0.527, pan: 0.1, reverb: 0.65, glide: 0.04 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1900, attack: 0.04, release: 0.2, gain: 0.29, pan: 0.2, reverb: 0.4, layer: 0.25 },
    pad: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 14, cutoff: 1200, attack: 1, release: 2.6, gain: 0.198, reverb: 0.6, layer: 0.25 },
    brass: { kind: 'brass', voices: 4, detune: 12, cutoff: 1700, attack: 0.05, release: 0.3, gain: 0.606, reverb: 0.5, layer: 0.45 },
    choir: { kind: 'choir', attack: 0.9, release: 2.4, gain: 0.237, reverb: 0.7, layer: 0.4 },
    timpani: { kind: 'tom', decay: 0.5, gain: 0.949, reverb: 0.4 },
    drum: { kind: 'kick', tone: 58, decay: 0.45, gain: 0.791, layer: 0.3 },
    anvil: { kind: 'bell', ratio: 1.41, index: 4, decay: 0.3, gain: 0.185, pan: 0.3, reverb: 0.5, layer: 0.45 },
    toll: { kind: 'bell', ratio: 2.4, index: 2.6, decay: 5, gain: 0.211, pan: 0.3, reverb: 0.85 },
    cymbal: { kind: 'crash', gain: 0.29, reverb: 0.6 },
  },
  sections: [
    {
      name: 'the ground',
      kind: 'intro',
      bars: 8,
      intensity: 0.15,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND, { octave: 2, gate: 1, vel: 0.42 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.38 }),
        toll: melody('1:48 5,:48', { octave: 4, vel: 0.46 }),
        harp: melody("-:12 | -:12 | -:12 | -:12 | -:12 | -:12 | -:12 | 5,:2 7,:2 2:2 5:2 7:2 2':2", { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'embers',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND, { octave: 2, gate: 1, vel: 0.44 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.4 }),
        organ: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        harp: riff('x.x.x.x.x.x.', [1, 3, 5, 8, 5, 3], { octave: 3, gate: 1.6, vel: 0.5 }),
        toll: melody('1:96', { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'the cage turns',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND, { octave: 2, gate: 1, vel: 0.48 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.44 }),
        organ: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        harp: riff('x.x.x.x.x.x.', [1, 3, 5, 8, 5, 3], { octave: 3, gate: 1.6, vel: 0.52 }),
        flute: melody(TUNE, { octave: 4, vel: 0.5 }),
        timpani: melody(DRUMS, { octave: 3, vel: 0.5 }),
      },
    },
    {
      name: 'stone rings',
      kind: 'build',
      bars: 8,
      intensity: 0.62,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND_STRIDING, { octave: 2, gate: 0.95, vel: 0.54 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.5 }),
        organ: stab('x...x...x...', { octave: 3, voicing: 'open', gate: 3.4, vel: 0.4 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.34 }),
        reed: melody(TUNE, { octave: 4, vel: 0.48 }),
        strings: riff('x.x.x.x.x.x.', [8, 7, 8, 5, 3, 5], { octave: 3, gate: 0.7, vel: 0.44, ramp: [0.6, 1] }),
        harp: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.6, vel: 0.52, ramp: [0.7, 1] }),
        timpani: melody(DRUMS_FULL, { octave: 3, vel: 0.56, ramp: [0.6, 1] }),
        drum: beat('x...........', { vel: 0.7, ramp: [0.6, 1] }),
      },
    },
    {
      name: 'the caged fire',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: CHORDS,
      parts: {
        cymbal: once({ dur: 6, vel: 0.6 }),
        toll: melody('1:96', { octave: 4, vel: 0.46 }),
        pedal: melody(GROUND_STRIDING, { octave: 2, gate: 0.95, vel: 0.62 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.56 }),
        organ: stab('X...x...x...', { octave: 3, voicing: 'open', gate: 3.4, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        brass: melody(TUNE, { octave: 4, vel: 0.56 }),
        strings: riff('x.x.x.x.x.x.', [8, 7, 8, 5, 3, 5], { octave: 3, gate: 0.7, vel: 0.46 }),
        harp: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.6, vel: 0.56 }),
        timpani: melody(DRUMS_FULL, { octave: 3, vel: 0.64 }),
        drum: beat('x...........', { vel: 0.8 }),
        anvil: melody('5:4 5:4 5:4', { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'ash',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND, { octave: 2, gate: 1, vel: 0.38 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.34 }),
        harp: riff('x...x...x...', [1, 5, 10], { octave: 3, gate: 3, vel: 0.5 }),
        flute: melody(TUNE, { octave: 4, vel: 0.5 }),
      },
    },
    {
      name: 'it does not sleep',
      kind: 'drop',
      bars: 8,
      intensity: 0.93,
      chords: CHORDS,
      parts: {
        cymbal: once({ dur: 6, vel: 0.6 }),
        toll: melody('1:48 5,:48', { octave: 4, vel: 0.46 }),
        pedal: melody(GROUND_STRIDING, { octave: 2, gate: 0.95, vel: 0.64 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.58 }),
        organ: stab('X...x...x...', { octave: 3, voicing: 'open', gate: 3.4, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.42 }),
        brass: melody(STRIDES, { octave: 4, vel: 0.58 }),
        reed: melody(STRIDES, { octave: 4, vel: 0.44 }),
        strings: riff('x.x.x.x.x.x.', [8, 10, 8, 5, 8, 5], { octave: 3, gate: 0.7, vel: 0.46 }),
        harp: arp({ rate: 1, octave: 3, span: 2, order: 'updown', vel: 0.5, gate: 1.4, accent: 0.2 }),
        timpani: melody(DRUMS_FULL, { octave: 3, vel: 0.68 }),
        drum: beat('x.......x...', { vel: 0.8 }),
        anvil: melody('5:4 5:4 5:2 5:2', { octave: 5, vel: 0.52 }),
      },
    },
    {
      name: 'banked for the night',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: CHORDS,
      parts: {
        pedal: melody(GROUND, { octave: 2, gate: 1, vel: 0.42 }),
        sub: melody(GROUND, { octave: 2, gate: 1, vel: 0.38 }),
        organ: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        harp: riff('x.x.x.x.x.x.', [1, 3, 5, 8, 5, 3], { octave: 3, gate: 1.6, vel: 0.48, ramp: [1, 0.5] }),
        toll: melody('1:48 5,:48', { octave: 4, vel: 0.42 }),
        timpani: beat('x...........', { vel: 0.4, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
