import { BackSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, SphereGeometry, type Texture } from 'three/webgpu';
import { Fn, abs, cameraPosition, dot, exp, float, fract, log2, max, mix, normalize, positionWorld, select, smoothstep, sqrt, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, noBloom, unrooted, z, type ComponentFactory, type EnvironmentContext } from '@game/sdk';
import { airOf, f, mistyOf, releaseAir, v2, v3, v4, type Air, type F, type Misty, type V2, type V3, type V4 } from './air';
import { airLight, blazeOf, calmNode, filmed, grainOf, skyLight } from './nodes';
import { picture } from './pictures';
import { DECKS, EYE, MOST, SKY } from './place';

/**
 * The sky over the ruins: smoke with the red sun in it, a high broken deck of cloud behind the bombs, and the low black one
 * that rolls in from the horizon and brings the rain. Both decks are real clouds that Blender has lit, one light at a time
 * (`scripts/build-skyline.ts`): every bomb, the sun, the fires of the city and the lightning light them from where they are.
 */

const RAD = Math.PI / 180;
/** From the middle of the sun's face to its edge (degrees): as large as one remembers a sun in smoke. */
const SUN = 1.35;

interface Deck {
  readonly bombs: Texture;
  readonly sun: Texture;
  readonly sky: Texture;
  readonly bolts?: Texture;
}
async function deckOf(ctx: EnvironmentContext, name: 'high' | 'storm'): Promise<Deck> {
  const [bombs, sun, sky, bolts] = await Promise.all([picture(ctx, `${name}-bombs`), picture(ctx, `${name}-sun`), picture(ctx, `${name}-sky`), name === 'storm' ? picture(ctx, 'storm-bolts') : undefined]);
  return { bombs, sun, sky, ...(bolts ? { bolts } : {}) };
}
const textures = (d: Deck): Texture[] => Object.values(d) as Texture[];

/**
 * A deck of cloud towards a direction. It lies level, so many metres over the eye, and the wind (metres a second to the right
 * and ahead) carries it: what is near passes quickly, what is far hardly moves. Its light is drawn for clouds that stand
 * still; so they drift for a while and take up the same light again, in two turns that fade into each other.
 * Gives its light and its cover (the light is what is there already, as thin as the cloud), and how many metres away it is.
 */
function deckTowards(air: Air, maps: Deck, high: number, wind: readonly [number, number], turn: number, dir: V3): { readonly light: V3; readonly cover: F; readonly ahead: F } {
  const { u } = air;
  const c = u.color;
  // Each quarter of the horizon shows the picture as in a mirror, so that it goes on without a seam.
  const sideways = step(abs(dir.z), abs(dir.x));
  const forward = f(max(abs(dir.x), abs(dir.z)).max(1e-3));
  const x = f(mix(dir.x.div(dir.z.negate().add(1e-5)), dir.z.negate().div(dir.x.add(1e-5)), sideways).clamp(-1, 1));
  const y = f(dir.y.div(forward).max(0.0025));
  const ahead = f(float(high).div(y));
  const p = f(fract(f(u.time).div(turn)));
  const later = f(fract(p.add(0.5)));
  const spotAt = (phase: F): V2 => {
    const s = f(phase.sub(0.5).mul(turn));
    const deep = f(ahead.sub(s.mul(wind[1])).max(high * 1.2));
    const [px, py] = [f(x.mul(ahead).sub(s.mul(wind[0])).div(deep)), f(float(high).div(deep))];
    return v2(vec2(px.div(SKY.side).mul(0.5).add(0.5), float(SKY.to).sub(py).div(SKY.to - SKY.from)));
  };
  const [a, b] = [spotAt(p), spotAt(later)];
  const share = f(abs(p.mul(2).sub(1)));
  const read = (map: Texture): V4 => v4(mix(texture(map, a), texture(map, b), share));
  const [bombs, sun, sky] = [read(maps.bombs), read(maps.sun), read(maps.sky)];
  const lit = v3(unrooted(v3(vec3(bombs.r, bombs.g, 0)), MOST.deck));
  const day = v3(unrooted(v3(vec3(sun.r, sun.g, 0)), MOST.deck));
  const open = v3(unrooted(v3(vec3(sky.r, sky.g, 0)), MOST.deck));
  let light = v3(blazeOf(air, 0).mul(lit.x).add(blazeOf(air, 1).mul(lit.y)).mul(0.5));
  light = v3(light.add(v3(c.sun).mul(day.x.mul(u.shares.z).add(day.y.mul(u.shares.w)))));
  light = v3(light.add(v3(c.above).mul(open.x)).add(v3(c.below).mul(open.y)));
  if (maps.bolts) {
    const inside = v3(unrooted(v3(read(maps.bolts).rgb), MOST.bolt));
    light = v3(light.add(vec3(0.84, 0.95, 1.08).mul(dot(inside, u.bolts))));
  }
  return { light, cover: f(bombs.b), ahead };
}

