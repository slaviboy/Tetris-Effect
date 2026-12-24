import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { CLUMP_SLOTS, Clumps, clumpAt, clumpStart } from './clumps';
import { horizonDisc } from './disc';
import { CYCLE, horizonDust, layDust, moteAt, moteLight } from './dust';
import { Answer, abundance, feasting, feedFront, orbit, reach } from './gas';
import { layGrains } from './grains';
import { beaming, seen, shift } from './optics';
import { horizonRocks, litShare, rockAt, shareDots } from './rocks';
import { STRIP, horizonSky, starSeen } from './sky';
import { DEG, calmAt, fullness, onScreen, picture, placing, swung, worldAt } from './view';

/*
 * What stands where in the picture: the calm black middle with the board in it, and around it the
 * gas, the clumps, the dust, the rocks and the stars, each in its place at any time of a long run.
 * Places are tangents of angles from the view axis: 1 is 45 degrees.
 */
const disc = horizonDisc.schema.parse({});
const dust = horizonDust.schema.parse({});
const rocks = horizonRocks.schema.parse({});
const sky = horizonSky.schema.parse({});
const { hole } = disc;
/** Half width and half height of a picture. */
const WIDE = [0.91, 0.384] as const;
const PICTURES = { '21:9': WIDE, '16:9': [0.683, 0.384] } as const;
const degrees = (x: number, y: number): number => Math.atan(Math.hypot(x, y)) / DEG;
/** Where gas at (r, phi) of the disc is seen. */
const place = (r: number, phi: number, high = 0): [number, number] => {
  const s = seen(r, phi, high, hole.tilt * DEG);
  return onScreen(hole, hole.roll * DEG, s.x, s.y);
};

describe('the calm middle', () => {
  type Area = readonly [left: number, right: number, bottom: number, top: number];
  const BOARD: Area = [-0.171, 0.171, -0.325, 0.333];
  const LEFT: Area = [-0.68, -0.4, -0.35, 0.35];
  const RIGHT: Area = [0.4, 0.68, -0.35, 0.35];
  const grains = layGrains({ ...disc, count: 16_000 });
  const gas = { period: disc.period, fall: disc.fall, outer: disc.outer };
  const { span } = reach(gas);

  /** The light of the disc on each area, for every unit of its size, `fed` as the run has it. */
  const lightOn = (fed: number, areas: readonly Area[]): number[] => {
    const sums = areas.map(() => 0);
    const [home, kind, wake, sizes] = [grains.home, grains.kind, grains.wake, grains.sizes].map((a) => (i: number) => a[i] as number) as [(i: number) => number, (i: number) => number, (i: number) => number, (i: number) => number];
    for (let i = 0; i < grains.count; i++) {
      const falling = kind(i * 4 + 1);
      if (falling) continue;
      const at = orbit({ birth: home(i * 3), short: kind(i * 4), start: home(i * 3 + 1) }, 0.37, gas);
      if (abundance(at.depth, fed, span, disc.feed) * 1.05 < wake(i * 4)) continue;
      const [x, y] = place(at.r, at.phi, home(i * 3 + 2) * disc.thickness * at.r);
      const bright = Math.exp(-disc.falloff * at.depth) * beaming(shift(at.r, seen(at.r, at.phi, 0, hole.tilt * DEG).x, Math.sin(hole.tilt * DEG)), disc.beaming, disc.beamingLimit);
      const light = bright * kind(i * 4 + 3) * (kind(i * 4 + 2) ? disc.glowLight : 1) * sizes(i) ** 2 * calmAt(hole, x, y);
      areas.forEach((a, k) => {
        if (x > a[0] && x < a[1] && y > a[2] && y < a[3]) sums[k] = (sums[k] as number) + light;
      });
    }
    return areas.map((a, k) => (sums[k] as number) / ((a[1] - a[0]) * (a[3] - a[2])));
  };

  it('stays black behind the board, whether the hole starves or feasts', () => {
    for (const fed of [0, 0.5, 1]) {
      const [board, left, right] = lightOn(fed, [BOARD, LEFT, RIGHT]) as [number, number, number];
      expect(board, `fed ${fed}`).toBeLessThan(0.08 * left);
      expect(board, `fed ${fed}`).toBeLessThan(0.18 * right);
      // The left side comes towards us and is the brighter one, but the right one is not lost.
      expect(right, `fed ${fed}`).toBeLessThan(left);
      expect(right, `fed ${fed}`).toBeGreaterThan(left * 0.2);
    }
  });

  it('is darker than what is around it by the same rule in every layer', () => {
    expect(calmAt(hole, 0, 0)).toBeCloseTo(hole.calmFloor, 9);
    expect(calmAt(hole, 0.171, 0)).toBeLessThan(0.1);
    expect(calmAt(hole, 0.45, 0.1)).toBe(1);
  });

  it('is fed from the edge of a wide picture inwards: a clear is seen at once, and arrives soon', () => {
    const { from, travel } = disc.wave;
    const [x] = place(from, Math.PI);
    expect(Math.abs(x)).toBeGreaterThan(WIDE[0] * 0.95);
    expect(Math.abs(x)).toBeLessThan(WIDE[0] * 1.1);
    // Half a second later it is well inside the picture, and it lights the inner edge within two and a half.
    expect(Math.abs(place(feedFront(0.6, from, travel), Math.PI)[0])).toBeLessThan(WIDE[0] * 0.9);
    expect(travel).toBeLessThanOrEqual(2.5);
  });
});

