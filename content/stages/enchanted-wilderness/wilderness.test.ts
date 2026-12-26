import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { CALL, CLUSTERS, GUST, Gust, RUNS, calledAgain, calledAt, runAt } from './air';
import { Beast, CALLS, USED, callAt } from './beasts';
import { treesOf } from './behind';
import { LEAVES, OPENINGS, SHADING, leafBytes, unshaded } from './canopy';
import { placesOf } from './flies';
import { layered } from './fur';
import { floorShape, underBytes, UNDER } from './ground';
import { NATURES } from './herd';
import { AT, LOW, MIST, TO, UP, along, handOver, hours } from './hours';
import { BOUGHS, Shower, boughAt, fallsOf } from './leaves';
import living from './living.json';
import { BACK, BED, BOARD, EYE, FALLEN, FLOOR, HALF, OVER, OWL, ROUND, SCALE, STUMP, TOADSTOOLS, TRUNKS, UNSEEN, atOf, fallenAt, fallenLies, groundAt, longOf, offRound, roundAt, seen, worldOf, type Spot } from './place';
import { fernsOf, free } from './planted';
import stage from './stage.json';
import { ribbons, threadsOf } from './threads';
import { fineOf, standsAt } from './trunks';
import seats from './fungi.json';

const DEG = Math.PI / 180;
const away = (p: Spot): number => Math.hypot(p.x, p.ahead);
/** Degrees to the right and up at which the viewer sees a place of the world. */
const sees = ([x, y, z]: readonly number[]): readonly [side: number, up: number] => [Math.atan2(x! - EYE.x, EYE.z - z!) / DEG, Math.atan2(y! - EYE.y, Math.hypot(x! - EYE.x, EYE.z - z!)) / DEG];
/** Whether a trunk nearer to the viewer hides a place. */
const hidden = (p: Spot): boolean => TRUNKS.some((t) => away(t) < away(p) - 0.5 && Math.abs(atOf(t) - atOf(p)) < Math.atan((HALF[t.bark] * t.size) / away(t)) / DEG);

describe('the wood in the world', () => {
  it('has its ground just under the board, and the viewer over it', () => {
    // The lowest row of the board stands at -9.3, its frame ends at about -10.2.
    expect(FLOOR).toBeLessThan(-10.2);
    expect(FLOOR).toBeGreaterThan(-12);
    worldOf(0, 0, OVER).forEach((v, i) => expect(v).toBeCloseTo([EYE.x, EYE.y, EYE.z][i]!, 9));
    expect(worldOf(0, BOARD)[2]).toBeCloseTo(0, 9);
    // Level under the board, where the light runs out of the ground.
    for (const x of [-0.6, 0, 0.6]) expect(Math.abs(groundAt(x, BOARD))).toBeLessThan(0.02);
  });

  it('is never steep, and has no holes', () => {
    for (let x = -14; x <= 14; x += 0.7)
      for (let ahead = 1; ahead < 60; ahead += 0.9) {
        const h = groundAt(x, ahead);
        expect(h).toBeGreaterThan(-0.12);
        expect(h).toBeLessThan(2);
        expect(Math.abs(groundAt(x + 0.1, ahead) - h)).toBeLessThan(0.07);
      }
    const shape = floorShape(24);
    expect(shape.getAttribute('normal').getY(200)).toBeGreaterThan(0.6);
    expect(Array.from(shape.getAttribute('position').array).every(Number.isFinite)).toBe(true);
  });

  it('leaves the board free: nothing stands before it, nothing hangs over it', () => {
    for (const t of TRUNKS) if (away(t) < BOARD + 2) expect(Math.abs(atOf(t))).toBeGreaterThan(20);
    for (const q of fernsOf()) if (away(q) < BOARD + 1.9) expect(Math.abs(atOf(q))).toBeGreaterThan(11.5);
    expect(Math.abs(atOf(STUMP))).toBeGreaterThan(18);
    for (const t of TOADSTOOLS) expect(atOf(t)).toBeGreaterThan(14);
    // What hangs in from above stays in the corners. The board is nine degrees wide to each side, what is written beside it ends at seventeen.
    const v = new Vector3();
    for (const b of BOUGHS) {
      const stand = boughAt(b);
      for (const out of [0, 0.7, 1.4, 2.1, 2.73])
        for (const side of [-1, 0, 1]) {
          // The branch is widest in its middle and runs out to a point.
          v.set(side * (0.25 + 0.95 * (1 - ((2 * out) / 2.73 - 1) ** 2)), -0.3, out).applyMatrix4(stand);
          // What is higher than twenty degrees is out of the picture.
          if (Math.atan2(v.y - OVER, Math.hypot(v.x, v.z)) / DEG > 20) continue;
          expect(Math.abs(Math.atan2(v.x, -v.z)) / DEG).toBeGreaterThan(17.5);
        }
    }
  });

  it('always grows the same way', () => {
    expect(treesOf(60)).toEqual(treesOf(60));
    expect(fallsOf(8, 6)).toEqual(fallsOf(8, 6));
    expect(threadsOf()).toEqual(threadsOf());
    expect(leafBytes(64)).toEqual(leafBytes(64));
  });
});

