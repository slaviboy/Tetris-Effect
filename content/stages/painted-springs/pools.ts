import { AdditiveBlending, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, FrontSide, Group, LinearFilter, Mesh, MeshBasicNodeMaterial, NormalBlending, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, exp, float, floor, fract, length, max, mix, normalize, positionWorld, sin, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, environmentUniforms, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory, type EnvironmentContext, type StageGameEvent } from '@prismfall/sdk';
import { DEG, EYE, lerp, smooth, type Basin, type Pool } from './basin';
import { inAir, lit, mirrorShare } from './ground';
import { asSeen, calmNode, chance, down, element, f, heatNode, meanderNode, rampNode, rippleNode, truthNode, up, v3, wakeNode, type F } from './nodes';
import { joinSprings, leaveSprings, RIPPLES } from './shared';
import { bakeField, MAP_RHO, runnelAngle, type FieldSample, type ThermalField } from './thermal';

/**
 * The pools: their water, painted by temperature, and the dots on it. The colours are one picture of
 * the temperature field in polar measure (thermal.ts), laid over each pool turned its own way; the
 * dots are what that water carries, so they take their paths and colours from the same field:
 * filaments of grains drawn outwards from the vent, colonies that creep on the warm rim, overflow
 * running away down the runnels, and bubbles over the vent.
 */
const schema = z.object({
  /** Dots at High on all pools together, and what they are: filaments in the water, overflow in the runnels, colonies on the rim, bubbles over the vent. */
  count: z.number().int().min(0).max(120_000).default(42_000),
  mix: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([0.46, 0.26, 0.2, 0.08]),
  /** Apparent diameter of a dot in pixels of a 1080-line picture, smallest and largest. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.5, 3.4]),
  /** Light of a dot by night (its heat) and by day (its colour), and the glitter of the sky on the ripples. */
  heatLight: z.number().min(0).default(0.62),
  dayLight: z.number().min(0).default(0.8),
  glitter: z.number().min(0).default(0.6),
  /** Radii of the pool a grain travels in a second. */
  flow: z.number().default(0.014),
  /** The slow eddies in the water: their size and reach in units. */
  eddies: z.tuple([z.number().positive(), z.number().min(0)]).default([11, 1.1]),
  /** Brightness of the water's own colours by day, and the soft glow of the warm water by night, whose colour is this much cooler than the water (the white heat is left to the dots). */
  paint: z.number().min(0).default(1.25),
  glow: z.number().min(0).default(0.62),
  mellow: z.number().min(0.3).max(1).default(0.83),
  /** How dark the boiling water over the vent is, 1 = as painted. */
  pupil: z.number().min(0).max(1).default(0.7),
  /** Rings from a burst bubble: speed, width of a crest (units), seconds they last; and the light and height they give the dots. */
  rings: z.object({ speed: z.number().positive().default(6), width: z.number().positive().default(1.15), life: z.number().positive().default(1.5), light: z.number().min(0).default(2.2), lift: z.number().min(0).default(0.5) }).prefault({}),
  /** A bubble: dots each, its radius as a share of its distance, seconds it swells before it bursts, how hard it throws. */
  bubble: z.object({ dots: z.number().int().min(0).max(400).default(110), size: z.number().positive().default(0.017), swell: z.number().positive().default(0.34), throw: z.number().min(0).default(6.5), light: z.number().min(0).default(1.1) }).prefault({}),
  /** Resolution of the temperature picture: round the pool, and outwards. */
  map: z.tuple([z.number().int().min(64).max(4096), z.number().int().min(16).max(1024)]).default([1024, 160]),
});
type Params = z.infer<typeof schema>;

/** What a grain is; it decides how it moves and shines. */
export const GRAIN = { filament: 0, overflow: 1, colony: 2, bubble: 3 } as const;

