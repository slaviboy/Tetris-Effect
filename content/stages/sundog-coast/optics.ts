/**
 * The optics of ice crystals in the air: which directions flash when a low light shines through a
 * cloud of small hexagonal plates and columns. Everything Sundog Coast draws of its display comes
 * from here:
 *
 * - `trace` sends one ray through two faces of one crystal (or off one of them). The display's dots
 *   are such crystals: each carries its two faces, and the shader does this same refraction
 *   (glints.ts), so every arc stands where physics puts it and moves as the light climbs.
 * - `haloIntensity` is the sum of millions of them: the brightness and colour of the display in any
 *   direction, in closed form. It lights what the dots alone cannot: the faint glow between the
 *   glints, the mirror image in the leads, the crystals that lie on the snow. opticsNodes.ts is the
 *   same function for the shaders, built from the same constants.
 *
 * Directions are unit vectors from the viewer: x to the right, y up, -z ahead. An azimuth is counted
 * from straight ahead, positive to the right. Angles are in degrees. Pure TypeScript.
 */
export type Vec = readonly [number, number, number];
export type Rgb = [number, number, number];
type Out = [number, number, number];

export const DEG = Math.PI / 180;

// ------------------------------------------------------------------------------------- ice

/** Refractive index of ice at the red and at the violet end of the light we see. */
export const ICE_RED = 1.306;
export const ICE_VIOLET = 1.317;
/** The index for a place in the spectrum, 0 (red) .. 1 (violet). */
export const iceIndex = (hue: number): number => ICE_RED + (ICE_VIOLET - ICE_RED) * hue;
/** Where the screen's red, green and blue stand in that spectrum. */
export const PRIMARIES = [0.06, 0.42, 0.86] as const;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** The shaders' smoothstep. */
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const dot3 = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Smallest angle a wedge of ice turns a ray by: a halo's sharp inner edge. */
export function minDeviation(wedge: number, index: number): number {
  return (2 * Math.asin(Math.min(1, index * Math.sin((wedge / 2) * DEG)))) / DEG - wedge;
}

/**
 * Index a wedge seems to have for a ray that crosses it at a slant (Bravais): the ray's part along
 * the edge passes unchanged, the part across it is bent as if the ice were denser.
 */
export function slantIndex(index: number, slant: number): number {
  const s = Math.sin(slant * DEG);
  return Math.sqrt(index * index - s * s) / Math.max(1e-6, Math.cos(slant * DEG));
}

/** How far to the side of the light a sundog's inner edge stands, in azimuth: 22 degrees at the horizon, more as the light climbs. */
export const sundogAzimuth = (altitude: number, index: number): number => minDeviation(60, slantIndex(index, altitude));

/** Altitude of the circumzenithal arc: light enters a level plate through its top and leaves by a side. NaN above 32 degrees of sun. */
export function czaAltitude(altitude: number, index: number): number {
  const c = Math.cos(altitude * DEG);
  const s = index * index - c * c;
  return s > 1 ? Number.NaN : Math.asin(Math.sqrt(s)) / DEG;
}

/** Azimuth from the light at which the circumzenithal arc ends. */
export function czaReach(altitude: number, index: number): number {
  const c = Math.sqrt(index * index - 1) / Math.cos(altitude * DEG);
  return c >= 1 ? 0 : 90 - Math.acos(c) / DEG;
}

// ------------------------------------------------------------------------------------- directions

export function direction(azimuth: number, altitude: number, out: Out = [0, 0, 0]): Out {
  const c = Math.cos(altitude * DEG);
  out[0] = Math.sin(azimuth * DEG) * c;
  out[1] = Math.sin(altitude * DEG);
  out[2] = -Math.cos(azimuth * DEG) * c;
  return out;
}
export const altitudeOf = (v: Vec): number => Math.asin(clamp(v[1], -1, 1)) / DEG;
export const azimuthOf = (v: Vec): number => Math.atan2(v[0], -v[2]) / DEG;
/** Azimuth of `v` counted from the light's, -180..180. */
export function azimuthFrom(v: Vec, light: Vec): number {
  const a = azimuthOf(v) - azimuthOf(light);
  return a - 360 * Math.round(a / 360);
}

