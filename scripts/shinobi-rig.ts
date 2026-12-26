/**
 * Gives the scan of a man in a ninja's clothes joints, and makes him run and leap as people did who were recorded doing
 * it (CMU Graphics Lab Motion Capture Database, as BVH files by Bruce Hahne). He was scanned with his legs apart and
 * his hands behind his back, and there his hands stay. Used by `build-shinobi.ts`.
 *
 * The scan: metres, y up, he faces +z, his left is +x, his soles are at y = 0.
 */
import { Quaternion, Vector3 } from 'three';

export type P3 = readonly [x: number, y: number, z: number];

// ---------------------------------------------------------------- his joints

export const BONES = ['hips', 'chest', 'head', 'thigh-l', 'shin-l', 'foot-l', 'thigh-r', 'shin-r', 'foot-r'] as const;
export type BoneName = (typeof BONES)[number];

/** Where each bone begins in the scan, measured on its slices. */
export const REST: Readonly<Record<BoneName, P3>> = {
  hips: [-0.004, 0.96, 0.03],
  chest: [-0.004, 1.1, 0.02],
  head: [-0.006, 1.66, 0.03],
  'thigh-l': [0.1, 0.92, 0.03],
  'shin-l': [0.186, 0.52, -0.004],
  'foot-l': [0.262, 0.105, -0.035],
  'thigh-r': [-0.108, 0.92, 0.03],
  'shin-r': [-0.176, 0.52, -0.004],
  'foot-r': [-0.25, 0.105, -0.035],
};
export const PARENT: Readonly<Record<BoneName, BoneName | null>> = {
  hips: null, chest: 'hips', head: 'chest', 'thigh-l': 'hips', 'shin-l': 'thigh-l', 'foot-l': 'shin-l', 'thigh-r': 'hips', 'shin-r': 'thigh-r', 'foot-r': 'shin-r',
};
/** Heel and tip of each foot on the ground, for keeping him on it. */
export const SOLES: readonly (readonly [bone: 'foot-l' | 'foot-r', at: P3])[] = [
  ['foot-l', [0.262, 0, -0.09]], ['foot-l', [0.292, 0, 0.17]],
  ['foot-r', [-0.25, 0, -0.09]], ['foot-r', [-0.276, 0, 0.17]],
];

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How much each bone moves a point of the scan: at most four of them, their shares add up to one. */
export function sharesOf([x, y, z]: P3): readonly (readonly [bone: BoneName, share: number])[] {
  // Arms and hands lie against the back and hang from the shoulders, though they are as low as the hips.
  const arm = Math.max(smooth(-0.115, -0.15, z) * smooth(0.86, 0.9, y), smooth(0.235, 0.262, Math.abs(x)) * smooth(1.08, 1.13, y));
  const upper = Math.max(smooth(1.0, 1.2, y), arm);
  const head = smooth(1.62, 1.71, y);
  // The skirt of his jacket goes along with the thighs a little, more so in front.
  const leg = (1 - smooth(0.76, 0.985, y)) * (1 - arm);
  // Between the legs a point belongs to both.
  const left = smooth(-0.05, 0.05, x + 0.004);
  const shin = 1 - smooth(0.43, 0.6, y);
  const foot = 1 - smooth(0.075, 0.15, y);
  const out: [BoneName, number][] = [];
  const add = (bone: BoneName, share: number): void => {
    if (share > 1e-4) out.push([bone, share]);
  };
  const trunk = 1 - leg;
  add('hips', trunk * (1 - upper));
  add('chest', trunk * upper * (1 - head));
  add('head', trunk * upper * head);
  for (const [side, share] of [['l', left], ['r', 1 - left]] as const) {
    add(`thigh-${side}`, leg * share * (1 - shin));
    add(`shin-${side}`, leg * share * shin * (1 - foot));
    add(`foot-${side}`, leg * share * shin * foot);
  }
  const most = out.sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = most.reduce((s, [, share]) => s + share, 0);
  return most.map(([bone, share]) => [bone, share / sum]);
}

// ---------------------------------------------------------------- a recording

interface Joint {
  readonly name: string;
  readonly parent: number;
  readonly offset: Vector3;
  readonly channels: readonly string[];
  readonly from: number;
}
export interface Motion {
  readonly joints: readonly Joint[];
  readonly rows: readonly (readonly number[])[];
  /** Seconds between two rows. */
  readonly dt: number;
}

