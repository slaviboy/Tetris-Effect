import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type Texture } from 'three/webgpu';
import { Fn, If, Loop, attribute, clamp, cos, dot, exp, float, fract, max, min, mix, mrt, normalize, pow, sin, smoothstep, sqrt, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type F, type V3 } from './air';
import { burstLight, calmNode, clearAir, distant, greyOf, ringAt, skyLight } from './nodes';
import { EYE, FRONT, REACH, RING, STANDS, VIEWER } from './place';
import { picture } from './pictures';

const RAD = Math.PI / 180;

const schema = z.object({
  /** Light of the whole picture. */
  exposure: z.number().min(0).default(1),
  /** What the lamps throw on streets, trees and walls, how bright the windows are, and how much of the lamps stands in the air as a glow. */
  lamps: z.number().min(0).default(1),
  windows: z.number().min(0).default(1),
  glow: z.number().min(0).default(1),
  /** Colours of roofs and woods: 1 as the aerial photograph has them. */
  rich: z.number().min(0).default(1.18),
  /** The water: how rough the lagoon and the sea are (0 a mirror), and how strongly lamps and fireworks stand in it. */
  water: z.object({ lagoon: z.number().min(0.01).default(0.055), sea: z.number().min(0.01).default(0.12), mirror: z.number().min(0).default(1.7) }).prefault({}),
});
type Params = z.infer<typeof schema>;

/** The light of the city's two kinds of street lamps: the old golden ones, and the white ones of avenues and beaches. */
export const GOLD = [1.5, 0.74, 0.21] as const;
export const WHITE = [1.28, 1.1, 0.86] as const;
/** How much light a full byte of a lamp's picture stands for. */
const BRIGHT = 4;

/** How far away the picture ahead stands (metres straight ahead), and the ring that is the rest of the horizon. */
export const DEEP = 1500;
const ROUND = 2140;

interface Maps {
  readonly paint: Texture;
  readonly shape: Texture;
  readonly light: Texture;
  readonly night: Texture;
  readonly place: Texture;
}
const KINDS = ['paint', 'shape', 'light', 'night', 'place'] as const;

/** A flat sheet ahead, or the rest of the circle as a band: corners with their place in the picture. */
function sheet(front: boolean): BufferGeometry {
  const [across, down] = front ? [24, 12] : [120, 6];
  const [at, spot, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= down; j++) {
    const v = j / down;
    for (let i = 0; i <= across; i++) {
      const t = i / across;
      if (front) {
        at.push((t * 2 - 1) * FRONT.side * DEEP, (FRONT.to - v * (FRONT.to - FRONT.from)) * DEEP, -DEEP);
        spot.push(t, v);
      } else {
        // From just inside the right edge of the picture ahead, round behind the viewer, to its left edge.
        const edge = Math.atan(FRONT.side) / RAD - 0.4;
        const side = edge + t * (360 - 2 * edge);
        at.push(Math.sin(side * RAD) * ROUND, (RING.to - v * (RING.to - RING.from)) * ROUND, -Math.cos(side * RAD) * ROUND);
        spot.push(side / 360 + 0.5, v);
      }
    }
  }
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
    }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  shape.setIndex(index);
  return shape;
}

interface Own {
  readonly exposure: F;
  readonly lamps: F;
  readonly windows: F;
  readonly glow: F;
  readonly rich: F;
  readonly mirror: F;
  readonly shimmer: F;
}

