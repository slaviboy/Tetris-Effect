import { describe, expect, it } from 'vitest';
import type { StageGameEvent } from '../../../sdk/types';
import { NEUTRAL_LEVELS } from './intensity';
import { createMusicDrive } from './musicDirector';
import { PLAY_KICK, decayKick, kickOf, kickScale, liftDrive } from './playKick';

const clear = (lines: number, extra: Partial<Extract<StageGameEvent, { kind: 'clear' }>> = {}): StageGameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear: false, combo: 0, backToBack: false, ...extra });

describe('play kick: the player lifts the world', () => {
  it('grows with the clear, and a lock or a drop is only a nudge', () => {
    const single = kickOf(clear(1));
    const quad = kickOf(clear(4));
    expect(quad).toBeGreaterThan(single * 1.8);
    expect(kickOf(clear(4, { perfectClear: true }))).toBeGreaterThan(quad);
    expect(kickOf({ kind: 'lock', column: 5 })).toBeLessThan(single / 5);
    expect(kickOf({ kind: 'hardDrop', rows: 18, column: 5 })).toBeLessThan(single / 2);
    expect(kickOf({ kind: 'hardDrop', rows: 18, column: 5 })).toBeGreaterThan(kickOf({ kind: 'hardDrop', rows: 2, column: 5 }));
    expect(kickOf({ kind: 'move', dx: 1, column: 5 })).toBe(0);
  });

  it('is gone in a few seconds', () => {
    expect(decayKick(1, PLAY_KICK.decay)).toBeCloseTo(Math.exp(-1));
    expect(decayKick(1, 6)).toBe(0);
    expect(decayKick(0.5, 0)).toBe(0.5);
  });

  it('lifts what the music was doing and never past full; calm recedes', () => {
    const drive = { ...createMusicDrive(), intensity: 0.3, motion: 0.2, detail: 0.9, calm: 0.8, beat: 0.4, phrase: 0.6 };
    const out = liftDrive(drive, 0.8, createMusicDrive());
    expect(out.intensity).toBeGreaterThan(0.6);
    expect(out.motion).toBeGreaterThan(0.6);
    expect(out.detail).toBe(1);
    expect(out.calm).toBeLessThan(0.2);
    // The beat grid and the phrase are the music's own: untouched.
    expect(out.beat).toBe(0.4);
    expect(out.phrase).toBe(0.6);
    // Nothing to lift: the drive passes through.
    expect(liftDrive(drive, 0, createMusicDrive())).toEqual(drive);
  });

  it('follows the world-events level and the comfort settings', () => {
    const base = kickScale(NEUTRAL_LEVELS, { flashReduction: false, reducedMotion: false });
    expect(base).toBe(1);
    expect(kickScale({ ...NEUTRAL_LEVELS, events: 0 }, { flashReduction: false, reducedMotion: false })).toBe(0);
    expect(kickScale(NEUTRAL_LEVELS, { flashReduction: true, reducedMotion: false })).toBe(0.5);
    expect(kickScale(NEUTRAL_LEVELS, { flashReduction: false, reducedMotion: true })).toBeCloseTo(0.6);
    expect(kickScale({ ...NEUTRAL_LEVELS, events: 9 }, { flashReduction: false, reducedMotion: false })).toBe(1.5);
  });
});