/** Reads a recording in the BVH format. Its first row is a man standing straight, looking along +z. */
export function readBvh(text: string): Motion {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const joints: { name: string; parent: number; offset: Vector3; channels: string[]; from: number }[] = [];
  const open: number[] = [];
  let [i, channels] = [0, 0];
  for (; !lines[i]!.startsWith('MOTION'); i++) {
    const w = lines[i]!.split(/\s+/);
    if (w[0] === 'ROOT' || w[0] === 'JOINT' || w[0] === 'End') {
      joints.push({ name: w[0] === 'End' ? `${joints[open.at(-1)!]!.name}-end` : w[1]!, parent: open.at(-1) ?? -1, offset: new Vector3(), channels: [], from: 0 });
      open.push(joints.length - 1);
    } else if (w[0] === 'OFFSET') joints[open.at(-1)!]!.offset.set(Number(w[1]), Number(w[2]), Number(w[3]));
    else if (w[0] === 'CHANNELS') {
      const j = joints[open.at(-1)!]!;
      j.channels = w.slice(2);
      j.from = channels;
      channels += Number(w[1]);
    } else if (w[0] === '}') open.pop();
  }
  const count = Number(lines[i + 1]!.split(/\s+/)[1]);
  const dt = Number(lines[i + 2]!.split(/\s+/)[2]);
  const rows = lines.slice(i + 3, i + 3 + count).map((l) => l.split(/\s+/).map(Number));
  if (rows.length !== count || rows.some((r) => r.length !== channels)) throw new Error('the recording is cut short');
  return { joints, rows, dt };
}

const AXES: Readonly<Record<string, Vector3>> = { X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1) };

/** How every joint stands in a row of a recording: turned, and where. */
export function standing(m: Motion, row: number): { readonly turn: ReadonlyMap<string, Quaternion>; readonly at: ReadonlyMap<string, Vector3> } {
  const [turn, at] = [new Map<string, Quaternion>(), new Map<string, Vector3>()];
  const own = m.rows[row]!;
  for (const j of m.joints) {
    const place = j.offset.clone();
    const q = new Quaternion();
    j.channels.forEach((c, k) => {
      const v = own[j.from + k]!;
      if (c.endsWith('position')) place.setComponent('XYZ'.indexOf(c[0]!), v);
      else q.multiply(new Quaternion().setFromAxisAngle(AXES[c[0]!]!, (v * Math.PI) / 180));
    });
    const over = j.parent >= 0 ? m.joints[j.parent]!.name : null;
    turn.set(j.name, over ? turn.get(over)!.clone().multiply(q) : q);
    at.set(j.name, over ? place.applyQuaternion(turn.get(over)!).add(at.get(over)!) : place);
  }
  return { turn, at };
}

/** Which joint of a recording each of his bones follows. */
const FOLLOWS: Readonly<Record<BoneName, string>> = {
  hips: 'Hips', chest: 'Spine1', head: 'Head',
  'thigh-l': 'LeftUpLeg', 'shin-l': 'LeftLeg', 'foot-l': 'LeftFoot', 'thigh-r': 'RightUpLeg', 'shin-r': 'RightLeg', 'foot-r': 'RightFoot',
};

/** How he stands at one moment: each bone's turn against the scan (in the world), and where his hips are. */
export interface Pose {
  readonly turn: Readonly<Record<BoneName, Quaternion>>;
  readonly hips: Vector3;
}

const v3 = (p: P3): Vector3 => new Vector3(p[0], p[1], p[2]);
const DOWN = new Vector3(0, -1, 0);
/** In the recording a man stands with straight legs, in the scan with his legs apart: this brings each bone of the scan there. */
const STRAIGHT: Readonly<Record<BoneName, Quaternion>> = (() => {
  const to = (from: BoneName, next: BoneName): Quaternion => new Quaternion().setFromUnitVectors(v3(REST[next]).sub(v3(REST[from])).normalize(), DOWN);
  const none = new Quaternion();
  // Feet point a little outwards in the scan.
  const foot = (out: number): Quaternion => new Quaternion().setFromAxisAngle(AXES.Y!, out);
  return {
    hips: none, chest: none, head: none,
    'thigh-l': to('thigh-l', 'shin-l'), 'shin-l': to('shin-l', 'foot-l'), 'foot-l': foot(-0.11),
    'thigh-r': to('thigh-r', 'shin-r'), 'shin-r': to('shin-r', 'foot-r'), 'foot-r': foot(0.1),
  };
})();

