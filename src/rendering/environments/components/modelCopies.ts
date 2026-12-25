import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix3,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
  type Material,
  type Node,
  type Object3D,
  type Texture,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cross,
  dot,
  faceDirection,
  float,
  length,
  mix,
  normalGeometry,
  normalize,
  output,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec4,
} from 'three/tsl';
import { noBloom } from '../../shaders/uniforms';
import { floatUniform } from './common';
import { revealMask } from './reveal';

/**
 * One real model standing in great numbers (SDK 1.11): a floor of ferns, a forest, a field of
 * boulders. It is the solid counterpart of `dotCloud`: a level says where the copies stand, how a
 * vertex is bent and what light falls on the surface, and gets one draw call for each material of
 * the model, with nothing to do per frame.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const cast = <T>(node: unknown): T => node as T;

/** The triangles of one material of a model, in the kind's own space: its foot in the origin, upright, `unit` long. */
export interface ModelPart {
  readonly geometry: BufferGeometry;
  readonly source: Material;
}

/** One thing out of a model file, ready to be copied. */
export interface ModelKind {
  readonly parts: readonly ModelPart[];
  /** Its height and its half width at scale 1. */
  readonly height: number;
  readonly radius: number;
  readonly triangles: number;
}

export interface KindOptions {
  /** Only meshes whose own name, material or parent matches this regex. */
  readonly include?: string;
  /**
   * Several plants in one file: where the foot of each one is, in the file's own space (x, z). Every
   * connected piece (a frond, a branch) goes to the foot it comes nearest to, and each foot makes a
   * kind of its own.
   */
  readonly feet?: readonly (readonly [number, number])[];
  /** What a copy of scale 1 measures as 1: the height (default), the width, or the file's own metre. */
  readonly unit?: 'height' | 'width' | 'metre';
  /** `foot` stands it on the ground with its middle in the origin (default); `centre` puts its middle there, for what floats; `keep` leaves the file's own origin. */
  readonly origin?: 'foot' | 'centre' | 'keep';
}

interface Loose {
  readonly source: Material;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array | null;
  readonly color: Float32Array | null;
  readonly index: Uint32Array;
}

/** A mesh's triangles in the space of `root`, with plain numbers (a model file keeps them packed). */
function loosen(root: Object3D, mesh: Mesh): Loose[] {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal') as typeof pos | undefined;
  const tex = g.getAttribute('uv') as typeof pos | undefined;
  const col = g.getAttribute('color') as typeof pos | undefined;
  const to = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const turn = new Matrix3().getNormalMatrix(to);
  const n = pos.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const uvs = tex ? new Float32Array(n * 2) : null;
  const color = col ? new Float32Array(n * 3) : null;
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(to).toArray(position, i * 3);
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(turn).normalize().toArray(normal, i * 3);
    if (uvs && tex) uvs.set([tex.getX(i), tex.getY(i)], i * 2);
    if (color && col) color.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3);
  }
  const index = g.getIndex();
  const all = index ? Uint32Array.from({ length: index.count }, (_, i) => index.getX(i)) : Uint32Array.from({ length: n }, (_, i) => i);
  if (!nor) faceted(position, all, normal);
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (materials.length === 1 || g.groups.length === 0) return [{ source: materials[0] as Material, position, normal, uv: uvs, color, index: all }];
  return g.groups.map((group) => ({ source: materials[group.materialIndex ?? 0] as Material, position, normal, uv: uvs, color, index: all.slice(group.start, group.start + group.count) }));
}

/** Normals out of the triangles themselves, for a file that has none. */
function faceted(position: Float32Array, index: Uint32Array, out: Float32Array): void {
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const corner = [index[t]!, index[t + 1]!, index[t + 2]!] as const;
    a.fromArray(position, corner[0] * 3);
    b.fromArray(position, corner[1] * 3).sub(a);
    c.fromArray(position, corner[2] * 3).sub(a);
    b.cross(c);
    for (const i of corner) {
      out[i * 3] = out[i * 3]! + b.x;
      out[i * 3 + 1] = out[i * 3 + 1]! + b.y;
      out[i * 3 + 2] = out[i * 3 + 2]! + b.z;
    }
  }
  for (let i = 0; i < out.length; i += 3) a.fromArray(out, i).normalize().toArray(out, i);
}

