import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import { MOD_CATALOG } from '../mods/catalog';
import { PIECE_TYPES } from '../pieces/pieces';
import { Rng } from '../random/rng';
import { makeRules } from '../rules/rules';
import { mash, playWithBot } from '../testing/play';
import { cleanRecipe, heightLimits, PLAIN_RECIPE, recipeDifficulty, recipeName, recipeRules, recipeSign, recipeTagline, recipeText, RECIPE_LIMITS, takingTurns, widthLimits, type Recipe } from './recipe';

const recipe = (r: Partial<Recipe>): Recipe => cleanRecipe({ ...PLAIN_RECIPE, ...r });
const start = (r: Partial<Recipe>, seed = 1): Engine => {
  const engine = new Engine({ rules: makeRules(recipeRules(recipe(r))), seed });
  engine.start();
  return engine;
};

/** Any recipe at all, the odd ones included. */
function anything(rng: Rng): Recipe {
  const pick = <T>(list: readonly T[]): T => list[rng.nextInt(list.length)] as T;
  const from = ({ min, max }: { min: number; max: number }): number => min + rng.nextInt(max - min + 1);
  const mods = MOD_CATALOG.filter(() => rng.nextInt(6) === 0).map((m) => ({ id: m.id, strength: rng.nextInt(m.strengths.length) }));
  return cleanRecipe({
    mods, atOnce: rng.nextInt(4), controls: pick(['screen', 'board']), goal: pick(['none', 'lines', 'time', 'clock']),
    lines: from(RECIPE_LIMITS.lines), minutes: from(RECIPE_LIMITS.minutes), seconds: from(RECIPE_LIMITS.seconds), safe: rng.nextInt(3) === 0,
    width: from(RECIPE_LIMITS.width), height: from(RECIPE_LIMITS.height), level: from(RECIPE_LIMITS.level),
    rise: pick(['never', 'slow', 'normal', 'fast']), fall: pick(['level', 'level', 'still', 'instant']), settle: pick(['short', 'normal', 'long']), hold: rng.nextInt(2) === 0,
    pieces: PIECE_TYPES.filter(() => rng.nextInt(3) > 0), order: pick(['fair', 'chance']), abilities: ['bomb', 'gravity', 'shield'],
  });
}

