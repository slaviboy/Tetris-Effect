import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { baitfish, HunterTrack } from './baitBall';
import { shoals } from './lanterns';
import stage from './stage.json';
import { aroundWell, ballPoint, clearOfWell, onCpu as m, riverPoint, ringPoint, shyFrom, WELL, type Ring, type River, type Vec } from './water';

const EYE = 31;
interface Layer {
  id: string;
  type: string;
  params: Record<string, unknown>;
}
const layers = (stage as unknown as { environment: { layers: Layer[] } }).environment.layers;
const layer = (id: string): Layer => {
  const l = layers.find((x) => x.id === id);
  if (!l) throw new Error(`no layer ${id}`);
  return l;
};
/** How far from the middle of the board something is seen, in half widths and heights of the well. */
const seen = (p: Vec<number>): number => {
  const near = EYE / Math.max(EYE - p[2], 1);
  return Math.hypot((p[0] * near) / WELL.x, (p[1] * near) / WELL.y);
};
const apart = (a: Vec<number>, b: Vec<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const params = layer('lanterns').params as { rivers: { center: Vec<number>; radius: Vec<number>; speed: number; width: number; clockwise?: boolean }[]; ring: { center: Vec<number>; radius: [number, number]; squash: number; depth: number; speed: number } };
const rivers: River<number>[] = params.rivers.map((r, i) => ({ center: r.center, radius: r.radius, width: r.width, phase: [i + 0.3, i * 2.1 + 1, i * 1.7 + 2], turn: ((r.clockwise ? -1 : 1) * r.speed) / ((r.radius[0] + r.radius[2]) / 2) }));
const ring: Ring<number> = { center: params.ring.center, inner: params.ring.radius[0], outer: params.ring.radius[1], squash: params.ring.squash, depth: params.ring.depth, turn: params.ring.speed };

describe('the water around the well', () => {
  it('leads everything around the board, wherever it would have passed', () => {
    const rand = seeded(3);
    for (let i = 0; i < 2000; i++) {
      const p: Vec<number> = [(rand() - 0.5) * 60, (rand() - 0.5) * 50, -8 - rand() * 110];
      const q = aroundWell(m, p, EYE);
      if (seen(p) > 0.02) expect(seen(q)).toBeGreaterThanOrEqual(0.999);
      expect(q[2]).toBe(p[2]);
      // Far from the board it is hardly moved.
      if (seen(p) > 4) expect(apart(p, q)).toBeLessThan(0.05 * Math.hypot(p[0], p[1]));
    }
  });

  it('neither thins nor piles up what it moves (areas are kept)', () => {
    const e = 1e-4;
    for (const [x, y] of [[1, 1], [6, 2], [-9, 14], [22, -7]] as const) {
      const at = (dx: number, dy: number): Vec<number> => aroundWell(m, [x + dx, y + dy, -40], EYE);
      const [a, b, c] = [at(0, 0), at(e, 0), at(0, e)];
      const area = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (e * e);
      expect(area).toBeGreaterThan(0.98);
      expect(area).toBeLessThan(1.02);
    }
  });

  it('dims what is squeezed along the edge, so that the well is never outlined', () => {
    expect(clearOfWell(m, aroundWell(m, [0.6, 0.6, -40], EYE), EYE)).toBeLessThan(0.05);
    expect(clearOfWell(m, [60, 10, -40], EYE)).toBe(1);
  });
});

describe('the lanternfish', () => {
  it('swim closed loops at the speed the manifest gives, without a jump', () => {
    rivers.forEach((r, i) => {
      const lane = { along: 0.7, side: 0.8, up: -0.4 };
      expect(apart(riverPoint(m, r, lane, 12), riverPoint(m, r, { ...lane, along: 0.7 + Math.PI * 2 }, 12))).toBeLessThan(1e-6);
      let sum = 0;
      let fastest = 0;
      const n = 600;
      for (let k = 0; k < n; k++) {
        const t = k * 0.2;
        const v = apart(riverPoint(m, r, lane, t), riverPoint(m, r, lane, t + 0.02)) / 0.02;
        sum += v;
        fastest = Math.max(fastest, v);
      }
      expect(sum / n, `river ${i}`).toBeGreaterThan(params.rivers[i]!.speed * 0.6);
      expect(fastest, `river ${i}`).toBeLessThan(params.rivers[i]!.speed * 2.2);
    });
  });

  it('never winds the same way twice', () => {
    const r = rivers[0]!;
    const lane = { along: 1, side: 0, up: 0 };
    const lap = (Math.PI * 2) / Math.abs(r.turn);
    expect(apart(riverPoint(m, r, lane, 5), riverPoint(m, r, lane, 5 + lap))).toBeGreaterThan(1);
  });

  it('circles the well in a ring that leaves the board free', () => {
    const rand = seeded(9);
    for (let i = 0; i < 1500; i++) {
      const p = ringPoint(m, ring, { angle: rand() * 7, out: rand(), deep: rand() - 0.5 }, rand() * 900);
      // Beside the board it is wide enough by itself; above and below there is no room for it on
      // screen, and the water leads it around.
      if (Math.abs(p[1]) * (EYE / (EYE - p[2])) < 4) expect(seen(p)).toBeGreaterThan(1);
      expect(seen(aroundWell(m, p, EYE))).toBeGreaterThan(1.05);
      expect(p[2]).toBeLessThan(-8);
    }
  });

  it('keeps in shoals with open water between them', () => {
    const at = shoals(6000, 77);
    expect(shoals(6000, 77)).toEqual(at);
    const bins = new Array<number>(36).fill(0);
    for (const a of at) {
      const k = Math.floor((((a / (Math.PI * 2)) % 1) + 1) % 1 * 36);
      bins[k] = (bins[k] ?? 0) + 1;
    }
    const even = at.length / 36;
    expect(Math.max(...bins)).toBeGreaterThan(even * 2);
    expect(Math.min(...bins)).toBeLessThan(even * 0.4);
    // Nowhere empty: a few swim alone.
    expect(Math.min(...bins)).toBeGreaterThan(0);
  });
});

describe('the bait ball', () => {
  const ball = layer('bait-ball').params as { center: Vec<number>; radius: number; speed: number; hunter: { layer: string; child: number; snout: number; height: number; girth: number; wake: number } };
  const fish = baitfish(800, ball.radius, ball.speed, 3);
  const of = (i: number) => ({ lat: fish[i * 4]!, start: fish[i * 4 + 1]!, shell: fish[i * 4 + 2]!, turn: fish[i * 4 + 3]! });

  it('keeps together while it bulges, and no fish outruns itself', () => {
    let widest = 0;
    let narrowest = Infinity;
    for (let t = 0; t < 120; t += 6) {
      let reach = 0;
      for (let i = 0; i < 400; i++) {
        const p = ballPoint(m, ball.radius, of(i), t);
        reach = Math.max(reach, Math.hypot(...p));
        const v = apart(p, ballPoint(m, ball.radius, of(i), t + 0.02)) / 0.02;
        expect(v).toBeLessThan(ball.speed * 5);
      }
      widest = Math.max(widest, reach);
      narrowest = Math.min(narrowest, reach);
    }
    expect(widest).toBeLessThan(ball.radius * 1.55);
    // It is not a sphere that turns: its outline changes.
    expect(widest / narrowest).toBeGreaterThan(1.04);
  });

  it('opens around the hunter and closes behind it', () => {
    const h = { snout: [0, 0, 0] as Vec<number>, way: [0, 0, 1] as Vec<number>, girth: ball.hunter.girth, wake: ball.hunter.wake };
    const rand = seeded(5);
    for (let i = 0; i < 1500; i++) {
      const p: Vec<number> = [(rand() - 0.5) * 20, (rand() - 0.5) * 20, (rand() - 0.6) * 40];
      const { at, alarm } = shyFrom(m, p, h);
      const s = Math.min(1, Math.max(0, -p[2] / h.wake));
      const axis: Vec<number> = [0, 0, -s * h.wake];
      if (apart(p, axis) > 0.05) expect(apart(at, axis)).toBeGreaterThanOrEqual(h.girth * (1 - s * s) * 0.999);
      expect(alarm).toBeGreaterThanOrEqual(0);
      expect(alarm).toBeLessThanOrEqual(1);
    }
    // Far away nothing stirs; past the end of its wake the water has closed.
    expect(apart(shyFrom(m, [0, 40, 0], h).at, [0, 40, 0])).toBeLessThan(0.02);
    expect(apart(shyFrom(m, [0.5, 0.5, -h.wake - 0.1], h).at, [0.5, 0.5, -h.wake - 0.1])).toBeLessThan(1e-3);
  });

  it('follows the hunter smoothly and forgets it when it is gone', () => {
    const track = new HunterTrack();
    const at = new Vector3();
    for (let i = 0; i < 120; i++) track.update(at.set(i * 0.1, 0, 0), 1 / 60, 4, 0.12);
    expect(track.way.x).toBeGreaterThan(0.99);
    expect(track.snout.x).toBeCloseTo(119 * 0.1 + 4, 1);
    // Where it was a moment ago: what makes the fish dart away from it.
    expect(track.snout.x - track.before.x).toBeCloseTo(6 * 0.12, 2);
    // A jump to the start of its path is not a dash across the shoal.
    track.update(at.set(-400, 0, 0), 1 / 60, 4, 0.12);
    expect(track.way.x).toBeGreaterThan(0.99);
    track.update(null, 1 / 60, 4, 0.12);
    expect(track.snout.length()).toBeGreaterThan(1000);
  });

  it('is really visited: the hunter of the manifest swims through its heart, clear of the well', () => {
    const hunter = layer(ball.hunter.layer).params as { instances: { position: Vec<number>; walk: { to: Vec<number>; via: Vec<number>[]; closed: boolean } }[] };
    const { position, walk } = hunter.instances[ball.hunter.child]!;
    const points = [position, ...walk.via, walk.to];
    expect(walk.closed).toBe(true);
    let nearest = Infinity;
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length]!;
      for (let k = 0; k < 20; k++) {
        const p = [0, 1, 2].map((c) => a[c]! + ((b[c]! - a[c]!) * k) / 20) as unknown as Vec<number>;
        nearest = Math.min(nearest, apart([p[0], p[1] + ball.hunter.height, p[2]], ball.center));
        expect(seen(p)).toBeGreaterThan(1.3);
      }
    });
    expect(nearest).toBeLessThan(ball.radius * 0.35);
  });
});

describe('the creatures of the manifest', () => {
  it('leave a trail, hold their course and hide what is behind them', () => {
    for (const id of ['mantas', 'manta-pass']) {
      const p = layer(id).params as { animation: { hold?: string }; particles: { occlude?: unknown; glow: { trail?: unknown; pulse?: { stroke: number } } } };
      // The clip somersaults: without this a cruising manta tumbles along its path.
      expect(p.animation.hold).toBe('master_ctrl');
      expect(p.particles.glow.trail).toBeTruthy();
      // Two beats of the wings in the clip, a band of light for each.
      expect(p.particles.glow.pulse?.stroke).toBe(2);
      expect(p.particles.occlude).toBeTruthy();
    }
  });

  it('keep clear of the well', () => {
    for (const id of ['mantas', 'anglerfish']) {
      const p = layer(id).params as { instances: { position: Vec<number>; walk?: { to: Vec<number>; via: Vec<number>[] } }[] };
      for (const i of p.instances) for (const q of [i.position, ...(i.walk ? [...i.walk.via, i.walk.to] : [])]) expect(seen(q), `${id} at ${q.join(', ')}`).toBeGreaterThan(1.05);
    }
  });
});
