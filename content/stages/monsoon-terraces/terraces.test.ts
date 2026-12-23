import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { seeded } from '@prismfall/sdk';
import { DEFAULT_LAND } from './landShape';
import { sampleGround, groundAt } from './groundMap';
import { cutStair, FACE_SCALE, MESH_DETAIL, MESH_RANGE, type StairMesh } from './stair';
import { EYE, inPicture, mirrorShare, onBank, seenAt, Terraces, type Slope } from './terraces';

const land = new Terraces(DEFAULT_LAND);
const RAD = Math.PI / 180;
const from = (azimuth: number, r: number): [number, number] => [EYE.x + Math.sin(azimuth * RAD) * r, EYE.z - Math.cos(azimuth * RAD) * r];
/** Places all over the picture, even as the eye sees them. */
const places = (n: number, seed: number, near = 40, far = 215, wide = 45): [number, number][] => {
  const rand = seeded(seed);
  return Array.from({ length: n }, () => from((rand() * 2 - 1) * wide, near * Math.pow(far / near, rand())));
};

describe('the stair of the hillside', () => {
  it('has forty-five steps, each a man’s knee to a man’s waist above the one below', () => {
    expect(land.count).toBe(45);
    expect(land.levels[0]).toBe(-31);
    for (let k = 0; k < land.count; k++) {
      expect(land.rise(k)).toBeGreaterThanOrEqual(0.78 - 1e-9);
      expect(land.rise(k)).toBeLessThanOrEqual(1.25 + 1e-9);
      if (k > 0) expect(land.rise(k)).toBeGreaterThan(land.rise(k - 1) - 1e-9);
      // Every height belongs to the step it lies on.
      expect(land.step(land.levels[k]!)).toBe(k);
      expect(land.step(land.levels[k]! + land.rise(k) * 0.999)).toBe(k);
    }
    expect(land.step(land.levels[0]! - 0.01)).toBe(-1);
    expect(land.step(land.levels[land.count]!)).toBe(land.count);
  });

  it('holds level water behind low banks everywhere', () => {
    const o: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
    const kinds = { water: 0, bank: 0, hill: 0 };
    for (const [x, z] of places(4000, 5)) {
      const kind = land.ground(x, z);
      const y = land.height(x, z);
      const k = land.step(land.slope(x, z, o).s);
      kinds[kind]++;
      if (kind === 'hill') expect(y).toBeCloseTo(o.s, 9);
      else if (kind === 'water') expect(y).toBe(land.levels[k]!);
      else {
        expect(y).toBeGreaterThanOrEqual(land.levels[k]!);
        expect(y).toBeLessThanOrEqual(land.levels[k]! + DEFAULT_LAND.bank.height);
      }
    }
    // Most of the hills is water; the rest is what holds it, the valley and the ridges.
    expect(kinds.water).toBeGreaterThan(kinds.bank * 1.4);
    expect(kinds.water / 4000).toBeGreaterThan(0.4);
  });

  it('runs its banks along the contours, so that no two can cross', () => {
    const lines = land.banks();
    // The lowest ones lie below the picture, the highest in the mist.
    expect(new Set(lines.map((l) => l.level)).size).toBeGreaterThan(30);
    for (const side of [-1, 1]) expect(lines.filter((l) => l.side === side).reduce((s, l) => s + l.length, 0)).toBeGreaterThan(1500);
    let worst = 0;
    for (const l of lines) {
      for (let i = 0; i < l.along.length; i++) worst = Math.max(worst, Math.abs(land.smooth(l.points[i * 2]!, l.points[i * 2 + 1]!) - land.levels[l.level]!));
      for (let i = 1; i < l.along.length; i++) expect(l.along[i]!).toBeGreaterThan(l.along[i - 1]!);
    }
    // A fifth of the lowest step at most: a line never comes near the one above or below it.
    expect(worst).toBeLessThan(0.16);
  });

  it('puts what stands on a bank on that bank', () => {
    const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
    let off = 0;
    let n = 0;
    for (const l of land.banks()) {
      for (let t = 1; t < l.length; t += 7) {
        onBank(land, l, t, 0, spot);
        expect(spot.y).toBeCloseTo(land.levels[l.level]! + DEFAULT_LAND.bank.height, 6);
        onBank(land, l, t, 0.5, spot);
        n++;
        if (Math.abs(land.height(spot.x, spot.z) - spot.y) > 0.14) off++;
        expect(Math.hypot(spot.ux, spot.uz)).toBeCloseTo(1, 6);
      }
    }
    expect(n).toBeGreaterThan(500);
    expect(off / n).toBeLessThan(0.06);
  });

  it('is broad where the hill is gentle', () => {
    const o: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
    const gentle: number[] = [];
    const steep: number[] = [];
    for (const [x, z] of places(1500, 9)) {
      const g = land.slope(x, z, o).g;
      const k = land.step(o.s);
      if (k < 0 || k >= land.count) continue;
      (g < 0.25 ? gentle : g > 0.5 ? steep : []).push(land.rise(k) / g);
    }
    const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
    expect(gentle.length).toBeGreaterThan(80);
    expect(mean(gentle)).toBeGreaterThan(2.5 * mean(steep));
    // On a shelf the hill climbs less away from the eye than it would without it.
    const plain = new Terraces({ ...DEFAULT_LAND, shelves: [] });
    for (const s of DEFAULT_LAND.shelves) {
      const climbs = (t: Terraces): number => t.smooth(...from(s.azimuth, s.distance + 2)) - t.smooth(...from(s.azimuth, s.distance - 2));
      expect(climbs(land), `the shelf ${s.azimuth} degrees off`).toBeLessThan(0.7 * climbs(plain));
    }
  });
});

