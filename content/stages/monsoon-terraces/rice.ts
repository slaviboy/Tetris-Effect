import { cameraPosition, dot, float, length, max, mix, mx_noise_float, normalize, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { light } from './light';
import { clock, gustNode, LAMPLIGHT, lampsNode, mistNode, now, once, rgb, skyLight, tint, under, written } from './nodes';
import { fringe, mirroredPlants, seedlings, type Plants } from './placing';
import { as, landOf, valley, type F, type V2, type V3 } from './valley';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const riceSchema = z.object({
  /** Blades of rice at High detail (at most), blades to a plant near by, and how far apart plants stand along a row and from row to row (units, near by). */
  blades: z.number().int().min(0).max(80_000).default(52_000),
  tuft: z.number().int().min(1).max(8).default(5),
  apart: z.tuple([z.number().positive(), z.number().positive()]).default([0.56, 0.82]),
  /** Between which distances it is set out, and the height of a plant. */
  reach: pair(36, 150),
  height: pair(0.4, 0.62),
  /** Open water that nobody plants, each [x, z, radius] on the one step that lies there: the wallow of the buffalo and the pond under the stilt house (slots.json). */
  fallow: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).max(12).default([[30.6, -33.8, 9], [-73.8, -92.7, 7]]),
  /** Grass on the banks: tufts at High detail, how far apart, between which distances, its height, and how much wider than the rice. */
  grass: z
    .object({ blades: z.number().int().min(0).max(60_000).default(18_000), apart: z.number().positive().default(0.055), reach: pair(36, 190), height: pair(0.22, 0.66), wide: z.number().positive().default(1.7) })
    .prefault({}),
  /** Blades near the viewer that are seen upside down in the water as well: how many at High detail, how far, and how clearly. */
  mirrored: z.object({ blades: z.number().int().min(0).max(30_000).default(7000), far: z.number().default(82), clear: z.number().min(0).max(1).default(0.42) }).prefault({}),
  /** Width of a blade (units); it grows a little with distance, where a blade stands for its neighbours. */
  width: z.number().positive().default(0.066),
  /** Colours of the young rice and of the grass, as they look by full daylight (each plant somewhere between the two). */
  rice: z.tuple([zColor, zColor]).default(['#86ab3e', '#d2e078']),
  weeds: z.tuple([zColor, zColor]).default(['#5d6e30', '#9d9c52']),
  /** Light: of the whole sky at night and by day; of the moon, the dawn and the sun through the blades; of a lantern carried by; of a clear's front. */
  ambient: pair(0.95, 0.9),
  /** How much of its colour a plant loses at night, when the eye sees no colours. */
  pale: z.number().min(0).max(1).default(0.42),
  moon: z.number().min(0).default(0.95),
  dawn: z.number().min(0).default(0.3),
  sun: z.number().min(0).default(0.62),
  lamp: z.number().min(0).default(1.5),
  sheen: z.number().min(0).default(0.7),
  /** Wind: how far a blade leans in a full wind (share of its height), how large the waves are that run over the fields (units), their speed, and what a gust and a clear's front add. */
  sway: z.number().min(0).default(0.7),
  waves: z.number().positive().default(11),
  pace: z.number().default(3.4),
  gust: z.number().min(0).default(0.95),
  front: z.number().min(0).default(1.15),
});
export type RiceParams = z.infer<typeof riceSchema>;

const KIND = { rice: 0, grass: 1, mirrored: 2 } as const;

/**
 * The young rice in its rows and the grass on the banks: every blade a dot drawn out to a short
 * stroke. A field is there once it has been planted. Wind runs over all of it in waves, so that
 * neighbours bend together, and the front of a clear lays it down outward as it passes. One draw
 * call; the near blades have their reflections in the same cloud.
 */
