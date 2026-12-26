import { describe, expect, it } from 'vitest';
import { EYE, TOWARDS } from '../content/stages/ember-foundry/place.ts';
import { evenedOut, greyed, heart, inPicture, inSight, pressed, seenFrom, smoothed, squared, stand, stored, surfaceIn, welded, withoutScraps } from './forge-shape.ts';
import { Rays, together, type Mesh } from './light.ts';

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

describe('putting a scan into the hall', () => {
  it('scales, turns about the upright and moves it, and turns the way its surfaces look', () => {
    const mesh = { position: new Float32Array([1, 2, 0]), normal: new Float32Array([1, 0, 0]) };
    // A quarter turn about the upright takes x to -z.
    stand(mesh, { scale: 2, turn: Math.PI / 2, at: [10, 20, 30] });
    [10, 24, 28].forEach((v, k) => expect(mesh.position[k]).toBeCloseTo(v, 5));
    [0, 0, -1].forEach((v, k) => expect(mesh.normal[k]).toBeCloseTo(v, 6));
  });
});

describe('what can be seen', () => {
  const floor = sheet([-4, 0, 4], [8, 0, 0], [0, 0, -8], 8);
  const box = sheet([-1, 2, 1], [2, 0, 0], [0, 0, -2], 2);
  const under = sheet([-4, -1, 4], [8, 0, 0], [0, 0, -8], 4);
  const back = sheet([4, 0, 4], [-8, 0, 0], [0, 0, -8], 4);

  it('is everything open to an eye, not what lies under it, nor what looks away', () => {
    const all = together([floor, under, back]);
    const seen = seenFrom(all, new Rays(all), [[0, 3, 0]]);
    const [first, second] = [floor.index.length / 3, under.index.length / 3];
    expect(seen.filter((t) => t < first).length).toBe(first);
    expect(seen.filter((t) => t >= first && t < first + second)).toEqual([]);
    expect(seen.filter((t) => t >= first + second)).toEqual([]);
  });

  it('grows with every eye', () => {
    const all = together([floor, box]);
    const rays = new Rays(all);
    const one = seenFrom(all, rays, [[0, 4, 0]]);
    const two = seenFrom(all, rays, [[0, 4, 0], [3, 1, 3]]);
    expect(one.length).toBeLessThan(all.index.length / 3);
    expect(two.length).toBeGreaterThan(one.length);
    expect(one.every((t) => two.includes(t))).toBe(true);
  });
});

describe('what the viewer looks at', () => {
  it('is what lies before them, up to the edges of the widest screen', () => {
    const at = (p: readonly number[]): Mesh => ({ position: new Float32Array([...p, ...p, ...p]), normal: new Float32Array(9), index: new Uint32Array([0, 1, 2]) });
    expect(inSight(at(TOWARDS), 0)).toBe(true);
    expect(inSight(at([EYE[0], 2, EYE[2] + 5]), 0)).toBe(false);
    expect(inSight(at([EYE[0] - 5, 2, EYE[2] - 5]), 0)).toBe(true);
    expect(inSight(at([EYE[0] + 9, 2, EYE[2] - 2]), 0)).toBe(false);
    expect(inSight(at([EYE[0], EYE[1] + 9, EYE[2] - 5]), 0)).toBe(false);
  });
});

describe('colours that do not belong there', () => {
  it('lose the blue of plastic sheets and keep how light they were, while wood and brick stay as they are', () => {
    const [r, g, b] = greyed(0.02, 0.3, 0.32);
    expect(r).toBeGreaterThan(b);
    expect(0.3 * r + 0.55 * g + 0.15 * b).toBeCloseTo(0.3 * 0.02 + 0.55 * 0.3 + 0.15 * 0.32, 1);
    const same: readonly (readonly [number, number, number])[] = [[0.3, 0.2, 0.12], [0.4, 0.15, 0.1], [0.3, 0.3, 0.3], [0.25, 0.27, 0.3]];
    for (const own of same) greyed(...own).forEach((v, k) => expect(v).toBeCloseTo(own[k]!, 5));
  });
});

