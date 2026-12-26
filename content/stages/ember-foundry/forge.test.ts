import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { flareUp, hotColor } from './air';
import { MOUTHS, fireBehind } from './fire';
import { AT, FIRES_BY, SMOKE, along } from './hours';
import { HALL, raised } from './models';
import { firs } from './outside';
import { CAMERA, DOOR, EYE, FIRES, FLOOR, GROUPS, IRON_AT, LUMP_AT, METRE, POSTS, STROKE, SUN_WAY, TOWARDS, toHall, toWorld, type Point } from './place';
import { landsAfter } from './sparks';
import { FALL, RISE, between, ramAt, strikes, workOf } from './strokes';

/** Degrees to the right of straight ahead, and over the horizon, as the world's camera sees a place of the hall. */
function seen(p: Point): readonly [side: number, up: number] {
  const [x, y, z] = toWorld(p).map((v, i) => v - CAMERA[i]!) as [number, number, number];
  return [(Math.atan2(x, -z) * 180) / Math.PI, (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI];
}

describe('the hall in the world', () => {
  it('has the viewer at the camera, looking straight ahead', () => {
    expect(toWorld(EYE)).toEqual([...CAMERA]);
    expect(seen(TOWARDS)[0]).toBeCloseTo(0, 6);
    expect(FLOOR).toBeCloseTo(CAMERA[1] - EYE[1] * METRE, 6);
  });
  it('goes there and back', () => {
    for (const p of [IRON_AT, LUMP_AT, ...FIRES, [DOOR.x, DOOR.y1, DOOR.z0] as Point]) toHall(toWorld(p)).forEach((v, i) => expect(v).toBeCloseTo(p[i]!, 9));
  });
  it('is put there the same way by the matrix of its meshes', () => {
    for (const p of [EYE, IRON_AT, ...FIRES]) new Vector3(...p).applyMatrix4(HALL).toArray().forEach((v, i) => expect(v).toBeCloseTo(toWorld(p)[i]!, 6));
  });
  it('keeps its nearest posts out of the way of the board', () => {
    for (const post of POSTS) for (const dx of [-post.wide, post.wide]) expect(Math.abs(seen([post.x + dx, 2, post.z])[0])).toBeGreaterThan(17);
  });
  it('keeps its fires beside the board, and on every screen', () => {
    // The board is a good nine degrees wide to each side; a screen of 16:9 shows 34.
    expect(seen(IRON_AT)[0]).toBeLessThan(-14);
    expect(seen(IRON_AT)[0]).toBeGreaterThan(-30);
    expect(seen(LUMP_AT)[0]).toBeGreaterThan(9.2);
    for (const fire of FIRES) {
      expect(seen(fire)[0]).toBeGreaterThan(15);
      expect(seen(fire)[0]).toBeLessThan(33);
    }
  });
  it('lets the sun in by the door, past the hammer, to the floor before the viewer', () => {
    expect(Math.hypot(...SUN_WAY)).toBeCloseTo(1, 9);
    // From the top of the door down to the floor.
    const t = DOOR.y1 / -SUN_WAY[1];
    const [x, z] = [DOOR.x + SUN_WAY[0] * t, DOOR.z1 + SUN_WAY[2] * t];
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(EYE[0] + 2);
    expect(z).toBeLessThan(EYE[2] + 3);
  });
  it('has a wood where one looks out of the door, and nowhere else', () => {
    const wood = firs(120);
    expect(wood).toHaveLength(120);
    for (const t of wood) {
      expect(t.x).toBeLessThan(DOOR.x - 4);
      const [side] = seen([t.x, 2, t.z]);
      expect(side).toBeGreaterThan(-48);
      expect(side).toBeLessThan(-20);
    }
  });
});

describe('the hours of the forge', () => {
  it('run from night to morning', () => {
    expect(AT[0]).toBe(0);
    expect(AT[AT.length - 1]).toBe(1);
    for (let i = 1; i < AT.length; i++) expect(AT[i]!).toBeGreaterThan(AT[i - 1]!);
  });
  it('make the smoke thicker and the fires a little paler', () => {
    expect(along(SMOKE, 1)).toBeGreaterThan(along(SMOKE, 0));
    expect(along(FIRES_BY, 0)).toBe(1);
    expect(along(FIRES_BY, 1)).toBeLessThan(1);
    expect(along(FIRES_BY, 1)).toBeGreaterThan(0.7);
  });
  it('know the colour of hot iron: red, then gold, then nearly white', () => {
    let before = hotColor(0);
    for (const heat of [0.3, 0.6, 0.9, 1.2, 1.5]) {
      const now = hotColor(heat);
      expect(now[1]).toBeGreaterThan(before[1]);
      expect(now[2]).toBeGreaterThan(before[2]);
      expect(now[1]).toBeLessThanOrEqual(now[0]);
      before = now;
    }
    expect(GROUPS).toHaveLength(8);
  });
});

describe('the hammer', () => {
  const bar = (work: Parameters<typeof strikes>[0], n: number): number[] => Array.from({ length: n }, (_, b) => b).filter((b) => strikes(work, b, n));
  it('strikes once, twice or on every beat of a bar, and rests in the breaks', () => {
    expect(bar('rest', 4)).toEqual([]);
    expect(bar('slow', 4)).toEqual([0]);
    expect(bar('steady', 4)).toEqual([0, 2]);
    expect(bar('full', 4)).toEqual([0, 1, 2, 3]);
    // Steam Hammer counts its bars of five as three and two.
    expect(bar('steady', 5)).toEqual([0, 3]);
    expect(bar('steady', 3)).toEqual([0]);
    expect(workOf('drop')).toBe('full');
    expect(workOf('break')).toBe('rest');
    expect(workOf('')).toBe('steady');
  });
  it('knows how long ago the last blow was, and when the next one comes', () => {
    expect(between('steady', 1, 0.25, 4)).toEqual([1.25, 0.75]);
    expect(between('slow', 3, 0.5, 4)).toEqual([3.5, 0.5]);
    expect(between('full', 2, 0, 4)).toEqual([0, 1]);
    expect(between('steady', 4, 0.5, 5)).toEqual([1.5, 0.5]);
    expect(between('rest', 2, 0.5, 4)).toEqual([Infinity, Infinity]);
  });
  it('is down on the iron on the beat and up between two blows, whichever track plays', () => {
    for (const [bpm, n, work] of [[128, 4, 'full'], [128, 4, 'steady'], [112, 5, 'steady'], [138, 4, 'full'], [92, 4, 'slow']] as const) {
      const beat = 60 / bpm;
      let high = 0;
      let before = -1;
      for (let i = 0; i <= n * 400; i++) {
        const at = i / 400;
        const [since, until] = between(work, Math.floor(at) % n, at % 1, n);
        const ram = ramAt(since * beat, until * beat);
        expect(ram).toBeGreaterThanOrEqual(0);
        expect(ram).toBeLessThanOrEqual(1);
        if (since === 0) expect(ram).toBeLessThan(0.02);
        // It never jumps: at the fastest it falls its whole way in a tenth of a second.
        if (before >= 0) expect(Math.abs(ram - before)).toBeLessThan((beat / 400) * 17 + 0.02);
        high = Math.max(high, ram);
        before = ram;
      }
      expect(high).toBeGreaterThan(0.6);
    }
  });
  it('hangs at the top while it rests', () => {
    expect(ramAt(Infinity, Infinity)).toBe(1);
    expect(ramAt(4, Infinity)).toBe(1);
    expect(FALL).toBeLessThan(RISE);
  });
});

describe('the ram', () => {
  it('is lifted straight up in the hall, whatever numbers its corners are packed in', () => {
    // Corners are stored as small numbers, in a space of their own that is turned and scaled.
    const own = new Matrix4().compose(new Vector3(-2, 1.4, 3), new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, 0.2).normalize(), 0.8), new Vector3().setScalar(0.37));
    const corner = new Vector3(0.4, -0.2, 0.7);
    const before = corner.clone().applyMatrix4(own);
    const after = corner.clone().add(new Vector3(...raised(own, STROKE))).applyMatrix4(own);
    after.sub(before).toArray().forEach((v, i) => expect(v).toBeCloseTo(i === 1 ? STROKE : 0, 9));
  });
});

