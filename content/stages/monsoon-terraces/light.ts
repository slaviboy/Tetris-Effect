import { DAYLIGHT, z, zColor } from '@prismfall/sdk';

/**
 * The light over the valley: what the manifest says about it, and the same light as plain numbers.
 *
 * Everything in this world that shines does so with the sky's light: the dome shows it, every step
 * of the stair mirrors it, the mist and the wet banks are lit by it. So there is one description of
 * the sky, `SkyParams`, and one function of a direction and an hour. `nodes.ts` holds that function
 * for the shaders; `skyAt` here is the same function without its clouds' noise (it is asked for a
 * clear or a covered sky), for the tests that keep the ground behind the board dark.
 *
 * An hour is `day`: 0 the night every run begins in, about a third to a half the dawn, 1 the day.
 */

export type Rgb = readonly [number, number, number];

/** A colour as the screen shows it, as linear light. */
export function light(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return [c(((n >> 16) & 255) / 255), c(((n >> 8) & 255) / 255), c((n & 255) / 255)];
}

const tone = (zenith: string, middle: string, horizon: string, cloud: string, lit: string, mist: string) =>
  z.object({ zenith: zColor.default(zenith), middle: zColor.default(middle), horizon: zColor.default(horizon), cloud: zColor.default(cloud), lit: zColor.default(lit), mist: zColor.default(mist) }).prefault({});

const body = (azimuth: number, elevation: number, size: number, color: string, strength: number, halo: number) =>
  z
    .object({
      /** Degrees right of straight ahead, degrees above the horizon, and its apparent radius in degrees. */
      azimuth: z.number().default(azimuth),
      elevation: z.number().default(elevation),
      size: z.number().positive().default(size),
      color: zColor.default(color),
      /** Light of its disc (1 = white on screen) and of the glow around it. */
      light: z.number().min(0).default(strength),
      halo: z.number().min(0).default(halo),
    })
    .prefault({});