describe('evening light out over a mesh', () => {
  it('knows corners that lie in one place and look the same way', () => {
    const position = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0.00001, 0, 0, 0, 0, 0, 0]);
    const normal = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0]);
    expect(Array.from(welded({ position, normal }))).toEqual([0, 1, 0, 1, 4, 4]);
  });

  it('keeps what is even, takes the edge off what is not, and does not go round a hard corner', () => {
    const [floor, wall] = [sheet([0, 0, 0], [4, 0, 0], [0, 0, -4], 4), sheet([0, 0, -4], [4, 0, 0], [0, 4, 0], 4)];
    const mesh = together([floor, wall]);
    const corners = mesh.position.length / 3;
    const even = smoothed(mesh, new Float32Array(corners).fill(0.7), 1, 3);
    for (const v of even) expect(v).toBeCloseTo(0.7, 5);
    const spot = new Float32Array(corners);
    spot[12] = 1;
    const soft = smoothed(mesh, spot, 1, 1);
    expect(soft[12]).toBeLessThan(0.5);
    expect(soft[11]).toBeGreaterThan(0.05);
    // The floor is lit and the wall is not: the wall's middle stays dark.
    const lit = smoothed(mesh, new Float32Array(corners).map((_, i) => (i < wall.position.length / 3 ? 1 : 0)), 1, 4);
    expect(lit[mesh.from[1]! + 12]).toBeLessThan(0.02);
  });
});

describe('taking the daylight out of the photographs', () => {
  it('brings a bright and a dark end of one floor together and keeps its grain', () => {
    const floor = sheet([0, 0, 0], [20, 0, 0], [0, 0, -6], 40);
    const corners = floor.position.length / 3;
    const colour = new Float32Array(corners * 3);
    for (let i = 0; i < corners; i++) {
      // Four times as bright at one end, bluish; and a grain of every second corner.
      const bright = 0.1 + (floor.position[i * 3]! / 20) * 0.3;
      const grain = i % 2 ? 1.2 : 0.8;
      colour.set([bright * grain, bright * grain, bright * grain * (1 + floor.position[i * 3]! / 20)], i * 3);
    }
    const by = evenedOut(floor, colour, 2);
    const mean = (from: number, to: number, c: number): number => {
      let [sum, n] = [0, 0];
      for (let i = 0; i < corners; i++)
        if (floor.position[i * 3]! >= from && floor.position[i * 3]! < to) {
          sum += colour[i * 3 + c]! * by[i * 3 + c]!;
          n++;
        }
      return sum / n;
    };
    // They were three and four times apart.
    for (const c of [0, 2]) expect(mean(16, 20, c) / mean(0, 4, c)).toBeLessThan(1.4);
    const [a, b] = [10 * 41 + 20, 10 * 41 + 21];
    const grain = (colour[a * 3]! * by[a * 3]!) / (colour[b * 3]! * by[b * 3]!);
    expect(Math.max(grain, 1 / grain)).toBeGreaterThan(1.4);
  });
});

describe('numbers in a picture', () => {
  it('run evenly between the corners, a little beyond the edge, and nowhere else', () => {
    const uv = new Float32Array([0.25, 0.25, 0.75, 0.25, 0.25, 0.75]);
    const out = inPicture(uv, new Uint32Array([0, 1, 2]), new Float32Array([0, 1, 0]), 1, 32, 32, -1, 2);
    expect(out[8 * 32 + 8]).toBeCloseTo(0.03, 1);
    expect(out[9 * 32 + 16]).toBeCloseTo(0.53, 1);
    expect(out[9 * 32 + 5]).toBeGreaterThanOrEqual(0);
    expect(out[2 * 32 + 2]).toBe(-1);
    expect(out[28 * 32 + 28]).toBe(-1);
  });
});

describe('a surface as a picture', () => {
  // A square of the floor, its picture's rows running to the right and its columns towards the viewer.
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const floor: Mesh = { position: new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1]), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), index: new Uint32Array([0, 2, 1, 0, 3, 2]) };
  const paint = (r: number, g: number, b: number): Uint8Array => new Uint8Array(16 * 16 * 3).map((_, i) => [r, g, b][i % 3]!);
  const middle = (out: Uint8Array): number[] => [0, 1, 2].map((k) => out[(8 * 16 + 8) * 3 + k]! / 127.5 - 1);

  it('looks where the corners look when its relief is flat', () => {
    middle(surfaceIn(floor, uv, paint(128, 128, 255), 16, 16)).forEach((v, k) => expect(v).toBeCloseTo([0, 1, 0][k]!, 1));
  });

  it('leans the way the relief leans: red along the rows, green up the picture', () => {
    const lean = Math.round(127.5 + 127.5 * Math.SQRT1_2);
    middle(surfaceIn(floor, uv, paint(lean, 128, lean), 16, 16)).forEach((v, k) => expect(v).toBeCloseTo([Math.SQRT1_2, Math.SQRT1_2, 0][k]!, 1));
    middle(surfaceIn(floor, uv, paint(128, lean, lean), 16, 16)).forEach((v, k) => expect(v).toBeCloseTo([0, Math.SQRT1_2, -Math.SQRT1_2][k]!, 1));
  });
});