/** The direction `angle` degrees from the light, towards `position` around it: 0 level to the right, 90 up. */
export function aroundLight(light: Vec, angle: number, position: number, out: Out = [0, 0, 0]): Out {
  const flat = Math.max(1e-6, Math.hypot(light[0], light[2]));
  // To the right of the light, level; and up, across both.
  const rx = -light[2] / flat;
  const rz = light[0] / flat;
  const ux = -rz * light[1];
  const uy = rz * light[0] - rx * light[2];
  const uz = rx * light[1];
  const c = Math.cos(angle * DEG);
  const s = Math.sin(angle * DEG);
  const a = Math.cos(position * DEG) * s;
  const b = Math.sin(position * DEG) * s;
  out[0] = light[0] * c + rx * a + ux * b;
  out[1] = light[1] * c + uy * b;
  out[2] = light[2] * c + rz * a + uz * b;
  return out;
}

/** 0 level with the light, 1 straight above or below it: how far round a ring a direction stands. */
export function climbOf(v: Vec, light: Vec): number {
  const flat = Math.max(1e-6, Math.hypot(light[0], light[2]));
  const up = v[1] * flat - ((v[0] * light[0] + v[2] * light[2]) * light[1]) / flat;
  const s = Math.sqrt(Math.max(1e-9, 1 - dot3(v, light) ** 2));
  return Math.min(1, Math.abs(up) / s);
}

// ------------------------------------------------------------------------------------- the arcs

/** The parts of the display, in the order the shaders keep them. */
export const ARCS = ['halo22', 'dogs', 'circle', 'tangent', 'halo46', 'lateral', 'cza', 'pillar'] as const;
export type Arc = (typeof ARCS)[number];

/**
 * How present an arc is: `steady` all of it, and `extra` more as far as it has unfolded (`unfold`
 * 0..1 along the arc: from the light's own level around the rings, outward from the sundogs).
 */
export interface ArcLevel {
  steady: number;
  extra: number;
  unfold: number;
}
export type ArcLevels = Record<Arc, ArcLevel>;
/** Softness of the front an unfolding arc grows by, as a share of the arc. */
export const UNFOLD_SOFT = 0.35;
/** The front itself is brighter than what it leaves behind by this much of the arc's `extra`: the light is seen to run along the arc. */
export const UNFOLD_CREST = 1.5;

export const levels = (steady: number): ArcLevels => Object.fromEntries(ARCS.map((a) => [a, { steady, extra: 0, unfold: 0 }])) as ArcLevels;
export const COMPLETE: Readonly<ArcLevels> = levels(1);

/** The strength of an arc at the place `along` it (0..1). */
export function arcAt(level: ArcLevel, along: number): number {
  const drawn = smooth(0, UNFOLD_SOFT, level.unfold * (1 + UNFOLD_SOFT) - along);
  return level.steady + level.extra * drawn * (1 + UNFOLD_CREST * 4 * (1 - drawn) * drawn);
}

/** A bright rim: how soft its inner edge is, how fast it falls outward at first and further out, and the share of the first. */
export interface RimShape {
  readonly soft: number;
  readonly near: number;
  readonly far: number;
  readonly share: number;
}

/** Shapes of the arcs in degrees: the light's own width, the crystals' wobble, the light thrown further out. */
export const SHAPE = {
  halo22: { soft: 0.34, near: 1.3, far: 6.5, share: 0.7 },
  dogs: { soft: 0.4, near: 1.2, far: 8, share: 0.7 },
  /** Half the height of a sundog and of its white tail. */
  dogHeight: 1.0,
  circleHeight: 0.42,
  tangent: { soft: 0.4, near: 0.7, far: 3, share: 0.8 },
  halo46: { soft: 0.6, near: 2.6, far: 8, share: 0.72 },
  czaHeight: 0.7,
  pillarWidth: 0.7,
  pillarLength: 6.5,
} as const;

