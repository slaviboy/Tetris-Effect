import { AnimationClip, AnimationMixer, CatmullRomCurve3, Matrix3, Matrix4, PropertyBinding, Vector3, VectorKeyframeTrack, type KeyframeTrack, type Object3D } from 'three/webgpu';

/**
 * Pure helpers behind the `model` component's walking creatures: root motion removal (so a clip
 * that walks forward by itself can follow a path), stateless path progress with stops (pauses with
 * their own clip, easing in and out), and procedural bone oscillation.
 */

/** Where the player looks from: a way back is laid on the side that is farther from here. */
const VIEWER = new Vector3(0, 0, 31);

/** A walk of one of a herd, as it was laid: a way that ends somewhere, and how it is walked. */
export interface HerdWalk extends Omit<PathPlan, 'length'> {
  readonly points: readonly Vector3[];
  /** Whether the points are joined in a curve. */
  readonly smooth: boolean;
}
/** The same walk made a round, for good. */
export interface HerdRound {
  readonly path: PathShape;
  /** The clock of the whole herd, over this round's own length: the same for all of them at any time but for `ahead`. */
  readonly plan: PathPlan;
  /** How far it walks ahead of that clock (share of the round, see `aheadOf`). */
  readonly ahead: number;
  /** Seconds it takes to notice that the others halt, or go on. */
  readonly late: number;
}

/** The points of a way as evenly as `n` of them lie on it. */
function evenly(path: PathShape, n: number): Vector3[] {
  const along = new Vector3();
  return Array.from({ length: n }, (_, k) => {
    const p = new Vector3();
    path.sample((k / (n - 1)) * path.length, p, along);
    return p;
  });
}

/**
 * Walks that would end in plain view, made rounds: each goes out as it was laid, turns at the end,
 * and comes home beside its way out, on the side that is farther from the player unless it would have
 * to wade there (`wet`, how deep the water is at a place). A creature made of dots can scatter where
 * its walk ends; a solid one has to turn round. A way that all but comes
 * back by itself is closed instead. All of a herd make the same turn, so that they come out of it as
 * far from each other as they went in; `gap` is the room between the ways out and the ways back.
 * `spread` is how far apart, side by side, the outermost of them walk.
 */
export function outAndBack(ways: readonly PathShape[], gap: number, wet: (x: number, z: number) => number = () => 0): { rounds: Vector3[][]; spread: number } {
  const n = 14;
  const laid = ways.map((w) => evenly(w, n));
  const middle = laid[0]!.map((_, k) => laid.reduce((sum, w) => sum.add(w[k]!), new Vector3()).divideScalar(laid.length));
  const flat = (v: Vector3): Vector3 => v.setY(0).normalize();
  const ahead = middle.map((_, k) => flat(middle[Math.min(n - 1, k + 1)]!.clone().sub(middle[Math.max(0, k - 1)]!)));
  const start = middle[0]!;
  const end = middle[n - 1]!;
  // Its left or its right: the one with less water on it, and else the one that leads away from the player.
  const heart = middle.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(n);
  const heading = flat(end.clone().sub(start));
  const sideOf = (t: Vector3, sign: number): Vector3 => new Vector3(-t.z * sign, 0, t.x * sign);
  const beside = (p: Vector3, t: Vector3, sign: number): Vector3 => p.clone().addScaledVector(sideOf(t, sign), gap);
  const wade = (sign: number): number => middle.reduce((sum, p, k) => sum + Math.max(0, wet(beside(p, ahead[k]!, sign).x, beside(p, ahead[k]!, sign).z)), 0) / n;
  const away = (sign: number): number => beside(heart, heading, sign).distanceTo(VIEWER);
  const drier = wade(-1) - wade(1);
  const sign = (Math.abs(drier) > 0.05 ? drier > 0 : away(1) >= away(-1)) ? 1 : -1;
  const across = ahead.map((t) => sideOf(t, sign));
  const offsets = laid.map((w) => w.reduce((sum, p, k) => sum + p.clone().sub(middle[k]!).dot(across[k]!), 0) / n);
  const spread = Math.max(...offsets) - Math.min(...offsets);
  const comesBack = start.distanceTo(end) < 0.45 * (ways.reduce((sum, w) => sum + w.length, 0) / ways.length);
  if (comesBack) {
    const rounds = laid.map((way) => {
      // Half a circle from its end to its start, out ahead of where it was going.
      const half = way[n - 1]!.clone().sub(way[0]!).divideScalar(2);
      const out = flat(new Vector3(-half.z, 0, half.x));
      if (out.dot(ahead[n - 1]!) < 0) out.negate();
      return [...way, ...[1, 2, 3].map((k) => way[0]!.clone().add(half).addScaledVector(half, Math.cos((k * Math.PI) / 4)).addScaledVector(out, half.length() * Math.sin((k * Math.PI) / 4)))];
    });
    return { rounds, spread };
  }
  const wide = gap + spread;
  const rounds = laid.map((way) => {
    const turn = (p: Vector3, k: number, on: 1 | -1): Vector3[] =>
      [-1, 0, 1].map((step) => {
        const a = (step * Math.PI) / 4;
        return p.clone().addScaledVector(across[k]!, (wide / 2) * (1 + Math.sin(a) * on)).addScaledVector(ahead[k]!, (wide / 2) * Math.cos(a) * on);
      });
    return [...way, ...turn(way[n - 1]!, n - 1, 1), ...way.map((p, k) => p.clone().addScaledVector(across[k]!, wide)).reverse(), ...turn(way[0]!, 0, -1)];
  });
  return { rounds, spread };
}

