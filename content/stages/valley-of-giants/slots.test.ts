import { describe, expect, it } from 'vitest';
import { Walk, type PathPoint } from './gait';
import { herds, planOf } from './herds';
import { EYE, azimuthOf, createValley, distanceOf, offAxis } from './valley';
import living from './living.json';
import slots from './slots.json';
import stage from './stage.json';

/**
 * The models that are still to come (slots.json). The herds among them must walk the very paths on
 * which the ground has been answering all along; whatever stands or flies must keep clear of the
 * board, of the river and of the herds.
 */
type Vec = readonly number[];
interface Instance { position: Vec; scale: number; snapToGround?: boolean; pass?: boolean; walk?: { to: Vec; via: Vec[]; closed: boolean; smooth: boolean; speed: number; phase: number; ease?: number; stroll: number; fade?: number; stops?: { at: number; for: number; clip: string }[] } }
interface Slot { what: string; lookFor: string; search: string[]; layer: { id: string; type: string; params: { src: string; render: string; reveal?: { from: number; to: number }; particles: { count: number; seed: number; glow?: Record<string, unknown> }; instances: Instance[] } }; events: { layer: string; action: string }[] }
const coming = slots as unknown as Slot[];
const slot = (id: string): Slot['layer'] => coming.find((s) => s.layer.id === id)!.layer;

const params = herds.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsHerds')?.params);
const valley = createValley();
const vec = (v: Vec): [number, number, number] => [v[0]!, v[1]!, v[2]!];
/** Points of a walked path, a unit apart. */
function trail(plan: { position: Vec; via: readonly Vec[]; to: Vec; closed: boolean; smooth: boolean }): PathPoint[] {
  const walk = new Walk({ position: vec(plan.position), via: plan.via.map(vec), to: vec(plan.to), closed: plan.closed, smooth: plan.smooth, speed: 1, phase: 0, fade: 0, stops: [], ease: 0 });
  return Array.from({ length: Math.ceil(walk.length) }, (_, i) => walk.place(i, { x: 0, z: 0, hx: 0, hz: 1 }));
}

describe('the models that are to come', () => {
  it('are named with where to find them and under what licence', () => {
    expect(coming.map((s) => s.layer.id)).toEqual(['titans', 'horned', 'hunter', 'armoured', 'flyers', 'plants', 'fern-scans']);
    for (const s of coming) {
      expect(s.layer.type).toBe('model');
      expect(s.lookFor).toMatch(/https:\/\/sketchfab\.com\/3d-models\/[0-9a-f]{32}/);
      expect(s.lookFor).toContain('CC BY');
      expect(s.search).toHaveLength(3);
      // Animals and plants alike are drawn in dots here.
      expect(s.layer.params.render).toBe('particles');
      for (const e of s.events) expect(e.layer).toBe(s.layer.id);
    }
    // None is in the world yet, so no layer or event may ask for one.
    const ids = new Set<string>(stage.environment.layers.map((l) => l.id));
    for (const s of coming) expect(ids.has(s.layer.id)).toBe(false);
    for (const e of [...living.events, ...stage.events]) expect(ids.has(e.layer)).toBe(true);
  });

  it('bring no more dots than the world has room for', () => {
    const dots = coming.reduce((sum, s) => sum + s.layer.params.particles.count * s.layer.params.instances.length, 0);
    expect(dots).toBeLessThan(110_000);
    expect(dots).toBeGreaterThan(60_000);
  });

  it('walk where the ground answers: every herd with a model has its own numbers', () => {
    for (const id of ['titans', 'horned', 'armoured']) {
      const herd = params.herds.find((h) => h.id === id)!;
      const layer = slot(id);
      expect(params.unseen).toContain(id);
      expect(layer.params.instances).toHaveLength(herd.animals.length);
      // The moods of the walkers are drawn from it, one after the other.
      expect(layer.params.particles.seed).toBe(herd.seed);
      expect(layer.params.particles.glow).not.toHaveProperty('trail');
      if (herd.from[1] > 0) expect([layer.params.reveal?.from, layer.params.reveal?.to]).toEqual([...herd.from]);
      layer.params.instances.forEach((one, i) => {
        const plan = planOf(herd, i);
        const w = one.walk!;
        expect(one.position, id).toEqual(plan.position);
        expect(w.via, id).toEqual(plan.via);
        expect(w.to, id).toEqual(plan.to);
        expect({ closed: w.closed, smooth: w.smooth, speed: w.speed, phase: w.phase, ease: w.ease, stroll: w.stroll }, id).toEqual({ closed: plan.closed, smooth: plan.smooth, speed: plan.speed, phase: plan.phase, ease: plan.ease, stroll: plan.stroll });
        expect((w.stops ?? []).map((s) => [s.at, s.for]), id).toEqual(plan.stops.map((s) => [s.at, s.for]));
        expect(one.scale / layer.params.instances[0]!.scale, id).toBeCloseTo(herd.animals[i]!.size / herd.animals[0]!.size, 1);
        // Every walker rests somewhere, so that no herd goes round like clockwork.
        expect(w.stops?.length, id).toBeGreaterThan(0);
      });
    }
  });

  it('stand on dry ground beside the board, and not in anybody’s way', () => {
    const walked = [...params.herds.flatMap((h) => h.animals.map((_, i) => ({ id: h.id, reach: h.body.radius, points: trail(planOf(h, i)) }))), ...params.passing.map((h) => ({ id: h.id, reach: h.body.radius, points: trail(planOf(h, 0)) }))];
    for (const id of ['plants', 'fern-scans']) {
      for (const { position } of slot(id).params.instances) {
        const [x, z] = [position[0]!, position[2]!];
        expect(valley.shore(x, z), `${id} at ${x}, ${z}`).toBeGreaterThan(1);
        expect(Math.abs(azimuthOf(x, z)), `${id} at ${x}, ${z}`).toBeGreaterThan(16);
        for (const w of walked) expect(Math.min(...w.points.map((p) => Math.hypot(p.x - x, p.z - z))) - w.reach, `${id} at ${x}, ${z}, ${w.id}`).toBeGreaterThan(0.8);
      }
    }
    // The bank before the comet's picture stays open.
    for (const { position } of slot('plants').params.instances) {
      const [az, d] = [azimuthOf(position[0]!, position[2]!), distanceOf(position[0]!, position[2]!)];
      expect(az > 22 && d > 34 && d < 80).toBe(false);
    }
  });

  it('fly on the left, over the mountains, each at its own height', () => {
    const rounds = slot('flyers').params.instances;
    const heights = rounds.map((r) => [r.position, ...r.walk!.via, r.walk!.to].map((p) => p[1]!));
    for (const [i, r] of rounds.entries()) {
      expect(r.snapToGround).toBe(false);
      for (const p of [r.position, ...r.walk!.via, r.walk!.to]) {
        expect(azimuthOf(p[0]!, p[2]!)).toBeLessThan(0);
        expect(offAxis(p[0]!, p[1]!, p[2]!)).toBeGreaterThan(20);
        const elevation = (Math.atan2(p[1]! - EYE.y, distanceOf(p[0]!, p[2]!)) * 180) / Math.PI;
        expect(elevation).toBeGreaterThan(5);
        expect(elevation).toBeLessThan(18.5);
      }
      for (const other of heights.slice(i + 1)) {
        const mine = heights[i]!;
        expect(Math.max(Math.min(...mine) - Math.max(...other), Math.min(...other) - Math.max(...mine))).toBeGreaterThan(1.5);
      }
    }
  });
});
