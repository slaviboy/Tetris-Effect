import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, RepeatWrapping, Vector3, Vector4, type Node, type Object3D } from 'three/webgpu';
import { abs, cameraPosition, dot, exp, float, max, min, mix, smoothstep, sqrt, texture, uniform, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, type EnvFrame, type EnvironmentContext, type GroundField, type ViewInfo } from '@prismfall/sdk';
import { Country, FRONTS, ICE, NO_FRONT, PERIOD, REGION_COUNT, SEA, VIEW, groundAt, groundHeight, regionAt, shares, wrapShare } from './country';
import { HOURS, Palette, moonShare, skyDirection, sunHeight, type HourColor } from './hours';
import { Journey, topSpeed } from './journey';
import { clamp01, follow, mod, num, type Num, type Real } from './maths';
import { TILE, buildLandTile, tileReader, type LandTile, type TileReader } from './tile';
import type { Settlements } from './settlements';
import type { Traffic } from './traffic';
import type { TunnelRun } from './tunnelRun';

/**
 * What every layer of Night Train shares: the journey's clock, the lie of the land (as a texture
 * for the shaders and as numbers for the CPU), the hour and its colours, and the weather. The
 * layers are separate so that each can be tuned, bound and left out; the state makes them one
 * country seen from one window.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** Names the type of a node where TSL's own typing gives up. */
export const as = <T>(n: unknown): T => n as T;
/** A shader number for the country's formulas, and back. */
export const real = (n: unknown): Real => n as Real;
export const node = (r: Real): F => r as unknown as F;

const _u1 = (v = 0) => uniform(v);
const _u3 = () => uniform(new Vector3());
const _u4 = () => uniform(new Vector4());
export type U1 = ReturnType<typeof _u1>;
export type U3 = ReturnType<typeof _u3>;
export type U4 = ReturnType<typeof _u4>;

export interface LineUniforms {
  /** The way travelled, 0 .. PERIOD. */
  readonly along: U1;
  /** The same without coming round for hours: for patterns in the air, which have no period. */
  readonly miles: U1;
  /** World units a second, now. */
  readonly speed: U1;
  /** The region before the oldest front, and where the fronts stand in view. */
  readonly from: U1;
  readonly fronts: readonly [U4, U4];
  /** 0 the night .. 1 the morning. */
  readonly hour: U1;
  readonly color: Readonly<Record<HourColor, U3>>;
  /** Directions to the moon and the sun in the sky, and where moonlight is taken to fall from. */
  readonly moon: U3;
  readonly sun: U3;
  readonly lamp: U3;
  /** What is left of the moon's light; how high the sun stands (−1 .. 1, a few degrees each way). */
  readonly moonlight: U1;
  readonly sunlight: U1;
  /** How hard it snows (0..1) and how far the sky has cleared after a tunnel (0..1). */
  readonly snowfall: U1;
  readonly clearing: U1;
  /** Undoes the night's share on additive layers: this world keeps its own hours. */
  readonly gain: U1;
}

/** What the journey layer sets for the others. */
export interface Weather {
  /** How hard it snows in each region. */
  snow: readonly number[];
  /** Seconds the sky stays clear after a tunnel. */
  clearFor: number;
  /** Where the moon stands, and the sun at its highest (degrees right of straight ahead, degrees up). */
  moon: readonly [number, number];
  sun: readonly [number, number];
  /** The direction moonlight falls from on the land (more from the side than the moon stands, which gives the hills form). */
  light: readonly [number, number, number];
  /** The manifest's `grade.contrast`, which `asShown` works back from. */
  contrast: number;
}

export const WEATHER: Weather = {
  snow: [0.42, 0.7, 0.16, 1, 0.5, 0.1],
  clearFor: 75,
  moon: [-27, 14],
  sun: [27.5, 7.5],
  light: [-0.82, 0.5, 0.04],
  contrast: 1.05,
};

