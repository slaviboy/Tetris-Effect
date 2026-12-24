import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { attribute, dot, float, instancedBufferAttribute, max, smoothstep, texture, uv, vec3, vec4 } from 'three/tsl';
import { noBloom } from '@prismfall/sdk';
import { as, asSeen, type F, type Sheet, type V2, type V3 } from './sheet';
import { layFigure, REDNESS, type Point, type Tones } from './way';

/**
 * A figure laid on with a brush: the model's own surface, in this world's ink.
 *
 * Dots are how this game draws what lives. Leaves, roofs and a hull are known by their outline,
 * which a few thousand dots cannot hold; painted as the surfaces they are, they stand in the
 * picture like the mountains behind them, and by the same two passes: first black, as opaque as the
 * paint will be, which takes away what lies behind, then the light of whatever is nearest.
 */

/** One material of a model: its triangles, laid as the dots of a figure would be, and its colours. */
export interface BrushPart {
  readonly geometry: BufferGeometry;
  readonly map: Texture | null;
  readonly color: Point;
}

/** The meshes of a model turned upright, set with their foot on the ground and made one high, together. */
export function layParts(root: Object3D, turn: Point): BrushPart[] {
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
  const laid = layFigure(all, turn, true);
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
    if (source.index) geometry.setIndex(Array.from(source.index.array));
    from = to;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    return { geometry, map: uvs ? (material.map ?? null) : null, color: material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1] };
  });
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
  readonly white: F;
  readonly red: F;
}

/** The colours of a part turned into this world's paints: the twin of `paintsFor`. */
function toneNodes(part: BrushPart, t: Tones): { white: F; red: F } {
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
    const n = paint({ home: as<V3>(attribute<'vec3'>('position', 'vec3')), normal: as<V3>(attribute<'vec3'>('normal', 'vec3')), who, ...toneNodes(part, tones) });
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
