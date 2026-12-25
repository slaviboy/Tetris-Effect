import { describe, expect, test } from 'vitest';
import track, { SPEED, TUNE, gustAt, voice, written } from './music/main';

type Events = readonly { step: number; note: number; dur: number; vel: number }[];
const play = (speed: number, tie = false): Events => voice({ speed, tie, octave: 4, vel: 0.5 })({ inst: 'x', bars: 12, beatsPerBar: 7, key: 'B', scale: 'phrygian', chords: [], rand: () => 0.5 } as never) as Events;

describe('the tune of Four Winds', () => {
  test('every second note of it is the tune again', () => {
    TUNE.forEach((note, i) => expect(TUNE[(2 * i) % TUNE.length]).toBe(note));
  });

  test('whenever a slower voice strikes, every faster one strikes the same note', () => {
    const speeds = Object.values(SPEED).sort((a, b) => b - a);
    const voices = speeds.map((s) => new Map(play(s).map((e) => [e.step, e.note])));
    for (let slow = 0; slow < voices.length - 1; slow++)
      for (const [step, note] of voices[slow]!) for (const fast of voices.slice(slow + 1)) expect(fast.get(step), `step ${step}`).toBe(note);
  });

  test('each voice has the whole tune an even number of times in the twelve bars of a storm', () => {
    for (const s of Object.values(SPEED)) expect((12 * 28) / s / TUNE.length % 1).toBe(0);
    expect(play(SPEED.horizon)).toHaveLength(21);
    // Held notes sound as long as the two they stand for.
    expect(play(SPEED.dunes, true).reduce((n, e) => n + Math.round(e.dur / 0.96), 0)).toBe(12 * 28);
  });

  test('degrees below and above the scale are written with their octave', () => {
    expect([-1, 0, 1, 7, 8, 15].map(written)).toEqual(['6,', '7,', '1', '7', "1'", "1''"]);
  });
});

test('a gust reaches the players from the right to the left, rises quickly and dies slowly', () => {
  const gust = [[2, 4, 1]] as const;
  const peak = (left: number): number => {
    const all = Array.from({ length: 200 }, (_, i) => gustAt(gust, i, left));
    expect(Math.max(...all)).toBeCloseTo(1, 1);
    return all.indexOf(Math.max(...all));
  };
  expect(peak(0)).toBeLessThan(peak(0.5));
  expect(peak(0.5)).toBeLessThan(peak(1));
  expect(gustAt(gust, 2 * 28 - 1, 0)).toBe(0);
  expect(gustAt(gust, 6 * 28 + 1, 0)).toBe(0);
});

test('the storm in the music rises, is over the board twice, and lets go', () => {
  const kinds = track.sections.map((s) => s.kind);
  expect(kinds).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'build', 'drop', 'outro']);
  const loud = track.sections.map((s) => s.intensity);
  expect(Math.max(...loud)).toBe(loud[7]);
  expect(loud[8]).toBeLessThan(0.3);
  const seconds = (track.sections.reduce((n, s) => n + s.bars, 0) * 7 * 60) / track.bpm;
  expect(seconds).toBeGreaterThan(150);
  expect(seconds).toBeLessThan(290);
});