describe('the paths of the animals', () => {
  it('are rounds walked at one pace', () => {
    for (const loop of [ROUND, BACK]) {
      const long = longOf(loop);
      expect(long).toBeGreaterThan(2 * Math.PI * Math.min(loop.wide, loop.deep));
      for (let m = 0; m < long; m += 0.37) {
        const [a, b] = [roundAt(loop, m), roundAt(loop, m + 0.05)];
        expect(Math.hypot(b.x - a.x, b.ahead - a.ahead)).toBeCloseTo(0.05, 2);
        expect(Math.hypot(a.dx, a.dAhead)).toBeCloseTo(1, 6);
        // It looks the way it goes.
        expect(((b.x - a.x) * a.dx + (b.ahead - a.ahead) * a.dAhead) / 0.05).toBeGreaterThan(0.99);
      }
      const [first, last] = [roundAt(loop, 0), roundAt(loop, long)];
      expect(Math.hypot(first.x - last.x, first.ahead - last.ahead)).toBeLessThan(1e-6);
    }
  });

  it('pass every trunk, the hind that lies there, and each other', () => {
    for (const t of TRUNKS) for (const loop of [ROUND, BACK]) expect(offRound(loop, t)).toBeGreaterThan(HALF[t.bark] * t.size + 0.55);
    expect(offRound(ROUND, BED)).toBeGreaterThan(1.1);
    expect(free({ x: BED.x + 2, ahead: BED.ahead })).toBeGreaterThan(0.2);
    // Not even the stag's antlers touch anybody or anything, wherever on his way he grazes: his body from 1.05 metres behind his middle to 1 before it, and the antlers round his low head.
    const parts = (p: Spot & { dx: number; dAhead: number }): [number, number, number][] => [
      ...[-0.9, -0.3, 0.3, 0.9].map((d): [number, number, number] => [p.x + p.dx * d, p.ahead + p.dAhead * d, 0.34]),
      [p.x + p.dx * 1.45, p.ahead + p.dAhead * 1.45, 0.62],
    ];
    const lies = [-0.75, -0.2, 0.35, 0.9].map((d) => [BED.x + Math.sin(BED.yaw) * d, BED.ahead - Math.cos(BED.yaw) * d, d > 0.6 ? 0.2 : 0.3] as const);
    for (let m = 0; m < longOf(ROUND); m += 0.2) {
      const stag = parts(roundAt(ROUND, m));
      for (const [x, ahead, r] of stag) {
        for (const [bx, ba, br] of lies) expect(Math.hypot(x - bx, ahead - ba)).toBeGreaterThan(r + br);
        for (const t of TRUNKS) expect(Math.hypot(x - t.x, ahead - t.ahead)).toBeGreaterThan(r + HALF[t.bark] * t.size);
      }
      // As near behind the hind as he may come, and she behind him.
      const hind = parts(roundAt(ROUND, m + NATURES.stag.apart));
      for (const [x, ahead, r] of stag) for (const [hx, ha] of hind.slice(0, 4)) expect(Math.hypot(x - hx, ahead - ha)).toBeGreaterThan(r + 0.3);
    }
    // The bear never comes near the deer.
    for (let m = 0; m < longOf(BACK); m += 0.5) expect(offRound(ROUND, roundAt(BACK, m))).toBeGreaterThan(5);
  });

  it('are seen: the deer nearly everywhere, the bear for half of his round', () => {
    const share = (loop: typeof ROUND | typeof BACK, from: number, to: number): number => {
      let n = 0;
      for (let k = 0; k < 200; k++) {
        const p = roundAt(loop, (k / 200) * longOf(loop));
        const at = atOf(p);
        if (!hidden(p) && at > from && at < to) n++;
      }
      return n / 200;
    };
    expect(share(ROUND, 11, 34)).toBeGreaterThan(0.9);
    expect(share(BACK, -34, -10.5)).toBeGreaterThan(0.45);
  });

  it('begin where one sees them on every screen: the stag with his side to the viewer, the bear beside the stump', () => {
    const stag = roundAt(ROUND, NATURES.stag.start);
    expect(atOf(stag)).toBeGreaterThan(20);
    expect(atOf(stag)).toBeLessThan(29);
    expect(stag.dx).toBeLessThan(-0.9);
    expect(hidden(stag)).toBe(false);
    const hind = roundAt(ROUND, NATURES.hind.start);
    expect(hidden(hind)).toBe(false);
    // She stands behind him, and not in his shadow.
    expect(away(hind)).toBeGreaterThan(away(stag) + 3);
    expect(Math.abs(atOf(hind) - atOf(stag))).toBeGreaterThan(6);
    const bear = roundAt(BACK, NATURES.bear.start);
    expect(hidden(bear)).toBe(false);
    expect(atOf(bear)).toBeLessThan(-11);
    expect(atOf(bear)).toBeGreaterThan(-18);
  });

  it('have no ferns on them', () => {
    const ferns = fernsOf();
    expect(ferns.length).toBeGreaterThan(500);
    for (const q of ferns.slice(11)) {
      expect(offRound(ROUND, q)).toBeGreaterThan(0.5);
      expect(offRound(BACK, q)).toBeGreaterThan(0.7);
      expect(free(q)).toBeGreaterThan(0.1);
    }
  });
});

