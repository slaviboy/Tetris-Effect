import { describe, expect, it } from 'vitest';
import { seeded, type PartGenerator } from '@game/sdk';
import lineNine from './music/line-nine';
import main from './music/main';
import umbrella from './music/umbrella';
import { SIGH, geiger, left, written, type Note } from './songs';
import stage from './stage.json';

const long = (notes: readonly Note[]): number => notes.reduce((a, [, n]) => a + n, 0);
const parts = (p: PartGenerator | readonly PartGenerator[]): readonly PartGenerator[] => (typeof p === 'function' ? [p] : p);
const context = (bars: number, beatsPerBar: number, seed = 7): never => ({ inst: 'x', bars, beatsPerBar, key: 'A', scale: 'harmonicMinor', chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'i' })), rand: seeded(seed) }) as never;

describe('the melody with a half-life', () => {
  it('loses half of its notes each time and keeps its length', () => {
    const counts = [0, 1, 2, 3, 4].map((n) => left(SIGH, n).length);
    expect(counts).toEqual([16, 8, 4, 2, 1]);
    for (let n = 0; n <= 4; n++) {
      expect(long(left(SIGH, n))).toBe(long(SIGH));
      // What is left was there before.
      const before = left(SIGH, Math.max(0, n - 1)).map(([d]) => d);
      for (const [d] of left(SIGH, n)) expect(before).toContain(d);
    }
    expect(long(SIGH) % 16).toBe(0);
    expect(written([['5', 6], ['6', 2]])).toBe('5:6 6:2');
  });

  it('has a counter that ticks faster where there is more to count, never in time and never beyond its bars', () => {
    const calm = geiger(4, 4)(context(16, 4)).length;
    const wild = geiger(40, 40)(context(16, 4)).length;
    expect(calm).toBeGreaterThan(30);
    expect(calm).toBeLessThan(110);
    expect(wild).toBeGreaterThan(6 * calm);
    const clicks = geiger(2, 30)(context(16, 4));
    expect(clicks.filter((c) => c.step > 192).length).toBeGreaterThan(2 * clicks.filter((c) => c.step < 64).length);
    for (const c of clicks) expect(c.step).toBeLessThan(256);
    expect(clicks.some((c) => Math.abs(c.step - Math.round(c.step)) > 0.1)).toBe(true);
  });
});

describe('the three pieces', () => {
  it('are the ones the level names, each with a tempo of its own', () => {
    const made = [main, lineNine, umbrella];
    expect(stage.music.tracks.map((t) => [t.id, t.title])).toEqual(made.map((m) => [m.id, m.title]));
    expect(new Set(made.map((m) => m.bpm)).size).toBe(3);
    expect(stage.music.bpm).toBe(main.bpm);
  });

  it('last two to five minutes, have every instrument they call for, and stay in the range of an ear', () => {
    for (const piece of [main, lineNine, umbrella]) {
      const bars = piece.sections.reduce((a, s) => a + s.bars, 0);
      const seconds = (bars * piece.beatsPerBar * 60) / piece.bpm;
      expect(seconds).toBeGreaterThan(120);
      expect(seconds).toBeLessThan(300);
      const used = new Set<string>();
      for (const s of piece.sections)
        for (const [inst, of] of Object.entries(s.parts)) {
          expect(Object.keys(piece.instruments), `${piece.id}, ${s.name}`).toContain(inst);
          used.add(inst);
          for (const part of parts(of as PartGenerator | readonly PartGenerator[]))
            for (const note of part(context(s.bars, piece.beatsPerBar))) {
              expect(note.step).toBeGreaterThanOrEqual(0);
              expect(note.step).toBeLessThan(s.bars * piece.beatsPerBar * 4);
              expect(note.note).toBeGreaterThan(20);
              expect(note.note).toBeLessThan(112);
            }
        }
      // Nothing is built that is never heard.
      expect([...used].sort()).toEqual(Object.keys(piece.instruments).sort());
    }
  });

  it('a waltz has three beats: its chords fall on the second and the third', () => {
    expect(umbrella.beatsPerBar).toBe(3);
    const piano = parts(umbrella.sections[1]!.parts.piano as PartGenerator)[0]!(context(2, 3));
    expect([...new Set(piano.map((n) => n.step % 12))].sort((a, b) => a - b)).toEqual([4, 8]);
  });
});