const skySchema = z.object({
  /** Light of the sky, and of the sun's face. */
  exposure: z.number().min(0).default(1),
  sun: z.number().min(0).default(1),
  /** How unevenly the smoke lies in it. */
  smoke: z.number().min(0).max(1).default(0.3),
});

/** The sky behind everything: smoke, the sun's face, the high clouds. */
export const skyLayer: ComponentFactory<z.infer<typeof skySchema>> = {
  type: 'skylineSky',
  version: 1,
  description: 'Smoke over the whole sky, the red sun in it and a high broken deck of cloud that every bomb lights from below.',
  schema: skySchema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { exposure: floatUniform(p.exposure), sun: floatUniform(p.sun) };
    const presence = floatUniform(1);
    const [deck, misty] = await Promise.all([deckOf(ctx, 'high'), mistyOf(ctx, air)]);
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const shade = Fn(() => {
      const t = f(u.time);
      const bands = f(bakedNoise(v3(vec3(dir.x.mul(2.4).sub(t.mul(0.004)), dir.y.mul(8.5), dir.z.mul(2.4)))).add(bakedNoise(v3(vec3(dir.x.mul(6.1).sub(t.mul(0.007)), dir.y.mul(19), dir.z.mul(6.1)))).mul(0.5)));
      let sky = v3(skyLight(air, dir).mul(bands.mul(p.smoke).add(1).max(0.3)));
      const clouds = deckTowards(air, deck, DECKS.high, [11, -3], 90, dir);
      // The sun's face: a little darker at its edge, with streaks of smoke before it.
      const toward = f(dot(dir, u.sun));
      const off = f(sqrt(toward.oneMinus().max(0).mul(2)).div(SUN * RAD));
      const streaks = f(bakedNoise(v3(vec3(dir.x.mul(34), dir.y.mul(150).add(t.mul(0.05)), 2.3))).mul(0.34).add(0.9));
      const disc = f(smoothstep(0.94, 1.04, off).oneMinus().mul(off.mul(off).mul(0.32).oneMinus().max(0)).mul(streaks));
      // Far away the clouds are lost in the smoke.
      const above = f(smoothstep(-0.005, 0.02, dir.y));
      const clear = f(exp(clouds.ahead.div(mix(float(44_000), 15_000, u.amount.storm)).negate()).mul(above));
      const there = f(clouds.cover.mul(clear));
      sky = v3(sky.mul(there.oneMinus()).add(clouds.light.mul(clear)));
      // Smoke and clouds are thin enough for it: it stands in them as a red disc, a little paler where they are thick.
      const shines = f(disc.mul(u.face).mul(there.mul(0.45).oneMinus()));
      sky = v3(mix(sky, v3(u.color.face).mul(own.sun), shines));
      return v3(sky.add(v3(airLight(air, misty, dir)).mul(shines.mul(0.7).oneMinus())));
    });
    const material = new MeshBasicNodeMaterial();
    material.name = 'skyline sky';
    material.colorNode = vec4(filmed(v3(v3(shade()).mul(own.exposure).mul(calmNode(air, dir)))).add(grainOf(v2(uv()))).max(0).mul(presence), 1);
    noBloom(material);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(new SphereGeometry(1500, 48, 32), material);
    mesh.position.set(...EYE);
    mesh.frustumCulled = false;
    mesh.renderOrder = 900;
    mesh.name = 'sky';
    return {
      object: mesh,
      reactive: { exposure: own.exposure, sun: own.sun },
      setPresence(v) {
        presence.value = v;
        mesh.visible = v > 1e-3;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        for (const map of textures(deck)) map.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};

const stormSchema = z.object({
  exposure: z.number().min(0).default(1),
  /** How far away the first of it is when it comes up over the horizon, and when it is over the viewer (metres). */
  far: z.number().positive().default(64_000),
  near: z.number().positive().default(1100),
});

/** The low clouds of the black rain: first a dark bank on the horizon, then over everything, in front of the bombs' clouds. */
export const stormLayer: ComponentFactory<z.infer<typeof stormSchema>> = {
  type: 'skylineStorm',
  version: 1,
  description: 'The low black clouds of the radioactive rain: they roll in from the horizon, glow where a bomb burns behind them, and lightning runs through them.',
  schema: stormSchema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { exposure: floatUniform(p.exposure) };
    const presence = floatUniform(1);
    const [deck, misty] = await Promise.all([deckOf(ctx, 'storm'), mistyOf(ctx, air) as Promise<Misty>]);
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const shade = Fn(() => {
      const t = f(u.time);
      const clouds = deckTowards(air, deck, DECKS.storm, [17, -9], 34, dir);
      const s = f(u.amount.storm);
      // Its edge comes towards the viewer, in rags.
      const edge = f(s.oneMinus().max(0).pow(2.3).mul(p.far).add(p.near));
      const ragged = f(bakedNoise(v3(vec3(dir.x.mul(5), dir.y.mul(11), t.mul(0.02)))).mul(0.9).add(bakedNoise(v3(vec3(dir.x.mul(13), dir.y.mul(27), t.mul(0.03)))).mul(0.45)));
      const came = f(smoothstep(-0.55, 0.65, log2(clouds.ahead.div(edge)).add(ragged)).mul(smoothstep(0.02, 0.1, s)));
      const above = f(smoothstep(-0.004, 0.012, dir.y));
      const much = f(clouds.cover.mul(came).mul(above));
      const clear = f(exp(clouds.ahead.div(mix(float(30_000), 11_500, s)).negate()));
      const level = v3(normalize(vec3(dir.x, 0.03, dir.z)));
      const own_ = v3(clouds.light.div(clouds.cover.max(0.04)));
      return vec4(mix(skyLight(air, level).mul(0.9), own_, clear).add(airLight(air, misty, dir)), much);
    });
    const shaded = v4(shade());
    const material = new MeshBasicNodeMaterial();
    material.name = 'storm clouds';
    material.colorNode = vec4(filmed(v3(v3(shaded.rgb).mul(own.exposure).mul(calmNode(air, dir)))).add(grainOf(v2(uv()))).max(0).mul(presence), 1);
    material.opacityNode = select(shaded.a.greaterThan(0.002), shaded.a, 0);
    noBloom(material);
    material.transparent = true;
    material.blending = NormalBlending;
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(new SphereGeometry(1300, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.01), material);
    mesh.position.set(...EYE);
    mesh.frustumCulled = false;
    mesh.renderOrder = -80;
    mesh.name = 'storm clouds';
    const group = new Group();
    group.add(mesh);
    return {
      object: group,
      reactive: { exposure: own.exposure },
      update() {
        mesh.visible = presence.value > 1e-3 && u.amount.storm.value > 0.02;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        for (const map of textures(deck)) map.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
