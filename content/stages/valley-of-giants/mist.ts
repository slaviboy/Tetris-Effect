import { cameraPosition, float, fract, int, length, max, mix, pow, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { ASKED, cast, firstLight, frontLight, fullLight, fullness, giants, groundWave, parted, put3, put4, riverCentre, riverHalf, tint, walkersAt, type F, type Track, type V2, type V3 } from './shared';
import { EYE, WIND, azimuthOf, smooth, spotAt, type Valley } from './valley';

const schema = z.object({
  /** Dots of mist in all, and their shares: over the river, in banks on the meadow, along the herds' paths. */
  count: z.number().int().min(100).max(80_000).default(18_000),
  shares: z.object({ river: z.number().min(0).default(0.38), banks: z.number().min(0).default(0.28), tracks: z.number().min(0).default(0.34) }).prefault({}),
  /** Height of the mist (units): over the river, on the meadow. Along a path it stands as high as the animals' shoulders. */
  height: z.object({ river: z.number().positive().default(3), banks: z.number().positive().default(3.4), tracks: z.number().min(0).max(1.5).default(0.8) }).prefault({}),
  /** Dots of an ordinary wisp. */
  wisp: z.number().int().min(4).max(600).default(130),
  /** Banks on the meadow: how many, how long they lie across the picture (units). */
  banks: z.object({ count: z.number().int().min(1).max(80).default(26), length: z.number().positive().default(34) }).prefault({}),
  /** Diameter of a dot (units): the finest and the largest, near; further out they grow with distance so that they stay to be seen. */
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.16, 0.5]),
  /** Colour and light at night, when it faintly glows, at first light and in the full morning, when it lifts and thins. */
  night: z.object({ color: zColor.default('#a6d6e4'), light: z.number().min(0).default(0.7) }).prefault({}),
  rose: z.object({ color: zColor.default('#d8a8c4'), light: z.number().min(0).default(0.2) }).prefault({}),
  gold: z.object({ color: zColor.default('#ffdfb4'), light: z.number().min(0).default(0.16) }).prefault({}),
  /** How far it rises (units) and what share of it is gone by full day. */
  lift: z.object({ height: z.number().min(0).default(4.5), gone: z.number().min(0).max(1).default(0.45) }).prefault({}),
  /** How fast it drifts along the river (passes a minute), how far the air's eddies carry it (units). */
  drift: z.number().min(0).default(0.17),
  billow: z.number().min(0).default(2.6),
  /** Where a giant walks: how far the mist gives way (times its body's width), the light on the edge of the gap it leaves and in its wake, and how faint the mist along the paths is where nobody walks just now (share). */
  parted: z.object({ push: z.number().min(0).default(0.8), edge: z.number().min(0).default(1.5), wake: z.number().min(0).default(1.1), still: z.number().min(0).max(1).default(0.18) }).prefault({}),
  /** What a passing clear front does to it: light, and how high it lifts it (units). */
  clearWave: z.object({ color: zColor.default('#e4f2c8'), light: z.number().min(0).default(0.7), lift: z.number().min(0).default(1.6) }).prefault({}),
  /** The wave after a QUAD rolls it up in front of itself: how high (units), and how much more of the sky's light it catches then. */
  roll: z.object({ height: z.number().min(0).default(5.5), light: z.number().min(0).default(2.2) }).prefault({}),
  seed: z.number().int().default(29),
});
type Params = z.infer<typeof schema>;

export interface MistLayout {
  readonly count: number;
  /** On land: where it lies. Over the river: share of its width (-1..1), height, phase along it. */
  readonly home: Float32Array;
  readonly size: Float32Array;
  /** kind (0 land, 1 river), the first of the walkers it asks for, height over the ground as a share, a phase. */
  readonly a: Float32Array;
  /** Own light, how fast it billows, how soon it goes in the morning, 1 along a herd's path. */
  readonly b: Float32Array;
}

/** From a dot's phase along the river (0 far .. 1 near) to `z`: more of them near the player, as the picture needs them. */
export const RIVER_REACH = { near: 26, far: -330, power: 1.55 } as const;

/**
 * Lays out the mist in wisps: long soft shreds of a hundred dots and more that lie close over the
 * river, in low banks on the meadow and along the herds' paths, where they show who walks there.
 * All the dots of a wisp keep the same pace, so that it stays together as it drifts.
 */
