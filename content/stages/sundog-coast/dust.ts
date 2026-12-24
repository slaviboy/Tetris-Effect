import { Vector4 } from 'three/webgpu';
import { cameraPosition, float, floor, fract, int, length, log, max, mix, mod, normalize, smoothstep, step, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, environmentUniforms, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { PIXEL, spectrum } from './crystals';
import { hashNode } from './glints';
import { onIce, type IceField } from './iceField';
import { calmOf, liftOf, turningOf } from './motion';
import { liftNode } from './motionNodes';
import { EYE, altitudeOf, aroundLight, azimuthOf, direction, inPicture, lensed, minDeviation, openness, type Calm, type Lens, type Rgb } from './optics';
import { bell, cast, opennessNode, type F, type V2, type V3, type V4 } from './opticsNodes';
import { frontLight, iceOf, release, softNode, strikeNode, sundog, tick } from './shared';

const pair = (a: number, b: number) => z.tuple([z.number().min(0), z.number().min(0)]).default([a, b]);
const schema = z.object({
  /** Crystals lying on the snow, and larger ones in the air near the viewer, at High detail. */
  count: z.number().int().min(0).max(120_000).default(22_500),
  near: z.number().int().min(0).max(20_000).default(4000),
  seed: z.number().int().default(59),
  /** Shares of the snow's crystals that lie where the two rings cross it (the rest anywhere). */
  onRings: pair(0.42, 0.16),
  /** Apparent diameter of the smallest and largest glint on the snow and in the air, in pixels of a 1080-line picture. */
  pixels: pair(1.6, 3.8),
  nearPixels: pair(2.4, 7.5),
  /** Seconds between two flashes of one crystal, and the share of that time a flash lasts. */
  period: pair(2.4, 7),
  flash: z.number().min(0.01).max(0.3).default(0.085),
  brightness: z.number().min(0).default(1.7),
  /** Light of a crystal anywhere, and what the display adds where one of its arcs passes. */
  sparkle: z.number().min(0).default(0.2),
  arcs: z.number().min(0).default(3),
  /** How much a glint shows a colour of its own (by day). */
  prism: z.number().min(0).max(1).default(0.6),
  /**
   * What a clear does to the dust: how high it lifts it (world units), how long it hangs (s), how far
   * the air stirs it and how much brighter it is up there; and while the clear's light passes in the
   * ice below (`crest`), how many more of the crystals flash and how much brighter they are. A
   * landing's light does the last a little, too (`landing`).
   */
  lift: z
    .object({
      height: pair(1, 6),
      hang: pair(6, 11),
      stir: z.number().min(0).default(3.2),
      light: z.number().min(0).default(4.5),
      crest: z.object({ more: z.number().min(0).default(5), light: z.number().min(0).default(3.5) }).prefault({}),
      landing: z.number().min(0).default(0.6),
      /** How much longer a crystal shows its light while it tumbles in the air (0: as long as on the snow), and how much larger it looks. */
      tumble: z.number().min(0).default(2.2),
      grow: z.number().min(0).default(0.8),
    })
    .prefault({}),
  /** The air near the viewer the larger crystals sink through: half width, lowest and highest, furthest and nearest z, and how fast they sink. */
  air: z
    .object({ half: z.number().positive().default(58), low: z.number().default(-12), high: z.number().default(21), far: z.number().default(-44), nearest: z.number().default(23), sink: z.number().default(0.6), drift: z.number().default(-0.5) })
    .prefault({}),
});
type Params = z.infer<typeof schema>;

export interface DustPlaces {
  readonly count: number;
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly colors: Float32Array;
  /** Phase, period (s), height it can be lifted to, time it hangs (s). */
  readonly extra: Float32Array;
  /** Its turn to be lifted (0..1: the first ones rise with every clear), 0, 0, 1 in the air / 0 on the snow. */
  readonly extraB: Float32Array;
}

/**
 * Lays the crystals on the snow (more where the rings of the display cross it, none on open water,
 * none where only the board would see them) and hangs the larger ones in the air near the viewer.
 */
export function placeDust(field: IceField, counts: { readonly snow: number; readonly air: number }, o: { readonly calm: Calm; readonly lens: Lens; readonly altitude: number }, p: Pick<Params, 'seed' | 'onRings' | 'pixels' | 'nearPixels' | 'period' | 'lift' | 'air'>): DustPlaces {
  const n = counts.snow + counts.air;
  const rand = seeded(p.seed);
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const extraB = new Float32Array(n * 4);
  const light = direction(0, o.altitude);
  const v: [number, number, number] = [0, 0, 0];
  const spot: [number, number] = [0, 0];
  const ink: Rgb = [0, 0, 0];
  const between = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;
  let i = 0;
  let tries = n * 60;
  while (i < n && tries-- > 0) {
    const inAir = i >= counts.snow;
    let d: number;
    if (inAir) {
      positions[i * 3] = (rand() * 2 - 1) * p.air.half;
      positions[i * 3 + 1] = between([p.air.low, p.air.high], rand());
      positions[i * 3 + 2] = between([p.air.far, p.air.nearest], rand());
      d = Math.hypot(positions[i * 3]! - EYE[0], positions[i * 3 + 1]! - EYE[1], positions[i * 3 + 2]! - EYE[2]);
      if (d < 7) continue;
    } else {
      const which = rand();
      if (which < p.onRings[0] + p.onRings[1]) {
        const outer = which >= p.onRings[0];
        const past = -Math.log(1 - 0.98 * rand()) * (outer ? 2.6 : 1.7);
        aroundLight(light, lensed(minDeviation(outer ? 90 : 60, 1.3105) + past, o.lens), -180 * rand(), v);
      } else direction((rand() < 0.5 ? -1 : 1) * (13 + 35 * rand()), -(2.3 + 22 * rand() ** 0.8), v);
      const below = -altitudeOf(v);
      if (below < 2.2 || openness(v, o.calm) < 0.05) continue;
      if (!inPicture(v, 2560 / 1080, 1.08) && rand() > 0.15) continue;
      onIce(azimuthOf(v), below, field.o.base, spot);
      const lead = field.lead(spot[0], spot[1]);
      if (lead < 0.4) continue;
      positions[i * 3] = spot[0];
      positions[i * 3 + 1] = field.height(spot[0], spot[1], lead) + 0.05;
      positions[i * 3 + 2] = spot[1];
      d = Math.hypot(spot[0] - EYE[0], field.o.base - EYE[1], spot[1] - EYE[2]);
    }
    sizes[i] = PIXEL * d * between(inAir ? p.nearPixels : p.pixels, rand() ** 3);
    spectrum(rand(), ink);
    for (let c = 0; c < 3; c++) colors[i * 3 + c] = ink[c]!;
    extra[i * 4] = rand();
    extra[i * 4 + 1] = between(p.period, rand());
    // Most of it rises a little, some of it high; further away it must rise higher to be seen.
    extra[i * 4 + 2] = between(p.lift.height, rand() ** 1.7) * (0.7 + d / 160);
    extra[i * 4 + 3] = between(p.lift.hang, rand());
    extraB[i * 4] = rand();
    extraB[i * 4 + 3] = inAir ? 1 : 0;
    i++;
  }
  return { count: i, positions: positions.subarray(0, i * 3), sizes: sizes.subarray(0, i), colors: colors.subarray(0, i * 3), extra: extra.subarray(0, i * 4), extraB: extraB.subarray(0, i * 4) };
}

const SLOTS = 4;

/**
 * Diamond dust: crystals that lie on the snow and flash as the light finds them, brightest where an
 * arc of the display crosses the ground, and a few larger ones that sink through the air close by.
 * After every clear the front lifts the dust it passes: it rises in a rolling wave, hangs glittering
 * in the air, drifts, and sinks back to where it lay (`liftAt` in motion.ts, one slot a clear).
 */
export const dust: ComponentFactory<Params> = {
  type: 'sundogDust',
  version: 1,
  description: 'Sundog Coast: glints on the snow and in the air near the viewer; a clear lifts them in a rolling wave that hangs and sinks.',
  schema,
  create(ctx, p) {
    const s = sundog(ctx);
    const scaled = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const placed = placeDust(iceOf(s), { snow: scaled(p.count), air: scaled(p.near) }, { calm: s.o.calm, lens: s.lens, altitude: (s.o.light.moon + s.o.light.sun) / 2 }, p);
    const calmer = calmOf(ctx.quality.reducedMotion);
    const clock = floatUniform(0);
    const fall = floatUniform(0);
    const glitter = floatUniform(1);
    const time = cast<F>(ctx.uniforms.time);
    // (start, share of the dust, reach of the front 0..1, height), the last four clears.
    const lifts = Array.from({ length: SLOTS }, () => new Vector4(-1000, 0, 0, 0));
    const slots = uniformArray(lifts, 'vec4');
    let next = 0;

    const cache = new WeakMap<DotNodes, { up: F; x: F; h: V2; air: F; crest: F }>();
    const state = (d: DotNodes) => {
      let c = cache.get(d);
      if (!c) {
        const air = cast<F>(d.extraB.w);
        const shape = frameUniforms.waveShape;
        const way = log(max(length(d.home.sub(frameUniforms.waveOrigin)), shape.x).div(shape.x)).mul(shape.y);
        const wait = way.div(shape.z).add(d.seed.mul(0.8));
        let up: F = cast<F>(float(0));
        for (let i = 0; i < SLOTS; i++) {
          const slot = cast<V4>(slots.element(int(i)));
          const h = liftNode(cast<F>(max(time.sub(slot.x).sub(wait), 0)), cast<F>(d.extra.w));
          up = cast<F>(max(up, h.mul(step(d.extraB.x, slot.y)).mul(step(way, slot.z)).mul(slot.w)));
        }
        const turn = clock.div(d.extra.y).add(d.extra.x);
        const crest = frontLight(cast<V3>(d.home), time).add(strikeNode(s, cast<V3>(d.home), time).mul(p.lift.landing)).mul(float(1).sub(air));
        c = { up: cast<F>(up.mul(float(1).sub(air))), x: cast<F>(fract(turn).sub(0.5)), h: hashNode(d.seed, cast<F>(floor(turn).mod(211))), air, crest: cast<F>(crest) };
        cache.set(d, c);
      }
      return c;
    };

    /** The peak of a flash; in the air a crystal tumbles freely and shows its light longer, and the light that passes below finds many of them at once. */
    const flash = (x: F, up: F, crest: F): F => bell(cast<F>(x.div(up.mul(p.lift.tumble).add(crest.mul(p.lift.crest.more)).add(1).mul(p.flash))));

    const tall = p.air.high - p.air.low;
    const cloud = dotCloud({
      positions: placed.positions,
      sizes: placed.sizes,
      colors: placed.colors,
      extra: placed.extra,
      extraB: placed.extraB,
      seed: p.seed,
      bloom: 0.3,
      maxPixels: 16,
      renderOrder: 3,
      near: [4, 9],
      name: 'sundog:dust:particles',
      position: (d) => {
        const { up, air } = state(d);
        // Lifted dust drifts with the air, and comes back as it sinks.
        const stir = currents(cast<V3>(d.home.div(13)), cast<F>(time.mul(0.45 * calmer))).mul(p.lift.stir);
        const lifted = d.home.add(vec3(0, up.mul(d.extra.z), 0)).add(stir.mul(up));
        const sunk = vec3(
          mod(d.home.x.add(fall.mul(p.air.drift)).add(p.air.half), p.air.half * 2).sub(p.air.half),
          mod(d.home.y.sub(p.air.low).sub(fall.mul(d.seed.mul(0.5).add(0.75)).mul(p.air.sink)), tall).add(p.air.low),
          d.home.z,
        );
        const near = sunk.add(currents(cast<V3>(sunk.div(11)), cast<F>(time.mul(0.5 * calmer))).mul(0.9));
        return mix(lifted, near, air) as never;
      },
      light: (d, at) => {
        const { up, x, h, air, crest } = state(d);
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        const peak = flash(x, up, crest);
        const own = h.y.mul(h.y).mul(1.2).add(0.4);
        const ink = mix(vec3(1, 1, 1), d.color, s.nodes.sun.z.mul(p.prism));
        const open = opennessNode(w, s.o.calm);
        const treble = environmentUniforms.music.shimmer.mul(0.4).add(1);
        const any = cast<V3>(s.u.light).mul(open).mul(up.mul(p.lift.light).add(1).mul(p.sparkle).mul(crest.mul(p.lift.crest.light).add(1)));
        const lit = softNode(w, s).mul(p.arcs).mul(up.mul(0.8).add(1)).add(any);
        // Those that sink through the near air leave and enter it unseen.
        const edge = smoothstep(0, 3, at.y.sub(p.air.low)).mul(smoothstep(0, 3, float(p.air.high).sub(at.y))).mul(smoothstep(0, 5, float(p.air.half).sub(at.x.abs())));
        return lit.mul(ink).mul(peak.mul(own).mul(treble).mul(glitter).mul(p.brightness)).mul(mix(float(1), edge, air)) as never;
      },
      scale: (d) => {
        const { up, x, crest } = state(d);
        return step(0.02, flash(x, up, crest)).mul(up.mul(p.lift.grow).add(1)) as never;
      },
    });

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, glitter },
      update(frame) {
        tick(s, ctx, frame);
        const dt = Math.min(0.1, frame.dt);
        clock.value += dt * turningOf(ctx.quality.reducedMotion);
        fall.value += dt * calmer;
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const { share, reach, height } = liftOf(e.perfectClear ? 4 : e.lines, ctx.uniforms.waveMotion.value);
        lifts[next]!.set(ctx.uniforms.time.value, share, reach, height);
        next = (next + 1) % SLOTS;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, s);
      },
    };
  },
};