describe('the clump of a landing', () => {
  const spec = { ...disc.clump, period: disc.period, calmer: 1 };

  it('lets go on the side the piece fell on, runs beside the board, and ends in the disc', () => {
    for (let column = 0; column < 10; column++) {
      const side = column < 5 ? -1 : 1;
      let seenFor = 0;
      for (let age = 0; age < spec.fall + spec.linger; age += 1 / 30) {
        const at = clumpAt(age, clumpStart(column), 0, 0, spec);
        const [x, y] = place(at.r, at.phi);
        if (at.light > 0.3) {
          expect(degrees(x, y), `column ${column} at ${age.toFixed(1)} s`).toBeGreaterThan(20);
          if (age < 2) expect(Math.sign(x), `column ${column}`).toBe(side);
          if (Math.abs(x) < WIDE[0] && Math.abs(y) < WIDE[1]) seenFor += 1 / 30;
        }
      }
      expect(seenFor, `column ${column}`).toBeGreaterThan(2.8);
      expect(clumpAt(spec.fall + spec.linger, clumpStart(column), 0, 0, spec).light).toBeCloseTo(0, 9);
    }
  });

  it('is never taken out of the picture by the next: in very fast play landings add to the last one', () => {
    const clumps = new Clumps(spec);
    expect(clumps.any).toBe(false);
    const light = (i: number): number => {
      const s = clumps.slots[i]!;
      return s.x < 0 ? 0 : clumpAt(s.x, s.y, 0, 0, spec).light * s.w;
    };
    const before = clumps.slots.map(() => 0);
    let landed = 0;
    let sent = 0;
    // Four pieces a second for half a minute.
    for (let t = 0; t < 30; t += 1 / 60) {
      if (t >= landed * 0.25) {
        const busy = clumps.slots.filter((s) => s.x >= 0).length;
        clumps.drop(landed++ % 10, 12);
        if (clumps.slots.filter((s) => s.x === 0).length > 0 || clumps.slots.filter((s) => s.x >= 0).length > busy) sent++;
      }
      clumps.update(1 / 60, 1);
      for (let i = 0; i < CLUMP_SLOTS; i++) {
        const now = light(i);
        expect(before[i]! - now, `slot ${i} at ${t.toFixed(2)} s`).toBeLessThan(0.16);
        before[i] = now;
      }
    }
    // Still more than one new clump a second.
    expect(sent).toBeGreaterThan(30);
    for (const s of clumps.slots) expect(s.w).toBeLessThanOrEqual(1.5);
    for (let t = 0; t < 6; t += 1 / 60) clumps.update(1 / 60, 1);
    expect(clumps.any).toBe(false);
  });
});