export function layMist(p: Pick<Params, 'shares' | 'height' | 'banks' | 'size' | 'wisp'>, valley: Valley, tracks: readonly Track[], count: number, seed: number, asks: (x: number, z: number) => number): MistLayout {
  const rand = seeded(seed * 7349);
  const gauss = (): number => (rand() + rand() + rand() + rand() - 2) * 0.87;
  const total = p.shares.river + p.shares.banks + (tracks.length ? p.shares.tracks : 0);
  const n = Math.max(1, count);
  const out: MistLayout = { count: n, home: new Float32Array(n * 3), size: new Float32Array(n), a: new Float32Array(n * 4), b: new Float32Array(n * 4) };

  const banks: { x: number; z: number; long: number; deep: number; high: number; asks: number }[] = [];
  for (let i = 0, tries = 0; i < p.banks.count && tries < 600; tries++) {
    const side = rand() < 0.6 ? -1 : 1;
    const at = spotAt(side * (15 + 31 * rand()), 50 + 190 * Math.pow(rand(), 1.2));
    if (valley.shore(at.x, at.z) < 3) continue;
    banks.push({ ...at, long: p.banks.length * (0.6 + 0.8 * rand()), deep: 5 + 7 * rand(), high: 0.6 + 0.6 * rand(), asks: asks(at.x, at.z) });
    i++;
  }
  /** Finer near, larger further out: by distance, so that a dot stays a few pixels wide. The larger, the fainter. */
  const sized = (distance: number): readonly [number, number] => {
    const large = rand() * rand();
    return [(p.size[0] + (p.size[1] - p.size[0]) * large) * Math.max(0.42, Math.pow(distance / 60, distance < 60 ? 1.4 : 0.85)), 1.3 - 0.85 * large];
  };

  let i = 0;
  while (i < n) {
    const kind = rand() * total;
    const dots = Math.min(n - i, Math.round(p.wisp * (0.55 + 0.9 * rand())));
    const light = 0.5 + 0.7 * rand();
    const pace = 0.6 + 0.8 * rand();
    const phase = rand() * 6.28;
    const bow = (rand() - 0.5) * 2;
    if (kind < p.shares.river || banks.length === 0) {
      // In the river's own measure: share of its width, height over the water, phase along it.
      const at = rand();
      const long = 0.01 + 0.024 * rand();
      const across = rand() < 0.62 ? -1.05 + 2.1 * rand() : Math.sign(rand() - 0.5) * (0.98 + 0.14 * rand());
      const high = p.height.river * -Math.log(1 - 0.93 * rand()) * 0.4;
      // Far out a shred is a whole bank, or it would shrink to a scratch.
      const z0 = RIVER_REACH.near + (RIVER_REACH.far - RIVER_REACH.near) * Math.pow(1 - at, RIVER_REACH.power);
      const grow = Math.min(3.4, Math.max(1, Math.hypot(valley.centre(z0), z0 - EYE.z) / 70));
      for (let k = 0; k < dots; k++, i++) {
        const t = gauss() * 1.4;
        const share = (((at + t * long) % 1) + 1) % 1;
        const zz = RIVER_REACH.near + (RIVER_REACH.far - RIVER_REACH.near) * Math.pow(1 - share, RIVER_REACH.power);
        const y = Math.max(0, high * Math.sqrt(grow) + gauss() * 0.42 * grow + 0.35 * Math.sin(t * 2.1 + phase));
        put3(out.home, i, across + bow * 0.09 * t * t + gauss() * 0.09 * grow, y, share);
        const [size, faint] = sized(Math.hypot(valley.centre(zz), zz - EYE.z));
        out.size[i] = size;
        put4(out.a, i, 1, asks(valley.centre(zz), zz), Math.min(1, y / p.height.river), phase);
        put4(out.b, i, light * faint * (0.5 + 0.7 * rand()) * Math.exp(-0.35 * t * t), pace, rand(), 0);
      }
      continue;
    }
    // On land: a middle, a direction, and the dots strewn along it.
    let x0: number;
    let z0: number;
    let hx: number;
    let hz: number;
    let high: number;
    let walker: number;
    let onTrack = 0;
    let long = 3 + 6 * rand();
    let thick = 0.42;
    if (kind < p.shares.river + p.shares.banks) {
      const bank = banks[Math.floor(rand() * banks.length)] as (typeof banks)[number];
      x0 = bank.x + gauss() * bank.long * 0.6;
      z0 = bank.z + gauss() * bank.deep * 0.8;
      const turn = Math.atan2(WIND.z, WIND.x) + (rand() - 0.5) * 0.7;
      hx = Math.cos(turn);
      hz = Math.sin(turn);
      high = p.height.banks * bank.high * -Math.log(1 - 0.93 * rand()) * 0.36;
      walker = bank.asks;
    } else {
      const track = tracks[Math.floor(rand() * tracks.length)] as Track;
      const points = track.points.length / 2;
      const j = Math.floor(rand() * (points - 1));
      x0 = track.points[j * 2] as number;
      z0 = track.points[j * 2 + 1] as number;
      hx = (track.points[j * 2 + 2] as number) - x0;
      hz = (track.points[j * 2 + 3] as number) - z0;
      const l = Math.max(1e-6, Math.hypot(hx, hz));
      hx /= l;
      hz /= l;
      const aside = gauss() * track.radius * 2;
      x0 += hz * aside;
      z0 -= hx * aside;
      long = track.radius * (1.2 + 1.6 * rand());
      // As high as their shoulders, thinner upward.
      high = track.height * p.height.tracks * Math.pow(rand(), 1.6);
      thick = 0.3 + track.height * 0.03;
      walker = track.first;
      onTrack = 1;
    }
    const grow = Math.min(3.4, Math.max(1, Math.hypot(x0 - EYE.x, z0 - EYE.z) / 70));
    long *= onTrack ? 1 : grow;
    thick *= onTrack ? Math.sqrt(grow) : grow;
    for (let k = 0; k < dots; k++, i++) {
      const t = gauss() * 1.4;
      const aside = bow * 0.16 * long * t * t + gauss() * (0.5 * grow + long * 0.07);
      const x = x0 + hx * t * long + hz * aside;
      const zz = z0 + hz * t * long - hx * aside;
      const y = Math.max(0, high + gauss() * thick + thick * 0.8 * Math.sin(t * 2.3 + phase));
      put3(out.home, i, x, Math.max(valley.height(x, zz), valley.river.level) + 0.3 + y, zz);
      const [size, faint] = sized(Math.hypot(x, zz - EYE.z));
      out.size[i] = size;
      put4(out.a, i, 0, walker, Math.min(1, y / 6), phase);
      // Beside the board it thins away.
      put4(out.b, i, light * faint * (0.5 + 0.7 * rand()) * Math.exp(-0.35 * t * t) * smooth((Math.abs(azimuthOf(x, zz)) - 11) / 7), pace, rand(), onTrack);
    }
  }
  return out;
}

