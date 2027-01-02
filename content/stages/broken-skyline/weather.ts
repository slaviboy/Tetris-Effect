import { AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, type InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, cross, exp, float, fract, max, mix, mrt, normalize, positionGeometry, sin, smoothstep, sqrt, step, varying, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, pixelSize, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type V3 } from './air';
import { quads } from './clouds';
import { FLAMES, blazeOf, calmNode, firesAt, shone } from './nodes';
import { EYE } from './place';

/**
 * What comes down on the city: ash, as long as it is dry, and then the black rain. Both fall behind the board, never
 * before it, and are seen by the light that is there: the sun in its smoke, fires, bombs and lightning.
 */

/** A box before the eye, in metres: to each side, from behind the board into the distance, and from the streets up. */
interface Box {
  readonly side: number;
  readonly near: number;
  readonly far: number;
  readonly low: number;
  readonly high: number;
}

/** So many things in a box, each with four numbers of its own. */
function falling(count: number, seed: number): InstancedBufferGeometry {
  const lot = seeded(seed);
  const g = quads(count);
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setAttribute('fallAt', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, lot), 4));
  return g;
}

/** The light a drop or a flake is seen by: `at` in metres from the eye, `dir` the way to it. */
function litBy(air: Air, at: V3, dir: V3): V3 {
  const { u } = air;
  const c = u.color;
  const toSun = f(dir.dot(u.sun).max(0));
  const sun = v3(v3(c.sun).mul(u.shares.x.add(u.shares.y)).mul(toSun.pow(6).mul(0.16).add(0.035)));
  // The fires light what is low.
  const fires = v3(vec3(...FLAMES).mul(firesAt(air, f(at.x))).mul(exp(f(at.y).add(22).max(0).mul(-0.09))).mul(smoothstep(8, 30, abs(at.x))).mul(0.16));
  const bombs = v3(blazeOf(air, 0).mul(smoothstep(20, -40, at.x)).add(blazeOf(air, 1).mul(smoothstep(-20, 40, at.x))).mul(0.05));
  return v3(v3(c.sky).mul(0.62).add(sun).add(fires).add(bombs).add(v3(u.flash).mul(0.12)));
}

function finished(material: MeshBasicNodeMaterial, name: string): void {
  material.name = name;
  material.transparent = true;
  material.blending = AdditiveBlending;
  material.side = DoubleSide;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
}