/** Seconds the slowest of a herd takes to notice what the others do. */
const NOTICES = 0.7;

/**
 * A herd whose walks end in plain view, walking rounds for good: in file, all by one clock, so that
 * whoever walks behind another stays behind it however long it goes on. They keep the ways they
 * were laid on and the distance between them, drawn apart where bodies `length` long would touch;
 * they halt together, where the one with the most halts has them. (In dots each of them keeps a
 * pace of its own: they pass through each other, and hardly anybody sees it.) `wet`: see `outAndBack`.
 */
export function herdRounds(walks: readonly HerdWalk[], length: number, wet?: (x: number, z: number) => number): HerdRound[] {
  const ways = walks.map((w) => buildPath(w.points, false, w.smooth));
  const { rounds, spread } = outAndBack(ways, length * 2.2, wet);
  const paths = rounds.map((points) => buildPath(points, true, true));
  const first = walks.reduce((best, w, i) => (w.stops.length > walks[best]!.stops.length ? i : best), 0);
  const leader = walks[first]!;
  const speed = walks.reduce((sum, w) => sum + w.speed, 0) / walks.length;
  // Halts and the places they set out from were given as shares of the way out.
  const out = ways[first]!.length / paths[first]!.length;
  const clock = { length: paths[first]!.length, speed, stops: orderedStops(leader.stops).map((s) => ({ ...s, at: s.at * out })), ease: leader.ease };
  const shares = walks.map((w, i) => pathState(0, { ...w, length: ways[i]!.length }).distance / paths[i]!.length);
  // The moment of the clock at which the first of them is where it was laid.
  let [early, late] = [0, 1];
  for (let k = 0; k < 40; k++) {
    const phase = (early + late) / 2;
    if (pathState(0, { ...clock, phase }).t < shares[first]!) early = phase;
    else late = phase;
  }
  const phase = (early + late) / 2;
  const ahead = shares.map((s) => (((s - shares[first]!) % 1) + 1) % 1);
  const file = ahead.map((_, i) => i).sort((a, b) => ahead[a]! - ahead[b]!);
  // The last of the file is the one with the most room behind it.
  const behind = file.map((i, k) => (k > 0 ? ahead[i]! - ahead[file[k - 1]!]! : 1 + ahead[i]! - ahead[file[file.length - 1]!]!));
  const last = behind.indexOf(Math.max(...behind));
  for (const i of file.splice(0, last)) {
    ahead[i]! += 1;
    file.push(i);
  }
  // Those who walk side by side on the straight are one behind the other in the turn.
  const room = (length * 1.3 + spread + speed * NOTICES) / Math.min(...paths.map((p) => p.length));
  file.forEach((i, k) => k > 0 && (ahead[i] = Math.max(ahead[i]!, ahead[file[k - 1]!]! + room)));
  // More of them than the round has room for: evenly around it.
  if (1 + ahead[file[0]!]! - ahead[file[file.length - 1]!]! < room) file.forEach((i, k) => (ahead[i] = k / file.length));
  return paths.map((path, i) => ({
    path,
    plan: { ...clock, phase, length: path.length, speed: (speed * path.length) / clock.length },
    ahead: ahead[i]!,
    late: walks.length > 1 ? ((i * 0.618) % 1) * NOTICES : 0,
  }));
}

