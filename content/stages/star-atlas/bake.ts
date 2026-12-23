import { AnimationMixer, Matrix4, type AnimationClip, type BufferAttribute, type Material, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';

/**
 * A living body as dots: the surface of an animal model, sampled once and followed through its clips.
 *
 * The beasts of the atlas gather out of their own drawn lines, bend along the way they run and fall
 * back into their stars, one dot at a time. So their dots are not tied to the model's own skeleton
 * at run time; instead every dot's path through each clip is worked out here while the world loads
 * (a "vertex animation texture": one row of texels a frame) and the model is let go at once. What is
 * left in memory is a table of positions, and the pictures on the model never reach the graphics card.
 *
 * Every body comes out in the same frame, whatever its file did: x forward (the way it faces), y up,
 * z to its own right, in the file's units; the ground under it is y = 0 and the middle of its length
 * is x = 0. A clip that carries the animal along gives up that travel; its `pace` says how fast the
 * animal has to be moved for its feet to stand still under it.
 */

export interface ClipSpec {
  /** Name of a clip in the file (case ignored; else the first that contains it). */
  readonly clip: string;
  /** Moments kept of it, evenly spread over the loop. */
  readonly frames: number;
  /** Equal cycles the clip holds (steps, wing beats): only the first is kept, and closed into a loop. */
  readonly cycles?: number | undefined;
}

/** Skin that would take more than its share of the dots (a mane of many crossed cards, tail hair). */
export interface Thinning {
  /** Regular expression on the name of the mesh or of its material. */
  readonly part: string;
  /** Dots it gets compared with its area. */
  readonly share: number;
}

/** Slow wing beats for a bird whose file holds only one pose (a real model, moved about its shoulders). */
export interface WingFlex {
  /** Half the body's width as a share of its length: what lies further out is wing. */
  readonly shoulder: number;
  /** Degrees the wings swing up and down, and how much later the tips follow (radians). */
  readonly swing: number;
  readonly lag: number;
  /** Seconds of one beat, and moments kept of it. */
  readonly seconds: number;
  readonly frames: number;
}

export interface BodySpec {
  readonly dots: number;
  readonly seed: number;
  /** Degrees about the vertical that turn the way the model faces in its file to +x. */
  readonly yaw: number;
  readonly include?: string | undefined;
  readonly exclude?: string | undefined;
  readonly clips: readonly ClipSpec[];
  readonly thin?: readonly Thinning[] | undefined;
  readonly flex?: WingFlex | undefined;
  /** The side of the body that is looked at (forward, up, right): skin that faces away gets only `share` of its dots. */
  readonly seen?: { readonly from: readonly [number, number, number]; readonly share: number } | undefined;
}

export interface BodyClip {
  readonly name: string;
  readonly frames: number;
  /** Seconds of one loop as the file plays it. */
  readonly seconds: number;
  /** File units a second the animal moves at in this clip, by its travel or by its standing feet (0: neither tells). */
  readonly pace: number;
  /** Index of its first frame among all the frames of the body. */
  readonly first: number;
}

export interface Body {
  readonly dots: number;
  readonly frames: number;
  readonly clips: readonly BodyClip[];
  /** `frames` x `dots` x 3: where every dot is, and which way its bit of skin faces (unit). */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Bounds of the first frame. */
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/** Bones a dot follows. */
const INFLUENCES = 4;
/** A foot stands when it is this near the ground, as a share of the animal's height. */
const STANDING = 0.045;

interface Skin {
  readonly mesh: Mesh;
  /** Index of the mesh's first matrix among all the matrices of a frame. */
  readonly base: number;
  readonly bones: number;
  readonly share: number;
}

/** Where each dot sits on the skin (in the mesh's stored vertices) and which bones carry it. */
interface Seat {
  readonly home: Float32Array;
  readonly face: Float32Array;
  readonly bone: Uint32Array;
  readonly weight: Float32Array;
}

/** mulberry32: the same sequence as the SDK's `seeded`, kept here so that the bake is plain logic. */
function randoms(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function findClip(clips: readonly AnimationClip[], name: string): AnimationClip | undefined {
  const wanted = name.toLowerCase();
  return clips.find((c) => c.name.toLowerCase() === wanted) ?? clips.find((c) => c.name.toLowerCase().includes(wanted));
}

/** One matrix per bone (or one for a mesh without a skeleton): from the mesh's stored vertices to the turned scene. */
function collectMatrices(skins: readonly Skin[], turn: Matrix4, out: Float32Array): void {
  const m = new Matrix4();
  for (const { mesh, base, bones } of skins) {
    const skinned = mesh as SkinnedMesh;
    for (let b = 0; b < bones; b++) {
      if (skinned.isSkinnedMesh) {
        const bone = skinned.skeleton.bones[b];
        const inverse = skinned.skeleton.boneInverses[b];
        if (bone && inverse) m.multiplyMatrices(bone.matrixWorld, inverse).multiply(skinned.bindMatrix);
        else m.identity();
      } else m.copy(mesh.matrixWorld);
      m.premultiply(turn);
      m.toArray(out, (base + b) * 16);
    }
  }
}

/**
 * Samples `root` (a loaded model, in its rest pose) and follows its dots through the clips. The model
 * is left exactly as it was found.
 */
export function bakeBody(root: Object3D, animations: readonly AnimationClip[], spec: BodySpec): Body {
  const include = spec.include ? new RegExp(spec.include) : null;
  const exclude = spec.exclude ? new RegExp(spec.exclude) : null;
  const thin = (spec.thin ?? []).map((t) => ({ part: new RegExp(t.part), share: t.share }));
  const nodes: Object3D[] = [];
  root.traverse((o) => nodes.push(o));
  const saved = nodes.map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
  const skins: Skin[] = [];
  let matrices = 0;
  for (const o of nodes) {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (include && !include.test(o.name)) || exclude?.test(o.name)) continue;
    const skinned = mesh as SkinnedMesh;
    const bones = skinned.isSkinnedMesh ? skinned.skeleton.bones.length : 1;
    const names = [o.name, ...(Array.isArray(mesh.material) ? mesh.material : [mesh.material as Material | undefined]).map((m) => m?.name ?? '')];
    skins.push({ mesh, base: matrices, bones, share: thin.find((t) => names.some((n) => t.part.test(n)))?.share ?? 1 });
    matrices += bones;
  }

  const clips: { name: string; frames: number; seconds: number; cycles: number; clip: AnimationClip | null }[] = [];
  for (const c of spec.clips) {
    const clip = findClip(animations, c.clip);
    const cycles = Math.max(1, Math.round(c.cycles ?? 1));
    if (clip) clips.push({ name: clip.name, frames: Math.max(1, c.frames), seconds: Math.max(0.05, clip.duration / cycles), cycles, clip });
  }
  if (clips.length === 0) clips.push({ name: 'rest', frames: spec.flex?.frames ?? 1, seconds: spec.flex?.seconds ?? 1, cycles: 1, clip: null });
  const frames = clips.reduce((n, c) => n + c.frames, 0);
  const dots = Math.max(1, Math.floor(spec.dots));
  const positions = new Float32Array(frames * dots * 3);
  const normals = new Float32Array(frames * dots * 3);
  const poses = new Float32Array(Math.max(1, matrices) * 16);
  const turn = new Matrix4().makeRotationY((spec.yaw * Math.PI) / 180);
  const seat: Seat = { home: new Float32Array(dots * 3), face: new Float32Array(dots * 3), bone: new Uint32Array(dots * INFLUENCES), weight: new Float32Array(dots * INFLUENCES) };
  // One frame more than is kept: the end of the loop, to see how far it has carried the animal.
  const beyond = new Float32Array(dots * 3);
  const spare = new Float32Array(dots * 3);

  const poseAt = (mixer: AnimationMixer | null, t: number): void => {
    mixer?.setTime(t);
    root.updateMatrixWorld(true);
    collectMatrices(skins, turn, poses);
  };

  let frame = 0;
  let origin = { x: 0, y: 0, z: 0, length: 1, height: 1, mean: 0 };
  const result: BodyClip[] = [];
  clips.forEach((c, index) => {
    const mixer = c.clip ? new AnimationMixer(root) : null;
    if (mixer && c.clip) mixer.clipAction(c.clip).play();
    poseAt(mixer, 0);
    if (index === 0) seatDots(skins, poses, dots, randoms(spec.seed), seat, spec.seen);
    const first = frame;
    for (let k = 0; k < c.frames; k++) {
      poseAt(mixer, (k / c.frames) * c.seconds);
      write(seat, poses, dots, positions, normals, frame * dots * 3);
      frame++;
    }
    // Just short of the end: at the very end a looping clip is back at its start.
    if (c.clip) poseAt(mixer, c.cycles > 1 ? c.seconds : c.seconds * 0.9995);
    write(seat, poses, dots, beyond, spare, 0);
    mixer?.stopAllAction();
    if (mixer && c.clip) mixer.uncacheRoot(root);

    const at = first * dots * 3;
    if (index === 0) origin = measure(positions, dots);
    const mean = middle(positions, at, dots);
    const carried = c.clip ? middle(beyond, 0, dots).x - mean.x : 0;
    // A few percent of the body's length is a sway, not travel.
    const travel = Math.abs(carried) > origin.length * 0.08 ? carried : 0;
    if (c.cycles > 1) close(positions, beyond, at, dots, c.frames, travel);
    settle(positions, at, dots, c.frames, { x: origin.x + (mean.x - origin.mean), y: origin.y, z: mean.z }, travel);
    const pace = travel !== 0 ? Math.abs(travel) / c.seconds : c.clip ? feetPace(positions, at, dots, c.frames, c.seconds, origin.height) : 0;
    result.push({ name: c.name, frames: c.frames, seconds: c.seconds, pace, first });
  });
  for (const { o, p, q, s } of saved) {
    o.position.copy(p);
    o.quaternion.copy(q);
    o.scale.copy(s);
  }
  root.updateMatrixWorld(true);

  if (!clips[0]?.clip && spec.flex) flap(positions, normals, dots, frames, spec.flex, origin.length);
  return { dots, frames, clips: result, positions, normals, ...bounds(positions, dots) };
}

/** Spreads the dots over the skin by area, as it lies in the current pose; fewer on the side nobody sees. */
function seatDots(skins: readonly Skin[], poses: Float32Array, dots: number, rand: () => number, out: Seat, seen: BodySpec['seen']): void {
  const tris: { sum: number; skin: number; a: number; b: number; c: number }[] = [];
  const store = skins.map(({ mesh, base, bones, share }) => {
    const g = mesh.geometry;
    const p = g.getAttribute('position') as BufferAttribute;
    const n = g.getAttribute('normal') as BufferAttribute | undefined;
    const si = (mesh as SkinnedMesh).isSkinnedMesh ? (g.getAttribute('skinIndex') as BufferAttribute | undefined) : undefined;
    const sw = si ? (g.getAttribute('skinWeight') as BufferAttribute | undefined) : undefined;
    const xyz = new Float32Array(p.count * 3);
    const posed = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      xyz[i * 3] = x;
      xyz[i * 3 + 1] = y;
      xyz[i * 3 + 2] = z;
      for (let k = 0; k < 4; k++) {
        const w = si && sw ? sw.getComponent(i, k) : k === 0 ? 1 : 0;
        if (w === 0) continue;
        const m = (base + Math.min(bones - 1, si ? si.getComponent(i, k) : 0)) * 16;
        for (let r = 0; r < 3; r++) posed[i * 3 + r] = (posed[i * 3 + r] as number) + w * ((poses[m + r] as number) * x + (poses[m + 4 + r] as number) * y + (poses[m + 8 + r] as number) * z + (poses[m + 12 + r] as number));
      }
    }
    return { xyz, posed, n, si, sw, base, bones, share, index: g.getIndex(), count: p.count };
  });
  let total = 0;
  store.forEach((s, skin) => {
    const corners = s.index ? s.index.count : s.count;
    for (let i = 0; i + 2 < corners; i += 3) {
      const a = s.index ? s.index.getX(i) : i;
      const b = s.index ? s.index.getX(i + 1) : i + 1;
      const c = s.index ? s.index.getX(i + 2) : i + 2;
      const q = s.posed;
      const e = (k: number, r: number): number => (q[k * 3 + r] as number) - (q[a * 3 + r] as number);
      const x = e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1);
      const y = e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2);
      const z = e(b, 0) * e(c, 1) - e(b, 1) * e(c, 0);
      const size = Math.hypot(x, y, z);
      // How far this bit of skin turns towards the viewer, eased over the edge of the body.
      const facing = seen && size > 0 ? (x * seen.from[0] + y * seen.from[1] + z * seen.from[2]) / (size * (Math.hypot(...seen.from) || 1)) : 1;
      const t = Math.min(1, Math.max(0, (facing + 0.35) / 0.6));
      total += (size / 2) * s.share * (seen ? seen.share + (1 - seen.share) * t * t * (3 - 2 * t) : 1);
      tris.push({ sum: total, skin, a, b, c });
    }
  });
  if (tris.length === 0) return;
  for (let i = 0; i < dots; i++) {
    // Stratified over the area: even cover without the clots of plain chance.
    const at = ((i + rand()) / dots) * total;
    let lo = 0;
    let hi = tris.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((tris[mid] as { sum: number }).sum < at) lo = mid + 1;
      else hi = mid;
    }
    const t = tris[lo] as { skin: number; a: number; b: number; c: number };
    const s = store[t.skin] as (typeof store)[number];
    let u = rand();
    let v = rand();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const corners = [t.a, t.b, t.c] as const;
    const bary = [1 - u - v, u, v] as const;
    const pull = new Map<number, number>();
    for (let k = 0; k < 3; k++) {
      const vtx = corners[k] as number;
      const w = bary[k] as number;
      for (let r = 0; r < 3; r++) {
        out.home[i * 3 + r] = (out.home[i * 3 + r] as number) + w * (s.xyz[vtx * 3 + r] as number);
        if (s.n) out.face[i * 3 + r] = (out.face[i * 3 + r] as number) + w * s.n.getComponent(vtx, r);
      }
      for (let j = 0; j < 4; j++) {
        const bw = s.si && s.sw ? s.sw.getComponent(vtx, j) : j === 0 ? 1 : 0;
        if (bw <= 0) continue;
        const b = s.base + Math.min(s.bones - 1, s.si ? s.si.getComponent(vtx, j) : 0);
        pull.set(b, (pull.get(b) ?? 0) + bw * w);
      }
    }
    const strongest = [...pull].sort((p, q) => q[1] - p[1]).slice(0, INFLUENCES);
    const sum = strongest.reduce((n, p) => n + p[1], 0) || 1;
    strongest.forEach(([b, w], k) => {
      out.bone[i * INFLUENCES + k] = b;
      out.weight[i * INFLUENCES + k] = w / sum;
    });
  }
}

