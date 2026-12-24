/**
 * Gives a sculpt that only stands a skeleton of its own, so that `bake-clips.ts` can make it walk. The
 * sculpt's shape, its textures and its materials stay as they were made.
 *
 * A plan says where the joints are, and what flesh each of them carries: a few capsules inside the body.
 * The skin follows the flesh it is nearest to, measured in the capsule's own radius, and the borders are
 * blended as heat spreads over the skin: wide over a belly, narrow at an ankle ("bone heat", Baran and
 * Popović 2007). What is not part of the skin, a horn, a nail or an eye, is hard, and goes as one piece
 * with the skin it grows from.
 */
import type { Document, Node as GltfNode, Primitive } from '@gltf-transform/core';
import { Matrix3, Matrix4, Vector3 } from 'three';

export type Point = readonly [number, number, number];
/** From, to, radius. */
export type Capsule = readonly [Point, Point, number];
export interface Joint {
  /** The left is +x. A joint whose name ends with L has a twin on the right, whose name ends with R. */
  readonly name: string;
  /** The joint it hangs on; only the first has none. */
  readonly parent?: string;
  readonly at: Point;
  /** Flesh of a joint in the middle that lies to one side lies on the other as well. */
  readonly flesh: readonly Capsule[];
}
export interface SkeletonPlan {
  /** Degrees the sculpt is turned about the vertical, so that it faces +z; what one of its units becomes. */
  readonly turn: number;
  readonly scale: number;
  /** In the sculpt's own units, once it is turned. */
  readonly joints: readonly Joint[];
}

/** How far the blend between two joints reaches: smaller is wider. */
const HOLD = 1;
/** A vertex follows so many joints at most, and none by less than this. */
const FOLLOWS = 4;
const LEAST = 0.03;

interface Bone {
  readonly name: string;
  readonly parent: number;
  readonly at: Vector3;
  readonly flesh: { readonly from: Vector3; readonly to: Vector3; readonly radius: number }[];
}

function bonesOf(plan: SkeletonPlan): Bone[] {
  const all: { name: string; parent: string | undefined; at: Vector3; flesh: Bone['flesh'] }[] = [];
  const point = (p: Point, side: number): Vector3 => new Vector3(p[0] * side, p[1], p[2]).multiplyScalar(plan.scale);
  const capsule = ([from, to, radius]: Capsule, side: number): Bone['flesh'][number] => ({ from: point(from, side), to: point(to, side), radius: radius * plan.scale });
  const twin = (name: string | undefined): string | undefined => (name?.endsWith('L') ? `${name.slice(0, -1)}R` : name);
  for (const j of plan.joints) {
    const paired = j.name.endsWith('L');
    const flesh = j.flesh.map((c) => capsule(c, 1));
    if (!paired) flesh.push(...j.flesh.filter(([from, to]) => from[0] !== 0 || to[0] !== 0).map((c) => capsule(c, -1)));
    all.push({ name: j.name, parent: j.parent, at: point(j.at, 1), flesh });
    if (paired) all.push({ name: twin(j.name) as string, parent: twin(j.parent), at: point(j.at, -1), flesh: j.flesh.map((c) => capsule(c, -1)) });
  }
  return all.map((b, i) => {
    const parent = b.parent === undefined ? -1 : all.findIndex((p) => p.name === b.parent);
    if (parent >= i || (parent < 0 && i > 0)) throw new Error(`joint "${b.name}" must come after the one it hangs on ("${b.parent ?? ''}")`);
    return { ...b, parent };
  });
}

/** All vertices of the sculpt; those of one place that a seam of the texture keeps apart count as one. */
interface Skin {
  readonly primitives: { readonly primitive: Primitive; readonly first: number; readonly count: number }[];
  /** The place each vertex has, and the places. */
  readonly place: Int32Array;
  readonly places: Vector3[];
  /** Triangles between places. */
  readonly faces: Int32Array;
}

