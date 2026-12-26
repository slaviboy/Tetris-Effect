import { describe, expect, it } from 'vitest';
import { bounced, direct, Rays, together, type Hit, type Mesh } from './light.ts';

/** A square sheet of `n` x `n` fields: `at` + a * u + b * v, looking the way u x v points. */
function sheet(at: readonly number[], u: readonly number[], v: readonly number[], n = 8): Mesh {
  const position = new Float32Array((n + 1) ** 2 * 3);
  const normal = new Float32Array(position.length);
  const index = new Uint32Array(n * n * 6);
  const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const long = Math.hypot(...cross);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++)
      for (let c = 0; c < 3; c++) {
        position[(j * (n + 1) + i) * 3 + c] = at[c]! + (u[c]! * i) / n + (v[c]! * j) / n;
        normal[(j * (n + 1) + i) * 3 + c] = cross[c]! / long;
      }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      index.set([a, a + 1, a + n + 2, a, a + n + 2, a + n + 1], (j * n + i) * 6);
    }
  return { position, normal, index };
}

/** A room of `size` metres each way, its middle in the origin, seen from the inside. */
function room(size: number, n = 6): Mesh {
  const [h, s] = [size / 2, size];
  return together([
    sheet([-h, -h, h], [s, 0, 0], [0, 0, -s], n),
    sheet([-h, h, -h], [s, 0, 0], [0, 0, s], n),
    sheet([-h, -h, -h], [s, 0, 0], [0, s, 0], n),
    sheet([h, -h, h], [-s, 0, 0], [0, s, 0], n),
    sheet([-h, -h, h], [0, 0, -s], [0, s, 0], n),
    sheet([h, -h, -h], [0, 0, s], [0, s, 0], n),
  ]);
}

