import { atan, dot, float, floor, fract, fwidth, length, max, mix, normalize, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { floatUniform, frameUniforms, landNoise, loadRelief, overTheLand, reliefDome, throughHaze, z, zColor, type ComponentFactory, type ReliefFacts, type ReliefPoint } from '@prismfall/sdk';
import { EYE, airOf, as, releaseAir, type Air, type F, type V2, type V3 } from './air';
import { colorOf } from './hours';
import { calmNode, rgb, skyLight } from './nodes';
import facts from './textures/relief.json';

/**
 * The Sandia Mountains behind Albuquerque, out of the heights of the U.S. Geological Survey
 * (`relief.json`, `scripts/build-relief.ts`): seen from the west bank of the Rio Grande at the end
 * of October, when the sun comes up over the low hills to the right of them. At their foot lies the
 * city: before dawn a carpet of lights along its streets.
 */

export const mountainSchema = z.object({
  /** The haze over the valley: how much a kilometre of it takes away at night and in the morning, and the height over which it thins out (metres). */
  haze: z.object({ night: z.number().min(0).default(0.03), day: z.number().min(0).default(0.082), high: z.number().positive().default(620) }).prefault({}),
  /** Their own colour against the light: how bright beside the forest's, and how much sun lies on what it reaches. */
  body: z.number().min(0).default(1.5),
  sun: z.number().min(0).default(0.55),
  /** The lights of the city: how bright, their two colours, and the hours between which they go out. */
  city: z.object({ light: z.number().min(0).default(1.5), lamps: zColor.default('#ff9c48'), white: zColor.default('#dfe8ff'), out: z.tuple([z.number(), z.number()]).default([0.42, 0.72]) }).prefault({}),
});
export type MountainParams = z.infer<typeof mountainSchema>;

/** Degrees straight ahead lies from north, and heights (metres above the sea): the viewer's eye, the valley floor, the top of the mist, the upper edge of the city. */
export const PLACE = { bearing: 95.5, eye: (facts as ReliefFacts).eye, floor: 1528, mist: 1552, edge: 1860 } as const;

/** The lights: one at most in every small cell of the picture, thick along the streets, thin between them. */
function cityLights(p: MountainParams, at: ReliefPoint, dir: V3): V3 {
  // Cells in directions, so that a light keeps its size however flat the ground lies to the eye.
  const spot = as<V2>(vec2(atan(dir.x, dir.z.negate()).mul(260), dir.y.div(length(dir.xz)).mul(380)));
  const cell = as<V2>(floor(spot));
  const chance = (a: number, b: number): F => as<F>(fract(sin(dot(cell, vec2(a, b))).mul(43758.5453)));
  const [r0, r1, r2] = [chance(127.1, 311.7), chance(269.5, 183.3), chance(113.5, 271.9)];
  const off = fract(spot).sub(vec2(r1.mul(0.5).add(0.25), r2.mul(0.5).add(0.25)));
  // Never smaller than the picture can show: it would flicker.
  const wide = max(fwidth(spot.x).mul(0.8), 0.13);
  const dot1 = smoothstep(1, 0.25, length(off.div(vec2(wide, wide.mul(1.35)))));
  // The main streets lie a mile and half a mile apart, east to west and north to south.
  const turn = (PLACE.bearing * Math.PI) / 180;
  const [east, north] = [at.at.x.mul(-Math.cos(turn)).sub(at.at.z.mul(Math.sin(turn))), at.at.x.mul(-Math.sin(turn)).sub(at.at.z.mul(Math.cos(turn)))];
  const street = (v: F, every: number): F => {
    const w = max(as<F>(fwidth(v)).mul(0.9), 26);
    return as<F>(smoothstep(w, w.mul(0.3), as<F>(v.div(every).fract().sub(0.5).abs().mul(every))));
  };
  const lined = max(street(as<F>(north), 805), street(as<F>(east), 805).mul(0.6));
  const built = smoothstep(PLACE.edge, PLACE.edge - 90, at.high).mul(smoothstep(PLACE.mist - 6, PLACE.mist + 26, at.high)).mul(smoothstep(0.955, 0.985, at.normal.y)).mul(smoothstep(21_000, 15_000, at.far));
  const there = smoothstep(0, 0.02, lined.mul(0.85).add(0.1).add(landNoise(at, 1500, 5).mul(0.1)).sub(r0));
  const blink = sin(as<F>(frameUniforms.time).mul(r1.mul(2.6).add(1.1)).add(r2.mul(43))).mul(0.16).add(0.84);
  const color = mix(rgb(...colorOf(p.city.lamps).toArray()), rgb(...colorOf(p.city.white).toArray()), smoothstep(0.66, 0.7, r2));
  return as<V3>(color.mul(dot1.mul(there).mul(built).mul(blink).mul(r1.mul(r1).mul(1.2).add(0.4)).mul(lined.mul(0.9).add(0.5))));
}

/** The colour of the land at a point: its own against the light, then the air before it. */
function shade(air: Air, p: MountainParams, at: ReliefPoint, dir: V3, lens: number, own: { light: F; city: F }): V3 {
  const { u } = air;
  const c = u.color;
  const hour = as<F>(u.hour);
  const flat = as<V3>(normalize(vec3(dir.x, float(0.012), dir.z)));
  // Granite where it is steep, juniper and pine on what is not; gullies are darker than ribs.
  const steep = smoothstep(0.86, 0.6, at.normal.y);
  const grown = landNoise(at, 420, 1).mul(0.5).add(landNoise(at, 130, 2).mul(0.35));
  const tone = as<V3>(mix(rgb(0.92, 1, 1.04), rgb(1.5, 1.24, 1.2), steep.mul(0.8)).mul(grown.mul(0.34).add(1)).mul(at.hollow.mul(-0.5).add(1).max(0.3)));
  const sunDegrees = as<F>(u.height.mul(lens));
  const faced = max(dot(at.normal, u.sun), 0).mul(overTheLand(sunDegrees, at.beforeSun)).mul(p.sun);
  // The sky behind the viewer lights what is turned to it: that shows ribs and gullies on a face that has no sun yet.
  const above = at.open.mul(max(dot(at.normal, vec3(-0.46, 0.4, 0.79)), 0).mul(1.5).add(0.18));
  const body = as<V3>(as<V3>(c.land).mul(tone).mul(above).mul(p.body).add(as<V3>(c.key).mul(tone).mul(faced)));
  // The valley's haze takes the colour of the sky behind it, and lies thick over the mist.
  const clear = throughHaze(at, PLACE.eye, PLACE.floor, as<F>(mix(float(p.haze.night), float(p.haze.day), hour)), p.haze.high);
  const veil = as<V3>(mix(c.far, skyLight(air, flat), 0.72));
  const low = smoothstep(PLACE.mist + 60, PLACE.mist - 12, at.high.add(landNoise(at, 700, 6).mul(20)));
  const land = as<V3>(mix(mix(veil, body, clear), as<V3>(mix(c.far, c.crest, 0.25)), low));
  // Above it the damp air holds a little of its light.
  const dome = dir.y.max(0).mul(-34).exp().mul(at.seen).mul(smoothstep(PLACE.edge + 400, PLACE.edge - 200, at.high)).mul(0.03);
  const lit = cityLights(p, at, dir).add(rgb(...colorOf(p.city.lamps).toArray()).mul(dome)).mul(low.oneMinus()).mul(smoothstep(p.city.out[1], p.city.out[0], hour)).mul(p.city.light).mul(own.city);
  return as<V3>(land.mul(own.light).add(lit).mul(calmNode(air, flat)));
}

/** The mountains, on a dome behind everything but the sky. One draw call. */
export const mountainLayer: ComponentFactory<MountainParams> = {
  type: 'dawnMountains',
  version: 1,
  description: 'The Sandia Mountains out of survey heights, dark against the dawn, with the lights of Albuquerque at their foot.',
  schema: mountainSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const known = facts as ReliefFacts;
    const relief = await loadRelief(ctx, known);
    const own = { light: floatUniform(1), city: floatUniform(1) };
    const dome = reliefDome(relief, (at, dir) => shade(air, p, at, dir, known.lens ?? 1, own), { eye: [EYE.x, EYE.y, EYE.z] });
    dome.object.name = 'mountains';
    return {
      object: dome.object,
      reactive: { light: own.light, city: own.city },
      setPresence(value) {
        dome.setPresence(value);
      },
      dispose() {
        dome.dispose();
        relief.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