export interface InPlaceClip {
  readonly clip: AnimationClip;
  /** Ground speed the clip walked at, in the root object's units per second (0 when it stood still). */
  readonly speed: number;
  /** Name of the bone whose horizontal motion was removed, or null when the clip had none. */
  readonly bone: string | null;
  /** Unit direction the clip walked in, in `root` space (the model's own forward); null when it stood still. */
  readonly forward: Vector3 | null;
}

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s.length === 0 ? 0 : (s[Math.floor((s.length - 1) / 2)]! + s[Math.ceil((s.length - 1) / 2)]!) / 2;
};

function countDescendants(o: Object3D): number {
  let n = 0;
  o.traverse(() => n++);
  return n - 1;
}

/** The clip with the bones `held` matches kept as they are in its first frame. */
export function holdBones(clip: AnimationClip, held: RegExp): AnimationClip {
  const tracks = clip.tracks.map((track) => {
    if (!held.test(PropertyBinding.parseTrackName(track.name).nodeName)) return track;
    const still = track.clone();
    still.times = track.times.slice(0, 1);
    still.values = track.values.slice(0, track.getValueSize());
    return still;
  });
  return new AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}

/**
 * Removes a clip's root motion: the horizontal part of the position track of the animated bone
 * that carries the most of the skeleton (hips, pelvis), so the creature walks on the spot and
 * keeps its vertical bob. The removed motion is measured first (median per-key velocity, robust to
 * a loop that snaps back to the start) and returned as the clip's ground speed in `root` units.
 * `root` must be the untransformed model scene at rest (world matrices are refreshed here).
 */
export function inPlaceClip(clip: AnimationClip, root: Object3D): InPlaceClip {
  root.updateMatrixWorld(true);
  let best: { track: KeyframeTrack; index: number; node: Object3D; weight: number } | null = null;
  clip.tracks.forEach((track, index) => {
    const parsed = PropertyBinding.parseTrackName(track.name);
    if (parsed.propertyName !== 'position' || track.getValueSize() !== 3) return;
    const node = PropertyBinding.findNode(root, parsed.nodeName) as Object3D | null;
    if (!node?.parent) return;
    const weight = countDescendants(node);
    if (!best || weight > best.weight) best = { track, index, node, weight };
  });
  const chosen = best as { track: KeyframeTrack; index: number; node: Object3D; weight: number } | null;
  if (!chosen || chosen.track.times.length < 2) return { clip, speed: 0, bone: null, forward: null };
  const { track, index, node } = chosen;
  const parentWorld = node.parent!.matrixWorld;
  const toLocal = new Matrix4().copy(parentWorld).invert();
  // World up and the root's frame, expressed in the bone's parent space.
  const up = new Vector3(0, 1, 0).transformDirection(toLocal);
  const values = track.values;
  const times = track.times;
  const p = new Vector3();
  const horizontal = (i: number, out: Vector3) => {
    out.fromArray(values, i * 3);
    return out.addScaledVector(up, -out.dot(up));
  };
  // Median velocity between keys (a loop that snaps back is one outlier among many).
  const vx: number[] = [];
  const vy: number[] = [];
  const vz: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 1; i < times.length; i++) {
    const dt = times[i]! - times[i - 1]!;
    if (dt <= 0) continue;
    horizontal(i - 1, a);
    horizontal(i, b);
    vx.push((b.x - a.x) / dt);
    vy.push((b.y - a.y) / dt);
    vz.push((b.z - a.z) / dt);
  }
  // The median key velocity, brought from the parent's space into the root's.
  const velocity = new Vector3(median(vx), median(vy), median(vz)).applyMatrix3(new Matrix3().setFromMatrix4(parentWorld));
  // Lock the horizontal position to the bone's rest position; keep its height over time.
  const rest = new Vector3().copy(node.position);
  const restH = rest.clone().addScaledVector(up, -rest.dot(up));
  const out = new Float32Array(values.length);
  for (let i = 0; i < times.length; i++) {
    p.fromArray(values, i * 3);
    const height = p.dot(up);
    p.copy(restH).addScaledVector(up, height);
    p.toArray(out, i * 3);
  }
  const tracks = clip.tracks.slice();
  tracks[index] = new VectorKeyframeTrack(track.name, Array.from(times), Array.from(out));
  const speed = Math.hypot(velocity.x, velocity.z);
  const forward = speed > 1e-6 ? new Vector3(velocity.x / speed, 0, velocity.z / speed) : null;
  return { clip: new AnimationClip(clip.name, clip.duration, tracks, clip.blendMode), speed, bone: node.name, forward };
}