/** Writes where the scene puts a primitive into the primitive itself, turned and scaled as the plan says. */
function settle(doc: Document, plan: SkeletonPlan): Skin {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const place = new Matrix4().makeRotationY((plan.turn * Math.PI) / 180).premultiply(new Matrix4().makeScale(plan.scale, plan.scale, plan.scale));
  const primitives: Skin['primitives'] = [];
  const vertices: Vector3[] = [];
  const corners: number[] = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const world = new Matrix4().multiplyMatrices(place, new Matrix4().fromArray(node.getWorldMatrix()));
    const tilt = new Matrix3().getNormalMatrix(world);
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      const index = primitive.getIndices();
      if (!position || !index) throw new Error('a sculpt needs indexed triangles');
      const count = position.getCount();
      const first = vertices.length;
      const at = new Float32Array(count * 3);
      const facing = new Float32Array(count * 3);
      const normal = primitive.getAttribute('NORMAL');
      const v = new Vector3();
      for (let i = 0; i < count; i++) {
        v.fromArray(position.getElement(i, [])).applyMatrix4(world).toArray(at, i * 3);
        vertices.push(v.clone());
        if (normal) v.fromArray(normal.getElement(i, [])).applyMatrix3(tilt).normalize().toArray(facing, i * 3);
      }
      primitive.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(at).setBuffer(buffer));
      if (normal) primitive.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(facing).setBuffer(buffer));
      // The renderer works them out again where a normal map needs them.
      primitive.setAttribute('TANGENT', null);
      for (let i = 0; i < index.getCount(); i++) corners.push(first + index.getScalar(i));
      primitives.push({ primitive, first, count });
    }
  }
  const size = vertices.reduce((most, v) => Math.max(most, v.length()), 0);
  const seen = new Map<string, number>();
  const places: Vector3[] = [];
  const placeOf = Int32Array.from(vertices, (v) => {
    const key = [v.x, v.y, v.z].map((c) => Math.round((c / size) * 20000)).join();
    let p = seen.get(key);
    if (p === undefined) {
      p = places.push(v) - 1;
      seen.set(key, p);
    }
    return p;
  });
  return { primitives, place: placeOf, places, faces: Int32Array.from(corners, (c) => placeOf[c] as number) };
}

/** Which connected piece of the sculpt each place belongs to, and how many places each piece has. */
function pieces(skin: Skin): { readonly of: Int32Array; readonly sizes: number[] } {
  const up = Int32Array.from(skin.places, (_, i) => i);
  const top = (i: number): number => {
    let at = i;
    while (up[at] !== at) {
      up[at] = up[up[at] as number] as number;
      at = up[at] as number;
    }
    return at;
  };
  for (let f = 0; f < skin.faces.length; f += 3) {
    const a = top(skin.faces[f] as number);
    up[top(skin.faces[f + 1] as number)] = a;
    up[top(skin.faces[f + 2] as number)] = top(a);
  }
  const number = new Map<number, number>();
  const sizes: number[] = [];
  const of = Int32Array.from(skin.places, (_, i) => {
    const t = top(i);
    let n = number.get(t);
    if (n === undefined) {
      n = sizes.push(0) - 1;
      number.set(t, n);
    }
    sizes[n] = (sizes[n] as number) + 1;
    return n;
  });
  return { of, sizes };
}

