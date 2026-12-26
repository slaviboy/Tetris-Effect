import { describe, expect, test } from 'vitest';
import { availableStages, type StageInfo } from '../../stages/registry';
import type { WORLD_THEMES } from '../../stages/schema';
import { anyOther, groupsOf } from './themes';

const world = (id: string, theme?: (typeof WORLD_THEMES)[number], available = true): StageInfo => ({ id, available, manifest: { theme } }) as unknown as StageInfo;

describe('the tabs of the world chooser', () => {
  test('begin with all worlds and keep their order, whatever order the worlds come in', () => {
    const groups = groupsOf([world('volcano', 'fire'), world('reef', 'underwater'), world('nebula', 'space'), world('peak', 'heights'), world('cave', 'fire')]);
    expect(groups.map((g) => g.id)).toEqual(['all', 'space', 'heights', 'underwater', 'fire']);
    expect(groups[0]!.worlds.map((w) => w.id)).toEqual(['volcano', 'reef', 'nebula', 'peak', 'cave']);
    expect(groups.at(-1)!.worlds.map((w) => w.id)).toEqual(['volcano', 'cave']);
  });
  test('a world that names no theme, or could not be read, is still there, at the end', () => {
    const broken = { id: 'broken', available: false, manifest: null } as unknown as StageInfo;
    const groups = groupsOf([broken, world('plain'), world('nebula', 'space')]);
    expect(groups.map((g) => g.id)).toEqual(['all', 'space', 'other']);
    expect(groups[2]!.worlds.map((w) => w.id)).toEqual(['broken', 'plain']);
  });
  test('hold every world of the game under exactly one theme', () => {
    const worlds = availableStages();
    const themes = groupsOf(worlds).slice(1);
    expect(themes.flatMap((g) => g.worlds.map((w) => w.id)).sort()).toEqual(worlds.map((w) => w.id).sort());
    expect(themes.map((g) => g.id), 'every world names its theme in stage.json').not.toContain('other');
  });
});

describe('a random world', () => {
  const worlds = [world('a', 'space'), world('b', 'space', false), world('c', 'fire'), world('d', 'ice')];
  test('is never the one already in focus, nor one that cannot be played', () => {
    const seen = new Set([0, 0.2, 0.4, 0.6, 0.8, 0.999, 1].map((chance) => anyOther(worlds, 'a', chance)?.id));
    expect([...seen].sort()).toEqual(['c', 'd']);
  });
  test('needs another world', () => {
    expect(anyOther([world('a', 'space')], 'a')).toBeUndefined();
  });
});
