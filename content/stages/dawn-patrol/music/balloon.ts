import { beat, composition, hold, melody, once, riff } from '@game/sdk';
import { CHORUS, CHORUS_CHORDS, FLOATING, UPBEAT, VERSE, VERSE_CHORDS, line, raised, slower, sung } from '../songs';

/**
 * "Up in a Balloon": the song all London sang in 1868, words and music by G. W. Hunt, tune and harmonies as they were
 * printed; the setting is this level's own. A music box remembers it first. Then a small band plays it, tuba, organ and
 * a clarinet of a flute, as they would have on the lawn while the balloon was filled; and "up in a balloon" it goes.
 */

const TALE = line(VERSE);
const SONG = line(CHORUS);
const ABOVE = line(FLOATING);
/** "All among the little stars": the middle of the chorus, half as fast. */
const STARS = slower(line(CHORUS.slice(4, 8)), 2);
const STARS_AGAIN = slower(line(CHORUS.slice(0, 4)), 2);
/** Two to a bar: the bass, and the band after it. */
const OOM = 'x.....x.....';
const PAH = '..x.x...x.x.';

export default composition({
  id: 'dawn-patrol-up-in-a-balloon',
  title: 'Up in a Balloon',
  bpm: 124,
  beatsPerBar: 3,
  key: 'Bb',
  scale: 'major',
  swing: 0,
  space: { decay: 2.8, wet: 0.28, damping: 0.46 },
  stinger: 'box',
  instruments: {
    box: { kind: 'bell', ratio: 4, index: 0.6, decay: 1.6, gain: 0.43, pan: 0.12, reverb: 0.45 },
    flute: { kind: 'flute', gain: 0.65, pan: 0.16, reverb: 0.42 },
    organ: { kind: 'organ', voices: 3, cutoff: 2300, attack: 0.03, release: 0.16, gain: 0.38, pan: -0.24, reverb: 0.3 },
    guitar: { kind: 'guitar', decay: 0.6, cutoff: 2900, gain: 0.62, pan: 0.32, reverb: 0.28 },
    cornet: { kind: 'brass', attack: 0.03, release: 0.16, cutoff: 3000, gain: 0.55, pan: 0.06, reverb: 0.4 },
    tuba: { kind: 'brass', attack: 0.03, release: 0.2, cutoff: 700, gain: 0.78, pan: -0.1, reverb: 0.3 },
    strings: { kind: 'strings', attack: 0.3, release: 1.1, cutoff: 3200, gain: 0.62, reverb: 0.5 },
    voices: { kind: 'choir', attack: 0.16, release: 0.9, gain: 0.58, reverb: 0.62 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2.4, cutoff: 1100, detune: 8, gain: 0.45, reverb: 0.6 },
    drum: { kind: 'kick', tone: 96, decay: 0.3, gain: 0.83 },
    snare: { kind: 'snare', tone: 210, decay: 0.12, gain: 0.33, pan: 0.08, reverb: 0.34 },
    tamb: { kind: 'shaker', tone: 7200, decay: 0.06, gain: 0.3, pan: -0.32, layer: 0.4 },
    triangle: { kind: 'bell', ratio: 5.4, index: 0.5, decay: 0.9, gain: 0.12, pan: 0.4, reverb: 0.5, layer: 0.5 },
    burner: { kind: 'riser', gain: 0.19, reverb: 0.4 },
    cymbal: { kind: 'crash', tone: 5000, decay: 2, gain: 0.25, reverb: 0.5 },
  },
  sections: [
    {
      name: 'the music box',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: CHORUS_CHORDS.slice(0, 8),
      parts: {
        box: sung(line(CHORUS.slice(0, 8)), { octave: 5, vel: 0.56, gate: 1.4 }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.32, every: 2 }),
      },
    },
    {
      name: 'to visit the moon',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: VERSE_CHORDS,
      parts: {
        flute: sung(TALE, { octave: 5, vel: 0.54, gate: 0.84 }),
        guitar: riff(PAH, [3, 5], { octave: 3, gate: 1.2, vel: 0.5 }),
        tuba: riff(OOM, [1, 5], { octave: 2, gate: 0.62, vel: 0.5 }),
        organ: hold({ octave: 3, voicing: 'close', vel: 0.24 }),
        tamb: beat('......x.....', { vel: 0.5 }),
        box: melody(`${Array.from({ length: 7 }, () => '-:12').join(' | ')} | -:10 ${UPBEAT.replace(',', "'")}`, { octave: 5, vel: 0.3 }),
      },
    },
    {
      name: 'up in a balloon',
      kind: 'verse',
      bars: 16,
      intensity: 0.56,
      chords: CHORUS_CHORDS,
      parts: {
        cornet: sung(SONG, { octave: 4, vel: 0.56, gate: 0.82 }),
        flute: sung(SONG, { octave: 5, vel: 0.42, gate: 0.82 }),
        guitar: riff(PAH, [3, 5, 8, 5], { octave: 3, gate: 1.1, vel: 0.54 }),
        organ: riff('..x.x...x.x.', [5, 8], { octave: 3, gate: 0.8, vel: 0.36 }),
        tuba: riff(OOM, [1, 5], { octave: 2, gate: 0.6, vel: 0.6 }),
        drum: beat('x.....o.....', { vel: 0.7 }),
        snare: beat('..o.o...o.o.', { vel: 0.5 }),
        tamb: beat('......x.....', { vel: 0.6 }),
      },
    },
    {
      name: 'higher and higher',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: VERSE_CHORDS.slice(8, 16),
      parts: {
        cornet: sung(line(VERSE.slice(8, 16)), { octave: 4, vel: 0.54, gate: 0.8, ramp: [0.75, 1.1] }),
        flute: sung(line(VERSE.slice(8, 16)), { octave: 5, vel: 0.46, gate: 0.8, ramp: [0.75, 1.1] }),
        strings: hold({ octave: 4, voicing: 'open', vel: 0.44 }),
        guitar: riff('x.x.x.x.x.x.', [1, 3, 5, 8, 5, 3], { octave: 3, gate: 1, vel: 0.5, ramp: [0.7, 1.15] }),
        tuba: riff('x.....x...x.', [1, 5, 5], { octave: 2, gate: 0.6, vel: 0.62 }),
        drum: beat('x.....x.....', { vel: 0.8, ramp: [0.7, 1.1] }),
        snare: beat('............|............|............|............|x...x...x...|x...x...x...|x.x.x.x.x.x.|xxxxxxxxxxxx', { vel: 0.6 }),
        tamb: beat('x...x.x...x.', { vel: 0.5, ramp: [0.5, 1.15] }),
        burner: once({ step: 48, dur: 48, vel: 0.6 }),
      },
    },
    {
      name: 'the whole band',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: CHORUS_CHORDS,
      parts: {
        cornet: sung(SONG, { octave: 4, vel: 0.7, gate: 0.84 }),
        flute: sung(SONG, { octave: 5, vel: 0.5, gate: 0.84 }),
        voices: melody(ABOVE, { octave: 4, vel: 0.48, gate: 0.97 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        guitar: riff('x.x.x.x.x.x.', [1, 5, 8, 5, 10, 8], { octave: 3, gate: 1, vel: 0.54 }),
        organ: riff(PAH, [5, 8, 10, 8], { octave: 3, gate: 0.8, vel: 0.44 }),
        tuba: riff('x.....x...x.', [1, 5, 3], { octave: 2, gate: 0.6, vel: 0.7 }),
        drum: beat('x.....x.....', { vel: 0.95 }),
        snare: beat('..x.x...x.x.', { vel: 0.62, fillLastBar: '..x.x.x.xxxx' }),
        tamb: beat('x...x.x...x.', { vel: 0.62 }),
        triangle: beat('x.....x.....', { vel: 0.5 }),
        cymbal: once({ vel: 0.6, dur: 12 }),
      },
    },
    {
      name: 'all among the little stars',
      kind: 'break',
      bars: 16,
      intensity: 0.22,
      chords: ['V7', 'V7', 'V7', 'V7', 'I', 'I', 'V', 'V', 'I', 'I', 'I', 'I', 'ii', 'ii', 'ii', 'ii'],
      parts: {
        box: sung(`${STARS} | ${STARS_AGAIN}`, { octave: 5, vel: 0.48, gate: 1.3 }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        voices: hold({ octave: 3, voicing: 'open', vel: 0.2 }),
        guitar: riff('x.....x.....', [1, 5, 8, 10], { octave: 3, gate: 1.7, vel: 0.4 }),
      },
    },
    {
      name: 'over the spire',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: VERSE_CHORDS.slice(8, 16),
      parts: {
        flute: sung(line(VERSE.slice(8, 16)), { octave: 5, vel: 0.5, gate: 0.8, ramp: [0.75, 1.1] }),
        cornet: sung(line(VERSE.slice(8, 16)), { octave: 4, vel: 0.5, gate: 0.8, ramp: [0.6, 1.1] }),
        strings: hold({ octave: 4, voicing: 'open', vel: 0.46 }),
        guitar: riff('x.x.x.x.x.x.', [1, 3, 5, 8, 5, 3], { octave: 3, gate: 1, vel: 0.52, ramp: [0.7, 1.15] }),
        tuba: riff('x.....x...x.', [1, 5, 5], { octave: 2, gate: 0.6, vel: 0.64 }),
        drum: beat('x.....x.....', { vel: 0.84, ramp: [0.7, 1.1] }),
        snare: beat('............|............|............|............|x...x...x...|x...x...x...|x.x.x.x.x.x.|xxxxxxxxxxxx', { vel: 0.64 }),
        tamb: beat('x.x.x.x.x.x.', { vel: 0.48, ramp: [0.5, 1.2] }),
        burner: once({ step: 48, dur: 48, vel: 0.64 }),
      },
    },
    {
      // A tone higher, twice: the second time everyone on the lawn sings along.
      name: 'jolly to be up in a balloon',
      kind: 'drop',
      bars: 32,
      intensity: 0.96,
      up: 2,
      chords: CHORUS_CHORDS,
      parts: {
        cornet: raised(2, sung(SONG, { octave: 4, vel: 0.74, gate: 0.84 })),
        flute: raised(2, sung(SONG, { octave: 5, vel: 0.52, gate: 0.84 })),
        voices: [raised(2, melody(ABOVE, { octave: 4, vel: 0.44, gate: 0.97 })), raised(2, sung(`${line(CHORUS.map(() => '-:12'))} | ${SONG}`, { octave: 4, vel: 0.6, gate: 0.92 }))],
        strings: raised(2, melody(ABOVE, { octave: 5, vel: 0.36, gate: 0.97 })),
        box: raised(2, sung(`${line(CHORUS.map(() => '-:12'))} | ${SONG}`, { octave: 6, vel: 0.34, gate: 1.2 })),
        guitar: raised(2, riff('x.x.x.x.x.x.', [1, 5, 8, 5, 10, 8], { octave: 3, gate: 1, vel: 0.56 })),
        organ: raised(2, riff(PAH, [5, 8, 10, 8], { octave: 3, gate: 0.8, vel: 0.48 })),
        tuba: raised(2, riff('x.....x...x.', [1, 5, 3], { octave: 2, gate: 0.6, vel: 0.74 })),
        drum: beat('x.....x.....', { vel: 1 }),
        snare: beat('..x.x...x.x.', { vel: 0.66, fillLastBar: 'x.x.x.x.xxxx' }),
        tamb: beat('x.x.x.x.x.x.', { vel: 0.6 }),
        triangle: beat('x.....x.....', { vel: 0.55 }),
        cymbal: beat(`x...........${'............'.repeat(15)}`, { vel: 0.62 }),
      },
    },
    {
      name: 'sailing round the moon',
      kind: 'outro',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'V', 'I', 'I', 'IV', 'I', 'V7', 'I'],
      parts: {
        box: sung(line(['1:4 7,:2 1:4 3:2', '5,:6 5,:4 -:2', '-:12', '-:12', ...CHORUS.slice(12, 16)]), { octave: 5, vel: 0.5, gate: 1.4, ramp: [1, 0.7] }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        guitar: riff('x.....x.....', [1, 5, 8, 10], { octave: 3, gate: 1.7, vel: 0.42, ramp: [1, 0.6] }),
      },
    },
  ],
  loopFrom: 0,
});
