import { describe, expect, it } from 'vitest';
import { currentsAt } from '@prismfall/sdk';
import { TREES, type Home } from './grove';
import { along, clearOf, EYE, felt, FOLDED, GROUND, HABITS, nearestOn, Num, openness, place, pose, RIVER, RIVER_COMES, sinceTouched, SPREAD, STREAM, sunOn, trembling, wingAngle, type Flood, type Grove, type Insect, type Passing, type Placed, type Val, type Vec } from './motion';
import { clusters, homes, monarchSwarm } from './swarm';

const H = HABITS;
const n = (v: number): Num => new Num(v);
const num = (v: Val): number => (v as Num).v;
const vec = (x: number, y: number, z: number): Vec => ({ x: n(x), y: n(y), z: n(z) });
const apart = (a: Vec, b: Vec): number => Math.hypot(num(a.x) - num(b.x), num(a.y) - num(b.y), num(a.z) - num(b.z));
const dot = (a: Vec, b: Vec): number => num(a.x) * num(b.x) + num(a.y) * num(b.y) + num(a.z) * num(b.z);

/** The real grove, and a few of its insects taken evenly from the list. */
const grown = homes(monarchSwarm.schema.parse({}), 1);
const near = [...grown.near, ...grown.fine, ...grown.mid];
const some = (list: readonly Home[], count: number, from = 0): Home[] => Array.from({ length: count }, (_, i) => list[(from + Math.floor((i * list.length) / count)) % list.length] as Home);

const joins = TREES.map((t) => ({ river: nearestOn(RIVER, Math.abs(t.x), 0, t.z, RIVER_COMES), stream: nearestOn(STREAM, Math.abs(t.x), 0, t.z) }));
/** One insect as the shader sees it; `mood` is what its tree is doing. */
const insect = (h: Home, mood: { front?: number; active?: number; lift?: number } = {}): Insect => ({
  home: vec(h.x, h.y, h.z),
  size: n(h.size),
  out: n(h.out),
  lean: n(h.lean),
  lie: n(h.lie),
  climb: n(h.climb),
  a: n(h.a),
  b: n(h.b),
  wake: n(h.wake),
  radius: n(h.radius),
  reach: n(h.lie > 0.5 ? -1 : h.reach),
  tip: n(h.tip),
  front: n(mood.front ?? 0),
  active: n(mood.active ?? 0),
  lift: n(mood.lift ?? 1000),
  join: n(joins[h.tree]!.river),
  joinStream: n(joins[h.tree]!.stream),
  roams: n(TREES[h.tree]!.size === 'far' ? 0 : 1),
  deep: n(h.deep),
  shade: n(h.shade),
  arrive: n((Math.log(Math.max(9, Math.hypot(h.x, h.y, h.z)) / 9) / Math.log(500 / 9)) * 2.8),
});

const never: Flood = { start: n(-1000), share: n(0) };
const air = (at: Vec, t: Val): Vec => {
  const o = { x: 0, y: 0, z: 0 };
  currentsAt(num(at.x), num(at.y), num(at.z), num(t), o);
  return vec(o.x, o.y, o.z);
};
const grove = (time: number, more: Partial<Grove> = {}): Grove => ({ time: n(time), turn: n(time / H.breathPeriod), breath: n(1), bask: n(1), wind: n(1), calm: n(1), clears: [], locks: [], rivers: [never, never], air, ...more });
const day = { front: 1.25, active: 0.4 };

/** Follows insects from `from` for `seconds` and hands over every two frames in a row. */
function follow(list: readonly Home[], mood: (t: number) => Parameters<typeof insect>[1], more: Partial<Grove>, from: number, seconds: number, hz: number, see: (now: Placed, before: Placed, h: Home, t: number) => void): void {
  for (const h of list) {
    let before: Placed | null = null;
    for (let k = 0; k <= seconds * hz; k++) {
      const t = from + k / hz;
      const now = place(insect(h, mood(t)), grove(t, more), H);
      if (before) see(now, before, h, t);
      before = now;
    }
  }
}

