import { describe, expect, it } from 'vitest';
import { clearHalf } from './grove';
import living from './living.json';
import { CLEAR_FAR, EYE } from './motion';
import slots from './slots.json';
import stage from './stage.json';
import { monarchSwarm, towards } from './swarm';

/** The model that is still to come (slots.json): a few monarchs close beside the board. The wood needs none, it is a photograph. */
interface Instance {
  readonly position: readonly number[];
  readonly scale: number;
  readonly pass?: boolean;
  readonly walk?: { readonly to: readonly number[]; readonly via?: readonly (readonly number[])[]; readonly closed: boolean; readonly smooth: boolean };
}
const p = monarchSwarm.schema.parse({});

describe('the model that is to come', () => {
  it('is named with what to look for and under what licence', () => {
    expect(slots.map((s) => s.layer.id)).toEqual(['monarchs-close']);
    for (const s of slots) {
      expect(s.what.length).toBeGreaterThan(60);
      expect(s.lookFor).toMatch(/CC0/);
      expect(s.search).toHaveLength(3);
      expect(s.layer.type).toBe('model');
      expect(s.layer.params.render).toBe('particles');
      for (const e of s.events) expect(e.layer).toBe(s.layer.id);
    }
    // It is not in the world yet, so no layer or event may ask for it.
    const ids = new Set(stage.environment.layers.map((l) => l.id));
    for (const s of slots) expect(ids.has(s.layer.id)).toBe(false);
    for (const e of [...living.events, ...stage.events]) expect(ids.has(e.layer)).toBe(true);
  });

  it('keeps out of the space behind and beside the board', () => {
    for (const s of slots) {
      for (const i of s.layer.params.instances as readonly Instance[]) {
        if (i.pass) continue;
        const stops = [i.position, ...(i.walk?.via ?? []), ...(i.walk ? [i.walk.to] : [])];
        for (const [x, , z] of stops as [number, number, number][]) {
          if (Math.hypot(x, EYE.z - z) < 165) expect(Math.abs(x), `${s.layer.id} at ${x}, ${z}`).toBeGreaterThan(clearHalf(z));
          else expect(Math.abs(x) / (EYE.z - z)).toBeGreaterThan(CLEAR_FAR * 0.7);
        }
        // They fly on rounds, never to and fro.
        if (i.walk) expect([i.walk.closed, i.walk.smooth]).toEqual([true, true]);
      }
    }
  });

  it('stands in the light and in the haze of the others, and brings few dots', () => {
    for (const s of slots) {
      expect(s.layer.params.haze).toEqual(p.haze);
      const sun = towards(...p.light.sunAt);
      s.layer.params.particles.light.forEach((v, i) => expect(v).toBeCloseTo(sun[i]!, 2));
      expect(s.layer.params.particles.count * s.layer.params.instances.length).toBeLessThan(110_000);
    }
  });
});