export interface Line {
  users: number;
  readonly journey: Journey;
  readonly tile: LandTile;
  readonly read: TileReader;
  readonly country: Country;
  readonly map: DataTexture;
  readonly u: LineUniforms;
  palette: Palette;
  weather: Weather;
  /** Times the speed: the journey layer's reactive target. */
  pace: { value: number };
  /** Seconds since the last tunnel's far mouth opened on a clear sky. */
  cleared: number;
  /** Set by the layers that own them, for the others to see. */
  tunnel: TunnelRun | null;
  traffic: Traffic | null;
  settlements: Settlements | null;
  /** The lighthouse, set by its layer: where it is seen (sideways per unit of distance), how far away it is and at what distance it is drawn, its lamp over the sea, and how far its coast is open (0..1). */
  beacon: { bearing: number; readonly away: number; readonly drawn: number; readonly lamp: number; there: number } | null;
  /** The tunnel's wall covers the whole picture: nothing behind it need be drawn. */
  hidden: boolean;
  /** Counts the times the country was changed in the dark. */
  changes: number;
  /** Fronts in view, for the CPU's own look at the land. */
  readonly frontsInView: number[];
  /** The region the train stands in and how hard it snows there, looked up a few times a second. */
  here: number;
  snows: number;
  /** The camera of the picture, and how far the picture reaches to either side per unit of distance (0.91 at 21:9, 0.68 at 16:9). */
  readonly view: ViewInfo | null;
  side: number;
  looked: number;
  lastTime: number;
}

const lines = new WeakMap<GroundField, Promise<Line>>();

/** The relief as a texture the shaders read (half floats: linear filtering works everywhere). */
function mapOf(tile: LandTile): DataTexture {
  const half = new Uint16Array(tile.data.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(tile.data[i]!);
  const map = new DataTexture(half, tile.n, tile.n, RGBAFormat, HalfFloatType);
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

async function build(ctx: EnvironmentContext): Promise<Line> {
  const low = ctx.quality.detail === 'low';
  const tile = await buildLandTile(7, low ? 256 : 512, breathe);
  const read = tileReader(tile);
  const palette = new Palette(HOURS);
  const color = Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k])])) as unknown as Record<HourColor, U3>;
  return {
    users: 0,
    journey: new Journey(undefined, ctx.quality.reducedMotion),
    tile,
    read,
    country: new Country(read),
    map: mapOf(tile),
    palette,
    weather: WEATHER,
    pace: { value: 1 },
    u: {
      along: _u1(),
      miles: _u1(),
      speed: _u1(),
      from: _u1(),
      fronts: [uniform(new Vector4(NO_FRONT, NO_FRONT, NO_FRONT, NO_FRONT)), uniform(new Vector4(NO_FRONT, NO_FRONT, NO_FRONT, NO_FRONT))],
      hour: _u1(),
      color,
      moon: _u3(),
      sun: _u3(),
      lamp: _u3(),
      moonlight: _u1(1),
      sunlight: _u1(-1),
      snowfall: _u1(),
      clearing: _u1(),
      gain: _u1(1),
    },
    cleared: Infinity,
    tunnel: null,
    traffic: null,
    settlements: null,
    beacon: null,
    hidden: false,
    changes: 0,
    frontsInView: [],
    here: 0,
    snows: 0,
    view: ctx.view ?? null,
    side: 0.92,
    looked: Infinity,
    lastTime: Number.NaN,
  };
}

/** The state of this world, made by whichever layer asks first. */
export async function lineOf(ctx: EnvironmentContext): Promise<Line> {
  let line = lines.get(ctx.ground);
  if (!line) {
    line = build(ctx);
    lines.set(ctx.ground, line);
  }
  const l = await line;
  l.users++;
  return l;
}

/** The last layer to go takes the state with it. */
export function releaseLine(ctx: EnvironmentContext, line: Line): void {
  line.users--;
  if (line.users > 0) return;
  line.map.dispose();
  lines.delete(ctx.ground);
}

