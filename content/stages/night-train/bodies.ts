import { BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix3, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type Material, type Object3D, type Texture } from 'three/webgpu';
import { cameraPosition, dot, exp, float, length, mix, normalize, pow, screenCoordinate, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { clearFront, noBloom } from '@prismfall/sdk';
import { as, asMeant, asShown, calm, type F, type Line, type V3 } from './shared';

/**
 * What stands in this country is drawn in dots, as the country is; and as the hills have their dark
 * ground under the dots, an engine, a church or a tree has its own surface under them. It hides the
 * land behind, so a thing is one shape; the moon lights it, the dots on it draw it.
 */

/** All of a model that has one material, as one piece. */
export interface Surface {
  readonly geometry: BufferGeometry;
  readonly map: Texture | null;
  readonly color: Color;
  /** Its picture says where there is nothing: the twigs of a tree on a pane. */
  readonly cut: boolean;
}

/** The surfaces of a model, one for each of its materials, in the measure of its dots: one unit tall over the middle of its foot. */
export function unitSurfaces(root: Object3D, { middle, k }: { middle: readonly number[]; k: number }, include?: string): Surface[] {
  const wanted = include ? new RegExp(include) : null;
  root.updateWorldMatrix(true, true);
  const toUnit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-middle[0]!, -middle[1]!, -middle[2]!)).multiply(root.matrixWorld.clone().invert());
  const pieces = new Map<Material, { meshes: Mesh[]; corners: number; indices: number }>();
  root.traverse((o) => {
    if (!(o instanceof Mesh) || (wanted && !wanted.test(o.name))) return;
    const material = (Array.isArray(o.material) ? o.material[0] : o.material) as Material;
    const piece = pieces.get(material) ?? { meshes: [], corners: 0, indices: 0 };
    const g = o.geometry as BufferGeometry;
    piece.meshes.push(o as Mesh);
    piece.corners += g.getAttribute('position').count;
    piece.indices += g.index?.count ?? g.getAttribute('position').count;
    pieces.set(material, piece);
  });
  const v = new Vector3();
  return [...pieces].map(([material, piece]) => {
    const positions = new Float32Array(piece.corners * 3);
    const normals = new Float32Array(piece.corners * 3);
    const uvs = new Float32Array(piece.corners * 2);
    const index = new Uint32Array(piece.indices);
    let [corner, at] = [0, 0];
    for (const mesh of piece.meshes) {
      const g = mesh.geometry as BufferGeometry;
      const [position, normal, places] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
      const toHere = toUnit.clone().multiply(mesh.matrixWorld);
      const turned = new Matrix3().getNormalMatrix(toHere);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(toHere).toArray(positions, (corner + i) * 3);
        if (normal) v.fromBufferAttribute(normal, i).applyMatrix3(turned).normalize().toArray(normals, (corner + i) * 3);
        if (places) uvs.set([places.getX(i), places.getY(i)], (corner + i) * 2);
      }
      const count = g.index?.count ?? position.count;
      for (let i = 0; i < count; i++) index[at++] = corner + (g.index?.getX(i) ?? i);
      corner += position.count;
    }
    const m = material as Material & { map?: Texture | null; color?: Color };
    return { geometry: solidOf(positions, normals, uvs, index), map: m.map ?? null, color: m.color?.clone() ?? new Color(1, 1, 1), cut: material.transparent || material.alphaTest > 0 };
  });
}

