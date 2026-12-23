import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { basinSchema, bearing, createBasin, EYE, project } from './basin';
import stage from './stage.json';
import slots from './slots.json';

/**
 * The animals that are here (the elk) and the models that are still to come (slots.json): where
 * they stand and walk is worked out against this world's own ground, so that a model needs nothing
 * but its file and its size when it arrives.
 */
type Vec = readonly number[];
interface Walk { to: Vec; via?: Vec[]; closed?: boolean; speed: number; phase?: number; ease?: number; stroll?: number; stops?: { at: number; for: number; clip?: string }[] }
interface Instance { position: Vec; yaw?: number; scale: number; walk?: Walk }
interface Layer { id: string; type: string; params: { src: string; render: string; instances: Instance[]; particles: { count: number; size: number; even?: boolean; jitter?: number }; animation?: { clip: string } } }
interface Slot { id: string; what: string; lookFor: string; search: string[]; layer: Layer; events: { layer: string; action: string; params: Record<string, unknown> }[] }

const coming = slots as unknown as Slot[];
const slot = (id: string): Layer => coming.find((s) => s.id === id)!.layer;
const elk = (stage.environment.layers as unknown as Layer[]).find((l) => l.id === 'elk')!;
const basin = createBasin(basinSchema.parse({}));

/** Length and width of a body at scale 1: the elk's as measured, the others' for a model one metre tall. */
const BODY: Record<string, readonly [number, number]> = { elk: [2.4, 0.65], bison: [1.75, 0.55], heron: [0.95, 0.35] };

interface Walker { readonly name: string; readonly length: number; readonly width: number; readonly cycle: number; readonly round: number; readonly speed: number; pace(t: number): number; at(t: number): { x: number; z: number; hx: number; hz: number } }

/** The engine's walk in short (modelMotion.ts): a smooth path measured by distance, stops eased in and out, a wandering pace. */
function walker(name: string, inst: Instance, mood: number): Walker {
  const w = inst.walk!;
  const points = [inst.position, ...(w.via ?? []), w.to].map((v) => new Vector3(v[0], 0, v[2]));
  const line = new CatmullRomCurve3(points, w.closed ?? false, 'centripetal').getSpacedPoints(Math.max(32, points.length * 48));
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1]! + line[i]!.distanceTo(line[i - 1]!));
  const round = far[far.length - 1]!;
  const stops = [...(w.stops ?? [])].sort((a, b) => a.at - b.at);
  const ease = w.ease ?? 1.2;
  const marks = [0, ...stops.map((s) => s.at), 1];
  const legs = marks.slice(1).map((to, k) => {
    const length = (to - marks[k]!) * round;
    const [into, out] = [k > 0 ? ease : 0, k < stops.length ? ease : 0];
    return { from: marks[k]! * round, length, into, out, seconds: length / w.speed + (into + out) / 2 };
  });
  const cycle = legs.reduce((a, l) => a + l.seconds, 0) + stops.reduce((a, s) => a + s.for, 0);
  const state = (time: number): { distance: number; pace: number } => {
    const wander = (w.stroll ?? 0) * ((0.62 / 0.3632) * Math.sin(0.3632 * time + mood) + (0.38 / 0.885) * Math.sin(0.885 * time + mood * 2.7));
    let t = ((((w.phase ?? 0) * cycle + time + wander) % cycle) + cycle) % cycle;
    for (const [k, l] of legs.entries()) {
      if (t < l.seconds) {
        if (t < l.into) return { distance: l.from + (w.speed * t * t) / (2 * l.into), pace: t / l.into };
        const rest = l.seconds - t;
        if (rest < l.out) return { distance: l.from + l.length - (w.speed * rest * rest) / (2 * l.out), pace: rest / l.out };
        return { distance: l.from + (w.speed * l.into) / 2 + w.speed * (t - l.into), pace: 1 };
      }
      t -= l.seconds;
      const wait = stops[k]?.for ?? 0;
      if (t < wait) return { distance: l.from + l.length, pace: 0 };
      t -= wait;
    }
    return { distance: round, pace: 1 };
  };
  const [length, width] = BODY[name.split(' ')[0]!]!;
  return {
    name, cycle, round, speed: w.speed, length: length * inst.scale, width: width * inst.scale,
    pace: (t) => state(t).pace,
    at(t) {
      const { distance } = state(t);
      let i = Math.min(line.length - 2, Math.floor((distance / round) * (line.length - 1)));
      while (i > 0 && far[i]! > distance) i--;
      while (i < line.length - 2 && far[i + 1]! < distance) i++;
      const f = (distance - far[i]!) / (far[i + 1]! - far[i]!);
      const [a, b] = [line[i]!, line[i + 1]!];
      const d = a.distanceTo(b);
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, hx: (b.x - a.x) / d, hz: (b.z - a.z) / d };
    },
  };
}
const herd = (layer: Layer, draw = 0): Walker[] => layer.params.instances.map((inst, i) => walker(`${layer.id} ${i}`, inst, ((i * 2.399 + draw * 1.7) % 6.28) + draw));

