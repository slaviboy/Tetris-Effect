import { describe, expect, it } from 'vitest';
import { Walk, type PathPoint, type WalkPlan } from './gait';
import { herds, planOf } from './herds';
import { EYE, azimuthOf, createValley, distanceOf, offAxis } from './valley';
import living from './living.json';
import stage from './stage.json';

/**
 * The bodies of the giants and the great plants: this world's `model` layers against the ground they
 * stand on. A herd must walk the very paths on which the ground answers (herds.ts); whatever stands or
 * flies keeps clear of the board, of the river and of the herds.
 */
type Vec = readonly number[];
interface Instance { position: Vec; scale: number; snapToGround?: boolean; pass?: boolean; walk?: { to: Vec; via: Vec[]; closed: boolean; smooth: boolean; speed: number; phase: number; ease?: number; stroll: number; fade?: number; stops?: { at: number; for: number; clip: string }[] } }
interface ModelLayer { id: string; type: string; params: { render: string; pass?: { duration: number; way: Vec[] }; reveal?: { from: number; to: number }; particles: { count: number; seed: number; even?: boolean; glow: Record<string, unknown> & { overlay: number } }; instances: Instance[] } }
const models = (stage.environment.layers as unknown as ModelLayer[]).filter((l) => l.type === 'model');
const shown = (id: string): ModelLayer['params'] => models.find((l) => l.id === id)!.params;
const TALL = ['palms', 'broad-leaves', 'tree-ferns'];
const PLANTS = [...TALL, 'fern-scans'];

const params = herds.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsHerds')?.params);
const valley = createValley();
/** Points of a walked path, a unit apart. */
function trail(plan: WalkPlan): PathPoint[] {
  const walk = walkOf(plan);
  return Array.from({ length: Math.ceil(walk.length) }, (_, i) => walk.place(i, { x: 0, z: 0, hx: 0, hz: 1 }));
}
const walkOf = (plan: WalkPlan): Walk => new Walk({ ...plan, stops: [], stroll: 0 });
type Point = readonly [number, number, number];
/** Where every animal of the herds goes, and how far it reaches to either side. */
const walked = params.herds.flatMap((h) => h.animals.map((animal, i) => ({ id: h.id, reach: h.body.radius * animal.size, points: trail(planOf(h, i)) })));