describe('the furnace', () => {
  it('flares up when it is asked to, but a small flare does not cut a great one short', () => {
    const g = { flare: 0, flareAge: Infinity, flareLong: 1 };
    flareUp(g, 0.6, 1);
    expect(g).toEqual({ flare: 0.6, flareAge: 0, flareLong: 1 });
    flareUp(g, 1.7, 1.9);
    expect(g).toEqual({ flare: 1.7, flareAge: 0, flareLong: 1.9 });
    g.flareAge = 1;
    flareUp(g, 0.6, 1);
    expect(g).toEqual({ flare: 1.7, flareAge: 1, flareLong: 1.9 });
    // It has burned down by then.
    g.flareAge = 3;
    flareUp(g, 0.6, 1);
    expect(g).toEqual({ flare: 0.6, flareAge: 0, flareLong: 1 });
  });
  it('has flames at every door, before a fire of its own', () => {
    // Its fires stand in a row from the near end to the far one; so do the doors.
    const behind = MOUTHS.map((m) => fireBehind(m.z));
    expect([...behind].sort((a, b) => a - b)).toEqual(behind);
    expect(new Set(behind).size).toBe(FIRES.length);
    for (const m of MOUTHS) {
      const [side] = seen([m.x, m.y, m.z]);
      expect(side).toBeGreaterThan(12);
      expect(side).toBeLessThan(33);
    }
  });
});

describe('sparks', () => {
  it('land when gravity says so', () => {
    // Dropped from a metre: 0.45 seconds.
    expect(landsAfter(1.02, 0)).toBeCloseTo(Math.sqrt(2 / 9.81), 3);
    expect(landsAfter(0.47, 3)).toBeGreaterThan(landsAfter(0.47, 1));
  });
});