/** How heat flows over the skin: for each place its neighbours and the width of the way to them. */
function flow(skin: Skin): { readonly ways: Map<number, number>[]; readonly area: Float64Array } {
  const ways = skin.places.map(() => new Map<number, number>());
  const area = new Float64Array(skin.places.length);
  const [e1, e2, cross] = [new Vector3(), new Vector3(), new Vector3()];
  for (let f = 0; f < skin.faces.length; f += 3) {
    const corner = [0, 1, 2].map((k) => skin.faces[f + k] as number);
    if (new Set(corner).size < 3) continue;
    for (let k = 0; k < 3; k++) {
      const [here, a, b] = [corner[k], corner[(k + 1) % 3], corner[(k + 2) % 3]] as [number, number, number];
      e1.subVectors(skin.places[a] as Vector3, skin.places[here] as Vector3);
      e2.subVectors(skin.places[b] as Vector3, skin.places[here] as Vector3);
      const double = cross.crossVectors(e1, e2).length();
      area[here] = (area[here] as number) + double / 6;
      // Across the edge opposite this corner; never less than nothing, so that no weight can be negative.
      const width = Math.max(1e-4, e1.dot(e2) / Math.max(double, 1e-12) / 2);
      (ways[a] as Map<number, number>).set(b, ((ways[a] as Map<number, number>).get(b) ?? 0) + width);
      (ways[b] as Map<number, number>).set(a, ((ways[b] as Map<number, number>).get(a) ?? 0) + width);
    }
  }
  return { ways, area };
}

/** How much each place of the skin follows each bone (rows of bones). */
function follow(skin: Skin, bones: readonly Bone[]): Float32Array[] {
  const n = skin.places.length;
  const nearest = new Int32Array(n);
  const hold = new Float64Array(n);
  const { ways, area } = flow(skin);
  const [line, off] = [new Vector3(), new Vector3()];
  skin.places.forEach((p, i) => {
    let best = Infinity;
    bones.forEach((b, k) => {
      for (const c of b.flesh) {
        line.subVectors(c.to, c.from);
        off.subVectors(p, c.from);
        const along = Math.min(1, Math.max(0, off.dot(line) / Math.max(line.lengthSq(), 1e-12)));
        const distance = off.addScaledVector(line, -along).length();
        if (distance / c.radius >= best) continue;
        best = distance / c.radius;
        nearest[i] = k;
        hold[i] = (HOLD / Math.max(distance, 0.25 * c.radius) ** 2) * (area[i] as number);
      }
    });
  });
  const neighbours = ways.map((w) => [...w.keys()]);
  const widths = ways.map((w) => [...w.values()]);
  const diagonal = Float64Array.from(widths, (w, i) => w.reduce((sum, x) => sum + x, 0) + (hold[i] as number) + 1e-12);
  const times = (x: Float64Array, out: Float64Array): void => {
    for (let i = 0; i < n; i++) {
      const [to, wide] = [neighbours[i] as number[], widths[i] as number[]];
      let sum = (diagonal[i] as number) * (x[i] as number);
      for (let k = 0; k < to.length; k++) sum -= (wide[k] as number) * (x[to[k] as number] as number);
      out[i] = sum;
    }
  };
  const dot = (a: Float64Array, b: Float64Array): number => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (a[i] as number) * (b[i] as number);
    return sum;
  };
  return bones.map((_, bone) => {
    // Conjugate gradients, each place weighed by its own diagonal.
    const x = Float64Array.from(nearest, (k) => (k === bone ? 1 : 0));
    const out = new Float64Array(n);
    times(x, out);
    const r = Float64Array.from(out, (v, i) => (nearest[i] === bone ? (hold[i] as number) : 0) - v);
    const z = Float64Array.from(r, (v, i) => v / (diagonal[i] as number));
    const p = z.slice();
    let rz = dot(r, z);
    const enough = rz * 1e-10;
    for (let round = 0; round < 600 && rz > enough && rz > 1e-18; round++) {
      times(p, out);
      const step = rz / dot(p, out);
      for (let i = 0; i < n; i++) {
        x[i] = (x[i] as number) + step * (p[i] as number);
        r[i] = (r[i] as number) - step * (out[i] as number);
        z[i] = (r[i] as number) / (diagonal[i] as number);
      }
      const next = dot(r, z);
      for (let i = 0; i < n; i++) p[i] = (z[i] as number) + (next / rz) * (p[i] as number);
      rz = next;
    }
    return Float32Array.from(x);
  });
}