describe('at rest', () => {
  it('an insect hangs at its home, and only the wind in the bough moves it a little', () => {
    for (const h of some([...near, ...grown.far], 60)) {
      for (const t of [10, 33.3, 71.9]) {
        const at = place(insect(h), grove(t), H);
        expect(num(at.aloft)).toBeCloseTo(0, 4);
        expect(apart(at.at, vec(h.x, h.y, h.z))).toBeLessThan(H.sway * 1.71 + 1e-3);
      }
    }
  });

  it('it clings with its head up and its belly to the bark, or sits flat on the ground', () => {
    for (const h of [...some(near, 40), ...grown.mid.filter((x) => x.lie === 1).slice(0, 8)]) {
      const q = pose(insect(h), grove(50), H, n(0));
      if (h.lie === 1) {
        expect(num(q.back.y)).toBeGreaterThan(0.9);
        expect(Math.abs(num(q.head.y))).toBeLessThan(0.3);
      } else {
        expect(num(q.head.y)).toBeGreaterThan(0.9);
        // Leant over on its neighbour, never further than flat on its side.
        expect(num(q.back.x) * Math.cos(h.out) + num(q.back.z) * Math.sin(h.out)).toBeGreaterThan(0.2);
      }
    }
  });
});

describe('by day', () => {
  it('take-off, flight and landing are one path, and every round ends where it began', () => {
    const flew = new Set<Home>();
    const rested = new Set<Home>();
    follow([...some(near, 9), ...some(grown.far, 3)], () => ({ ...day, active: 0.9 }), {}, 100, 30, 30, (now, before, h) => {
      expect(apart(now.at, before.at) * 30).toBeLessThan(34);
      expect(Math.abs(num(now.aloft) - num(before.aloft))).toBeLessThan(0.08);
      if (num(now.aloft) > 0.9) flew.add(h);
      if (num(now.aloft) < 1e-4) {
        rested.add(h);
        expect(apart(now.at, vec(h.x, h.y, h.z))).toBeLessThan(0.3);
      }
    });
    expect(flew.size).toBeGreaterThan(9);
    expect(rested.size).toBeGreaterThan(8);
  });

  it('nobody flies before the board or into the ground', () => {
    const list = some([...near, ...grown.far], 150);
    let aloft = 0;
    for (const h of list) {
      for (let t = 100; t < 160; t += 7.3) {
        const at = place(insect(h, { ...day, active: 0.7 }), grove(t), H);
        if (num(at.aloft) < 0.6) continue;
        aloft++;
        // The edge is soft: a wingspan at the most.
        expect(Math.abs(num(at.at.x))).toBeGreaterThan(num(clearOf(at.at.z)) - 1.2);
        expect(num(at.at.y)).toBeGreaterThan(GROUND);
      }
    }
    expect(aloft).toBeGreaterThan(200);
  });

  it('the share in the air follows the share that is asked for, and is small at night', () => {
    const list = some(near, 160);
    const up = (active: number): number => {
      let count = 0;
      for (const h of list) for (const t of [100, 117, 141]) if (num(place(insect(h, { front: 1.25, active }), grove(t), H).aloft) > 0.3) count++;
      return count / (list.length * 3);
    };
    const [night, some3, many] = [up(0.016), up(0.3), up(0.6)];
    expect(night).toBeLessThan(0.05);
    expect(some3).toBeGreaterThan(0.12);
    expect(many).toBeGreaterThan(some3 * 1.4);
    expect(many).toBeLessThan(0.75);
  });
});

