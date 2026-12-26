import { BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { attribute, dot, float, max, mix, modelWorldMatrix, normalLocal, normalize, positionWorld, pow, reflect, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, noBloom, type EnvironmentContext } from '@prismfall/sdk';
import { CASTERS, EDGE, calm, f, lampOn, nearAir, nightDir, seenAt, sunDir, sunOver, v3, v4, type F, type Mars, type Stand, type U1 } from './air';
import { METRE, inWorld } from './place';

/** A machine of the level (`scripts/build-mars.ts rover|copter`): its parts by their names, each turning about its own joint. */
export interface Craft {
  readonly root: Group;
  readonly part: (name: string) => Group;
  /** Meshes that are seen, for what comes and goes. */
  readonly meshes: readonly Mesh[];
  dispose(): void;
}

export interface CraftOptions {
  readonly dust: U1;
  readonly brightness: { readonly value: number };
  readonly presence: { readonly value: number };
  /** Share of its light it keeps near the board. */
  readonly calm: number;
}

/** Numbers written small in the file, read as they are meant: no graphics card takes single bytes. */
function wide(from: BufferGeometry): BufferGeometry {
  const own = from.clone();
  for (const [key, a] of Object.entries(from.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
    own.setAttribute(key, new BufferAttribute(out, a.itemSize));
  }
  return own;
}

/** Metal, paint and dust in the light of Mars. */
function skin(g: Mars, map: Texture | null, o: CraftOptions, dots: number): MeshBasicNodeMaterial {
  const c = g.light.color;
  const m = new MeshBasicNodeMaterial();
  const seen = seenAt(v3(positionWorld));
  const tint = v4(attribute<'vec4'>('color', 'vec4'));
  const light = v4(attribute<'vec4'>('_light', 'vec4'));
  const n = v3(normalize(varying(v3(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz))));
  let base = v3(map ? v4(texture(map, uv())).rgb.mul(tint.rgb) : tint.rgb);
  const sees = f(light.x);
  // Dust of a thousand days lies on everything that looks up; a gust takes most of it along.
  const specks = f(bakedNoise(v3(seen.at.mul(7))).mul(0.5).add(bakedNoise(v3(seen.at.mul(23))).mul(0.4)));
  const dust = f(smoothstep(0.1, 0.95, n.y).mul(0.8).add(0.16).add(specks.mul(0.3)).mul(sees.mul(0.7).add(0.3)).clamp(0, 0.92).mul(o.dust as unknown as F));
  base = v3(mix(base, vec3(0.42, 0.235, 0.125), dust));
  const metal = f(tint.w.mul(dust.oneMinus()));
  const rough = f(mix(light.z, 1, dust.mul(0.9)).max(0.07));

  const over = sunOver(g, f(float(EDGE)));
  const sun = f(max(dot(n, sunDir(g)), 0).mul(over).mul(g.shade));
  const night = f(max(dot(n, nightDir()), 0).mul(sees.mul(0.6).add(0.4)));
  const around = v3(c.sky.mul(sees).add(c.bounce.mul(light.y).mul(1.15)));
  const lamp = lampOn(g, seen.at, n);
  const flush = v3(vec3(0.2, 0.09, 0.26).mul(g.flush).mul(sees));
  const plain = v3(base.mul(metal.mul(0.92).oneMinus()).mul(c.sun.mul(sun).add(c.night.mul(night)).add(around).add(lamp).add(flush)));

  // What shines in it: the sky, the red ground, the sun.
  const back = v3(reflect(seen.dir, n));
  const face = f(max(dot(n, seen.dir.negate()), 0));
  const edge = f(pow(face.oneMinus(), 5));
  const own = v3(mix(mix(vec3(0.045, 0.045, 0.045), base, metal), vec3(1, 1, 1), edge.mul(rough.oneMinus()).mul(0.7)));
  const above = v3(mix(mix(c.base, c.low, smoothstep(0, 0.25, back.y)), c.zenith, smoothstep(0.2, 0.9, back.y)));
  const mirrored = v3(mix(c.bounce.mul(0.9), above, smoothstep(rough.mul(-0.5).sub(0.06), rough.mul(0.5).add(0.06), back.y)));
  const toSun = f(max(dot(back, sunDir(g)), 0));
  const sharp = f(mix(float(900), 7, pow(rough, 0.5)));
  const glint = f(pow(toSun, sharp).mul(mix(float(5), 0.5, pow(rough, 0.6))).mul(over).mul(g.shade));
  const cold = f(pow(max(dot(back, nightDir()), 0), mix(float(60), 5, rough)).mul(mix(float(1.4), 0.4, rough)));
  const shine = v3(own.mul(mirrored.mul(sees.add(light.y).min(1)).mul(rough.mul(0.45).oneMinus()).add(c.sun.mul(glint).min(vec3(2.4, 2.4, 2.4))).add(c.night.mul(cold)).add(c.glow.mul(pow(toSun, 6).mul(0.3).mul(rough.oneMinus())))));

  const lit = nearAir(g, v3(plain.add(shine)), seen);
  m.colorNode = vec4(asShown(v3(lit.mul(o.brightness as unknown as F).mul(calm(seen.dir, o.calm))), 1.08).mul(o.presence as unknown as F), 1);
  if (dots) {
    m.opacityNode = bodyDots(dots);
    m.alphaTest = 0.5;
  }
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  return m;
}

/** Reads a machine and stands it in its place. */
export async function craftOf(ctx: EnvironmentContext, g: Mars, file: string, stand: Stand, dotsAMetre: number, o: CraftOptions): Promise<Craft> {
  const gltf = await ctx.assets.loadGLTF(file);
  const dots = ctx.quality.objects === 'solid' ? 0 : dotsAMetre;
  const root = new Group();
  root.name = file;
  root.position.set(...inWorld(stand.at.x, stand.at.y, stand.at.z));
  root.rotation.set(stand.lean[0], 0, stand.lean[1], 'XYZ');
  root.scale.setScalar(METRE);
  const inner = new Group();
  inner.rotation.y = stand.turn;
  root.add(inner);
  const parts = new Map<string, Group>();
  const meshes: Mesh[] = [];
  const shapes: BufferGeometry[] = [];
  let paint: MeshBasicNodeMaterial | undefined;
  const plain = new MeshBasicNodeMaterial();
  /** A joint of the file becomes a group that turns; a surface goes into the joint it hangs on, in metres. `joint`: where that is while nothing has turned. */
  const walk = (from: Object3D, to: Group, joint: Vector3): void => {
    const mesh = from as Mesh;
    if (mesh.isMesh) {
      const { map } = mesh.material as MeshStandardMaterial;
      if (map) map.anisotropy = 4;
      paint ??= skin(g, map, o, dots);
      const shape = wide(mesh.geometry);
      mesh.updateMatrix();
      // Only its place and size: the ways it faces are not packed with them.
      const place = shape.getAttribute('position') as BufferAttribute;
      place.applyMatrix4(mesh.matrix);
      if (dots) {
        const rest = new Float32Array(place.count * 3);
        for (let i = 0; i < place.count; i++) rest.set([place.getX(i) + joint.x, place.getY(i) + joint.y, place.getZ(i) + joint.z], i * 3);
        shape.setAttribute('rest', new BufferAttribute(rest, 3));
      }
      shapes.push(shape);
      const [shown, cast] = [new Mesh(shape, paint), new Mesh(shape, plain)];
      shown.name = `${file}:${from.name}`;
      shown.frustumCulled = false;
      cast.layers.set(CASTERS);
      cast.castShadow = true;
      cast.frustumCulled = false;
      to.add(shown, cast);
      meshes.push(shown);
      return;
    }
    let [into, at] = [to, joint];
    if (from !== gltf.scene && from.name) {
      into = new Group();
      into.name = from.name;
      into.position.copy(from.position);
      at = joint.clone().add(from.position);
      to.add(into);
      parts.set(from.name, into);
    }
    for (const child of from.children) walk(child, into, at);
  };
  walk(gltf.scene, inner, new Vector3());
  return {
    root,
    part(name) {
      const found = parts.get(name);
      if (!found) throw new Error(`${file} has no ${name}`);
      return found;
    },
    meshes,
    dispose() {
      for (const s of shapes) s.dispose();
      paint?.dispose();
      plain.dispose();
      ctx.assets.release(file);
    },
  };
}