describe('the stair as the player sees it', () => {
  it('measures the picture as the resting camera does', () => {
    const camera = new PerspectiveCamera(42, 16 / 9, 0.1, 2000);
    camera.position.set(EYE.x, EYE.y, EYE.z);
    camera.rotation.x = -2 * RAD;
    camera.updateMatrixWorld();
    for (const [x, z] of places(60, 13)) {
      const y = land.height(x, z);
      expect(inPicture(y, z)).toBeCloseTo(new Vector3(x, y, z).project(camera).y, 6);
    }
  });

  it('finds the place on the water where a thing above it is mirrored', () => {
    const [above, high, away] = [24, 1.4, 70];
    const share = mirrorShare(above, high);
    // The angle in is the angle out.
    expect(Math.atan2(above, away * share)).toBeCloseTo(Math.atan2(high, away * (1 - share)), 9);
  });

  it('shows ten steps of water and more on each hill, on a 16:9 screen as well', () => {
    for (const side of [-1, 1]) {
      const seen = new Set<number>();
      for (let r = 40; r < 215; r += 0.7)
        for (let a = 21; a <= 34; a += 1) {
          const [x, z] = from(a * side, r);
          if (land.ground(x, z) !== 'water') continue;
          const y = land.height(x, z);
          if (inPicture(y, z) > -1 && land.inSight(x, y + 0.02, z)) seen.add(land.step(land.smooth(x, z)));
        }
      expect(seen.size, side < 0 ? 'left' : 'right').toBeGreaterThanOrEqual(10);
    }
  });

  it('lies low behind the board', () => {
    for (let a = -11; a <= 11; a += 1)
      for (let r = 45; r < 230; r += 3) {
        const [x, z] = from(a, r);
        // Below the middle of the picture (the camera looks two degrees down) until the mist has it.
        expect(seenAt(x, land.height(x, z), z).elevation, `${a} deg, ${r} units`).toBeLessThan(r < 200 ? -3 : -2);
      }
  });

  it('hides what lies behind a rise, and not what stands on it', () => {
    let seen = 0;
    let hidden = 0;
    for (const [x, z] of places(400, 21, 60, 200)) {
      const y = land.height(x, z);
      const eye = { r: Math.hypot(x - EYE.x, z - EYE.z), up: y + 0.02 - EYE.y };
      // Walk the line of sight: does the land come over it anywhere?
      let free = true;
      for (let s = 36 / eye.r; s < 1 - 1.4 / eye.r; s += 0.4 / eye.r) if (land.height(EYE.x + (x - EYE.x) * s, EYE.z + (z - EYE.z) * s) > EYE.y + eye.up * s + 0.12) free = false;
      const says = land.inSight(x, y + 0.02, z);
      if (says) seen++;
      else hidden++;
      // Never "seen" where it is well hidden.
      if (says && !free) hidden += 0.001;
    }
    expect(seen).toBeGreaterThan(200);
    expect(hidden).toBeGreaterThan(5);
    // The thousandths count what it got wrong: a few places at the very edge of a bank.
    expect(Math.round((hidden % 1) * 1000)).toBeLessThan(24);
  });

  it('keeps a small map of its height for the mist', () => {
    const map = sampleGround(land);
    let worst = 0;
    for (const [x, z] of places(600, 31, 45, 210)) worst = Math.max(worst, Math.abs(groundAt(map, x, z) - land.smooth(x, z)));
    expect(worst).toBeLessThan(0.75);
  });
});