/** One step of the shared clock, taken by the first layer of a frame that asks. */
export function tick(line: Line, frame: EnvFrame): void {
  if (line.lastTime === frame.time) return;
  line.lastTime = frame.time;
  const { journey, u, weather } = line;
  const dt = Math.min(0.1, Math.max(0, frame.dt));
  journey.step(dt, {
    progress: frame.game.progress,
    daylight: frame.game.daylight ?? 1,
    intensity: frame.music.active ? frame.music.intensity : 0.45,
    calm: frame.music.active ? frame.music.calm : 0,
    heat: frame.game.heat,
    pace: line.pace.value * (0.5 + 0.5 * frame.levels.animation),
  });
  line.cleared += dt;
  publish(line);
  // The weather belongs to the country around the train, and follows it over some seconds.
  line.looked += dt;
  if (line.looked > 0.2) {
    lookAround(line);
    if (line.view) line.side = halfWidth(line.view);
  }
  const clear = line.cleared < weather.clearFor ? 1 - clamp01((line.cleared / weather.clearFor - 0.55) / 0.45) : 0;
  u.clearing.value += (clear - u.clearing.value) * follow(dt, 1.5);
  u.snowfall.value += (line.snows * (1 - 0.9 * u.clearing.value) - u.snowfall.value) * follow(dt, 3);
}

/**
 * Draws a layer only while it can be seen: not between worlds, and not in the seconds in which
 * the tunnel's wall hides all of the country. `look` is asked once a frame.
 */
export function inSight(line: Line, object: Object3D, more: () => boolean = () => true): { look(): void; setPresence(v: number): void } {
  let presence = 1;
  const look = (): void => {
    object.visible = presence > 1e-3 && !line.hidden && more();
  };
  look();
  return {
    look,
    setPresence(v) {
      presence = v;
      look();
    },
  };
}

const eye = new Vector3();
const corner = new Vector3();
/** Half the picture's width at one unit of distance, from the view's own camera. */
function halfWidth(view: ViewInfo): number {
  view.cameraPosition(eye);
  view.toWorld(1, 0, 100, corner);
  const depth = eye.z - corner.z;
  return depth > 1 ? Math.min(3, Math.max(0.3, Math.abs(corner.x - eye.x) / depth)) : 0.92;
}

/** Which country lies around the train now, and its weather. */
function lookAround(line: Line): void {
  line.looked = 0;
  const w = shares(regionAt(num(0), num(VIEW + 60), line.journey.from, line.frontsInView)) as Num[];
  line.here = 0;
  line.snows = 0;
  for (let k = 0; k < REGION_COUNT; k++) {
    if (w[k]!.value > w[line.here]!.value) line.here = k;
    line.snows += w[k]!.value * (line.weather.snow[k] ?? 0);
  }
}

/** Copies the journey's state into the shaders' uniforms (after each step, and at once when the country changes). */
export function publish(line: Line): void {
  const { journey, u, weather, palette } = line;
  u.along.value = journey.along;
  u.miles.value = mod(journey.distance, PERIOD * 32);
  u.speed.value = journey.speed;
  u.from.value = journey.from;
  line.frontsInView.length = 0;
  for (let i = 0; i < FRONTS; i++) {
    const x = journey.frontAt(i);
    u.fronts[i >> 2]!.value.setComponent(i & 3, x);
    if (x < NO_FRONT) line.frontsInView.push(x);
  }
  const hour = journey.morning;
  u.hour.value = hour;
  palette.set(hour);
  skyDirection(weather.moon[0], weather.moon[1], u.moon.value);
  const height = sunHeight(hour, weather.sun[1]);
  skyDirection(weather.sun[0], height, u.sun.value);
  u.lamp.value.set(...weather.light).normalize();
  u.moonlight.value = moonShare(hour);
  u.sunlight.value = height / Math.max(1, weather.sun[1]);
  // The host leaves additive layers 72 % of their light at night; the hours here are the journey's own.
  u.gain.value = 1 / (0.72 + 0.28 * clamp01(environmentUniforms.daylight.value));
}

/** The journey continues somewhere else: only ever called while a tunnel hides the picture. */
export function changeCountry(line: Line, leap: boolean): void {
  if (line.journey.pending !== null) line.journey.arrive();
  else if (leap) line.journey.leap();
  line.changes++;
  publish(line);
  lookAround(line);
}