export interface Grains {
  readonly count: number;
  /** The pool's centre. */
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Temperature at the start and the end of its path; kind × 10 + brightness. */
  readonly colors: Float32Array;
  /** Direction, distance it starts and ends at (units), phase. */
  readonly extra: Float32Array;
  /** Bend and phase of its path, share of its path a second (for a flow of 1), radius of its pool. */
  readonly extraB: Float32Array;
}

/** How the dots are shared between the pools: by how large each looks from the eye. */
export function poolShares(pools: readonly Pool[]): number[] {
  const raw = pools.map((p) => (p.radius / Math.hypot(p.x - EYE.x, p.level - EYE.y, p.z - EYE.z)) ** 1.5);
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((r) => r / sum);
}

/** Lays out every grain with its path and its temperatures. */
export function seedGrains(basin: Pick<Basin, 'pools'>, field: ThermalField, p: Pick<Params, 'mix' | 'pixels'>, count: number): Grains {
  const rand = seeded(4099);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(Math.PI * 2 * rand());
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  const s: FieldSample = { t: 0, grain: 0, wet: 0, cover: 0 };
  const total = p.mix.reduce((a, b) => a + b, 0) || 1;
  let i = 0;
  const shares = poolShares(basin.pools);
  basin.pools.forEach((pool, q) => {
    const last = q === basin.pools.length - 1;
    const here = last ? count - i : Math.min(count - i, Math.round(count * (shares[q] as number)));
    const pixel = Math.hypot(pool.x - EYE.x, pool.level - EYE.y, pool.z - EYE.z) / 1410;
    const turn = pool.turn * DEG;
    const put = (kind: number, angle: number, from: number, to: number, phase: number, bend: number, bendPhase: number, rate: number, bright: number, size: number): void => {
      field.sample(angle, from, s);
      const t0 = s.t * pool.heat;
      field.sample(angle, to, s);
      positions.set([pool.x, pool.level, pool.z], i * 3);
      sizes[i] = pixel * lerp(p.pixels[0], p.pixels[1], size);
      colors.set([t0, s.t * pool.heat, kind * 10 + Math.min(9, bright)], i * 3);
      extra.set([angle + turn, from * pool.radius, to * pool.radius, phase], i * 4);
      extraB.set([bend, bendPhase, rate, pool.radius], i * 4);
      i++;
    };
    const end = i + here;
    const parts = p.mix.map((m) => Math.round((here * m) / total));
    // Filaments: strings of grains one behind the other, close together towards the rim where the rings are.
    let left = Math.min(parts[0] as number, end - i);
    while (left > 0) {
      const n = Math.min(left, 12 + Math.floor(rand() * 16));
      const angle = rand() * Math.PI * 2;
      const from = 0.1 + 0.74 * rand() ** 0.62;
      const to = Math.min(0.995, from + 0.14 + rand() * 0.24);
      const bend = (rand() - 0.5) * 0.9;
      const bendPhase = rand() * 6.28;
      const bright = 0.5 + rand() * 0.7;
      const start = rand();
      const packed = 0.35 + rand() * 0.6;
      for (let k = 0; k < n; k++) put(GRAIN.filament, angle + gauss() * 0.004, from, to, (start + (k / n) * packed) % 1, bend, bendPhase, (0.9 + rand() * 0.1) / (to - from), bright * (0.6 + 0.4 * rand()), rand() ** 2.4);
      left -= n;
    }
    // Overflow: down the runnels, most of it in mid-stream.
    left = Math.min(parts[1] as number, end - i);
    for (let k = 0; k < left && field.runnels.length > 0; k++) {
      const r = field.runnels[Math.floor(rand() * field.runnels.length)] as ThermalField['runnels'][number];
      const across = gauss() * 0.5 * r.width;
      const from = 0.9 + rand() * 0.08;
      put(GRAIN.overflow, runnelAngle(r, 1) + across, from, r.reach - rand() * 0.2, rand(), r.bend, r.phase, 2.6 / (r.reach - from), 0.75 + rand() * 0.6, rand() ** 2);
    }
    // Colonies: they hardly move; packed where the mats are brightest, in patches.
    left = Math.min(parts[2] as number, end - i);
    while (left > 0) {
      const n = Math.min(left, 6 + Math.floor(rand() * 26));
      const angle = rand() * Math.PI * 2;
      const at = 0.86 + rand() ** 1.4 * 0.5;
      for (let k = 0; k < n; k++) {
        const from = at + gauss() * 0.022;
        put(GRAIN.colony, angle + gauss() * 0.03, from, from + 0.02 + rand() * 0.03, rand(), 0, 0, 1.4 + rand() * 1.4, 0.5 + rand() * 0.7, rand() ** 3);
      }
      left -= n;
    }
    // Bubbles: trains that well up over the vent and burst on their way out.
    while (i < end) {
      const n = Math.min(end - i, 5 + Math.floor(rand() * 9));
      const angle = rand() * Math.PI * 2;
      const from = rand() ** 0.7 * 0.2;
      const start = rand();
      for (let k = 0; k < n; k++) put(GRAIN.bubble, angle + gauss() * 0.12, from, from + 0.05 + rand() * 0.09, (start + k * 0.045) % 1, 0, 0, 15 + rand() * 8, 0.7 + rand() * 0.8, 0.3 + 0.7 * rand() ** 1.6);
    }
  });
  return { count, positions, sizes, colors, extra, extraB };
}