/** The lagoon and the sea at a place (metres from the eye): the sky in them, long streaks of light under lamps and fireworks, wind. */
function waterLight(air: Air, p: Params, own: Own, o: { dir: V3; at: V3; across: F; rise: F; foam: V3; lamps: V3; sun: F; sea: F }): V3 {
  const { u } = air;
  const c = u.color;
  const t = f(u.time);
  // Ripples as fine as the picture can show them at every distance: wide across the view, low along it.
  const root = f(sqrt(o.rise.negate().max(0.004)));
  const ripple = f(bakedNoise(v3(vec3(o.across.div(root).mul(24), root.mul(330).add(t.mul(0.35)), t.mul(0.55)))));
  const finer = f(bakedNoise(v3(vec3(o.across.div(root).mul(71).add(9), root.mul(760).sub(t.mul(0.5)), t.mul(0.9).add(4)))));
  const small = f(ripple.mul(0.62).add(finer.mul(0.38)));
  // Where the wind lies on it: long dark and light tongues that wander.
  const wind = f(bakedNoise(v3(vec3(o.at.x.div(760).add(t.mul(0.01)), o.at.z.div(1500), t.mul(0.012)))).mul(0.65).add(bakedNoise(v3(vec3(o.at.x.div(230), o.at.z.div(610).add(t.mul(0.02)), t.mul(0.02).add(7)))).mul(0.35)));
  const rough = f(mix(float(p.water.lagoon), float(p.water.sea), o.sea).mul(smoothstep(-0.5, 0.6, wind).mul(0.9).add(0.55)));
  // What a rough surface gives back on the whole, and from where in the sky: the shallower the look, the more.
  const facing = f(o.dir.y.negate().max(0.004));
  const gives = f(pow(facing.oneMinus(), exp(rough.mul(-2.69)).mul(5)).div(pow(rough, 1.5).mul(22.7).add(1)).mul(0.98).add(0.02));
  const lift = f(facing.add(rough.mul(0.9)).add(small.mul(rough).mul(0.7)).max(0.01));
  const back = v3(normalize(vec3(o.dir.x, lift, o.dir.z)));
  const sky = v3(skyLight(air, back));
  const deep = v3(v3(c.sea).mul(wind.mul(0.16).add(1)));
  let light = v3(mix(deep, sky, gives.mul(small.mul(0.35).add(1)).clamp(0, 0.85)));
  // Streets and promenades draw their lights out over the water, broken by the ripples.
  const broken = f(smoothstep(-0.55, 0.75, small.mul(own.shimmer)).mul(1.35).add(0.18));
  light = v3(light.add(o.lamps.mul(own.mirror).mul(0.2).mul(broken)));
  // Foam and boats are white in every light.
  light = v3(light.add(o.foam.mul(v3(c.key).mul(o.sun.mul(0.35)).add(c.fill).add(o.lamps.mul(0.5)))));
  // Fireworks over the water, each in a streak that comes towards the eye.
  const streaks = v3(vec3(0, 0, 0).toVar());
  const blur = f(rough.mul(rough).mul(1.6).add(0.0012));
  Loop({ start: 0, end: u.burning, type: 'int' } as never, ({ i }) => {
    const burst = v4(u.bursts.element(i));
    const to = v3(burst.xyz.sub(o.at));
    const far = f(max(to.length(), 50));
    const half = v3(to.div(far).sub(o.dir));
    const slope = f(half.x.mul(half.x).add(half.z.mul(half.z)).div(half.y.mul(half.y).max(1e-4)));
    const wide = f(blur.add(burst.w.div(far).pow(2).mul(0.2)));
    const spot = f(exp(slope.div(wide.mul(-2))).mul(float(0.0024).div(wide).min(1)));
    (streaks as unknown as { addAssign(v: V3): void }).addAssign(v3(v4(u.glow.element(i)).rgb.mul(spot)));
  });
  return v3(light.add(streaks.mul(own.mirror).mul(broken).mul(gives.mul(1.4).add(0.25))));
}

