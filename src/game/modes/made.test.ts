import { describe, expect, it } from 'vitest';
import { IDEAS } from './ideas';
import { makeMode } from './made';
import { buildModeRules, isMade, minutesOf, rankingOf, usesPower, variantLabel } from './modes';
import { cleanRecipe, PLAIN_RECIPE, recipeName, stepMod } from './recipe';

describe('a mode made from a recipe', () => {
  const recipe = cleanRecipe({ ...PLAIN_RECIPE, mods: [{ id: 'jelly', strength: 1 }], goal: 'time', minutes: 4, abilities: ['slow'] });
  const mode = makeMode('custom', 'm1~abc', recipe);

  it('has all that the rest of the game asks of a mode', () => {
    expect(isMade(mode.id)).toBe(true);
    expect(mode).toMatchObject({ name: 'Jelly', tagline: '4 minutes', metric: 'score', defaultVariant: 'm1~abc', recipe });
    expect(variantLabel(mode, 'm1~abc')).toBe('4 minutes');
    expect(rankingOf(mode)).toBe('score');
    expect(minutesOf(mode, 'm1~abc')).toEqual([4, 4]);
    expect(usesPower(mode, 'm1~abc')).toBe(true);
    expect(buildModeRules(mode, 'm1~abc')).toMatchObject({ goal: { kind: 'time', ms: 240_000 }, mods: { list: [{ id: 'jelly', runny: true }], abilities: ['slow'] } });
  });

  it('takes the words and the look it is given', () => {
    const named = makeMode('daily', '2026-12-27', recipe, { name: 'Sunday', tagline: 'A', description: 'B', tips: ['C'] }, { stage: 'the-abyss' });
    expect(named).toMatchObject({ id: 'daily', name: 'Sunday', tagline: 'A', description: 'B', tips: ['C'], look: { stage: 'the-abyss' } });
    expect(makeMode('custom', 'x', recipe, { name: '' }).name).toBe('Jelly');
  });

  it('lasts as long as its goal does', () => {
    const of = (change: Partial<typeof recipe>): readonly [number, number] | null => minutesOf(makeMode('custom', 'x', cleanRecipe({ ...PLAIN_RECIPE, ...change })), 'x');
    expect(of({ goal: 'clock', seconds: 60 })).toEqual([1, 3]);
    expect(of({ goal: 'none', safe: true })).toBeNull();
    expect(of({ goal: 'none' })).not.toBeNull();
  });
});

describe('the steps of a modifier', () => {
  it('go from out over every strength and out again, and leave the others alone', () => {
    let mods = stepMod([{ id: 'jelly', strength: 1 }], 'bombs');
    const seen = [mods.find((m) => m.id === 'bombs')?.strength];
    for (let i = 0; i < 3; i++) {
      mods = stepMod(mods, 'bombs');
      seen.push(mods.find((m) => m.id === 'bombs')?.strength);
    }
    expect(seen).toEqual([0, 1, 2, undefined]);
    expect(mods).toEqual([{ id: 'jelly', strength: 1 }]);
    // One strength only: in and out.
    expect(stepMod(stepMod([], 'floating'), 'floating')).toEqual([]);
  });
});

describe('the mixtures to begin with', () => {
  it('are what they are called', () => {
    expect(IDEAS.map((i) => [i.name, recipeName(i.recipe)])).toEqual([
      ['Jelly + Upside down', 'Upside down + Jelly'],
      ['Mirror + Gravity flip', 'Mirror + Gravity flip'],
      ['Bombs + Survival', 'Bombs + Rising rows + Rising speed'],
      ['Invisible + Master', 'Invisible'],
      ['Giant + Countdown', 'Giant pieces + Clock blocks'],
    ]);
    for (const { recipe } of IDEAS) expect(cleanRecipe(recipe)).toEqual(recipe);
  });
});