/** Air between two bodies, each a line as long as the animal and as thick as it is wide. */
function air(a: Walker, b: Walker, t: number): number {
  const [p, q] = [a.at(t), b.at(t)];
  const [ra, rb] = [(a.length - a.width) / 2, (b.length - b.width) / 2];
  if (Math.hypot(p.x - q.x, p.z - q.z) > (a.length + b.length) / 2 + 3) return 3;
  let least = Infinity;
  for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) least = Math.min(least, Math.hypot(p.x + (p.hx * ra * i) / 4 - q.x - (q.hx * rb * k) / 4, p.z + (p.hz * ra * i) / 4 - q.z - (q.hz * rb * k) / 4));
  return least - (a.width + b.width) / 2;
}

/** How near the open water of a pool a place is, in radii of the pool. */
const water = (x: number, z: number): number => Math.min(...basin.pools.map((q) => Math.hypot(x - q.x, z - q.z) / q.radius));
const onScreen = (x: number, z: number, aspect: number): boolean => {
  const p = project(x, basin.height(x, z) + 2, z, aspect);
  return Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
};

describe('the places kept for models', () => {
  it('say what each is, what to look for and how to find it', () => {
    expect(coming.length).toBeGreaterThanOrEqual(3);
    expect(coming.length).toBeLessThanOrEqual(7);
    expect(coming.map((s) => s.id)).toEqual(['bison', 'heron', 'lodgepole-pines', 'dead-trunks']);
    const here = new Set(stage.environment.layers.map((l) => l.id));
    for (const s of coming) {
      expect(s.what.length).toBeGreaterThan(80);
      expect(s.lookFor).toMatch(/CC0/);
      expect(s.lookFor).toMatch(/faces/);
      expect(s.search.length).toBe(3);
      expect(s.layer.id).toBe(s.id);
      expect(s.layer.type).toBe('model');
      expect(here.has(s.id)).toBe(false);
      expect(s.layer.params.src).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      expect(s.layer.params.render).toBe('particles');
      for (const e of s.events) expect(e.layer).toBe(s.id);
    }
  });

  it('call only for clips the layer already plays', () => {
    for (const s of coming) {
      const known = new Set([s.layer.params.animation?.clip, ...s.layer.params.instances.flatMap((i) => (i.walk?.stops ?? []).map((q) => q.clip))]);
      for (const e of s.events) if (e.action === 'clip') expect(known.has(e.params.clip as string), `${s.id}: ${String(e.params.clip)}`).toBe(true);
    }
  });

  it('are drawn in dots two or three pixels wide where they stand', () => {
    for (const layer of [elk, ...coming.map((s) => s.layer)]) {
      const places = layer.params.instances.flatMap((i) => [i.position, ...(i.walk ? [...(i.walk.via ?? []), i.walk.to] : [])]);
      const pixels = places.map((v) => (layer.params.particles.size / Math.hypot(v[0]! - EYE.x, v[2]! - EYE.z)) * 1410);
      expect(Math.max(...pixels), layer.id).toBeGreaterThan(1.5);
      expect(Math.max(...pixels), layer.id).toBeLessThan(3.2);
      expect(layer.params.particles.jitter, layer.id).toBe(0);
    }
  });
});