const schema = z.object({
  count: z.number().int().min(0).max(14000).default(2600),
  brightness: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const ASH: Box = { side: 52, near: 33.4, far: 104, low: -24, high: 30 };

/** Ash that sinks and drifts; when the blast comes by it is torn along. */
export const ashLayer: ComponentFactory<Params> = {
  type: 'skylineAsh',
  version: 1,
  description: 'Flakes of ash that sink through the smoke, glow before a bomb and are torn along by its blast; the rain washes them out of the air.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const own = v4(attribute<'vec4'>('fallAt', 'vec4'));
    const t = f(u.time);
    const [wide, deep, tall] = [ASH.side * 2, ASH.far - ASH.near, ASH.high - ASH.low];
    const pace = f(own.w.mul(0.7).add(0.6));
    const sway = v3(vec3(bakedNoise(v3(vec3(own.x.mul(9), own.y.mul(9).add(t.mul(0.11)), own.z.mul(9)))), bakedNoise(v3(vec3(own.y.mul(9), t.mul(0.13), own.x.mul(9)))).mul(0.5), 0).mul(3.4));
    const x = f(fract(own.x.add(f(u.blown).mul(pace).mul(3.1 / wide))).sub(0.5).mul(wide).add(sway.x));
    const ahead = f(fract(own.z.add(t.mul(0.003))).mul(deep).add(ASH.near));
    const y = f(fract(own.y.sub(t.mul(pace).mul(0.95 / tall))).mul(tall).add(ASH.low).add(sway.y));
    const at = v3(vec3(x, y, ahead.negate()));
    const dir = v3(normalize(at));
    const pixel = f(pixelSize(ahead));
    const size = f(own.w.mul(own.w).mul(0.07).add(0.035));
    const half = f(max(pixel.mul(0.8), size));
    // Fewer flakes, and not the same flakes fainter.
    const there = f(step(own.w.mul(0.98).add(0.01), u.amount.ash));
    // They turn as they fall: now their face, now their edge.
    const turn = f(t.mul(own.y.mul(2.2).add(0.8)).add(own.x.mul(30)));
    const material = new MeshBasicNodeMaterial();
    material.positionNode = v3(at.add(vec3(...EYE)).add(vec3(positionGeometry.x.mul(half).mul(abs(sin(turn)).mul(0.7).add(0.3)), positionGeometry.y.mul(half), 0).mul(there)));
    const ends = f(smoothstep(ASH.near, ASH.near + 7, ahead).mul(smoothstep(ASH.far, ASH.far - 30, ahead)));
    const light = v3(litBy(air, at, dir).mul(size.div(half)).mul(abs(sin(turn.mul(1.7))).mul(0.6).add(0.55)).mul(ends).mul(there).mul(brightness).mul(1.05).mul(calmNode(air, dir)));
    const flake = v3(varying(shone(light)).mul(presence));
    const round = f(smoothstep(1, 0.35, v2(varying(positionGeometry.xy)).length()));
    material.colorNode = vec4(flake.mul(round), 1);
    material.mrtNode = mrt({ emissive: vec4(flake.mul(round).mul(0.08), 1) });
    finished(material, 'ash');
    const count = Math.max(1, Math.round(p.count * Math.min(1.6, ctx.quality.particles) * (ctx.quality.detail === 'low' ? 0.45 : 1)));
    const mesh = new Mesh(falling(count, 631), material);
    mesh.name = 'ash:particles';
    mesh.frustumCulled = false;
    mesh.renderOrder = 960;
    return {
      object: mesh,
      reactive: { brightness },
      update() {
        mesh.visible = presence.value > 1e-3 && u.amount.ash.value > 0.02;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};

const RAIN: Box = { side: 78, near: 33, far: 128, low: -25, high: 36 };
/** Metres a second it falls, and how wide a streak is. */
const FALL = 15;
const THICK = 0.017;

/** The black rain. */
export const rainLayer: ComponentFactory<Params> = {
  type: 'skylineRain',
  version: 1,
  description: 'Radioactive rain: heavy streaks that the wind drives over the ruins, seen where fire, bombs and lightning light them, always behind the board.',
  schema: schema.extend({ count: z.number().int().min(0).max(14000).default(7200) }),
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const own = v4(attribute<'vec4'>('fallAt', 'vec4'));
    const t = f(u.time);
    const [wide, deep, tall] = [RAIN.side * 2, RAIN.far - RAIN.near, RAIN.high - RAIN.low];
    const pace = f(own.w.mul(0.3).add(0.85));
    const x = f(fract(own.x.add(f(u.blown).mul(pace).mul(7.5 / wide))).sub(0.5).mul(wide));
    const ahead = f(own.z.mul(deep).add(RAIN.near));
    const y = f(fract(own.y.sub(t.mul(pace).mul(FALL / tall))).mul(tall).add(RAIN.low));
    const at = v3(vec3(x, y, ahead.negate()));
    const dir = v3(normalize(at));
    const way = v3(normalize(vec3(f(u.amount.wind).mul(7.5).add(f(u.gust).mul(16)).mul(pace), -FALL, 0)));
    const across = v3(normalize(cross(way, dir)));
    const pixel = f(pixelSize(ahead));
    const half = f(sqrt(pixel.mul(pixel).mul(0.55).add(THICK * THICK)));
    const long = f(own.w.mul(0.75).add(0.7));
    const there = f(step(own.w.mul(0.97).add(0.01), u.rain));
    const material = new MeshBasicNodeMaterial();
    material.positionNode = v3(at.add(vec3(...EYE)).add(way.mul(positionGeometry.x.mul(long))).add(across.mul(positionGeometry.y.mul(half).mul(there))));
    const ends = f(smoothstep(RAIN.near, RAIN.near + 9, ahead).mul(smoothstep(RAIN.far, RAIN.far - 40, ahead)));
    const light = v3(litBy(air, at, dir).mul(f(float(THICK).div(half))).mul(ends).mul(there).mul(brightness).mul(1.5).mul(mix(float(0.5), 1, calmNode(air, dir))));
    const drop = v3(varying(shone(light)).mul(presence));
    const s = f(varying(positionGeometry.x));
    const color = v3(drop.mul(s.mul(s).oneMinus().max(0)));
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.05), 1) });
    finished(material, 'black rain');
    const share = ctx.quality.detail === 'low' ? 0.35 : ctx.quality.detail === 'medium' ? 0.65 : 1;
    const mesh = new Mesh(falling(Math.max(1, Math.round(p.count * share)), 641), material);
    mesh.name = 'rain:particles';
    mesh.frustumCulled = false;
    mesh.renderOrder = 970;
    return {
      object: mesh,
      reactive: { brightness },
      update() {
        mesh.visible = presence.value > 1e-3 && u.rain.value > 0.01;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
/** What the tests and the other layers may know of the two boxes. */
export const BOXES = { ash: ASH, rain: RAIN } as const;