export interface FeetSpeed {
  /** Ground speed the feet walk at, in `root` units per second of clip time (0 when no stance was found). */
  readonly speed: number;
  /** Unit direction the model walks in, in `root` space: against the planted feet (null when none). */
  readonly forward: Vector3 | null;
  /** Names of the bones taken as feet. */
  readonly feet: readonly string[];
  /** Share of the cycle a foot spends on the ground (median over the feet). */
  readonly duty: number;
  /** Per foot: its own speed, ground share and how high it lifts (share of the model's height). */
  readonly detail: readonly { readonly name: string; readonly speed: number; readonly duty: number; readonly lift: number }[];
  /** Why the lowest bones that were not taken as feet were passed over (for review tools). */
  readonly rejected: readonly string[];
}

/**
 * Ground speed and heading of a walk clip that plays on the spot, measured from its feet: the
 * skeleton is sampled over one cycle, the bones that come down to the ground are taken as feet, and
 * the speed is how fast those travel under the body while they are planted (low and neither rising
 * nor falling); the model walks the opposite way. A walker that covers exactly this distance per
 * clip second never slides its feet, whatever the clip's root bone does. `root` is posed and then
 * put back as it was.
 */
export function feetSpeed(clip: AnimationClip, root: Object3D): FeetSpeed {
  const rejected: string[] = [];
  const none: FeetSpeed = { speed: 0, forward: null, feet: [], duty: 0, detail: [], rejected };
  if (clip.duration <= 0) return none;
  const nodes: Object3D[] = [];
  root.traverse((o) => nodes.push(o));
  const saved = nodes.map((o) => ({ p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
  const bones = nodes.filter((o) => (o as Object3D & { isBone?: boolean }).isBone === true);
  if (bones.length === 0) return none;
  const n = Math.max(24, Math.min(96, Math.round(clip.duration * 40)));
  const dt = clip.duration / n;
  const xs = bones.map(() => new Float64Array(n));
  const ys = bones.map(() => new Float64Array(n));
  const zs = bones.map(() => new Float64Array(n));
  const mixer = new AnimationMixer(root);
  mixer.clipAction(clip).play();
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    mixer.setTime(i * dt);
    root.updateMatrixWorld(true);
    bones.forEach((b, k) => {
      v.setFromMatrixPosition(b.matrixWorld).applyMatrix4(toRoot);
      xs[k]![i] = v.x;
      ys[k]![i] = v.y;
      zs[k]![i] = v.z;
    });
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  nodes.forEach((o, i) => {
    o.position.copy(saved[i]!.p);
    o.quaternion.copy(saved[i]!.q);
    o.scale.copy(saved[i]!.s);
  });
  root.updateMatrixWorld(true);

  let ground = Infinity;
  let top = -Infinity;
  const lows = bones.map((_, k) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      lo = Math.min(lo, ys[k]![i]!);
      hi = Math.max(hi, ys[k]![i]!);
    }
    ground = Math.min(ground, lo);
    top = Math.max(top, hi);
    return { lo, hi };
  });
  const height = top - ground;
  if (!(height > 1e-9)) return none;
  const found: { name: string; speed: number; duty: number; lift: number; vx: number; vz: number }[] = [];
  const vy = new Float64Array(n);
  const vx = new Float64Array(n);
  const vz = new Float64Array(n);
  const planted = new Uint8Array(n);
  bones.forEach((b, k) => {
    const { lo, hi } = lows[k]!;
    const range = hi - lo;
    // A foot comes down to the ground and lifts clear of it during the cycle.
    if (lo > ground + height * 0.1) return;
    if (range < height * 0.012) {
      rejected.push(`${b.name}: still (lifts ${(range / height).toFixed(4)} of the height)`);
      return;
    }
    let fastest = 0;
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n;
      const c = (i + 1) % n;
      vy[i] = (ys[k]![c]! - ys[k]![a]!) / (2 * dt);
      vx[i] = (xs[k]![c]! - xs[k]![a]!) / (2 * dt);
      vz[i] = (zs[k]![c]! - zs[k]![a]!) / (2 * dt);
      fastest = Math.max(fastest, Math.abs(vy[i]!));
    }
    // Planted: low and hardly moving up or down. (The lowest point alone is not enough: a toe can
    // dip below its standing height while it swings.)
    let any = false;
    for (let i = 0; i < n; i++) {
      planted[i] = ys[k]![i]! - lo < range * 0.45 && Math.abs(vy[i]!) < fastest * 0.25 ? 1 : 0;
      if (planted[i]) any = true;
    }
    if (!any) {
      rejected.push(`${b.name}: never planted`);
      return;
    }
    // Every run of planted samples around the loop is a stance (a clip may hold several strides);
    // each gives its middle part, clear of the heel strike and the toe-off.
    const sx: number[] = [];
    const sz: number[] = [];
    let down = 0;
    const shortest = Math.max(2, Math.round(n * 0.03));
    let whole = true;
    for (let i = 0; i < n; i++) if (!planted[i]) whole = false;
    const take = (from: number, len: number): void => {
      if (len < shortest) return;
      down += len;
      const trim = Math.floor(len * 0.15);
      for (let j = trim; j < len - trim; j++) {
        sx.push(vx[(from + j) % n]!);
        sz.push(vz[(from + j) % n]!);
      }
    };
    if (whole) take(0, n);
    else {
      for (let i = 0; i < n; i++) {
        if (!planted[i] || planted[(i + n - 1) % n]) continue;
        let len = 0;
        while (len < n && planted[(i + len) % n]) len++;
        take(i, len);
      }
    }
    const duty = down / n;
    if (duty < 0.12 || duty > 0.92 || sx.length === 0) {
      rejected.push(`${b.name}: planted ${duty.toFixed(2)} of the cycle`);
      return;
    }
    const mx = median(sx);
    const mz = median(sz);
    const speed = Math.hypot(mx, mz);
    if (!(speed > height * 0.02)) {
      rejected.push(`${b.name}: planted but not travelling (${speed.toFixed(4)})`);
      return;
    }
    found.push({ name: b.name, speed, duty, lift: range / height, vx: mx, vz: mz });
  });
  if (found.length === 0) return none;
  // The feet that stay down longest give the cleanest reading: keep those close to the longest stance.
  const longest = Math.max(...found.map((f) => f.duty));
  const kept = found.filter((f) => f.duty >= longest * 0.7);
  // They must agree on the way they travel (feet of a walk all move back together).
  const sum = kept.reduce((acc, f) => acc.set(acc.x + f.vx / f.speed, 0, acc.z + f.vz / f.speed), new Vector3());
  if (sum.length() < kept.length * 0.6) {
    rejected.push('the planted feet travel in different directions');
    return { ...none, detail: found };
  }
  const forward = sum.clone().normalize().negate();
  const best = kept.filter((f) => -(f.vx * forward.x + f.vz * forward.z) > f.speed * 0.7);
  if (best.length === 0) return { ...none, detail: found };
  return { speed: median(best.map((f) => -(f.vx * forward.x + f.vz * forward.z))), forward, feet: best.map((f) => f.name), duty: median(best.map((f) => f.duty)), detail: found, rejected };
}