describe('those that walk', () => {
  const layers = [elk, slot('bison'), slot('heron')];

  it('keep out of the hot water and off the vents, wherever they are', () => {
    for (const layer of layers)
      for (const a of herd(layer)) {
        let nearest = Infinity;
        let vent = Infinity;
        for (let t = 0; t < a.cycle; t += 0.5) {
          const p = a.at(t);
          for (const s of [-0.5, 0, 0.5]) nearest = Math.min(nearest, water(p.x + p.hx * a.length * s, p.z + p.hz * a.length * s));
          vent = Math.min(vent, ...basin.vents.map((v) => Math.hypot(p.x - v.x, p.z - v.z) - v.cone[1] * 0.7));
        }
        // A heron wades in what has run over the rim; the heavy animals stay on dry sinter.
        expect(nearest, a.name).toBeGreaterThan(layer.id === 'heron' ? 1.12 : 1.45);
        expect(vent, a.name).toBeGreaterThan(1);
      }
  });

  it('stay beside the board, never behind it', () => {
    for (const layer of layers)
      for (const a of herd(layer))
        for (let t = 0; t < a.cycle; t += 0.5) {
          const p = a.at(t);
          expect(Math.abs(bearing(p.x + p.hx * a.length * 0.5, p.z + p.hz * a.length * 0.5).azimuth), a.name).toBeGreaterThan(17);
        }
  });

  it('are in the picture on the owner’s screen, and part of each herd on a narrower one', () => {
    for (const layer of layers) {
      const all = herd(layer);
      const share = (a: Walker, aspect: number): number => {
        let seen = 0;
        for (let i = 0; i < 100; i++) {
          const p = a.at((i / 100) * a.cycle);
          if (onScreen(p.x, p.z, aspect)) seen++;
        }
        return seen / 100;
      };
      for (const a of all) expect(share(a, 2560 / 1080), a.name).toBeGreaterThan(0.6);
      expect(Math.max(...all.map((a) => share(a, 16 / 9))), layer.id).toBeGreaterThan(0.55);
    }
  });

  it('walk on ground that can be walked on', () => {
    for (const layer of layers)
      for (const a of herd(layer)) {
        let steepest = 0;
        for (let t = 0; t < a.cycle; t += 0.5) {
          const p = a.at(t);
          steepest = Math.max(steepest, Math.abs(basin.height(p.x + p.hx, p.z + p.hz) - basin.height(p.x - p.hx, p.z - p.hz)) / 2);
        }
        expect(steepest, a.name).toBeLessThan(0.45);
      }
  });

  it('never walk through each other, the bison and the elk behind them included', () => {
    const met: string[] = [];
    for (const draw of [0, 1, 2]) {
      const all = [...herd(slot('bison'), draw), ...herd(elk, draw)];
      for (let i = 0; i < all.length; i++)
        for (let k = i + 1; k < all.length; k++) {
          let least = Infinity;
          for (let t = 0; t < 600; t += 0.6) least = Math.min(least, air(all[i]!, all[k]!, t));
          if (least < 0.15) met.push(`${all[i]!.name} and ${all[k]!.name}: ${least.toFixed(2)}`);
        }
    }
    expect(met).toEqual([]);
  });

  it('keep company: a family takes the same time for its round, for hours', () => {
    const bison = herd(slot('bison'));
    for (const family of [bison.slice(0, 4), bison.slice(4)])
      for (const a of family) {
        const rounds = (3 * 3600) / a.cycle;
        expect(Math.abs(a.cycle - family[0]!.cycle) * rounds * a.speed, a.name).toBeLessThan(1);
      }
    // The two families do not: they are never twice in the same place together.
    expect(Math.abs(bison[0]!.cycle - bison[4]!.cycle)).toBeGreaterThan(3);
  });

  it('are never all still and seldom all on the move', () => {
    const bison = herd(slot('bison'));
    let walking = 0;
    let still = 0;
    let together = 0;
    for (let s = 0; s < 500; s++) {
      const moving = bison.filter((a) => a.pace(s * 0.9) > 0.25).length;
      walking += moving / bison.length / 500;
      if (moving === 0) still++;
      if (moving === bison.length) together++;
    }
    expect(walking).toBeGreaterThan(0.25);
    expect(walking).toBeLessThan(0.65);
    expect(still / 500).toBeLessThan(0.25);
    expect(together / 500).toBeLessThan(0.1);
  });

  it('go at a walk: about a metre a second or less, at three units to the metre', () => {
    for (const layer of layers) for (const a of herd(layer)) expect(a.speed, a.name).toBeLessThan(3.3);
  });
});

