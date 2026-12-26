import { FrontSide, Matrix4, Mesh, MeshBasicNodeMaterial, NoColorSpace, Quaternion, SRGBColorSpace, Vector3, type Material, type Object3D, type Texture } from 'three/webgpu';
import { fract, length, mix, mrt, normalGeometry, normalize, positionGeometry, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, noBloom, revealMask } from '@prismfall/sdk';
import { f, v3, v4, type F, type U1, type V3 } from './air';
import { CAMERA, EYE, HEADING, METRE, STROKE } from './place';

/** The hall and its machines as scripts/build-forge.ts has written them: in one file, all in the hall's own space. */
export const FILE = 'models/forge.glb';

/** The hall in the world. */
export const HALL = new Matrix4()
  .compose(new Vector3(...CAMERA), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), HEADING), new Vector3().setScalar(METRE))
  .multiply(new Matrix4().makeTranslation(-EYE[0], -EYE[1], -EYE[2]));

/** What a shader knows of a machine's surface. */
export interface Skin {
  /** Its own picture there (linear). */
  readonly albedo: V3;
  /** Where it is in the hall (metres), which way its body faces there, and the same with its fine relief. */
  readonly at: V3;
  readonly flat: V3;
  readonly fine: V3 | undefined;
}
export interface Shade {
  /** Its light, with the smoke before it. */
  readonly color: V3;
  /** What of it blooms. */
  readonly bloom?: V3;
}

/** A part of the file: its mesh, and how much light the numbers at its corners stand for. */
export interface Part {
  readonly source: Mesh;
  readonly full: readonly number[];
}

export function partOf(root: Object3D, name: string): Part {
  let found: Mesh | null = null;
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if ((o as Mesh).isMesh && (o.name === name || o.parent?.name === name)) found = o as Mesh;
  });
  const source = found as Mesh | null;
  if (!source) throw new Error(`forge.glb has no "${name}"`);
  const full = (source.userData.full ?? source.parent?.userData.full ?? source.geometry.userData.full) as readonly number[] | undefined;
  return { source, full: full ?? [] };
}

export interface DressOptions {
  /** In dots instead of as a closed surface (the setting "Animals and objects"): so many to a metre. */
  readonly dots?: number | undefined;
  /** The ram: how high it is lifted, 0..1. */
  readonly lift?: U1;
  /** Another place for the same thing: a corner of the file (metres of the hall) goes where this puts it. */
  readonly moved?: Matrix4;
}

/** What has to be added to a corner in its own packed numbers, so that it stands so many metres higher in the hall. */
export function raised(own: Matrix4, by: number): readonly [number, number, number] {
  const back = own.clone().invert();
  const [from, to] = [new Vector3().applyMatrix4(back), new Vector3(0, by, 0).applyMatrix4(back)];
  return to.sub(from).toArray();
}

/** A part of the file as a mesh of the world, shown in the forge's own light. `presence` fades it in and out with the world. */
export function dressed({ source }: Part, presence: F, shade: (s: Skin) => Shade, o: DressOptions = {}): Mesh & { material: MeshBasicNodeMaterial } {
  const old = source.material as Material & { map?: Texture | null; normalMap?: Texture | null };
  const m = new MeshBasicNodeMaterial();
  m.name = old.name;
  if (old.map) old.map.colorSpace = SRGBColorSpace;
  if (old.normalMap) old.normalMap.colorSpace = NoColorSpace;
  const albedo = old.map ? v3(v4(texture(old.map, uv())).rgb) : v3(vec3(0.5));
  // The file keeps its corners packed: this unpacks them.
  const own = o.moved ? o.moved.clone().multiply(source.matrixWorld) : source.matrixWorld.clone();
  const e = own.elements;
  const row = (r: number, w: number): F => f(positionGeometry.x.mul(e[r]!).add(positionGeometry.y.mul(e[r + 4]!)).add(positionGeometry.z.mul(e[r + 8]!)).add(w * e[r + 12]!));
  let at = v3(vec3(row(0, 1), row(1, 1), row(2, 1)));
  if (o.lift) {
    at = v3(at.add(vec3(0, o.lift.mul(STROKE), 0)));
    m.positionNode = positionGeometry.add(vec3(...raised(own, STROKE)).mul(o.lift));
  }
  const still = varying(v3(vec3(row(0, 1), row(1, 1), row(2, 1))));
  const flat = v3(normalize(varying(v3(normalGeometry))));
  const fine = old.normalMap ? v3(normalize(v4(texture(old.normalMap, uv())).rgb.mul(2).sub(1))) : undefined;
  const s = shade({ albedo, at: v3(varying(at)), flat, fine });
  let alpha = f(revealMask(presence, 340));
  if (o.dots !== undefined) alpha = f(alpha.mul(dotted(v3(still), flat, o.dots)));
  m.side = FrontSide;
  m.opacityNode = alpha;
  m.alphaTest = 0.5;
  m.colorNode = vec4(asShown(s.color, 1.08), 1);
  m.fog = false;
  // It knows the hour already: without this the game's own night would be laid over it once more.
  m.userData.ownNight = true;
  if (s.bloom) m.mrtNode = mrt({ emissive: vec4(s.bloom.mul(presence), 1) });
  else noBloom(m);
  const mesh = new Mesh(source.geometry, m);
  mesh.name = source.name;
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(HALL).multiply(own);
  mesh.frustumCulled = false;
  return mesh as Mesh & { material: MeshBasicNodeMaterial };
}

/** 1 inside a dot, 0 between them: dots that sit on the surface of a machine and move with it. */
function dotted(at: V3, facing: V3, many: number): F {
  const p = v3(at.mul(many));
  const n = v3(facing.abs());
  // Looked at from the side the surface faces most.
  const flat = vec2(mix(p.x, p.z, smoothstep(0.49, 0.51, n.x)), mix(p.y, p.z, smoothstep(0.7, 0.72, n.y)));
  return f(smoothstep(0.49, 0.42, length(fract(flat).sub(0.5))));
}