export interface PathStop {
  /** Share of the path (0..1) where the walker halts. */
  readonly at: number;
  /** Seconds it stays. */
  readonly for: number;
}

export interface PathPlan {
  /** World length of the path. */
  readonly length: number;
  /** Cruising speed, world units per second. */
  readonly speed: number;
  /** Offset into the cycle (0..1). */
  readonly phase: number;
  readonly stops: readonly PathStop[];
  /** Seconds to slow down into a stop and to get going again. */
  readonly ease: number;
}

export interface PathState {
  /** Share of the path covered (0..1). */
  readonly t: number;
  /** World distance covered along the path. */
  readonly distance: number;
  /** How many times it has been round before (a whole number, below 0 before the start). */
  readonly laps: number;
  /** Speed factor, 0 (stopped) to 1 (cruising). */
  readonly pace: number;
  /** Index (into the sorted stops) of the stop being approached, held or left; -1 when cruising far from any. */
  readonly stop: number;
  /** Seconds into that stop: negative while slowing towards it, above its `for` while leaving it. */
  readonly stopTime: number;
}

/** Seconds a full cycle of the path takes, stops included. */
export function pathCycle(plan: PathPlan): number {
  const stops = orderedStops(plan.stops);
  let total = 0;
  segments(plan, stops).forEach((s) => (total += s.duration));
  return total + stops.reduce((sum, s) => sum + s.for, 0);
}