describe('when the sun comes down a tree', () => {
  it('it touches the crown first and the foot last, and each insect a little apart from its neighbour', () => {
    const tree = near.filter((h) => TREES[h.tree]!.id === 'left-gate').sort((a, b) => a.wake - b.wake);
    const since = (h: Home): number => num(sinceTouched(insect(h, { lift: 6 }), H));
    const mean = (list: readonly Home[]): number => list.reduce((s, h) => s + since(h), 0) / list.length;
    const tenth = Math.floor(tree.length / 10);
    expect(mean(tree.slice(0, tenth))).toBeGreaterThan(2);
    expect(mean(tree.slice(-tenth))).toBeLessThan(-3);
    // The light itself: the crown is bright while the foot is still dark.
    expect(num(sunOn(insect(tree[0]!, { front: 0.5 })))).toBe(1);
    expect(num(sunOn(insect(tree.at(-1)!, { front: 0.5 })))).toBe(0);
    expect(num(sunOn(insect(tree.at(-1)!, { front: 1.25 })))).toBe(1);
    expect(num(sunOn(insect(tree[0]!, { front: 0 })))).toBe(0);
  });

  it('a share of the tree lifts off behind the light, from the top downwards, and settles again', () => {
    const list = some(near.filter((h) => TREES[h.tree]!.id === 'right-gate'), 130);
    let lifted = 0;
    let early = 0;
    for (const h of list) {
      let first = -1;
      for (let t = 0; t <= 26 && first < 0; t += 0.5) if (num(place(insect(h, { lift: t, front: Math.min(1.25, t / 12) }), grove(200 + t), H).aloft) > 0.4) first = t;
      if (first < 0) continue;
      lifted++;
      expect(first - h.wake * H.wakeSeconds).toBeGreaterThan(1);
      expect(first - h.wake * H.wakeSeconds).toBeLessThan(4.5);
      if (h.wake < 0.5) early++;
      expect(num(place(insect(h, { lift: 26, front: 1.25 }), grove(226), H).aloft)).toBeCloseTo(0, 4);
    }
    expect(lifted / list.length).toBeGreaterThan(H.wakeShare - 0.13);
    expect(lifted / list.length).toBeLessThan(H.wakeShare + 0.13);
    expect(early).toBeGreaterThan(0);
  });

  it('it trembles before it goes, and is still again soon', () => {
    const h = near.find((x) => x.wake < 0.05)!;
    const shake = (lift: number): number => num(trembling(insect(h, { lift }), grove(10), H));
    expect(shake(0)).toBe(0);
    expect(Math.max(...[1.5, 2, 2.5, 3, 3.5].map(shake))).toBeGreaterThan(0.08);
    expect(shake(12)).toBe(0);
  });
});

describe('when a clear passes', () => {
  const clear = (share: number): Passing => ({ start: n(100), share: n(share), open: n(1), long: n(4.4) });
  const list = some([...near, ...grown.far], 170);

  it('the wings open where its front is, all at once there, and not before', () => {
    for (const h of list.slice(0, 80)) {
      const i = insect(h);
      const arrive = num(i.arrive);
      const open = (t: number, clears: Passing[]): number => num(openness(i, grove(100 + t, { clears }), H));
      expect(open(arrive - 0.02, [clear(0.2)])).toBeCloseTo(open(arrive - 0.02, []), 6);
      expect(open(arrive + 0.8, [clear(0.2)])).toBeGreaterThan(0.85);
      expect(open(arrive + 3.2, [clear(0.2)])).toBeCloseTo(open(arrive + 3.2, []), 3);
    }
    // The near trees feel it first.
    const far = grown.far[0]!;
    expect(num(insect(near[0]!).arrive)).toBeLessThan(num(insect(far).arrive) - 0.4);
  });

  it('its share of them lifts off, circles and comes back to the same place', () => {
    const goes = (h: Home, share: number, t: number): number => {
      const i = insect(h);
      return num(place(i, grove(100 + num(i.arrive) + t, { clears: [clear(share)] }), H).aloft);
    };
    const one = list.filter((h) => goes(h, 0.12, 2) > 0.5);
    const three = list.filter((h) => goes(h, 0.28, 2) > 0.5);
    expect(one.length / list.length).toBeGreaterThan(0.05);
    expect(one.length / list.length).toBeLessThan(0.2);
    expect(three.length / list.length).toBeGreaterThan(0.18);
    expect(three.length / list.length).toBeLessThan(0.4);
    // More lines take more of them, not others.
    for (const h of one) expect(three).toContain(h);
    for (const h of three) expect(goes(h, 0.28, 5)).toBeCloseTo(0, 4);
  });

  it('nobody is torn off the tree: they leave and return softly', () => {
    let fastest = 0;
    follow(some(near, 12, 5), () => ({ front: 1.25 }), { clears: [clear(1)] }, 100, 8, 60, (now, before) => {
      fastest = Math.max(fastest, apart(now.at, before.at) * 60);
      expect(Math.abs(num(now.aloft) - num(before.aloft))).toBeLessThan(0.06);
    });
    expect(fastest).toBeGreaterThan(3);
    expect(fastest).toBeLessThan(30);
  });
});

