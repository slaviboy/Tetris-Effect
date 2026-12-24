import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { Fn, If, asin, atan, cameraPosition, clamp, exp, float, max, mix, mx_cell_noise_float, mx_fractal_noise_float, mx_noise_float, normalize, positionWorld, screenCoordinate, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { dotCloud, floatUniform, noBloom, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { cast, firstLight, fullLight, giants, onWater, put3, put4, rgb, skyColour, sq, throughTheNight, tint, waterNod, type F, type Giants, type V3 } from './shared';
import { DEG, direction, mirroredOn, ramp } from './valley';

const tones = (top: string, mid: string, low: string) => z.object({ top: zColor.default(top), mid: zColor.default(mid), low: zColor.default(low) }).prefault({});

const schema = z.object({
  /** The clear sky's colours overhead, half way up and along the horizon: at night, at first light, in the full morning. As written, so the picture shows them. */
  night: tones('#070d20', '#0d1c3c', '#1c4054'),
  rose: tones('#221d50', '#573a78', '#9e5a80'),
  gold: tones('#4c4690', '#a0709e', '#eab07c'),
  /**
   * The light before the sun, low over the mountains: its colour early and late, its bearing (degrees
   * from the middle of the board), how wide and how high it reaches (degrees), its strength. `calm`:
   * the share of the day's brightness kept back behind the board. `fire` and `smoulder`: the light
   * behind the mountains after a QUAD, close to where the pieces went down and further away.
   */
  dawn: z
    .object({
      early: zColor.default('#d65c78'),
      late: zColor.default('#ffc266'),
      bearing: z.number().default(24),
      spread: z.number().positive().default(25),
      height: z.number().positive().default(5),
      strength: z.number().min(0).default(0.55),
      calm: z.number().min(0).max(0.8).default(0.34),
      fire: zColor.default('#ffa868'),
      smoulder: zColor.default('#d8503c'),
    })
    .prefault({}),
  /** Thin long clouds low in the sky, which take the dawn's colours from below: how much of it they cover, between which heights (degrees), how fast they drift. */
  clouds: z.object({ amount: z.number().min(0).max(1).default(0.5), height: z.tuple([z.number(), z.number()]).default([2.2, 10]), drift: z.number().min(0).default(0.004) }).prefault({}),
  /** Single stars: how many over the whole sky, their light, how strongly they twinkle low down, and their two colours. The faint ones go out first as the day comes. */
  stars: z
    .object({
      count: z.number().int().min(0).max(20_000).default(6800),
      brightness: z.number().min(0).default(1),
      twinkle: z.number().min(0).max(1).default(0.45),
      cool: zColor.default('#b9d2ff'),
      warm: zColor.default('#ffe2c0'),
    })
    .prefault({}),
  /** The Milky Way in dots, with a glow behind them: where it stands (bearing at the horizon and at 19 degrees up), its width (degrees), its light. */
  milkyWay: z
    .object({
      count: z.number().int().min(0).max(20_000).default(7000),
      foot: z.number().default(-41),
      top: z.number().default(-24),
      width: z.number().positive().default(4.6),
      brightness: z.number().min(0).default(0.72),
      glow: z.number().min(0).default(0.12),
      color: zColor.default('#9fb8e6'),
    })
    .prefault({}),
  /** The stars' pictures on the river: share of their light, how far the slow ripples and the giants' rings move them (radians), how far the water draws them out (units). */
  mirror: z.object({ strength: z.number().min(0).default(2.5), ripple: z.number().min(0).max(0.05).default(0.005), rings: z.number().min(0).max(0.3).default(0.05), draw: z.number().min(0).default(0.3) }).prefault({}),
  seed: z.number().int().default(11),
});
type Params = z.infer<typeof schema>;

export interface StarLayout {
  readonly count: number;
  /** Unit directions. */
  readonly home: Float32Array;
  readonly size: Float32Array;
  readonly color: Float32Array;
  /** kind (0 in the sky, 1 on the water), when it fades out as the day comes (daylight), twinkle's pace, its phase. */
  readonly extra: Float32Array;
}

/** The bearing of the Milky Way's middle at an elevation (degrees). */
export const milkyWayAt = (m: { readonly foot: number; readonly top: number }, elevation: number): number => m.foot + ((m.top - m.foot) * elevation) / 19;

/**
 * Lays out the stars: as many of each brightness as a real sky has (about four times as many for
 * each magnitude fainter), most of them where the player looks; the Milky Way with its dark lane;
 * and, once more, those whose picture falls on the river.
 */
export function layStars(p: Pick<Params, 'stars' | 'milkyWay'>, seed: number, level: number, onRiver: (x: number, z: number) => boolean, scale: (count: number) => number): StarLayout {
  const rand = seeded(seed * 6151);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(Math.PI * 2 * rand());
  const cool = rgb(p.stars.cool);
  const warm = rgb(p.stars.warm);
  const milk = rgb(p.milkyWay.color);
  const list: { azimuth: number; elevation: number; size: number; light: number; gone: number; tone: number; own: number }[] = [];
  const singles = scale(p.stars.count);
  for (let i = 0; i < singles; i++) {
    const ahead = rand() < 0.72;
    const azimuth = ahead ? -52 + 104 * rand() : rand() * 360;
    const elevation = ahead ? 0.4 + 30 * Math.pow(rand(), 0.94) : Math.asin(0.01 + 0.98 * rand()) / DEG;
    // Counts grow fourfold for each magnitude, light falls to 40 %: brightness goes as u^(-1/1.5).
    const light = Math.min(3.4, 0.17 * Math.pow(1 - rand() * 0.9996, -1 / 1.42));
    const rank = Math.min(1, Math.log(light / 0.17) / Math.log(20));
    list.push({ azimuth, elevation, size: 1.75 + 2.5 * rank, light, gone: 0.04 + 0.5 * rank * rank + 0.05 * rand(), tone: rand(), own: 1 });
  }
  const crowd = scale(p.milkyWay.count);
  for (let i = 0, tries = 0; i < crowd && tries < crowd * 6; tries++) {
    const elevation = -1 + 48 * Math.pow(rand(), 1.25);
    const across = gauss() * (0.55 + 0.5 * rand());
    // The dark lane beside the middle, and knots and gaps along the band.
    const lane = Math.exp(-Math.pow((across - 0.16 - 0.14 * Math.sin(elevation * 0.42)) / 0.21, 2));
    const knots = 0.55 + 0.45 * Math.sin(elevation * 0.71 + 1.3 * Math.sin(across * 2.3 + elevation * 0.2)) * Math.sin(elevation * 0.29 + 2.2);
    if (elevation < 0.4 || rand() < lane * 0.82 || rand() > 0.35 + 0.65 * knots) continue;
    const tilt = Math.cos(Math.atan((p.milkyWay.top - p.milkyWay.foot) / 19));
    const azimuth = milkyWayAt(p.milkyWay, elevation) + (across * p.milkyWay.width) / Math.max(0.3, tilt * Math.cos(elevation * DEG));
    list.push({ azimuth, elevation, size: 1.5 + 1.1 * rand() * rand(), light: p.milkyWay.brightness * (0.25 + 0.75 * Math.pow(rand(), 2)) * (0.55 + 0.45 * Math.exp(-across * across)), gone: 0.03 + 0.1 * rand(), tone: -1, own: 1 });
    i++;
  }
  // The water shows only what is bright enough for it.
  for (const s of [...list]) {
    if (s.light < 0.26) continue;
    const at = mirroredOn(level, s.azimuth, s.elevation);
    if (at && at.distance < 420 && onRiver(at.x, at.z)) list.push({ ...s, own: 0 });
  }
  const n = list.length;
  const out = { count: n, home: new Float32Array(n * 3), size: new Float32Array(n), color: new Float32Array(n * 3), extra: new Float32Array(n * 4) };
  list.forEach((s, i) => {
    put3(out.home, i, ...direction(s.azimuth, s.elevation));
    // The air reddens and dims what stands low.
    const mass = 1 / (Math.sin(s.elevation * DEG) + 0.03);
    const dim = Math.exp(-0.055 * mass);
    const c = s.tone < 0 ? milk : { x: cool.x + (warm.x - cool.x) * ramp(0.35, 1, s.tone), y: cool.y + (warm.y - cool.y) * ramp(0.35, 1, s.tone), z: cool.z + (warm.z - cool.z) * ramp(0.35, 1, s.tone) };
    put3(out.color, i, c.x * s.light * dim, c.y * s.light * dim * (0.92 + 0.08 * dim), c.z * s.light * dim * (0.8 + 0.2 * dim));
    // On the water a star is a thing nearby: its size is given in pixels' worth of its distance.
    out.size[i] = s.own === 1 ? s.size : 0.05 + 0.035 * s.size;
    put4(out.extra, i, 1 - s.own, s.gone, 1.6 + 4.2 * rand(), rand() * Math.PI * 2);
  });
  return out;
}

function setAir(g: Giants, p: Params): void {
  const a = g.air;
  for (const key of ['night', 'rose', 'gold'] as const) {
    a[key].top.value.copy(rgb(p[key].top));
    a[key].mid.value.copy(rgb(p[key].mid));
    a[key].low.value.copy(rgb(p[key].low));
  }
  const d = p.dawn;
  a.early.value.copy(rgb(d.early));
  a.late.value.copy(rgb(d.late));
  a.fire.value.copy(rgb(d.fire));
  a.smoulder.value.copy(rgb(d.smoulder));
  a.bearing.value = d.bearing * DEG;
  a.spread.value = d.spread * DEG;
  a.height.value = d.height;
  a.strength.value = d.strength;
  a.calm.value = d.calm;
}

/** The sky from the clean night to the gold and violet morning, its stars, and their pictures on the river. */
export const sky: ComponentFactory<Params> = {
  type: 'giantsSky',
  version: 1,
  description: 'A sky that turns from a clean starry night through violet and rose to gold, with the Milky Way, thin low clouds and stars mirrored in the river.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    setAir(g, p);
    const time = cast<F>(ctx.uniforms.time);
    const day = cast<F>(g.air.day);
    const u = { presence: floatUniform(1), stars: floatUniform(1), twinkle: floatUniform(1), milkyWay: floatUniform(1), clouds: floatUniform(1) };

    // ---- The dome ----
    const d = cast<V3>(normalize(cast<V3>(positionWorld).sub(cameraPosition)));
    const up = cast<F>(asin(clamp(d.y, -1, 1)).div(DEG));
    const bearing = cast<F>(atan(d.x, d.z.negate()).div(DEG));
    const first = firstLight(g);
    const full = fullLight(g);
    const mw = p.milkyWay;
    const colour = Fn(() => {
      const c = vec3(skyColour(g, d)).toVar();
      // The light of the stars too faint to be seen one by one.
      If(day.lessThan(0.3).and(up.lessThan(60)), () => {
        const off = bearing.sub(up.mul((mw.top - mw.foot) / 19).add(mw.foot)).mul(Math.cos(Math.atan((mw.top - mw.foot) / 19)) / mw.width);
        const body = exp(sq(off).mul(-0.62));
        const mottle = mx_fractal_noise_float(vec3(bearing.mul(0.16), up.mul(0.2), 3.7), 3, 2, 0.5).mul(0.75).add(0.6);
        const lane = exp(sq(off.sub(0.16).sub(sin(up.mul(0.42)).mul(0.14)).div(0.24)).negate()).mul(0.7);
        c.addAssign(tint(mw.color).mul(body.mul(mottle.max(0)).mul(float(1).sub(lane)).mul(mw.glow).mul(u.milkyWay).mul(smoothstep(0.3, 0.02, day)).mul(smoothstep(0, 7, up))));
      });
      // Long thin clouds: dark against the stars, then lit from below.
      const [c0, c1] = p.clouds.height;
      const band = smoothstep(c0, c0 + 2.2, up).mul(smoothstep(c1 + 3, c1 - 2, up));
      const body = mx_fractal_noise_float(vec3(bearing.mul(0.052).sub(time.mul(p.clouds.drift)), up.mul(0.62).add(mx_noise_float(vec3(bearing.mul(0.05), 7.3, 0)).mul(1.1)), 1.9), 3, 2.1, 0.5);
      const thick = smoothstep(0.02, 0.62, body).mul(band).mul(p.clouds.amount).mul(u.clouds);
      const near = exp(sq(bearing.mul(DEG).sub(g.air.bearing).div(g.air.spread.mul(1.7))).negate()).mul(0.75).add(0.25);
      const glow = mix(g.air.early, g.air.late, full).mul(near).mul(exp(up.div(-9))).mul(0.62);
      const under = mix(g.air.night.low.mul(0.62), c.mul(0.84).add(glow), first);
      c.assign(mix(c, under, thick.mul(mix(float(0.5), float(0.72), first))));
      // A grain finer than one step of the display, so that the dark gradient does not band.
      const grain = mx_cell_noise_float(vec3(screenCoordinate.xy, 3)).add(mx_cell_noise_float(vec3(screenCoordinate.xy, 9))).sub(1);
      return max(c.mul(grain.mul(0.035).add(1)).add(grain.mul(0.0005)), 0);
    })();
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(throughTheNight(g, cast<V3>(colour)), 1);
    material.opacityNode = u.presence;
    material.transparent = true;
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    noBloom(material);
    const shape = new SphereGeometry(950, 48, 32);
    const dome = new Mesh(shape, material);
    dome.name = 'valley:sky';
    dome.renderOrder = -20;
    dome.frustumCulled = false;

    // ---- The stars ----
    const layout = layStars(p, p.seed, g.valley.river.level, (x, zz) => g.valley.shore(x, zz) < -0.6, (count) => scaledCount(count, ctx.quality.detail, ctx.quality.particles));
    const mirrored = (dot: { extra: { x: unknown } }): F => cast<F>(dot.extra.x);
    const still = ctx.quality.reducedMotion ? 0.35 : 1;
    const stars = dotCloud({
      positions: layout.home,
      sizes: layout.size,
      colors: layout.color,
      extra: layout.extra,
      seed: p.seed,
      bloom: 0.12,
      minPixels: 1.25,
      dimAtFloor: false,
      haze: { color: '#000000', density: 1e-5 },
      position: (dot) => {
        const low = onWater(g, dot.home, waterNod(g, dot.home, time, cast<F>(float(p.mirror.ripple * still)), cast<F>(float(p.mirror.rings)))).at;
        return cast<V3>(mix(cast<V3>(cameraPosition).add(dot.home.mul(1600)), low, mirrored(dot)));
      },
      light: (dot) => {
        const shown = smoothstep(dot.extra.y.add(0.2), dot.extra.y, day);
        // Near the horizon a star shines through more air: it flickers more.
        const low = exp(dot.home.y.mul(-5));
        const flicker = sin(time.mul(dot.extra.z.mul(2.1)).add(dot.extra.w.mul(3))).mul(sin(time.mul(dot.extra.z).add(dot.extra.w)));
        const alive = flicker.mul(low.mul(0.75).add(0.25)).mul(p.stars.twinkle * still).mul(u.twinkle).add(1);
        const share = mix(float(1), onWater(g, dot.home, cast<F>(float(0))).share.mul(p.mirror.strength).mul(alive), mirrored(dot));
        return cast<V3>(dot.color.mul(shown).mul(alive.max(0)).mul(share).mul(u.stars).mul(p.stars.brightness));
      },
      // On the water a point of light is drawn out towards the player.
      stretch: (dot) => cast<V3>(vec3(0, mirrored(dot).mul(p.mirror.draw).mul(sin(time.mul(dot.extra.z.mul(0.6)).add(dot.extra.w.mul(2))).mul(0.35).add(0.65)), 0)),
      renderOrder: -18,
      name: 'stars:particles',
    });

    const group = new Group();
    group.add(dome, stars.object);
    return {
      object: group,
      reactive: { stars: u.stars, twinkle: u.twinkle, milkyWay: u.milkyWay, clouds: u.clouds },
      update(f) {
        g.air.day.value = f.game.daylight ?? 1;
      },
      setPresence(v) {
        u.presence.value = v;
        dome.visible = v > 1e-3;
        stars.setPresence(v);
      },
      dispose() {
        shape.dispose();
        material.dispose();
        stars.dispose();
      },
    };
  },
};
