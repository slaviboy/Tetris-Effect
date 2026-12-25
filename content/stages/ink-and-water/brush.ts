import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { attribute, dot, float, instancedBufferAttribute, max, smoothstep, texture, uv, vec3, vec4 } from 'three/tsl';
import { noBloom } from '@prismfall/sdk';
import { as, asSeen, type F, type Sheet, type V2, type V3 } from './sheet';
import { layFigure, PLAIN, REDNESS, type Point, type Tones } from './way';
import { layOut } from './crane';

/**
 * A figure laid on with a brush: the model's own surface, in this world's ink.
 *
 * Leaves, roofs and a hull are known by their outline, which a few thousand dots cannot hold;
 * painted as the surfaces they are, they stand in the picture like the mountains behind them, and by
 * the same two passes: first black, as opaque as the paint will be, which takes away what lies
 * behind, then the light of whatever is nearest. What lives (the fish, the dragon, the cranes) is
 * laid on in the same way while the player has objects drawn as 3D models, and in dots otherwise.
 */

/** One material of a model: its triangles, laid as the dots of a figure would be, and its colours. */
export interface BrushPart {
  readonly geometry: BufferGeometry;
  readonly map: Texture | null;
  readonly color: Point;
  /** Its paints are its own (a sculpt without a skin): how white and how red each corner is, in `paints`. */
  readonly carved?: boolean;
}

/** All corners of a model's meshes in one list, in the space of its root. */
function corners(root: Object3D): { meshes: Mesh[]; sizes: number[]; all: { count: number; positions: Float32Array; normals: Float32Array; colors: Float32Array } } {
  root.updateWorldMatrix(true, true);
  const home = root.matrixWorld.clone().invert();
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && (o.geometry as BufferGeometry).getAttribute('position')) meshes.push(o);
  });
  const sizes = meshes.map((m) => (m.geometry as BufferGeometry).getAttribute('position').count);
  const count = sizes.reduce((a, b) => a + b, 0);
  const all = { count, positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), colors: new Float32Array(count * 3) };
  const place = new Matrix4();
  const p = new Vector3();
  const q = new Vector3();
  let at = 0;
  for (const mesh of meshes) {
    const { position, normal } = (mesh.geometry as BufferGeometry).attributes;
    place.multiplyMatrices(home, mesh.matrixWorld);
    for (let i = 0; i < position!.count; i++, at++) {
      p.fromBufferAttribute(position!, i);
      // As the difference of two moved points: right for turns and even scales, which is all a file's nodes hold.
      if (normal) q.fromBufferAttribute(normal, i).multiplyScalar(1e-3).add(p).applyMatrix4(place);
      p.applyMatrix4(place);
      if (normal) q.sub(p).normalize();
      else q.set(0, 1, 0);
      p.toArray(all.positions, at * 3);
      q.toArray(all.normals, at * 3);
    }
  }
  return { meshes, sizes, all };
}

/** What becomes of the corners: where they are laid, and up to three numbers of their own. */
interface LaidCorners {
  readonly place: Float32Array;
  readonly normal: Float32Array;
  readonly along: Float32Array;
  readonly white?: Float32Array;
  readonly red?: Float32Array;
}

/** The meshes again, with their corners where they were laid. `along` goes with each corner; `paints` only if the figure is `carved`. */
function partsOf(meshes: readonly Mesh[], sizes: readonly number[], laid: LaidCorners, carved: boolean): BrushPart[] {
  let from = 0;
  return meshes.map((mesh, m) => {
    const source = mesh.geometry as BufferGeometry;
    const to = from + sizes[m]!;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(laid.place.slice(from * 3, to * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(laid.normal.slice(from * 3, to * 3), 3));
    const uvs = source.getAttribute('uv');
    const flat = new Float32Array(sizes[m]! * 2);
    for (let i = 0; uvs && i < uvs.count; i++) flat.set([uvs.getX(i), uvs.getY(i)], i * 2);
    geometry.setAttribute('uv', new BufferAttribute(flat, 2));
    geometry.setAttribute('along', new BufferAttribute(laid.along.slice(from, to), 1));
    if (carved && laid.white && laid.red) {
      const paints = new Float32Array(sizes[m]! * 2);
      for (let i = from; i < to; i++) paints.set([laid.white[i]!, laid.red[i]!], (i - from) * 2);
      geometry.setAttribute('paints', new BufferAttribute(paints, 2));
    }
    if (source.index) geometry.setIndex(Array.from(source.index.array));
    from = to;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    return { geometry, map: uvs ? (material.map ?? null) : null, color: material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1], carved };
  });
}