describe('a recipe', () => {
  it('plain, it is the game as it always was', () => {
    const rules = makeRules(recipeRules(PLAIN_RECIPE));
    expect(rules).toMatchObject({ boardWidth: 10, visibleRows: 20, spawnRow: 20, linesPerLevel: 10, lockDelayMs: 500, randomizer: { kind: 'bag7' }, goal: { kind: 'lines', lines: 100 }, topOut: 'gameOver' });
  });

  it('fits together whatever it was made from', () => {
    // Giants need an even number of columns, and room.
    expect(recipe({ mods: [{ id: 'size', strength: 0 }], width: 7, height: 8 })).toMatchObject({ width: 8, height: 14 });
    expect(recipe({ mods: [{ id: 'size', strength: 0 }], width: 13 }).width % 2).toBe(0);
    // Two pieces at once are switched with Hold.
    expect(recipe({ mods: [{ id: 'doubleTrouble', strength: 0 }], hold: false, width: 4 })).toMatchObject({ hold: true, width: 8 });
    // Clock blocks bring the clock.
    expect(recipe({ mods: [{ id: 'clockBlocks', strength: 0 }], goal: 'lines' }).goal).toBe('clock');
    // Taking turns makes sense only with more of them than may act.
    expect(recipe({ mods: [{ id: 'mirror', strength: 0 }, { id: 'bombs', strength: 0 }], atOnce: 2 }).atOnce).toBe(0);
    expect(recipe({ mods: [{ id: 'mirror', strength: 0 }, { id: 'bombs', strength: 0 }], atOnce: 1 }).atOnce).toBe(1);
    expect(recipe({ mods: [{ id: 'mirror', strength: 9 }, { id: 'mirror', strength: 0 }, { id: 'nonsense' as never, strength: 0 }] }).mods).toEqual([{ id: 'mirror', strength: 2 }]);
    expect(recipe({ pieces: [], lines: 13, level: 99, abilities: ['bomb', 'bomb', 'slow', 'double', 'shield'] })).toMatchObject({ pieces: PIECE_TYPES, lines: 10, level: 20 });
    expect(recipe({ abilities: ['bomb', 'bomb', 'slow', 'double', 'shield'] }).abilities).toHaveLength(3);
  });

  it('is clean already when it was cleaned once', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 200; i++) {
      const r = anything(rng);
      expect(cleanRecipe(r)).toEqual(r);
      const [w, h] = [widthLimits(r), heightLimits(r)];
      expect(r.width >= w.min && r.width <= w.max && (r.width - w.min) % w.step === 0).toBe(true);
      expect(r.height >= h.min && r.height <= h.max).toBe(true);
    }
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('any mixture can be played and holds what is promised (part %i)', (part) => {
    for (let i = 0; i < 9; i++) {
      const seed = part * 100 + i;
      const r = anything(new Rng(seed));
      const engine = new Engine({ rules: makeRules(recipeRules(r)), seed });
      mash(engine, 12_000, seed);
      expect(engine.board.width).toBe(r.width);
      const again = new Engine({ rules: makeRules(recipeRules(r)), seed });
      const { pieces } = playWithBot(again, 12);
      if (!again.isOver) expect(pieces, `${recipeName(r)}, ${r.width} by ${r.height}`).toBe(12);
      if (r.safe) expect(again.gameOverReason === null || again.gameOverReason !== 'blockOut').toBe(true);
    }
  });

  it('ends the way it says', () => {
    const lines = start({ goal: 'lines', lines: 10, width: 6 });
    playWithBot(lines, 200);
    expect(lines.phase).toBe('complete');
    const time = start({ goal: 'time', minutes: 1, fall: 'still' });
    time.advanceTo(61_000);
    expect(time.phase).toBe('complete');
    const clock = start({ goal: 'clock', seconds: 30, fall: 'still' });
    clock.advanceTo(31_000);
    expect(clock.phase).toBe('complete');
    const safe = start({ goal: 'none', safe: true, height: 8 });
    for (let i = 0; i < 60; i++) {
      safe.press('hardDrop');
      safe.release('hardDrop');
      safe.advanceTo(safe.tick + 20);
    }
    expect(safe.isOver).toBe(false);
  });

  it('rises as fast in a narrow well as in a wide one: by pieces, not by lines', () => {
    expect(recipeRules(recipe({ width: 5 })).linesPerLevel).toBe(20);
    expect(recipeRules(recipe({ rise: 'fast' })).linesPerLevel).toBe(5);
    expect(recipeRules(recipe({ rise: 'never' })).linesPerLevel).toBeGreaterThan(100_000);
  });

  it('has a sign for its rules, and only for them', () => {
    const a = recipe({ mods: [{ id: 'mirror', strength: 1 }] });
    expect(recipeSign(a)).toBe(recipeSign({ ...a, minutes: 7, seconds: 45 }));
    expect(recipeSign(a)).not.toBe(recipeSign({ ...a, lines: 40 }));
    expect(recipeSign(a)).not.toBe(recipeSign({ ...a, controls: 'board' }));
    expect(recipeSign(recipe({}))).toBe(recipeSign({ ...recipe({}), controls: 'board' }));
    // Score tables on disk go by these: they must never change.
    expect([recipeSign(PLAIN_RECIPE), recipeSign(a)]).toMatchInlineSnapshot(`
      [
        "1qun8ta",
        "nr4h8x",
      ]
    `);
  });

  it('says what it is', () => {
    expect(recipeName(recipe({}))).toBe('My mode');
    const r = recipe({ mods: [{ id: 'jelly', strength: 0 }, { id: 'upsideDown', strength: 0 }], lines: 40, width: 8, height: 16, level: 3 });
    expect(recipeName(r)).toBe('Upside down + Jelly');
    expect(recipeTagline(r)).toBe('40 lines, 8 by 16, from level 3');
    const many = recipe({ mods: MOD_CATALOG.map((m) => ({ id: m.id, strength: 0 })), atOnce: 2, pieces: ['I', 'O', 'T'], abilities: ['bomb', 'slow'] });
    expect(recipeName(many)).toMatch(/^Upside down \+ Mirror \+ \d+ more$/);
    expect(recipeText(many)).toMatch(/Two at a time, taking turns\. Only I, O and T come\. Power-ups: slow motion and bomb\./);
    expect(takingTurns(many).length).toBeLessThan(many.mods.length);
  });

  it('knows an easy one from a hard one', () => {
    expect(recipeDifficulty(recipe({ mods: [{ id: 'jelly', strength: 1 }], goal: 'none', safe: true }))).toBe(1);
    expect(recipeDifficulty(recipe({ mods: [{ id: 'invisible', strength: 1 }], fall: 'instant' }))).toBe(5);
    expect(recipeDifficulty(recipe({ mods: [{ id: 'mirror', strength: 1 }, { id: 'gravityFlip', strength: 1 }] }))).toBeGreaterThanOrEqual(3);
  });
});