describe('the dust', () => {
  const motes = layDust(4000, dust);

  it('falls faster and faster, turning with the disc, and is gone before the calm middle', () => {
    let last = moteAt(0, dust.from, dust.to, dust.swirl);
    let fastest = 0;
    for (let i = 1; i <= 50; i++) {
      const at = moteAt(i / 50, dust.from, dust.to, dust.swirl);
      expect(last.rho - at.rho).toBeGreaterThan(fastest);
      fastest = last.rho - at.rho;
      expect(at.turned).toBeGreaterThan(last.turned);
      last = at;
    }
    expect(last.rho).toBeCloseTo(dust.to, 9);
    expect(moteLight(1)).toBe(0);
    expect(moteLight(0)).toBe(0);
    // As long as it is bright it is far from the board.
    const { x, y } = placing(hole);
    for (let s = 0; s <= 1; s += 0.01) {
      const { rho } = moteAt(s, dust.from, dust.to, dust.swirl);
      for (let a = 0; a < 2 * Math.PI; a += 0.2) {
        const at = [x + rho * Math.cos(a), y + rho * Math.sin(a)] as const;
        if (moteLight(s) * calmAt(hole, ...at) > 0.35) expect(degrees(...at)).toBeGreaterThan(18);
      }
    }
  });

  it('has fallen a whole number of times when its clock starts over, so nothing is seen of it', () => {
    for (let i = 0; i < 4000; i++) {
      const falls = motes.kind[i * 4] as number;
      expect(Number.isInteger(falls)).toBe(true);
      expect(CYCLE / falls).toBeGreaterThan(dust.fall[0] * 0.95);
      expect(CYCLE / falls).toBeLessThan(dust.fall[1] * 1.06);
    }
  });

  it('begins outside a wide picture or fades in, near the camera but never in front of the board', () => {
    for (let i = 0; i < 4000; i++) {
      expect(motes.home[i * 3 + 2]).toBeGreaterThanOrEqual(dust.near[0]);
      expect(motes.home[i * 3 + 2]).toBeLessThanOrEqual(dust.near[1]);
    }
    expect(dust.far).toBeGreaterThan(dust.near[1]);
  });
});

