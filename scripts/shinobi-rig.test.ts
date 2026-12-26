import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BONES, LEGS, PARENT, REST, apart, bonesAt, grounded, joinedUp, leaning, looped, lowest, mirrored, onHim, readBvh, sharesOf, standing, strideOf, type BoneName, type Pose } from './shinobi-rig.ts';

const still = (z = 0, y = REST.hips[1]): Pose => ({ hips: new Vector3(REST.hips[0], y, z), turn: Object.fromEntries(BONES.map((b) => [b, new Quaternion()])) as Record<BoneName, Quaternion> });

/** A man of two legs in the BVH format: his first row stands straight, in the second his left thigh is raised. */
const LEG = (side: string, x: number): string => `
  JOINT ${side}UpLeg
  {
    OFFSET ${x} 0 0
    CHANNELS 3 Zrotation Yrotation Xrotation
    JOINT ${side}Leg
    {
      OFFSET 0 -7 0
      CHANNELS 3 Zrotation Yrotation Xrotation
      JOINT ${side}Foot
      {
        OFFSET 0 -7 0
        CHANNELS 3 Zrotation Yrotation Xrotation
        End Site
        {
          OFFSET 0 0 2
        }
      }
    }
  }`;
const zeros = (n: number): string => Array(n).fill('0').join(' ');
const MAN = `HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation${LEG('Left', 1)}${LEG('Right', -1)}
  JOINT Spine1
  {
    OFFSET 0 3 0
    CHANNELS 3 Zrotation Yrotation Xrotation
    JOINT Head
    {
      OFFSET 0 6 0
      CHANNELS 3 Zrotation Yrotation Xrotation
      End Site
      {
        OFFSET 0 2 0
      }
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.5
0 15 0 ${zeros(27)}
0 15 0 ${zeros(3)} 0 0 -90 ${zeros(21)}
10 15 0 ${zeros(27)}`;

describe('his skin', () => {
  it('every point follows at most four bones, and altogether exactly one of them', () => {
    for (let x = -0.35; x <= 0.36; x += 0.05)
      for (let y = 0; y <= 1.94; y += 0.05)
        for (let z = -0.22; z <= 0.22; z += 0.06) {
          const own = sharesOf([x, y, z]);
          expect(own.length).toBeGreaterThan(0);
          expect(own.length).toBeLessThanOrEqual(4);
          expect(own.reduce((s, [, v]) => s + v, 0)).toBeCloseTo(1, 9);
          expect(own.every(([, v]) => v > 0)).toBe(true);
        }
  });

  it('a sole belongs to its foot, a face to the head, and the hands behind the back to the chest', () => {
    const most = (p: readonly [number, number, number]): string => sharesOf(p)[0]![0];
    expect(most([0.28, 0.02, 0.1])).toBe('foot-l');
    expect(most([-0.27, 0.02, 0.1])).toBe('foot-r');
    expect(most([0.22, 0.3, -0.03])).toBe('shin-l');
    expect(most([-0.15, 0.68, 0.05])).toBe('thigh-r');
    expect(most([0, 1.8, 0.18])).toBe('head');
    expect(most([0, 0.97, -0.2])).toBe('chest');
    expect(most([0.3, 1.2, 0])).toBe('chest');
  });

  it('nothing is torn: neighbours follow nearly the same bones', () => {
    const at = (p: readonly [number, number, number]): Record<string, number> => Object.fromEntries(sharesOf(p));
    // Down the outside of a leg, a centimetre at a time.
    for (let y = 1.6; y > 0.02; y -= 0.01) {
      const [a, b] = [at([0.17, y, 0.02]), at([0.17, y - 0.01, 0.02])];
      for (const bone of BONES) expect(Math.abs((a[bone] ?? 0) - (b[bone] ?? 0)), `${bone} at ${y.toFixed(2)}`).toBeLessThan(0.25);
    }
  });
});