/** The surfaces of all pools as one mesh: angle on the map (turns), distance in radii, heat, and a number of its own. */
export function buildWater(basin: Basin, share: number): { positions: Float32Array; pool: Float32Array; bed: Float32Array; index: Uint32Array } {
  const positions: number[] = [];
  const pool: number[] = [];
  /** 1 where the ground lies level with the pool, 0 where a step rises out of it or falls away: no colour climbs a wall. */
  const bed: number[] = [];
  const index: number[] = [];
  const rings = [0, 0.14, 0.3, 0.46, 0.62, 0.76, 0.88, 0.95, 0.985, 1.01, 1.035, 1.07, 1.14, 1.28, 1.46, 1.68, 1.9, MAP_RHO];
  basin.pools.forEach((p, q) => {
    const around = Math.round((q === 0 ? 180 : q === 1 ? 120 : 56) * share);
    const base = positions.length / 3;
    for (const rho of rings) {
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2;
        const x = p.x + Math.cos(a) * p.radius * rho;
        const zz = p.z + Math.sin(a) * p.radius * rho;
        // Level water, a low rim that holds it, then the lie of the sinter outside.
        const rim = 0.3 * Math.exp(-(((rho - 1.03) / 0.035) ** 2));
        const ground = rho <= 1 ? p.level : basin.height(x, zz);
        const y = Math.max(ground, p.level - 0.6) + 0.12 + rim;
        positions.push(x, y, zz);
        bed.push(1 - smooth((Math.abs(ground - p.level) - 0.45) / 0.7));
        pool.push(j / around - (p.turn * DEG) / (Math.PI * 2), rho, p.heat, q * 0.37);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < around; j++) {
        const a = base + i * (around + 1) + j;
        index.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
      }
    }
  });
  return { positions: new Float32Array(positions), pool: new Float32Array(pool), bed: new Float32Array(bed), index: new Uint32Array(index) };
}

