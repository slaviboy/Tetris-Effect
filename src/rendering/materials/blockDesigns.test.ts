import { describe, expect, it } from 'vitest';
import { BLOCK_GEOMETRIES } from '../board/blockLibrary';
import { BLOCK_DESIGNS, getBlockDesign } from './blockDesigns';
import { BLOCK_PRESETS } from './blockPresets';
import { BLOCK_SURFACES } from './blockSurfaces';

describe('block designs', () => {
  it('have unique ids and point at real presets, surfaces and shapes', () => {
    const ids = new Set(BLOCK_DESIGNS.map((d) => d.id));
    expect(ids.size).toBe(BLOCK_DESIGNS.length);
    for (const d of BLOCK_DESIGNS) {
      const preset = BLOCK_PRESETS[d.material];
      expect(preset, d.id).toBeDefined();
      expect(BLOCK_SURFACES).toContain(preset.surface);
      expect(BLOCK_GEOMETRIES).toContain(d.geometry);
      expect(d.name.length).toBeGreaterThan(0);
    }
  });

  it('cover every world design and every library surface', () => {
    const used = new Set(BLOCK_DESIGNS.map((d) => BLOCK_PRESETS[d.material].surface));
    for (const s of BLOCK_SURFACES) if (s !== 'plain') expect(used, s).toContain(s);
    expect(getBlockDesign('marble')?.geometry).toBe('orb');
    expect(getBlockDesign('nope')).toBeNull();
  });

  it('keeps the seven pieces apart in designs that bring their own colours', () => {
    const own = BLOCK_DESIGNS.filter((d) => d.palette);
    expect(own.map((d) => d.id)).toContain('azure');
    const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    for (const d of own) {
      const colours = Object.values(d.palette!);
      expect(colours).toHaveLength(7);
      for (const c of colours) expect(c, d.id).toMatch(/^#[0-9a-f]{6}$/);
      // No two pieces closer than a clear step in colour (a single family still needs seven shades).
      for (let i = 0; i < 7; i++) {
        for (let j = i + 1; j < 7; j++) {
          const a = rgb(colours[i]!);
          const b = rgb(colours[j]!);
          expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${d.id}: ${colours[i]} and ${colours[j]}`).toBeGreaterThan(48);
        }
      }
    }
  });
});