/** Every dot in the current pose. */
function write(seat: Seat, poses: Float32Array, dots: number, positions: Float32Array, normals: Float32Array, at: number): void {
  const { home, face, bone, weight } = seat;
  for (let i = 0; i < dots; i++) {
    const x = home[i * 3] as number;
    const y = home[i * 3 + 1] as number;
    const z = home[i * 3 + 2] as number;
    const nx = face[i * 3] as number;
    const ny = face[i * 3 + 1] as number;
    const nz = face[i * 3 + 2] as number;
    let px = 0;
    let py = 0;
    let pz = 0;
    let qx = 0;
    let qy = 0;
    let qz = 0;
    for (let k = 0; k < INFLUENCES; k++) {
      const w = weight[i * INFLUENCES + k] as number;
      if (w === 0) continue;
      const m = (bone[i * INFLUENCES + k] as number) * 16;
      const m0 = poses[m] as number;
      const m1 = poses[m + 1] as number;
      const m2 = poses[m + 2] as number;
      const m4 = poses[m + 4] as number;
      const m5 = poses[m + 5] as number;
      const m6 = poses[m + 6] as number;
      const m8 = poses[m + 8] as number;
      const m9 = poses[m + 9] as number;
      const m10 = poses[m + 10] as number;
      px += w * (m0 * x + m4 * y + m8 * z + (poses[m + 12] as number));
      py += w * (m1 * x + m5 * y + m9 * z + (poses[m + 13] as number));
      pz += w * (m2 * x + m6 * y + m10 * z + (poses[m + 14] as number));
      qx += w * (m0 * nx + m4 * ny + m8 * nz);
      qy += w * (m1 * nx + m5 * ny + m9 * nz);
      qz += w * (m2 * nx + m6 * ny + m10 * nz);
    }
    const l = Math.hypot(qx, qy, qz) || 1;
    const o = at + i * 3;
    positions[o] = px;
    positions[o + 1] = py;
    positions[o + 2] = pz;
    normals[o] = qx / l;
    normals[o + 1] = qy / l;
    normals[o + 2] = qz / l;
  }
}