/** Brightness of each arc beside a sundog (1). The lateral arcs have no closed form: only the crystals draw them. */
export const GAIN: Readonly<Record<Arc, number>> = { halo22: 0.5, dogs: 1, circle: 0.34, tangent: 0.6, halo46: 0.3, lateral: 0, cza: 0.7, pillar: 0.4 };

/**
 * Dark up to an arc's inner edge, brightest just outside it, then falling. `blur` (1: as sharp as it
 * is) lets the edge come up over a longer way without reaching further in: the light between the
 * glints must not look like a painted line.
 */
export function rim(beyond: number, s: RimShape, blur = 1): number {
  const x = Math.max(0, beyond);
  return smooth(-s.soft, s.soft * (2 * blur - 1), beyond) * (s.share * Math.exp(-x / (s.near * blur)) + (1 - s.share) * Math.exp(-x / s.far));
}
const bell = (x: number): number => Math.exp(-x * x);

/** How far along itself an arc has come to at a direction, 0..1: what `ArcLevel.unfold` runs over. */
export const ALONG = {
  /** Azimuths from the light between which a sundog's tail and the parhelic circle draw out. */
  dogs: [21.5, 36],
  circle: [15, 50],
  cza: [0, 57],
} as const;

/**
 * The display in direction `v` with the light in direction `light`: linear red, green and blue,
 * each from its own refractive index. Bounded by the sum of `GAIN` times what `arcAt` gives (the
 * level, and for a moment 1.6 times its `extra` where an arc is just unfolding). `blur`: see `rim`.
 */
export function display(v: Vec, light: Vec, arcs: Readonly<ArcLevels> = COMPLETE, blur = 1): Rgb {
  const out: Rgb = [0, 0, 0];
  const apart = Math.acos(clamp(dot3(v, light), -1, 1)) / DEG;
  const h = altitudeOf(light);
  const e = altitudeOf(v);
  const az = Math.abs(azimuthFrom(v, light));
  const climb = climbOf(v, light);
  const range = (r: readonly [number, number]): number => clamp((az - r[0]) / (r[1] - r[0]), 0, 1);

  const ring = GAIN.halo22 * arcAt(arcs.halo22, climb);
  const outer = GAIN.halo46 * arcAt(arcs.halo46, climb);
  const dog = GAIN.dogs * arcAt(arcs.dogs, range(ALONG.dogs)) * bell((e - h) / SHAPE.dogHeight);
  const zenith = GAIN.cza * arcAt(arcs.cza, range(ALONG.cza));

  // Level columns: the light can only reach `v` from the one whose axis lies across the way from
  // the light to `v`. The ray keeps its slant to that axis and turns about it.
  const wx = v[0] - light[0];
  const wz = v[2] - light[2];
  const wl = Math.max(1e-6, Math.hypot(wx, wz));
  const slant = (light[0] * wz - light[2] * wx) / wl;
  const across = Math.max(1e-6, 1 - slant * slant);
  const turn = Math.acos(clamp((dot3(v, light) - slant * slant) / across, -1, 1)) / DEG;
  const level = GAIN.tangent * arcAt(arcs.tangent, Math.abs(slant)) * Math.sqrt(across);

  for (let c = 0; c < 3; c++) {
    const n = iceIndex(PRIMARIES[c] as number);
    let sum = ring * rim(apart - minDeviation(60, n), SHAPE.halo22, blur);
    sum += outer * rim(apart - minDeviation(90, n), SHAPE.halo46, blur);
    sum += dog * rim(az - sundogAzimuth(h, n), SHAPE.dogs, blur);
    const seen = Math.sqrt(n * n - slant * slant) / Math.sqrt(across);
    if (seen < 2) sum += level * rim(turn - ((2 * Math.asin(seen / 2)) / DEG - 60), SHAPE.tangent, blur);
    const top = czaAltitude(h, n);
    if (top === top) sum += zenith * bell((e - top) / SHAPE.czaHeight) * (1 - smooth(czaReach(h, n) * 0.55, czaReach(h, n), az));
    out[c] = sum;
  }
  // Mirrored light has no colour of its own.
  const white = GAIN.circle * arcAt(arcs.circle, range(ALONG.circle)) * circleProfile(az) * bell((e - h) / SHAPE.circleHeight) + GAIN.pillar * arcAt(arcs.pillar, 0) * bell(az / SHAPE.pillarWidth) * Math.exp(-Math.abs(e - h) / SHAPE.pillarLength);
  out[0] += white;
  out[1] += white;
  out[2] += white;
  return out;
}

