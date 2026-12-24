import { Group, Vector3 } from 'three/webgpu';
import { cameraPosition, exp, float, fract, max, mix, normalize, pow, sin, smoothstep, step, tan, uniform } from 'three/tsl';
import { dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { AGE_POWER, GrowthClock, ION_RAYS, ION_WAVES, growthOf, layDust, type Growth } from './cometPhysics';
import { cast, fullLight, fullness, giants, onWater, put3, put4, rgb, sq, vec, waterNod, type F, type V3 } from './shared';
import { DEG, direction } from './valley';

const schema = z.object({
  /** Where the nucleus stands: bearing and height (degrees); well outside the calm part of the picture. */
  azimuth: z.number().default(26.5),
  elevation: z.number().default(10.5),
  /** The way away from the sun, along which the ion tail points (degrees above the horizontal, to the outer side). */
  tilt: z.number().default(64),
  /** The comet without a run to follow: in the menus, and what an endless run grows towards (0..1). */
  resting: z.number().min(0).max(1).default(0.86),
  /** Seconds it takes to grow into what the run has earned. */
  seconds: z.number().positive().default(2.6),
  /** Its light by full day, times that at night: it has to stand against a bright sky. */
  day: z.number().min(0).default(2.3),
  /**
   * The dust tail at its largest. `reach`: how far an ordinary grain is driven in its lifetime
   * (degrees). `curl`: how far the orbit turns meanwhile (radians), which bends the tail. `beta`:
   * the sun's push on the coarsest and the finest grains. `spread`: the width of their own slow
   * velocities. `lifetime`: seconds from the head to the tail's end. `haze`: a few
   * dots are drawn large and faint, larger the further out, for the dust too fine to be seen grain
   * by grain. Striae: their share of the grains, how many there are, how long.
   */
  dust: z
    .object({
      count: z.number().int().min(100).max(80_000).default(22_400),
      reach: z.number().positive().default(10.5),
      curl: z.number().min(0).max(4).default(2.5),
      beta: z.tuple([z.number().positive(), z.number().positive()]).default([0.09, 5]),
      spread: z.number().min(0).default(0.065),
      lifetime: z.number().positive().default(80),
      size: z.number().positive().default(3.1),
      brightness: z.number().min(0).default(1.15),
      haze: z.object({ share: z.number().min(0).max(0.3).default(0.045), size: z.number().positive().default(13), light: z.number().min(0).max(0.18).default(0.045) }).prefault({}),
      striae: z.object({ share: z.number().min(0).max(1).default(0.3), count: z.number().int().min(1).max(80).default(30), length: z.number().min(0).default(2.8) }).prefault({}),
      near: zColor.default('#ffecc0'),
      middle: zColor.default('#fdc4a0'),
      far: zColor.default('#cc9ecf'),
    })
    .prefault({}),
  /** The coma: share of the dust that makes it, its radius (degrees), its colour at the heart and at the rim, its light, and that of the bright heart in it. */
  coma: z
    .object({
      share: z.number().min(0).max(0.6).default(0.11),
      radius: z.number().positive().default(1.15),
      inner: zColor.default('#fffde6'),
      outer: zColor.default('#9af9ce'),
      brightness: z.number().min(0).default(0.55),
      heart: z.number().min(0).default(1),
    })
    .prefault({}),
  /** The ion tail: how far it reaches (degrees), how far its waves throw it sideways (share of its length), seconds from head to end, its colours, its light. */
  ions: z
    .object({
      count: z.number().int().min(10).max(30_000).default(6400),
      reach: z.number().positive().default(21),
      kink: z.number().min(0).max(0.2).default(0.028),
      seconds: z.number().positive().default(26),
      near: zColor.default('#aae0ff'),
      far: zColor.default('#82a2ff'),
      brightness: z.number().min(0).default(1),
    })
    .prefault({}),
  /** Its picture on the river: share of its dots drawn there, share of its light, and how far ripples and rings move it (radians). */
  mirror: z.object({ dots: z.number().min(0).max(1).default(0.2), strength: z.number().min(0).default(1.5), ripple: z.number().min(0).max(0.05).default(0.006), rings: z.number().min(0).max(0.3).default(0.06) }).prefault({}),
  bloom: z.number().min(0).max(1).default(0.12),
  seed: z.number().int().default(66),
});
type Params = z.infer<typeof schema>;

/**
 * The comet's own axes in the sky (world space): towards the nucleus, away from the sun, and back
 * along the orbit, the way the dust tail bends. The first two agree with `tilt`; seen from inside
 * the sky, the third lies to the right of the second.
 */
export function cometFrame(azimuth: number, elevation: number, tilt: number): { nucleus: Vector3; away: Vector3; back: Vector3 } {
  const nucleus = new Vector3(...direction(azimuth, elevation));
  const a = azimuth * DEG;
  const e = elevation * DEG;
  const right = new Vector3(Math.cos(a), 0, Math.sin(a));
  const up = new Vector3(-Math.sin(e) * Math.sin(a), Math.cos(e), Math.sin(e) * Math.cos(a));
  const c = Math.cos(tilt * DEG);
  const s = Math.sin(tilt * DEG);
  return { nucleus, away: right.clone().multiplyScalar(c).addScaledVector(up, s), back: right.clone().multiplyScalar(s).addScaledVector(up, -c) };
}

/** Distance the comet is drawn at (units): beyond the mountains and the sky's dome. */
const FAR = 1500;
const PER_DEGREE = Math.tan(DEG);

/** Seconds a break in the ion tail takes to run out along it. */
const CUT_SECONDS = 11;

/** The comet: coma, curved dust tail with striae, and ion tail, each dot placed by its physics; its growth follows the run. */
export const comet: ComponentFactory<Params> = {
  type: 'giantsComet',
  version: 1,
  description: 'A comet in dots, placed by the physics of dust and ions: coma, broad curved dust tail with striae, narrow blue ion tail with kinks; it grows with the run and lies mirrored in the river.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const time = cast<F>(ctx.uniforms.time);
    const rand = seeded(p.seed * 4639);
    const frame = cometFrame(p.azimuth, p.elevation, p.tilt);
    const u = {
      tail: floatUniform(0.1),
      ion: floatUniform(0),
      coma: floatUniform(0.3),
      grains: floatUniform(0.1),
      light: floatUniform(0.3),
      /** Lifetimes that have passed since the start, and the ions' own seconds. */
      outflow: floatUniform(0),
      wind: floatUniform(0),
      swell: floatUniform(0),
      cut: uniform(new Vector3(-1000, 0, 0)),
      // Driven by the music (1 at rest).
      dust: floatUniform(1),
      glow: floatUniform(1),
      ions: floatUniform(1),
      kink: floatUniform(1),
      flow: floatUniform(1),
    };
    const byDay = cast<F>(mix(float(1), float(p.day), fullLight(g)));

    // A point of the comet's plane, x away from the sun and y back along the orbit (degrees), in the sky or on the river.
    const placed = (x: F, y: F, mirrored: F): V3 => {
      const d = cast<V3>(normalize(vec(frame.nucleus).add(vec(frame.away).mul(x.mul(PER_DEGREE))).add(vec(frame.back).mul(y.mul(PER_DEGREE)))));
      const nod = waterNod(g, d, time, cast<F>(float(p.mirror.ripple)), cast<F>(float(p.mirror.rings)));
      return cast<V3>(mix(cast<V3>(cameraPosition).add(d.mul(FAR)), onWater(g, d, nod).at, mirrored));
    };
    /** Share of the light that comes back from the river, by the angle it is seen at. */
    const given = (at: V3, mirrored: F): F => {
      const d = cast<V3>(normalize(at.sub(cameraPosition)));
      const share = float(1).sub(d.y.abs()).pow(5).mul(0.98).add(0.02).mul(p.mirror.strength);
      return cast<F>(mix(float(1), share, mirrored));
    };

    // ---- Dust and coma ----
    const dust = layDust({ count: scaledCount(p.dust.count, ctx.quality.detail, ctx.quality.particles), striae: p.dust.striae, coma: p.coma.share, beta: p.dust.beta, spread: p.dust.spread, haze: p.dust.haze }, rand);
    const again = Math.round(dust.count * p.mirror.dots);
    const larger = fullness(dust.count / p.dust.count);
    const all = dust.count + again;
    const home = new Float32Array(all * 3);
    const sizes = new Float32Array(all);
    const a = new Float32Array(all * 4);
    const b = new Float32Array(all * 4);
    a.set(dust.a);
    a.set(dust.a.subarray(0, again * 4), dust.count * 4);
    b.set(dust.b);
    b.set(dust.b.subarray(0, again * 4), dust.count * 4);
    for (let i = 0; i < all; i++) {
      const water = i >= dust.count;
      put3(home, i, water ? 1 : 0, 0, 0);
      // On the water a grain is a thing nearby: a twentieth of a unit there is what two units are in the sky.
      sizes[i] = (dust.size[water ? i - dust.count : i] as number) * (water ? 0.024 * p.dust.size : p.dust.size) * larger;
    }
    const lifeOf = (dot: DotNodes): { coma: F; life: F; phase: F; age: F } => {
      const coma = cast<F>(step(dot.extraB.z, 0));
      const life = cast<F>(dot.extraB.z.abs());
      const phase = cast<F>(fract(dot.extra.x.add(u.outflow.mul(mix(float(1), float(1).div(life), coma)))));
      return { coma, life, phase, age: cast<F>(pow(phase, AGE_POWER).mul(life)) };
    };
    const reach = u.tail.mul(p.dust.reach);
    const radius = u.coma.mul(u.swell.mul(0.4).add(1)).mul(p.coma.radius);
    /** The coma's grains leave fast enough to be turned back by the light at its rim. */
    const eject = radius.mul(reach).mul(4 * 0.42).sqrt().div(reach);
    const near = rgb(p.dust.near);
    const middle = rgb(p.dust.middle);
    const far = rgb(p.dust.far);
    const inner = rgb(p.coma.inner);
    const outer = rgb(p.coma.outer);
    const dustCloud = dotCloud({
      positions: home,
      sizes,
      extra: a,
      extraB: b,
      seed: p.seed,
      bloom: p.bloom,
      minPixels: 1.2,
      haze: { color: '#000000', density: 1e-5 },
      position: (dot) => {
        // Mirrors `grainPlace` in cometPhysics.ts.
        const { coma, age } = lifeOf(dot);
        const own = mix(float(1), eject, coma);
        const since = max(age.sub(dot.extra.w), 0);
        const x = dot.extraB.x.mul(own).mul(age).add(dot.extra.y.mul(age).mul(age)).add(dot.extra.z.mul(since).mul(since));
        const y = dot.extraB.y
          .mul(own)
          .mul(age)
          .add(dot.extra.y.mul(age).mul(age).mul(age).add(dot.extra.z.mul(since).mul(since).mul(since)).mul((2 * p.dust.curl) / 3));
        return placed(cast<F>(x.mul(reach)), cast<F>(y.mul(reach)), cast<F>(dot.home.x));
      },
      light: (dot, at) => {
        const { coma, life, phase, age } = lifeOf(dot);
        const shown = smoothstep(0, mix(float(0.1), float(0.05), coma), phase).mul(smoothstep(1, 0.62, phase));
        // The coma: white at the heart, green where the light breaks its gas up.
        const rim = smoothstep(0.05, 0.6, age.div(life));
        const head = mix(vec(inner), vec(outer), rim).mul(phase.mul(-0.6).add(1)).mul(u.glow).mul(u.swell.mul(0.5).add(1)).mul(p.coma.brightness);
        // The tail: warm white near the head, then rose, then violet, as the grains get finer.
        const out = smoothstep(0.05, 0.85, age);
        const tone = mix(mix(vec(near), vec(middle), out.mul(2).min(1)), vec(far), out.mul(2).sub(1).max(0));
        const broken = step(1e-4, dot.extra.z.abs());
        const comb = mix(float(0.5), smoothstep(dot.extra.w.add(0.02), dot.extra.w.add(0.2), age).mul(0.62), broken);
        const tail = tone.mul(comb).mul(out.mul(-0.55).add(1.25)).mul(u.dust).mul(p.dust.brightness);
        return cast<V3>(mix(tail, head, coma).mul(dot.extraB.w).mul(shown).mul(u.light).mul(byDay).mul(given(at, cast<F>(dot.home.x))));
      },
      scale: (dot) => {
        const { coma, age } = lifeOf(dot);
        // Grains join one after the other as the comet grows; the haze (the faintest dots) spreads on its way out.
        const share = mix(cast<F>(u.grains), u.coma.mul(0.65).add(0.35), coma);
        const wider = mix(float(1), age.mul(1.5).add(0.5), step(dot.extraB.w, 0.25));
        return cast<F>(smoothstep(share.add(0.03), share.sub(0.03), dot.seed).mul(wider));
      },
      renderOrder: -16,
      name: 'dust:particles',
    });

    // ---- Ions, and the bright heart ----
    const ions = scaledCount(p.ions.count, ctx.quality.detail, ctx.quality.particles);
    const below = Math.round(ions * p.mirror.dots);
    const HEART = [
      [62, 0.3],
      [30, 0.6],
      [11, 1.7],
    ] as const;
    const n = ions + below + HEART.length * 2;
    const ionHome = new Float32Array(n * 3);
    const ionSize = new Float32Array(n);
    const ionA = new Float32Array(n * 4);
    const ionB = new Float32Array(n * 4);
    const gauss = (): number => (rand() + rand() + rand() + rand() - 2) * 0.87;
    const whole = ION_RAYS.reduce((sum, r) => sum + r.light, 0);
    let k = 0;
    const heart = (water: boolean): void => {
      HEART.forEach(([size, light], i) => {
        put3(ionHome, k, water ? 1 : 0, 1, 0);
        ionSize[k] = water ? size * 0.036 : size;
        put4(ionA, k, 0, 0, 0, light);
        put4(ionB, k, i / 2, 0, 0, 0);
        k++;
      });
    };
    for (let i = 0; i < ions; i++) {
      let pick = rand() * whole;
      const ray = ION_RAYS.find((r) => (pick -= r.light) < 0) ?? (ION_RAYS[0] as (typeof ION_RAYS)[number]);
      const own = rand();
      put3(ionHome, k, 0, 0, 0);
      ionSize[k] = (1.3 + 1.5 * own * own) * larger;
      put4(ionA, k, rand(), ray.angle, rand(), 0.55 + 0.45 * ray.light);
      put4(ionB, k, gauss(), own, 0, 0);
      k++;
    }
    heart(false);
    for (let i = 0; i < below; i++) {
      put3(ionHome, k, 1, 0, 0);
      ionSize[k] = (ionSize[i] as number) * 0.055;
      ionA.set(ionA.subarray(i * 4, i * 4 + 4), k * 4);
      ionB.set(ionB.subarray(i * 4, i * 4 + 4), k * 4);
      k++;
    }
    heart(true);
    const along = (dot: DotNodes): F => cast<F>(pow(fract(dot.extra.x.add(u.wind.div(p.ions.seconds))), 0.9));
    const length = u.ion.mul(0.65).add(0.35).mul(u.tail.mul(0.5).add(0.5)).mul(p.ions.reach);
    const ionNear = rgb(p.ions.near);
    const ionFar = rgb(p.ions.far);
    const ionCloud = dotCloud({
      positions: ionHome,
      sizes: ionSize,
      extra: ionA,
      extraB: ionB,
      seed: p.seed + 1,
      bloom: p.bloom,
      minPixels: 1.2,
      haze: { color: '#000000', density: 1e-5 },
      position: (dot) => {
        // Mirrors `ionPlace` in cometPhysics.ts.
        const s = along(dot);
        const x = pow(s, 1.12);
        let wave = cast<F>(float(0));
        for (const w of ION_WAVES) wave = cast<F>(wave.add(sin(s.mul(w.count).sub(u.wind.mul(w.rate / 60)).add(dot.extra.z.mul(0.16 * w.count)).mul(Math.PI * 2)).mul(w.share)));
        const y = x.mul(tan(dot.extra.y.mul(DEG))).add(pow(s, 1.35).mul(wave).mul(u.kink).mul(p.ions.kink));
        const loose = dot.extraB.x.mul(s.mul(0.2).add(0.05));
        const ion = float(1).sub(dot.home.y);
        return placed(cast<F>(x.mul(length).mul(ion)), cast<F>(y.mul(length).add(loose).mul(ion)), cast<F>(dot.home.x));
      },
      light: (dot, at) => {
        const s = along(dot);
        // Knots run out along the rays; now and then the tail breaks off and a new one follows it.
        const knots = pow(sin(s.mul(3.3).sub(u.wind.div(9)).add(dot.extra.y.mul(0.31)).mul(Math.PI * 2)).mul(0.5).add(0.5), 5);
        const gap = s.sub(time.sub(u.cut.x).div(CUT_SECONDS));
        const cut = exp(sq(gap.div(0.055)).negate()).mul(-0.9).add(exp(sq(gap.sub(0.09).div(0.05)).negate()).mul(1.1)).mul(u.cut.y).add(1).max(0);
        const ion = mix(vec(ionNear), vec(ionFar), s)
          .mul(knots.mul(1.1).add(0.42))
          .mul(smoothstep(0, 0.04, s))
          .mul(float(1).sub(s).pow(0.7))
          .mul(dot.extraB.y.mul(0.8).add(0.6))
          .mul(dot.extra.w)
          .mul(cut)
          .mul(u.ion)
          .mul(u.ions)
          .mul(p.ions.brightness);
        const core = mix(vec(outer), vec(inner), smoothstep(0, 1, dot.extraB.x)).mul(dot.extra.w).mul(u.light.mul(0.5).add(0.5)).mul(u.glow).mul(u.swell.mul(0.6).add(1)).mul(p.coma.heart);
        return cast<V3>(mix(ion, core, dot.home.y).mul(byDay).mul(given(at, cast<F>(dot.home.x))));
      },
      scale: (dot) => cast<F>(mix(float(1), u.coma.mul(u.swell.mul(0.35).add(1)).mul(0.65).add(0.35), dot.home.y)),
      renderOrder: -15,
      name: 'ions:particles',
    });

    const clock = new GrowthClock();
    const growth: Growth = { tail: 0, ion: 0, coma: 0, grains: 0, light: 0 };
    let swell = 0;
    let pending = 0;
    const group = new Group();
    group.add(dustCloud.object, ionCloud.object);
    return {
      object: group,
      reactive: { dust: u.dust, glow: u.glow, ion: u.ions, kink: u.kink, flow: u.flow },
      update(f) {
        const dt = Math.min(0.25, f.dt);
        growthOf(clock.update(f.game.progress, f.game.daylight ?? 1, p.resting, f.dt, p.seconds), growth);
        u.tail.value = growth.tail;
        u.ion.value = growth.ion;
        u.coma.value = growth.coma;
        u.grains.value = growth.grains;
        u.light.value = growth.light;
        // Both clocks only ever run forwards; their pace may change without a jump.
        const pace = Math.max(0.1, u.flow.value) * (ctx.quality.reducedMotion ? 0.6 : 1);
        u.outflow.value += (dt * pace) / p.dust.lifetime;
        u.wind.value += dt * pace;
        // A QUAD tears at it: the coma swells over a second and settles over five.
        pending = Math.max(0, pending - dt * 0.9);
        const goal = pending > 0 ? 1 : 0;
        swell += (goal - swell) * (1 - Math.exp(-dt / (goal > swell ? 0.7 : 3.4)));
        u.swell.value = swell;
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) pending = 1;
      },
      onCall(call) {
        if (call.action !== 'burst') return;
        // The ion tail breaks off and runs away outward: ask only when the last one is out of sight.
        if (call.time - u.cut.value.x < CUT_SECONDS) return;
        u.cut.value.set(call.time, 1, 0);
      },
      setPresence(v) {
        dustCloud.setPresence(v);
        ionCloud.setPresence(v);
      },
      dispose() {
        dustCloud.dispose();
        ionCloud.dispose();
      },
    };
  },
};