// ---- The shaders' side ---------------------------------------------------------------------

/** Reads the relief in a shader. */
export function mapReader(line: Line): TileReader {
  return (s, a) => {
    const t = as<V4>(texture(line.map, vec2(node(s).div(TILE), node(a).div(TILE))).level(float(0)));
    return { hills: real(t.x), ridge: real(t.y), crack: real(t.z), drift: real(t.w) };
  };
}

/** The region value at a place in view: `x` across, `d` away from the eye. */
export function regionNode(line: Line, x: F, d: F): F {
  const [a, b] = line.u.fronts;
  return node(regionAt(real(x), real(d), real(line.u.from), [a.x, a.y, a.z, a.w, b.x, b.y].slice(0, FRONTS).map(real)));
}

/** Heights in a shader: at a place along the line and away from it, for a region value. */
export function heightNode(line: Line, s: F, a: F, region: F): F {
  return node(groundHeight(real(s), real(a), real(region), mapReader(line)));
}

/** The same with the nearest crack in the ice there. */
export function groundNode(line: Line, s: F, a: F, region: F): { height: F; crack: F } {
  const g = groundAt(real(s), real(a), real(region), mapReader(line));
  return { height: node(g.height), crack: node(g.crack) };
}

/** What a dot's wrap needs: 1 / its stretch of line. Kept as a whole share of the period, so it stays exact. */
export const wrapOf = (d: number, reach = 0): number => wrapShare(d, reach) / PERIOD;

/** Where a dot is in view: `home` 0..1 of its own stretch, `inverse` = 1 / that stretch. */
export function seen(line: Line, home: F, inverse: F): F {
  return as<F>(home.sub(line.u.along.mul(inverse)).fract().sub(0.5).div(inverse));
}

/**
 * A light above ice or open water is seen a second time, where the line from the eye to its mirror
 * image meets the surface. `smear` spreads the point towards the eye and away from it, as a rough
 * surface does; `sea` is 1 where the water is the sea's rather than the lake's. `wet` is 0 where
 * there is no water at that place; `near` is the size a dot has there so that the reflection
 * looks as large as its light.
 */
export function mirrored(line: Line, own: V3, smear: F, sea: F): { at: V3; wet: F; near: F } {
  const level = mix(float(ICE), float(SEA), smoothstep(0.4, 0.6, sea));
  const under = max(cameraPosition.y.sub(level), 1);
  const over = max(own.y.sub(level), 0.02);
  const toward = under.div(under.add(over)).mul(smear.add(1));
  const x = as<F>(cameraPosition.x.add(own.x.sub(cameraPosition.x).mul(toward)));
  const z = cameraPosition.z.add(own.z.sub(cameraPosition.z).mul(toward));
  const a = as<F>(z.negate());
  const region = regionNode(line, x, as<F>(a.add(VIEW)));
  const w = shares(real(region)).map((r) => node(r));
  const bed = heightNode(line, as<F>(x.add(line.u.along)), a, region);
  const wet = w[2]!.mul(smoothstep(ICE + 0.35, ICE + 0.15, bed)).add(w[5]!.mul(smoothstep(18, 28, a)));
  return { at: as<V3>(vec3(x, level.add(0.05), z)), wet: as<F>(wet), near: as<F>(toward) };
}

/**
 * The calm around the board: 1 where the world may shine, `inside` straight behind the board and
 * its boxes. By the angle from the middle of the picture, so it holds at every distance.
 */
export function calm(at: V3, inside: number | F, from = 0.21, to = 0.37): F {
  const angle = abs(at.x.sub(cameraPosition.x)).div(max(cameraPosition.z.sub(at.z), 1));
  return as<F>(mix(float(inside as number), float(1), smoothstep(from, to, angle)));
}

/** What is left of the light of lamps and windows at an hour: they pale as the morning comes. */
export const lampsByDay = (hour: F): F => as<F>(mix(float(1), float(0.4), smoothstep(0.55, 1, hour)));