/** The stops `pathState` uses, in path order (its `stop` indexes this list). */
export function orderedStops<T extends PathStop>(stops: readonly T[]): T[] {
  return stops.filter((s) => s.at > 0 && s.at < 1 && s.for > 0).sort((a, b) => a.at - b.at);
}

interface Segment {
  from: number;
  to: number;
  /** Ease time at the start (after a stop) and at the end (before a stop). */
  easeIn: number;
  easeOut: number;
  duration: number;
}

function segments(plan: PathPlan, stops: readonly PathStop[]): Segment[] {
  const marks = [0, ...stops.map((s) => s.at), 1];
  const out: Segment[] = [];
  for (let k = 0; k < marks.length - 1; k++) {
    const from = marks[k]!;
    const to = marks[k + 1]!;
    const d = Math.max(0, (to - from) * plan.length);
    const ramps = (k > 0 ? 1 : 0) + (k < marks.length - 2 ? 1 : 0);
    // Each ease covers speed * ease / 2; shorten the eases if the segment is too short for them.
    const ease = ramps > 0 ? Math.min(plan.ease, (2 * d) / (plan.speed * ramps)) : 0;
    const easeIn = k > 0 ? ease : 0;
    const easeOut = k < marks.length - 2 ? ease : 0;
    out.push({ from, to, easeIn, easeOut, duration: d / plan.speed + (easeIn + easeOut) / 2 });
  }
  return out;
}

/**
 * Where a walker is on its looping path at `time`: it cruises at `speed`, eases into each stop,
 * holds there for the stop's duration and eases out again; without stops this is plain
 * `phase + time * speed / length` (mod 1). Stateless, so any time can be evaluated directly.
 */
export function pathState(time: number, plan: PathPlan): PathState {
  const stops = orderedStops(plan.stops);
  const segs = segments(plan, stops);
  const cycle = segs.reduce((s, g) => s + g.duration, 0) + stops.reduce((s, x) => s + x.for, 0);
  let tau = (((plan.phase * cycle + time) % cycle) + cycle) % cycle;
  const laps = Math.round((plan.phase * cycle + time - tau) / cycle);
  const v = plan.speed;
  for (let k = 0; k < segs.length; k++) {
    const g = segs[k]!;
    const d = (g.to - g.from) * plan.length;
    if (tau < g.duration || k === segs.length - 1) {
      const s = Math.min(tau, g.duration);
      let dist: number;
      let pace: number;
      if (g.easeIn > 0 && s < g.easeIn) {
        dist = (v * s * s) / (2 * g.easeIn);
        pace = s / g.easeIn;
      } else if (g.easeOut > 0 && s > g.duration - g.easeOut) {
        const q = g.duration - s;
        dist = d - (v * q * q) / (2 * g.easeOut);
        pace = q / g.easeOut;
      } else {
        dist = (v * g.easeIn) / 2 + v * (s - g.easeIn);
        pace = 1;
      }
      dist = Math.min(d, Math.max(0, dist));
      // Which stop this segment is easing towards or away from (the nearer one).
      let stop = -1;
      let stopTime = 0;
      if (g.easeOut > 0 && s > g.duration - g.easeOut) {
        stop = k;
        stopTime = s - g.duration;
      } else if (g.easeIn > 0 && s < g.easeIn) {
        stop = k - 1;
        stopTime = stops[k - 1]!.for + s;
      }
      const distance = g.from * plan.length + dist;
      return { t: plan.length > 0 ? distance / plan.length : 0, distance, laps, pace, stop, stopTime };
    }
    tau -= g.duration;
    const st = stops[k]!;
    if (tau < st.for) return { t: st.at, distance: st.at * plan.length, laps, pace: 0, stop: k, stopTime: tau };
    tau -= st.for;
  }
  return { t: 0, distance: 0, laps, pace: 1, stop: -1, stopTime: 0 };
}

/** The state of one that walks a share of the round ahead of another by the same clock, on a round `length` long. */
export function aheadOf(state: PathState, share: number, length: number): PathState {
  const t = state.t + share;
  const lap = Math.floor(t);
  return { ...state, t: t - lap, distance: (t - lap) * length, laps: state.laps + lap };
}

/**
 * The time a walker keeps who does not hold an even pace: it runs a little ahead of and a little
 * behind the clock in slow, uneven waves (two periods of about 7 and 17 seconds), never backwards.
 * `amount` is the largest change of pace (0..0.6), `mood` its own place in the waves. `pace` is how
 * fast its time runs now (1 = with the clock).
 */