describe('when a piece lands', () => {
  const [x, y, z] = clusters([...grown.near, ...grown.fine])[0][0]!;
  const at = vec(x, y, z);
  const around = near.filter((h) => TREES[h.tree]!.id === 'left-gate').map((h) => ({ h, far: Math.hypot(h.x - x, h.y - y, h.z - z) }));
  const close = around.filter((x) => x.far < 3).map((x) => x.h);
  const away = around.filter((x) => x.far > H.lockReach + 1).map((x) => x.h);
  const locks = [{ at, start: n(100) }];

  it('the cluster next to it shivers and opens, and no other', () => {
    expect(close.length).toBeGreaterThan(20);
    expect(away.length).toBeGreaterThan(200);
    for (const h of some(close, 20)) {
      expect(num(felt(insect(h), locks[0]!, H.lockReach))).toBeGreaterThan(0.6);
      expect(num(openness(insect(h), grove(100.5, { locks }), H))).toBeGreaterThan(0.45);
      expect(num(trembling(insect(h), grove(100.2, { locks }), H))).toBeGreaterThan(0.1);
    }
    for (const h of some(away, 30)) {
      expect(num(felt(insect(h), locks[0]!, H.lockReach))).toBe(0);
      expect(num(openness(insect(h), grove(100.5, { locks }), H))).toBe(num(openness(insect(h), grove(100.5), H)));
      expect(num(trembling(insect(h), grove(100.2, { locks }), H))).toBe(0);
    }
  });

  it('a few let go and are back in their places within four seconds', () => {
    const list = some(close, 60);
    const up = (t: number): number => list.filter((h) => num(place(insect(h), grove(100 + t, { locks }), H).aloft) > 0.3).length / list.length;
    expect(up(1.2)).toBeGreaterThan(0.02);
    expect(up(1.2)).toBeLessThan(H.lockShare * 2);
    expect(up(4)).toBe(0);
  });
});

describe("the QUAD's river", () => {
  const rivers = [{ start: n(100), share: n(0.5) }, never] as const;
  const list = some(near, 150);
  const away = (h: Home, t: number): boolean => apart(place(insect(h), grove(100 + t, { rivers }), H).at, vec(h.x, h.y, h.z)) > 6;
  const riders = list.filter((h) => away(h, 6));

  it('empties the near and middle trees by about half, and they fill again', () => {
    expect(list.filter((h) => away(h, 0.5))).toHaveLength(0);
    expect(riders.length / list.length).toBeGreaterThan(0.4);
    expect(riders.length / list.length).toBeLessThan(0.75);
    expect(list.filter((h) => away(h, 16))).toHaveLength(0);
    // The specks at the back stay where they are.
    for (const h of some(grown.far, 30)) expect(away(h, 6)).toBe(false);
  });

  it('comes past the board, round the camera and away over the crowns, each side by itself', () => {
    let closest = Infinity;
    let behind = -Infinity;
    let highest = -Infinity;
    let fastest = 0;
    follow(some(riders, 14), () => ({}), { rivers }, 100, 16, 30, (now, before, h) => {
      const [x, y, z] = [num(now.at.x), num(now.at.y), num(now.at.z)];
      fastest = Math.max(fastest, apart(now.at, before.at) * 30);
      expect(Math.sign(x)).toBe(Math.sign(h.x));
      if (num(now.aloft) > 0.8) expect(Math.abs(x)).toBeGreaterThan(num(clearOf(now.at.z)) - 1.2);
      expect(y).toBeGreaterThan(GROUND - 0.2);
      closest = Math.min(closest, Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z));
      behind = Math.max(behind, z);
      highest = Math.max(highest, y);
    });
    expect(closest).toBeLessThan(24);
    // Nothing in the lens.
    expect(closest).toBeGreaterThan(7);
    expect(behind).toBeGreaterThan(18);
    expect(highest).toBeGreaterThan(20);
    expect(fastest).toBeLessThan(135);
  });

  it('a second one takes the other half', () => {
    const other = [never, { start: n(100), share: n(0.5) }] as const;
    const both = riders.filter((h) => apart(place(insect(h), grove(106, { rivers: other }), H).at, vec(h.x, h.y, h.z)) > 6);
    expect(both).toHaveLength(0);
  });
});

