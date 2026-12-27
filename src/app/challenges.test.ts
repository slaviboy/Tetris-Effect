import { beforeEach, describe, expect, it } from 'vitest';
import { codeSeed, dailySeed, readCode } from '../game/modes/deal';
import { buildModeRules, variantLabel } from '../game/modes/modes';
import { defaultSettings } from '../settings/schema';
import { getSettings, replaceSettings, updateSection } from '../settings/store';
import { addDays, today } from '../progress/days';
import { getStage } from '../stages/registry';
import { dailyMode, randomMode } from './challenges';
import { rulesFromSettings } from './gameRules';
import { GameSession } from './GameSession';
import { chooseMode, dealAnother, modeNow, modeOf, variantNow } from './modes';
import { worldFor } from './modeWorlds';

const HANDLING = { dasMs: 100, arrMs: 0, sdf: 20, dcdMs: 0 } as never;

beforeEach(() => replaceSettings(defaultSettings()));

describe('a challenge as a mode', () => {
  it('brings its rules, its world and its pieces', () => {
    const mode = dailyMode('2026-12-27');
    expect(mode).toMatchObject({ id: 'daily', name: 'Daily challenge', defaultVariant: '2026-12-27', seed: dailySeed('2026-12-27') });
    expect(variantLabel(mode, '2026-12-27')).toBe('27 December');
    expect(mode.tagline).toContain('Speed bursts');
    expect(mode.tips.length).toBe(mode.recipe?.mods.length);
    expect(getStage(mode.look.stage ?? '')?.available).toBe(true);
    expect(modeOf('daily', '2026-12-27')).toBe(mode);
    expect(randomMode('K7QDM')).toMatchObject({ id: 'random', seed: codeSeed('K7QDM'), defaultVariant: 'K7QDM' });
    // The player's power-ups and worlds have no say in it.
    updateSection('setup', { loadout: ['shield'], worlds: { jelly: 'moving-sands' } });
    expect(rulesFromSettings(getSettings(), mode, '2026-12-27').mods).toBeUndefined();
    expect(worldFor(getSettings().setup, mode, () => true)).toBe(mode.look.stage);
  });

  it('goes to many worlds', () => {
    const worlds = new Set(Array.from({ length: 60 }, (_, i) => dailyMode(addDays('2027-01-01', i)).look.stage));
    expect(worlds.size).toBeGreaterThan(20);
  });

  it('deals the same pieces to every game of it', () => {
    const game = (): GameSession => new GameSession({ modeId: 'daily', variantId: '2027-01-08', stageId: 'x', handling: HANDLING });
    const [a, b] = [game(), game()];
    expect(a.seed).toBe(b.seed);
    a.engine.start();
    b.engine.start();
    expect(a.engine.preview(6)).toEqual(b.engine.preview(6));
    // Another mode is dealt new ones.
    const marathon = (): number => new GameSession({ modeId: 'marathon', variantId: 'standard', stageId: 'x', handling: HANDLING }).seed;
    expect(marathon()).not.toBe(marathon());
  });
});

describe('which challenge is played', () => {
  it('is that of today, unless an earlier day was picked', () => {
    expect(variantNow(getSettings(), 'daily')).toBe(today());
    chooseMode(dailyMode(addDays(today(), -3)));
    expect(getSettings().setup.lastMode).toBe('daily');
    expect(modeNow(getSettings(), 'daily').defaultVariant).toBe(addDays(today(), -3));
    // Nobody plays tomorrow's, and what a broken save says counts as today.
    for (const day of [addDays(today(), 1), 'nonsense', '']) {
      updateSection('setup', { variants: { daily: day } });
      expect(variantNow(getSettings(), 'daily'), day).toBe(today());
    }
    expect(modeOf('daily', 'nonsense').defaultVariant).toBe(today());
  });

  it('is the code that was dealt last, or typed', () => {
    const first = modeNow(getSettings(), 'random');
    expect(readCode(first.defaultVariant)).toBe(first.defaultVariant);
    updateSection('setup', { dealHard: '4' });
    dealAnother();
    const next = modeNow(getSettings(), 'random');
    expect(next.defaultVariant).not.toBe(first.defaultVariant);
    expect(next.difficulty).toBe(4);
    chooseMode(randomMode('K7QDM'));
    expect(variantNow(getSettings(), 'random')).toBe('K7QDM');
    expect(buildModeRules(modeNow(getSettings(), 'random'), 'K7QDM')).toEqual(buildModeRules(randomMode('K7QDM'), 'K7QDM'));
  });
});