describe('the animals', () => {
  const herd = (): [Beast, Beast, Beast] => [new Beast(NATURES.stag), new Beast(NATURES.hind), new Beast(NATURES.bear)];

  it('live for an hour without meeting, one of the deer walking at a time', () => {
    const all = herd();
    const seenMoods = new Set<string>();
    let [walked, longest, still] = [0, 0, 0];
    for (let t = 0; t < 3600; t += 1 / 20) {
      for (const b of all) b.step(1 / 20, all);
      const [stag, hind] = all;
      expect(stag.mood === 'walk' && hind.mood === 'walk').toBe(false);
      expect(Math.min(stag.gapTo(all), hind.gapTo(all))).toBeGreaterThan(NATURES.stag.apart - 0.05);
      seenMoods.add(stag.mood);
      if (stag.mood === 'walk' || hind.mood === 'walk') {
        walked++;
        still = 0;
      } else longest = Math.max(longest, (still += 1 / 20));
      for (const b of all) {
        const shares = b.shares();
        expect(shares.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6);
        expect(Math.min(...shares)).toBeGreaterThanOrEqual(0);
        expect(b.speed).toBeLessThanOrEqual(b.nature.speed + 1e-9);
      }
    }
    expect(seenMoods).toEqual(new Set(['walk', 'graze', 'stand']));
    // They are deer in a glade: mostly they stand and graze, but it never looks like a photograph.
    expect(walked / 20 / 3600).toBeGreaterThan(0.03);
    expect(walked / 20 / 3600).toBeLessThan(0.4);
    expect(longest).toBeLessThan(200);
  });

  it('look up when something is loud, and get used to the rest', () => {
    const [stag] = herd();
    const all = [stag];
    for (let t = 0; t < USED + 1; t += 0.1) stag.step(0.1, all);
    stag.hear(0.9);
    let most = 0;
    for (let t = 0; t < 2; t += 0.1) {
      stag.step(0.1, all);
      most = Math.max(most, stag.looking);
    }
    expect(most).toBe(1);
    expect(stag.eating).toBeLessThan(0.05);
    for (let t = 0; t < 6; t += 0.1) stag.step(0.1, all);
    expect(stag.looking).toBeLessThan(0.05);
    // Soon after, a landing does not make it look again.
    const other = new Beast(NATURES.hind);
    other.step(8, [other]);
    other.hear(1);
    other.step(0.1, [other]);
    other.hear(0.45);
    for (let t = 0; t < 6.8; t += 0.1) other.step(0.1, [other]);
    expect(other.looking).toBeLessThan(0.5);
  });

  it('go on when the music sends them, one after the other', () => {
    const [stag, hind] = herd();
    const all = [stag, hind];
    expect(stag.go(all, 1.5) || hind.go(all, 1.5)).toBe(true);
    const [first, second] = stag.mood === 'walk' ? [stag, hind] : [hind, stag];
    expect(second.go(all, 1.5)).toBe(false);
    const from = first.metres;
    for (let t = 0; t < 8; t += 0.05) for (const b of all) b.step(0.05, all);
    expect(first.metres - from).toBeGreaterThan(1.2);
  });

  it('answer a QUAD: the stag throws his head back and calls three times, then it is over', () => {
    expect(callAt(1e4)).toEqual({ raised: 0, open: 0, breath: 0 });
    expect(callAt(NaN)).toEqual({ raised: 0, open: 0, breath: 0 });
    let [cries, last] = [0, 0];
    for (let t = 0; t < 9.5; t += 0.02) {
      const c = callAt(t);
      expect(c.raised).toBeGreaterThanOrEqual(0);
      expect(c.raised).toBeLessThanOrEqual(1);
      // He never calls with his head down.
      if (c.open > 0.2) expect(c.raised).toBeGreaterThan(0.6);
      if (c.open > 0.5 && last <= 0.5) cries++;
      last = c.open;
    }
    expect(cries).toBe(3);
    const [stag] = herd();
    stag.go([stag], 4);
    for (let t = 0; t < 1; t += 0.05) stag.step(0.05, [stag]);
    stag.called();
    for (let t = 0; t < 3; t += 0.05) stag.step(0.05, [stag]);
    expect(stag.speed).toBe(0);
    // A second one while his head is still up does not make him begin again.
    stag.called();
    expect(stag.callAge).toBeGreaterThan(2.9);
    for (let t = 0; t < CALLS; t += 0.05) stag.step(0.05, [stag]);
    stag.called();
    expect(stag.callAge).toBe(0);
  });

  it('have hair of their own: every layer over the same skin, and no seam in it', () => {
    const skin = new BufferGeometry();
    // Two triangles whose corners are split in the middle, as at the edge of a picture.
    skin.setAttribute('position', new BufferAttribute(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), 3));
    skin.setAttribute('normal', new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0), 3));
    skin.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
    skin.setIndex([0, 1, 2, 3, 4, 5]);
    const mesh = new Mesh(skin, new MeshBasicMaterial());
    const root = new Object3D();
    root.add(mesh);
    root.updateMatrixWorld(true);
    const coat = layered(mesh, root, 5);
    expect(coat.getAttribute('position').count).toBe(30);
    expect(coat.index!.count).toBe(30);
    expect(coat.getAttribute('layer').getX(0)).toBe(0);
    expect(coat.getAttribute('layer').getX(29)).toBe(1);
    const n = coat.getAttribute('normal');
    // Corners 1 and 3 are one place: their hair stands the same way.
    for (let c = 0; c < 3; c++) expect(n.getComponent(1, c)).toBeCloseTo(n.getComponent(3, c), 6);
    expect(Math.hypot(n.getX(1), n.getY(1), n.getZ(1))).toBeCloseTo(1, 6);
  });
});

