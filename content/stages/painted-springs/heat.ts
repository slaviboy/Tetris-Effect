import { cos, exp, fract, mix, sin, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, environmentUniforms, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { DEG, EYE, lerp, streamAngle, type Basin } from './basin';
import { poolShares } from './pools';
import { calmNode, down, f, heatNode, rampNode, up, v3 } from './nodes';
import { joinSprings, leaveSprings, type Springs } from './shared';
import type { FieldSample, ThermalField } from './thermal';

/**
 * What rises from the water. By night it is heat: motes that leave the surface at its temperature
 * and cool as they climb, from white-gold through orange and magenta to violet, where they go out.
 * By day the same motes are the first fine drops of the steam, white, and still tinted near the
 * water by the colour below them. They leave from a number of places on the water in strands spun
 * of a few fibres, all of them carried by one field of eddies, so a strand winds, parts and
 * unravels like smoke. The glow they float in is the steam's (steam.ts).
 */
const schema = z.object({
  /** Motes at High. */
  count: z.number().int().min(0).max(120_000).default(58_000),
  /** Strands they rise in, on all pools, steps and vents together, and the fibres each is spun of. */
  strands: z.number().int().min(1).max(600).default(64),
  fibres: z.number().int().min(1).max(12).default(6),
  /** Height the warmest strands climb to over the great spring, units (others in proportion to their pool), and the seconds it takes. */
  height: z.number().positive().default(47),
  seconds: z.number().positive().default(15),
  /** Width of a strand at the water and at its end. */
  width: z.tuple([z.number().min(0), z.number().min(0)]).default([0.7, 7.6]),
  /** The shared eddies: size, reach at the top of the climb (units), and how fast they change; and the small ones that curl the fibres. */
  eddies: z
    .object({ size: z.number().positive().default(26), reach: z.number().min(0).default(8.5), speed: z.number().default(0.3), curl: z.tuple([z.number().positive(), z.number().min(0)]).default([8.5, 2.3]) })
    .prefault({}),
  /** How fast a mote cools on its way (1 = evenly). */
  cooling: z.number().positive().default(1.05),
  /** Apparent diameter in pixels of a 1080-line picture, smallest and largest. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.7, 4.4]),
  heatLight: z.number().min(0).default(1.1),
  dayLight: z.number().min(0).default(0.24),
  /** Warm vents on the hidden slope below the viewer, [x, z]: their strands rise close by on both sides. */
  near: z.array(z.tuple([z.number(), z.number()])).max(12).default([[-29, -8], [-38, -21], [24, -1], [34, -8]]),
});
type Params = z.infer<typeof schema>;

export interface Strand {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Temperature it leaves with. */
  readonly heat: number;
  readonly height: number;
  readonly seconds: number;
  /** Its width beside that of a strand over the great spring. */
  readonly width: number;
  /** Share of the motes. */
  readonly weight: number;
}

/** Where the strands leave the water: mostly over the hot middle of each pool, some along the warm steps, one from each vent. */
export function seedStrands(basin: Pick<Basin, 'pools' | 'vents' | 'mound' | 'height'>, field: ThermalField, p: Pick<Params, 'strands' | 'height' | 'seconds' | 'near'>): Strand[] {
  const rand = seeded(5077);
  const out: Strand[] = [];
  const s: FieldSample = { t: 0, grain: 0, wet: 0, cover: 0 };
  const shares = poolShares(basin.pools);
  const great = basin.pools[0]?.radius ?? 1;
  const onPools = Math.round(p.strands * 0.66);
  basin.pools.forEach((q, i) => {
    const n = Math.max(2, Math.round(onPools * (shares[i] as number)));
    // A smaller pool sends its warmth less high, though not in proportion: far ones would hardly show.
    const size = Math.sqrt(q.radius / great);
    for (let k = 0; k < n; k++) {
      const a = ((k + rand() * 0.8) / n) * Math.PI * 2 * 3.236;
      const rho = Math.sqrt((k + 0.3 + rand() * 0.5) / n) * 0.9;
      field.sample(a - q.turn * DEG, rho, s);
      const heat = s.t * q.heat;
      out.push({
        x: q.x + Math.cos(a) * rho * q.radius,
        y: q.level + 0.2,
        z: q.z + Math.sin(a) * rho * q.radius,
        heat,
        height: p.height * size * lerp(0.3, 1.05, heat) * (0.75 + rand() * 0.45),
        seconds: p.seconds * lerp(0.75, 1, size) * (0.85 + rand() * 0.35),
        width: size * (0.7 + rand() * 0.7),
        weight: ((shares[i] as number) / n) * (0.6 + 0.8 * heat),
      });
    }
  });
  const { mound } = basin;
  const steps = Math.max(1, Math.round(p.strands * 0.22));
  for (let k = 0; k < steps; k++) {
    const step = Math.floor(rand() ** 1.2 * (mound.steps.length - 3));
    const r = mound.rivulets[Math.floor(rand() * mound.rivulets.length)] as (typeof mound.rivulets)[number];
    const from = mound.lip(step, r.angle) - 2;
    const at = mound.world(from, streamAngle(r, from));
    if (at.x < 16 || at.z > 0) continue;
    out.push({ x: at.x, y: basin.height(at.x, at.z) + 0.2, z: at.z, heat: mound.heat(step) * 0.95, height: p.height * 0.3 * (0.7 + rand() * 0.6), seconds: p.seconds * 0.7, width: 0.5, weight: 0.006 });
  }
  for (const v of basin.vents) out.push({ x: v.x, y: v.y, z: v.z, heat: 1, height: 9 + v.height * 0.3, seconds: p.seconds * 0.8, width: 0.55, weight: 0.012 });
  for (const [x, zz] of p.near) out.push({ x, y: basin.height(x, zz) + 0.2, z: zz, heat: 0.9, height: p.height * 0.75, seconds: p.seconds * 1.1, width: 0.55, weight: 0.026 });
  return out;
}

/** The motes of the strands: every value the shader needs. */
export function seedMotes(springs: Pick<Springs, 'basin' | 'field' | 'windAt'>, p: Params, count: number): { count: number; positions: Float32Array; sizes: Float32Array; colors: Float32Array; extra: Float32Array; extraB: Float32Array } {
  const strands = seedStrands(springs.basin, springs.field, p);
  const total = strands.reduce((a, s) => a + s.weight, 0) || 1;
  const rand = seeded(611);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(Math.PI * 2 * rand());
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  let i = 0;
  strands.forEach((s, k) => {
    const n = k === strands.length - 1 ? count - i : Math.min(count - i, Math.round((count * s.weight) / total));
    const pixel = Math.hypot(s.x - EYE.x, s.y + s.height * 0.4 - EYE.y, s.z - EYE.z) / 1410;
    const wind = springs.windAt(s.x, s.z);
    const twist = rand() * Math.PI * 2;
    const fibres = Array.from({ length: p.fibres }, () => gauss() * 0.6);
    // A strand is not even: it leaves the water in breaths.
    const breaths = 2 + Math.floor(rand() * 3);
    const offset = rand();
    for (let j = 0; j < n; j++) {
      let phase = rand();
      if (rand() < 0.55) phase = (Math.floor(phase * breaths) + 0.5 + gauss() * 0.2) / breaths;
      positions.set([s.x, s.y, s.z], i * 3);
      sizes[i] = pixel * lerp(p.pixels[0], p.pixels[1], rand() ** 2.4);
      // The wind it meets, and its own light.
      colors.set([wind.x, wind.z, 0.6 + rand() * 0.65], i * 3);
      extra.set([s.heat, s.height * (0.88 + rand() * 0.24), phase + offset + 3, s.seconds], i * 4);
      // Its place across the strand (a flat ribbon of fibres), the ribbon's turn, the strand's width.
      const across = rand() < 0.72 ? (fibres[Math.floor(rand() * p.fibres)] as number) + gauss() * 0.045 : gauss() * 0.66;
      extraB.set([across, gauss() * 0.3, twist, s.width], i * 4);
      i++;
    }
  });
  return { count: i, positions, sizes, colors, extra, extraB };
}

export const springsHeat: ComponentFactory<Params> = {
  type: 'springsHeat',
  version: 1,
  description: 'Motes of heat rising from the pools in winding strands and cooling through the colours of temperature; by day the first fine steam.',
  schema,
  create(ctx, p) {
    const springs = joinSprings(ctx);
    const { thermal, u } = springs;
    const reduced = ctx.quality.reducedMotion;
    const rise = floatUniform(1);
    const swirl = floatUniform(1);
    const warmth = floatUniform(0);
    const run = floatUniform(100);
    const turn = floatUniform(50);
    const seeds = seedMotes(springs, p, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const full = 1 - Math.exp(-1.7);
    const [curl, curlReach] = p.eddies.curl;
    const still = reduced ? 0.33 : 1;
    const cloud = dotCloud({
      positions: seeds.positions,
      sizes: seeds.sizes,
      colors: seeds.colors,
      extra: seeds.extra,
      extraB: seeds.extraB,
      seed: 47,
      bloom: 0.2,
      minPixels: 1.1,
      near: [6, 16],
      haze: { color: '#000000', density: springs.params.hazeDensity },
      renderOrder: -3,
      name: 'springs-heat:particles',
      position: (d) => {
        const a = f(fract(run.div(d.extra.w).add(d.extra.z)));
        const front = clearFrontMotion(d.home);
        // Quick off the water, slower as it cools; a clear lifts what is in the air for a breath.
        const y = exp(a.mul(-1.7)).oneMinus().div(full).mul(d.extra.y).mul(front.mul(0.16).add(1));
        const blown = a.mul(a.mul(0.7).add(0.3)).mul(d.extra.w).mul(0.5);
        const centre = v3(d.home.add(vec3(d.color.x.mul(blown), y, d.color.y.mul(blown))));
        const loose = up(0, 0.7, a);
        const eddy = currents(v3(centre.div(p.eddies.size)), f(turn)).mul(loose).mul(swirl).mul(p.eddies.reach * still);
        // The ribbon turns as it climbs, and its fibres part as it ages.
        const angle = d.extraB.z.add(y.mul(0.11)).add(turn.mul(0.4));
        const w = mix(p.width[0], p.width[1], a.pow(1.25)).mul(d.extraB.w);
        const across = d.extraB.x.mul(w);
        const thick = d.extraB.y.mul(w).mul(0.5);
        const ribbon = vec3(cos(angle).mul(across).sub(sin(angle).mul(thick)), d.extraB.y.mul(w).mul(0.35), sin(angle).mul(across).add(cos(angle).mul(thick)));
        const at = v3(centre.add(eddy).add(ribbon));
        return v3(at.add(currents(v3(at.div(curl)), f(turn.mul(1.8))).mul(up(0.05, 0.6, a)).mul(swirl).mul(d.extraB.w).mul(curlReach * still)));
      },
      light: (d, at) => {
        const a = f(fract(run.div(d.extra.w).add(d.extra.z)));
        const shown = up(0, 0.05, a).mul(down(0.55, 1, a));
        const t = f(d.extra.x.mul(a.oneMinus().pow(p.cooling)).mul(warmth.mul(0.25).add(1)).min(1));
        const flicker = sin(run.mul(d.seed.mul(2.2).add(0.9)).add(d.seed.mul(130))).mul(0.22).add(0.86);
        // A strand comes and goes over a minute or so; there are always others.
        const lives = up(-1, 0.3, f(sin(turn.mul(0.36).add(d.extraB.z.mul(3))))).mul(0.7).add(0.3);
        const night = heatNode(thermal.heat, t).mul(p.heatLight).mul(warmth.mul(0.5).add(1));
        const white = vec3(0.86, 0.93, 1);
        const day = mix(rampNode(thermal.rings, f(d.extra.x)), white, up(0.02, 0.42, a)).mul(p.dayLight);
        // The heat fades out of sight as the light comes, and the steam comes into it.
        const seen = mix(night, day, up(0.42, 0.88, f(u.day)));
        const front = clearFront(at).mul(1.5).add(1);
        return v3(seen.mul(shown).mul(flicker).mul(lives).mul(d.color.z).mul(front).mul(mix(0.12, 1, calmNode(at))).mul(environmentUniforms.music.body.mul(0.2).add(0.9)));
      },
      scale: (d) => {
        const a = f(fract(run.div(d.extra.w).add(d.extra.z)));
        return f(mix(1.15, 0.8, a));
      },
    });
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, rise, swirl, warmth },
      update(frame) {
        springs.tick(frame);
        const dt = Math.min(0.1, Math.max(0, frame.dt)) * (reduced ? 0.4 : 1);
        run.value += dt * rise.value;
        turn.value += dt * p.eddies.speed;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        leaveSprings(ctx);
      },
    };
  },
};
