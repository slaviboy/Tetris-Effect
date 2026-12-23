import type { Node } from 'three/webgpu';
import { abs, acos, asin, atan, clamp, cos, dot, exp, float, int, max, min, mix, refract, select, sin, smoothstep, sqrt, step, vec3 } from 'three/tsl';
import { ALONG, ARCS, CALM_END, DEG, GAIN, PITCH, PRIMARIES, SHAPE, UNFOLD_CREST, UNFOLD_SOFT, iceIndex, minDeviation, type Arc, type Calm, type Lens, type RimShape } from './optics';

/**
 * optics.ts for the shaders: the same display, crystal, lens and quiet middle, line for line and from
 * the same constants. Change a formula there and here together.
 */
export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
export const cast = <T>(n: unknown): T => n as T;

/** What the shaders know of the light and the arcs; the uniforms live in shared.ts. */
export interface DisplayNodes {
  /** Towards the light. */
  readonly dir: V3;
  /** (altitude, reach of the circumzenithal arc, colour 0..1, unused), degrees. */
  readonly sun: V4;
  /** Azimuth of the sundogs' and altitude of the circumzenithal arc's edges for red, green and blue. */
  readonly dogs: V3;
  readonly zenith: V3;
  /** One vec4 an arc, in the order of `ARCS`: steady, extra, unfold. */
  readonly arcs: { element(i: Node<'int'>): unknown };
}

const TURN = 180 / Math.PI;
const degrees = (c: F): F => cast<F>(acos(clamp(c, -1, 1)).mul(TURN));
const each = (f: (n: number) => number): V3 => vec3(f(iceIndex(PRIMARIES[0])), f(iceIndex(PRIMARIES[1])), f(iceIndex(PRIMARIES[2]))) as V3;
/** A smooth peak, 1 at 0. (Multiplied out: a shader's `pow` of a negative number is undefined.) */
export const bell = (x: F): F => cast<F>(exp(x.mul(x).negate()));

export const altitudeNode = (v: V3): F => cast<F>(asin(clamp(v.y, -1, 1)).mul(TURN));

/** Azimuth of `v` counted from the light's, -180..180. */
export function azimuthFromNode(v: V3, light: V3): F {
  return cast<F>(atan(v.z.mul(light.x).sub(v.x.mul(light.z)), v.x.mul(light.x).add(v.z.mul(light.z))).mul(TURN));
}

export function climbNode(v: V3, light: V3): F {
  const flat = sqrt(light.x.mul(light.x).add(light.z.mul(light.z)));
  const up = v.y.mul(flat).sub(v.x.mul(light.x).add(v.z.mul(light.z)).mul(light.y).div(flat));
  const c = dot(v, light);
  return cast<F>(min(abs(up).div(sqrt(max(float(1).sub(c.mul(c)), 1e-9))), 1));
}

export function levelNode(d: DisplayNodes, arc: Arc): V4 {
  return cast<V4>(d.arcs.element(int(ARCS.indexOf(arc))));
}
/** `arcAt` in optics.ts. */
export function arcAtNode(level: V4, along: F): F {
  const drawn = smoothstep(0, UNFOLD_SOFT, level.z.mul(1 + UNFOLD_SOFT).sub(along));
  return cast<F>(level.x.add(level.y.mul(drawn).mul(float(1).sub(drawn).mul(drawn).mul(4 * UNFOLD_CREST).add(1))));
}

/** `rim` in optics.ts, for the three colours at once. */
function rimNode(beyond: V3, s: RimShape, blur: number): V3 {
  const x = max(beyond, vec3(0, 0, 0));
  const outer = s.soft * (2 * blur - 1);
  return cast<V3>(smoothstep(vec3(-s.soft, -s.soft, -s.soft), vec3(outer, outer, outer), beyond).mul(exp(x.div(-s.near * blur)).mul(s.share).add(exp(x.div(-s.far)).mul(1 - s.share))));
}
const span = (x: F, [a, b]: readonly [number, number]): F => cast<F>(clamp(x.sub(a).div(b - a), 0, 1));

/** `circleProfile` in optics.ts. */
const circleProfileNode = (az: F): F => cast<F>(smoothstep(3, 20, az).mul(exp(max(az.sub(22), 0).div(-26)).mul(0.55).add(0.45)));

