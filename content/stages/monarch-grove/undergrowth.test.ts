import { describe, expect, it } from 'vitest';
import { Sprite } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';
import { EYE } from './motion';
import stage from './stage.json';
import { groveLitter, groveMist, litter, mistVeils } from './undergrowth';

/** A floor with a rise in it. */
const ground = (x: number, z: number): number => -12.5 + Math.sin(x * 0.13) * 0.6 + Math.cos(z * 0.09) * 0.5;
const degrees = (x: number, z: number): number => (Math.atan2(x, EYE.z - z) * 180) / Math.PI;

describe('the litter on the floor', () => {
  const p = groveLitter.schema.parse({});
  const laid = litter(6000, p, ground);
  const each = Array.from({ length: 6000 }, (_, i) => ({
    x: laid.positions[i * 3]!,
    y: laid.positions[i * 3 + 1]!,
    z: laid.positions[i * 3 + 2]!,
    size: laid.sizes[i]!,
    long: Math.hypot(laid.along[i * 4]!, laid.along[i * 4 + 2]!),
  }));

  it('lies on the ground, neither under it nor over it', () => {
    for (const d of each) {
      const over = d.y - ground(d.x, d.z);
      expect(over).toBeGreaterThan(0);
      expect(over).toBeLessThanOrEqual(d.size * 0.5 + 1e-4);
    }
    // Nothing of it stands up.
    for (let i = 0; i < 6000; i++) expect(laid.along[i * 4 + 1]).toBe(0);
  });

  it('fills the picture from the player\'s feet into the haze', () => {
    for (const d of each) {
      const distance = Math.hypot(d.x, EYE.z - d.z);
      expect(distance).toBeGreaterThanOrEqual(p.near - 1e-3);
      expect(distance).toBeLessThanOrEqual(p.far + 1e-3);
      expect(Math.abs(degrees(d.x, d.z))).toBeLessThanOrEqual(p.spread + 1e-3);
    }
    // Even over the picture: as many in each third of the way from the lower edge to the horizon.
    const down = each.map((d) => 1 / Math.hypot(d.x, EYE.z - d.z));
    const [low, high] = [1 / p.far, 1 / p.near];
    const thirds = [0, 1, 2].map((k) => down.filter((v) => v >= low + ((high - low) * k) / 3 && v < low + ((high - low) * (k + 1)) / 3 + 1e-9).length / each.length);
    for (const t of thirds) expect(t).toBeGreaterThan(0.18);
  });

  it('is mostly needles: thin and long, lying every way; the rest is round', () => {
    const needles = each.filter((d) => d.long > d.size);
    expect(needles.length / each.length).toBeGreaterThan(0.55);
    expect(needles.length / each.length).toBeLessThan(0.9);
    for (const d of needles) expect(d.size).toBeLessThanOrEqual(p.thick[1]);
    for (const d of each) if (d.long <= d.size) expect(d.long).toBeLessThan(d.size * 0.5);
  });

  it('is the same every time', () => {
    expect(litter(300, p, ground)).toEqual(litter(300, p, ground));
    expect(litter(300, { ...p, seed: 6 }, ground).positions).not.toEqual(litter(300, p, ground).positions);
    expect(litter(0, p, ground).positions).toHaveLength(0);
  });
});

describe('the mist', () => {
  const layer = stage.environment.layers.find((l) => l.type === 'groveMist')!;
  const p = groveMist.schema.parse(layer.params);
  const veils = mistVeils(p.banks, p.seed, ground);

  it('stands in its banks, every veil on the highest ground along it', () => {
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
        // Its middle to either side, as far as it wanders.
        for (const at of [-0.5, 0, 0.5]) expect(foot).toBeGreaterThan(ground(x + at * wide, z) - 0.25);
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
    expect(p.moonStrength).toBeLessThan(0.5);
  });
});

describe('both, built', () => {
  const ctx = { quality: { detail: 'high', particles: 0.1, reducedMotion: false }, ground: { height: ground } } as unknown as EnvironmentContext;

  it('are one draw call each and fade with the world', async () => {
    const layer = stage.environment.layers.find((l) => l.type === 'groveMist')!;
    const built = [await groveLitter.create(ctx, groveLitter.schema.parse({})), await groveMist.create(ctx, groveMist.schema.parse(layer.params))];
    for (const c of built) {
      let draws = 0;
      c.object.traverse((o) => {
        if (o instanceof Sprite) draws++;
      });
      expect(draws).toBe(1);
      c.setPresence?.(0);
      expect(c.object.visible).toBe(false);
      c.setPresence?.(1);
      expect(c.object.visible).toBe(true);
      expect(() => c.dispose()).not.toThrow();
    }
  });
});
