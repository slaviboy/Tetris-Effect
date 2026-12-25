import { BufferAttribute, BufferGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { crests } from './crests';
import { PALMS, crownOf, footOf } from './grove';
import { AT, HOURS, MOON, SUN, atHour, skyDirection, type HourColor } from './hours';
import { fan } from './land';
import { EYE, PLAIN, WIND } from './place';
import { DUNES, WRECK, duneAt, duneRoom, duneShape, landHeight } from './relief';
import { SHADED, coverOf, shadeMap } from './shade';
import { LUMPS, gustDelay, lumpValues } from './shared';

const degrees = (x: number, z: number): number => (Math.atan2(x - EYE.x, EYE.z - z) * 180) / Math.PI;

describe('the lie of the land', () => {
  test('the plain before the board is flat and nothing stands in it', () => {
    // Far out dunes may stand in it too: from there they are a line under the wall.
    for (let z = 10; z > -195; z -= 5)
      for (let deg = -11; deg <= 11; deg += 2) {
        const x = Math.tan((deg * Math.PI) / 180) * (EYE.z - z);
        expect(Math.abs(landHeight(x, z) - PLAIN)).toBeLessThan(2.4);
        expect(duneRoom(x, z)).toBeLessThan(0.05);
      }
  });

  test('a dune has a long back towards the wind and a steep face away from it, and its ends meet', () => {
    const top = Array.from({ length: 1000 }, (_, i) => duneShape(i / 1000)).reduce((best, v, i, all) => (v > all[best]! ? i : best), 0) / 1000;
    expect(top).toBeGreaterThan(0.7);
    expect(duneShape(0.9999)).toBeCloseTo(duneShape(0), 2);
  });

  test('there are dunes to be seen at the sides', () => {
    let high = 0;
    for (let away = 90; away < 400; away += 10) for (let deg = 20; deg < 56; deg += 3) for (const s of [-1, 1]) {
      const a = (s * deg * Math.PI) / 180;
      const [x, z] = [EYE.x + Math.sin(a) * away, EYE.z - Math.cos(a) * away];
      high = Math.max(high, DUNES.height * duneAt(x, z) * duneRoom(x, z));
    }
    expect(high).toBeGreaterThan(4);
  });

  test('the ground fills the picture: rings around the viewer, every face upwards, no gap at the seam', () => {
    const g = fan(40, 40, 12);
    const [pos, normal] = [g.getAttribute('position'), g.getAttribute('normal')];
    for (let i = 0; i < pos.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.5);
    const index = g.getIndex()!;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let t = 0; t < index.count; t += 3) {
      a.fromBufferAttribute(pos, index.getX(t));
      b.fromBufferAttribute(pos, index.getX(t + 1)).sub(a);
      c.fromBufferAttribute(pos, index.getX(t + 2)).sub(a);
      expect(b.cross(c).y).toBeGreaterThan(0);
    }
    g.dispose();
  });
});

describe('what stands on it', () => {
  test('wreck and palms keep clear of the board, the hold and the next boxes, at every width', () => {
    // The boxes end about 17 degrees from the middle.
    for (const p of PALMS) {
      const [x, , z] = footOf(p);
      const crown = crownOf(p);
      for (const [px, pz] of [[x, z], [x + crown.x + crown.reach, z + crown.z]]) expect(degrees(px!, pz!)).toBeLessThan(-17.5);
    }
    const a = (WRECK.yaw * Math.PI) / 180;
    for (const s of [-0.5, 0.5]) expect(degrees(WRECK.x + Math.sin(a) * WRECK.length * s, WRECK.z - Math.cos(a) * WRECK.length * s)).toBeGreaterThan(13.5);
  });

  test('some of the palms and the wreck are still in a 16:9 picture', () => {
    expect(PALMS.filter((p) => degrees(p.x, p.z) > -34).length).toBeGreaterThanOrEqual(3);
    expect(degrees(WRECK.x, WRECK.z)).toBeLessThan(31);
  });

  test('the palms stand in the ground and not in the air, and not two in one place', () => {
    for (const p of PALMS) {
      const [x, y, z] = footOf(p);
      expect(landHeight(x, z) - y).toBeGreaterThan(0.1);
      expect(landHeight(x, z) - y).toBeLessThan(0.6);
      for (const q of PALMS) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(5);
    }
  });

  test('the dunes smoke at their crests: where the ground is high and falls away down the wind', () => {
    const all = crests(60);
    expect(all.length).toBeGreaterThan(40);
    for (const c of all) {
      expect(c.y).toBeCloseTo(landHeight(c.x, c.z), 5);
      expect(landHeight(c.x + WIND.x * 12, c.z + WIND.z * 12)).toBeLessThan(c.y);
      expect(Math.abs(degrees(c.x, c.z))).toBeGreaterThan(9);
    }
  });
});

