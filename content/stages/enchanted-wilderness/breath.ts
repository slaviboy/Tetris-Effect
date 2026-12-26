import { BufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4, type Vector3 } from 'three/webgpu';
import { cameraPosition, cross, dot, exp, float, instanceIndex, length, mix, mrt, normalize, positionGeometry, smoothstep, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, type floatUniform } from '@prismfall/sdk';
import { f, inMist, lightDir, seenAt, v2, v3, v4, type V4, type Wood } from './air';
import { SCALE } from './place';

/** Puffs of breath at once, and how long one hangs in the air (seconds). */
const MOST = 28;
const LIFE = 1.9;

/** Breath in cold air: soft puffs that rise in the light and are gone. */
export class Breath {
  readonly object: Mesh;
  private readonly at = Array.from({ length: MOST }, () => new Vector4(0, 0, 0, 1e4));
  private readonly way = Array.from({ length: MOST }, () => new Vector4(0, 0, 0, 0));
  private readonly material = new MeshBasicNodeMaterial();
  private next = 0;
  private owed = 0;

  constructor(g: Wood, presence: ReturnType<typeof floatUniform>) {
    const shape = new InstancedBufferGeometry();
    shape.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    shape.instanceCount = MOST;
    const places = uniformArray(this.at, 'vec4') as unknown as { element(i: unknown): V4 };
    const ways = uniformArray(this.way, 'vec4') as unknown as { element(i: unknown): V4 };
    const own = v4(places.element(instanceIndex));
    const way = v4(ways.element(instanceIndex));
    const age = f(own.w.div(LIFE).clamp(0, 1));
    // It is thrown out, slows down, and then only rises.
    const gone = f(exp(own.w.mul(-2.1)).oneMinus().div(2.1));
    const mid = v3(own.xyz.add(way.xyz.mul(gone)).add(vec3(0, own.w.mul(0.1 * SCALE), 0)));
    const wide = f(mix(float(0.035), 0.26, age.sqrt()).mul(way.w.mul(0.6).add(0.4)).mul(SCALE));
    const to = v3(normalize(cameraPosition.sub(mid)));
    const right = v3(normalize(cross(vec3(0, 1, 0), to)));
    const above = v3(cross(to, right));
    const m = this.material;
    m.name = 'wild-breath';
    m.positionNode = mid.add(right.mul(positionGeometry.x.mul(wide))).add(above.mul(positionGeometry.y.mul(wide)));
    const spot = varying(v2(positionGeometry.xy));
    const key = f(varying(f(float(instanceIndex).mul(3.7))));
    const old = f(varying(age));
    const strength = f(varying(f(way.w)));
    const centre = varying(mid);
    const wisps = f(bakedNoise(v3(vec3(spot.mul(1.4), key.add(old.mul(1.6))))).mul(1.1).add(bakedNoise(v3(vec3(spot.mul(3.4), key.add(old.mul(2.6))))).mul(0.5)));
    const body = f(smoothstep(1, 0.1, length(vec2(spot.x, spot.y)).sub(wisps.mul(0.45))));
    const cover = f(body.mul(smoothstep(0, 0.08, old)).mul(smoothstep(1, 0.25, old)).mul(strength).mul(0.4).mul(presence));
    const seen = seenAt(centre);
    const c = g.light.color;
    const into = f(dot(seen.dir, lightDir(g)).max(0));
    const light = v3(mix(c.moon, c.sun, g.sunny).mul(into.pow(3).mul(0.5).add(0.12)).mul(g.direct).add(c.sky.mul(0.5)));
    m.colorNode = vec4(asShown(v3(inMist(g, light, seen)), 1.08), cover);
    m.mrtNode = mrt({ emissive: vec4(0, 0, 0, cover) });
    m.transparent = true;
    m.depthWrite = false;
    m.blending = NormalBlending;
    m.fog = false;
    m.userData.ownNight = true;
    this.object = new Mesh(shape, m);
    this.object.name = 'breath';
    this.object.frustumCulled = false;
    this.object.renderOrder = 6;
  }

  /** One puff from a muzzle (world), along `way` (a unit). */
  puff(from: Vector3, way: { readonly x: number; readonly y: number; readonly z: number }, strength: number): void {
    const wobble = ((this.next * 37) % 11) / 11 - 0.5;
    this.at[this.next]!.set(from.x, from.y, from.z, 0);
    this.way[this.next]!.set((way.x + wobble * 0.25) * SCALE * 0.8, (way.y + wobble * 0.12) * SCALE * 0.8, way.z * SCALE * 0.8, strength);
    this.next = (this.next + 1) % MOST;
  }

  /** A long breath: puff after puff. */
  blow(from: Vector3, way: { readonly x: number; readonly y: number; readonly z: number }, strength: number, dt: number): void {
    this.owed += dt * 11 * strength;
    while (this.owed > 1) {
      this.owed -= 1;
      this.puff(from, way, 0.55 + 0.45 * strength);
    }
  }

  update(dt: number): void {
    for (const p of this.at) p.w += dt;
    this.object.visible = this.at.some((p) => p.w < LIFE);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.material.dispose();
  }
}
