import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { ICE_DEFAULTS, IceField } from './iceField';
import { EYE, azimuthOf, inPicture, openness, type Vec } from './optics';
import slots from './slots.json';
import stage from './stage.json';

/**
 * The places kept for the models that are still to come (slots.json), worked out against this
 * world's own ice: a model needs nothing but its file, its size and its clip names when it arrives.
 */
type Place = readonly number[];
interface Walk {
  to: Place;
  via: Place[];
  closed: boolean;
  smooth: boolean;
  speed: number;
  phase: number;
  ease?: number;
  stroll?: number;
  stops?: { at: number; for: number }[];
}
interface Instance {
  position: Place;
  scale: number;
  walk?: Walk;
  snapToGround?: boolean;
  pass?: boolean;
}
interface Slot {
  what: string;
  lookFor: string;
  search: string[];
  layer: { id: string; type: string; params: { src: string; render: string; instances: Instance[]; reveal?: { from: number; to: number }; particles: { count: number; size: number; even?: boolean; jitter: number } }; bind: { target: string; feature: string }[] };
  events: { layer: string; on: string }[];
}
const coming = slots as unknown as Slot[];
const slot = (id: string): Slot['layer'] => coming.find((s) => s.layer.id === id)!.layer;
const field = new IceField();
const base = ICE_DEFAULTS.base;

function seen(x: number, y: number, z: number): Vec {
  const d = [x - EYE[0], y - EYE[1], z - EYE[2]] as const;
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}
const away = (p: Place): number => Math.hypot(p[0]! - EYE[0], p[2]! - EYE[2]);

/** The engine's walk in short: a smooth closed path measured by distance, with halts eased in and out and a wandering pace. */
class Walker {
  readonly round: number;
  readonly cycle: number;
  private readonly w: Walk;
  private readonly points: Vector3[];
  private readonly far: number[] = [0];
  private readonly legs: { from: number; length: number; into: number; out: number; seconds: number }[];
  private readonly stops: { at: number; for: number }[];

  constructor(
    inst: Instance,
    private readonly mood: number,
  ) {
    const w = inst.walk!;
    this.w = w;
    const all = [inst.position, ...w.via, w.to].map((p) => new Vector3(p[0], p[1], p[2]));
    this.points = new CatmullRomCurve3(all, true, 'centripetal').getSpacedPoints(all.length * 48);
    for (let i = 1; i < this.points.length; i++) this.far.push(this.far[i - 1]! + this.points[i]!.distanceTo(this.points[i - 1]!));
    this.round = this.far[this.far.length - 1]!;
    this.stops = [...(w.stops ?? [])].sort((a, b) => a.at - b.at);
    const marks = [0, ...this.stops.map((s) => s.at), 1];
    const ease = w.ease ?? 1.2;
    this.legs = marks.slice(1).map((to, k) => {
      const length = (to - marks[k]!) * this.round;
      const into = k > 0 ? ease : 0;
      const out = k < this.stops.length ? ease : 0;
      return { from: marks[k]! * this.round, length, into, out, seconds: length / w.speed + (into + out) / 2 };
    });
    this.cycle = this.legs.reduce((s, l) => s + l.seconds, 0) + this.stops.reduce((s, x) => s + x.for, 0);
  }

  /** No halt is so near the path's seam that easing into it would reach across. */
  get roomAtSeam(): boolean {
    return this.legs.every((l) => l.length >= (this.w.speed * (l.into + l.out)) / 2);
  }

  state(time: number): { distance: number; pace: number } {
    const { w, mood } = this;
    const own = time + (w.stroll ?? 0) * ((0.62 / 0.3632) * Math.sin(0.3632 * time + mood) + (0.38 / 0.885) * Math.sin(0.885 * time + mood * 2.7));
    let t = (((w.phase * this.cycle + own) % this.cycle) + this.cycle) % this.cycle;
    for (const [k, l] of this.legs.entries()) {
      if (t < l.seconds) {
        if (t < l.into) return { distance: l.from + (w.speed * t * t) / (2 * l.into), pace: t / l.into };
        const rest = l.seconds - t;
        if (rest < l.out) return { distance: l.from + l.length - (w.speed * rest * rest) / (2 * l.out), pace: rest / l.out };
        return { distance: l.from + (w.speed * l.into) / 2 + w.speed * (t - l.into), pace: 1 };
      }
      t -= l.seconds;
      const wait = this.stops[k]?.for ?? 0;
      if (t < wait) return { distance: l.from + l.length, pace: 0 };
      t -= wait;
    }
    return { distance: 0, pace: 1 };
  }

