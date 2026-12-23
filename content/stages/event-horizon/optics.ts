import type { Node } from 'three/webgpu';
import { exp, float, log, max, sqrt } from 'three/tsl';

/**
 * How light bends around the hole. Lengths are in Schwarzschild radii (the horizon is at 1), and
 * every function stands twice: in plain TypeScript, which the tests check against the exact
 * integral, and in TSL (`…Node`), from the same constants, for the vertex shader.
 *
 * The disc's axes: a grain at radius r and azimuth phi stands at r (cos phi, sin phi), with phi = 0
 * on the right, a quarter turn at the far side, half a turn on the left and three quarters at the
 * near side. Seen from `tilt` degrees off its axis, the far side lies up the picture, the near side
 * down, and azimuth grows the way the gas turns: over the top from right to left, down the left
 * side towards us, and past below from left to right.
 */
export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;

/** Radius of the shadow: light aimed closer than this is lost (the critical impact parameter, sqrt(27) / 2). */
export const SHADOW = Math.sqrt(27) / 2;
/** The last stable circular orbit. Inside it gas falls. */
export const LAST_STABLE = 3;
/** ln(216 (7 - 4 sqrt 3)): what is left of the bending angle of light that grazes the shadow once its logarithm is taken out. */
const GRAZING = Math.log(216 * (7 - 4 * Math.sqrt(3)));
const THIRD = 1 / Math.sqrt(3);

/** What the picture shows of a point near the hole. */
export interface Seen {
  /** Where its image stands, from the hole's centre: right and up, in Schwarzschild radii. */
  x: number;
  y: number;
  /** Distance of the image from the centre (the impact parameter of the light that shows it). */
  b: number;
  /** Cosine of the angle between the point and the viewer, seen from the hole: below 0 it stands behind. */
  toward: number;
}

/**
 * Beloborodov's approximation (2002): 1 - cos(alpha) = (1 - cos(psi)) (1 - 1/R), b = R sin(alpha) /
 * sqrt(1 - 1/R). Written out, the square roots of (1 - 1/R) cancel and nothing is divided.
 */
export function impact(R: number, cosPsi: number): number {
  const y = 1 - cosPsi;
  return R * Math.sqrt(Math.max(0, y * (2 - y * (1 - 1 / R))));
}

export function impactNode(R: F, cosPsi: F): F {
  const y = float(1).sub(cosPsi);
  return R.mul(sqrt(max(y.mul(float(2).sub(y.mul(float(1).sub(float(1).div(R))))), 0))) as unknown as F;
}

/** A point of the disc (radius, azimuth, height over its plane) as it is seen with the disc `tilt` radians from face-on. */
export function seen(r: number, phi: number, h: number, tilt: number, out: Seen = { x: 0, y: 0, b: 0, toward: 0 }): Seen {
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const R = Math.hypot(r, h);
  const right = r * Math.cos(phi);
  const deep = r * Math.sin(phi);
  const up = deep * cos + h * sin;
  const toward = (h * cos - deep * sin) / R;
  const across = Math.max(1e-6, Math.hypot(right, up));
  const b = impact(R, toward);
  out.x = (right / across) * b;
  out.y = (up / across) * b;
  out.b = b;
  out.toward = toward;
  return out;
}

export interface SeenNodes {
  readonly x: F;
  readonly y: F;
  readonly b: F;
  readonly toward: F;
}

/** `seen` in the shader; the tilt comes as its cosine and sine, and the azimuth likewise. */
export function seenNode(r: F, cosPhi: F, sinPhi: F, h: F, tilt: { readonly cos: F; readonly sin: F }): SeenNodes {
  const R = sqrt(r.mul(r).add(h.mul(h))) as unknown as F;
  const right = r.mul(cosPhi);
  const deep = r.mul(sinPhi);
  const up = deep.mul(tilt.cos).add(h.mul(tilt.sin));
  const toward = h.mul(tilt.cos).sub(deep.mul(tilt.sin)).div(R) as unknown as F;
  const across = max(sqrt(right.mul(right).add(up.mul(up))), 1e-6);
  const b = impactNode(R, toward);
  const k = b.div(across);
  return { x: right.mul(k) as unknown as F, y: up.mul(k) as unknown as F, b, toward };
}