const long = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How long his legs are, from hip to ankle. */
export const LEGS = (long(REST['thigh-l'], REST['shin-l']) + long(REST['shin-l'], REST['foot-l']) + long(REST['thigh-r'], REST['shin-r']) + long(REST['shin-r'], REST['foot-r'])) / 2;

/**
 * A recording on his bones: a pose for every row but the first, which only shows how the man of the recording stands.
 * He runs along +z, whichever way the recording went, and his steps are as much longer as his legs are.
 */
export function onHim(m: Motion): readonly Pose[] {
  const still = standing(m, 0);
  const legs = ['Left', 'Right'].reduce((s, side) => s + still.at.get(`${side}UpLeg`)!.distanceTo(still.at.get(`${side}Leg`)!) + still.at.get(`${side}Leg`)!.distanceTo(still.at.get(`${side}Foot`)!), 0) / 2;
  const scale = LEGS / legs;
  const rows = m.rows.slice(1).map((_, k) => standing(m, k + 1));
  const [first, last] = [rows[0]!.at.get('Hips')!, rows.at(-1)!.at.get('Hips')!];
  const ahead = new Quaternion().setFromAxisAngle(AXES.Y!, -Math.atan2(last.x - first.x, last.z - first.z));
  const back = Object.fromEntries(BONES.map((b) => [b, still.turn.get(FOLLOWS[b])!.clone().invert()])) as Record<BoneName, Quaternion>;
  return rows.map((r) => {
    const turn = Object.fromEntries(BONES.map((b) => [b, ahead.clone().multiply(r.turn.get(FOLLOWS[b])!).multiply(back[b]).multiply(STRAIGHT[b])])) as Record<BoneName, Quaternion>;
    const hips = r.at.get('Hips')!.clone().sub(new Vector3(first.x, 0, first.z)).applyQuaternion(ahead).multiplyScalar(scale);
    return { turn, hips };
  });
}

/** Leans him forward: his chest by so much (radians), his hips by a third of it; his legs keep on running as they did. */
export function leaning(p: Pose, by: number, headUp = 0): Pose {
  const tip = (a: number): Quaternion => new Quaternion().setFromAxisAngle(AXES.X!, a);
  return { hips: p.hips.clone(), turn: { ...p.turn, hips: tip(by / 3).multiply(p.turn.hips), chest: tip(by).multiply(p.turn.chest), head: tip(headUp).multiply(p.turn.head) } };
}

/** Where every bone begins in a pose. */
export function bonesAt(p: Pose): Readonly<Record<BoneName, Vector3>> {
  const at = {} as Record<BoneName, Vector3>;
  for (const b of BONES) {
    const over = PARENT[b];
    at[b] = over ? v3(REST[b]).sub(v3(REST[over])).applyQuaternion(p.turn[over]).add(at[over]) : p.hips.clone();
  }
  return at;
}
/** How high the lowest point of his soles is, and of which foot. */
export function lowest(p: Pose): readonly [high: number, bone: BoneName] {
  const at = bonesAt(p);
  let [low, which]: [number, BoneName] = [Infinity, 'foot-l'];
  for (const [bone, sole] of SOLES) {
    const y = v3(sole).sub(v3(REST[bone])).applyQuaternion(p.turn[bone]).add(at[bone]).y;
    if (y < low) [low, which] = [y, bone];
  }
  return [low, which];
}

/**
 * Keeps him on the ground: wherever the recording has a foot on it (`near` metres at most), his own sole touches it;
 * in between, when he flies, he is moved by what lies between the two.
 */
export function grounded(poses: readonly Pose[], near = 0.035): readonly Pose[] {
  const low = poses.map((p) => lowest(p)[0]);
  // The ground of the recording: what his soles come down to again and again.
  const floor = [...low].sort((a, b) => a - b)[Math.floor(low.length * 0.06)]!;
  const on = low.map((y) => y < floor + near);
  if (!on.includes(true)) throw new Error('he never touches the ground');
  const lift = low.map((y, i) => {
    if (on[i]) return -y;
    let [a, b] = [i, i];
    while (a >= 0 && !on[a]) a--;
    while (b < low.length && !on[b]) b++;
    if (a < 0) return -low[b]!;
    if (b >= low.length) return -low[a]!;
    const t = (i - a) / (b - a);
    return -low[a]! * (1 - t) - low[b]! * t;
  });
  // No jolt where he takes off or lands.
  const even = lift.map((_, i) => {
    let [sum, n] = [0, 0];
    for (let k = -3; k <= 3; k++) if (lift[i + k] !== undefined) [sum, n] = [sum + lift[i + k]!, n + 1];
    return sum / n;
  });
  return poses.map((p, i) => ({ turn: p.turn, hips: p.hips.clone().setY(p.hips.y + even[i]!) }));
}