  at(time: number, out = new Vector3()): Vector3 {
    const { distance } = this.state(time);
    let lo = 0;
    let hi = this.far.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.far[mid]! <= distance) lo = mid;
      else hi = mid - 1;
    }
    return out.lerpVectors(this.points[lo]!, this.points[lo + 1]!, (distance - this.far[lo]!) / (this.far[lo + 1]! - this.far[lo]!));
  }
}
const walkers = (layer: Slot['layer'], draw = 0): Walker[] => layer.params.instances.filter((i) => i.walk).map((inst, i) => new Walker(inst, ((i * 2.399 + draw * 1.7) % 6.28) + draw));
const [a, b] = [new Vector3(), new Vector3()];

describe('the places kept for models', () => {
  it('say what each is, what to look for and how to find it', () => {
    expect(coming.length).toBeGreaterThanOrEqual(3);
    expect(coming.length).toBeLessThanOrEqual(7);
    const here = new Set(stage.environment.layers.map((l) => l.id));
    const ids = coming.map((s) => s.layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of coming) {
      expect(s.what.length).toBeGreaterThan(80);
      expect(s.lookFor).toMatch(/faces/);
      // Picked already, with its licence and where it lies; or still to be found.
      expect(s.lookFor).toMatch(/CC BY,.*https:\/\/sketchfab\.com\/3d-models\/[0-9a-f]{32}|Not picked yet/);
      expect(s.search.length).toBe(3);
      expect(s.layer.type).toBe('model');
      expect(here.has(s.layer.id)).toBe(false);
      expect(s.layer.params.src).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      for (const e of s.events) expect(e.layer).toBe(s.layer.id);
    }
  });

  it('draw the animals in dots two to four pixels wide where one sees them best', () => {
    for (const s of coming) {
      const { params } = s.layer;
      expect(params.particles.jitter).toBe(0);
      if (params.render !== 'particles') continue;
      const places = params.instances.filter((i) => !i.pass).flatMap((i) => [i.position, ...(i.walk ? [...i.walk.via, i.walk.to] : [])]);
      const pixels = places.map((p) => (params.particles.size / Math.hypot(away(p), base - EYE[1])) * 1410);
      expect(Math.max(...pixels), s.layer.id).toBeGreaterThan(1.8);
      expect(Math.max(...pixels), s.layer.id).toBeLessThan(4);
      // By night they glow, by day they stand in their own colours.
      expect(s.layer.bind.some((x) => x.feature === 'game.daylight' && x.target === 'glow'), s.layer.id).toBe(true);
    }
  });

  it('ask for few dots beside the world’s own, and for a little more light on the ice by night', () => {
    expect(coming.reduce((n, s) => n + s.layer.params.particles.count * s.layer.params.instances.length, 0)).toBeLessThanOrEqual(110_000);
    // Solid ice stands dark against a moonlit sky; the glitter on it has to say what it is.
    const solid = coming.filter((s) => s.layer.params.render !== 'particles');
    expect(solid.map((s) => s.layer.id)).toEqual(['glacier', 'icebergs', 'ice-towers']);
    for (const s of solid) expect(s.layer.bind.some((x) => x.feature === 'game.night' && x.target === 'brightness'), s.layer.id).toBe(true);
  });

  it('stay beside the board and in the picture', () => {
    for (const s of coming)
      for (const i of s.layer.params.instances) {
        if (i.pass) continue;
        const [x, y, z] = i.position as [number, number, number];
        const v = seen(x, i.snapToGround === false ? y : base + 1, z);
        expect(openness(v), `${s.layer.id} at ${x}, ${z}`).toBeGreaterThan(0.55);
        expect(inPicture(v, 2560 / 1080), `${s.layer.id} at ${x}, ${z}`).toBe(true);
      }
  });
});