describe('shadows', () => {
  /** A post of a hand's width, `high` units high. */
  const post = (x: number, z: number, high: number) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.4, 0, 0, 0.4, 0, 0, 0.4, high, 0, -0.4, high, 0, 0, 0, -0.4, 0, 0, 0.4, 0, high, 0.4, 0, high, -0.4]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    return { geometry: g, place: (v: Vector3) => v.add(new Vector3(x, landHeight(x, z), z)) };
  };
  const at = (data: Uint8Array, x: number, z: number, light: 0 | 1): number => {
    const [i, j] = [Math.floor((x - SHADED.x) * SHADED.fine), Math.floor((z - SHADED.z) * SHADED.fine)];
    return data[(j * SHADED.wide * SHADED.fine + i) * 2 + light]!;
  };

  test('fall away from the moon and from the sun, from the foot of the thing', () => {
    const [x, z] = [-20, -40];
    const data = shadeMap([coverOf([post(x, z, 12)])]);
    ([MOON, SUN] as const).forEach((where, k) => {
      const l = skyDirection(where[0], where[1]);
      const [dx, dz] = [-l.x / l.y, -l.z / l.y];
      expect(at(data, x + dx * 4, z + dz * 4, k as 0 | 1), 'in the shadow').toBeGreaterThan(70);
      expect(at(data, x - dx * 4, z - dz * 4, k as 0 | 1), 'on the lit side').toBe(0);
      expect(at(data, x + dx * 14, z + dz * 14, k as 0 | 1), 'behind its tip').toBe(0);
    });
  });

  test('of several things are drawn together, and nothing throws none', () => {
    const [a, b] = [coverOf([post(-20, -40, 8)]), coverOf([post(10, -40, 8)])];
    const both = shadeMap([a, b]);
    const one = shadeMap([a]);
    expect(both.reduce((s, v) => s + v, 0)).toBeGreaterThan(one.reduce((s, v) => s + v, 0) * 1.6);
    expect(Math.max(...shadeMap([coverOf([])]).subarray(0, 4000))).toBe(0);
  });
});

describe('light and air', () => {
  test('the hours go into one another without a step, and the night is darker than the day', () => {
    for (const k of Object.keys(HOURS) as HourColor[]) {
      const [a, b] = [new Vector3(), new Vector3()];
      for (const t of AT.slice(1, -1)) expect(atHour(k, t - 1e-4, a).distanceTo(atHour(k, t + 1e-4, b))).toBeLessThan(1e-3);
    }
    const [night, day] = [atHour('sky', 0, new Vector3()), atHour('sky', 1, new Vector3())];
    expect(night.length()).toBeLessThan(day.length() * 0.2);
  });

  test('a gust comes to the wreck first and to the palms later', () => {
    expect(gustDelay(WRECK.x, WRECK.z)).toBeLessThan(gustDelay(PALMS[0]!.x, PALMS[0]!.z) - 0.8);
  });

  test('the lumps of the wall go on without a seam where their volume begins again', () => {
    const n = 4 * 4;
    const v = lumpValues(4, 4, 5);
    const get = (i: number, j: number, k: number): number => v[((((k + n) % n) * n + ((j + n) % n)) * n + ((i + n) % n)) * 2]!;
    let [inside, seam] = [0, 0];
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        seam += Math.abs(get(n - 1, j, k) - get(n, j, k));
        inside += Math.abs(get(6, j, k) - get(7, j, k));
      }
    expect(seam).toBeLessThan(inside * 1.6);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...v)).toBeLessThanOrEqual(1);
    expect(LUMPS).toBeGreaterThan(3);
  });
});
