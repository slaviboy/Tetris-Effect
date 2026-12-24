import { describe, expect, it } from 'vitest';
import { Sprite } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';
import { groveMist, mistVeils } from './mist';
import { EYE, GROUND } from './motion';
import stage from './stage.json';

const layer = stage.environment.layers.find((l) => l.type === 'groveMist')!;
const p = groveMist.schema.parse(layer.params);
const degrees = (x: number, z: number): number => (Math.atan2(x, EYE.z - z) * 180) / Math.PI;

describe('the mist', () => {
  it('stands in its banks, every veil on the highest ground along it', () => {
    /** A floor with a rise in it. */
    const ground = (x: number, z: number): number => GROUND + Math.sin(x * 0.13) * 0.6 + Math.cos(z * 0.09) * 0.5;
    const veils = mistVeils(p.banks, p.seed, ground);
    expect(veils.count).toBe(p.banks.reduce((s, b) => s + b.count, 0));
    let i = 0;
    for (const b of p.banks) {
      for (let k = 0; k < b.count; k++, i++) {
        const [x, y, z] = [veils.at[i * 4]!, veils.at[i * 4 + 1]!, veils.at[i * 4 + 2]!];
        const [wide, high, foot] = [veils.form[i * 3]!, veils.form[i * 3 + 1]!, veils.form[i * 3 + 2]!];
        expect(Math.abs(x - b.center[0])).toBeLessThanOrEqual(b.spread[0] / 2 + 1e-3);
        expect(Math.abs(z - b.center[2])).toBeLessThanOrEqual(b.spread[2] / 2 + 1e-3);
        expect(wide).toBeGreaterThanOrEqual(b.width[0]);
        expect(wide).toBeLessThanOrEqual(b.width[1] + 1e-3);
        for (const at of [-0.5, 0, 0.5]) expect(foot).toBeGreaterThan(ground(x + at * wide, z) - 0.35);
        // It is taller than the height it fades in over: something of it is always seen.
        expect(y + high / 2).toBeGreaterThan(foot + p.rise * 0.6);
      }
    }
  });

  it('lies between the trees on both sides, not behind the board', () => {
    const sides = p.banks.map((b) => Math.sign(b.center[0]));
    expect(sides).toContain(-1);
    expect(sides).toContain(1);
    // The board and the boxes beside it end twelve degrees from the axis: inside that there is none.
    expect(p.clear[0]).toBeGreaterThanOrEqual(12);
    expect(p.clear[1]).toBeGreaterThan(p.clear[0] + 5);
    for (const b of p.banks) expect(Math.abs(degrees(b.center[0], b.center[2]))).toBeGreaterThan(p.clear[1]);
  });

  it('is brighter under the moon than in the sun, and never bright', () => {
    expect(p.moonStrength).toBeGreaterThan(p.sunStrength);
    expect(p.moonStrength).toBeLessThan(0.3);
  });

  it('is one draw call and fades with the world', async () => {
    const c = await groveMist.create({} as EnvironmentContext, p);
    expect(c.object).toBeInstanceOf(Sprite);
    c.setPresence?.(0);
    expect(c.object.visible).toBe(false);
    c.setPresence?.(1);
    expect(c.object.visible).toBe(true);
    expect(() => c.dispose()).not.toThrow();
  });
});