/** Mean place of the dots of one frame, forward and sideways. */
function middle(positions: Float32Array, at: number, dots: number): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (let i = 0; i < dots; i++) {
    x += positions[at + i * 3] as number;
    z += positions[at + i * 3 + 2] as number;
  }
  return { x: x / dots, z: z / dots };
}

/** The first frame's middle of length, lowest point, length and height. */
function measure(positions: Float32Array, dots: number): { x: number; y: number; z: number; length: number; height: number; mean: number } {
  const { min, max } = bounds(positions, dots);
  const m = middle(positions, 0, dots);
  return { x: (min[0] + max[0]) / 2, y: min[1], z: m.z, length: Math.max(1e-6, max[0] - min[0]), height: Math.max(1e-6, max[1] - min[1]), mean: m.x };
}

/** Spreads the difference between the end of a cycle and its start over the frames, so that the loop closes. */
function close(positions: Float32Array, end: Float32Array, at: number, dots: number, frames: number, travel: number): void {
  for (let i = 0; i < dots * 3; i++) {
    const gap = (positions[at + i] as number) - (end[i] as number) + (i % 3 === 0 ? travel : 0);
    for (let k = 1; k < frames; k++) positions[at + k * dots * 3 + i] = (positions[at + k * dots * 3 + i] as number) + (gap * k) / frames;
  }
}

