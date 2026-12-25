import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { aheadOf, buildPath, herdRounds, orderedStops, pathCycle, pathState, strollTime } from '../rendering/environments/components/modelMotion';
import savanna from '../../content/stages/savanna-dawn/stage.json';

/**
 * Savanna Dawn's animals share one plain and all of them move, so where each may be is worked out
 * once and kept here: nobody walks through anybody, nobody comes near the well, and the herds do
 * not move in step. (A world's own tests may only import the SDK; walks are the engine's.)
 */
type Vec = readonly number[];
interface Instance {
  position: Vec;
  yaw?: number;
  scale: number;
  pass?: boolean;
  walk?: { to: Vec; via?: Vec[]; closed?: boolean; smooth?: boolean; speed: number; phase?: number; stops?: { at: number; for: number; clip?: string }[]; ease?: number; stroll?: number };
}
interface Layer {
  id: string;
  type: string;
  params: { instances?: Instance[]; animation?: { clip: string; stride?: number | string; inPlace?: boolean }; render?: string; particles?: Record<string, unknown> };
}
const layers = savanna.environment.layers as unknown as Layer[];

/** Length and width of the bodies at scale 1, in metres, measured on the models in their walk. */
const BODY: Record<string, { length: number; width: number }> = {
  zebras: { length: 2.71, width: 0.74 },
  'zebras-watching': { length: 2.71, width: 0.74 },
  'zebras-grazing': { length: 2.71, width: 0.74 },
  elephants: { length: 2.74, width: 0.95 },
  giraffes: { length: 2, width: 0.63 },
  'giraffe-browsing': { length: 2, width: 0.63 },
  rhino: { length: 2.65, width: 0.69 },
  lion: { length: 2.5, width: 0.7 },
};

/** The same for the models of other worlds whose herds turn round when they are drawn as solid bodies. */
const TURNING: Record<string, { length: number; width: number }> = {
  'elk.glb': { length: 2.27, width: 0.62 },
  'maiasaura.glb': { length: 5.2, width: 0.82 },
};

interface Animal {
  readonly name: string;
  readonly layer: string;
  readonly length: number;
  readonly width: number;
  readonly pace: (t: number) => number;
  readonly at: (t: number) => { x: number; z: number; hx: number; hz: number };
}

function animals(mood: (i: number) => number): Animal[] {
  const list: Animal[] = [];
  for (const layer of layers) {
    const body = BODY[layer.id];
    if (!body) continue;
    (layer.params.instances ?? []).forEach((inst, i) => {
      const [x = 0, , z = 0] = inst.position;
      const base = { name: `${layer.id} ${i}`, layer: layer.id, length: body.length * inst.scale, width: body.width * inst.scale };
      const w = inst.walk;
      if (!w) {
        const yaw = ((inst.yaw ?? 0) * Math.PI) / 180;
        list.push({ ...base, pace: () => 0, at: () => ({ x, z, hx: Math.sin(yaw), hz: Math.cos(yaw) }) });
        return;
      }
      const flat = (v: Vec): Vector3 => new Vector3(v[0], 0, v[2]);
      const path = buildPath([flat(inst.position), ...(w.via ?? []).map(flat), flat(w.to)], w.closed ?? false, w.smooth ?? false);
      const plan = { length: path.length, speed: w.speed, phase: w.phase ?? 0, stops: orderedStops(w.stops ?? []), ease: w.ease ?? 1.2 };
      const own = mood(list.length);
      const p = new Vector3();
      const t3 = new Vector3();
      const state = (t: number): ReturnType<typeof pathState> => pathState(strollTime(t, w.stroll ?? 0, own).time, plan);
      list.push({
        ...base,
        pace: (t) => state(t).pace,
        at: (t) => {
          path.sample(state(t).distance, p, t3);
          return { x: p.x, z: p.z, hx: t3.x, hz: t3.z };
        },
      });
    });
  }
  return list;
}

