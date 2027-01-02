import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, mix, normalize, positionWorld, smoothstep, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, greyOf, noBloom, paintedView, unrooted, z, type ComponentFactory } from '@game/sdk';
import { FRONTS, airOf, f, mistyOf, releaseAir, sharedMap, v2, v3, v4, type Air, type F, type Misty, type V3 } from './air';
import { FLAMES, airLight, blazeOf, calmNode, cloudsOver, distant, filmed, firesAt, flickerAt, grainOf, skyLight } from './nodes';
import { picture } from './pictures';
import { CITY, EYE, HIGH, MOST, REACH, WET } from './place';

/**
 * The ruined city. Blender has drawn it once from the viewer's eye out of scans of real ruins, one light at a time
 * (`scripts/build-skyline.ts`): here every light has the strength the moment gives it. When it rains the streets darken,
 * their hollows and the craters fill, and the water mirrors what burns; a blast runs through it as a wall of dust.
 */

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Colours of the walls: 1 as they were scanned. */
  rich: z.number().min(0).default(0.92),
  /** What fires, bombs and the sun throw on things. */
  fires: z.number().min(0).default(1),
  bombs: z.number().min(0).default(1),
  sun: z.number().min(0).default(1),
  /** How strongly wet streets mirror. */
  mirror: z.number().min(0).default(1),
  /** The sickly light in the water (green of uranium glass). */
  sick: z.array(z.number()).length(3).default([0.011, 0.034, 0.005]),
});
type Params = z.infer<typeof schema>;

const OWN = { paint: 'city-paint', open: 'city-open', sun: 'city-sun', left: 'city-left', right: 'city-right', near: 'city-near', wet: 'wet-open', shine: 'wet-sun', flare: 'wet-bomb' } as const;
type Maps = Readonly<Record<keyof typeof OWN | 'place', Texture>>;

const VIEW = paintedView(CITY, { eye: EYE, reach: REACH });
/** How far off the picture stands (the world's units straight ahead). */
const DEEP = 1100;
/** Metres straight ahead at which it is right when it is not searched, for a graphics card with little time. */
const MIDDLE = 95;

interface Own {
  readonly exposure: F;
  readonly fires: F;
  readonly bombs: F;
  readonly mirror: F;
  readonly sick: F;
}

/**
 * How much dust a blast has in the air at a place (`at` in metres from the eye, `metres` away, `high` over the street): a
 * wall of it that rolls in, torn at its edge and boiling up, and what hangs there after it in drifting banks.
 */
function dustOf(air: Air, at: V3, metres: F, high: F): F {
  const t = f(air.u.time);
  // What one sees of it stands before the houses, not on their walls.
  const [x, y, z_] = [f(at.x.mul(0.7)), f(at.y.mul(0.7)), f(at.z.mul(0.7))];
  const rolls = f(bakedNoise(v3(vec3(x.div(44), y.div(30).sub(t.mul(0.42)), z_.div(44).add(t.mul(0.2))))));
  const torn = f(bakedNoise(v3(vec3(x.div(15).add(t.mul(0.13)), y.div(10).sub(t.mul(0.75)), z_.div(15)))));
  const billow = f(rolls.mul(0.8).add(torn.mul(0.55)));
  let sum = f(float(0));
  for (let k = 0; k < FRONTS; k++) {
    const w = v4(air.u.fronts.element(k));
    const behind = f(metres.sub(w.x).add(billow.mul(w.x.max(0).mul(0.07).add(44))));
    const wide = f(w.x.max(0).mul(0.085).add(40));
    const wall = f(exp(behind.div(wide).pow(2).negate()).mul(smoothstep(-60, 120, w.x)).mul(billow.mul(1.3).add(0.95).max(0.1)));
    const after = f(smoothstep(0, 110, behind).mul(exp(behind.max(0).div(-740 * 2.3))).mul(billow.mul(1.5).add(0.9).max(0)));
    sum = f(sum.add(wall.mul(1.35).add(after.mul(0.25)).mul(w.y)));
  }
  // It boils up in heads, and between them one sees over it.
  return f(sum.mul(exp(high.max(0).div(rolls.mul(26).add(30).max(10)).negate())).min(2.1));
}