describe('the rocks', () => {
  const centre = placing(hole);
  const inner = rocks.rocks.filter((r) => r.turn === 400);

  it('are all around: at any time at least one is in the picture, narrow or wide, and none near the board', () => {
    // Four go round together, so what holds for one turn holds for ever.
    expect(inner).toHaveLength(4);
    for (const r of inner) expect(r.from).toBe(0);
    for (const [name, [w, h]] of Object.entries(PICTURES)) {
      const inPicture = (r: (typeof inner)[number], t: number): boolean => {
        const at = rockAt(r, t, centre);
        const half = r.size / r.distance / 2;
        if (Math.abs(at.x) > w || Math.abs(at.y) > h) return false;
        expect(Math.atan(Math.hypot(at.x, at.y) - half) / DEG, `${name}, ${t} s`).toBeGreaterThan(21.5);
        return true;
      };
      for (let t = 0; t < 400; t += 2) expect(inner.filter((r) => inPicture(r, t)).length, `${name}, ${t} s`).toBeGreaterThan(0);
      // The others keep away from the board as well, however long the run.
      for (let t = 0; t < 3600; t += 7) for (const r of rocks.rocks) inPicture(r, t);
    }
  });

  it('are the slower the further out they go, as Kepler has it', () => {
    for (const r of rocks.rocks) expect((r.turn / 400) / (r.reach / 0.65) ** 1.5, `reach ${r.reach}`).toBeCloseTo(1, 0.8);
  });

  it('arrive from outside the picture, slowly and without a jump', () => {
    for (const r of rocks.rocks.filter((x) => x.from > 0)) {
      const waiting = rockAt(r, 0, centre, 1);
      expect(Math.abs(waiting.x) > WIDE[0] + 0.15 || Math.abs(waiting.y) > WIDE[1] + 0.15).toBe(true);
      let last = waiting;
      for (let t = 0.1; t <= rocks.arrives + 5; t += 0.1) {
        const at = rockAt(r, t, centre, Math.max(0, 1 - t / rocks.arrives));
        expect(Math.hypot(at.x - last.x, at.y - last.y)).toBeLessThan(0.006);
        last = at;
      }
    }
  });

  it('are lit from behind, on the edge that looks at the hole, wherever they stand', () => {
    const viewer = new Vector3(...hole.viewer);
    const middle = worldAt(hole, centre.x, centre.y, hole.distance);
    const normal = new Vector3();
    for (const [x, y] of [[-0.8, 0.3], [-0.5, 0], [0.6, 0.1], [0.85, -0.2], [0.3, 0.36]] as const) {
      const here = worldAt(hole, x, y, 125);
      const sight = here.clone().sub(viewer).normalize();
      const right = new Vector3().crossVectors(sight, new Vector3(0, 1, 0)).normalize();
      const up = new Vector3().crossVectors(right, sight);
      // A ball at that place, as we see it: how much of it is lit, and where most.
      let lit = 0;
      let all = 0;
      let best = { light: 0, a: 0, b: 0 };
      for (let a = -0.99; a < 1; a += 0.06) {
        for (let b = -0.99; b < 1; b += 0.06) {
          const c = 1 - a * a - b * b;
          if (c < 0) continue;
          normal.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(sight, -Math.sqrt(c));
          const light = litShare(normal, here, middle, viewer, rocks.behind);
          all++;
          if (light > 0) lit++;
          if (light > best.light) best = { light, a, b };
        }
      }
      expect(lit / all, `${x}, ${y}`).toBeGreaterThan(0.08);
      expect(lit / all, `${x}, ${y}`).toBeLessThan(0.22);
      const away = Math.hypot(centre.x - x, centre.y - y);
      expect((best.a * (centre.x - x) + best.b * (centre.y - y)) / (away * Math.hypot(best.a, best.b))).toBeGreaterThan(0.94);
    }
  });

  it('share the dots by the space they take up', () => {
    const shares = shareDots(rocks.rocks, rocks.count);
    expect(shares.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(rocks.count);
    expect(Math.min(...shares)).toBeGreaterThan(60);
    expect(shares.indexOf(Math.max(...shares))).toBe(rocks.rocks.length - 1);
  });
});

describe('the sky', () => {
  it('closes on itself outside even a wide picture, wherever the hole has wandered', () => {
    const { x, y, unit } = placing(hole);
    const outside = (a: number, c: number, offset: number): number => {
      const s = starSeen(a, c, 0, offset, sky.angle * DEG, sky.ring);
      return Math.max(Math.abs(x + unit * s.x) / WIDE[0], Math.abs(y + unit * s.y) / WIDE[1]);
    };
    for (const offset of [-sky.sway, 0, sky.sway]) {
      for (let c = -STRIP.across; c <= STRIP.across; c += 0.1) for (const end of [-1, 1]) expect(outside(end * (STRIP.along - 1e-6), c, offset)).toBeGreaterThan(1.1);
      for (let a = -STRIP.along; a <= STRIP.along; a += 0.1) for (const edge of [-1, 1]) expect(outside(a, edge * STRIP.across, offset)).toBeGreaterThan(1);
    }
  });
});

describe('answers that can come again', () => {
  it('rise, die away and never jump, however fast they follow each other', () => {
    const answer = new Answer(0.2, 1.4, 2);
    let last = 0;
    let most = 0;
    for (let i = 0; i < 1200; i++) {
      if (i % 40 === 0 && i < 600) answer.raise(i % 80 === 0 ? 2 : 0.9);
      if (i === 610) answer.give(1.5);
      const now = answer.update(1 / 60);
      expect(Math.abs(now - last)).toBeLessThan(0.17);
      most = Math.max(most, now);
      last = now;
    }
    expect(most).toBeGreaterThan(1.2);
    expect(most).toBeLessThanOrEqual(2);
    expect(last).toBeLessThan(0.02);
  });

  it('let the disc go on glowing from one star while the next is still falling', () => {
    const { rise, fall } = disc.feast;
    const times = [10, 24];
    let last = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      const now = feasting(t, times, rise, fall);
      expect(Math.abs(now - last)).toBeLessThan(0.02);
      last = now;
    }
    expect(feasting(23, times, rise, fall)).toBeGreaterThan(0.2);
    expect(feasting(5, times, rise, fall)).toBe(0);
  });
});

describe('other settings', () => {
  it('swing the disc less when motion is reduced', () => {
    const range = (calm: number): number => {
      const tilts = Array.from({ length: 200 }, (_, i) => swung(hole, i, calm).tilt);
      return Math.max(...tilts) - Math.min(...tilts);
    };
    expect(range(0.3)).toBeLessThan(range(1) * 0.35);
    // And the picture passes it on: at its furthest swing the reduced one leans less.
    const [full, reduced] = [picture(hole, false), picture(hole, true)];
    const lean = (p: typeof full): number => (p.tilt.cos as unknown as { value: number }).value;
    full.update(hole.swing[2] / 4);
    reduced.update(hole.swing[2] / 4);
    expect(Math.abs(lean(reduced) - Math.cos(hole.tilt * DEG))).toBeLessThan(Math.abs(lean(full) - Math.cos(hole.tilt * DEG)) * 0.35);
  });

  it('draw larger dots where there are fewer', () => {
    expect(fullness(96_000, 96_000)).toBe(1);
    expect(fullness(96_000, 33_600)).toBeGreaterThan(1.35);
    expect(fullness(96_000, 134_400)).toBeLessThan(0.95);
    for (const given of [0, 1, 1e6]) expect(fullness(96_000, given)).toBeLessThanOrEqual(1.5);
  });
});