export const skySchema = z.object({
  /**
   * The colours of the sky at night, at dawn and by day, as the screen shows them: overhead, in the
   * middle, at the horizon; the clouds' undersides and their lit edges; the mist in the valley.
   */
  night: tone('#14233f', '#274168', '#466480', '#141f33', '#b9c9e0', '#243c55'),
  dawn: tone('#3c5078', '#845a8c', '#e0794c', '#4a4766', '#ff9670', '#5f5a82'),
  day: tone('#659bb9', '#95c2d4', '#e6e6d4', '#758e9b', '#f6f4ea', '#9ab6c4'),
  /** How high the middle and the overhead colour are reached (sine of the elevation: 0.17 is 10 degrees). */
  heights: z.tuple([z.number().positive(), z.number().positive()]).default([0.15, 0.46]),
  moon: body(-27, 12.4, 1.15, '#e4ecf8', 1.15, 1),
  /** Share of the moon's face that is lit. */
  phase: z.number().min(0.05).max(1).default(0.88),
  sun: body(31, 8.2, 1.05, '#ffe2ac', 3.4, 1.4),
  /** The dawn's glow low over where the sun will come up: colour, strength, degrees to each side, and height (sine). */
  glow: z.object({ color: zColor.default('#ffb074'), strength: z.number().min(0).default(0.9), spread: z.number().positive().default(34), height: z.number().positive().default(0.16) }).prefault({}),
  clouds: z
    .object({
      /** Size of the clouds (higher = smaller), how flat the deck lies (lower = drawn out more towards the horizon), softness of their edges. */
      scale: z.number().positive().default(0.62),
      flat: z.number().positive().default(0.17),
      soft: z.number().positive().default(0.34),
      /** How far the deck stands open at the start of the night and by full day (0 closed, 1 clear). */
      open: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.44, 0.62]),
      /** How much further it stands open around the moon, which would else spend minutes behind a bank (0: no more than elsewhere). */
      moon: z.number().min(0).max(1).default(0.42),
      /** Drift in cloud sizes a second (to the right, towards the viewer). */
      drift: z.tuple([z.number(), z.number()]).default([0.012, 0.005]),
      /** How much of the sky behind them they hide. */
      cover: z.number().min(0).max(1).default(0.94),
      /**
       * The rain cloud that stands over the head of the valley, behind the board: what is left of a
       * cloud's light in it; it is whole up to `from` degrees off straight ahead and ends at `to`; how
       * far it spreads on its way up, and how deep its edges billow (both as sines of an angle).
       */
      storm: z
        .object({ light: z.number().min(0).max(1).default(0.5), from: z.number().default(12.5), to: z.number().default(27), spread: z.number().min(0).default(0.42), billow: z.number().min(0).default(0.3) })
        .prefault({}),
    })
    .prefault({}),
  stars: z.object({ amount: z.number().min(0).max(1).default(0.62), light: z.number().min(0).default(1.25), size: z.number().positive().default(1), twinkle: z.number().min(0).max(1).default(0.35) }).prefault({}),
  /**
   * The valley behind the board lies in the shadow of that cloud: within `inner` degrees of straight
   * ahead land, water and mist keep only this share of their light (by night, by day), and all of it
   * from `outer` degrees on. The sky keeps the same share where the cloud itself stands.
   */
  calm: z.object({ inner: z.number().default(11), outer: z.number().default(29), night: z.number().min(0).max(1).default(0.62), day: z.number().min(0).max(1).default(0.42) }).prefault({}),
  /** Mist: how quickly distance fades into it (the square of distance times density), how much more of it lies in the valley's bottom, and between what heights that begins and is full. */
  mist: z.object({ density: z.number().positive().default(0.0027), valley: z.number().min(0).default(1.1), from: z.number().default(-13), full: z.number().default(-36), moon: z.number().min(0).default(0.9) }).prefault({}),
  /** While the lanterns of a QUAD are out, a cloud takes this share of the daylight away, the blue last: a dusk of its own. */
  hush: z.number().min(0).max(0.9).default(0.7),
  /** The mountains across the valley, nearest first. */
  ranges: z
    .array(
      z.object({
        distance: z.number().positive(),
        /** Height of the crest in degrees above the horizon: its middle, how much it rises and falls, and how much higher it stands behind the board. */
        crest: z.number(),
        relief: z.number(),
        middle: z.number().default(0),
        /** Peaks per hundred degrees, and how sharp they are (0 round .. 1 sharp). */
        peaks: z.number().positive().default(7),
        sharp: z.number().min(0).max(1).default(0.35),
        /** How far it has gone into the mist at its crest and at its foot. */
        haze: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
        seed: z.number().default(1),
      }),
    )
    .max(5)
    .default([
      { distance: 560, crest: 3.4, relief: 1.6, middle: 1.2, peaks: 8, sharp: 0.25, haze: [0.3, 0.92], seed: 2 },
      { distance: 700, crest: 5.6, relief: 2.4, middle: 3.6, peaks: 6, sharp: 0.4, haze: [0.5, 0.96], seed: 5 },
      { distance: 860, crest: 7.6, relief: 3, middle: 5.4, peaks: 5, sharp: 0.5, haze: [0.68, 0.98], seed: 9 },
    ]),
  /** Colour of the mountains themselves at night and by day, before the mist. */
  rock: z.tuple([zColor, zColor]).default(['#0b1420', '#2c4a4a']),
});

export type SkyParams = z.infer<typeof skySchema>;
export type Hour = 'night' | 'dawn' | 'day';

const RAD = Math.PI / 180;
/** Unit vector towards an azimuth (right of -z) and an elevation, in degrees. */
export function toward(azimuth: number, elevation: number): Rgb {
  const c = Math.cos(elevation * RAD);
  return [Math.sin(azimuth * RAD) * c, Math.sin(elevation * RAD), -Math.cos(azimuth * RAD) * c];
}

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const add3 = (a: Rgb, b: Rgb, k = 1): Rgb => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Rgb, b: Rgb): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** When the hours change into each other (values of `day`): night gives way to dawn, and dawn to day. Shared with the shaders. */
export const HOURS = { dawn: [0.06, 0.5], day: [0.66, 1] } as const;

/** How far night has gone over into dawn, and dawn into day (0..1 each): every colour here is mixed by the two. */
export type Hours = readonly [toDawn: number, toDay: number];
export function hours(day: number): Hours {
  return [smooth(HOURS.dawn[0], HOURS.dawn[1], day), smooth(HOURS.day[0], HOURS.day[1], day)];
}

/** How much light is left in a direction `azimuth` degrees off the board's: the calm behind the playfield. */
export function calmAt(look: SkyParams, azimuth: number, [toDawn, toDay]: Hours): number {
  const c = look.calm;
  return mix(mix(c.night, c.day, Math.max(toDay, toDawn * 0.5)), 1, smooth(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), Math.abs(Math.sin(azimuth * RAD))));
}

/** The halo of the moon or sun: three lobes about its direction, as powers of the cosine. Shared with the shaders. */
export const HALO = [
  [900, 0.5],
  [95, 0.17],
  [16, 0.055],
] as const;
/** The same for the sun, wider: it stands in mist. */
export const SUN_HALO = [
  [700, 0.55],
  [70, 0.24],
  [9, 0.11],
] as const;

