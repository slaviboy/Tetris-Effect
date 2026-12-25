import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry, type Material, type Object3D, type Texture } from 'three/webgpu';
import { abs, attribute, cross, dFdx, dFdy, dot, exp, float, floor, length, max, mix, normalize, positionLocal, positionWorld, smoothstep, step, texture, uv, varying, vec3 } from 'three/tsl';
import { floatUniform, type EnvironmentContext } from '@prismfall/sdk';
import { EYE } from './field';
import { cast, echoLight, other, returned, unmirror, type F, type Hollow, type V3, type V4 } from './shared';
import { carried, inTheCave, towards, zStone } from './stone';

/**
 * The bats as they are, for a player who has things drawn as solid 3D models: the same scanned bat
 * in two sizes, one drawing for the whole stream and one for those that cross alone. Where each one
 * is and how its wings beat is worked out exactly as for the points (`flown` in bats.ts).
 */

export interface BatBody {
  readonly geometry: BufferGeometry;
  readonly map: Texture | null;
}

/** One size of the bat out of its file, in its own axes: to its right, up and ahead, in half wingspans. It lies in the file looking along +x. */
export function batBody(root: Object3D, name: string): BatBody {
  root.updateWorldMatrix(true, true);
  const position: number[] = [];
  const uvs: number[] = [];
  const eye: number[] = [];
  const index: number[] = [];
  const v = new Vector3();
  let map: Texture | null = null;
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.name.startsWith(name) || o.parent?.name === name)) return;
    const g = o.geometry as BufferGeometry;
    const [at, tex, list] = [g.getAttribute('position'), g.getAttribute('uv'), g.getIndex()];
    const from = position.length / 3;
    const material = o.material as Material & { map?: Texture | null };
    if (material.map) map = material.map;
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
      position.push(v.z, v.y, v.x);
      uvs.push(tex ? tex.getX(i) : 0, tex ? tex.getY(i) : 0);
      eye.push(material.map ? 0 : 1);
    }
    // Right and ahead have changed places: so have the sides of its triangles.
    const n = list ? list.count : at.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const [a, b, c] = list ? [list.getX(i), list.getX(i + 1), list.getX(i + 2)] : [i, i + 1, i + 2];
      index.push(from + a, from + c, from + b);
    }
  });
  let half = 1e-3;
  let [low, high, back, front] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 3) {
    half = Math.max(half, Math.abs(position[i]!));
    [low, high] = [Math.min(low, position[i + 1]!), Math.max(high, position[i + 1]!)];
    [back, front] = [Math.min(back, position[i + 2]!), Math.max(front, position[i + 2]!)];
  }
  for (let i = 0; i < position.length; i += 3) {
    position[i] = position[i]! / half;
    position[i + 1] = (position[i + 1]! - (low + high) / 2) / half;
    position[i + 2] = (position[i + 2]! - (back + front) / 2) / half;
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(Float32Array.from(uvs), 2));
  geometry.setAttribute('eye', new BufferAttribute(Float32Array.from(eye), 1));
  geometry.setIndex(index);
  return { geometry, map };
}

interface Flock {
  /** Four numbers a bat, its image after it: what `flown` in bats.ts asks for. */
  readonly extra: readonly number[];
  readonly extraB: readonly number[];
}

export interface BatsLook {
  readonly near: BatBody;
  readonly far: BatBody;
  readonly stream: Flock;
  readonly alone: Flock;
  at(home: V3, e: V4, eb: V4): V3;
  flying(e: V4, eb: V4): { readonly body: V3; readonly shown: F };
  readonly light: number;
  readonly through: number;
  readonly dusk: { readonly from: number; readonly to: number; readonly least: number };
  readonly glow: F;
}