describe('a recording', () => {
  const m = readBvh(MAN);

  it('is read with its joints, its rows and their time', () => {
    expect(m.joints.map((j) => j.name)).toEqual(['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftFoot-end', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightFoot-end', 'Spine1', 'Head', 'Head-end']);
    expect(m.rows).toHaveLength(3);
    expect(m.dt).toBe(0.5);
    expect(() => readBvh(MAN.split('\n').slice(0, -1).join('\n'))).toThrow('cut short');
  });

  it('knows where every joint is', () => {
    const s = standing(m, 1);
    // The left thigh is turned by -90 degrees about x: the knee is before him, the shin points on.
    expect(s.at.get('LeftLeg')!.toArray().map((v) => Number(v.toFixed(6)))).toEqual([1, 15, 7]);
    expect(s.at.get('LeftFoot')!.toArray().map((v) => Number(v.toFixed(6)))).toEqual([1, 15, 14]);
    expect(s.at.get('RightFoot')!.toArray()).toEqual([-1, 1, 0]);
  });

  it('is put on his bones: straight legs where the man stands straight, steps as long as his legs allow, always along +z', () => {
    const poses = onHim(m);
    expect(poses).toHaveLength(2);
    // The recording went along +x for ten units with legs of fourteen.
    expect(poses[1]!.hips.x).toBeCloseTo(0, 6);
    expect(poses[1]!.hips.z).toBeCloseTo((10 * LEGS) / 14, 6);
    const at = bonesAt(poses[1]!);
    for (const side of ['l', 'r'] as const) {
      const [hip, foot] = [at[`thigh-${side}`], at[`foot-${side}`]];
      expect(Math.hypot(hip.x - foot.x, hip.z - foot.z), side).toBeLessThan(0.001);
    }
    // One thigh raised: that knee is a thigh's length ahead (the recording is turned a quarter, and so is he).
    const raised = bonesAt(poses[0]!);
    expect(raised['shin-l'].y).toBeCloseTo(raised['thigh-l'].y, 3);
    expect(raised['shin-r'].y).toBeLessThan(raised['thigh-r'].y - 0.4);
  });
});

describe('his movements', () => {
  it('a bone begins where the one before it ends, whichever way they are turned', () => {
    const p = leaning(still(), 0.6);
    const at = bonesAt(p);
    for (const b of BONES) {
      const over = PARENT[b];
      if (over) expect(at[b].distanceTo(at[over])).toBeCloseTo(new Vector3(...REST[b]).distanceTo(new Vector3(...REST[over])), 9);
    }
    // Leaning forward takes his head forward and leaves his legs alone.
    expect(at.head.z).toBeGreaterThan(0.3);
    expect(p.turn['thigh-l'].angleTo(new Quaternion())).toBe(0);
  });

  it('stands on the ground wherever the recording does', () => {
    // Up and down by ten centimetres, and once off the ground for good.
    const poses = Array.from({ length: 60 }, (_, i) => still(i * 0.03, REST.hips[1] + 0.2 + (i > 20 && i < 40 ? 0.5 * Math.sin((Math.PI * (i - 20)) / 20) : 0.01 * Math.sin(i))));
    const on = grounded(poses).map((p) => lowest(p)[0]);
    for (const [i, y] of on.entries()) if (i < 17 || i > 43) expect(Math.abs(y), `row ${i}`).toBeLessThan(0.012);
    expect(Math.max(...on)).toBeGreaterThan(0.45);
  });

  it('a loop ends as it begins, and says how far it went', () => {
    const swing = (i: number): Pose => {
      const p = still(i * 0.05);
      return { hips: p.hips, turn: { ...p.turn, 'thigh-l': new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.sin((i * Math.PI * 2) / 24) + i * 0.002) } };
    };
    const poses = Array.from({ length: 80 }, (_, i) => swing(i));
    expect(strideOf(poses, 10, 15, 40)).toBe(24);
    const l = looped(poses, 10, 24);
    expect(l.poses).toHaveLength(25);
    expect(l.metres).toBeCloseTo(1.2, 9);
    expect(apart(l.poses[0]!, l.poses.at(-1)!)).toBeLessThan(1e-9);
    expect(l.poses.every((p) => Math.abs(p.hips.z) < 1e-9)).toBe(true);
  });

  it('one movement goes over into the next without a jump and without a halt', () => {
    const a = Array.from({ length: 50 }, (_, i) => still(i * 0.04));
    const b = Array.from({ length: 50 }, (_, i) => still(7 + i * 0.06));
    const both = joinedUp(a, b, 12);
    expect(both).toHaveLength(88);
    const steps = both.slice(1).map((p, i) => p.hips.z - both[i]!.hips.z);
    expect(Math.min(...steps)).toBeGreaterThan(0.0399);
    expect(Math.max(...steps)).toBeLessThan(0.0601);
  });

  it('mirrored, his left leg does what his right leg did', () => {
    const lift = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.8).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.2));
    const p: Pose = { ...still(1), turn: { ...still().turn, 'thigh-r': lift } };
    const q = mirrored(p);
    expect(q.turn['thigh-r'].angleTo(new Quaternion())).toBe(0);
    const knee = new Vector3(0, -1, 0);
    const [mine, other] = [knee.clone().applyQuaternion(q.turn['thigh-l']), knee.clone().applyQuaternion(lift)];
    expect(mine.x).toBeCloseTo(-other.x, 9);
    expect(mine.y).toBeCloseTo(other.y, 9);
    expect(mine.z).toBeCloseTo(other.z, 9);
    expect(apart(mirrored(q), p)).toBeLessThan(1e-9);
  });
});

/** The recordings themselves lie in the git-ignored downloads: looked at where they are there. */
const RUN = join(import.meta.dirname, '../assets/external/cmu-mocap/09_01.bvh');
describe.runIf(existsSync(RUN))('the recorded run', () => {
  it('has a stride of about two and a half metres, and its feet neither sink in nor slide', () => {
    const poses = grounded(onHim(readBvh(readFileSync(RUN, 'utf8'))));
    const long = strideOf(poses, 30, 60, 95);
    const l = looped(poses, 30, long);
    expect(l.metres).toBeGreaterThan(2.2);
    expect(l.metres).toBeLessThan(3);
    expect(Math.min(...l.poses.map((p) => lowest(p)[0]))).toBeGreaterThan(-0.03);
    // While a foot carries him its ankle stays where it is, give or take what a foot rolls.
    const carried = poses.map((p) => ({ low: lowest(p), at: bonesAt(p) }));
    for (let i = 1; i < carried.length; i++) {
      const [a, b] = [carried[i - 1]!, carried[i]!];
      if (a.low[0] > 0.01 || b.low[0] > 0.01 || a.low[1] !== b.low[1]) continue;
      expect(Math.abs(b.at[b.low[1]].z - a.at[a.low[1]].z), `row ${i}`).toBeLessThan(0.03);
    }
  });
});