describe('the light', () => {
  it('goes from the moon to the sun without a jump, always behind the glade', () => {
    for (const course of [MIST, LOW, UP, TO]) for (let i = 1; i < course.length; i++) expect(course[i]![0]).toBeGreaterThan(course[i - 1]![0]);
    expect(AT).toHaveLength(5);
    for (let day = 0; day <= 1.0001; day += 0.01) {
      expect(along(TO, day)).toBeGreaterThan(36);
      expect(along(TO, day)).toBeLessThan(50);
      expect(along(UP, day)).toBeGreaterThan(12);
      expect(along(MIST, day)).toBeGreaterThan(0.02);
      expect(Math.abs(handOver(day + 0.01) - handOver(day))).toBeLessThan(0.3);
    }
    // While the one gives way to the other there is no direct light at all: its place jumps unseen.
    expect(handOver(0.33)).toBe(0);
    expect(handOver(0)).toBe(1);
    expect(handOver(1)).toBe(1);
    const light = hours();
    for (const day of [0, 0.3, 0.33, 0.6, 1]) light.set(day);
    expect(light.color.fox).toBeDefined();
  });

  it('reaches the stag where he stands when a run begins, by the moon, at sunrise and by day', () => {
    const at = roundAt(ROUND, NATURES.stag.start);
    for (const day of [0, 0.15, 0.46, 0.72, 1])
      for (const high of [0.6, 1.2, 1.8]) expect(unshaded(at.x, at.ahead, high, along(TO, day), along(UP, day))).toBeGreaterThan(0.6);
    // And the owl by the moon.
    expect(unshaded(STUMP.x + 0.2, STUMP.ahead - 0.2, 1.8, along(TO, 0), along(UP, 0))).toBeGreaterThan(0.5);
  });

  it('comes through the leaves over the glade, and hardly behind the board', () => {
    const map = leafBytes();
    const open = (x: number, ahead: number, channel: 0 | 1 = 0): number => {
      const [u, v] = [Math.floor(((x - LEAVES.x) / LEAVES.span + 0.5) * LEAVES.size), Math.floor(((ahead - LEAVES.ahead) / LEAVES.span + 0.5) * LEAVES.size)];
      return map[(((v % LEAVES.size) + LEAVES.size) % LEAVES.size) * LEAVES.size * 2 + (((u % LEAVES.size) + LEAVES.size) % LEAVES.size) * 2 + channel]! / 255;
    };
    const mean = (x: number, ahead: number, r: number, channel: 0 | 1 = 0): number => {
      let [sum, n] = [0, 0];
      for (let dx = -r; dx <= r; dx += 0.12) for (let da = -r; da <= r; da += 0.12) [sum, n] = [sum + open(x + dx, ahead + da, channel), n + 1];
      return sum / n;
    };
    const stag = roundAt(ROUND, NATURES.stag.start);
    expect(mean(stag.x, stag.ahead, 0.4)).toBeGreaterThan(0.6);
    for (const ahead of [6, 9, 13, 20]) expect(mean(0, ahead, 0.7)).toBeLessThan(0.33);
    expect(OPENINGS.length).toBeGreaterThan(20);
    // The large openings are among all of them.
    for (let i = 0; i < map.length; i += 2) if (map[i + 1]! > map[i]!) throw new Error(`more light through the large openings than through all at ${i}`);
  });

  it('is dim under the ferns, and free where nothing stands', () => {
    const map = underBytes(192);
    const at = (x: number, ahead: number): number => map[Math.floor(((ahead - UNDER.ahead) / UNDER.span + 0.5) * 192) * 192 + Math.floor(((x - UNDER.x) / UNDER.span + 0.5) * 192)]!;
    expect(at(0, 4.4)).toBe(255);
    expect(at(TRUNKS[2]!.x, TRUNKS[2]!.ahead)).toBeLessThan(80);
  });

  it('knows every near trunk that cuts it, also those out of the picture', () => {
    expect(SHADING.length).toBe([...TRUNKS, ...UNSEEN].filter((t) => t.ahead < 30).length);
    // Behind a trunk, seen from the light, it is dark; beside it not.
    const t = SHADING[0]!;
    const [sx, sa] = [Math.sin(44 * DEG), Math.cos(44 * DEG)];
    expect(unshaded(t.x - sx * 2, t.ahead - sa * 2, 0.5, 44, 30)).toBeLessThan(0.1);
    // Over the crowns' beginning no trunk throws a shadow any more.
    expect(unshaded(t.x - sx * 2, t.ahead - sa * 2, 12.7, 44, 30)).toBeGreaterThan(0.4);
  });
});

