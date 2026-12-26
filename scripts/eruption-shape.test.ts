import { describe, expect, it } from 'vitest';
import { UNIT, arrival, at, blurred, each, fanOf, fieldOf, filled, fromScan, gathered, heatOf, isSmoke, lightAt, onGrid, onMap, sloped, wayOf, type Glow } from './eruption-shape.ts';

describe('where the scan lies', () => {
  it('is as large on the map as the map is stretched there', () => {
    const [a, b] = [onMap(0, 0), onMap(300, 400)];
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(500 * 1.022, 6);
    // To the right on the site is east and a little south on the map; towards the viewer is south.
    expect(onMap(100, 0)[0]).toBeGreaterThan(a[0]);
    expect(onMap(100, 0)[1]).toBeLessThan(a[1]);
    expect(onMap(0, 100)[1]).toBeLessThan(a[1]);
  });

  it('is as large on the Icelandic grid as it is', () => {
    const [a, b] = [onGrid(0, 0), onGrid(300, 400)];
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(500, 6);
  });

  it('keeps the heights of the scan in step with its width', () => {
    const [low, high] = [fromScan(1, 0, 1), fromScan(1, 1, 1)];
    // The two were found apart from each other: a metre up is a metre across to within half a percent.
    expect((high[1] - low[1]) / UNIT).toBeCloseTo(1, 1);
    expect(Math.abs((high[1] - low[1]) / UNIT - 1)).toBeLessThan(0.005);
    expect(low[0]).toBeCloseTo(UNIT, 9);
  });
});

describe('the heat in a photograph', () => {
  it('rises from black crust over red and yellow to white', () => {
    const line = [heatOf(46, 43, 52), heatOf(110, 45, 50), heatOf(160, 58, 60), heatOf(225, 85, 54), heatOf(250, 120, 50), heatOf(255, 185, 65), heatOf(255, 230, 130), heatOf(255, 252, 235)];
    for (let i = 1; i < line.length; i++) expect(line[i]).toBeGreaterThan(line[i - 1]!);
    expect(line[0]).toBeLessThan(0.02);
    expect(line.at(-1)).toBeGreaterThan(0.95);
  });

  it('finds none in grey ground, blue crust and smoke', () => {
    for (const [r, g, b] of [[60, 58, 56], [48, 52, 66], [150, 155, 180], [210, 214, 236]] as const) expect(heatOf(r, g, b)).toBeLessThan(0.02);
  });

  it('tells smoke from ground', () => {
    expect(isSmoke(150, 155, 180)).toBe(true);
    expect(isSmoke(48, 52, 66)).toBe(false);
    expect(isSmoke(105, 90, 74)).toBe(false);
  });
});

describe('maps of numbers', () => {
  const plane = each(fieldOf(-10, -4, 0.5, 60, 40), (x, z) => 2 * x - 3 * z + 1);

  it('are exact on a plane', () => {
    for (const [x, z] of [[-3.3, 2.2], [0, 0], [11.7, 9.1]] as const) expect(at(plane, x, z)).toBeCloseTo(2 * x - 3 * z + 1, 4);
  });

  it('stay as they are when they are blurred, holes left out', () => {
    const holes = { ...plane, v: plane.v.map((_, k) => (k % 7 === 0 ? NaN : 5)) };
    for (const v of blurred(holes, 2).v) expect(v).toBeCloseTo(5, 5);
  });

  it('get their holes filled with what lies round them', () => {
    const [w, h] = [40, 30];
    const known = new Uint8Array(w * h).fill(1);
    const picture = Float32Array.from({ length: w * h }, (_, k) => (k % w) * 0.1);
    for (let j = 10; j < 20; j++) for (let i = 12; i < 24; i++) known[j * w + i] = 0;
    const torn = picture.map((v, k) => (known[k] ? v : 99));
    const [whole] = filled([torn], known, w, h);
    for (let k = 0; k < w * h; k++) {
      if (known[k]) expect(whole![k]).toBe(torn[k]);
      else {
        expect(whole![k]).toBeGreaterThan(0.9);
        expect(whole![k]).toBeLessThan(2.6);
      }
    }
  });

  it('get a slope where they break off', () => {
    const wall = each(fieldOf(0, 0, 1, 40, 12), (x) => (x < 10 ? 10 : 0));
    const may = Uint8Array.from(wall.v, (_, k) => (k % 40 >= 10 ? 1 : 0));
    const slope = sloped(wall, may, 0.5);
    expect(slope.v[5 * 40 + 9]).toBe(10);
    expect(slope.v[5 * 40 + 10]).toBeCloseTo(9.5, 5);
    expect(slope.v[5 * 40 + 20]).toBeCloseTo(4.5, 5);
    expect(slope.v[5 * 40 + 35]).toBe(0);
  });
});