/** The parhelic circle is faint between the light and the sundogs, strongest just outside them. */
export function circleProfile(az: number): number {
  return smooth(3, 20, az) * (0.45 + 0.55 * Math.exp(-Math.max(0, az - 22) / 26));
}

/**
 * Brightness of the display `angle` degrees from the light, with the light `altitude` degrees above
 * the horizon, in the direction `position` around it (0 level to the right, 90 up, -90 down).
 */
export function haloIntensity(angle: number, altitude: number, position: number, arcs: Readonly<ArcLevels> = COMPLETE): number {
  const light = direction(0, altitude);
  const c = display(aroundLight(light, angle, position), light, arcs);
  return (c[0] + c[1] + c[2]) / 3;
}

// ------------------------------------------------------------------------------------- one crystal

/** The shaders' `refract`: a unit ray through a face whose normal looks at it; false when it cannot pass. */
function refract(ray: Vec, nx: number, ny: number, nz: number, eta: number, out: Out): boolean {
  const c = ray[0] * nx + ray[1] * ny + ray[2] * nz;
  const k = 1 - eta * eta * (1 - c * c);
  if (k < 0) return false;
  const a = eta * c + Math.sqrt(k);
  out[0] = eta * ray[0] - a * nx;
  out[1] = eta * ray[1] - a * ny;
  out[2] = eta * ray[2] - a * nz;
  return true;
}

const inside: Out = [0, 0, 0];
/**
 * Where in the sky one crystal flashes: light from `light` enters the face with outward normal
 * `entry` and leaves by `exit`, or is mirrored by `entry` when `exit` is zero. Writes the direction
 * it is seen in and returns true, or returns false when no light gets through.
 */
export function trace(light: Vec, entry: Vec, exit: Vec, index: number, out: Out): boolean {
  const facing = dot3(light, entry);
  if (exit[0] === 0 && exit[1] === 0 && exit[2] === 0) {
    // A mirror works from either side of the face.
    for (let i = 0; i < 3; i++) out[i] = (light[i] as number) - 2 * facing * (entry[i] as number);
    return true;
  }
  if (facing <= 0) return false;
  out[0] = -light[0];
  out[1] = -light[1];
  out[2] = -light[2];
  if (!refract(out, entry[0], entry[1], entry[2], 1 / index, inside)) return false;
  if (dot3(inside, exit) <= 0) return false;
  if (!refract(inside, -exit[0], -exit[1], -exit[2], index, out)) return false;
  out[0] = -out[0];
  out[1] = -out[1];
  out[2] = -out[2];
  return true;
}

// ------------------------------------------------------------------------------------- the picture

/**
 * The outer arcs are photographed with a very wide lens, because the whole display is more than
 * ninety degrees across. The game's picture is flat and eighty-four degrees wide, so it borrows that
 * lens: true out to just past the 22 degree halo and the sundogs (`start`), then angles close up
 * smoothly, until the 46 degree halo stands at a chosen distance inside the picture.
 */