/** The angle light turns between radius r and far away when it only just escapes. */
function grazingTurn(r: number): number {
  return 2 * (Math.atanh(Math.sqrt(1 / r + 1 / 3)) - Math.atanh(THIRD));
}

/**
 * The second image: light that leaves the disc's underside, goes round the hole on the other side
 * and still reaches us. It has turned 2 pi - psi, so it passed close to the shadow, where the
 * bending grows with the logarithm of the distance to it; solved for that distance. It stands
 * opposite the first image, a thin line around the shadow that widens below it.
 */
export function impactAround(r: number, psi: number): number {
  return SHADOW * (1 + Math.exp(GRAZING - grazingTurn(r) - 2 * Math.PI + psi));
}

export function impactAroundNode(r: F, psi: F): F {
  const atanh = (x: F): F => log(float(1).add(x).div(float(1).sub(x))).mul(0.5) as unknown as F;
  const turn = atanh(sqrt(float(1).div(r).add(1 / 3)) as unknown as F).sub(Math.atanh(THIRD)).mul(2);
  return float(1).add(exp(float(GRAZING - 2 * Math.PI).sub(turn).add(psi))).mul(SHADOW) as unknown as F;
}

/**
 * How the colour of gas on a circular orbit is shifted: the energy we receive over the energy it
 * gave off. Gravity and the orbital speed redden all of it (the root); the side that comes towards
 * us, on the left where x is below 0, gains more than it lost. Exact for light whose image stands
 * at `x`: what counts is only its lever arm about the disc's axis.
 */
export function shift(r: number, x: number, sinTilt: number): number {
  return Math.sqrt(Math.max(0, 1 - 1.5 / r)) / (1 + x * sinTilt * Math.sqrt(0.5 / (r * r * r)));
}

/** `shift` in the shader. Inside the last stable orbit the gas falls, and what we get of it goes to nothing at the horizon. */
export function shiftNode(r: F, x: F, sinTilt: F): F {
  const steady = max(r, LAST_STABLE) as unknown as F;
  const own = sqrt(float(1).sub(float(1.5).div(steady))).div(float(1).add(x.mul(sinTilt).mul(sqrt(float(0.5).div(steady.mul(steady).mul(steady))))));
  const falling = max(float(1).sub(float(1).div(r)), 0).mul(1.5).min(1);
  return own.mul(sqrt(falling)) as unknown as F;
}

/**
 * The brightness of shifted light. A moving source is brighter by about the third power of the
 * shift; `limit` holds that back at both ends so that the receding side stays a colour and the
 * approaching one does not burn out. 1 where nothing is shifted.
 */
export function beaming(g: number, power: number, limit: number): number {
  const p = Math.pow(Math.max(0, g), power);
  return (p * (1 + limit)) / (1 + limit * p);
}

export function beamingNode(g: F, power: number, limit: number): F {
  const p = max(g, 1e-4).pow(power);
  return p.mul(1 + limit).div(p.mul(limit).add(1)) as unknown as F;
}

/**
 * A star behind the hole stands further out than it should: its light is bent around, and it can
 * never be seen inside the ring where a source exactly behind would appear (`ring`, its Einstein
 * radius). `beta` is where it would stand without the hole.
 */
export function lensed(beta: number, ring: number): number {
  return 0.5 * (beta + Math.sqrt(beta * beta + 4 * ring * ring));
}

export function lensedNode(beta: F, ring: number): F {
  return beta.add(sqrt(beta.mul(beta).add(4 * ring * ring))).mul(0.5) as unknown as F;
}

/** How much brighter a lensed star is (both of its images together): 1 far from the hole, growing without end behind it. */
export function magnified(beta: number, ring: number): number {
  const u = Math.max(1e-3, beta / ring);
  return (u * u + 2) / (u * Math.sqrt(u * u + 4));
}