/** A horn, a nail or an eye goes as one piece with the skin it grows from. */
function harden(skin: Skin, weights: readonly Float32Array[]): number {
  const { of, sizes } = pieces(skin);
  const soft = sizes.map((s) => s >= 0.2 * Math.max(...sizes));
  const softPlaces = [...of.keys()].filter((i) => soft[of[i] as number]);
  const members = sizes.map((): number[] => []);
  of.forEach((piece, i) => {
    if (!soft[piece]) (members[piece] as number[]).push(i);
  });
  for (const piece of members) {
    if (piece.length === 0) continue;
    // The skin it grows from: the places nearest to it.
    const near = softPlaces
      .map((s) => ({ s, d: piece.reduce((least, i) => Math.min(least, (skin.places[i] as Vector3).distanceToSquared(skin.places[s] as Vector3)), Infinity) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12);
    for (const row of weights) {
      const mean = near.reduce((sum, { s }) => sum + (row[s] as number), 0) / near.length;
      for (const i of piece) row[i] = mean;
    }
  }
  return members.filter((m) => m.length > 0).length;
}

/** Puts the skeleton into the document and the sculpt onto it. */
export function giveSkeleton(doc: Document, plan: SkeletonPlan): void {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const bones = bonesOf(plan);
  const skin = settle(doc, plan);
  const weights = follow(skin, bones);
  const hard = harden(skin, weights);

  const nodes: GltfNode[] = bones.map((b) => doc.createNode(b.name));
  const bind = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => {
    const node = nodes[i] as GltfNode;
    const parent = bones[b.parent];
    node.setTranslation(b.at.clone().sub(parent ? parent.at : new Vector3()).toArray());
    if (parent) (nodes[b.parent] as GltfNode).addChild(node);
    new Matrix4().makeTranslation(-b.at.x, -b.at.y, -b.at.z).toArray(bind, i * 16);
  });
  const rig = doc.createSkin('skeleton').setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(bind).setBuffer(buffer)).setSkeleton(nodes[0] as GltfNode);
  for (const node of nodes) rig.addJoint(node);

  const mesh = doc.createMesh('sculpt');
  for (const { primitive, first, count } of skin.primitives) {
    const joints = new Uint8Array(count * 4);
    const shares = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const place = skin.place[first + i] as number;
      let best = weights.map((row, k) => ({ k, w: row[place] as number })).sort((a, b) => b.w - a.w).slice(0, FOLLOWS);
      const most = (best[0] as { w: number }).w;
      best = best.filter(({ w }) => w >= LEAST * most);
      const sum = best.reduce((s, { w }) => s + w, 0);
      let left = 255;
      best.forEach(({ k, w }, slot) => {
        const share = Math.min(left, Math.round((w / sum) * 255));
        joints[i * 4 + slot] = k;
        shares[i * 4 + slot] = share;
        left -= share;
      });
      shares[i * 4] = (shares[i * 4] as number) + left;
    }
    primitive.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(joints).setBuffer(buffer));
    primitive.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(shares).setBuffer(buffer));
    mesh.addPrimitive(primitive);
  }

  // The scene is the skeleton and the sculpt that hangs on it, and nothing of what was there before.
  const old = root.listNodes().filter((node) => !nodes.includes(node));
  const scene = root.listScenes()[0] ?? doc.createScene();
  for (const node of old) node.dispose();
  for (const other of root.listMeshes()) if (other !== mesh) other.dispose();
  scene.addChild(nodes[0] as GltfNode);
  scene.addChild(doc.createNode('sculpt').setMesh(mesh).setSkin(rig));
  for (const accessor of root.listAccessors()) if (accessor.listParents().every((p) => p === root)) accessor.dispose();
  console.log(`skeleton of ${bones.length} joints for ${skin.places.length} places of skin; ${hard} hard pieces go with the skin they grow from`);
}