const lobes = (cos: number, halo: readonly (readonly [number, number])[]): number => halo.reduce((s, [n, k]) => s + Math.pow(Math.max(0, cos), n) * k, 0);

/**
 * The sky's light in a direction at an hour, with no cloud (`cover` 0) or the thick of one (1) there: the
 * shaders' `sky()` with its noise taken out. Without the discs and the calm.
 */
export function skyAt(look: SkyParams, azimuth: number, elevation: number, [toDawn, toDay]: Hours, cover: number): Rgb {
  const dir = toward(azimuth, Math.max(0, elevation));
  const low = smooth(0, look.heights[0], dir[1]);
  const high = smooth(look.heights[0] * 0.6, look.heights[1], dir[1]);
  const gradient = (h: Hour): Rgb => mix3(mix3(light(look[h].horizon), light(look[h].middle), low), light(look[h].zenith), high);
  let clear = mix3(mix3(gradient('night'), gradient('dawn'), toDawn), gradient('day'), toDay);
  const nearMoon = Math.max(0, dot(dir, toward(look.moon.azimuth, look.moon.elevation)));
  const nearSun = Math.max(0, dot(dir, toward(look.sun.azimuth, look.sun.elevation)));
  clear = add3(clear, light(look.moon.color), lobes(nearMoon, HALO) * look.moon.halo * (1 - toDawn));
  clear = add3(clear, light(look.sun.color), lobes(nearSun, SUN_HALO) * look.sun.halo * toDay);
  clear = add3(clear, light(look.glow.color), dawnGlow(look, azimuth, dir[1]) * toDawn * (1 - toDay));
  if (cover <= 0) return clear;
  const lit = cloudLight(nearMoon, nearSun, toDawn, toDay);
  const cloud = mix3(mix3(light(look.night.cloud), light(look.dawn.cloud), toDawn), light(look.day.cloud), toDay);
  const edge = mix3(mix3(light(look.night.lit), light(look.dawn.lit), toDawn), light(look.day.lit), toDay);
  const k = mix(1, look.clouds.storm.light, stormAt(look, azimuth, elevation));
  const c = add3(cloud, edge, lit * CLOUD_LIGHT.thick);
  return mix3(clear, [c[0] * k, c[1] * k, c[2] * k], cover * look.clouds.cover);
}

/** How much of a direction belongs to the rain cloud at the head of the valley (without its billows): all of it behind the board. */
export function stormAt(look: SkyParams, azimuth: number, elevation: number): number {
  const s = look.clouds.storm;
  return 1 - smooth(Math.sin(s.from * RAD), Math.sin(s.to * RAD), Math.abs(Math.sin(azimuth * RAD)) - Math.sin(Math.max(0, elevation) * RAD) * s.spread);
}

/** What the rain cloud leaves of the light in a direction of the sky. */
export function skyLeft(look: SkyParams, azimuth: number, elevation: number, [toDawn, toDay]: Hours): number {
  return mix(1, mix(look.calm.night, look.calm.day, Math.max(toDay, toDawn * 0.5)), stormAt(look, azimuth, elevation));
}

/** The dawn's glow over the place where the sun will rise. */
export function dawnGlow(look: SkyParams, azimuth: number, sine: number): number {
  const a = (azimuth - look.sun.azimuth) / look.glow.spread;
  return look.glow.strength * Math.exp(-a * a) * Math.exp(-sine / look.glow.height);
}

/** How strongly a cloud's thin edge is lit: by the moon near it, by the low sun, by the whole day; and what of that comes through the thick of it. Shared with the shaders. */
export const CLOUD_LIGHT = { moon: [22, 0.75, 4, 0.1], sun: [10, 0.85, 2, 0.3], day: 0.62, thick: 0.14 } as const;
export function cloudLight(nearMoon: number, nearSun: number, toDawn: number, toDay: number): number {
  const [n1, k1, n2, k2] = CLOUD_LIGHT.moon;
  const [m1, l1, m2, l2] = CLOUD_LIGHT.sun;
  const moon = Math.pow(nearMoon, n1) * k1 + Math.pow(nearMoon, n2) * k2;
  const sun = Math.pow(nearSun, m1) * l1 + Math.pow(nearSun, m2) * l2;
  return mix(mix(moon, sun, toDawn), CLOUD_LIGHT.day + sun * 0.4, toDay);
}

/** How far the lowest steps are ahead of the sky, in `day`: with the dawn, and with the day after it. Shared with the shaders. */
export const WATER_LEAD = { dawn: 0.36, day: 0.1, power: 1.4 } as const;

