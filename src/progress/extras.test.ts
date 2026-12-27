import { describe, expect, it } from 'vitest';
import { COLOR_SETS } from '../config/colorSets';
import { BLOCK_DESIGNS } from '../rendering/materials/blockDesigns';
import { emptyProgress } from '../storage/repositories';
import { ACHIEVEMENTS } from './achievements';
import { EXTRAS, isOpen, nextByLevel } from './extras';
import { xpFor } from './levels';

const at = (level: number): ReturnType<typeof emptyProgress> => ({ ...emptyProgress(), xp: xpFor(level) });
const pictures = Object.keys(import.meta.glob('/content/shared/block-previews/*.jpg')).map((p) => p.replace(/^.*\/|\.jpg$/g, ''));

describe('extras', () => {
  it('are things there are, each earned in one way that is possible', () => {
    expect(new Set(EXTRAS.map((e) => e.id)).size).toBe(EXTRAS.length);
    for (const e of EXTRAS) {
      const items: readonly { id: string }[] = e.kind === 'blocks' ? BLOCK_DESIGNS : COLOR_SETS;
      expect(items.map((i) => i.id), e.id).toContain(e.item);
      if ('level' in e.needs) expect(e.needs.level).toBeGreaterThan(1);
      else expect(ACHIEVEMENTS.map((a) => a.id), e.id).toContain(e.needs.achievement);
    }
  });

  it('leave everything open that was there before them, and one set of colours', () => {
    expect(BLOCK_DESIGNS.filter((d) => !EXTRAS.some((e) => e.kind === 'blocks' && e.item === d.id))).toHaveLength(47);
    expect(COLOR_SETS.filter((c) => !EXTRAS.some((e) => e.kind === 'colors' && e.item === c.id)).map((c) => c.id)).toEqual(['night']);
  });

  it('have a picture of every design, and no picture of anything else', () => {
    expect(pictures.toSorted()).toEqual([...EXTRAS.filter((e) => e.kind === 'blocks').map((e) => e.item), 'own'].toSorted());
  });

  it('come in the order of their levels', () => {
    for (const kind of ['blocks', 'colors']) {
      const levels = EXTRAS.filter((e) => e.kind === kind).flatMap((e) => ('level' in e.needs ? [e.needs.level] : []));
      expect(levels).toEqual(levels.toSorted((a, b) => a - b));
    }
  });

  it('open with their level or their achievement', () => {
    const knit = EXTRAS.find((e) => e.item === 'knit')!;
    expect(isOpen(knit, at(2))).toBe(false);
    expect(isOpen(knit, at(3))).toBe(true);
    const lava = EXTRAS.find((e) => e.item === 'lava')!;
    expect(isOpen(lava, at(60))).toBe(false);
    expect(isOpen(lava, { ...at(1), achievements: { zen: '2026-12-27T10:00:00.000Z' } })).toBe(true);
  });

  it('say which level opens something next', () => {
    expect(nextByLevel(at(1))).toMatchObject({ level: 2, extras: [{ item: 'ember' }] });
    expect(nextByLevel(at(40))).toMatchObject({ level: 50, extras: [{ item: 'gold' }, { item: 'lacquer' }] });
    expect(nextByLevel(at(50))).toBeNull();
  });
});