describe('light as it is stored', () => {
  it('gives every group its own full light, and comes back with a square', () => {
    const light = new Float32Array([0, 0, 0.5, 4, 1, 8, 0.25, 2]);
    const { full, share } = stored(light, 2, 0.999);
    expect(full).toEqual([1, 8]);
    for (let i = 0; i < 4; i++) for (const g of [0, 1]) expect(share[i * 2 + g]! ** 2 * full[g]!).toBeCloseTo(light[i * 2 + g]!, 5);
  });
});

describe('mending the scan', () => {
  it('squares a torn post and leaves what stands beside it alone', () => {
    const post = { x: 1, z: 2, wide: 0.2, deep: 0.2, low: 0, high: 4 };
    // A spike on its right side, a dent in its left one, and a wall a metre away.
    const position = Float32Array.of(1.32, 2, 2, 0.88, 2, 2.02, 2.2, 2, 2);
    const normal = Float32Array.of(0, 0, 1, -1, 0, 0, 1, 0, 0);
    expect(squared({ position, normal }, post, 0.2, 1)).toBe(2);
    expect(position[0]).toBeCloseTo(1.2, 5);
    expect(position[3]).toBeCloseTo(0.8, 5);
    expect(position[6]).toBeCloseTo(2.2, 5);
    // The spike looked to the viewer; now it is part of the right side.
    expect(normal[0]).toBeGreaterThan(0.7);
    expect(Math.hypot(normal[0]!, normal[1]!, normal[2]!)).toBeCloseTo(1, 5);
  });
  it('takes away scraps in the air, not those on the floor', () => {
    const corners = [
      // A wall, a scrap high up, a scrap on the floor.
      [0, 0, 0, 4, 0, 0, 0, 4, 0],
      [1, 2, 1, 1.1, 2, 1, 1, 2.1, 1],
      [2, 0, 1, 2.1, 0, 1, 2, 0.05, 1],
    ];
    const position = Float32Array.from(corners.flat());
    const index = Uint32Array.from({ length: 9 }, (_, i) => i);
    expect(withoutScraps({ position, index }, Uint32Array.of(0, 0, 0, 3, 3, 3, 6, 6, 6))).toEqual([0, 2]);
  });
  it('closes a post with a timber whose sides look out', () => {
    const post = { x: 1, z: 2, wide: 0.2, deep: 0.3, low: 1, high: 3 };
    const { position: p, normal: n, index, uv } = heart(post, [0.25, 0.75], 3, 1, 2);
    expect(uv.slice(0, 4)).toEqual(Float32Array.of(0.25, 0.75, 0.25, 0.75));
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!].map((i) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]) as [number[], number[], number[]];
      const [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
      const face = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const i = index[t]! * 3;
      expect(face[0]! * n[i]! + face[2]! * n[i + 2]!).toBeGreaterThan(0);
      // The way it looks is away from the middle of the post.
      expect((a[0]! - post.x) * n[i]! + (a[2]! - post.z) * n[i + 2]!).toBeGreaterThan(0.19);
    }
  });

  it('presses a folded sheet flat, and leaves what lies beside it alone', () => {
    const position = Float32Array.of(0, 0.3, 0, 0, -0.1, 0, 2, 0.3, 0, 0, 0.9, 0, 0.99, 0.3, 0);
    const normal = Float32Array.from({ length: 15 }, (_, i) => (i % 3 === 0 ? 1 : 0));
    expect(pressed({ position, normal }, [[-1, -0.2, -1], [1, 0.45, 1]], [0.1, 0.1], 0.1, 0.2)).toBe(3);
    // In the middle a tenth of its height over the floor stays, and it looks up.
    expect(position[1]).toBeCloseTo(0.12, 5);
    expect(position[4]).toBeCloseTo(0.08, 5);
    expect(normal[1]).toBeGreaterThan(0.95);
    // Outside the box, over it, and right at its edge nothing happens.
    expect([position[7], position[10]]).toEqual([Math.fround(0.3), Math.fround(0.9)]);
    expect(position[13]).toBeGreaterThan(0.29);
  });
});
