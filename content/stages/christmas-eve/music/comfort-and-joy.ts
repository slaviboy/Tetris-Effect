import { arp, beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';
import { TIDINGS, later, slower, line, struck, sung, turnedBy, until } from '../carols';

/**
 * "Comfort and Joy": somebody sings "God Rest You Merry" into the valley, and the mountain sings it
 * back. The echo comes two bars later, 3.6 seconds there and back in air as cold as this: a wall of
 * rock some 590 metres away. The old tune can bear it: over its falling ground every bar of it goes
 * with the one two bars before, so that it is a canon that never has to end. At first the answer is
 * only an echo; then a horn has it; and in the end two choirs stand opposite each other, one on the
 * left and one on the right, and neither can tell which of them began.
 *
 * The tune: English, 18th century or older. This setting was made for Prismfall.
 */

/** Bars between a voice and its answer. */
export const APART = 2;
/** The answer as it stands when a verse begins anew: it still has the last two bars of the one before. */
const ANSWER = turnedBy(TIDINGS, -APART);

const GROUND = ['i', 'VII', 'VI', 'v', 'i', 'VII', 'VI', 'v', 'iv', 'III', 'VI', 'VII', 'III', 'i', 'VI', 'VII', 'III', 'i', 'VI', 'VII'];

/** Frame drum and tabor of the waits, the bands that played through the towns at Christmas. */
const DUM = 'x.....x.x.......';
const DUM_FULL = 'x..x..x.x...x.x.';
const TABOR = 'x..xx.x.x..xx.xx';

const JOY = '3:2 2:2 1:4 3:2 2:2 1:4 | 4:2 3:2 2:4 4:2 3:2 2:4 | 5:2 4:2 3:4 5:2 4:2 3:4 | 6:2 5:2 4:4 7:2 6:2 5:4';
const JOY_BACK = '-:4 3:2 2:2 1:4 3:2 2:2 | 1:4 4:2 3:2 2:4 4:2 3:2 | 2:4 5:2 4:2 3:4 5:2 4:2 | 3:4 6:2 5:2 4:4 7:2 6:2';

export default composition({
  id: 'christmas-eve-comfort-and-joy',
  title: 'Comfort and Joy',
  bpm: 132,
  beatsPerBar: 4,
  key: 'D',
  scale: 'minor',
  swing: 0,
  space: { decay: 4.6, wet: 0.4, damping: 0.45 },
  stinger: 'box',
  instruments: {
    pipe: { kind: 'flute', index: 1.6, attack: 0.05, release: 0.2, glide: 0.02, gain: 0.6, pan: -0.3, reverb: 0.45 },
    echo: { kind: 'flute', index: 1, cutoff: 1900, attack: 0.09, release: 0.4, gain: 0.44, pan: 0.62, reverb: 1 },
    fiddle: { kind: 'strings', wave: 'sawtooth', voices: 3, detune: 8, cutoff: 2500, attack: 0.05, release: 0.22, gain: 0.52, pan: -0.36, reverb: 0.4 },
    answer: { kind: 'brass', voices: 3, detune: 7, cutoff: 1150, resonance: 0.8, attack: 0.06, release: 0.3, sustain: 0.85, gain: 0.46, pan: 0.5, reverb: 0.7 },
    hornsLeft: { kind: 'brass', voices: 3, detune: 8, cutoff: 1700, resonance: 0.9, attack: 0.04, release: 0.24, sustain: 0.85, gain: 0.46, pan: -0.52, reverb: 0.5 },
    hornsRight: { kind: 'brass', voices: 3, detune: 8, cutoff: 1700, resonance: 0.9, attack: 0.04, release: 0.24, sustain: 0.85, gain: 0.46, pan: 0.52, reverb: 0.5 },
    choir: { kind: 'choir', attack: 0.12, release: 0.5, gain: 0.34, pan: 0.36, reverb: 0.8 },
    voices: { kind: 'choir', attack: 0.7, release: 1.6, gain: 0.26, reverb: 0.9 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 11, cutoff: 1300, attack: 0.3, release: 0.9, gain: 0.36, pan: 0.1, reverb: 0.55 },
    drone: { kind: 'organ', voices: 3, cutoff: 620, attack: 0.6, release: 1.2, gain: 0.4, reverb: 0.3 },
    lute: { kind: 'guitar', decay: 0.6, cutoff: 2900, gain: 0.46, pan: 0.26, reverb: 0.3, delay: 0.06 },
    cembalo: { kind: 'pluck', wave: 'sawtooth', cutoff: 2600, envAmount: 1.6, resonance: 1.2, decay: 0.2, sustain: 0.05, gain: 0.26, pan: -0.14, reverb: 0.35 },
    box: { kind: 'bell', ratio: 4, index: 0.75, decay: 1.6, gain: 0.46, pan: 0.16, reverb: 0.6, delay: 0.24 },
    great: { kind: 'bell', ratio: 2.76, index: 1.6, decay: 5, gain: 0.36, pan: -0.1, reverb: 0.95 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 380, envAmount: 1.5, decay: 0.26, gain: 0.5, reverb: 0.1 },
    kick: { kind: 'kick', tone: 78, decay: 0.3, gain: 0.62 },
    dum: { kind: 'tom', tone: 84, decay: 0.34, gain: 0.8, pan: 0.06, reverb: 0.35 },
    tabor: { kind: 'snare', tone: 180, decay: 0.12, gain: 0.26, pan: 0.14, reverb: 0.3 },
    tek: { kind: 'perc', gain: 0.24, pan: -0.24, reverb: 0.25 },
    jingles: { kind: 'shaker', tone: 8200, decay: 0.07, gain: 0.5, pan: 0.3, reverb: 0.2 },
    crash: { kind: 'crash', tone: 4600, decay: 2.2, gain: 0.22, reverb: 0.6 },
    riser: { kind: 'riser', gain: 0.32, reverb: 0.6 },
    fall: { kind: 'impact', gain: 0.4, reverb: 0.75 },
  },
  sections: [
    {
      name: 'a call',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: ['III', 'i', 'III', 'i', 'VI', 'VII', 'VI', 'VII'],
      parts: {
        // Two short calls, to hear whether anybody is there.
        pipe: sung(['5:4 4:4 3:4 2:4', '1:12 -:4', '-:16', '-:16', '1:8 3:2 2:2 1:4', '4:12 -:4', '-:16', '-:12 1:4'], { octave: 4, vel: 0.62 }),
        echo: later(APART, sung(['5:4 4:4 3:4 2:4', '1:12 -:4', '-:16', '-:16', '1:8 3:2 2:2 1:4', '4:12 -:4'], { octave: 4, vel: 0.52 })),
        drone: [melody('1:128', { octave: 2, gate: 1, vel: 0.5 }), melody('5:128', { octave: 2, gate: 1, vel: 0.4 })],
        dum: beat('x...............|........x.......', { vel: 0.5 }),
        jingles: beat('........x.......', { vel: 0.4 }),
      },
    },
    {
      name: 'one voice',
      kind: 'verse',
      bars: 20,
      intensity: 0.38,
      chords: GROUND,
      parts: {
        pipe: sung(TIDINGS, { octave: 4, vel: 0.68, gate: 0.92 }),
        echo: later(APART, sung(TIDINGS, { octave: 4, vel: 0.5, gate: 0.9 })),
        drone: [melody('1:160', { octave: 2, gate: 1, vel: 0.44 }), melody('5:160', { octave: 2, gate: 1, vel: 0.34 })],
        lute: later(8, riff('x...x.x.x...x.x.', [1, 5, 8, 3, 5, 8], { octave: 3, gate: 0.9, vel: 0.46 })),
        strings: later(8, hold({ octave: 3, voicing: 'open', vel: 0.36 })),
        dum: beat(DUM, { vel: 0.62 }),
        tek: struck(76, beat('....x.......x.x.', { vel: 0.5, prob: 0.85 })),
        jingles: later(8, beat('....x.......x...', { vel: 0.5 })),
      },
    },
    {
      name: 'the mountain answers',
      kind: 'verse',
      bars: 20,
      intensity: 0.56,
      chords: GROUND,
      parts: {
        fiddle: sung(TIDINGS, { octave: 4, vel: 0.66, gate: 0.94 }),
        pipe: sung(TIDINGS, { octave: 5, vel: 0.4, gate: 0.9 }),
        answer: sung(ANSWER, { octave: 4, vel: 0.56, gate: 0.92 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        lute: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 5, 3, 5, 8, 5], { octave: 3, gate: 0.9, vel: 0.46 }),
        bass: riff('x.....x.x...x...', [1, 1, 5, 3], { octave: 2, gate: 0.85, vel: 0.62 }),
        dum: beat(DUM, { vel: 0.72, fillLastBar: DUM_FULL }),
        tabor: beat('x..xx...x..xx...', { vel: 0.56 }),
        tek: struck(76, beat('....x.......x.x.', { vel: 0.56 })),
        jingles: beat('..x.x.x...x.x.x.', { vel: 0.56 }),
      },
    },
    {
      name: 'comfort, and joy',
      kind: 'build',
      bars: 4,
      intensity: 0.72,
      chords: ['VI', 'VII', 'i', 'VII'],
      parts: {
        hornsLeft: melody(JOY, { octave: 4, vel: 0.6, gate: 0.86, ramp: [0.75, 1] }),
        hornsRight: melody(JOY_BACK, { octave: 4, vel: 0.56, gate: 0.86, ramp: [0.75, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.5 }),
        cembalo: arp({ rate: 1, octave: 4, span: 2, order: 'up', vel: 0.42, ramp: [0.6, 1] }),
        bass: riff('x.x.x.x.x.x.x.x.', [1], { octave: 2, gate: 0.7, vel: 0.62, ramp: [0.7, 1] }),
        kick: beat('x...x...x...x...', { vel: 0.7, ramp: [0.6, 1] }),
        dum: beat('x.x.x.x.x.x.x.x.', { vel: 0.7, ramp: [0.6, 1] }),
        tabor: beat('x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.|xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx', { vel: 0.8, ramp: [0.35, 1] }),
        jingles: beat('x.x.x.x.x.x.x.x.', { vel: 0.6, ramp: [0.5, 1] }),
        riser: once({ step: 0, dur: 64, vel: 0.8 }),
      },
    },
    {
      name: 'two choirs',
      kind: 'drop',
      bars: 20,
      intensity: 0.92,
      chords: GROUND,
      parts: {
        hornsLeft: sung(TIDINGS, { octave: 4, vel: 0.74, gate: 0.92 }),
        fiddle: sung(TIDINGS, { octave: 5, vel: 0.5, gate: 0.94 }),
        hornsRight: later(APART, sung(TIDINGS, { octave: 4, vel: 0.7, gate: 0.92 })),
        choir: later(APART, sung(TIDINGS, { octave: 4, vel: 0.62, gate: 0.94 })),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.48 }),
        lute: stab('..x...x...x...x.', { octave: 3, voicing: 'open', gate: 1.4, vel: 0.52 }),
        bass: riff('x..x..x.x..x..x.', [1, 1, 5, 8, 5, 3], { octave: 2, gate: 0.8, vel: 0.74 }),
        kick: beat('x.....x.x.......', { vel: 0.86, fillLastBar: 'x.....x.x...x.x.' }),
        dum: beat(DUM_FULL, { vel: 0.72 }),
        tabor: beat(TABOR, { vel: 0.72, fillLastBar: 'x..xx.x.xxxxxxxx' }),
        tek: struck(76, beat('....x.......x.x.', { vel: 0.6 })),
        jingles: beat('x.x.x.x.x.x.x.x.', { vel: 0.62 }),
        great: melody('1:128 | 4,:64 | 1:128', { octave: 3, vel: 0.56 }),
        crash: [once({ step: 0, dur: 16, vel: 0.7 }), once({ step: 128, dur: 16, vel: 0.5 })],
        fall: once({ step: 0, dur: 16, vel: 0.8 }),
      },
    },
    {
      name: 'snow between them',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['iv', 'III', 'VII', 'III', 'VI', 'VII', 'iv', 'VII'],
      parts: {
        // "To save us all": the middle of the tune at half its pace.
        box: melody(slower(line(TIDINGS.slice(8, 12)), 2), { octave: 4, vel: 0.62 }),
        voices: hold({ octave: 4, voicing: 'close', vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        great: melody('4,:128', { octave: 3, vel: 0.44 }),
        dum: beat('x...............|................', { vel: 0.44 }),
        jingles: beat('................|........x...o...', { vel: 0.4 }),
      },
    },
    {
      name: 'they begin again',
      kind: 'build',
      bars: 4,
      intensity: 0.78,
      chords: ['iv', 'VI', 'VII', 'v'],
      parts: {
        hornsLeft: melody('4:2 3:2 2:4 4:2 3:2 2:4 | 6:2 5:2 4:4 6:2 5:2 4:4 | 7:2 6:2 5:4 7:2 6:2 5:4 | 2\':2 1\':2 7:4 2\':2 1\':2 7:4', { octave: 4, vel: 0.62, gate: 0.86, ramp: [0.75, 1] }),
        hornsRight: melody('-:4 4:2 3:2 2:4 4:2 3:2 | 2:4 6:2 5:2 4:4 6:2 5:2 | 4:4 7:2 6:2 5:4 7:2 6:2 | 5:4 2\':2 1\':2 7:4 2\':2 1\':2', { octave: 4, vel: 0.58, gate: 0.86, ramp: [0.75, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.52 }),
        cembalo: arp({ rate: 1, octave: 4, span: 2, order: 'updown', vel: 0.44, ramp: [0.6, 1] }),
        bass: riff('x.x.x.x.x.x.x.x.', [1], { octave: 2, gate: 0.7, vel: 0.66, ramp: [0.7, 1] }),
        kick: beat('x...x...x...x...', { vel: 0.74, ramp: [0.6, 1] }),
        dum: beat('x.x.x.x.x.x.x.x.', { vel: 0.72, ramp: [0.6, 1] }),
        tabor: beat('x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.|xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx', { vel: 0.84, ramp: [0.35, 1] }),
        jingles: beat('x.x.x.x.x.x.x.x.', { vel: 0.64, ramp: [0.5, 1] }),
        riser: once({ step: 0, dur: 64, vel: 0.85 }),
      },
    },
    {
      name: 'comfort and joy',
      kind: 'drop',
      bars: 20,
      intensity: 1,
      chords: GROUND,
      parts: {
        hornsLeft: sung(TIDINGS, { octave: 4, vel: 0.78, gate: 0.92 }),
        fiddle: sung(TIDINGS, { octave: 5, vel: 0.56, gate: 0.94 }),
        hornsRight: later(APART, sung(TIDINGS, { octave: 4, vel: 0.74, gate: 0.92 })),
        choir: later(APART, sung(TIDINGS, { octave: 4, vel: 0.66, gate: 0.94 })),
        pipe: later(APART, sung(TIDINGS, { octave: 5, vel: 0.46, gate: 0.9 })),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.5 }),
        cembalo: arp({ rate: 1, octave: 5, span: 1, order: 'updown', vel: 0.44 }),
        lute: stab('..x...x...x...x.', { octave: 3, voicing: 'open', gate: 1.4, vel: 0.54 }),
        bass: riff('x..x..x.x..x..x.', [1, 1, 5, 8, 5, 3], { octave: 2, gate: 0.8, vel: 0.8 }),
        kick: beat('x...x.x.x...x...', { vel: 0.9, fillLastBar: 'x.....x.x.......' }),
        dum: beat(DUM_FULL, { vel: 0.76 }),
        tabor: beat(TABOR, { vel: 0.78, fillLastBar: 'x..xx.x.x.......' }),
        tek: struck(76, beat('....x.......x.x.', { vel: 0.62 })),
        jingles: beat('xoxoxoxoxoxoxoxo', { vel: 0.64 }),
        great: melody('1:64 | 1:64 | 4,:64 | 6,:64 | 1:64', { octave: 3, vel: 0.62 }),
        crash: [once({ step: 0, dur: 16, vel: 0.8 }), once({ step: 128, dur: 16, vel: 0.6 }), once({ step: 256, dur: 16, vel: 0.5 })],
        fall: [once({ step: 0, dur: 16, vel: 0.9 }), once({ step: 256, dur: 16, vel: 0.6 })],
      },
    },
    {
      name: 'an echo',
      kind: 'outro',
      bars: 8,
      intensity: 0.2,
      chords: ['III', 'v', 'i', 'v', 'i', 'VI', 'VII', 'v'],
      parts: {
        pipe: sung([...TIDINGS.slice(16, 19), '-:16', '-:16', '-:16', '-:16', '-:12 1:4'], { octave: 4, vel: 0.6 }),
        echo: later(APART, sung([...TIDINGS.slice(16, 19), '-:16', '-:16', '-:16'], { octave: 4, vel: 0.46 })),
        voices: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        drone: [melody('1:80', { octave: 2, gate: 1, vel: 0.44, bars: 5 }), melody('5:80', { octave: 2, gate: 1, vel: 0.34, bars: 5 })],
        box: later(5, until(2, melody('6:4 4:4 5:4 6:4 | 7:4 5:4 4:4 2:4', { octave: 4, vel: 0.46 }))),
        dum: beat('x...............|........x.......', { vel: 0.5 }),
        jingles: beat('........x.......', { vel: 0.4 }),
      },
    },
  ],
  loopFrom: 1,
});