describe('the way of the lava', () => {
  it('spreads as far in every direction', () => {
    const speed = fieldOf(-20, -20, 0.5, 80, 80, 2);
    const time = arrival(speed, [[0.25, 0.25]]);
    for (const [x, z] of [[15, 0.25], [0.25, -15], [10, 10], [-12, 6]] as const) expect(at(time, x, z)).toBeCloseTo(Math.hypot(x - 0.25, z - 0.25) / 2, 0);
    // First-order front: never more than a tenth late on the diagonal.
    expect(at(time, 12, 12)).toBeLessThan((Math.hypot(12, 12) / 2) * 1.1);
  });

  it('is quick in a channel and never crosses what does not flow', () => {
    const speed = each(fieldOf(0, 0, 1, 30, 30), (x, z) => (x > 14 && x < 16 ? 0 : Math.abs(z - 5.5) < 1 ? 4 : 0.5));
    const time = arrival(speed, [[1.5, 5.5]]);
    expect(at(time, 11.5, 5.5)).toBeCloseTo(10 / 4, 1);
    expect(at(time, 1.5, 15.5)).toBeGreaterThan(15);
    expect(time.v[5 * 30 + 25]).toBe(Infinity);
  });

  it('points away from where it came', () => {
    const time = arrival(fieldOf(-20, -20, 0.5, 80, 80, 1), [[0.25, 0.25]]);
    const way = wayOf(time, 1.5);
    expect(at(way.x, 12, 0.25)).toBeGreaterThan(0.9);
    expect(at(way.z, 0.25, -12)).toBeLessThan(-0.9);
    for (let k = 0; k < way.x.v.length; k++) expect(Math.hypot(way.x.v[k]!, way.z.v[k]!)).toBeLessThan(1.0001);
  });

  it('does not start outside its map', () => {
    expect(() => arrival(fieldOf(0, 0, 1, 10, 10, 1), [[20, 3]])).toThrow(/outside/);
  });
});

describe('the light of the lava', () => {
  const level = (): number => 0;

  it('is gathered into pieces that shine as much together', () => {
    const heat = each(fieldOf(0, 0, 1, 40, 40), (x, z) => (x < 20 && z < 20 ? 1 : 0));
    const pieces = gathered(heat, level, 8, (x) => (x < 12 ? 0 : 1));
    expect(pieces.reduce((sum, g) => sum + g.power, 0)).toBeCloseTo(400, 1);
    for (const g of pieces) {
      expect(g.x).toBeLessThan(20);
      expect(g.group).toBe(g.x < 12 ? 0 : 1);
    }
  });

  const lamp: Glow = { x: 0, y: 20, z: 0, power: 100, group: 0, flat: false };
  const out = new Float32Array(3);

  it('falls off with the square of the distance', () => {
    const one = Math.hypot(...lightAt(30, 20, 0, [lamp], level, out));
    const two = Math.hypot(...lightAt(60, 20, 0, [lamp], level, out));
    expect(one / two).toBeCloseTo(4, 3);
    expect(one).toBeCloseTo(100 / 900, 4);
  });

  it('comes from where the lamp is and not through a hill', () => {
    lightAt(30, 1, 0, [lamp], level, out);
    expect(out[0]).toBeLessThan(0);
    expect(out[1]).toBeGreaterThan(0);
    const hill = (x: number): number => (x > 12 && x < 18 ? 40 : 0);
    expect(Math.hypot(...lightAt(30, 1, 0, [lamp], hill, out))).toBe(0);
  });

  it('is no brighter than a stream can be when one stands in it', () => {
    const under: Glow = { x: 0, y: 0.4, z: 0, power: 100, group: 0, flat: true };
    expect(Math.hypot(...lightAt(0.6, 0.6, 0, [under], level, out))).toBeLessThan(1);
  });
});