/** How far apart two poses are: the turns of the legs, which is what an eye sees jump. */
export function apart(a: Pose, b: Pose): number {
  return (['thigh-l', 'shin-l', 'foot-l', 'thigh-r', 'shin-r', 'foot-r'] as const).reduce((s, bone) => s + a.turn[bone].angleTo(b.turn[bone]) ** 2, 0);
}

/** The rows from `from` that make one whole stride: where he stands as he stood there, and goes on as he went on. */
export function strideOf(poses: readonly Pose[], from: number, least: number, most: number): number {
  const ON = 4;
  let [best, off] = [least, Infinity];
  for (let n = least; n <= most && from + n + ON < poses.length; n++) {
    const d = apart(poses[from]!, poses[from + n]!) + apart(poses[from + ON]!, poses[from + n + ON]!);
    if (d < off) [best, off] = [n, d];
  }
  return best;
}

const mixed = (a: Pose, b: Pose, t: number): Pose => ({
  hips: a.hips.clone().lerp(b.hips, t),
  turn: Object.fromEntries(BONES.map((x) => [x, a.turn[x].clone().slerp(b.turn[x], t)])) as Record<BoneName, Quaternion>,
});

/** The stride `from` .. `from + long` as a loop on the spot; what is left over between its two ends is spread over it. Its last pose is its first. */
export function looped(poses: readonly Pose[], from: number, long: number): { readonly poses: readonly Pose[]; readonly metres: number } {
  const [a, b] = [poses[from]!, poses[from + long]!];
  const metres = b.hips.z - a.hips.z;
  const out: Pose[] = [];
  for (let i = 0; i <= long; i++) {
    const t = i / long;
    const p = poses[from + i]!;
    const turn = Object.fromEntries(BONES.map((x) => [x, new Quaternion().slerp(a.turn[x].clone().multiply(b.turn[x].clone().invert()), t).multiply(p.turn[x])])) as Record<BoneName, Quaternion>;
    // On the spot: only what he does beside an even run is left.
    out.push({ turn, hips: new Vector3(p.hips.x - a.hips.x - (b.hips.x - a.hips.x) * t, p.hips.y + (a.hips.y - b.hips.y) * t, p.hips.z - a.hips.z - metres * t) });
  }
  return { poses: out, metres };
}

/** One movement after another: `b` begins where `a` ends, and over the last `over` poses of `a` the one becomes the other. */
export function joinedUp(a: readonly Pose[], b: readonly Pose[], over: number): readonly Pose[] {
  const start = a.length - over;
  const shift = a[start]!.hips.clone().sub(b[0]!.hips);
  shift.y = 0;
  const moved = b.map((p) => ({ turn: p.turn, hips: p.hips.clone().add(shift) }));
  // The two run at paces of their own: while they are mixed the way made is the sum of both.
  const out = a.slice(0, start).map((p) => ({ turn: p.turn, hips: p.hips.clone() }));
  let z = a[start]!.hips.z;
  for (let i = 0; i < over; i++) {
    const t = smooth(0, 1, (i + 0.5) / over);
    const p = mixed(a[start + i]!, moved[i]!, t);
    if (i > 0) z += (a[start + i]!.hips.z - a[start + i - 1]!.hips.z) * (1 - t) + (moved[i]!.hips.z - moved[i - 1]!.hips.z) * t;
    out.push({ turn: p.turn, hips: p.hips.setZ(z) });
  }
  const rest = z - moved[over - 1]!.hips.z;
  for (const p of moved.slice(over)) out.push({ turn: p.turn, hips: p.hips.clone().setZ(p.hips.z + rest) });
  return out;
}

/** The other way round: what his left leg did his right leg does. */
export function mirrored(p: Pose): Pose {
  const other = (b: BoneName): BoneName => (b.endsWith('-l') ? (b.replace(/l$/, 'r') as BoneName) : b.endsWith('-r') ? (b.replace(/r$/, 'l') as BoneName) : b);
  const flip = (q: Quaternion): Quaternion => new Quaternion(q.x, -q.y, -q.z, q.w);
  return { hips: new Vector3(-p.hips.x, p.hips.y, p.hips.z), turn: Object.fromEntries(BONES.map((b) => [b, flip(p.turn[other(b)])])) as Record<BoneName, Quaternion> };
}