/** Moves a clip to the origin and takes its travel out, spread evenly over its frames. */
function settle(positions: Float32Array, at: number, dots: number, frames: number, from: { x: number; y: number; z: number }, travel: number): void {
  for (let k = 0; k < frames; k++) {
    const x = from.x + (travel * k) / frames;
    const o = at + k * dots * 3;
    for (let i = 0; i < dots; i++) {
      positions[o + i * 3] = (positions[o + i * 3] as number) - x;
      positions[o + i * 3 + 1] = (positions[o + i * 3 + 1] as number) - from.y;
      positions[o + i * 3 + 2] = (positions[o + i * 3 + 2] as number) - from.z;
    }
  }
}

/** How fast the ground passes under an animal that walks on the spot: the speed of the feet that stand. */
function feetPace(positions: Float32Array, at: number, dots: number, frames: number, seconds: number, height: number): number {
  const low = height * STANDING;
  const dt = seconds / frames;
  let sum = 0;
  let n = 0;
  for (let k = 0; k < frames; k++) {
    const a = at + k * dots * 3;
    const b = at + ((k + 1) % frames) * dots * 3;
    for (let i = 0; i < dots; i++) {
      if ((positions[a + i * 3 + 1] as number) > low || (positions[b + i * 3 + 1] as number) > low) continue;
      sum += ((positions[a + i * 3] as number) - (positions[b + i * 3] as number)) / dt;
      n++;
    }
  }
  return n > 8 ? Math.max(0, sum / n) : 0;
}