export function strollTime(time: number, amount: number, mood: number): { time: number; pace: number } {
  if (amount <= 0) return { time, pace: 1 };
  const a = (Math.PI * 2) / 17.3;
  const b = (Math.PI * 2) / 7.1;
  return {
    time: time + amount * ((0.62 / a) * Math.sin(a * time + mood) + (0.38 / b) * Math.sin(b * time + mood * 2.7)),
    pace: 1 + amount * (0.62 * Math.cos(a * time + mood) + 0.38 * Math.cos(b * time + mood * 2.7)),
  };
}

/** Weight of a stop's own clip: 0 while cruising, rising as the walker slows, 1 while it stands. */
export function stopWeight(state: PathState): number {
  return state.stop < 0 ? 0 : 1 - state.pace;
}

/** A path a walker follows, measured by distance. */
export interface PathShape {
  readonly length: number;
  readonly closed: boolean;
  /** Point and unit tangent at a distance along the path (wrapping on closed paths). */
  sample(distance: number, point: Vector3, tangent: Vector3): void;
  /** Signed heading change per unit distance (+ turns left, towards +x when heading +z). */
  turn(distance: number): number;
  /** Largest |turn| on the path (0 for straight paths). */
  readonly maxTurn: number;
}

const wrapAngle = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * A path through `points` (at least two): straight segments, or with `smooth` a centripetal
 * Catmull-Rom curve through them, resampled evenly so distance maps to position directly.
 * `closed` joins the last point back to the first.
 */
export function buildPath(points: readonly Vector3[], closed: boolean, smooth: boolean): PathShape {
  let pts: Vector3[];
  if (smooth && points.length >= 3) {
    const curve = new CatmullRomCurve3(points.map((p) => p.clone()), closed, 'centripetal');
    pts = curve.getSpacedPoints(Math.max(32, points.length * 48));
    if (closed) pts.pop();
  } else pts = points.map((p) => p.clone());
  if (closed) pts.push(pts[0]!.clone());
  const n = pts.length;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!);
  const length = Math.max(1e-6, cum[n - 1]!);
  // Heading of each segment and the signed turn at each inner vertex (per unit distance).
  const heading = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) heading[i] = Math.atan2(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z);
  const turnAt = new Float64Array(n);
  let maxTurn = 0;
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? i - 1 : closed ? n - 2 : -1;
    const next = i < n - 1 ? i : closed ? 0 : -1;
    if (prev < 0 || next < 0 || prev === next) continue;
    const span = ((cum[prev + 1]! - cum[prev]!) + (cum[next + 1]! - cum[next]!)) / 2;
    turnAt[i] = span > 1e-9 ? wrapAngle(heading[next]! - heading[prev]!) / span : 0;
    maxTurn = Math.max(maxTurn, Math.abs(turnAt[i]!));
  }
  const locate = (distance: number): { i: number; f: number } => {
    const d = closed ? ((distance % length) + length) % length : Math.min(length, Math.max(0, distance));
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= d) lo = mid;
      else hi = mid - 1;
    }
    const seg = cum[lo + 1]! - cum[lo]!;
    return { i: lo, f: seg > 1e-12 ? (d - cum[lo]!) / seg : 0 };
  };
  return {
    length,
    closed,
    maxTurn,
    sample(distance, point, tangent) {
      const { i, f } = locate(distance);
      point.lerpVectors(pts[i]!, pts[i + 1]!, f);
      tangent.subVectors(pts[i + 1]!, pts[i]!).normalize();
    },
    turn(distance) {
      const { i, f } = locate(distance);
      return turnAt[i]! * (1 - f) + turnAt[i + 1]! * f;
    },
  };
}

/** How creatures arrive with the run (see the model component's `reveal`). */
export interface RevealPlan {
  /** Game progress (0..1) where they start to assemble. */
  readonly from: number;
  /** Progress where they are fully there. */
  readonly to: number;
  /** Progress from which a big clear (QUAD, perfect clear) calls them in early. */
  readonly unlock: number;
  /** Seconds such a call lasts. */
  readonly hold: number;
}

/** Target presence (0..1): a smooth ramp over [from, to] of progress, or 1 while called in. */
export function revealTarget(plan: RevealPlan, progress: number, time: number, calledUntil: number): number {
  const span = plan.to - plan.from;
  const x = span > 1e-6 ? Math.min(1, Math.max(0, (progress - plan.from) / span)) : progress >= plan.from ? 1 : 0;
  const ramp = x * x * (3 - 2 * x);
  return time < calledUntil ? 1 : ramp;
}