describe('the land as a fan of triangles', () => {
  const land = (x: number, z: number): number => 9 * Math.sin(x / 37) * Math.cos(z / 51) + (z < -240 && z > -300 ? 45 * Math.exp(-(((x - 30) / 60) ** 2)) : 0);
  const eye = [0, 20, 0] as const;
  const fan = fanOf(land, { eye, ahead: 0, front: 1, share: 0.75, near: 1.5, far: 3000, error: 0.0012, grid: 128 });
  const corner = (k: number): [number, number, number] => [fan.position[k * 3]!, fan.position[k * 3 + 1]!, fan.position[k * 3 + 2]!];

  it('looks upwards everywhere', () => {
    for (let t = 0; t < fan.index.length; t += 3) {
      const [a, b, c] = [corner(fan.index[t]!), corner(fan.index[t + 1]!), corner(fan.index[t + 2]!)];
      expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
    }
  });

  it('has its corners on the land and is no finer than it has to be', () => {
    // To the last bit of a number of 32 bits.
    for (let k = 0; k < fan.position.length / 3; k++) expect(corner(k)[1]).toBeCloseTo(land(corner(k)[0], corner(k)[2]), 2);
    // The finest it could be is 2 x 128 x 128.
    expect(fan.index.length / 3).toBeLessThan(128 * 128);
    expect(fan.index.length / 3).toBeGreaterThan(500);
  });

  it('stays as near to the land as it was asked to, as the viewer sees it', () => {
    let seen = 0;
    for (let k = 0; k < 160; k++) {
      const [turn, r] = [((k * 0.618) % 1) * 1.8 - 0.9, 12 * 1.4 ** (((k * 0.381) % 1) * 8)];
      const [x, z] = [Math.sin(turn) * r, -Math.cos(turn) * r];
      for (let t = 0; t < fan.index.length; t += 3) {
        const [a, b, c] = [corner(fan.index[t]!), corner(fan.index[t + 1]!), corner(fan.index[t + 2]!)];
        const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        const [u, v] = [((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area];
        if (u < 0 || v < 0 || u + v > 1) continue;
        const off = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v - land(x, z);
        // The error is measured at the middle of every line: between them it may be a little more.
        expect(Math.abs(off) / Math.hypot(r, eye[1])).toBeLessThan(0.0012 * 2.5);
        seen++;
        break;
      }
    }
    expect(seen).toBeGreaterThan(130);
  });

  it('has no cracks: a side that belongs to one triangle only lies at the edge or before something hidden', () => {
    const sides = new Map<string, number>();
    for (let t = 0; t < fan.index.length; t += 3)
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
        const [p, q] = [fan.index[t + a]!, fan.index[t + b]!];
        const key = p < q ? `${p} ${q}` : `${q} ${p}`;
        sides.set(key, (sides.get(key) ?? 0) + 1);
      }
    expect(Math.max(...sides.values())).toBe(2);
    // Straight ahead and near nothing hides anything: there every side has two neighbours.
    for (const [key, n] of sides) {
      const [p, q] = key.split(' ').map((k) => corner(Number(k))) as [[number, number, number], [number, number, number]];
      const inner = [p, q].every(([x, , z]) => z < -4 && Math.hypot(x, z) < 90 && Math.abs(x) < -z);
      if (inner) expect(n).toBe(2);
    }
  });

  it('has land wherever the viewer sees some', () => {
    // Flat hilltops far away that just peep over the ridge before them: their triangles are large, and most of each is hidden.
    const ridges = (x: number, z: number): number => 34 * Math.exp(-(((z + 300) / 40) ** 2)) + (52 + 16 * Math.sin(x / 190) * Math.cos(z / 230)) * Math.exp(-(((z + 1250) / 420) ** 2));
    const mesh = fanOf(ridges, { eye, ahead: 0, front: 1, share: 0.75, near: 1.5, far: 3000, error: 0.0012, grid: 128 });
    const at3 = (k: number): readonly [number, number] => [mesh.position[k * 3]!, mesh.position[k * 3 + 2]!];
    let [looked, open] = [0, 0];
    for (let turn = -0.9; turn <= 0.9; turn += 0.03) {
      let highest = -Infinity;
      for (let r = 4; r < 2700; r *= 1.03) {
        const [x, z] = [Math.sin(turn) * r, -Math.cos(turn) * r];
        const rise = (ridges(x, z) - eye[1]) / r;
        const visible = rise > highest + 0.002;
        highest = Math.max(highest, rise);
        if (!visible) continue;
        looked++;
        let found = false;
        for (let t = 0; t < mesh.index.length && !found; t += 3) {
          const [a, b, c] = [at3(mesh.index[t]!), at3(mesh.index[t + 1]!), at3(mesh.index[t + 2]!)];
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          const [u, v] = [((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (z - a[1])) / area, ((b[0] - a[0]) * (z - a[1]) - (x - a[0]) * (b[1] - a[1])) / area];
          found = u > -1e-3 && v > -1e-3 && u + v < 1.001;
        }
        if (!found) open++;
      }
    }
    expect(looked).toBeGreaterThan(200);
    expect(open).toBe(0);
  });

  it('leaves out what lies behind the hill', () => {
    // The hill at 270 m is 45 m high: the plain right behind it is not seen.
    const behind = Array.from({ length: fan.position.length / 3 }, (_, k) => corner(k)).filter(([x, , z]) => Math.abs(x - 30) < 25 && z < -330 && z > -520);
    const beside = Array.from({ length: fan.position.length / 3 }, (_, k) => corner(k)).filter(([x, , z]) => Math.abs(x + 260) < 25 && z < -330 && z > -520);
    expect(behind.length).toBeLessThan(beside.length * 0.6 + 4);
  });
});