function cityMaterial(air: Air, p: Params, own: Own, maps: Maps, misty: Misty, presence: F, steps: number): MeshBasicNodeMaterial {
  const { u } = air;
  const [c, a] = [u.color, u.amount];
  const t = f(u.time);
  const shade = Fn(() => {
    const s = VIEW.look({ place: maps.place, near: maps.near, steps, nearest: () => 1 / 48, middle: MIDDLE });
    const taken = (map: Texture, finer = 0): V3 => v3(v4(texture(map, s.spot).level(s.coarse.sub(finer).max(0))).rgb);
    const scanned = taken(maps.paint);
    const openly = taken(maps.open);
    const seen = f(openly.z);
    const open = unrooted(openly, MOST.open);
    const sun = unrooted(taken(maps.sun), MOST.sun);
    const [left, right] = [unrooted(taken(maps.left, 1), MOST.bomb), unrooted(taken(maps.right, 1), MOST.bomb)];
    const high = f(s.at.y.add(HIGH));
    const wet = f(a.wet);

    // Everything that shines on it.
    const flicker = f(flickerAt(air, s.at).mul(firesAt(air, f(s.at.x))).mul(own.fires).mul(p.fires));
    const flames = v3(vec3(...FLAMES).mul(flicker));
    let light = v3(v3(c.sky).mul(open.x).add(v3(c.glow).mul(open.y)));
    light = v3(light.add(v3(c.sun).mul(sun.x.mul(u.shares.x).add(sun.y.mul(u.shares.y))).mul(p.sun)));
    light = v3(light.add(flames.mul(sun.z)));
    const bombs = (v: V3, k: number): V3 => v3(v3(v4(u.bombs.element(k * 3)).rgb).mul(v.x).add(v3(v4(u.bombs.element(k * 3 + 1)).rgb).mul(v.y)).add(v3(v4(u.bombs.element(k * 3 + 2)).rgb).mul(v.z)));
    light = v3(light.add(bombs(left, 0).add(bombs(right, 1)).mul(own.bombs).mul(p.bombs)));

    // Wet stone is darker and its colours are deeper.
    const soaked = f(wet.mul(smoothstep(40, 0, high).mul(0.2).add(0.34)));
    const paint = v3(mix(vec3(greyOf(scanned)), scanned, wet.mul(0.14).add(p.rich)).max(0).mul(soaked.oneMinus()));

    // What the water mirrors. It gathers where the ground is lowest; rain and wind move it.
    const half = f(s.coarse.sub(1).max(0));
    const spot = v2(vec2(s.x.div(WET.side).mul(0.5).add(0.5), float(WET.to).sub(s.y).div(WET.to - WET.from)));
    const inside = f(step(0, spot.y));
    const stirred = f(f(u.rain).mul(0.55).add(f(a.wind).mul(0.14)).add(0.04));
    const wave = v2(vec2(bakedNoise(v3(vec3(s.at.x.mul(1.3), s.at.z.mul(0.9), t.mul(2.1)))), bakedNoise(v3(vec3(s.at.x.mul(1.1).add(5.3), s.at.z.mul(0.8), t.mul(2.5).add(3))))).mul(vec2(0.3, 1)).mul(stirred).div(s.far).mul(0.9));
    const away = v2(spot.add(vec2(wave.x.div(2 * WET.side), wave.y.div(WET.to - WET.from))));
    const mirrored = (map: Texture): V3 => unrooted(v3(v4(texture(map, away).level(half)).rgb), MOST.wet);
    const [skyward, sunward, flare] = [mirrored(maps.wet), mirrored(maps.shine), mirrored(maps.flare)];
    const pool = f(v4(texture(maps.shine, spot).level(half)).z);
    const lake = f(smoothstep(wet.mul(-1.13).add(1.07), wet.mul(-1.13).add(1.27), pool));
    const share = f(lake.max(wet.mul(wet).mul(0.72)).mul(inside));
    const below = v3(vec3(f(s.dir.x).add(wave.x.mul(5)), f(s.dir.y).negate().add(wave.y.mul(5)).max(0.03), s.dir.z));
    let mirror = v3(v3(skyLight(air, below).mul(0.6).add(cloudsOver(air, below))).mul(skyward.x).add(v3(c.glow).mul(skyward.y)).add(flames.mul(skyward.z)));
    mirror = v3(mirror.add(v3(c.sun).mul(sunward.x.mul(u.shares.x).add(sunward.y.mul(u.shares.y)))));
    mirror = v3(mirror.add(blazeOf(air, 0).mul(flare.x)).add(blazeOf(air, 1).mul(flare.y)));
    // Drops that hit it flash up for a moment.
    const splash = f(smoothstep(0.42, 0.66, bakedNoise(v3(vec3(s.at.x.mul(4.7), s.at.z.mul(3.1), t.mul(6.5))))).mul(u.rain).mul(0.9).add(1));
    mirror = v3(mirror.mul(splash).mul(own.mirror).mul(p.mirror).mul(share));
    // And where it stands it glows in slow veins, hardly to be seen: this rain is not clean.
    const slow = f(bakedNoise(v3(vec3(s.at.x.mul(0.42), s.at.z.mul(0.42), t.mul(0.05)))));
    const fine = f(bakedNoise(v3(vec3(s.at.x.mul(1.5).add(slow.mul(1.7)), s.at.z.mul(1.5), t.mul(0.09)))));
    const veins = f(slow.add(fine.mul(0.45)).abs().mul(1.9).oneMinus().max(0).pow(3));
    const sick = f(lake.mul(inside).mul(a.sick).mul(own.sick).mul(veins.mul(1.5).add(0.16)));
    mirror = v3(mirror.add(vec3(...(p.sick as [number, number, number])).mul(sick)));

    const dust = dustOf(air, s.at, s.far, high);
    const out = v3(distant(air, v3(paint.mul(light).add(mirror)), s.dir, s.far, dust).add(airLight(air, misty, s.dir)));
    return vec4(out, seen);
  });
  const shaded = v4(shade());
  const look = v3(normalize(positionWorld.sub(cameraPosition)));
  const material = new MeshBasicNodeMaterial();
  material.name = 'ruined city';
  material.colorNode = vec4(filmed(v3(v3(shaded.rgb).mul(own.exposure).mul(calmNode(air, look)))).add(grainOf(v2(uv()))).max(0).mul(presence), 1);
  material.opacityNode = shaded.a;
  material.alphaTest = 0.01;
  noBloom(material);
  material.transparent = true;
  material.blending = NormalBlending;
  material.side = DoubleSide;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** The city after the bombs. */
export const cityLayer: ComponentFactory<Params> = {
  type: 'skylineCity',
  version: 1,
  description: 'The bombed city seen from high up in a gutted tower: scans of real ruins lit by fires, bombs, a red sun and lightning; its streets and craters fill with rain and mirror it all.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), fires: floatUniform(1), bombs: floatUniform(1), mirror: floatUniform(1), sick: floatUniform(1) };
    const presence = floatUniform(1);
    const [misty, place, ...rest] = await Promise.all([mistyOf(ctx, air), sharedMap(ctx, air, 'place'), ...Object.entries(OWN).map(async ([kind, name]) => [kind, await picture(ctx, name, { color: kind === 'paint', plain: kind === 'near' })] as const)]);
    const maps = { place, ...Object.fromEntries(rest) } as unknown as Maps;
    const steps = ctx.quality.detail === 'low' ? 0 : ctx.quality.detail === 'medium' ? 6 : 9;
    const mesh = new Mesh(VIEW.walls(DEEP), cityMaterial(air, p, own as unknown as Own, maps, misty, f(presence), steps));
    mesh.position.set(...EYE);
    mesh.frustumCulled = false;
    // After the sky and the clouds of the bombs, before smoke and flames.
    mesh.renderOrder = -60;
    mesh.name = 'ruined city';
    const group = new Group();
    group.add(mesh);
    return {
      object: group,
      reactive: { exposure: own.exposure, fires: own.fires, bombs: own.bombs, mirror: own.mirror, sick: own.sick },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        mesh.geometry.dispose();
        mesh.material.dispose();
        // The shared ones belong to all layers and go with the last of them.
        for (const kind of Object.keys(OWN) as (keyof typeof OWN)[]) maps[kind].dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