function solidOf(positions: Float32Array, normals: Float32Array, uvs: Float32Array, index: Uint32Array): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  g.setAttribute('uv', new BufferAttribute(uvs, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** The outline of a coach seen from its end, from the sill round the roof to the other sill: across the line, height over the rails. */
export const COACH_OUTLINE = [[1.45, 0.95], [1.45, 3.3], [1.28, 3.72], [0.75, 4.02], [0, 4.14], [-0.75, 4.02], [-1.28, 3.72], [-1.45, 3.3], [-1.45, 0.95]] as const;
/** Its wheels: a dark block at either end, from and to along the coach. */
const BOGIES = [[2.3, 5.5], [17.7, 20.9]] as const;

/** The dark of a coach between and around its lit windows: `length` long, its head at 0. No more than its outline can ever be seen of it. */
export function coachBody(length: number): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const quad = (corners: readonly (readonly [number, number, number])[], n: readonly (readonly [number, number, number])[]): void => {
    const o = positions.length / 3;
    corners.forEach((c, i) => (positions.push(...c), normals.push(...n[i % n.length]!)));
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const last = COACH_OUTLINE.length - 1;
  /** Which way the outline looks at a corner: between its two neighbours, so that the roof is round. */
  const away = (i: number): readonly [number, number, number] => {
    const [a, b] = [COACH_OUTLINE[Math.max(0, i - 1)]!, COACH_OUTLINE[Math.min(last, i + 1)]!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [0, -(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  };
  for (let i = 0; i < last; i++) {
    const [[z0, y0], [z1, y1]] = [COACH_OUTLINE[i]!, COACH_OUTLINE[i + 1]!];
    quad([[0, y0, z0], [length, y0, z0], [length, y1, z1], [0, y1, z1]], [away(i), away(i), away(i + 1), away(i + 1)]);
  }
  for (const [x, look] of [[0, -1], [length, 1]] as const) {
    // Its ends, in strips from side to side.
    for (let i = 0; i < last / 2; i++) {
      const [[z0, y0], [z1, y1]] = [COACH_OUTLINE[i]!, COACH_OUTLINE[i + 1]!];
      quad([[x, y0, z0], [x, y1, z1], [x, y1, -z1], [x, y0, -z0]], [[look, 0, 0]]);
    }
  }
  for (const [a, b] of BOGIES) quad([[a, 0, 1.1], [b, 0, 1.1], [b, 1, 1.1], [a, 1, 1.1]], [[0, 0, 1]]);
  return solidOf(Float32Array.from(positions), Float32Array.from(normals), new Float32Array((positions.length / 3) * 2), Uint32Array.from(index));
}

/** How quickly a body sinks into the air: as the land does (its `haze`). */
export const AIR = 0.00155;

export interface BodyLook {
  /** Where a corner is, and which way the surface looks there. */
  readonly at: V3;
  readonly normal: V3;
  /** Its own colour, how much of it there is (0 = it lies under snow), and where its picture is cut out. */
  readonly own: V3;
  readonly share: number;
  readonly cut?: F | null;
  /** Its light, and the light along the edges the moon reaches. */
  readonly solid: number;
  readonly edge: number;
  /** How quickly it sinks into the air (`AIR` unless it says otherwise). */
  readonly air?: number;
  /** What is left of it behind the board; 1 = here, 0 = between worlds. */
  readonly calm: number;
  readonly presence: F;
}

/** Lit as the ground is, sunk into the same air, and dissolving between worlds in the same grain. */
export function bodyMaterial(line: Line, look: BodyLook): MeshBasicNodeMaterial {
  const { u } = line;
  const at = varying(look.at) as unknown as V3;
  const turned = normalize(varying(look.normal) as unknown as V3);
  const eye = normalize(cameraPosition.sub(at));
  // Panes and boughs have two sides, and both are lit from where they look.
  const n = as<V3>(turned.mul(mix(float(-1), float(1), step(0, dot(turned, eye)))));
  const lit = pow(dot(n, u.lamp).add(0.22).div(1.22).clamp(0, 1), 1.35);
  const snow = u.color.land.mul(lit.mul(1.5).add(0.35));
  const surface = look.own.mul(u.color.shade.mul(0.2).add(u.color.snow.mul(lit).mul(0.42)));
  // The moon stands behind the country: roofs, boilers and boughs are bright where they turn away from us towards the sky.
  const rim = u.color.snow.mul(pow(float(1).sub(dot(n, eye).abs()), 3)).mul(smoothstep(-0.1, 0.7, n.y)).mul(look.edge * 0.3);
  const distance = length(at.sub(cameraPosition));
  const thin = distance.mul(look.air ?? AIR);
  const clear = exp(thin.mul(thin).negate());
  const hazy = mix(u.color.haze, mix(snow, surface, look.share).add(rim).mul(look.solid), clear);
  const shown = as<V3>(hazy.mul(calm(at, as<F>(float((look.calm + 1) / 2)))).mul(clearFront(at).mul(0.35).add(1)));
  const material = new MeshBasicNodeMaterial();
  material.positionNode = look.at;
  material.colorNode = vec4(asMeant(asShown(line, shown)), 1);
  const grain = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract();
  const there = step(grain, look.presence.mul(1.01));
  material.opacityNode = look.cut ? there.mul(look.cut) : there;
  material.alphaTest = 0.5;
  material.side = DoubleSide;
  material.fog = false;
  noBloom(material);
  return material;
}

/** `count` of them, each put in its place by the material's own position. */
export function bodyMesh(geometry: BufferGeometry, material: MeshBasicNodeMaterial, count: number, name: string): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.count = count;
  mesh.frustumCulled = false;
  mesh.name = `night-train:body:${name}`;
  return mesh;
}

/** A little behind a point, seen from the eye: the dots of a surface are not cut by the surface they lie on. */
export const behind = (at: V3, by: number): V3 => as<V3>(at.add(normalize(at.sub(cameraPosition)).mul(by)));
/** A plain colour of a material, for the shaders. */
export const plain = (c: Color): V3 => as<V3>(vec3(c.r, c.g, c.b));