describe('the mesh cut out of it', () => {
  let mesh: StairMesh;
  const detail = MESH_DETAIL.low;
  it('is cut at every detail level finer than the one before', async () => {
    mesh = await cutStair(land, detail);
    const order = ['low', 'medium', 'high', 'ultra'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(MESH_DETAIL[order[i]!].column).toBeLessThan(MESH_DETAIL[order[i - 1]!].column);
      expect(MESH_DETAIL[order[i]!].row).toBeLessThan(MESH_DETAIL[order[i - 1]!].row);
    }
    expect(mesh.water.index.length).toBeGreaterThan(10_000);
  });

  it('has only level water, facing up', () => {
    const levels = new Set([...land.levels].map((v) => Math.fround(v)));
    const p = mesh.water.position;
    for (let v = 0; v < p.length; v += 3) expect(levels.has(p[v + 1]!)).toBe(true);
    const { index } = mesh.water;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
      // One step to a triangle: water never climbs a bank.
      expect(p[a + 1]).toBe(p[b + 1]);
      expect(p[a + 1]).toBe(p[c + 1]);
    }
  });

  /** Area of a mesh's triangles seen from above, positive where they face up. */
  const plan = (p: Float32Array, index: Uint32Array): number => {
    let sum = 0;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
      sum += ((p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!)) / 2;
    }
    return sum;
  };

  it('covers the ground once, without a gap', () => {
    const radii: number[] = [];
    for (let r: number = MESH_RANGE.near; r < MESH_RANGE.far; r *= 1 + detail.row * (r < MESH_RANGE.mid ? 1 : 2.2)) radii.push(r);
    const angles: number[] = [];
    for (let a = detail.column / 2; a < MESH_RANGE.wide; a += detail.column * (a < MESH_RANGE.fine ? 1 : 3)) angles.push(a);
    let across = Math.sin(detail.column * RAD);
    for (let j = 1; j < angles.length; j++) across += 2 * Math.sin((angles[j]! - angles[j - 1]!) * RAD);
    const area = ((radii[radii.length - 1]! ** 2 - radii[0]! ** 2) / 2) * across;
    const water = plan(mesh.water.position, mesh.water.index);
    const earth = plan(mesh.earth.position, mesh.earth.index);
    expect(water).toBeGreaterThan(0);
    expect((water + earth) / area).toBeCloseTo(1, 4);
  });

  it('stands a wall under every lip, from the water below it to the grass on it', () => {
    const { position: p, face } = mesh.earth;
    const lip = DEFAULT_LAND.bank.height;
    const near = (y: number, list: readonly number[]): boolean => list.some((v) => Math.abs(v - y) < 1e-3);
    const feet = [...land.levels];
    const lips = [...land.levels].map((y) => y + lip).concat(land.levels[land.count]!);
    let walls = 0;
    for (let v = 0; v < face.length / 4; v++) {
      const f = (face[v * 4 + 3]! / 32767) * FACE_SCALE;
      const y = p[v * 3 + 1]!;
      if (f < 0.01) {
        walls++;
        expect(near(y, feet), `foot of a wall at ${y}`).toBe(true);
      } else if (Math.abs(f - 1) < 0.001) expect(near(y, lips), `lip at ${y}`).toBe(true);
    }
    expect(walls).toBeGreaterThan(5000);
  });
});