/** The picture of the city in the light of the hour. `level`: how coarse a copy of the lamps' picture is taken for the glow over the streets. */
function cityMaterial(air: Air, p: Params, own: Own, maps: Maps, front: boolean, presence: F): MeshBasicNodeMaterial {
  const { u } = air;
  const c = u.color;
  const spot = v2(uv());
  const dir = v3(normalize(varying(v3(attribute<'vec3'>('position', 'vec3')))));
  const shade = Fn(() => {
    const paint = v3(v4(texture(maps.paint, spot)).rgb);
    const shape = v3(v4(texture(maps.shape, spot)).rgb);
    const kept = v3(v4(texture(maps.light, spot)).rgb);
    const night = v3(v4(texture(maps.night, spot)).rgb);
    const place = v3(v4(texture(maps.place, spot)).rgb);
    const round = v3(v4(texture(maps.night, spot).level(float(front ? 4.2 : 3))).rgb.add(v4(texture(maps.night, spot).level(float(front ? 6 : 4.5))).rgb.mul(0.8)));
    const seen = f(kept.z);

    // How far away it is, and where: metres from the eye.
    const deep = f(place.x.mul(256 / 257).add(place.y.div(257)));
    const far = f(exp(deep.mul(Math.log(REACH[1] / REACH[0]))).mul(REACH[0]));
    const level = f(sqrt(dir.x.mul(dir.x).add(dir.z.mul(dir.z))).max(1e-3));
    const rise = f(dir.y.div(level));
    const at = v3(vec3(dir.x.div(level).mul(far), rise.mul(far), dir.z.div(level).mul(far)));
    const high = f(at.y.add(VIEWER.high).max(0));

    const wet = f(clamp(shape.y.sub(0.8).div(0.2), 0, 1));
    const up = f(min(shape.y.div(0.8), 1));
    // The sun is there from the height on that is written down for every point.
    const sun = f(u.amount.sun);
    const stand = f(kept.x.mul(STANDS[1] - STANDS[0]).add(STANDS[0]));
    const soft = f(kept.y.mul(STANDS[1] - STANDS[0]).add(0.45));
    const reached = f(smoothstep(stand.sub(soft), stand.add(soft), sun).mul(smoothstep(-1, 0.6, sun)));

    const ring = f(ringAt(air, f(place.z)));
    const lit = f(own.lamps.mul(u.amount.lamps).mul(ring.add(1)));
    const lampLight = v3(vec3(...GOLD).mul(night.x.mul(night.x)).add(vec3(...WHITE).mul(night.z.mul(night.z))).mul(lit).mul(BRIGHT * 1.55));

    const grey = greyOf(paint);
    const color = v3(mix(vec3(grey), paint, own.rich).max(0));
    const result = v3(vec3(0, 0, 0).toVar());
    const set = (v: V3): void => (result as unknown as { assign(v: V3): void }).assign(v);
    const sea = f(smoothstep(3500, 5200, far));
    If(wet.greaterThan(0.5), () => {
      set(waterLight(air, p, own, { dir, at, across: f(dir.x.div(level)), rise, foam: v3(paint.sub(0.06).max(0).mul(smoothstep(0.1, 0.3, grey))), lamps: lampLight, sun: reached, sea }));
    }).Else(() => {
      const direct = f(shape.x.mul(cos(sun.mul(RAD))).add(up.mul(sin(sun.mul(RAD)).max(0))).mul(reached));
      // Lamps draw the colour out of leaves: golden light on green is golden.
      const underLamps = v3(mix(vec3(grey), paint, 0.42).mul(1.1));
      let light = v3(color.mul(v3(c.key).mul(direct).add(v3(c.fill).mul(shape.z)).add(burstLight(air, at, v3(normalize(vec3(shape.x.mul(-0.8), up.add(0.15), 0.35)))))));
      light = v3(light.add(underLamps.mul(lampLight)));
      // Lit windows, no two houses in quite the same light; and the glass that the first sun finds.
      const kind = f(bakedNoise(v3(vec3(at.x.div(23), at.y.div(31), at.z.div(23)))));
      const pane = v3(mix(vec3(1.15, 0.6, 0.2), vec3(1, 0.86, 0.62), smoothstep(0.05, 0.5, kind)));
      light = v3(light.add(pane.mul(night.y.mul(own.windows).mul(u.amount.windows).mul(ring.mul(0.35).add(1)).mul(1.15))));
      light = v3(light.add(v3(c.key).mul(night.y.mul(reached).mul(smoothstep(11, 3, sun)).mul(0.55))));
      set(light);
    });

    // The air between: haze, and over the streets the light of their lamps in it.
    const clear = clearAir(air, far, high);
    let out = distant(air, result, dir, clear);
    const hang = v3(vec3(...GOLD).mul(round.x.mul(round.x)).add(vec3(...WHITE).mul(round.z.mul(round.z))).mul(lit).mul(own.glow).mul(0.2));
    out = v3(out.add(hang.mul(mix(float(1), 0.4, wet))));
    // Where the picture ends in the sky its edge is soft.
    out = v3(mix(skyLight(air, dir), out, seen));
    return vec4(out, seen);
  });
  const shaded = v4(shade());
  const grain = fract(sin(dot(spot, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0016);
  const material = new MeshBasicNodeMaterial();
  material.name = front ? 'city' : 'city around';
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(calmNode(air, dir)).add(grain).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  material.alphaTest = 0.03;
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
  material.side = front ? DoubleSide : BackSide;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** Rio de Janeiro from its mountain: pictures worked out of the city's own maps, in which every point keeps its colour, its distance, and when the sun and which lamps reach it. */
export const cityLayer: ComponentFactory<Params> = {
  type: 'rioCity',
  version: 1,
  description: 'The city from the summit of Corcovado, lit by its own street lamps at night and by the sun in the morning: lagoon, Ipanema, the Two Brothers, the sea.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), lamps: floatUniform(p.lamps), windows: floatUniform(p.windows), glow: floatUniform(p.glow), rich: floatUniform(p.rich), mirror: floatUniform(p.water.mirror), shimmer: floatUniform(1) };
    const presence = floatUniform(1);
    const load = async (name: string, round: boolean): Promise<Maps> => Object.fromEntries(await Promise.all(KINDS.map(async (kind) => [kind, await picture(ctx, `${name}-${kind}`, { color: kind === 'paint', round, fine: kind === 'paint' ? 4 : 1 })] as const))) as unknown as Maps;
    const [ahead, around] = await Promise.all([load('city', false), load('ring', true)]);
    const group = new Group();
    group.name = 'city';
    const made = [
      { maps: ahead, front: true },
      { maps: around, front: false },
    ].map(({ maps, front }) => {
      const mesh = new Mesh(sheet(front), cityMaterial(air, p, own as unknown as Own, maps, front, f(presence)));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      // After everything that stands near, before the sky.
      mesh.renderOrder = 800;
      mesh.name = front ? 'city ahead' : 'city around';
      group.add(mesh);
      return { mesh, maps };
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, lamps: own.lamps, windows: own.windows, glow: own.glow, mirror: own.mirror, shimmer: own.shimmer },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const { mesh, maps } of made) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          for (const kind of KINDS) maps[kind].dispose();
        }
        releaseAir(ctx, air);
      },
    };
  },
};