/** Eases a reveal level towards its target (frame-rate independent; seconds to ~63%). */
export function stepReveal(level: number, target: number, dt: number, tau = 2.5): number {
  return level + (target - level) * (1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, tau)));
}

/**
 * Follows a reveal over a run: call `update` every frame with the clock and game progress, and
 * `bigClear` on a QUAD or perfect clear (it calls the creatures in once progress passed `unlock`).
 * `level` (0..1) eases towards the target; without a plan it stays 1.
 */
export class RevealTracker {
  level: number;
  private calledUntil = -1;
  private clock = 0;
  private progress = 0;

  constructor(
    private readonly plan: RevealPlan | undefined,
    private readonly tau = 2.5,
  ) {
    this.level = plan ? 0 : 1;
  }

  update(time: number, progress: number, dt: number): number {
    this.clock = time;
    this.progress = progress;
    if (this.plan) this.level = stepReveal(this.level, revealTarget(this.plan, progress, time, this.calledUntil), dt, this.tau);
    return this.level;
  }

  /** A QUAD or perfect clear: calls the creatures in once progress has passed `unlock`. */
  bigClear(): void {
    if (this.plan && this.progress >= this.plan.unlock) this.callIn(this.plan.hold);
  }

  /** An event call-in (`reveal`): calls the creatures in for `hold` seconds, whatever the progress. */
  callIn(hold = this.plan?.hold ?? 0): void {
    if (this.plan && hold > 0) this.calledUntil = Math.max(this.calledUntil, this.clock + hold);
  }
}

/** The board's rectangle on screen, in normalised device coordinates. */
export interface NdcRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A waypoint of a near-field pass: where it is on screen (NDC) and how far from the camera. */
export interface PassWaypoint {
  readonly x: number;
  readonly y: number;
  readonly distance: number;
}

/**
 * Waypoints of a near-field pass (a creature crossing close in front of the camera): all on one
 * side of the board, never inside its screen rectangle widened by `margin`, so the path never
 * crosses the playfield or the cone around it from the viewer's eye. `in`: it emerges in the
 * distance beside the board and sweeps out past the camera; `out`: the reverse. `height` is the
 * NDC height the pass keeps to (it rises a little towards the far end).
 */
/**
 * Waypoints of a side-on crossing (`pass.path: "lateral"`, SDK 1.7): across one side of the frame at
 * about `far` units from the camera, between the frame edge (beyond it) and the board's widened
 * edge, never inside the board's rectangle. `in` enters at the frame edge and travels towards the
 * board, dissolving before the clear zone; `out` emerges beside the board and leaves by the frame
 * edge. A slight change of distance along the way keeps it from looking like a flat cut-out.
 */
export function lateralWaypoints(rect: NdcRect, side: 1 | -1, direction: 'in' | 'out', height: number, far: number, margin: number): PassWaypoint[] {
  const edge = Math.max(0, side > 0 ? rect.x1 : -rect.x0) + margin;
  const inner = Math.min(0.9, edge + 0.03);
  const xs = [1.3, 1.0, (1.0 + inner) / 2, inner];
  const ds = [far * 1.06, far, far * 0.97, far * 0.95];
  const pts = xs.map((x, i) => ({ x: x * side, y: Math.max(-0.95, Math.min(0.95, height)), distance: ds[i] as number }));
  return direction === 'in' ? pts : pts.reverse();
}

export function passWaypoints(rect: NdcRect, side: 1 | -1, direction: 'in' | 'out', height: number, near: number, far: number, margin: number): PassWaypoint[] {
  const edge = Math.max(0, side > 0 ? rect.x1 : -rect.x0) + margin;
  const inner = Math.min(0.97, edge + 0.04);
  const x1 = Math.min(0.95, Math.max(inner + 0.12, edge + 0.3));
  const xs = [inner, x1, Math.max(x1 + 0.05, 0.88), 1.45];
  const ds = [far, far * 0.42 + near * 1.04, near * 1.5, near];
  const ys = [height + 0.1, height + 0.05, height, height - 0.06];
  const pts = xs.map((x, i) => ({ x: x * side, y: Math.max(-0.95, Math.min(0.95, ys[i] as number)), distance: ds[i] as number }));
  return direction === 'in' ? pts : pts.reverse();
}