/** Air between two bodies: each a line as long as the animal, as thick as it is wide. */
function air(a: Animal, b: Animal, t: number): number {
  const p = a.at(t);
  const q = b.at(t);
  const ra = Math.max(0, (a.length - a.width) / 2);
  const rb = Math.max(0, (b.length - b.width) / 2);
  if (Math.hypot(p.x - q.x, p.z - q.z) > a.length / 2 + b.length / 2 + 2) return 2;
  let nearest = Infinity;
  for (let i = -4; i <= 4; i++)
    for (let k = -4; k <= 4; k++) nearest = Math.min(nearest, Math.hypot(p.x + (p.hx * ra * i) / 4 - q.x - (q.hx * rb * k) / 4, p.z + (p.hz * ra * i) / 4 - q.z - (q.hz * rb * k) / 4));
  return nearest - (a.width + b.width) / 2;
}

describe('Savanna Dawn: the herds', () => {
  // Strolls start at a point of their own; several draws of it stand for any run.
  const draws = [0, 1, 2].map((d) => animals((i) => ((i * 2.399 + d * 1.7) % 1) * Math.PI * 2 + d));

  it('never walks one animal through another, for minutes on end', () => {
    const met: string[] = [];
    for (const all of draws)
      for (let i = 0; i < all.length; i++)
        for (let k = i + 1; k < all.length; k++) {
          let least = Infinity;
          for (let t = 0; t < 420; t += 0.75) least = Math.min(least, air(all[i]!, all[k]!, t));
          if (least < 0.1) met.push(`${all[i]!.name} and ${all[k]!.name}: ${least.toFixed(2)}`);
        }
    expect(met).toEqual([]);
  });

  it('keeps clear of the well, wherever they walk', () => {
    // As the game camera (31 in front of the well) sees them, at the depth of the well.
    for (const a of draws[0]!) {
      let near = Infinity;
      for (let t = 0; t < 420; t += 0.75) {
        const p = a.at(t);
        for (const s of [-0.5, 0, 0.5]) {
          const z = p.z + p.hz * a.length * s;
          if (z > -48) near = Math.min(near, (Math.abs(p.x + p.hx * a.length * s) * 31) / (31 - z));
        }
      }
      expect(near, a.name).toBeGreaterThan(7.4);
    }
  });

  it('has part of every herd walking and part of it at rest, not all in step', () => {
    for (const id of ['zebras', 'elephants']) {
      const herd = draws[0]!.filter((a) => a.layer === id);
      expect(herd.length).toBeGreaterThan(4);
      let together = 0;
      let walking = 0;
      const samples = 400;
      for (let s = 0; s < samples; s++) {
        const moving = herd.filter((a) => a.pace(s * 0.9) > 0.3).length;
        walking += moving / herd.length;
        if (moving === 0 || moving === herd.length) together++;
      }
      const share = walking / samples;
      expect(share, id).toBeGreaterThan(id === 'zebras' ? 0.2 : 0.4);
      expect(share, id).toBeLessThan(0.85);
      if (id === 'zebras') expect(together / samples, id).toBeLessThan(0.45);
    }
  });

  it('gives companions of one round the same cycle, so they never drift into each other', () => {
    const cycles = new Map<string, number[]>();
    for (const layer of layers)
      for (const inst of layer.params.instances ?? []) {
        const w = inst.walk;
        if (!w?.closed || !BODY[layer.id]) continue;
        const flat = (v: Vec): Vector3 => new Vector3(v[0], 0, v[2]);
        const path = buildPath([flat(inst.position), ...(w.via ?? []).map(flat), flat(w.to)], true, w.smooth ?? false);
        const cycle = pathCycle({ length: path.length, speed: w.speed, phase: 0, stops: orderedStops(w.stops ?? []), ease: w.ease ?? 1.2 });
        const key = `${layer.id} ${inst.position.join(',')}`;
        cycles.set(key, [...(cycles.get(key) ?? []), cycle]);
      }
    for (const [round, list] of cycles) for (const c of list) expect(c, round).toBeCloseTo(list[0]!, 6);
    // Company, not coincidence: the zebras share three rounds and the elephants one.
    expect([...cycles.values()].filter((l) => l.length > 1).length).toBeGreaterThanOrEqual(4);
  });

  it('draws every animal in dots on a body, and lets none race its legs', () => {
    for (const layer of layers.filter((l) => BODY[l.id] || l.id === 'zebras-bolting' || l.id === 'eagles')) {
      expect(layer.params.render, layer.id).toBe('particles');
      const dots = layer.params.particles as { style: string; blend: string; occlude: { fill: number }; crisp: number; jitter: number; even: boolean };
      expect(dots, layer.id).toMatchObject({ style: 'glowEdges', blend: 'normal', jitter: 0, even: true });
      // The landscape must not show through a body.
      expect(dots.occlude.fill, layer.id).toBeGreaterThan(0.8);
    }
    // Ground covered in one cycle of the walk, at scale 1, and the clip's seconds.
    const gait: Record<string, { stride: number; seconds: number }> = { zebras: { stride: 1.64, seconds: 0.97 } };
    for (const [id, g] of Object.entries(gait))
      for (const inst of layers.find((l) => l.id === id)!.params.instances!) {
        const rate = (inst.walk!.speed / (g.stride * inst.scale)) * g.seconds;
        expect(rate, `${id} at scale ${inst.scale}`).toBeGreaterThan(0.55);
        expect(rate, `${id} at scale ${inst.scale}`).toBeLessThan(1.25);
      }
  });
});

