import { CircleGeometry, Group, Mesh, MeshBasicNodeMaterial, Vector4, type Node, type RenderTarget } from 'three/webgpu';
import { abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dFdx, dFdy, exp, length, max, normalize, positionWorld, reflect, reflector, sqrt, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import type { EnvironmentContext } from '../../../sdk/types';
import { bakedNoise } from '../../shaders/bakedNoise';
import { noBloom } from '../../shaders/uniforms';
import { mirrorWorldOnly, type MirrorCast } from './mirror';
import { asShown, fromShown } from './relief';

/**
 * A still lake (SDK 1.12) that has the whole world a second time: mountains, trees, animals and sky,
 * drawn out into streaks where the water is stirred, dark and clear where one looks down into it.
 * Rings run out over it from wherever something touches it. The level gives what is under the
 * surface and what lies over it; the lake gives the mirror.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const f = (n: unknown): F => n as F;
const v2 = (n: unknown): V2 => n as V2;
const v3 = (n: unknown): V3 => n as V3;

/** Rings on their way at once, how fast they run (units a second) and how long they live (seconds). */
export const RINGS = { most: 6, speed: 8.5, life: 5.5, wave: 2.6 } as const;

/** The rings on a lake: the last few touches of its surface, for the shader. */
export class LakeRings {
  readonly values = Array.from({ length: RINGS.most }, () => new Vector4(0, 0, -999, 0));
  readonly node = uniformArray(this.values, 'vec4');
  readonly time = uniform(0);
  private next = 0;

  /** `size`: how much larger they are, and how much faster they run, than on a lake one stands at (SDK 1.14). */
  constructor(readonly size = 1) {}

  /** A touch at a place (world x, z), 0..1 hard. */
  send(x: number, z: number, strength: number): void {
    this.values[this.next]!.set(x, z, this.time.value, strength);
    this.next = (this.next + 1) % RINGS.most;
  }

  step(dt: number): void {
    this.time.value += dt;
  }

  /** The slope the rings give the surface at a place (right, towards the viewer). */
  slopeAt(at: V2): V2 {
    let sum: V2 = v2(vec2(0, 0));
    for (let i = 0; i < RINGS.most; i++) {
      const ring = this.node.element(i) as unknown as V4;
      const age = f(this.time.sub(ring.z).max(0));
      const way = v2(at.sub(ring.xy).div(this.size));
      const r = f(length(way).max(0.05));
      const off = f(r.sub(age.mul(RINGS.speed)));
      const wide = f(age.mul(0.9).add(1.6));
      const band = exp(off.mul(off).div(wide.mul(wide)).negate());
      const left = exp(age.mul(-2.4 / RINGS.life)).mul(ring.w).div(sqrt(r.mul(0.12).add(1)));
      sum = v2(sum.add(way.div(r).mul(cos(off.mul((2 * Math.PI) / RINGS.wave))).mul(band).mul(left)));
    }
    return sum;
  }
}

/** What is known of a point of the surface. */
export interface LakePoint {
  /** Where it is (world), how far from the eye, and the direction of the line of sight to it. */
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
  /** How the surface leans there (right, towards the viewer): ripples and rings. */
  readonly slope: V2;
  /** Share of what is seen there that is mirrored, 0..1. */
  readonly mirrored: F;
}

export interface LakeOptions {
  /** Height of the surface, how far it reaches, and over which place its middle is. */
  readonly y: number;
  readonly radius?: number;
  readonly middle?: readonly [number, number];
  /** Size of the mirrored picture, as a share of the screen's. */
  readonly resolution?: number;
  /** How the surface is stirred at a place, as the slope of its ripples: 0.003 is glass, 0.03 a breeze. */
  readonly stirred: (at: V3) => F;
  /** What comes up out of the water: its own colour, or its ground where it is clear. */
  readonly below: (p: Omit<LakePoint, 'mirrored'>) => V3;
  /** What lies over it: mist, haze. The colours are those that are to be seen: the lake sees to the picture's grade itself (`asShown`). */
  readonly over?: (color: V3, p: LakePoint) => V3;
  /** Share of what lies under the surface that is seen through it, as far as the water goes (0 = deep, 1 = none over it): for a shore that runs on under the lake. */
  readonly clear?: (at: V3) => F;
  /** How much more it mirrors than water does when one looks down on it (1 = like water). */
  readonly lift?: number;
  /** It is ice (SDK 1.13): what stirs its surface stands still, and nothing sends rings over it. */
  readonly frozen?: boolean;
  /** For a lake that is seen from high above, or that is a small model of one (SDK 1.14): how large its ripples and its rings are, 1 as one stands at its shore. */
  readonly ripples?: number;
  readonly ringSize?: number;
  /** What else leans the surface at a place (right, towards the viewer), as the rings do: the wake of something that wades through it (SDK 1.14). */
  readonly lean?: (at: V3) => V2;
  /** What only the mirror has, and what it has not (SDK 1.14). */
  readonly cast?: MirrorCast;
  /**
   * For rough water (SDK 1.15). On a choppy river a single point of the picture takes in a long strip of the
   * mirrored world. A calm lake reads a few places of it, which shows as grain here; with this the whole strip
   * is averaged, so many times as long as the ripples make it (1 = as they do, 0 = the way of a calm lake).
   */
  readonly soft?: number;
}

export interface StillLake {
  readonly object: Group;
  readonly rings: LakeRings;
  update(dt: number): void;
  setPresence(presence: number): void;
  dispose(): void;
}

export function stillLake(ctx: EnvironmentContext, o: LakeOptions): StillLake {
  const rings = new LakeRings(o.ringSize);
  const clock = uniform(0);
  const presence = uniform(1);
  const group = new Group();
  group.name = 'lake';

  const detail = ctx.quality.detail;
  const mirror = reflector({ resolutionScale: (o.resolution ?? 0.6) * (detail === 'low' ? 0.6 : detail === 'medium' ? 0.8 : 1), bounces: false, generateMipmaps: !!o.soft });
  if (o.soft) {
    // Long narrow strips of it are read: the graphics card takes several readings along each.
    const base = mirror.reflector as unknown as { getRenderTarget(camera: unknown): RenderTarget };
    const target = base.getRenderTarget.bind(base);
    base.getRenderTarget = (camera) => {
      const made = target(camera);
      made.texture.anisotropy = detail === 'low' ? 4 : detail === 'medium' ? 8 : 16;
      return made;
    };
  }
  mirror.target.rotateX(-Math.PI / 2);
  mirror.target.position.y = o.y;
  group.add(mirror.target);
  mirrorWorldOnly(mirror, ctx.scene, undefined, o.cast);

  const at = v3(positionWorld);
  const dir = v3(normalize(at.sub(cameraPosition)));
  const far = f(length(at.sub(cameraPosition)));
  const stir = f(o.stirred(at));
  // Ripples large enough to be seen one by one; the finer ones only draw the picture out.
  const large = o.ripples ?? 1;
  const ripple = (swell: number, speed: number, seed: number): V2 => {
    const size = swell * large;
    const q = v3(vec3(at.x.div(size), clock.mul(speed).add(seed), at.z.div(size * 0.55)));
    // Far away they are finer than a point of the picture: there the water only draws the picture out.
    const shown = far.div(size).mul(-1 / 60).exp().div(far.div(420 * large).add(1));
    return v2(vec2(bakedNoise(q), bakedNoise(v3(q.add(vec3(7.7, 3.1, 1.9))))).mul(shown));
  };
  const slope = v2(ripple(13, 0.17, 1).mul(0.8).add(ripple(3.7, 0.34, 2).mul(0.9)).add(ripple(1.1, 0.6, 3).mul(0.8)).mul(stir).add(o.frozen ? vec2(0, 0) : rings.slopeAt(v2(at.xz)).mul(0.1)).add(o.lean ? o.lean(at) : vec2(0, 0)));

  /** Where in the mirrored picture the light comes from that a surface throws back which leans by `lean`. */
  const placeOf = (lean: V2): V2 => {
    const back = v3(reflect(dir, normalize(vec3(lean.x.negate(), 1, lean.y.negate()))));
    // The mirrored view is the view of the world upside down: where its ray for this direction lies.
    const view = cameraViewMatrix.mul(vec4(back.x, back.y.negate(), back.z, 0)).xyz;
    const clip = cameraProjectionMatrix.mul(vec4(view, 1));
    const ndc = clip.xy.div(max(clip.w, 1e-3));
    return v2(vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5)));
  };
  const spread = f(stir.mul(1.5));
  const taps: readonly (readonly [number, number])[] = detail === 'low' ? [[0, 1]] : [[-1.7, 0.13], [-0.75, 0.22], [0, 0.3], [0.75, 0.22], [1.7, 0.13]];
  let picture: V3 = v3(vec3(0, 0, 0));
  const read = (place: V2): V4 & { grad(x: V2, y: V2): V4 } => (mirror as unknown as { sample(uv: unknown): V4 & { grad(x: V2, y: V2): V4 } }).sample(clamp(place, 0.002, 0.998).flipX());
  let strip: V2 | null = null;
  if (o.soft) {
    // What one reading stands for: the way to the next one, what a point of the picture takes in of the waves that
    // can be seen, and to the sides what the ripples throw there (the less, the flatter one looks over the water).
    const own = v2(placeOf(slope).toVar());
    const step = v2(abs(placeOf(v2(slope.add(vec2(0, spread.mul(0.75))))).sub(placeOf(v2(slope.sub(vec2(0, spread.mul(0.75))))))).mul(taps.length > 1 ? 0.6 : 1.3));
    const waves = v2(abs(dFdx(own)).add(abs(dFdy(own))));
    const across = f((cameraProjectionMatrix as unknown as { element(i: number): V4 }).element(0).x);
    strip = v2(step.add(waves).add(vec2(spread.mul(dir.y.negate()).mul(across).mul(2), 0)).mul(o.soft).toVar());
  }
  for (const [k, weight] of taps) {
    const one = read(placeOf(v2(slope.add(vec2(0, spread.mul(k))))));
    picture = v3(picture.add(v3((strip ? one.grad(v2(vec2(strip.x, 0)), v2(vec2(0, strip.y))) : one).rgb).mul(weight)));
  }

  // Water throws back little of what one sees looking down on it, and everything at a glance.
  const facing = f(clamp(dir.y.negate().add(slope.y.mul(dir.z).mul(-1).div(far.div(140).add(1))), 0, 1));
  const fresnel = f(facing.oneMinus().pow(5).mul(0.98).add(0.02));
  const mirrored = f(clamp(fresnel.pow(1 / Math.max(1, o.lift ?? 1.7)), 0, 1));
  const point: LakePoint = { at, far, dir, slope, mirrored };
  // What the mirror holds has been through `asShown` once; it goes through it again with the water.
  const clear = o.clear ? f(o.clear(at)) : null;
  const deep = clear ? f(mirrored.oneMinus().mul(clear.oneMinus())) : f(mirrored.oneMinus());
  const shown = f(mirrored.add(deep));
  let color = v3(fromShown(picture).mul(mirrored).add(o.below(point).mul(deep)).div(shown));
  if (o.over) color = o.over(color, point);

  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(asShown(color).mul(presence), 1);
  if (clear) {
    material.transparent = true;
    material.opacityNode = shown;
  }
  material.fog = false;
  material.userData.ownNight = true;
  noBloom(material);
  const geometry = new CircleGeometry(o.radius ?? 2200, 360);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(o.middle?.[0] ?? 0, o.y, o.middle?.[1] ?? 31);
  mesh.frustumCulled = false;
  mesh.renderOrder = -8;
  mesh.name = 'lake';
  group.add(mesh);
  ctx.ground.setWaterLevel(o.y);

  return {
    object: group,
    rings,
    update(dt) {
      if (o.frozen) return;
      clock.value += dt;
      rings.step(dt);
    },
    setPresence(v) {
      presence.value = v;
    },
    dispose() {
      ctx.ground.setWaterLevel(null);
      geometry.dispose();
      material.dispose();
      (mirror as unknown as { dispose(): void }).dispose();
    },
  };
}

/** How hard a ring is at a distance after some seconds (the envelope of `slopeAt`), for tests and for what floats on the lake. `size` as in `LakeRings`. */
export function ringAt(distance: number, age: number, strength = 1, size = 1): number {
  if (age < 0) return 0;
  const r = distance / size;
  const off = r - age * RINGS.speed;
  const wide = age * 0.9 + 1.6;
  return (Math.exp(-((off / wide) ** 2)) * Math.exp((-2.4 * age) / RINGS.life) * strength) / Math.sqrt(r * 0.12 + 1);
}