export function solidBats(ctx: EnvironmentContext, h: Hollow, p: BatsLook): { meshes: Mesh[]; setPresence(v: number): void; dispose(): void } {
  const there = floatUniform(1);
  const time = cast<F>(ctx.uniforms.time);
  const lake = h.options.lake;
  const eye = vec3(EYE.x, EYE.y, EYE.z);
  const stone = zStone.parse({ gloss: 0.2, ambient: [0.16, 0.34], key: [0.2, 0.8], hold: 1.2 });
  const one = cast<F>(float(1));
  const materials: MeshBasicNodeMaterial[] = [];
  const meshes = ([['stream', p.far, p.stream], ['alone', p.near, p.alone]] as const).flatMap(([name, body, flock]) => {
    const count = flock.extra.length / 4;
    const g = body.geometry as InstancedBufferGeometry;
    if (count === 0) {
      g.dispose();
      return [];
    }
    g.setAttribute('extra', new InstancedBufferAttribute(Float32Array.from(flock.extra), 4));
    g.setAttribute('extraB', new InstancedBufferAttribute(Float32Array.from(flock.extraB), 4));
    g.instanceCount = count;
    const m = new MeshBasicNodeMaterial();
    m.name = `echo-bats:${name}`;
    m.fog = false;
    m.side = DoubleSide;
    m.userData.ownNight = true;
    materials.push(m);
    const e = cast<V4>(attribute('extra', 'vec4'));
    const eb = cast<V4>(attribute('extraB', 'vec4'));
    const f = p.flying(e, eb);
    const seen = step(0.02, f.shown);
    // One that is not there folds up into a point behind the player.
    m.positionNode = mix(vec3(0, 0, 60), p.at(cast<V3>(attribute('position', 'vec3')), e, eb), seen);
    const home = cast<V3>(varying(attribute('position', 'vec3')));
    const at = cast<V3>(positionWorld);
    const image = cast<F>(varying(step(eb.x, 0)));
    const shown = cast<F>(varying(f.shown));
    const middle = cast<V3>(varying(f.body));
    const echoes = carried(echoLight(h, unmirror(cast<V3>(positionLocal), lake)));
    const toEye = cast<V3>(normalize(eye.sub(at)));
    const flat = towards(cast<V3>(normalize(cross(dFdx(at), dFdy(at)))), toEye);
    const n = cast<V3>(vec3(flat.x, mix(flat.y, flat.y.negate(), image), flat.z));
    const fur = body.map ? texture(body.map, uv()).rgb : vec3(0.3, 0.2, 0.15);
    const own = mix(fur, vec3(0, 0, 0), attribute('eye', 'float'));
    const real = unmirror(at, lake);
    const lit = inTheCave(h, stone, { open: cast<F>(float(0)), answer: one, glow: one, memory: one }, echoes, { at, real, image, normal: n, albedo: cast<V3>(own.mul(p.light)), near: one, wide: cast<F>(float(0.9)), key: one, gloss: cast<F>(float(0.3)), worms: cast<F>(float(0.25)) }, [0.2, 0.36, 0.22]);
    // Its skin lets light through: what falls on the far side of a wing warms the near one, and its own calls run over it.
    const wing = smoothstep(0.14, 0.4, abs(home.x));
    const way = normalize(echoes.way.add(vec3(0, 1e-4, 0)));
    const behind = max(dot(n.negate(), way), 0).mul(echoes.light).add(echoes.light.mul(0.35)).add(0.34);
    const id = cast<F>(varying(eb.w));
    const run = time.mul(other(id, 7.3).mul(1.6).add(2.1)).add(id.mul(9));
    const since = run.sub(floor(run));
    const calls = exp(since.mul(-4.2)).mul(smoothstep(0, 0.16, since));
    // The veins and the arm show dark in it, the edges of the skin bright.
    const thin = smoothstep(0.01, 0.09, dot(fur, vec3(0.34, 0.33, 0.33))).mul(0.6).add(0.4);
    const warm = mix(vec3(1, 0.5, 0.2), vec3(1, 0.68, 0.4), calls).mul(wing.mul(behind.add(calls.mul(0.7))).mul(thin).add(wing.oneMinus().mul(calls.mul(0.3).add(0.1)))).mul(p.through).mul(abs(dot(flat, toEye)).mul(0.55).add(0.45));
    const away = length(middle.sub(eye));
    const dusk = mix(float(1), float(p.dusk.least), smoothstep(p.dusk.from, p.dusk.to, away));
    const across = abs(middle.x).div(max(float(EYE.z).sub(middle.z), 1));
    const calm = mix(float(0.22), float(1), smoothstep(0.2, 0.36, across));
    m.colorNode = lit.add(warm.mul(calm).mul(mix(float(1), returned(at), image))).mul(dusk).mul(shown).mul(p.glow).mul(there);
    const mesh = new Mesh(g, m);
    mesh.name = m.name;
    mesh.frustumCulled = false;
    return [mesh];
  });
  return {
    meshes,
    setPresence(v) {
      there.value = v;
      for (const m of meshes) m.visible = v > 0.01;
    },
    dispose() {
      for (const m of meshes) (m.geometry as BufferGeometry).dispose();
      for (const m of materials) m.dispose();
    },
  };
}