describe('the mushrooms and their threads', () => {
  it('grow on the stump and on the fallen trunk, where one sees them', () => {
    expect(seats.stump.length).toBeGreaterThan(25);
    expect(seats.fallen.length).toBeGreaterThan(12);
    for (const [x, high, ahead, , size, kind] of seats.stump as number[][]) {
      expect(Math.hypot(x! - STUMP.x, ahead! - STUMP.ahead)).toBeLessThan(1.1);
      expect(high).toBeGreaterThan(0.2);
      expect(high).toBeLessThan(4);
      expect(size).toBeGreaterThan(0.2);
      expect(kind).toBeGreaterThanOrEqual(0);
      expect(kind).toBeLessThan(6);
    }
    // On the bark of the fallen trunk, not beside it: as far from its middle as it is thick. And beside the board, not behind it.
    const [way, end] = [[FALLEN.to.x - FALLEN.from.x, FALLEN.from.ahead - FALLEN.to.ahead], [FALLEN.to.x, -FALLEN.to.ahead]] as const;
    const n = Math.hypot(...way);
    for (const [x, high, ahead] of seats.fallen as number[][]) {
      const off = Math.hypot(((x! - end[0]) * way[1] + (ahead! + end[1]) * way[0]) / n, high! - 0.25);
      expect(off).toBeGreaterThan(HALF.moss * FALLEN.size * 0.5);
      expect(off).toBeLessThan(HALF.moss * FALLEN.size * 1.35);
      expect(atOf({ x: x!, ahead: ahead! })).toBeLessThan(-11.5);
    }
    expect(CLUSTERS.length).toBeGreaterThanOrEqual(4);
    expect(CLUSTERS.length).toBeLessThanOrEqual(6);
    for (const c of CLUSTERS) expect(Object.values(c).every(Number.isFinite)).toBe(true);
  });

  it('has the fallen trunk lie along its line, clear of the trees and the stump', () => {
    const { foot, axes } = fallenLies();
    // Its axes stand upright to one another, all of one length.
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 3; k++) expect(axes[i]!.reduce((sum, v, c) => sum + v * axes[k]![c]!, 0)).toBeCloseTo(i === k ? FALLEN.size ** 2 : 0, 6);
    // The middle of the scan at several heights (metres of the scan: its right, up, its front).
    for (const [x, y, z] of [[-0.24, 5.6, -0.03], [-0.44, 7.2, 0.05], [-0.64, 8.8, 0.12], [-0.83, 10.4, 0.18]] as const) {
      const [right, , near] = [0, 1, 2].map((c) => foot[c]! + axes[0][c]! * x + axes[1][c]! * y + axes[2][c]! * z) as [number, number, number];
      expect(-near).toBeCloseTo(fallenAt(right), 1);
      for (const t of TRUNKS) expect(Math.hypot(t.x - right, t.ahead + near)).toBeGreaterThan(HALF[t.bark] * t.size + HALF.moss * FALLEN.size);
      expect(Math.hypot(STUMP.x - right, STUMP.ahead + near)).toBeGreaterThan(0.9);
    }
  });

  it('get their light from where a piece lands, the nearest first', () => {
    expect(runAt(1e4, 3)).toBeLessThan(1e-9);
    expect(runAt(NaN, 3)).toBe(0);
    expect(runAt(-1, 0)).toBe(0);
    const arrives = (far: number): number => {
      for (let t = 0; t < RUNS.life; t += 0.01) if (runAt(t, far) > 0.5) return t;
      return Infinity;
    };
    const reached = CLUSTERS.map((c) => arrives(Math.hypot(c.x, c.ahead - BOARD)));
    // All of them within the life of a run, and none at once.
    expect(Math.max(...reached)).toBeLessThan(RUNS.life);
    expect(Math.min(...reached)).toBeGreaterThan(0.2);
    expect(calledAt(1e4)).toBe(0);
    expect(calledAt(NaN)).toBe(0);
    expect(calledAt(CALL.rise + 1)).toBe(1);
    expect(calledAt(CALL.rise + CALL.stay + CALL.sink + 0.1)).toBe(0);
    // A gust is over the glade long before it is spent.
    expect(away({ x: ROUND.x, ahead: ROUND.ahead - BOARD }) / GUST.speed).toBeLessThan(GUST.life / 3);
  });

  it('never flash: a second QUAD finds them as bright as they are, and every gust swells', () => {
    const over = CALL.rise + CALL.stay + CALL.sink;
    for (let age = 0; age < over; age += 0.1) {
      const again = calledAgain(age);
      expect(again).toBeLessThanOrEqual(CALL.rise + 1e-6);
      expect(calledAt(again)).toBeCloseTo(calledAt(age), 3);
    }
    for (const age of [over, 1e4, NaN]) expect(calledAgain(age)).toBe(0);
    // Clears that come at any time, one on top of the other.
    const gust = new Gust();
    let [last, most, fronts] = [0, 0, 0];
    for (let i = 0; i < 3000; i++) {
      if ([10, 40, 55, 300, 330, 1200, 1210, 1215].includes(i)) gust.blow(i === 330 || i === 1215 ? 1 : 0.56);
      if (gust.front === 0) fronts++;
      gust.step(0.016);
      expect(Math.abs(gust.value - last)).toBeLessThan(0.016 / GUST.rise + 1e-9);
      [last, most] = [gust.value, Math.max(most, gust.value)];
    }
    expect(most).toBeGreaterThan(0.7);
    expect(gust.value).toBe(0);
    // Its front starts at the board only when nothing moves any more, or the ferns would halt behind it.
    expect(fronts).toBe(3);
  });

  it('run along the ground from under the board to all of them', () => {
    const threads = threadsOf();
    expect(threads.length).toBeGreaterThan(60);
    for (const t of threads) {
      for (const [x, y, ahead] of t.points) {
        expect(y).toBeCloseTo(groundAt(x, ahead) + 0.012, 6);
        expect(Math.abs(x)).toBeLessThan(12);
      }
      expect(t.from).toBeGreaterThanOrEqual(0);
      expect(Math.abs(t.root)).toBeLessThanOrEqual(0.6);
      // None closes to a ring.
      for (let i = 0; i < t.points.length; i += 2) for (let k = i + 14; k < t.points.length; k += 2) expect(Math.hypot(t.points[i]![0] - t.points[k]![0], t.points[i]![2] - t.points[k]![2])).toBeGreaterThan(0.1);
    }
    for (const c of CLUSTERS) expect(Math.min(...threads.map((t) => t.points[t.points.length - 1]!).map(([x, , ahead]) => Math.hypot(x - c.x, ahead - c.ahead)))).toBeLessThan(0.9);
    const web = ribbons(threads);
    expect(web.at.length / 3).toBe(web.own.length / 4);
    expect(Math.max(...web.index)).toBeLessThan(web.at.length / 3);
    expect(web.at.every(Number.isFinite)).toBe(true);
  });
});