/** The meshes of a model turned upright, set with their foot on the ground and made one high, together; or, for one that goes a way, centred on its spine and one long. */
export function layParts(root: Object3D, turn: Point, stands = true, tones: Tones = PLAIN): BrushPart[] {
  const { meshes, sizes, all } = corners(root);
  return partsOf(meshes, sizes, layFigure(all, turn, stands, tones), tones.carve !== undefined);
}

/** A crane's surface laid straight for flight (`layOut`); each corner's `along` is the wing it belongs to: 1 left, -1 right, 0 the body. */
export function layCrane(root: Object3D): BrushPart[] {
  const { meshes, sizes, all } = corners(root);
  const laid = layOut(all);
  return partsOf(meshes, sizes, { place: laid.place, normal: laid.normal, along: laid.wing }, false);
}

/** What the figure says of a place on its surface: where it is, and the paint there. */
export interface BrushPaint {
  /** Where a corner of a triangle is (vertex stage). */
  readonly position: V3;
  /** The paint between the corners. */
  readonly cover: F;
  readonly color: V3;
}
/** A place on the surface, as the figure is asked about it. */
export interface BrushDot {
  readonly home: V3;
  readonly normal: V3;
  /** Which of the figures it belongs to, and 1 for its likeness in the lake. */
  readonly who: V2;
  /** How far from its head it is (0..1), if it goes a way; the wing it is on, for a crane. */
  readonly along: F;
  readonly white: F;
  readonly red: F;
}

/** The colours of a part turned into this world's paints: the twin of `paintsFor`. */
function toneNodes(part: BrushPart, t: Tones): { white: F; red: F } {
  if (part.carved) {
    const own = as<V2>(attribute<'vec2'>('paints', 'vec2'));
    return { white: as<F>(own.x), red: as<F>(own.y) };
  }
  const c = as<V3>(part.map ? texture(part.map, uv()).rgb.mul(vec3(...part.color)) : vec3(...part.color));
  const red = as<F>(smoothstep(REDNESS[0], REDNESS[1], c.x.sub(max(c.y, c.z)).div(max(c.x, 1e-4))).mul(t.red));
  return { white: as<F>(smoothstep(t.levels[0], t.levels[1], dot(c, vec3(0.2126, 0.7152, 0.0722))).mul(float(1).sub(red))), red };
}

export interface Brushed {
  readonly meshes: Mesh[];
  dispose(): void;
}

/** `figures` of them in one draw call a pass and material, each with its likeness in the lake if it has one. */
export function brushFigures(s: Sheet, parts: readonly BrushPart[], figures: number, mirrored: boolean, tones: Tones, paint: (d: BrushDot) => BrushPaint, renderOrder: number): Brushed {
  const each = mirrored ? 2 : 1;
  const names = new Float32Array(Math.max(1, figures * each) * 2);
  for (let i = 0; i < figures * each; i++) names.set([Math.floor(i / each), i % each], i * 2);
  const who = as<V2>(instancedBufferAttribute<'vec2'>(new InstancedBufferAttribute(names, 2), 'vec2'));
  const materials: MeshBasicNodeMaterial[] = [];
  const meshes = parts.flatMap((part) => {
    const n = paint({ home: as<V3>(attribute<'vec3'>('position', 'vec3')), normal: as<V3>(attribute<'vec3'>('normal', 'vec3')), who, along: as<F>(attribute<'float'>('along', 'float')), ...toneNodes(part, tones) });
    const cover = as<F>(n.cover.mul(s.u.presence));
    const black = noBloom(new MeshBasicNodeMaterial());
    black.colorNode = vec4(0, 0, 0, cover);
    black.transparent = true;
    black.alphaTest = 0.02;
    // The light is laid on the same surface: the black steps back a hair for it, and no further on a
    // steep one, or the light of the rafters behind a rafter would come on top of its own.
    black.polygonOffset = true;
    black.polygonOffsetFactor = 0;
    black.polygonOffsetUnits = 1;
    const light = noBloom(new MeshBasicNodeMaterial());
    light.colorNode = vec4(asSeen(as<V3>(n.color.mul(cover))), 1);
    light.blending = AdditiveBlending;
    light.transparent = true;
    light.depthWrite = false;
    return [black, light].map((material, pass) => {
      material.positionNode = n.position;
      material.fog = false;
      material.side = DoubleSide;
      materials.push(material);
      const mesh = new Mesh(part.geometry, material);
      mesh.count = figures * each;
      mesh.name = pass === 0 ? 'ink:behind-figure' : 'ink:brushed';
      mesh.renderOrder = renderOrder + pass * 0.5;
      mesh.frustumCulled = false;
      return mesh;
    });
  });
  return {
    meshes,
    dispose() {
      for (const part of parts) part.geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