/** Ground mist in dots: it lies over the river and the meadow, opens around the giants and closes behind them, rolls when a wave crosses the plain, and lifts with the morning. */
export const mist: ComponentFactory<Params> = {
  type: 'giantsMist',
  version: 1,
  description: 'Ground mist in dots over river and meadow: it drifts and billows, opens around the unseen giants and closes in eddies behind them, rolls under the clear fronts and lifts with the morning.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const time = cast<F>(ctx.uniforms.time);
    const day = cast<F>(g.air.day);
    const river = g.valley.river;
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const laid = layMist(p, g.valley, g.tracks, count, p.seed, (x, zz) => walkersAt(g, x, zz, 60));
    const larger = fullness(count / p.count);
    const calm = ctx.quality.reducedMotion ? 0.45 : 1;
    const u = { density: floatUniform(1), glow: floatUniform(1), stir: floatUniform(1), drift: floatUniform(1), lift: floatUniform(1), clock: floatUniform(0), flow: floatUniform(0) };
    const clock = cast<F>(u.clock);

    const phaseOf = (dot: DotNodes): F => cast<F>(fract(dot.home.z.add(u.flow.mul(dot.extraB.y.mul(0.3).add(0.7)))));
    /** Where it lies when the air is still. */
    const rest = (dot: DotNodes): V3 => {
      const share = float(1).sub(phaseOf(dot));
      const zz = cast<F>(pow(share, RIVER_REACH.power).mul(RIVER_REACH.far - RIVER_REACH.near).add(RIVER_REACH.near));
      const over = vec3(riverCentre(river, zz).add(dot.home.x.mul(riverHalf(river, zz)).mul(1.12)), dot.home.y.add(river.level).add(0.3), zz);
      return cast<V3>(mix(dot.home, over, dot.extra.x));
    };
    const walked = (at: V3, dot: DotNodes): ReturnType<typeof parted> => parted(g, cast<V2>(at.xz), time, int(dot.extra.y), ASKED);

    const cloud = dotCloud({
      positions: laid.home,
      sizes: laid.size.map((size) => size * larger),
      extra: laid.a,
      extraB: laid.b,
      seed: p.seed,
      bloom: 0.05,
      minPixels: 1.35,
      near: [14, 30],
      position: (dot) => {
        const still = rest(dot);
        const q = vec3(still.x.div(17), still.y.div(9), still.z.div(17));
        const c = currents(cast<V3>(q), cast<F>(clock.mul(0.55).mul(dot.extraB.y.mul(0.25).add(0.9))));
        const slow = sin(clock.mul(0.13).add(dot.extra.w)).mul(1.6);
        const away = cast<F>(length(vec2(still.x, still.z).sub(cameraPosition.xz)));
        const way = walked(still, dot);
        const front = clearFrontMotion(still).mul(p.clearWave.lift);
        const roll = groundWave(g, away, time).mul(p.roll.height * calm);
        const up = c.y.mul(0.42 * p.billow).mul(u.stir).add(smoothstep(0.1, 1, day).mul(p.lift.height).mul(dot.extraB.z.mul(0.8).add(0.35)).mul(u.lift)).add(front).add(roll.mul(dot.extra.z.mul(0.6).add(0.5)));
        // It never sinks into the ground.
        const higher = max(up, dot.extra.z.mul(-1.4).sub(0.1));
        const push = way.push.mul(p.parted.push);
        return cast<V3>(
          vec3(
            still.x.add(c.x.mul(p.billow).mul(u.stir)).add(slow.mul(WIND.x)).add(push.x),
            still.y.add(higher).add(way.wake.mul(0.7)),
            still.z.add(c.z.mul(p.billow).mul(u.stir)).add(slow.mul(WIND.z)).add(push.y),
          ),
        );
      },
      light: (dot, at) => {
        const first = firstLight(g);
        const full = fullLight(g);
        const colour = mix(mix(tint(p.night.color, p.night.light), tint(p.rose.color, p.rose.light), first), tint(p.gold.color, p.gold.light), full);
        const share = phaseOf(dot);
        // The river's mist comes out of the haze and goes out before it reaches the player.
        const ends = mix(float(1), smoothstep(0, 0.12, share).mul(smoothstep(1, 0.86, share)), dot.extra.x);
        // Thicker and thinner stretches wander through it.
        const patch = sin(at.x.mul(0.061).add(clock.mul(0.09)).add(sin(at.z.mul(0.05).sub(clock.mul(0.06))).mul(1.7)))
          .mul(0.42)
          .add(0.68);
        const way = walked(rest(dot), dot);
        const rim = way.body.mul(float(1).sub(way.body)).mul(4).mul(p.parted.edge).add(way.wake.mul(p.parted.wake));
        // Along the paths it only shows what it is there for when somebody walks through it.
        const quiet = mix(float(1), float(p.parted.still), dot.extraB.w);
        const front = frontLight(rest(dot), time).mul(p.clearWave.light);
        const rolled = groundWave(g, cast<F>(length(vec2(rest(dot).x, rest(dot).z).sub(cameraPosition.xz))), time).mul(p.roll.light);
        const gone = float(1).sub(smoothstep(float(1).sub(p.lift.gone).sub(0.12), float(1).sub(p.lift.gone).add(0.12), dot.extraB.z).mul(full));
        const bearing = at.x.div(cameraPosition.z.sub(at.z).max(1));
        const beside = smoothstep(0.17, 0.36, bearing.abs()).mul(0.8).add(0.2);
        // Seen edge on from afar the shreds lie behind one another: each gives less.
        const layers = float(95).div(length(at.sub(cameraPosition))).min(1).pow(1.2);
        return cast<V3>(
          mix(colour, tint(p.clearWave.color), front.mul(0.6).min(0.8))
            .mul(dot.extraB.x)
            .mul(patch)
            .mul(rim.add(quiet).add(rolled))
            .mul(front.mul(1.4).add(1))
            .mul(ends)
            .mul(gone)
            .mul(beside)
            .mul(layers)
            .mul(u.glow),
        );
      },
      scale: (dot) => {
        const way = walked(rest(dot), dot);
        // Where a body is there is no mist.
        return cast<F>(float(1).sub(way.body.mul(0.92)).mul(step(dot.seed, u.density)));
      },
      renderOrder: 1.5,
      name: 'mist:particles',
    });
    return {
      object: cloud.object,
      reactive: { density: u.density, glow: u.glow, stir: u.stir, drift: u.drift, lift: u.lift },
      update(f) {
        const dt = Math.min(0.25, f.dt) * calm;
        u.clock.value += dt * Math.max(0.2, u.stir.value);
        u.flow.value += (dt * p.drift * Math.max(0, u.drift.value)) / 60;
      },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