describe('those that walk', () => {
  const columns = [slot('adelies'), slot('chicks')];

  it('stay on the ice, off the water and beside the board', () => {
    for (const layer of columns)
      for (const w of walkers(layer)) {
        expect(w.roomAtSeam).toBe(true);
        for (let t = 0; t < w.cycle; t += 0.5) {
          w.at(t, a);
          expect(field.lead(a.x, a.z), `${layer.id} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeGreaterThan(0.5);
          expect(openness(seen(a.x, base + 1, a.z)), layer.id).toBeGreaterThan(0.55);
          // Nothing to climb but wind-carved snow: a step rises less than half its length.
          w.at(t + 0.5, b);
          const step = Math.hypot(b.x - a.x, b.z - a.z);
          if (step > 0.3) expect(Math.abs(field.height(b.x, b.z) - field.height(a.x, a.z)) / step).toBeLessThan(0.5);
        }
      }
  });

  it('keep company for hours: one round takes each of a column the same time', () => {
    for (const layer of columns) {
      const all = walkers(layer);
      const file = all.filter((w) => Math.abs(w.round - all[0]!.round) < 1e-6);
      expect(file.length).toBeGreaterThanOrEqual(6);
      const rounds = (3 * 3600) / file[0]!.cycle;
      for (const w of file) expect(Math.abs(w.cycle - file[0]!.cycle) * rounds).toBeLessThan(0.6);
    }
  });

  it('never walk into one another', () => {
    for (const layer of columns)
      for (const draw of [0, 1, 2]) {
        const all = walkers(layer, draw);
        // A penguin is two fifths as thick as it is tall.
        const room = 0.4 * Math.max(...layer.params.instances.map((i) => i.scale));
        let least = Infinity;
        for (let t = 0; t < 400; t += 0.5) for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) least = Math.min(least, all[i]!.at(t, a).distanceTo(all[k]!.at(t, b)));
        expect(least, layer.id).toBeGreaterThan(room);
      }
  });

  it('walk most of the time and halt together, but not to the second', () => {
    const file = walkers(slot('adelies')).slice(0, 11);
    let walking = 0;
    let some = 0;
    for (let t = 0; t < 400; t += 0.5) {
      const moving = file.filter((w) => w.state(t).pace > 0.3).length;
      walking += moving / file.length / 800;
      if (moving > 0 && moving < file.length) some++;
    }
    expect(walking).toBeGreaterThan(0.45);
    expect(walking).toBeLessThan(0.8);
    expect(some).toBeGreaterThan(10);
  });
});

describe('those that lie, stand or fly', () => {
  it('has the seals at the edge of the water, on the ice', () => {
    for (const { position: p } of slot('seals').params.instances) {
      const lead = field.lead(p[0]!, p[2]!);
      expect(lead, `seal at ${p[0]}, ${p[2]}`).toBeGreaterThan(0.6);
      expect(lead, `seal at ${p[0]}, ${p[2]}`).toBeLessThan(4.5);
    }
  });

  it('leaves the penguins their way', () => {
    const file = walkers(slot('adelies'));
    for (const { position: p } of slot('seals').params.instances) for (const w of file) for (let t = 0; t < w.cycle; t += 1) expect(w.at(t, a).distanceTo(b.set(p[0]!, 0, p[2]!))).toBeGreaterThan(5);
  });

  it('keeps the tall ice far out and its peaks below the sundogs', () => {
    for (const id of ['glacier', 'icebergs', 'ice-towers'])
      for (const { position: p, scale } of slot(id).params.instances) {
        expect(away(p), id).toBeGreaterThan(id === 'ice-towers' ? 100 : 200);
        const v = seen(p[0]!, base + scale, p[2]!);
        expect(Math.abs(azimuthOf(v)), id).toBeGreaterThan(24);
        // The parhelic circle stands at the light's own height, three to five degrees up.
        expect((Math.asin(v[1]) * 180) / Math.PI, id).toBeLessThan(6);
      }
  });

  it('flies the petrels over the leads, clear of ice and board, smoothly round and round', () => {
    const { instances } = slot('petrels').params;
    expect(instances.filter((i) => i.pass).length).toBe(1);
    for (const w of walkers(slot('petrels'))) {
      let before = w.at(0, a).clone();
      let heading: number | null = null;
      for (let t = 0.1; t < w.cycle + 1; t += 0.1) {
        const now = w.at(t, b).clone();
        expect(now.y).toBeGreaterThan(base + 6);
        expect(openness(seen(now.x, now.y, now.z))).toBeGreaterThan(0.55);
        const turned = Math.atan2(now.x - before.x, now.z - before.z);
        if (heading !== null) {
          const d = turned - heading;
          expect(Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI)))).toBeLessThan(0.2);
        }
        heading = turned;
        before = now;
      }
    }
  });
});