/** Where on the water a bubble bursts for a piece that landed at `column` (0..10): the great spring on the left, the near pool on the right. */
export function burstPlace(basin: Pick<Basin, 'pools'>, column: number, a: number, b: number): { x: number; z: number; pool: number } {
  const left = column < 5;
  const pool = basin.pools[left ? 0 : 1] as Pool;
  // Across the pool as the piece lay across its half of the board, kept off the rim and off the middle of the picture.
  const across = lerp(-0.62, 0.62, left ? column / 5 : (column - 5) / 5) + (a - 0.5) * 0.24;
  const along = (b - 0.42) * 1.05 * Math.sqrt(Math.max(0, 1 - across * across));
  return { x: pool.x + across * pool.radius * 0.8, z: pool.z + along * pool.radius * 0.8, pool: left ? 0 : 1 };
}

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function create(ctx: EnvironmentContext, p: Params) {
  const springs = joinSprings(ctx);
  const { basin, thermal, field, u } = springs;
  const reduced = ctx.quality.reducedMotion;
  const detail = ctx.quality.detail;
  const time = f(ctx.uniforms.time);
  const presence = floatUniform(1);
  const glow = floatUniform(p.glow);
  const paint = floatUniform(p.paint);
  const glitter = floatUniform(p.glitter);
  const boil = floatUniform(1);
  const flow = floatUniform(1);
  /** What the flow has carried so far, in radii: integrated, so that a change of speed never jumps. */
  const run = floatUniform(37);

  // ---- The temperature picture.
  const fine = detail === 'low' ? 0.5 : detail === 'medium' ? 0.75 : 1;
  const [mw, mh] = [Math.round(p.map[0] * fine), Math.round(p.map[1] * fine)];
  const bake = bakeField(field, mw, mh);
  let step_ = bake.next();
  while (!step_.done) {
    await pause();
    step_ = bake.next();
  }
  const map = new DataTexture(step_.value, mw, mh, RGBAFormat, UnsignedByteType);
  map.wrapS = RepeatWrapping;
  map.wrapT = ClampToEdgeWrapping;
  map.minFilter = LinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;

  // ---- The water.
  const water = buildWater(basin, detail === 'low' ? 0.6 : 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(water.positions, 3));
  geometry.setAttribute('pool', new BufferAttribute(water.pool, 4));
  geometry.setAttribute('bed', new BufferAttribute(water.bed, 1));
  geometry.setIndex(new BufferAttribute(water.index, 1));
  const P = v3(positionWorld);
  const pool = attribute<'vec4'>('pool', 'vec4');
  const rho = f(pool.y);
  const noise = (scale: number, dx: F | number = 0) => texture(springs.noise, P.xz.mul(1 / scale).add(vec2(dx as F, f(pool.w))));
  // The water turns over slowly: the picture is read a little to one side, now here, now there.
  const swirl = noise(23, f(time.mul(0.006)));
  const inWater = down(0.9, 1.0, rho);
  const wobble = vec2(swirl.x.sub(0.5).mul(0.012), swirl.y.sub(0.5).mul(0.05)).mul(inWater).mul(reduced ? 0.4 : 1);
  const m = texture(map, vec2(pool.x, rho.div(MAP_RHO)).add(wobble));
  /** Share of the ground the colours cover here. */
  const cover = f(m.w).mul(down(1.82, 1.98, rho)).mul(attribute<'float'>('bed', 'float'));
  const cells = noise(17, f(time.mul(-0.0045)));
  const wake = f(varying(wakeNode(P)));
  const seams = down(0.02, 0.3, f(cells.w));
  const t = f(clamp(m.x.mul(pool.z).add(cells.y.sub(0.5).mul(0.035).mul(inWater)), 0, 1));
  const hot = up(0.86, 1, t);
  const grain = f(m.y);
  const detailNoise = noise(5.5);
  const ring = rippleNode(u.ripples, RIPPLES, P, time, p.rings.speed, p.rings.width, p.rings.life);
  const front = clearFrontMotion(P);
  const wash = sin(P.x.mul(0.9).add(P.z.mul(0.55)).sub(time.mul(7))).mul(0.5).add(0.5).mul(front);
  // By day: the colour of what lives at this temperature, streaked by the current, darker where the vent goes down.
  let day = rampNode(thermal.rings, t).mul(grain.mul(0.36).add(0.82)).mul(detailNoise.y.mul(0.24).add(0.88));
  day = day.mul(mix(1, p.pupil, hot)).mul(seams.mul(0.16).mul(inWater).add(1)).mul(paint);
  const slant = f(normalize(cameraPosition.sub(P)).y);
  const mirrored = f(mirrorShare(slant).mul(f(m.z)));
  const mirror = v3(springs.light.mirror).mul(detailNoise.x.mul(0.3).add(0.85)).mul(ring.x.mul(1.6).add(wash.mul(0.9)).add(1));
  const flat = v3(vec3(0, 1, 0));
  const daySeen = mix(lit(v3(day.mul(wake.mul(0.42).add(1))), v3(springs.light.sunlight), v3(springs.light.skylight), v3(u.toLight), flat), mirror, mirrored.add(ring.x.mul(0.18)).clamp(0, 1));
  // By night: black water that mirrors the sky.
  const bed = lit(v3(vec3(0.05, 0.06, 0.08)), v3(springs.light.sunlight), v3(springs.light.skylight), v3(u.toLight), flat);
  const nightSeen = mix(bed, mirror, mirrored);
  const truth = truthNode(thermal.reveal, t, f(u.day));
  const colour = v3(mix(nightSeen, daySeen, truth));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(asSeen(inAir(springs, colour, P)), cover.mul(presence));
  material.transparent = true;
  material.depthWrite = false;
  material.blending = NormalBlending;
  material.side = FrontSide;
  material.fog = false;
  noBloom(material);
  const surface = new Mesh(geometry, material);
  surface.name = 'springs-water';
  surface.frustumCulled = false;
  surface.renderOrder = -8;

  // ---- The heat in it, which is light and so adds to what is there; it goes out as the true colours come in.
  const warmth = heatNode(thermal.heat, f(t.mul(p.mellow).add(wake.mul(0.12)).min(1)))
    .mul(glow)
    .mul(seams.mul(0.3).add(0.84))
    .mul(grain.mul(0.4).add(0.78))
    .mul(detailNoise.y.mul(0.36).add(0.82))
    .mul(up(0.02, 0.2, t))
    .mul(f(m.z).mul(0.72).add(0.28))
    .mul(ring.x.mul(0.9).add(wake.mul(0.75)).add(1))
    .mul(environmentUniforms.music.swell.mul(0.35).add(0.86));
  const away = length(P.sub(cameraPosition)).mul(springs.params.hazeDensity);
  const ember = new MeshBasicNodeMaterial();
  ember.colorNode = vec4(warmth.mul(truth.oneMinus()).mul(cover).mul(exp(away.mul(away).negate())).mul(mix(0.3, 1, calmNode(P))).mul(presence), 1);
  ember.transparent = true;
  ember.depthWrite = false;
  ember.blending = AdditiveBlending;
  ember.side = FrontSide;
  ember.fog = false;
  noBloom(ember);
  const warm = new Mesh(geometry, ember);
  warm.name = 'springs-warmth';
  warm.frustumCulled = false;
  warm.renderOrder = -7;

  // ---- The dots on it.
  await pause();
  const count = scaledCount(p.count, detail, ctx.quality.particles);
  const seedOf = seedGrains(basin, field, p, count);
  const [eddy, reach] = p.eddies;
  const grains = dotCloud({
    positions: seedOf.positions,
    sizes: seedOf.sizes,
    colors: seedOf.colors,
    extra: seedOf.extra,
    extraB: seedOf.extraB,
    seed: 11,
    bloom: 0.18,
    minPixels: 1.1,
    haze: { color: '#000000', density: springs.params.hazeDensity },
    renderOrder: -5,
    name: 'springs-grains:particles',
    position: (d) => {
      const a = fract(run.mul(d.extraB.z).add(d.extra.w));
      const r = mix(d.extra.y, d.extra.z, a);
      const angle = meanderNode(f(d.extra.x), f(d.extraB.x), f(d.extraB.y), f(r.div(d.extraB.w)));
      const out = vec3(cos(angle), 0, sin(angle));
      const at = v3(d.home.add(out.mul(r)));
      const afloat = down(0.86, 1.02, f(r.div(d.extraB.w)));
      const swim = currents(v3(at.div(eddy)), f(time.mul(0.35))).mul(afloat).mul(reach).mul(reduced ? 0.35 : 1);
      const rings = rippleNode(u.ripples, RIPPLES, at, time, p.rings.speed, p.rings.width, p.rings.life);
      const wave = clearFrontMotion(at).mul(sin(at.x.mul(0.9).add(at.z.mul(0.55)).sub(time.mul(7))).mul(0.5).add(0.6));
      return v3(at.add(vec3(swim.x, rings.y.mul(p.rings.lift).add(wave.mul(0.7)).max(0).add(0.22), swim.z)));
    },
    light: (d, at) => {
      const a = fract(run.mul(d.extraB.z).add(d.extra.w));
      const temperature = f(mix(d.color.x, d.color.y, a));
      const kind = floor(d.color.z.div(10));
      const own = d.color.z.sub(kind.mul(10));
      const bubble = step(2.5, kind);
      const shown = up(0, 0.16, f(a)).mul(down(0.78, 1, f(a)));
      const quick = sin(time.mul(d.seed.mul(2.6).add(1.1)).add(d.seed.mul(83)));
      const twinkle = quick.mul(0.24).add(0.8);
      // Now and then a facet of the water catches the sky.
      const facet = max(sin(time.mul(d.seed.mul(1.7).add(0.7)).add(d.seed.mul(211))), 0).pow(24).mul(environmentUniforms.music.shimmer.mul(0.9).add(0.6));
      const truthHere = truthNode(thermal.reveal, temperature, f(u.day));
      const byNight = heatNode(thermal.heat, temperature).mul(p.heatLight).mul(bubble.mul(0.6).add(1)).add(facet.mul(vec3(0.35, 0.42, 0.7)).mul(0.5));
      const byDay = mix(rampNode(thermal.rings, temperature), vec3(0.75, 0.92, 1), bubble.mul(0.55)).mul(p.dayLight).add(vec3(0.86, 0.94, 1).mul(facet).mul(glitter));
      const rings = rippleNode(u.ripples, RIPPLES, at, time, p.rings.speed, p.rings.width, p.rings.life);
      const stirred = rings.x.mul(p.rings.light).add(wakeNode(at).mul(1.6)).add(1);
      return v3(mix(byNight, byDay, truthHere).mul(own).mul(shown).mul(twinkle).mul(stirred).mul(mix(1, boil, bubble)).mul(mix(0.22, 1, calmNode(at))));
    },
  });

  // ---- Bubbles that burst for a landing: a dome of dots swells on the water and flies apart.
  const each = Math.max(1, Math.round(p.bubble.dots * (detail === 'low' ? 0.5 : 1)));
  const bubbleHomes = new Float32Array(RIPPLES * each * 3);
  const bubbleExtra = new Float32Array(RIPPLES * each * 4);
  const rand = seeded(77);
  for (let i = 0; i < RIPPLES * each; i++) {
    // Slot, direction round the bubble, height on the dome (more towards its foot), how hard it is thrown.
    bubbleExtra.set([Math.floor(i / each), rand() * Math.PI * 2, rand() ** 1.5, 0.45 + rand() * 0.75], i * 4);
  }
  const levels = [basin.pools[0] as Pool, basin.pools[1] as Pool].map((q) => q.level);
  const spanOf = [basin.pools[0] as Pool, basin.pools[1] as Pool].map((q) => Math.hypot(q.x - EYE.x, q.level - EYE.y, q.z - EYE.z));
  const swellTime = p.bubble.swell;
  const bubbles = dotCloud({
    positions: bubbleHomes,
    sizes: 1,
    extra: bubbleExtra,
    seed: 23,
    bloom: 0.2,
    minPixels: 1.3,
    haze: { color: '#000000', density: springs.params.hazeDensity },
    renderOrder: -4,
    name: 'springs-bubbles:particles',
    position: (d) => {
      const slot = element(u.ripples, f(d.extra.x));
      const right = step(0, slot.x);
      const span = mix(spanOf[0] as number, spanOf[1] as number, right);
      const radius = span.mul(p.bubble.size).mul(slot.w.mul(0.35).add(0.7));
      const age = max(time.sub(slot.z), 0);
      const grown = up(0, swellTime, f(age));
      const high = d.extra.z.mul(Math.PI / 2);
      const skin = vec3(cos(d.extra.y).mul(cos(high)), sin(high), sin(d.extra.y).mul(cos(high)));
      const free = max(age.sub(swellTime), 0);
      const thrown = d.extra.w.mul(p.bubble.throw).mul(span.div(100)).mul(slot.w.mul(0.4).add(0.6));
      const lost = exp(free.mul(-1.6)).oneMinus().div(1.6);
      const flight = vec3(skin.x.mul(thrown), skin.y.mul(0.8).add(0.5).mul(thrown).mul(1.25), skin.z.mul(thrown)).mul(lost).sub(vec3(0, free.mul(free).mul(3.2), 0));
      const level = mix(levels[0] as number, levels[1] as number, right);
      return v3(vec3(slot.x, level.add(0.15), slot.y).add(skin.mul(radius).mul(grown)).add(flight));
    },
    light: (d) => {
      const slot = element(u.ripples, f(d.extra.x));
      const age = f(max(time.sub(slot.z), 0));
      const lit_ = up(0, 0.14, age).mul(down(swellTime + 0.25, swellTime + 1.15, age)).mul(slot.w.min(1.2));
      const night = heatNode(thermal.heat, f(float(0.86).sub(age.mul(0.42)))).mul(0.95);
      const day = vec3(0.62, 0.86, 1);
      return v3(mix(night, day, up(0.35, 0.8, f(u.day))).mul(lit_).mul(p.bubble.light).mul(chance(f(d.seed.mul(91))).mul(0.6).add(0.55)));
    },
    scale: (d, at) => {
      const slot = element(u.ripples, f(d.extra.x));
      const age = f(max(time.sub(slot.z), 0));
      const right = step(0, slot.x);
      const span = mix(spanOf[0] as number, spanOf[1] as number, right);
      const level = mix(levels[0] as number, levels[1] as number, right);
      // Back in the water it is water again.
      return f(span.div(1410).mul(d.seed.mul(1.4).add(1.5)).mul(step(age, swellTime + 1.2)).mul(step(level, at.y)));
    },
  });

  const group = new Group();
  group.name = 'springs-pools';
  group.add(surface, warm, grains.object, bubbles.object);

  const lands = seeded(1301);
  const burst = (column: number, strength: number): void => {
    const calmed = 0.4 + 0.6 * ctx.uniforms.worldEvents.value;
    const place = burstPlace(basin, column, lands(), lands());
    springs.splash(place.x, place.z, strength * calmed);
  };
  return {
    object: group,
    reactive: { brightness: grains.reactive.brightness, size: grains.reactive.size, density: grains.reactive.density, glow, paint, glitter, boil, flow },
    update(frame: Parameters<typeof springs.tick>[0]) {
      springs.tick(frame);
      run.value += Math.min(0.1, Math.max(0, frame.dt)) * p.flow * flow.value * (reduced ? 0.4 : 1);
      // In full daylight no heat is left to be seen.
      warm.visible = surface.visible && u.day.value < thermal.reveal.heart + thermal.reveal.over;
    },
    onGameEvent(e: StageGameEvent) {
      if (e.kind === 'lock') burst(e.column ?? 5, 0.75);
      else if (e.kind === 'hardDrop') burst(e.column ?? 5, 0.85 + Math.min(0.5, e.rows * 0.03));
    },
    setPresence(v: number) {
      presence.value = v;
      surface.visible = v > 1e-3;
      grains.setPresence(v);
      bubbles.setPresence(v);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      ember.dispose();
      map.dispose();
      grains.dispose();
      bubbles.dispose();
      leaveSprings(ctx);
    },
  };
}

export const springsPools: ComponentFactory<Params> = {
  type: 'springsPools',
  version: 1,
  description: 'Hot springs painted by temperature: by night their heat, by day the rings of what lives in them; dots drift out over the rim and down the runnels.',
  schema,
  create,
};