describe('how it holds itself', () => {
  it('three axes at right angles, at rest, in the air and between', () => {
    for (const h of some(near, 25)) {
      for (const t of [100, 109.7, 121.3, 133.1]) {
        const q = pose(insect(h, { ...day, active: 0.9 }), grove(t), H, n(0.3));
        for (const axis of [q.head, q.back, q.right]) expect(dot(axis, axis)).toBeCloseTo(1, 5);
        expect(dot(q.head, q.back)).toBeCloseTo(0, 5);
        expect(dot(q.head, q.right)).toBeCloseTo(0, 5);
        expect(dot(q.back, q.right)).toBeCloseTo(0, 5);
      }
    }
  });

  it('flies head first and right side up', () => {
    let checked = 0;
    for (const h of some(near, 60)) {
      for (const t of [100, 118.4]) {
        const i = insect(h, { ...day, active: 0.9 });
        const q = pose(i, grove(t), H, n(0));
        const next = place(i, grove(t + 0.05), H);
        const [vx, vz] = [(num(next.at.x) - num(q.at.x)) / 0.05, (num(next.at.z) - num(q.at.z)) / 0.05];
        const speed = Math.hypot(vx, vz);
        if (num(q.aloft) < 0.95 || speed < 4) continue;
        checked++;
        const flat = Math.hypot(num(q.head.x), num(q.head.z));
        expect((num(q.head.x) * vx + num(q.head.z) * vz) / (flat * speed)).toBeGreaterThan(0.4);
        expect(num(q.back.y)).toBeGreaterThan(0.3);
      }
    }
    expect(checked).toBeGreaterThan(15);
  });

  it('turns as a butterfly does: quickly, but it never flips over', () => {
    const turned = (a: Vec, b: Vec): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
    let frames = 0;
    let quick = 0;
    for (const h of some(near, 8, 17)) {
      let head: Vec | null = null;
      let back: Vec | null = null;
      for (let k = 0; k <= 16 * 60; k++) {
        const t = 100 + k / 60;
        const q = pose(insect(h, { ...day, active: 0.8 }), grove(t), H, n(0.2));
        if (head && back) {
          frames++;
          if (Math.max(turned(q.head, head), turned(q.back, back)) * 60 > (900 * Math.PI) / 180) quick++;
        }
        [head, back] = [q.head, q.back];
      }
    }
    expect(quick / frames).toBeLessThan(0.002);
  });
});

describe('the breath of a sleeping cluster', () => {
  const road = (reach: number): Insect[] => some(near, 50).map((h) => ({ ...insect(h), reach: n(reach), home: vec(-20, 0, -10) }));
  const mean = (list: readonly Insect[], turn: number, more: Partial<Grove> = {}): number => list.reduce((s, i) => s + num(openness(i, { ...grove(40 + turn * H.breathPeriod, more), turn: n(turn) }, H)), 0) / list.length;

  it('runs up the trunk and out along the boughs', () => {
    /** When in a breath the insects at `reach` are open, 0..1. */
    const when = (reach: number): number => {
      const list = road(reach);
      let [c, s] = [0, 0];
      for (let k = 0; k < 24; k++) {
        const open = mean(list, 8 + k / 24);
        c += open * Math.cos((k / 24) * 2 * Math.PI);
        s += open * Math.sin((k / 24) * 2 * Math.PI);
      }
      return (Math.atan2(s, c) / (2 * Math.PI) + 1) % 1;
    };
    const later = (a: number, b: number): number => (when(b) - when(a) + 1) % 1;
    // A quarter of a wave further up it is about a quarter of a breath later.
    for (const [a, b] of [[0, 6], [6, 12], [12, 18], [18, 24]] as const) {
      expect(later(a, b)).toBeGreaterThan(0.08);
      expect(later(a, b)).toBeLessThan(0.42);
    }
  });

  it('never opens all of them at once and never leaves them all shut', () => {
    const list = some(near, 200).map((h) => insect(h));
    const seen: number[] = [];
    for (let k = 0; k < 16; k++) seen.push(mean(list, 8 + k / 8));
    expect(Math.min(...seen)).toBeGreaterThan(0.05);
    expect(Math.max(...seen)).toBeLessThan(0.55);
    // One insect, on the other hand, goes from folded to well open and back.
    const one = Array.from({ length: 40 }, (_, k) => num(openness(list[3]!, { ...grove(40 + k * 0.8), turn: n(8 + (k * 0.8) / H.breathPeriod) }, H)));
    expect(Math.min(...one)).toBeLessThan(0.1);
    expect(Math.max(...one)).toBeGreaterThan(0.35);
  });

  it('is as deep as it is told to be', () => {
    const list = road(9);
    const deep = (breath: number): number => Math.max(...Array.from({ length: 12 }, (_, k) => mean(list, 8 + k / 12, { breath: n(breath) })));
    expect(deep(0)).toBeLessThan(deep(0.6));
    expect(deep(0.6)).toBeLessThan(deep(1));
  });
});