export interface Lens {
  readonly start: number;
  /** Degrees over which the squeeze comes in. */
  readonly ease: number;
  /** What a far degree still measures. */
  readonly scale: number;
}

/** The lens that shows the 46 degree halo `outerRing` degrees from the light (46 or more: true scale throughout). */
export function makeLens(outerRing: number, start = 24, ease = 6): Lens {
  const y = minDeviation(90, iceIndex(0.45)) - start;
  const bent = (ease * y) / (y + ease);
  return { start, ease, scale: clamp((outerRing - start - bent) / (y - bent), 0.05, 1) };
}

/** Where an angle from the light is shown. */
export function lensed(angle: number, l: Lens): number {
  const y = angle - l.start;
  return y <= 0 ? angle : l.start + l.scale * y + ((1 - l.scale) * l.ease * y) / (y + l.ease);
}

/** The true angle of a place in the picture. */
export function unlensed(shown: number, l: Lens): number {
  const x = shown - l.start;
  if (x <= 0) return shown;
  const b = x - l.ease;
  return l.start + (b + Math.sqrt(b * b + 4 * l.scale * l.ease * x)) / (2 * l.scale);
}

/** `v` as the picture shows it: the same way round the light, `lensed` away from it. */
export function bend(v: Vec, light: Vec, l: Lens, out: Out): Out {
  const c = clamp(dot3(v, light), -1, 1);
  const angle = Math.acos(c) / DEG;
  if (angle <= l.start) {
    out[0] = v[0];
    out[1] = v[1];
    out[2] = v[2];
    return out;
  }
  const shown = lensed(angle, l) * DEG;
  const k = Math.sin(shown) / Math.max(1e-6, Math.sqrt(1 - c * c));
  const a = Math.cos(shown) - c * k;
  for (let i = 0; i < 3; i++) out[i] = (light[i] as number) * a + (v[i] as number) * k;
  return out;
}

/** Where the player looks from, and how far down (degrees): the game's camera (CameraRig, pitch 2). */
export const EYE: Vec = [0, 1.06, 30.4];
export const PITCH = 2;

/** The middle of the view, kept quiet for the board: all angles in degrees. */
export interface Calm {
  /** From the view axis: nothing of the display within `inner`, all of it from `outer`. */
  readonly inner: number;
  readonly outer: number;
  /** The same for the board's own upright strip, by azimuth; it ends above and below the picture. */
  readonly side: number;
  readonly sideOuter: number;
}
export const CALM: Calm = { inner: 14.5, outer: 20.5, side: 12.5, sideOuter: 19 };
/** Above and below these angles from the view axis there is no board to keep clear of (looking up in a headset). */
export const CALM_END = [22, 28] as const;

/** How much of the display may be seen in a direction: 0 around the board, 1 in the open. */
export function openness(v: Vec, calm: Calm = CALM): number {
  const c = -v[1] * Math.sin(PITCH * DEG) - v[2] * Math.cos(PITCH * DEG);
  const off = Math.acos(clamp(c, -1, 1)) / DEG;
  const beside = smooth(calm.side, calm.sideOuter, Math.abs(azimuthOf(v)));
  const over = smooth(CALM_END[0], CALM_END[1], Math.abs(altitudeOf(v) + PITCH));
  return smooth(calm.inner, calm.outer, off) * Math.max(beside, over);
}

/** Whether a direction is inside the picture for a screen of this shape (`margin` widens it). */
export function inPicture(v: Vec, aspect: number, margin = 1): boolean {
  const s = Math.sin(PITCH * DEG);
  const c = Math.cos(PITCH * DEG);
  const ahead = -v[1] * s - v[2] * c;
  if (ahead <= 0.05) return false;
  const half = Math.tan(21 * DEG) * margin;
  return Math.abs(v[0] / ahead) <= half * aspect && Math.abs((v[1] * c - v[2] * s) / ahead) <= half;
}