/** `display` in optics.ts: linear red, green and blue of the display in direction `v` (true angles). */
export function displayNode(v: V3, d: DisplayNodes, blur = 1): V3 {
  const c = dot(v, d.dir) as F;
  const apart = degrees(c);
  const h = d.sun.x as F;
  const e = altitudeNode(v);
  const az = cast<F>(abs(azimuthFromNode(v, d.dir)));
  const climb = climbNode(v, d.dir);
  const at = (arc: Arc, along: F): F => cast<F>(arcAtNode(levelNode(d, arc), along).mul(GAIN[arc]));

  let sum = rimNode(cast<V3>(vec3(apart, apart, apart).sub(each((n) => minDeviation(60, n)))), SHAPE.halo22, blur).mul(at('halo22', climb));
  sum = sum.add(rimNode(cast<V3>(vec3(apart, apart, apart).sub(each((n) => minDeviation(90, n)))), SHAPE.halo46, blur).mul(at('halo46', climb)));
  const dogRow = bell(cast<F>(e.sub(h).div(SHAPE.dogHeight)));
  sum = sum.add(rimNode(cast<V3>(vec3(az, az, az).sub(d.dogs)), SHAPE.dogs, blur).mul(at('dogs', span(az, ALONG.dogs)).mul(dogRow)));

  const wx = v.x.sub(d.dir.x);
  const wz = v.z.sub(d.dir.z);
  const wl = max(sqrt(wx.mul(wx).add(wz.mul(wz))), 1e-6);
  const slant = d.dir.x.mul(wz).sub(d.dir.z.mul(wx)).div(wl);
  const s2 = slant.mul(slant);
  const across = max(float(1).sub(s2), 1e-6);
  const turn = degrees(cast<F>(c.sub(s2).div(across)));
  const n2 = each((n) => n * n);
  const seen = sqrt(n2.sub(vec3(s2, s2, s2))).div(sqrt(across));
  const edge = asin(min(seen.mul(0.5), vec3(1, 1, 1))).mul(2 * TURN).sub(60);
  sum = sum.add(rimNode(cast<V3>(vec3(turn, turn, turn).sub(edge)), SHAPE.tangent, blur).mul(step(seen, vec3(2, 2, 2))).mul(at('tangent', cast<F>(abs(slant))).mul(sqrt(across))));

  const off = vec3(e, e, e).sub(d.zenith).div(SHAPE.czaHeight);
  sum = sum.add(exp(off.mul(off).negate()).mul(at('cza', span(az, ALONG.cza)).mul(float(1).sub(smoothstep(d.sun.y.mul(0.55), d.sun.y, az)))));

  const white = at('circle', span(az, ALONG.circle))
    .mul(circleProfileNode(az))
    .mul(bell(cast<F>(e.sub(h).div(SHAPE.circleHeight))))
    .add(at('pillar', float(0) as F).mul(bell(cast<F>(az.div(SHAPE.pillarWidth)))).mul(exp(abs(e.sub(h)).div(-SHAPE.pillarLength))));
  sum = sum.add(vec3(white, white, white));
  // By moonlight the eye sees no colour in it.
  const grey = dot(sum, vec3(1 / 3, 1 / 3, 1 / 3));
  return cast<V3>(mix(vec3(grey, grey, grey), sum, d.sun.z));
}

/** `trace` in optics.ts: where in the sky a crystal with these two faces flashes (zero length when no light gets through). */
export function traceNode(light: V3, entry: V3, exit: V3, index: F): V3 {
  const mirrored = light.sub(entry.mul(dot(light, entry).mul(2)));
  const inside = refract(light.negate(), entry, float(1).div(index));
  const out = refract(inside, exit.negate(), index).negate();
  return cast<V3>(select(dot(exit, exit).lessThan(0.25), mirrored, out));
}

/** `bend` in optics.ts: a true direction as the picture shows it. */
export function bendNode(v: V3, light: V3, l: Lens): V3 {
  const c = clamp(dot(v, light), -1, 1);
  const angle = degrees(cast<F>(c));
  const y = max(angle.sub(l.start), 0);
  const shown = min(angle, l.start).add(y.mul(l.scale)).add(y.mul((1 - l.scale) * l.ease).div(y.add(l.ease)));
  return swing(v, light, cast<F>(c), cast<F>(shown));
}

/** The other way: the true direction behind a place in the picture. */
export function unbendNode(v: V3, light: V3, l: Lens): V3 {
  const c = clamp(dot(v, light), -1, 1);
  const shown = degrees(cast<F>(c));
  const x = max(shown.sub(l.start), 0);
  const b = x.sub(l.ease);
  const angle = min(shown, l.start).add(b.add(sqrt(b.mul(b).add(x.mul(4 * l.scale * l.ease)))).div(2 * l.scale));
  return swing(v, light, cast<F>(c), cast<F>(angle));
}

/** `v` moved to `angle` degrees from the light, the same way round it; `c` is the cosine of its own angle. */
function swing(v: V3, light: V3, c: F, angle: F): V3 {
  const a = angle.mul(DEG);
  const k = sin(a).div(sqrt(max(float(1).sub(c.mul(c)), 1e-6)));
  return cast<V3>(light.mul(cos(a).sub(c.mul(k))).add(v.mul(k)));
}

/** `openness` in optics.ts: 0 around the board, 1 in the open. */
export function opennessNode(v: V3, calm: Calm): F {
  const off = offAxisNode(v);
  const az = abs(atan(v.x, v.z.negate())).mul(TURN);
  const beside = smoothstep(calm.side, calm.sideOuter, az);
  const over = smoothstep(CALM_END[0], CALM_END[1], abs(altitudeNode(v).add(PITCH)));
  return cast<F>(smoothstep(calm.inner, calm.outer, off).mul(max(beside, over)));
}

/** Degrees from the axis of the view. */
export function offAxisNode(v: V3): F {
  return degrees(cast<F>(v.y.mul(-Math.sin(PITCH * DEG)).sub(v.z.mul(Math.cos(PITCH * DEG)))));
}