/** A colour of the manifest as it is written, for the shaders (the SDK's own `linear` comes out darker). */
export function paint(hex: string): V3 {
  const c = new Color(hex);
  return as<V3>(vec3(c.r, c.g, c.b));
}

/** The lowest part of the light that the picture's tone curve takes away, for a wanted colour whose least channel is `least`. */
const toe = (least: number): number => 0.4 * Math.sqrt(Math.min(least, 0.04)) - Math.min(least, 0.04);

/**
 * The picture's grade (contrast, then the neutral tone curve) swallows the darkest light, and a
 * night is made of it: navy comes out as pure blue or as black. Whatever lies under everything
 * else (the sky, the land, the tunnel's wall) asks for its colour through this and gets the one
 * that is written.
 */
export function asShown(line: Line, color: V3): V3 {
  const k = line.weather.contrast;
  const least = max(min(color.x, min(color.y, color.z)), 0).min(0.04);
  return as<V3>(color.add(sqrt(least).mul(0.4).sub(least)).add(0.18 * (k - 1)).div(k));
}

/** The same on the CPU, for its test. */
export function shownFrom(wanted: number, least: number, contrast: number): number {
  return (wanted + toe(Math.max(0, least)) + 0.18 * (contrast - 1)) / contrast;
}

/** The host's night: a surface of luminance L keeps `floor` + `dark` · e^(−L / `scale`) of its light. */
const NIGHT = { floor: DAYLIGHT.floor, dark: DAYLIGHT.darkShare - DAYLIGHT.floor, scale: DAYLIGHT.darkScale } as const;

/**
 * The host darkens lit surfaces for the night a run begins in (`DAYLIGHT`). This country
 * has hours of its own, the same in the menus and in a run, so its opaque surfaces ask for the
 * colour that the host's grade turns into the one they mean. A few steps of Newton's method on
 * f(L) = L · (what is kept of L), mixed with daylight as the host mixes it.
 */
export function asMeant(color: V3): V3 {
  const day = environmentUniforms.daylight;
  const tint = mix(vec3(...DAYLIGHT.tint), vec3(1, 1, 1), day);
  const wanted = as<V3>(color.div(tint));
  const goal = as<F>(max(dot(wanted, vec3(0.2126, 0.7152, 0.0722)), 1e-5));
  let l: F = as<F>(goal.mul(mix(float(2.4), float(1), day)));
  for (let i = 0; i < 4; i++) {
    const e = exp(l.div(-NIGHT.scale)).mul(NIGHT.dark);
    const share = mix(e.add(NIGHT.floor), float(1), day);
    const slope = mix(e.mul(float(1).sub(l.div(NIGHT.scale))).add(NIGHT.floor), float(1), day);
    l = as<F>(l.sub(l.mul(share).sub(goal).div(max(slope, 0.05))).clamp(goal, 4));
  }
  return as<V3>(wanted.mul(l.div(goal)));
}

/** The same on the CPU, for its test: the luminance to ask for so that the host shows `wanted`. */
export function luminanceAsMeant(wanted: number, day: number): number {
  let l = wanted * (2.4 + (1 - 2.4) * day);
  for (let i = 0; i < 4; i++) {
    const e = Math.exp(-l / NIGHT.scale) * NIGHT.dark;
    const share = (e + NIGHT.floor) * (1 - day) + day;
    const slope = (e * (1 - l / NIGHT.scale) + NIGHT.floor) * (1 - day) + day;
    l = Math.min(4, Math.max(wanted, l - (l * share - wanted) / Math.max(0.05, slope)));
  }
  return l;
}

/** Highest speed the train can reach, for whatever must keep a rhythm in bounds. */
export const highest = (line: Line): number => topSpeed(line.journey.timetable) * (line.journey.reduced ? line.journey.timetable.reduced : 1);

/** A place along the line as the CPU's ground sees it: x in view now. */
export const placeAt = (line: Line, x: number): number => mod(line.journey.distance + x, PERIOD);