/** Turns the outer wings about the shoulders, the tips a little later than the arms. */
function flap(positions: Float32Array, normals: Float32Array, dots: number, frames: number, f: WingFlex, length: number): void {
  const shoulder = f.shoulder * length;
  for (let k = 1; k < frames; k++) {
    positions.copyWithin(k * dots * 3, 0, dots * 3);
    normals.copyWithin(k * dots * 3, 0, dots * 3);
  }
  for (let k = 0; k < frames; k++) {
    const phase = (k / frames) * Math.PI * 2;
    for (let i = 0; i < dots; i++) {
      const o = (k * dots + i) * 3;
      const z = positions[o + 2] as number;
      const out = Math.abs(z) - shoulder;
      if (out <= 0) continue;
      const side = Math.sign(z);
      // The arm starts to turn a little outside the shoulder, so that the skin does not break there.
      const a = (((f.swing * Math.PI) / 180) * Math.sin(phase - (f.lag * out) / (length * 0.5)) * out) / (out + shoulder * 0.5);
      const c = Math.cos(a);
      const s = Math.sin(a);
      positions[o + 1] = (positions[o + 1] as number) + out * s;
      positions[o + 2] = side * (shoulder + out * c);
      const ny = normals[o + 1] as number;
      const nz = (normals[o + 2] as number) * side;
      normals[o + 1] = ny * c + nz * s;
      normals[o + 2] = (nz * c - ny * s) * side;
    }
  }
}

function bounds(positions: Float32Array, dots: number): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < dots; i++) {
    for (let r = 0; r < 3; r++) {
      const v = positions[i * 3 + r] as number;
      min[r] = Math.min(min[r] as number, v);
      max[r] = Math.max(max[r] as number, v);
    }
  }
  return { min, max };
}
