import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import type { ModId } from '../mods/config';
import { makeRules } from '../rules/rules';
import { mash, playWithBot } from '../testing/play';
import { codeRecipe, codeSeed, dailyRecipe, dailySeed, dealRecipe, newCode, readCode, type Difficulty } from './deal';
import { cleanRecipe, hasMod, recipeDifficulty, recipeName, recipeRules, recipeSign, type Recipe } from './recipe';

/** `count` days from a day on. */
function daysFrom(day: string, count: number): string[] {
  const from = Date.parse(`${day}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(from + i * 86_400_000).toISOString().slice(0, 10));
}
/** Always the same "random" numbers. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
const someCodes = (count: number, seed = 1): string[] => {
  const random = dice(seed);
  return Array.from({ length: count }, () => newCode(0, random));
};
const engineOf = (r: Recipe, seed: number): Engine => new Engine({ rules: makeRules(recipeRules(r)), seed });
const both = (r: Recipe, a: ModId, b: ModId): boolean => hasMod(r, a) && hasMod(r, b);

describe('a dealt challenge', () => {
  // Score tables go by the day and by the code: another recipe for one of these is another game under
  // an old name. If this fails, take back what was changed and give what is new a deal of its own.
  it('stays what it is for good', () => {
    expect(daysFrom('2026-12-21', 14).map((d) => `${d} ${recipeName(dailyRecipe(d))} ${recipeSign(dailyRecipe(d))} ${dailySeed(d)}`)).toMatchSnapshot();
    expect(someCodes(14).map((c) => `${c} ${recipeName(codeRecipe(c))} ${recipeSign(codeRecipe(c))} ${codeSeed(c)}`)).toMatchSnapshot();
  });

  it('is a recipe in which everything fits together, and nothing is a muddle', () => {
    for (const r of [...someCodes(400).map(codeRecipe), ...daysFrom('2027-01-01', 200).map(dailyRecipe)]) {
      expect(cleanRecipe(r)).toEqual(r);
      expect(r.mods.length).toBeGreaterThan(0);
      for (const moving of ['jelly', 'sticky', 'quake', 'garbage', 'gravityFlip', 'unstable'] as const) expect(both(r, 'invisible', moving)).toBe(false);
      expect(both(r, 'infection', 'targets') || both(r, 'upsideDown', 'gravityFlip') || both(r, 'invisible', 'darkness')).toBe(false);
      // It has an end: a goal, or a clock that gets the better of everybody.
      expect(r.goal !== 'none' || hasMod(r, 'infection') || hasMod(r, 'targets'), recipeName(r)).toBe(true);
      if (r.goal === 'clock') expect(hasMod(r, 'speedUp')).toBe(true);
    }
  });

  it('is as hard as asked for, give or take one step', () => {
    const off = [0, 0, 0];
    for (let i = 0; i < 300; i++) {
      const wanted = ((i % 5) + 1) as Difficulty;
      const by = Math.abs(recipeDifficulty(dealRecipe(`try ${i}`, wanted)) - wanted);
      off[Math.min(2, by)] = (off[Math.min(2, by)] ?? 0) + 1;
    }
    expect(off[2]).toBe(0);
    expect(off[0]).toBeGreaterThan(290);
  });

  it.each([0, 1, 2, 3])('can be played (part %i)', (part) => {
    for (const code of someCodes(14, 100 + part)) {
      const r = codeRecipe(code);
      const engine = engineOf(r, codeSeed(code));
      playWithBot(engine, 25, 300);
      // Nothing but the speed of the hardest ones ends a careful game that soon.
      if (r.fall !== 'instant') expect(engine.stats.pieces, `${code} ${recipeName(r)}`).toBeGreaterThan(12);
      expect(() => mash(engineOf(r, codeSeed(code)), 8000, part)).not.toThrow();
    }
  });

  it('can be won on a light day', () => {
    // Mondays and Tuesdays of half a year, by a bot that has never heard of the challenges.
    const light = daysFrom('2027-01-04', 180).filter((d) => [1, 2].includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
    const won = light.filter((d) => {
      const engine = engineOf(dailyRecipe(d), dailySeed(d));
      playWithBot(engine, 500, 500);
      return engine.phase === 'complete';
    });
    expect(won.length / light.length).toBeGreaterThan(0.6);
  });
});

describe('the challenge of the day', () => {
  it('is another one every day, and everything has had its turn before anything leads again', () => {
    const names = daysFrom('2026-12-27', 60).map((d) => recipeSign(dailyRecipe(d)));
    expect(new Set(names).size).toBe(60);
    const met = new Set(daysFrom('2027-02-01', 44).flatMap((d) => dailyRecipe(d).mods.map((m) => m.id)));
    for (const id of ['jelly', 'bombs', 'mirror', 'size', 'doubleTrouble', 'invisible', 'mystery', 'infection', 'targets', 'clockBlocks'] as const) expect(met.has(id), id).toBe(true);
  });

  it('climbs from light on Monday to expert on Sunday', () => {
    const hard = (from: string): number => {
      const days = daysFrom(from, 7 * 20).filter((_, i) => i % 7 === 0);
      return days.reduce((sum, d) => sum + recipeDifficulty(dailyRecipe(d)), 0) / days.length;
    };
    expect(hard('2027-01-04')).toBeCloseTo(2, 0);
    expect(hard('2027-01-06')).toBeCloseTo(3, 0);
    expect(hard('2027-01-10')).toBeGreaterThan(4.5);
    // Never pieces that are down at once: a day is for everybody.
    expect(daysFrom('2027-01-01', 400).some((d) => dailyRecipe(d).fall === 'instant')).toBe(false);
  });
});

describe('a code', () => {
  it('is read however it was typed', () => {
    expect(readCode(' k7qdm ')).toBe('K7QDM');
    expect(readCode('K7-QD M')).toBe('K7QDM');
    expect(readCode('K7QD')).toBe('');
    expect(readCode('K7QDMX')).toBe('');
  });

  it('can be asked for by how hard it is', () => {
    const random = dice(5);
    for (const wanted of [1, 2, 3, 4, 5] as const) for (let i = 0; i < 12; i++) expect(recipeDifficulty(codeRecipe(newCode(wanted, random)))).toBe(wanted);
    for (const code of someCodes(50)) expect(readCode(code)).toBe(code);
  });
});