const seeded = (seed: number) => (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** The corner of a mesh nearest to a point. */
const cornerAt = (m: Mesh, x: number, y: number, z: number): number => {
  let [best, at] = [Infinity, 0];
  for (let i = 0; i < m.position.length / 3; i++) {
    const d = Math.hypot(m.position[i * 3]! - x, m.position[i * 3 + 1]! - y, m.position[i * 3 + 2]! - z);
    if (d < best) [best, at] = [d, i];
  }
  return at;
};

describe('rays into a scene', () => {
  it('meet the walls of a room where they stand', () => {
    const rays = new Rays(room(4));
    expect(rays.nearest(0, 0, 0, 1, 0, 0, 100)).toBeCloseTo(2, 5);
    expect(rays.nearest(0.5, 1, -0.25, 0, -1, 0, 100)).toBeCloseTo(3, 5);
    expect(rays.nearest(0, 0, 0, Math.SQRT1_2, 0, Math.SQRT1_2, 100)).toBeCloseTo(2 * Math.SQRT2, 5);
    expect(rays.nearest(0, 0, 0, 1, 0, 0, 1.5)).toBe(Infinity);
    expect(rays.blocked(0, 0, 0, 1, 0, 0, 1.9)).toBe(false);
    expect(rays.blocked(0, 0, 0, 1, 0, 0, 2.1)).toBe(true);
  });

  it('find the same nearest triangle as looking at every one of them', () => {
    const next = seeded(7);
    const n = 900;
    const position = new Float32Array(n * 9).map(() => 0);
    for (let t = 0; t < n; t++) {
      const middle = [next() * 10, next() * 10, next() * 10];
      for (let k = 0; k < 9; k++) position[t * 9 + k] = middle[k % 3]! + (next() - 0.5) * 1.4;
    }
    const index = Uint32Array.from({ length: n * 3 }, (_, i) => i);
    const all = new Rays({ position, index });
    const single = Array.from({ length: n }, (_, t) => new Rays({ position, index: index.subarray(t * 3, t * 3 + 3) }));
    let met = 0;
    for (let i = 0; i < 160; i++) {
      const from = [next() * 10, next() * 10, next() * 10] as const;
      const d = [next() - 0.5, next() - 0.5, next() - 0.5];
      const long = Math.hypot(...d);
      const [x, y, z] = [d[0]! / long, d[1]! / long, d[2]! / long];
      let [best, which] = [Infinity, -1];
      single.forEach((one, t) => {
        const far = one.nearest(...from, x, y, z, 50);
        if (far < best) [best, which] = [far, t];
      });
      const hit: Hit = { triangle: -1, u: 0, v: 0 };
      const far = all.nearest(...from, x, y, z, 50, hit);
      if (best === Infinity) expect(far).toBe(Infinity);
      else {
        expect(far).toBeCloseTo(best, 5);
        expect(hit.triangle).toBe(which);
        met++;
      }
    }
    expect(met).toBeGreaterThan(40);
  });
});

describe('the light straight from a lamp', () => {
  const floor = sheet([-4, 0, 4], [8, 0, 0], [0, 0, -8], 16);

  it('falls off with the distance and with the angle it comes in at', () => {
    const light = direct(floor, new Rays(floor), [{ group: 0, at: [0, 2, 0], size: 0.01, power: 1 }], { groups: 1, off: 0 });
    expect(light[cornerAt(floor, 0, 0, 0)]).toBeCloseTo(1 / 4, 2);
    // Two metres aside: twice the square of the distance, and it comes in at half a right angle.
    expect(light[cornerAt(floor, 2, 0, 0)]).toBeCloseTo(Math.SQRT1_2 / 8, 3);
  });

  it('is taken by what stands between, and counted to its own group', () => {
    const plate = sheet([-0.5, 1, 0.5], [1, 0, 0], [0, 0, -1], 1);
    const scene = new Rays(together([floor, plate]));
    const light = direct(
      floor,
      scene,
      [
        { group: 0, at: [0, 2, 0], size: 0.01, power: 1 },
        { group: 1, at: [3, 2, 0], size: 0.01, power: 2 },
      ],
      { groups: 2 },
    );
    const under = cornerAt(floor, 0, 0, 0);
    expect(light[under * 2]).toBe(0);
    expect(light[under * 2 + 1]).toBeGreaterThan(0.08);
    // The plate is a metre wide, half way up: its shadow is two metres wide.
    expect(light[cornerAt(floor, -2, 0, 0) * 2]).toBeGreaterThan(0.05);
  });

  it('has soft edges when the lamp is wide', () => {
    const plate = sheet([-0.5, 1, 0.5], [1, 0, 0], [0, 0, -1], 1);
    const scene = new Rays(together([floor, plate]));
    const at = cornerAt(floor, 1, 0, 0);
    const [small, wide] = [0.01, 0.6].map((size) => direct(floor, scene, [{ group: 0, at: [0, 2, 0], size, power: 1 }], { groups: 1, rays: 200 })[at]!);
    const open = Math.cos(Math.atan(0.5)) / 5;
    expect([0, 1].some((v) => Math.abs(small! / open - v) < 0.12)).toBe(true);
    expect(wide! / open).toBeGreaterThan(0.25);
    expect(wide! / open).toBeLessThan(0.75);
  });

  it('of a door goes only the way the door looks', () => {
    const wall = room(4);
    const light = direct(wall, new Rays(wall), [{ group: 0, at: [-1.9, 0, 0], facing: [1, 0, 0], size: 0.2, power: 1 }], { groups: 1, rays: 40 });
    expect(light[cornerAt(wall, 2, 0, 0)]).toBeGreaterThan(0.05);
    expect(light[cornerAt(wall, -2, 1.4, 0)]).toBe(0);
  });
});

describe('the light the walls throw back', () => {
  it('is what they are lit by times what they give back, all round', () => {
    const box = room(4);
    const corners = box.position.length / 3;
    // Every wall shines with the same light: so every corner sees just that wherever it looks.
    const scene = { mesh: box, rays: new Rays(box), light: new Float32Array(corners * 2).map((_, i) => (i % 2 ? 0.5 : 1)), albedo: new Float32Array(corners).fill(0.6) };
    const back = bounced(box, scene, { groups: 2, rays: 48 });
    const inside = Array.from({ length: corners }, (_, i) => i).filter((i) => [0, 1, 2].filter((c) => Math.abs(box.position[i * 3 + c]!) > 1.99).length === 1);
    expect(inside.length).toBeGreaterThan(100);
    for (const i of inside) {
      expect(back[i * 2]).toBeCloseTo(0.6, 1);
      expect(back[i * 2 + 1]! / back[i * 2]!).toBeCloseTo(0.5, 5);
    }
  });

  it('is nothing where nothing stands', () => {
    const floor = sheet([-1, 0, 1], [2, 0, 0], [0, 0, -2], 2);
    const corners = floor.position.length / 3;
    const back = bounced(floor, { mesh: floor, rays: new Rays(floor), light: new Float32Array(corners).fill(1), albedo: new Float32Array(corners).fill(1) }, { groups: 1 });
    expect(Math.max(...back)).toBe(0);
  });
});

describe('several meshes in one', () => {
  it('keep their corners and triangles', () => {
    const [a, b] = [sheet([0, 0, 0], [1, 0, 0], [0, 1, 0], 1), sheet([5, 0, 0], [1, 0, 0], [0, 1, 0], 2)];
    const all = together([a, b]);
    expect(all.from).toEqual([0, 4]);
    expect(all.position.length).toBe((4 + 9) * 3);
    expect(all.index.length).toBe(6 + 24);
    expect(Math.min(...all.index.slice(6))).toBe(4);
    expect(all.position[all.index[6]! * 3]).toBe(5);
  });
});
