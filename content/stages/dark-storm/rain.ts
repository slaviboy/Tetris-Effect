import { AdditiveBlending, BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cross, float, fract, mix, mrt, normalize, positionGeometry, smoothstep, sqrt, step, varying, vec3, vec4 } from 'three/tsl';
import { floatUniform, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { f, facing, flashOn, galeOf, lampsOn, releaseGale, sideOf, tick, v3, v4, type V3 } from './air';
import { DOWNWIND, EYE, SEA } from './place';

const schema = z.object({
  count: z.number().int().min(100).max(12000).default(5200),
  brightness: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

/** The rain falls in a box before the eye: metres to each side, from the board into the distance, and from under the water up. */
const BOX = { side: 88, near: 34, far: 128, low: SEA - 3, high: 34 } as const;
/** Metres a second it falls, and how much of the wind it takes on. */
const FALL = 10.5;
const TAKEN = 0.82;

function streaks(count: number): InstancedBufferGeometry {
  let a = 77;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('dropAt', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rnd), 4));
  g.instanceCount = count;
  return g;
}

/** Rain driven by the gale: seen where lightning, fire or lanterns light it, always behind the board. It thins out and ends with the night. */
export const rainLayer: ComponentFactory<Params> = {
  type: 'stormDrops',
  version: 2,
  description: 'Rain that the gale drives over the sea, lit by the lightning and by the fires of the ship; it ends with the night.',
  schema,
  create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const share = ctx.quality.detail === 'low' ? 0.35 : ctx.quality.detail === 'medium' ? 0.65 : 1;
    const own = v4(attribute<'vec4'>('dropAt', 'vec4'));

    // Every drop falls out of its box below and comes in again above, a little further downwind.
    const [wide, deep, tall] = [BOX.side * 2, BOX.far - BOX.near, BOX.high - BOX.low];
    const pace = f(own.w.mul(0.3).add(0.85));
    const x = f(fract(own.x.add(g.blown.x.mul(pace).mul(TAKEN).div(wide))).sub(0.5).mul(wide));
    const zAt = f(fract(own.z.add(g.blown.y.mul(pace).mul(TAKEN).div(deep))).mul(deep).add(BOX.near));
    const y = f(fract(own.y.sub(g.time.mul(pace).mul(FALL).div(tall))).mul(tall).add(BOX.low));
    const at = v3(vec3(x.add(EYE.x), y, float(EYE.z).sub(zAt)));
    const { dir, far } = facing(at);
    const wind = f(g.gust.mul(9).add(17).mul(TAKEN));
    const way = v3(normalize(vec3(wind.mul(DOWNWIND.x), -FALL, wind.mul(DOWNWIND.z))));
    const across = v3(normalize(cross(way, dir)));
    const pixel = f(pixelSize(far));
    const thick = 0.016;
    const half = f(sqrt(pixel.mul(pixel).mul(0.55).add(thick * thick)));
    const long = f(own.w.mul(0.9).add(0.9));
    // Less rain: fewer drops, and not the same drops fainter.
    const falls = f(step(own.w.mul(0.97), g.rain));
    const material = new MeshBasicNodeMaterial();
    material.name = 'storm-rain';
    material.positionNode = at.add(way.mul(positionGeometry.x.mul(long))).add(across.mul(positionGeometry.y.mul(half).mul(falls)));

    const toEye = v3(dir.negate());
    const flash = flashOn(g, at, toEye, 1);
    const lamps = lampsOn(g, at, toEye, 1, 5);
    const light = v3(c.sky.mul(0.26).add(c.sun.mul(0.05)).add(c.flash.mul(flash.mul(0.85))).add(c.fire.mul(lamps.x.mul(1.5))).add(c.lamp.mul(lamps.y.mul(1.3))));
    const ends = f(smoothstep(BOX.near, BOX.near + 9, zAt).mul(smoothstep(BOX.far, BOX.far - 34, zAt)));
    const seen = f(ends.mul(float(thick).div(half)).mul(mix(float(0.32), 1, sideOf(dir, 8, 16))).mul(falls));
    const drop = v3(varying(v3(light.mul(seen).mul(brightness).mul(0.62))));
    const s = f(varying(positionGeometry.x));
    const color: V3 = v3(drop.mul(s.mul(s.oneMinus()).mul(4)).mul(presence));
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.05), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(streaks(Math.round(p.count * share)), material);
    mesh.name = 'rain:particles';
    mesh.frustumCulled = false;
    mesh.renderOrder = 970;
    const group = new Group();
    group.add(mesh);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        mesh.visible = g.rain.value > 0.01 && presence.value > 1e-3;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        releaseGale(ctx);
      },
    };
  },
};