export const monsoonRice: ComponentFactory<RiceParams> = {
  type: 'monsoonRice',
  version: 1,
  description: 'Seedlings in rows on the flooded steps, planted field by field as the run goes on, and wet grass along the banks.',
  schema: riceSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land, look } = landOf(v, 'monsoonRice');
    const share = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const calm = ctx.quality.reducedMotion ? 0.33 : 1;
    const rice = seedlings(land, share(p.blades), { near: p.reach[0], far: p.reach[1], along: p.apart[0], between: p.apart[1], height: p.height, blades: p.tuft, fallow: p.fallow, seed: 19 });
    const grass = fringe(land, share(p.grass.blades), { near: p.grass.reach[0], far: p.grass.reach[1], along: p.grass.apart, height: p.grass.height, seed: 23 });
    const twins = mirroredPlants(land, rice, { far: p.mirrored.far, most: share(p.mirrored.blades), seed: 27 });

    const count = rice.count + grass.count + twins.length;
    const home = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const extra = new Float32Array(count * 4);
    const extraB = new Float32Array(count * 4);
    const rand = seeded(47);
    const palette = { rice: p.rice.map(light), weeds: p.weeds.map(light) };
    let n = 0;
    const put = (plants: Plants, i: number, kind: number, tone: readonly (readonly [number, number, number])[], far: number): void => {
      const away = plants.away[i] as number;
      home.set(plants.foot.subarray(i * 3, i * 3 + 3), n * 3);
      extra.set(plants.form.subarray(i * 4, i * 4 + 4), n * 4);
      sizes[n] = p.width * (kind === KIND.grass ? p.grass.wide : 1) * (0.8 + rand() * 0.4) * Math.pow(Math.max(1, away / 58), 0.62);
      const t = rand();
      const [a, b] = tone as [readonly [number, number, number], readonly [number, number, number]];
      for (let c = 0; c < 3; c++) colors[n * 3 + c] = (a[c] as number) + ((b[c] as number) - (a[c] as number)) * t;
      // Far off they thin out into the colour the water takes from them.
      const fade = 1 - Math.min(1, Math.max(0, (away - far * 0.66) / (far * 0.34)));
      extraB.set([kind, fade * fade * (3 - 2 * fade), rand(), 0], n * 4);
      n++;
    };
    for (let i = 0; i < rice.count; i++) put(rice, i, KIND.rice, palette.rice, p.reach[1]);
    for (let i = 0; i < grass.count; i++) put(grass, i, KIND.grass, palette.weeds, p.grass.reach[1]);
    for (const i of twins) put(rice, i, KIND.mirrored, palette.rice, p.mirrored.far);

    const u = { sway: floatUniform(1), sheen: floatUniform(p.sheen) };
    const read = once((d: DotNodes) => {
      const twin = as<F>(step(KIND.mirrored - 0.5, d.extraB.x));
      const planted = as<F>(v.u.planted);
      const order = d.extra.w;
      const grown = as<F>(max(smoothstep(order.mul(0.96), order.mul(0.96).add(0.04), planted), step(order, -0.5)));
      // What was planted first has grown a little by the end of the run.
      const high = as<F>(d.extra.x.mul(grown).mul(max(planted.sub(order.max(0)), 0).mul(0.35).add(0.88)));
      // Waves of wind over the fields, a flutter of each blade's own, a gust, and the clear's front.
      const at = d.home;
      const run = vec2(clock.mul(p.pace), clock.mul(p.pace * 0.35));
      const wave = mx_noise_float(vec3(at.xz.sub(run).div(p.waves), clock.mul(0.13)));
      const flutter = sin(clock.mul(2.9).add(d.extraB.z.mul(40)).add(at.x.mul(0.6))).mul(0.06);
      const lean = wave.mul(0.75).add(0.4).max(0).add(flutter).mul(as<F>(v.u.wind)).mul(u.sway).mul(p.sway * calm);
      const origin = frameUniforms.waveOrigin;
      const outward = as<V2>(normalize(at.xz.sub(origin.xz).add(vec2(0.001, 0))));
      const bend = as<V2>(
        vec2(lean, lean.mul(0.35))
          .add(vec2(as<F>(v.u.gust.y).mul(gustNode(v, at)).mul(p.gust * calm), 0))
          .add(outward.mul(clearFrontMotion(at).mul(p.front))),
      );
      const soft = as<V2>(bend.div(length(bend).mul(0.7).add(1)));
      const tip = as<V3>(vec3(d.extra.y.mul(grown).add(soft.x.mul(high)), high.mul(dot(soft, soft).mul(-0.4).add(1)), d.extra.z.mul(grown).add(soft.y.mul(high))));
      // In the water: from the foot to where the eye meets the mirrored tip on the surface.
      const above = cameraPosition.y.sub(at.y).max(0.5);
      const meets = mix(cameraPosition.xz, at.xz.add(tip.xz), above.div(above.add(tip.y)));
      const down = as<V3>(vec3(meets.x.sub(at.x), 0, meets.y.sub(at.z)));
      const blade = as<V3>(mix(tip, down, twin));
      return { twin, grown, high, blade };
    });

    const cloud = dotCloud({
      positions: home,
      sizes,
      colors,
      extra,
      extraB,
      seed: 11,
      blend: 'normal',
      // The world's own mist is in the colour already.
      haze: { color: '#000000', density: 1e-7 },
      name: 'rice:particles',
      position: (d) => {
        const o = read(d);
        const mid = d.home.add(o.blade.mul(0.5));
        // A stroke on the water is lifted towards the eye by its own length, or the water would hide its lower half.
        const up = normalize(cameraPosition.sub(d.home)).mul(length(o.blade).mul(0.55).add(0.08));
        return mid.add(up.mul(o.twin)) as never;
      },
      stretch: (d) => read(d).blade as never,
      scale: (d) => step(0.02, read(d).grown) as never,
      opacity: (d) => {
        const o = read(d);
        return d.extraB.y.mul(smoothstep(0, 0.5, o.grown)).mul(mix(float(0.94), float(p.mirrored.clear), o.twin)) as never;
      },
      light: (d, at) => {
        const o = read(d);
        const [toDawn, toDay] = now;
        const sky = skyLight(v, look, 0.5).mul(mix(float(p.ambient[0]), float(p.ambient[1]), toDay));
        // Blades are thin: moon, dawn and sun shine through them towards the viewer.
        const moon = tint(look.moon.color).mul(under(at, look.moon.azimuth, 14).mul(0.85).add(0.15).mul(p.moon * 0.3).mul(toDawn.oneMinus()).mul(v.u.open.mul(0.8).add(0.2)));
        const dawn = tint(look.dawn.lit).mul(under(at, look.sun.azimuth, 8).mul(0.8).add(0.2).mul(p.dawn).mul(toDawn).mul(toDay.oneMinus()));
        const sun = tint(look.sun.color).mul(under(at, look.sun.azimuth, 6).mul(0.7).add(0.3).mul(p.sun).mul(toDay));
        const lamp = rgb(LAMPLIGHT).mul(lampsNode(v, at, 2.8).mul(p.lamp));
        const passing = clearFront(at).mul(u.sheen);
        const grey = vec3(dot(d.color, vec3(0.2126, 0.7152, 0.0722)));
        const own = mix(d.color, grey, toDawn.mul(-0.6).add(1).sub(toDay.mul(0.4)).mul(p.pale));
        const lit = own.mul(sky.add(moon).add(dawn).add(sun)).add(d.color.mul(lamp)).mul(passing.add(1)).mul(o.twin.mul(-0.35).add(1));
        const mist = mistNode(v, look, at);
        return written(as<V3>(mix(mist.color, lit, mist.clear))) as never;
      },
    });
    return {
      object: cloud.object,
      reactive: { brightness: cloud.reactive.brightness, sway: u.sway, sheen: u.sheen },
      setPresence: cloud.setPresence,
      dispose: cloud.dispose,
    };
  },
};
