import { describe, expect, it } from 'vitest';
import { beat, composition } from '../sequencer/composition';
import { CompositionPlayer, FileTrackPlayer, type FileTrackMeta } from './tracks';

/** Just enough of an AudioContext for FileTrackPlayer's clock (no audio is produced). */
function fakeContext(): BaseAudioContext {
  const param = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} };
  const node = { gain: param, connect: () => node, disconnect() {} };
  const source = { buffer: null, loop: false, loopStart: 0, loopEnd: 0, connect: () => source, start() {}, stop() {} };
  return { createGain: () => node, createBufferSource: () => ({ ...source }) } as unknown as BaseAudioContext;
}

const buffer = (seconds: number): AudioBuffer => ({ duration: seconds }) as AudioBuffer;
const destination = {} as AudioNode;

/** An audio context that refuses negative times, as browsers do, and notes every value set at a time. */
function strictContext(): { ctx: BaseAudioContext; set: { value: number; at: number }[] } {
  const set: { value: number; at: number }[] = [];
  const check = (at = 0): void => {
    if (!(at >= 0)) throw new RangeError(`Time must be a finite non-negative number: ${at}`);
  };
  const param = () => ({
    value: 0,
    setValueAtTime(value: number, at: number) {
      check(at);
      set.push({ value, at });
    },
    linearRampToValueAtTime: (_: number, at: number) => check(at),
    exponentialRampToValueAtTime: (_: number, at: number) => check(at),
    setTargetAtTime: (_: number, at: number) => check(at),
  });
  const node = () => ({
    gain: param(),
    frequency: param(),
    Q: param(),
    detune: param(),
    pan: param(),
    delayTime: param(),
    playbackRate: param(),
    connect: (to: unknown) => to,
    disconnect() {},
    start: check,
    stop: check,
  });
  const makers = ['createGain', 'createConvolver', 'createStereoPanner', 'createDelay', 'createBiquadFilter', 'createChannelMerger', 'createOscillator', 'createBufferSource', 'createWaveShaper'];
  const ctx = {
    currentTime: 0,
    sampleRate: 3000,
    createBuffer: (_: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    ...Object.fromEntries(makers.map((name) => [name, node])),
  };
  return { ctx: ctx as unknown as BaseAudioContext, set };
}

describe('CompositionPlayer', () => {
  const drums = composition({
    id: 'drums',
    title: 'drums',
    bpm: 100,
    beatsPerBar: 4,
    key: 'D',
    scale: 'minor',
    swing: 0,
    instruments: { kick: { kind: 'kick' }, pad: { kind: 'pad', duck: 0.37 } },
    sections: [{ name: 'a', kind: 'drop', bars: 1, intensity: 0.9, chords: ['i'], parts: { kick: beat('x.......x.......') } }],
    loopFrom: 0,
  });

  it('dips the music with every kick, also with one that rounding puts just before time zero', () => {
    const { ctx, set } = strictContext();
    const p = new CompositionPlayer(ctx, drums, destination);
    // Where a render that begins six seconds before a section can end up, instead of at 0.
    p.start(-2.84217e-14);
    p.schedule(2);
    const dips = set.filter((s) => Math.abs(s.value - 0.63) < 1e-9).map((s) => s.at);
    expect(dips).toHaveLength(2);
    expect(dips[0]).toBe(0);
    expect(dips[1]).toBeCloseTo(1.2);
  });
});

describe('what the game plays into the music', () => {
  it('goes up with a section whose parts are raised', () => {
    const { ctx } = strictContext();
    const section = { kind: 'drop', bars: 1, intensity: 0.9, chords: ['I'], parts: {} } as const;
    const piece = composition({ id: 'raised', title: 'raised', bpm: 120, beatsPerBar: 4, key: 'D', scale: 'major', swing: 0, instruments: { bells: { kind: 'bell' } }, sections: [{ ...section, name: 'as written' }, { ...section, name: 'a tone higher', up: 2 }], loopFrom: 0 });
    const p = new CompositionPlayer(ctx, piece, destination);
    const heard: { inst: string; note: number }[] = [];
    p.onNote = (inst, _, note) => heard.push({ inst, note });
    p.start(0);
    // A bar lasts two seconds: one touch of each kind in either section.
    for (const at of [0.5, 2.5]) {
      p.stinger(at, 1);
      p.touch('clear', at, { lines: 4 });
    }
    for (const inst of ['stinger', 'touch']) {
      const notes = heard.filter((h) => h.inst === inst).map((h) => h.note);
      expect(notes.length % 2).toBe(0);
      const [first, second] = [notes.slice(0, notes.length / 2), notes.slice(notes.length / 2)];
      expect(first.length).toBeGreaterThan(2);
      expect(second).toEqual(first.map((n) => n + 2));
    }
  });
});

describe('FileTrackPlayer beat clock', () => {
  const bpm = 120; // 0.5 s per beat, 2 s per bar
  it('counts beats from the first downbeat', () => {
    const p = new FileTrackPlayer(fakeContext(), buffer(20), { title: 't', bpm, offset: 0.25 }, destination, 'x');
    p.start(10);
    expect(p.beatAt(10)).toBe(0);
    expect(p.beatAt(11.5)).toBeCloseTo(3);
    expect(p.audioTimeOfBeat(4)).toBeCloseTo(12);
  });

  it('wraps on the loop region from metadata', () => {
    const meta: FileTrackMeta = { title: 't', bpm, offset: 0.25, loop: { startBar: 1, endBar: 3 } };
    const p = new FileTrackPlayer(fakeContext(), buffer(20), meta, destination, 'x');
    p.start(0);
    // Loop = bars 1..3 = 2..6 s after the downbeat; 7 s is 1 s into the second pass → beat 6.
    expect(p.beatAt(5.9)).toBeCloseTo(11.8);
    expect(p.beatAt(7)).toBeCloseTo(6);
  });

  it('without loop metadata loops the music after the lead-in, not the whole file', () => {
    // 10.25 s file with a 0.25 s lead-in: the musical loop is 10 s (20 beats).
    const p = new FileTrackPlayer(fakeContext(), buffer(10.25), { title: 't', bpm, offset: 0.25 }, destination, 'x');
    p.start(0);
    expect(p.beatAt(9.5)).toBeCloseTo(19);
    expect(p.beatAt(11)).toBeCloseTo(2);
  });
});

describe('FileTrackPlayer stems', () => {
  /** Records every source start and gain target so sync and layering can be checked. */
  function recordingContext(): { ctx: BaseAudioContext; starts: { at: number; offset: number }[]; targets: number[] } {
    const starts: { at: number; offset: number }[] = [];
    const targets: number[] = [];
    const makeParam = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime(v: number) { targets.push(v); } });
    const ctx = {
      currentTime: 0,
      createGain: () => {
        const g = { gain: makeParam(), connect: () => g, disconnect() {} };
        return g;
      },
      createBufferSource: () => {
        const s = { buffer: null, loop: false, loopStart: 0, loopEnd: 0, connect: () => s, start: (at: number, offset: number) => starts.push({ at, offset }), stop() {} };
        return s;
      },
    } as unknown as BaseAudioContext;
    return { ctx, starts, targets };
  }

  it('starts every stem on the same instant and file position as the main mix', () => {
    const { ctx, starts } = recordingContext();
    const stems = [0.3, 0.6, 0.85].map((layer) => ({ buffer: buffer(20), layer, gain: 1 }));
    const p = new FileTrackPlayer(ctx, buffer(20), { title: 't', bpm: 120, offset: 0.4 }, destination, 'x', stems);
    p.start(3);
    expect(starts).toHaveLength(4);
    for (const s of starts) expect(s).toEqual({ at: 3, offset: 0.4 });
    p.pause(5);
    p.resume(6);
    const resumed = starts.slice(4);
    expect(resumed).toHaveLength(4);
    expect(new Set(resumed.map((s) => `${s.at}:${s.offset}`)).size).toBe(1);
  });

  it('fades stems in by intensity threshold', async () => {
    const { stemLevel } = await import('./tracks');
    expect(stemLevel(0.6, 0.3)).toBe(0);
    expect(stemLevel(0.6, 0.6)).toBeCloseTo(0.5);
    expect(stemLevel(0.6, 0.8)).toBe(1);
    const { ctx, targets } = recordingContext();
    const p = new FileTrackPlayer(ctx, buffer(20), { title: 't', bpm: 120 }, destination, 'x', [{ buffer: buffer(20), layer: 0.7, gain: 0.8 }]);
    p.setIntensity(0.2);
    p.setIntensity(0.95);
    expect(targets[0]).toBe(0);
    expect(targets[1]).toBeCloseTo(0.8);
  });
});