describe('the wings', () => {
  const h = near[100]!;
  const angle = (o: { open?: number; aloft?: number; outer?: number; t?: number }): number => num(wingAngle(insect(h), grove(o.t ?? 50), H, n(o.open ?? 0), n(0), n(o.aloft ?? 0), n(o.outer ?? 0)));

  it('stand folded over the back at rest and lie flat when they open', () => {
    expect(angle({})).toBeCloseTo(FOLDED, 6);
    expect(angle({ open: 1 })).toBeCloseTo(SPREAD, 6);
    expect(angle({ open: 0.5 })).toBeGreaterThan(SPREAD);
    expect(angle({ open: 0.5 })).toBeLessThan(FOLDED);
  });

  it('beat in the air and glide between, the tip behind the root', () => {
    const over = Array.from({ length: 600 }, (_, k) => angle({ aloft: 1, t: 50 + k / 100 }));
    expect(Math.max(...over)).toBeGreaterThan(1);
    expect(Math.min(...over)).toBeLessThan(-0.4);
    // A glide: somewhere they are all but still for a fifth of a second.
    let still = false;
    for (let k = 20; k < over.length && !still; k++) still = Math.max(...over.slice(k - 20, k)) - Math.min(...over.slice(k - 20, k)) < 0.15;
    expect(still).toBe(true);
    // On the way up and in they always beat.
    const rising = Array.from({ length: 100 }, (_, k) => angle({ aloft: 0.4, t: 50 + k / 100 }));
    expect(Math.max(...rising) - Math.min(...rising)).toBeGreaterThan(1.4);
    // Where it is quickest, the tip passes the root's place a hundredth of a second and more after it.
    const pace = (t: number): number => Math.abs(angle({ aloft: 0.4, t: t + 0.001 }) - angle({ aloft: 0.4, t }));
    const quick = Array.from({ length: 200 }, (_, k) => 50 + k / 1000).reduce((best, t) => (pace(t) > pace(best) ? t : best));
    const lag = Array.from({ length: 200 }, (_, k) => k / 1000).find((d) => Math.abs(angle({ aloft: 0.4, outer: 1, t: quick + d }) - angle({ aloft: 0.4, outer: 0, t: quick })) < 0.05);
    expect(lag).toBeGreaterThan(0.01);
    expect(lag).toBeLessThan(0.05);
  });

  it('go from rest into the beat without a jump', () => {
    let last = angle({ aloft: 0 });
    for (let k = 1; k <= 60; k++) {
      const now = angle({ aloft: k / 60, t: 50 + k / 60 });
      expect(Math.abs(now - last)).toBeLessThan(0.95);
      last = now;
    }
    expect(Math.abs(angle({ aloft: 0.01 }) - angle({ aloft: 0 }))).toBeLessThan(0.05);
  });
});

describe('the ways through the air', () => {
  it('close on themselves and pass outside the space kept for the board', () => {
    for (const loop of [RIVER, STREAM]) {
      for (let k = 0; k < 64; k++) {
        const p = along(loop, n(k / 64));
        expect(apart(p, along(loop, n(k / 64 + 1)))).toBeLessThan(1e-6);
        expect(num(p.x)).toBeGreaterThan(num(clearOf(p.z)) + 1);
        expect(num(p.y)).toBeGreaterThan(GROUND + 2);
        expect(num(p.z)).toBeLessThan(EYE.z);
      }
    }
  });

  it('leave room for the board, its frame and the boxes beside it', () => {
    expect(num(clearOf(n(0)))).toBeGreaterThan(31 * Math.tan((14 * Math.PI) / 180));
    let last = num(clearOf(n(EYE.z)));
    expect(last).toBe(0);
    for (let z = EYE.z - 2; z > -90; z -= 2) {
      const now = num(clearOf(n(z)));
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    // Specks in the haze may pass behind it.
    expect(num(clearOf(n(-190)))).toBe(0);
  });

  it('take every near and middle tree along while they come towards the eye', () => {
    TREES.forEach((t, i) => {
      if (t.size === 'far') return;
      expect(joins[i]!.river).toBeLessThan(RIVER_COMES);
      const p = along(RIVER, n(joins[i]!.river));
      expect(Math.hypot(num(p.x) - Math.abs(t.x), num(p.z) - t.z)).toBeLessThan(45);
    });
  });
});