describe('what else is there', () => {
  it('lets leaves fall beside the board, more of them when a gust shakes the trees', () => {
    const { first, second, count } = fallsOf(16, 34);
    expect(count).toBe(16 + 34 * 3);
    for (let i = 0; i < count; i++) {
      const p = { x: first[i * 4]!, ahead: first[i * 4 + 1]! };
      expect(Math.abs(atOf(p))).toBeGreaterThan(away(p) < 5.4 ? 20.9 : 13.9);
      // They come from over the picture's edge, twenty degrees up.
      expect(first[i * 4 + 2]! - OVER).toBeGreaterThan(Math.tan(20 * DEG) * p.ahead * 0.55);
      expect(second[i * 4 + 1]).toBeGreaterThan(3);
      expect(second[i * 4 + 3]).toBe(i < 16 ? 1 : 0);
    }
  });

  it('lets no leaf vanish in the air, however quickly the gusts come', () => {
    const { second, count } = fallsOf(16, 34);
    const shower = new Shower(second, 16, count);
    let came = 0;
    for (let now = 5; now < 300; now += 1.5) {
      const before = Float32Array.from(shower.starts);
      came += shower.shake(now, 24);
      for (let i = 0; i < count; i++) {
        if (shower.starts[i] === before[i]) continue;
        // It fell by itself before, or lay on the ground long enough.
        expect(i).toBeGreaterThanOrEqual(16);
        expect(now - before[i]!).toBeGreaterThan(second[i * 4 + 1]! + 8.9);
        expect(shower.starts[i]!).toBeGreaterThanOrEqual(now);
        expect(shower.starts[i]!).toBeLessThan(now + 1.8);
      }
    }
    expect(came).toBeGreaterThan(102 * 10);
    // In a calm wood the strongest gust gets all it asks for.
    expect(new Shower(second, 16, count).shake(5, 34)).toBe(34);
    expect(new Shower(second, 16, 16).shake(5, 34)).toBe(0);
  });

  it('keeps fireflies and dust beside the board', () => {
    for (const q of [...placesOf(200, 14, 4.4, 17, 14), ...placesOf(300, 37, 2.4, 10, 13)]) expect(Math.abs(atOf(q))).toBeGreaterThanOrEqual(12.99);
  });

  it('stands every trunk with its foot in the ground, the finest nearest', () => {
    for (const t of TRUNKS) {
      const m = standsAt(t).elements;
      const high = (m[13]! - FLOOR) / SCALE;
      expect(high).toBeLessThan(groundAt(t.x, t.ahead));
      expect(high).toBeGreaterThan(groundAt(t.x, t.ahead) - 0.3);
    }
    expect([3, 10, 20, 40].map(fineOf)).toEqual([0, 1, 2, 3]);
  });

  it('leaves the far wood open where the light comes in and where the bear goes', () => {
    const trees = treesOf(150);
    expect(trees.length).toBeGreaterThan(110);
    for (const t of trees) {
      expect(offRound(ROUND, t)).toBeGreaterThanOrEqual(5);
      if (atOf(t) > -23 && atOf(t) < -9) expect(away(t)).toBeGreaterThanOrEqual(32);
    }
    for (let i = 1; i < trees.length; i++) expect(away(trees[i]!)).toBeLessThanOrEqual(away(trees[i - 1]!));
  });

  it('puts the owl on the stump, beside what is written there', () => {
    const [side, up] = sees(worldOf(STUMP.x + OWL.right * STUMP.size, STUMP.ahead, OWL.high * STUMP.size + 0.25));
    expect(side).toBeLessThan(-18);
    expect(side).toBeGreaterThan(-30);
    expect(up).toBeGreaterThan(-2);
    expect(up).toBeLessThan(12);
    expect(seen(0, 5)).toEqual({ x: 0, ahead: 5 });
  });

  it('answers the music with layers and targets it really has', () => {
    const layers = new Set(stage.environment.layers.map((l) => l.id));
    for (const m of [...living.music, ...living.events]) expect(layers.has(m.layer)).toBe(true);
    expect(new Set(living.music.map((m) => m.layer)).size).toBeGreaterThanOrEqual(6);
  });
});