describe('the giants’ bodies', () => {
  it('are there for every herd, for the hunter and in the air', () => {
    expect(models.map((l) => l.id)).toEqual([...params.herds.map((h) => h.id), 'hunter', 'flyers', ...PLANTS]);
    // Animals and plants alike are drawn in dots here.
    for (const l of models) expect(l.params.render, l.id).toBe('particles');
  });

  it('walk where the ground answers: every herd’s layer has the herd’s own numbers', () => {
    for (const herd of params.herds) {
      const { id } = herd;
      const layer = shown(id);
      expect(layer.instances, id).toHaveLength(herd.animals.length);
      // The moods of the walkers are drawn from it, one after the other; a trail would draw from it as well.
      expect(layer.particles.seed, id).toBe(herd.seed);
      expect(layer.particles.glow, id).not.toHaveProperty('trail');
      if (herd.from[1] > 0) expect([layer.reveal?.from, layer.reveal?.to], id).toEqual([...herd.from]);
      layer.instances.forEach((one, i) => {
        const plan = planOf(herd, i);
        const w = one.walk!;
        expect(one.position, id).toEqual(plan.position);
        expect(w.via, id).toEqual(plan.via);
        expect(w.to, id).toEqual(plan.to);
        expect({ closed: w.closed, smooth: w.smooth, speed: w.speed, phase: w.phase, ease: w.ease, stroll: w.stroll }, id).toEqual({ closed: plan.closed, smooth: plan.smooth, speed: plan.speed, phase: plan.phase, ease: plan.ease, stroll: plan.stroll });
        if (!plan.closed) expect(w.fade, id).toBe(plan.fade);
        expect((w.stops ?? []).map((s) => [s.at, s.for]), id).toEqual(plan.stops.map((s) => [s.at, s.for]));
        expect(one.scale / layer.instances[0]!.scale, id).toBeCloseTo(herd.animals[i]!.size / herd.animals[0]!.size, 1);
        // Every walker rests somewhere, so that no herd goes round like clockwork.
        expect(w.stops?.length, id).toBeGreaterThan(0);
      });
    }
  });

  it('include the one that is sent past, now and then and by a long combo', () => {
    const { layer, body } = params.follow!;
    const { instances, pass } = shown(layer);
    expect(instances.map((one) => one.pass)).toEqual([true]);
    for (const events of [living.events, stage.events]) expect((events as { layer: string; action: string }[]).filter((e) => e.layer === layer && e.action === 'pass')).toHaveLength(1);
    // It takes its time: a walk of two metres a second, with two units to the metre.
    const way = trail({ position: pass!.way[0] as Point, via: pass!.way.slice(1, -1) as Point[], to: pass!.way.at(-1) as Point, closed: false, smooth: true, speed: 1, phase: 0, fade: 0, stops: [], ease: 0 });
    expect(way.length / pass!.duration).toBeGreaterThan(3);
    expect(way.length / pass!.duration).toBeLessThan(5);
    // Between the herds and the board, on dry ground, through nobody and no tree.
    for (const at of way) {
      const place = `${at.x.toFixed(0)}, ${at.z.toFixed(0)}`;
      if (at.z < EYE.z - 4) expect(Math.abs(azimuthOf(at.x, at.z)), place).toBeGreaterThan(20);
      expect(valley.shore(at.x, at.z), place).toBeGreaterThan(8);
      for (const w of walked) expect(Math.min(...w.points.map((p) => Math.hypot(p.x - at.x, p.z - at.z))) - w.reach - body.radius, `${place}, ${w.id}`).toBeGreaterThan(1);
      for (const id of TALL) for (const { position: p } of shown(id).instances) expect(Math.hypot(p[0]! - at.x, p[2]! - at.z) - body.radius, `${place}, ${id}`).toBeGreaterThan(3);
    }
  });

  it('all look up at the comet when it breaks', () => {
    const looking = (stage.events as { layer: string; action: string; on: string; params?: { clip?: string; halt?: boolean } }[]).filter((e) => e.params?.clip === 'LookUp');
    expect(looking.map((e) => e.layer)).toEqual(params.herds.map((h) => h.id));
    // They stop for it, or their feet would slide.
    for (const e of looking) expect([e.action, e.on, e.params?.halt]).toEqual(['clip', 'clear>=4', true]);
  });

  it('bring no more dots than the machine has room for', () => {
    const dots = models.reduce((sum, { params: { particles, instances } }) => {
      const largest = Math.max(...instances.map((one) => one.scale));
      return sum + instances.reduce((n, one) => n + particles.count * (particles.even ? (one.scale / largest) ** 2 : 1) * (1 + particles.glow.overlay), 0);
    }, 0);
    // Savanna Dawn draws 440,000 on its animals, and the ground here has 160,000 of its own.
    expect(dots).toBeLessThan(340_000);
    expect(dots).toBeGreaterThan(200_000);
  });
});

describe('what else is in the valley', () => {
  it('stands on dry ground beside the board, and not in anybody’s way', () => {
    for (const id of PLANTS) {
      for (const { position } of shown(id).instances) {
        const [x, z] = [position[0]!, position[2]!];
        expect(valley.shore(x, z), `${id} at ${x}, ${z}`).toBeGreaterThan(1);
        expect(Math.abs(azimuthOf(x, z)), `${id} at ${x}, ${z}`).toBeGreaterThan(16);
        for (const w of walked) expect(Math.min(...w.points.map((p) => Math.hypot(p.x - x, p.z - z))) - w.reach, `${id} at ${x}, ${z}, ${w.id}`).toBeGreaterThan(0.8);
        // The bank before the comet's picture in the river stays open.
        const [az, d] = [azimuthOf(x, z), distanceOf(x, z)];
        if (TALL.includes(id)) expect(az > 22 && d > 34 && d < 80, `${id} at ${x}, ${z}`).toBe(false);
      }
    }
  });

  it('flies on the left, over the mountains, each at its own height', () => {
    const rounds = shown('flyers').instances;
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