/**
 * The hours a step's water shows. The dawn enters the valley from below: the lowest steps, which look
 * at the open sky over the plain, take its colours well before the sky overhead has them, and the
 * others follow upward. `up` is how far up the stair a step lies, 0 at the bottom and 1 at the
 * player's eye.
 */
export function waterHours(day: number, up: number): Hours {
  const lead = 4 * day * (1 - day) * Math.pow(1 - clamp01(up), WATER_LEAD.power);
  return [hours(day + lead * WATER_LEAD.dawn)[0], hours(day + lead * WATER_LEAD.day)[1]];
}

/** What a dusk leaves of red, green and blue (their mean is one). Shared with the shaders. */
export const DUSK = [0.66, 0.96, 1.55] as const;

/** How much of what stands at a distance and height still shows through the mist. */
export function clearAt(look: SkyParams, distance: number, y: number): number {
  const m = look.mist;
  const d = distance * m.density;
  const low = smooth(m.from, m.full, y) * m.valley * smooth(50, 220, distance);
  return Math.exp(-(d * d) - low);
}

/**
 * The host's night grade (`DAYLIGHT`): at night a lit surface keeps this share of its light, tinted towards moonlight, and
 * what is far brighter than white keeps all of it. The sky and the water are pictures of light, not
 * lit surfaces, so they are written the other way round: `written` is what must be put down so that
 * the grade leaves `wanted`.
 */
export const NIGHT = { floor: DAYLIGHT.floor, extra: DAYLIGHT.darkShare - DAYLIGHT.floor, scale: DAYLIGHT.darkScale, tint: DAYLIGHT.tint, shine: DAYLIGHT.lamp } as const;

/** The host's grade in plain numbers (for the tests). */
export function nightGrade(c: Rgb, day: number): Rgb {
  const share = mix(NIGHT.floor + NIGHT.extra * Math.exp(-Math.max(0, luminance(c)) / NIGHT.scale), 1, day);
  const shining = smooth(NIGHT.shine[0], NIGHT.shine[1], Math.max(c[0], c[1], c[2]));
  const k = mix(share, 1, shining);
  const t = NIGHT.tint.map((v) => mix(mix(v, 1, day), 1, shining)) as unknown as Rgb;
  return [c[0] * k * t[0], c[1] * k * t[1], c[2] * k * t[2]];
}

/**
 * How `written` finds its way back through the grade. Light below `lamp[0]` keeps a share of itself
 * that shrinks as it grows: guessed on a curve of scale `dark` (at night; by day the curve is flat),
 * then one step of Newton's method. Light above it begins to shine through: its brightest channel is
 * the root of a parabola of this `bend`, and one step again. Shared with the shaders.
 */
export const BACK = { dark: 0.0185, bend: 1.8 } as const;

/** What to write so that the night grade at `day` leaves `wanted`: right to some hundredths at every hour. */
export function written(wanted: Rgb, day: number): Rgb {
  const least = mix(NIGHT.floor, 1, day);
  const extra = NIGHT.extra * (1 - day);
  const tint = NIGHT.tint.map((v) => mix(v, 1, day)) as unknown as Rgb;
  const bare: Rgb = [wanted[0] / tint[0], wanted[1] / tint[1], wanted[2] / tint[2]];
  // As a surface: how much must be there for `left` to be left of it.
  const left = Math.max(1e-5, luminance(bare));
  const guess = left / (least + extra * Math.exp(-left / mix(BACK.dark, NIGHT.scale, Math.sqrt(day))));
  const e = extra * Math.exp(-guess / NIGHT.scale);
  const need = Math.max(left, guess - (guess * (least + e) - left) / (least + e * (1 - guess / NIGHT.scale)));
  // As a light: how bright its brightest channel must be, and how far it shines through at that.
  const [from, full] = NIGHT.shine;
  const rest = 1 - least;
  const bend = BACK.bend * rest + 1e-4;
  let top = from + (Math.sqrt(least * least + 4 * bend * Math.max(0, Math.max(...bare) - from * least)) - least) / (2 * bend);
  let shining = smooth(from, full, top);
  // It loses the moon's tint as it does.
  const asked = Math.max(...wanted.map((v, i) => v / mix(tint[i] as number, 1, shining)));
  const u = clamp01((top - from) / (full - from));
  top -= (top * (least + rest * shining) - asked) / (least + rest * (shining + (top * 6 * u * (1 - u)) / (full - from)));
  shining = smooth(from, full, top);
  const keeps = mix(left / need, 1, shining);
  return wanted.map((v, i) => v / (keeps * mix(tint[i] as number, 1, shining))) as unknown as Rgb;
}