describe('herds that turn round where their walk ends, drawn as solid bodies', () => {
  const manifests = import.meta.glob<{ id: string; environment: { layers: Layer[] } }>('../../content/stages/*/stage.json', { eager: true, import: 'default' });
  const herds = Object.values(manifests).flatMap((stage) =>
    stage.environment.layers.flatMap((layer) => {
      const solid = (layer.params as { solid?: { turn?: boolean; keep?: boolean } }).solid ?? {};
      if (layer.type !== 'model' || !['particles', 'surface'].includes(layer.params.render ?? '') || solid.turn === false || solid.keep) return [];
      const walking = (layer.params.instances ?? []).filter((i) => i.walk && !i.pass && !i.walk.closed && (i.walk as { fade?: number }).fade !== 0 && (i as { snapToGround?: boolean }).snapToGround !== false);
      return walking.length > 1 ? [{ name: `${stage.id}/${layer.id}`, model: (layer.params as unknown as { src: string }).src.split('/').pop()!, walking }] : [];
    }),
  );

  it('are known to this test', () => {
    expect(herds.length).toBeGreaterThanOrEqual(3);
    // One that is not here: measure its length and width at scale 1 (`node scripts/models.ts look <file>`).
    for (const h of herds) expect(TURNING, h.name).toHaveProperty([h.model]);
  });

  it.each(herds.map((h) => [h.name, h] as const))('never walk through each other in twenty minutes: %s', (_name, herd) => {
    const body = TURNING[herd.model]!;
    const at = (v: Vec): Vector3 => new Vector3(v[0], 0, v[2]);
    const largest = Math.max(...herd.walking.map((i) => i.scale));
    const rounds = herdRounds(
      herd.walking.map(({ position, walk: w }) => ({ points: [at(position), ...(w!.via ?? []).map(at), at(w!.to)], smooth: w!.smooth ?? false, speed: w!.speed, phase: w!.phase ?? 0, stops: w!.stops ?? [], ease: w!.ease ?? 1.2 })),
      body.length * largest,
    );
    const p = new Vector3();
    const heading = new Vector3();
    const all: Animal[] = rounds.map((r, i) => {
      const { scale, walk: w } = herd.walking[i]!;
      const state = (t: number): ReturnType<typeof pathState> => aheadOf(pathState(strollTime(t - r.late, w!.stroll ?? 0, i * 2.4).time, r.plan), r.ahead, r.plan.length);
      return {
        name: `${i}`,
        layer: herd.name,
        length: body.length * scale,
        width: body.width * scale,
        pace: (t) => state(t).pace,
        at: (t) => {
          r.path.sample(state(t).distance, p, heading);
          return { x: p.x, z: p.z, hx: heading.x, hz: heading.z };
        },
      };
    });
    for (let i = 0; i < all.length; i++)
      for (let k = i + 1; k < all.length; k++) {
        let least = Infinity;
        for (let t = 0; t < 1200; t += 0.75) least = Math.min(least, air(all[i]!, all[k]!, t));
        expect(least, `${i} and ${k}`).toBeGreaterThan(0.5);
      }
  });
});