/** For each triangle's first corner: which connected piece it belongs to. Corners in one place count as one. */
export function piecesOf(position: Float32Array, index: Uint32Array): Uint32Array {
  const n = position.length / 3;
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const find = (at: number): number => {
    let a = at;
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]!]!;
      a = parent[a]!;
    }
    return a;
  };
  let size = 0;
  for (let i = 0; i < position.length; i++) size = Math.max(size, Math.abs(position[i]!));
  const fine = 20000 / Math.max(1e-9, size);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(position[i * 3]! * fine)},${Math.round(position[i * 3 + 1]! * fine)},${Math.round(position[i * 3 + 2]! * fine)}`;
    const twin = seen.get(key);
    if (twin === undefined) seen.set(key, i);
    else parent[find(i)] = find(twin);
  }
  for (let t = 0; t + 2 < index.length; t += 3) {
    parent[find(index[t]!)] = find(index[t + 1]!);
    parent[find(index[t + 1]!)] = find(index[t + 2]!);
  }
  return Uint32Array.from({ length: n }, (_, i) => find(i));
}

/** Takes a loaded model apart into the things that are to be copied: one, or one for each of `feet`. */
export function modelKinds(root: Object3D, options: KindOptions = {}): ModelKind[] {
  root.updateWorldMatrix(true, true);
  const wanted = options.include ? new RegExp(options.include, 'i') : null;
  const all: Loose[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const part of loosen(root, o)) {
      const names = [o.name, o.parent?.name ?? '', part.source?.name ?? ''];
      if (!wanted || names.some((name) => wanted.test(name))) all.push(part);
    }
  });
  if (all.length === 0) throw new Error(`modelKinds: nothing in the model matches "${options.include ?? ''}"`);
  const feet = options.feet && options.feet.length > 0 ? options.feet : null;
  // Which kind each corner belongs to.
  const owner = all.map((part) => {
    if (!feet) return null;
    const piece = piecesOf(part.position, part.index);
    const nearest = new Map<number, { far: number; foot: number }>();
    for (let i = 0; i < piece.length; i++) {
      const best = nearest.get(piece[i]!) ?? { far: Infinity, foot: 0 };
      feet.forEach(([x, z], k) => {
        const far = Math.hypot(part.position[i * 3]! - x, part.position[i * 3 + 2]! - z);
        if (far < best.far) Object.assign(best, { far, foot: k });
      });
      nearest.set(piece[i]!, best);
    }
    return Uint32Array.from(piece, (p) => nearest.get(p)!.foot);
  });
  return (feet ?? [null]).map((foot, kind) => {
    const picked = all.map((part, i) => {
      const own = owner[i];
      const index: number[] = [];
      for (let t = 0; t + 2 < part.index.length; t += 3) if (!own || own[part.index[t]!] === kind) index.push(part.index[t]!, part.index[t + 1]!, part.index[t + 2]!);
      return { part, index };
    });
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const v = new Vector3();
    for (const { part, index } of picked)
      for (const i of index) {
        v.fromArray(part.position, i * 3);
        min.min(v);
        max.max(v);
      }
    if (!(max.x >= min.x)) return { parts: [], height: 0, radius: 0, triangles: 0 };
    const origin = new Vector3();
    if (options.origin !== 'keep') origin.set(foot ? foot[0] : (min.x + max.x) / 2, options.origin === 'centre' ? (min.y + max.y) / 2 : min.y, foot ? foot[1] : (min.z + max.z) / 2);
    const tall = Math.max(1e-6, max.y - min.y);
    const wide = Math.max(1e-6, max.x - min.x, max.z - min.z);
    const unit = options.unit === 'metre' ? 1 : options.unit === 'width' ? 1 / wide : 1 / tall;
    let radius = 0;
    let triangles = 0;
    const parts: ModelPart[] = [];
    const bottom = (min.y - origin.y) * unit;
    const height = tall * unit;
    for (const { part, index } of picked)
      for (const i of index) radius = Math.max(radius, Math.hypot(part.position[i * 3]! - origin.x, part.position[i * 3 + 2]! - origin.z) * unit);
    for (const { part, index } of picked) {
      if (index.length === 0) continue;
      // Only the corners that are still used.
      const fresh = new Map<number, number>();
      for (const i of index) if (!fresh.has(i)) fresh.set(i, fresh.size);
      const n = fresh.size;
      const position = new Float32Array(n * 3);
      const normal = new Float32Array(n * 3);
      const shape = new Float32Array(n * 2);
      const uvs = part.uv ? new Float32Array(n * 2) : null;
      const color = part.color && !part.uv ? new Float32Array(n * 3) : null;
      for (const [from, to] of fresh) {
        const x = (part.position[from * 3]! - origin.x) * unit;
        const y = (part.position[from * 3 + 1]! - origin.y) * unit;
        const z = (part.position[from * 3 + 2]! - origin.z) * unit;
        position.set([x, y, z], to * 3);
        normal.set(part.normal.subarray(from * 3, from * 3 + 3), to * 3);
        shape.set([(y - bottom) / height, Math.hypot(x, z) / Math.max(1e-6, radius)], to * 2);
        if (uvs && part.uv) uvs.set(part.uv.subarray(from * 2, from * 2 + 2), to * 2);
        if (color && part.color) color.set(part.color.subarray(from * 3, from * 3 + 3), to * 3);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(position, 3));
      geometry.setAttribute('normal', new BufferAttribute(normal, 3));
      geometry.setAttribute('shape', new BufferAttribute(shape, 2));
      if (uvs) geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
      if (color) geometry.setAttribute('color', new BufferAttribute(color, 3));
      const compact = n > 65535 ? Uint32Array.from(index, (i) => fresh.get(i)!) : Uint16Array.from(index, (i) => fresh.get(i)!);
      geometry.setIndex(new BufferAttribute(compact, 1));
      triangles += index.length / 3;
      parts.push({ geometry, source: part.source });
    }
    return { parts, height, radius, triangles };
  });
}

/** Where a copy stands. */
export interface CopyPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Its size (times the kind's unit). Default 1. */
  readonly scale?: number;
  /** Turn about its own axis (radians). */
  readonly yaw?: number;
  /** The way its axis points (default straight up): the ground's normal for a boulder, a little of it for a tree. */
  readonly up?: readonly [number, number, number];
  /** Any turn at all, instead of `yaw` and `up`: for what tumbles. */
  readonly turn?: Quaternion;
  /** A number of its own, 0..1 (default: drawn from the place). */
  readonly chance?: number;
  /** Four numbers of the level's own, for `position` and `light`. */
  readonly data?: readonly [number, number, number, number];
}

/** What the hooks know of a vertex. In `light` they arrive interpolated over the surface. */
export interface CopyNodes {
  /** Where the vertex is before anything bends it, in the layer's space. */
  readonly home: V3;
  /** The foot of its copy. */
  readonly foot: V3;
  /** The size of its copy. */
  readonly scale: F;
  /** How high up the model it is (0 foot .. 1 top) and how far from its axis (0 .. 1 the widest). */
  readonly rise: F;
  readonly out: F;
  /** The copy's own number (0..1) and the level's four. */
  readonly chance: F;
  readonly data: V4;
}

export interface CopySurface extends CopyNodes {
  /** Where the point is now (world). */
  readonly at: V3;
  /** What the model's own picture shows there (linear RGB). */
  readonly albedo: V3;
  /** The way the surface faces (world, unit); a leaf's face is the one the viewer sees. */
  readonly normal: V3;
}

export interface CopiesOptions {
  /** Where a vertex is now, in the layer's space: wind, steps, a current. Default `home`. */
  readonly position?: (copy: CopyNodes) => V3;
  /**
   * The surface's final light (linear RGB), for a world that has a light of its own. Without it the
   * copies are lit by the world's lights, with `paint` for their colour and `air` for what lies
   * between them and the viewer.
   */
  readonly light?: (copy: CopySurface) => V3;
  readonly paint?: (copy: CopySurface) => V3;
  readonly air?: (copy: CopySurface, lit: V3) => V3;
  /** Share of a leaf's picture from which it is there (0..1). Default the model's own, or 0.4. */
  readonly cutout?: number;
  /** How far from the viewer a leaf's picture has lost its fine edge, and is drawn a little fuller so that a far meadow does not thin out (units). */
  readonly fuller?: readonly [number, number];
  readonly roughness?: number;
  /** Both sides of the triangles: leaves (default: as the model says). */
  readonly twoSided?: boolean;
  readonly renderOrder?: number;
  /** How far the crossfade between worlds reaches (units). */
  readonly reach?: number;
  readonly name?: string;
}

/** The copies of one kind, for a level that moves them about while it runs: a country that is carried past. */
export interface CopyStand {
  /** How many there can be. */
  readonly room: number;
  /** Puts copy `i` on a place. */
  set(i: number, place: CopyPlace): void;
  /** Takes copy `from` over the place of copy `to`: closes the gap of one that has gone. */
  move(from: number, to: number): void;
  /** Draws the first `count` of them. */
  show(count: number): void;
}

export interface ModelCopies {
  readonly object: Group;
  readonly count: number;
  readonly triangles: number;
  /** One for each that was given, in the same order. */
  readonly stands: readonly CopyStand[];
  setPresence(presence: number): void;
  dispose(): void;
}

const UP = new Vector3(0, 1, 0);
const NOUGHTS = [0, 0, 0, 0] as const;

/** A copy's turn and size in four numbers: a quaternion whose length is the root of the size. */
export function packTurn(place: CopyPlace, out: Quaternion = new Quaternion()): Quaternion {
  if (place.turn) out.copy(place.turn);
  else {
    out.setFromAxisAngle(UP, place.yaw ?? 0);
    if (place.up) out.premultiply(new Quaternion().setFromUnitVectors(UP, new Vector3(...place.up).normalize()));
  }
  const s = Math.sqrt(Math.max(1e-9, place.scale ?? 1));
  return out.set(out.x * s, out.y * s, out.z * s, out.w * s);
}

/** Turns `v` by such a quaternion, and sizes it (the shader's own; `packTurn`'s test holds a twin against three.js). */
export function turned(q: V4, v: V3): V3 {
  const u = q.xyz;
  const w = q.w;
  return cast<V3>(v.mul(w.mul(w).sub(dot(u, u))).add(u.mul(dot(u, v).mul(2))).add(cross(u, v).mul(w.mul(2))));
}

/** A number of a place's own that stays the same however many others there are. */
const chanceAt = (p: CopyPlace): number => {
  const s = Math.sin(p.x * 12.9898 + p.z * 78.233 + p.y * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

function copyMaterial(source: Material, geometry: BufferGeometry, o: CopiesOptions, presence: F): Material {
  const from = source as Material & { map?: Texture | null; color?: Color; roughness?: number; metalness?: number; alphaTest: number };
  const foot4 = cast<V4>(attribute<'vec4'>('copyFoot', 'vec4'));
  const turn = cast<V4>(attribute<'vec4'>('copyTurn', 'vec4'));
  const shape = cast<V2>(attribute<'vec2'>('shape', 'vec2'));
  const nodes: CopyNodes = {
    home: cast<V3>(foot4.xyz.add(turned(turn, cast<V3>(positionGeometry)))),
    foot: cast<V3>(foot4.xyz),
    scale: cast<F>(dot(turn, turn)),
    rise: cast<F>(shape.x),
    out: cast<F>(shape.y),
    chance: cast<F>(foot4.w),
    data: cast<V4>(attribute<'vec4'>('copyData', 'vec4')),
  };
  const lit = !o.light;
  const m = lit ? new MeshStandardNodeMaterial() : new MeshBasicNodeMaterial();
  m.name = source.name;
  m.positionNode = o.position ? o.position(nodes) : nodes.home;

  const twoSided = o.twoSided ?? source.side === DoubleSide;
  m.side = twoSided ? DoubleSide : FrontSide;
  const facing = varying(normalize(turned(turn, cast<V3>(normalGeometry))));
  const normal = cast<V3>(twoSided ? normalize(facing).mul(faceDirection) : normalize(facing));
  const picture = from.map && geometry.getAttribute('uv') ? texture(from.map, uv()) : null;
  const own = cast<V3>(uniform((from.color ?? new Color(1, 1, 1)).clone()));
  const painted = geometry.getAttribute('color') ? cast<V3>(own.mul(attribute<'vec3'>('color', 'vec3'))) : own;
  const surface: CopySurface = {
    home: cast<V3>(varying(nodes.home)),
    foot: cast<V3>(varying(nodes.foot)),
    scale: cast<F>(varying(nodes.scale)),
    rise: nodes.rise,
    out: nodes.out,
    chance: cast<F>(varying(nodes.chance)),
    data: cast<V4>(varying(nodes.data)),
    at: cast<V3>(positionWorld),
    albedo: picture ? cast<V3>(picture.rgb.mul(painted)) : painted,
    normal,
  };
  const leafy = picture !== null && (source.transparent || source.alphaTest > 0 || o.cutout !== undefined);
  const cut = o.cutout ?? (source.alphaTest > 0 ? source.alphaTest : 0.4);
  let alpha = cast<F>(float(1));
  if (leafy && picture) {
    // A leaf's picture gets smaller and paler with distance: what counts as leaf there is more of it.
    const [near, far] = o.fuller ?? [60, 220];
    const share = mix(float(cut), float(cut * 0.4), smoothstep(near, far, length(positionWorld.sub(cameraPosition))));
    alpha = cast<F>(smoothstep(share.sub(1e-3), share, picture.a));
  }
  m.opacityNode = alpha.mul(revealMask(presence, o.reach ?? 1400));
  m.alphaTest = 0.5;
  if (o.light) {
    m.colorNode = vec4(o.light(surface), 1);
    m.fog = false;
  } else {
    const standard = m as MeshStandardNodeMaterial;
    standard.colorNode = vec4(o.paint ? o.paint(surface) : surface.albedo, 1);
    standard.normalNode = transformNormalToView(normal);
    standard.roughness = o.roughness ?? Math.max(0.6, from.roughness ?? 0.9);
    standard.metalness = 0;
    if (o.air) {
      standard.outputNode = vec4(o.air(surface, cast<V3>(output.rgb)), output.a);
      standard.fog = false;
    }
  }
  noBloom(m);
  return m;
}

/** What is to be copied, and where; `room` leaves space for more, to be placed later through `stands`. */
export interface CopySet {
  readonly kind: ModelKind;
  readonly places: readonly CopyPlace[];
  readonly room?: number;
}

/** Puts copies of the given kinds where they are to stand. Those nearest to the viewer should come first in each list. */
export function modelCopies(sets: readonly CopySet[], options: CopiesOptions = {}): ModelCopies {
  const presence = floatUniform(1);
  const group = new Group();
  group.name = options.name ?? 'copies';
  const materials = new Map<string, Material>();
  const geometries: BufferGeometry[] = [];
  let count = 0;
  let triangles = 0;
  const q = new Quaternion();
  const stands: CopyStand[] = [];
  for (const { kind, places, room: wanted = 0 } of sets) {
    const room = Math.max(wanted, places.length);
    const foot = new Float32Array(room * 4);
    const turn = new Float32Array(room * 4);
    const data = new Float32Array(room * 4);
    const put = (i: number, p: CopyPlace): void => {
      foot.set([p.x, p.y, p.z, p.chance ?? chanceAt(p)], i * 4);
      packTurn(p, q).toArray(turn, i * 4);
      data.set(p.data ?? NOUGHTS, i * 4);
    };
    places.forEach((p, i) => put(i, p));
    const all = [foot, turn, data].map((values) => new InstancedBufferAttribute(values, 4)) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    const [feet, turns, own] = all;
    const drawn: InstancedBufferGeometry[] = [];
    const meshes: Mesh[] = [];
    if (wanted > 0) for (const a of all) a.setUsage(DynamicDrawUsage);
    const changed = (): void => {
      for (const a of all) a.needsUpdate = true;
    };
    stands.push({
      room,
      set(i, place) {
        put(i, place);
        changed();
      },
      move(from, to) {
        for (const values of [foot, turn, data]) values.copyWithin(to * 4, from * 4, from * 4 + 4);
        changed();
      },
      show(many) {
        for (const g of drawn) g.instanceCount = Math.min(room, many);
        for (const mesh of meshes) mesh.visible = many > 0;
      },
    });
    if (room === 0) continue;
    for (const part of kind.parts) {
      const g = new InstancedBufferGeometry();
      for (const name of ['position', 'normal', 'shape', 'uv', 'color'] as const) {
        const given = part.geometry.getAttribute(name);
        if (given) g.setAttribute(name, given);
      }
      g.setIndex(part.geometry.getIndex());
      g.setAttribute('copyFoot', feet);
      g.setAttribute('copyTurn', turns);
      g.setAttribute('copyData', own);
      g.instanceCount = places.length;
      // One material for each of the model's own, and for each way its triangles are painted.
      const key = `${part.source.uuid}:${part.geometry.getAttribute('uv') ? 'uv' : ''}:${part.geometry.getAttribute('color') ? 'color' : ''}`;
      let material = materials.get(key);
      if (!material) {
        material = copyMaterial(part.source, part.geometry, options, cast<F>(presence));
        materials.set(key, material);
      }
      const mesh = new Mesh(g, material);
      mesh.name = `${group.name}:${part.source.name}`;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = places.length > 0;
      if (options.renderOrder !== undefined) mesh.renderOrder = options.renderOrder;
      group.add(mesh);
      geometries.push(g);
      drawn.push(g);
      meshes.push(mesh);
    }
    count += places.length;
    triangles += kind.triangles * places.length;
  }
  return {
    object: group,
    count,
    triangles,
    stands,
    setPresence(v) {
      presence.value = v;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials.values()) m.dispose();
    },
  };
}

/** Kinds hold geometry of their own: let it go together with the model it came from. */
export function disposeKinds(kinds: readonly ModelKind[]): void {
  for (const kind of kinds) for (const part of kind.parts) part.geometry.dispose();
}