describe('those that stand', () => {
  it('stand on level ground: no trunk on a lip, in a pool or on a vent', () => {
    for (const { position, scale } of slot('dead-trunks').params.instances) {
      const [x, z] = [position[0]!, position[2]!];
      let low = Infinity;
      let high = -Infinity;
      for (let a = 0; a < 6.28; a += 0.4) {
        const h = basin.height(x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1);
        [low, high] = [Math.min(low, h), Math.max(high, h)];
      }
      expect(high - low, `trunk at ${x}, ${z}`).toBeLessThan(0.4);
      expect(water(x, z), `trunk at ${x}, ${z}`).toBeGreaterThan(1.3);
      for (const v of basin.vents) expect(Math.hypot(x - v.x, z - v.z)).toBeGreaterThan(v.cone[1]);
      expect(scale).toBeGreaterThan(9);
    }
  });

  it('leave the animals their way', () => {
    const walkers = [...herd(elk), ...herd(slot('bison')), ...herd(slot('heron'))];
    for (const { position } of slot('dead-trunks').params.instances)
      for (const a of walkers) {
        let least = Infinity;
        for (let t = 0; t < a.cycle; t += 0.5) {
          const p = a.at(t);
          least = Math.min(least, Math.hypot(p.x - position[0]!, p.z - position[2]!));
        }
        expect(least, `${a.name} and the trunk at ${position[0]}, ${position[2]}`).toBeGreaterThan(a.width / 2 + 1.5);
      }
  });

  it('frame the picture and leave its middle free', () => {
    for (const id of ['lodgepole-pines', 'dead-trunks']) {
      const at = slot(id).params.instances.map((i) => bearing(i.position[0]!, i.position[2]!).azimuth);
      for (const a of at) expect(Math.abs(a), id).toBeGreaterThan(19.5);
      expect(at.some((a) => a < 0) && at.some((a) => a > 0)).toBe(true);
      expect(at.filter((a) => Math.abs(a) < 42).length / at.length).toBeGreaterThan(0.75);
    }
  });

  it('keeps the forest at the foot of the plateau, behind the springs and never in front of one', () => {
    for (const { position } of slot('lodgepole-pines').params.instances) {
      const [x, z] = [position[0]!, position[2]!];
      const { azimuth } = bearing(x, z);
      const far = Math.hypot(x - EYE.x, z - EYE.z);
      expect(far).toBeGreaterThan(330);
      for (const q of basin.pools) {
        const pool = bearing(q.x, q.z);
        const wide = (Math.atan2(q.radius * 1.6, pool.depth) * 180) / Math.PI;
        if (Math.abs(pool.azimuth - azimuth) < wide) expect(far, `pine at ${x}, ${z} and ${q.id}`).toBeGreaterThan(Math.hypot(q.x - EYE.x, q.z - EYE.z) + q.radius);
      }
    }
  });
});
