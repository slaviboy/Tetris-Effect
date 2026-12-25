import { describe, expect, it } from 'vitest';
import { AnimationClip, AnimationMixer, Bone, Group, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three/webgpu';
import { RevealTracker, aheadOf, buildPath, feetSpeed, herdRounds, holdBones, inPlaceClip, lateralWaypoints, pathCycle, pathState, revealTarget, stopWeight, strollTime, type PathPlan } from './modelMotion';

/** A root (scaled 0.01 and turned Z-up like many exports) with hips and two legs. */
function rig(): { root: Group; hips: Bone } {
  const root = new Group();
  const armature = new Bone();
  armature.name = 'Armature';
  armature.scale.setScalar(0.01);
  armature.rotation.x = -Math.PI / 2;
  const hips = new Bone();
  hips.name = 'Hips';
  hips.position.set(0, 0, 100);
  const legL = new Bone();
  legL.name = 'LegL';
  const legR = new Bone();
  legR.name = 'LegR';
  hips.add(legL, legR);
  armature.add(hips);
  root.add(armature);
  return { root, hips };
}

describe('root motion removal', () => {
  it('locks the hips horizontally, keeps the bob, and measures the ground speed', () => {
    const { root, hips } = rig();
    // In the Z-up armature, forward is -y in its space; 150 units/s there = 1.5 world units/s.
    const times = [0, 0.25, 0.5, 0.75, 1];
    const values = times.flatMap((t) => [0, -150 * t, 100 + 5 * Math.sin(t * Math.PI * 2)]);
    // The last key snaps back to the start, as looped exports often do.
    values.splice(12, 3, 0, 0, 100);
    const leg = new QuaternionKeyframeTrack('LegL.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
    const clip = new AnimationClip('Walk', 1, [new VectorKeyframeTrack('Hips.position', times, values), leg]);
    const result = inPlaceClip(clip, root);
    expect(result.bone).toBe('Hips');
    expect(result.speed).toBeCloseTo(1.5, 5);
    expect(result.clip.tracks[1]).toBe(leg);
    const mixer = new AnimationMixer(root);
    mixer.clipAction(result.clip).play();
    const world = new Vector3();
    for (const t of [0.1, 0.375, 0.6, 0.9]) {
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      hips.getWorldPosition(world);
      expect(world.x).toBeCloseTo(0, 6);
      expect(world.z).toBeCloseTo(0, 6);
    }
    // Height still moves with the clip (rest height 1 world unit, bob ±0.05).
    mixer.setTime(0.25);
    root.updateMatrixWorld(true);
    expect(hips.getWorldPosition(world).y).toBeCloseTo(1.05, 4);
    // The source clip is untouched.
    expect(clip.tracks[0]!.values[4]).toBeCloseTo(-37.5, 5);
  });

  it('leaves clips without position tracks alone', () => {
    const { root } = rig();
    const clip = new AnimationClip('Idle', 1, [new QuaternionKeyframeTrack('LegL.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])]);
    const result = inPlaceClip(clip, root);
    expect(result.clip).toBe(clip);
    expect(result.speed).toBe(0);
    expect(result.bone).toBeNull();
  });

  it('picks the bone that carries the most of the skeleton', () => {
    const { root } = rig();
    const clip = new AnimationClip('Walk', 1, [new VectorKeyframeTrack('LegR.position', [0, 1], [0, 0, 0, 5, 0, 0]), new VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 100, 0, -100, 100])]);
    expect(inPlaceClip(clip, root).bone).toBe('Hips');
  });
});

describe('path progress', () => {
  const plain: PathPlan = { length: 100, speed: 2, phase: 0.25, stops: [], ease: 1 };

  it('without stops is phase + time · speed / length', () => {
    for (const time of [0, 3, 17.5, 60]) {
      const s = pathState(time, plain);
      expect(s.t).toBeCloseTo((0.25 + (time * 2) / 100) % 1, 9);
      expect(s.pace).toBe(1);
      expect(s.stop).toBe(-1);
    }
    expect(pathCycle(plain)).toBeCloseTo(50, 9);
  });

  it('eases into a stop, holds it, and eases out without jumps', () => {
    const plan: PathPlan = { length: 100, speed: 2, phase: 0, stops: [{ at: 0.5, for: 4 }], ease: 1 };
    // 50 s of walking plus one second per stop for the two half-speed eases, plus the stop.
    expect(pathCycle(plan)).toBeCloseTo(55, 9);
    let last = pathState(0, plan);
    let held = 0;
    for (let time = 0.01; time < 55; time += 0.01) {
      const s = pathState(time, plan);
      expect(s.distance - last.distance).toBeGreaterThanOrEqual(-1e-9);
      expect(s.distance - last.distance).toBeLessThanOrEqual(2 * 0.01 + 1e-6);
      if (s.pace === 0) {
        held += 0.01;
        expect(s.t).toBeCloseTo(0.5, 9);
        expect(stopWeight(s)).toBe(1);
      }
      last = s;
    }
    expect(held).toBeCloseTo(4, 1);
    // Halfway through slowing down (25 s of walking, the last second easing): pace 0.5.
    const slowing = pathState(25, plan);
    expect(slowing.stop).toBe(0);
    expect(slowing.pace).toBeCloseTo(0.5, 6);
    expect(stopWeight(slowing)).toBeCloseTo(0.5, 6);
    expect(slowing.stopTime).toBeLessThan(0);
    // Getting going again afterwards: stopTime beyond the stop's length.
    const leaving = pathState(30, plan);
    expect(leaving.stop).toBe(0);
    expect(leaving.pace).toBeCloseTo(0.5, 6);
    expect(leaving.stopTime).toBeGreaterThan(4);
    expect(pathState(40, plan).stop).toBe(-1);
  });
});

describe('path shapes', () => {
  it('maps distance to points along straight legs', () => {
    const path = buildPath([new Vector3(0, 0, 0), new Vector3(0, 0, 10), new Vector3(10, 0, 10)], false, false);
    expect(path.length).toBeCloseTo(20, 9);
    const p = new Vector3();
    const t = new Vector3();
    path.sample(15, p, t);
    expect(p.toArray()).toEqual([5, 0, 10]);
    expect(t.x).toBeCloseTo(1, 9);
    path.sample(99, p, t);
    expect(p.toArray()).toEqual([10, 0, 10]);
  });

  it('turns left with a positive sign on a smooth closed loop', () => {
    // Counter-clockwise seen from above when heading +z first means turning towards +x: left.
    const ring = Array.from({ length: 12 }, (_, k) => new Vector3(-Math.cos((k / 12) * Math.PI * 2) * 20, 0, Math.sin((k / 12) * Math.PI * 2) * 20));
    const path = buildPath(ring, true, true);
    expect(path.closed).toBe(true);
    expect(path.length).toBeGreaterThan(2 * Math.PI * 20 * 0.97);
    expect(path.length).toBeLessThan(2 * Math.PI * 20 * 1.03);
    for (let d = 0; d < path.length; d += path.length / 17) expect(path.turn(d)).toBeGreaterThan(0);
    expect(path.maxTurn).toBeGreaterThan(0.9 / 20);
    expect(path.maxTurn).toBeLessThan(1.3 / 20);
    // Wraps around.
    const a = new Vector3();
    const b = new Vector3();
    const t = new Vector3();
    path.sample(3, a, t);
    path.sample(3 + path.length, b, t);
    expect(a.distanceTo(b)).toBeLessThan(1e-6);
  });
});

describe('reveal with the run', () => {
  const plan = { from: 0.4, to: 0.6, unlock: 0.5, hold: 10 };

  it('ramps smoothly over its progress window', () => {
    expect(revealTarget(plan, 0, 0, -1)).toBe(0);
    expect(revealTarget(plan, 0.4, 0, -1)).toBe(0);
    expect(revealTarget(plan, 0.5, 0, -1)).toBeCloseTo(0.5, 6);
    expect(revealTarget(plan, 0.6, 0, -1)).toBe(1);
    expect(revealTarget(plan, 1, 0, -1)).toBe(1);
  });

  it('eases its level, and a big clear calls it in only once unlocked, for `hold` seconds', () => {
    const r = new RevealTracker(plan, 1);
    const run = (from: number, to: number, progress: number) => {
      for (let t = from; t < to; t += 1 / 30) r.update(t, progress, 1 / 30);
      return r.level;
    };
    expect(run(0, 5, 0)).toBe(0);
    // Below the window and below `unlock`: a big clear does nothing yet.
    r.bigClear();
    expect(run(5, 8, 0.35)).toBeCloseTo(0, 3);
    run(8, 9, 0.52);
    r.bigClear();
    expect(run(9, 16, 0.52)).toBeGreaterThan(0.99);
    // After the hold it settles back to the ramp's own value: 0.52 lies 60% into the window.
    expect(run(19, 45, 0.52)).toBeCloseTo(0.648, 2);
    expect(new RevealTracker(undefined).update(0, 0, 1)).toBe(1);
  });
});

describe('lateral passes (SDK 1.7)', () => {
  it('cross one side of the frame at a near-constant distance, never inside the widened board', () => {
    const rect = { x0: -0.35, y0: -0.9, x1: 0.35, y1: 0.9 };
    for (const side of [1, -1] as const) {
      const pts = lateralWaypoints(rect, side, 'in', -0.2, 300, 0.18);
      expect(Math.abs(pts[0]!.x)).toBeGreaterThan(1);
      for (const p of pts) {
        expect(p.x * side).toBeGreaterThanOrEqual(0.35 + 0.18);
        expect(p.distance).toBeGreaterThan(280);
        expect(p.distance).toBeLessThan(330);
        expect(p.y).toBeCloseTo(-0.2);
      }
      const out = lateralWaypoints(rect, side, 'out', -0.2, 300, 0.18);
      expect(out[0]).toEqual(pts[pts.length - 1]);
    }
  });
});

/** A body with two feet that walk on the spot: planted while they travel back, lifted while they swing forward. */
function walker(axis: 'x' | 'z', strides = 1): { root: Group; clip: AnimationClip; feet: Bone[] } {
  const root = new Group();
  const hips = new Bone();
  hips.name = 'Hips';
  hips.position.set(0, 1, 0);
  root.add(hips);
  const feet = ['FootL', 'FootR'].map((name) => {
    const b = new Bone();
    b.name = name;
    root.add(b);
    return b;
  });
  const steps = 48 * strides;
  const duration = strides;
  const tracks = feet.map((foot, k) => {
    const times: number[] = [];
    const values: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * duration;
      // Each stride lasts 1 s: 0.6 s on the ground travelling 0.6 units back, 0.4 s swinging forward.
      const u = (t + k * 0.5) % 1;
      const along = u < 0.6 ? 0.3 - u : -0.3 + ((u - 0.6) / 0.4) * 0.6;
      const lift = u < 0.6 ? 0 : Math.sin(((u - 0.6) / 0.4) * Math.PI) * 0.2;
      times.push(t);
      values.push(axis === 'x' ? along : k === 0 ? 0.2 : -0.2, lift, axis === 'z' ? along : k === 0 ? 0.2 : -0.2);
    }
    return new VectorKeyframeTrack(`${foot.name}.position`, times, values);
  });
  return { root, clip: new AnimationClip('Walk', duration, tracks), feet };
}

describe('ground speed from the feet', () => {
  it('measures how fast the planted feet travel and which way the model walks', () => {
    const { root, clip } = walker('z');
    const f = feetSpeed(clip, root);
    expect(f.speed).toBeCloseTo(1, 1);
    expect(f.forward?.z).toBeCloseTo(1, 3);
    expect(f.forward?.x).toBeCloseTo(0, 3);
    expect([...f.feet].sort()).toEqual(['FootL', 'FootR']);
    expect(f.duty).toBeGreaterThan(0.45);
    expect(f.duty).toBeLessThan(0.7);
  });

  it('finds the forward axis of a model that walks along x', () => {
    const { root, clip } = walker('x');
    const f = feetSpeed(clip, root);
    expect(f.speed).toBeCloseTo(1, 1);
    expect(f.forward?.x).toBeCloseTo(1, 3);
  });

  it('reads clips that hold several strides', () => {
    const { root, clip } = walker('z', 3);
    expect(feetSpeed(clip, root).speed).toBeCloseTo(1, 1);
  });

  it('puts the skeleton back as it was', () => {
    const { root, clip, feet } = walker('z');
    feet[0]!.position.set(0.11, 0.22, 0.33);
    feetSpeed(clip, root);
    expect(feet[0]!.position.toArray()).toEqual([0.11, 0.22, 0.33]);
  });

  it('reports nothing for a clip without feet on the ground', () => {
    const root = new Group();
    const wing = new Bone();
    wing.name = 'Wing';
    root.add(wing);
    const times = [0, 0.25, 0.5, 0.75, 1];
    const clip = new AnimationClip('Flap', 1, [new VectorKeyframeTrack('Wing.position', times, times.flatMap((t) => [1, Math.sin(t * Math.PI * 2), 0]))]);
    const f = feetSpeed(clip, root);
    expect(f.speed).toBe(0);
    expect(f.forward).toBeNull();
  });
});

describe('root motion direction', () => {
  it('reports the way the clip walked, in the root frame', () => {
    const { root } = rig();
    const times = [0, 0.5, 1];
    // In the Z-up armature (scaled 0.01), +x there is +x in the root: 200 units/s = 2 world units/s.
    const clip = new AnimationClip('Walk', 1, [new VectorKeyframeTrack('Hips.position', times, times.flatMap((t) => [200 * t, 0, 100]))]);
    const result = inPlaceClip(clip, root);
    expect(result.speed).toBeCloseTo(2, 5);
    expect(result.forward?.x).toBeCloseTo(1, 5);
    expect(result.forward?.z).toBeCloseTo(0, 5);
  });
});

describe('a clip with some bones held (SDK 1.10)', () => {
  it('keeps those bones as they are in its first frame and leaves the rest and the clip alone', () => {
    const { root } = rig();
    const turn = (angle: number): number[] => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
    const clip = new AnimationClip('Roll', 2, [new QuaternionKeyframeTrack('Hips.quaternion', [0, 1, 2], [...turn(0.3), ...turn(2), ...turn(6)]), new QuaternionKeyframeTrack('LegL.quaternion', [0, 1, 2], [...turn(0), ...turn(1), ...turn(0)])]);
    const held = holdBones(clip, /^hips$/i);
    expect(held.name).toBe('Roll');
    expect(held.duration).toBe(2);
    expect(held.tracks[1]).toBe(clip.tracks[1]);
    expect(clip.tracks[0]!.times).toHaveLength(3);
    const mixer = new AnimationMixer(root);
    mixer.clipAction(held).play();
    for (const t of [0, 0.7, 1.4]) {
      mixer.setTime(t);
      expect(2 * Math.asin(root.getObjectByName('Hips')!.quaternion.y)).toBeCloseTo(0.3, 5);
    }
    mixer.setTime(1);
    expect(2 * Math.asin(root.getObjectByName('LegL')!.quaternion.y)).toBeCloseTo(1, 5);
  });
});

describe('strolling (SDK 1.10)', () => {
  it('is the clock itself without it', () => {
    expect(strollTime(12.34, 0, 2)).toEqual({ time: 12.34, pace: 1 });
  });

  it('wanders around the clock, never backwards, at the pace it says', () => {
    for (const amount of [0.12, 0.35, 0.6])
      for (const mood of [0, 1.9, 4.4]) {
        let last = strollTime(0, amount, mood).time;
        let most = 0;
        for (let t = 0.05; t < 240; t += 0.05) {
          const s = strollTime(t, amount, mood);
          expect(s.time).toBeGreaterThan(last);
          // The pace is the slope of its time.
          expect((s.time - last) / 0.05).toBeCloseTo((s.pace + strollTime(t - 0.05, amount, mood).pace) / 2, 2);
          expect(Math.abs(s.pace - 1)).toBeLessThanOrEqual(amount + 1e-9);
          most = Math.max(most, Math.abs(s.time - t));
          last = s.time;
        }
        // Ahead and behind by a second or two at most: a companion is never left.
        expect(most).toBeGreaterThan(amount);
        expect(most).toBeLessThan(amount * 3);
      }
  });

  it('gives two walkers in different moods paces of their own', () => {
    let apart = 0;
    for (let t = 0; t < 60; t += 0.5) apart = Math.max(apart, Math.abs(strollTime(t, 0.3, 0.4).pace - strollTime(t, 0.3, 3.1).pace));
    expect(apart).toBeGreaterThan(0.3);
  });
});

describe('rounds for a herd of solid bodies, whose walks end in view', () => {
  const at = (x: number, z: number): Vector3 => new Vector3(x, 0, z);
  const LENGTH = 6;
  const stops = [{ at: 0.4, for: 9 }];
  /** Three that were laid for dots: side by side, each at a pace of its own, one of them halting. */
  const walks = [
    { points: [at(-30, -40), at(2, -43), at(30, -44)], smooth: true, speed: 4, phase: 0.1, stops: [], ease: 1.2 },
    { points: [at(-33, -43), at(27, -47)], smooth: false, speed: 4.6, phase: 0.12, stops, ease: 1.2 },
    { points: [at(-28, -46), at(32, -50)], smooth: false, speed: 3.6, phase: 0.6, stops: [], ease: 1.2 },
  ];
  const rounds = herdRounds(walks, LENGTH);
  const player = at(0, 31);
  const where = (i: number, time: number): { p: Vector3; heading: Vector3; pace: number } => {
    const r = rounds[i]!;
    const st = aheadOf(pathState(time - r.late, r.plan), r.ahead, r.plan.length);
    const [p, heading] = [new Vector3(), new Vector3()];
    r.path.sample(st.distance, p, heading);
    return { p, heading, pace: st.pace };
  };

  it('go out as they were laid, and home on the far side', () => {
    rounds.forEach((r, i) => {
      const p = new Vector3();
      for (const point of walks[i]!.points) {
        let near = Infinity;
        for (let d = 0; d < r.path.length; d += 0.25) {
          r.path.sample(d, p, new Vector3());
          near = Math.min(near, p.distanceTo(point));
        }
        expect(near).toBeLessThan(0.6);
      }
      // Half way round it is on its way home, farther off than when it came by here.
      const home = new Vector3();
      const heading = new Vector3();
      r.path.sample(r.path.length * 0.72, home, heading);
      expect(heading.x).toBeLessThan(-0.9);
      expect(home.distanceTo(player)).toBeGreaterThan(walks[i]!.points[0]!.clone().lerp(walks[i]!.points.at(-1)!, 0.5).distanceTo(player) + LENGTH);
      expect(r.path.closed).toBe(true);
    });
  });

  it('keep their distance however long they walk, and halt together', () => {
    for (let t = 0; t < 1200; t += 0.5) {
      const now = [0, 1, 2].map((i) => where(i, t));
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) expect(now[a]!.p.distanceTo(now[b]!.p)).toBeGreaterThan(LENGTH);
      const standing = now.filter((n) => n.pace === 0).length;
      if (standing > 0) expect(now.filter((n) => n.pace < 0.75).length).toBe(3);
    }
    // One takes notice a little after the other.
    expect(new Set(rounds.map((r) => r.late)).size).toBe(3);
  });

  it('starts one that walks alone where it was laid, at its own pace', () => {
    const [alone] = herdRounds([walks[1]!], LENGTH);
    expect(alone!.plan.speed).toBe(4.6);
    expect([alone!.ahead, alone!.late]).toEqual([0, 0]);
    const [p, laid] = [new Vector3(), new Vector3()];
    alone!.path.sample(pathState(0, alone!.plan).distance, p, new Vector3());
    const way = buildPath(walks[1]!.points, false, false);
    way.sample(pathState(0, { ...walks[1]!, length: way.length }).distance, laid, new Vector3());
    expect(p.distanceTo(laid)).toBeLessThan(0.5);
  });

  it('goes home on the near side where the far one lies under water', () => {
    const lake = (_x: number, z: number): number => (z < -50 ? 1.5 : 0);
    const [dry] = herdRounds([walks[1]!], LENGTH, lake);
    const p = new Vector3();
    let [deepest, nearest] = [0, -Infinity];
    for (let d = 0; d < dry!.path.length; d += 0.5) {
      dry!.path.sample(d, p, new Vector3());
      deepest = Math.max(deepest, lake(p.x, p.z));
      nearest = Math.max(nearest, p.z);
    }
    expect(deepest).toBe(0);
    expect(nearest).toBeGreaterThan(-38);
  });

  it('closes a way that all but comes back by itself, instead of leading it home beside it', () => {
    const hairpin = { points: [at(80, -98), at(20, -92), at(-40, -70), at(-36, -45), at(40, -48)], smooth: true, speed: 4, phase: 0, stops: [], ease: 1 };
    const [round] = herdRounds([hairpin], LENGTH);
    const out = buildPath(hairpin.points, false, true);
    expect(round!.path.length).toBeGreaterThan(out.length + 50);
    expect(round!.path.length).toBeLessThan(out.length + 110);
    // It never turns on the spot.
    expect(1 / round!.path.maxTurn).toBeGreaterThan(6);
  });

  it('spreads more of them than the round has room for evenly around it', () => {
    const many = herdRounds(Array.from({ length: 20 }, (_, i) => ({ points: [at(-20, -40), at(20, -40)], smooth: false, speed: 3, phase: i * 0.01, stops: [], ease: 1 })), LENGTH);
    const places = many.map((r) => r.ahead % 1).sort((a, b) => a - b);
    places.forEach((v, i) => i > 0 && expect(v - places[i - 1]!).toBeCloseTo(1 / 20, 6));
  });

  it('counts its laps, so that legs that follow the way do not leap where it begins anew', () => {
    const plan = { length: 50, speed: 5, phase: 0.3, stops: [], ease: 1 };
    let last = -Infinity;
    for (let t = -30; t < 60; t += 0.1) {
      const st = aheadOf(pathState(t, plan), 0.85, 50);
      const all = st.laps * 50 + st.distance;
      if (last > -Infinity) expect(all - last).toBeCloseTo(0.5, 6);
      last = all;
    }
  });
});
