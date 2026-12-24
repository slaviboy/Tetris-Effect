import { Vector3 } from 'three/webgpu';
import { length, smoothstep, uniform, vec2 } from 'three/tsl';
import { z, zVec3 } from '@prismfall/sdk';
import { SHADOW, type F, type V2, type V3 } from './optics';

/**
 * Where the hole stands in the picture. Every layer of this world carries the same block (a test
 * holds them together), because the disc, the stars it bends, the star it tears apart and the rocks
 * it lights must agree on where it is.
 *
 * The hole is drawn as it is seen, not where it would be: each dot is put on a flat picture plane
 * far behind the board, at the place its bent light comes from. Lengths on that plane are
 * Schwarzschild radii; `radius` says how many degrees one of them spans.
 */
export const holeSchema = z
  .object({
    /** The game camera, and the point it looks at: together the middle of the picture. */
    viewer: zVec3.default([0, 1.06, 30.36]),
    aim: zVec3.default([0, 0, 0]),
    /** World units from the camera to the plane the gas is drawn on. */
    distance: z.number().positive().default(300),
    /**
     * Degrees from the middle of the picture to the hole's centre, right and up. The hole stands
     * low: then the bent far side of the disc arches between the top of the board and the edge of
     * the picture, and the near side passes just under the board.
     */
    offset: z.tuple([z.number(), z.number()]).default([0, -8.4]),
    /** Degrees one Schwarzschild radius spans. The shadow is 2.6 of them in radius. */
    radius: z.number().positive().default(7.5),
    /** Degrees the disc is turned from face-on (90 = edge-on). */
    tilt: z.number().min(0).max(88).default(63),
    /** Degrees the picture of the disc leans: below 0 its left end stands higher. */
    roll: z.number().default(-7),
    /** The disc's axis swings slowly, as a spinning hole swings it: degrees of tilt, degrees of roll, seconds. */
    swing: z.tuple([z.number(), z.number(), z.number().positive()]).default([1.2, 2.2, 96]),
    /** Degrees from the middle of the picture inside which light is held back, and outside which it is free. */
    calm: z.tuple([z.number(), z.number()]).default([13, 21]),
    /** Share of its light a dot keeps in the calm middle. */
    calmFloor: z.number().min(0).max(1).default(0.05),
  })
  .prefault({});
export type HoleSpec = z.infer<typeof holeSchema>;

export const DEG = Math.PI / 180;

/** The hole's place as tangents of angles from the view axis: what one Schwarzschild radius spans, and its centre. */
export function placing(h: Pick<HoleSpec, 'offset' | 'radius'>): { unit: number; x: number; y: number } {
  return { unit: Math.tan(h.radius * DEG), x: Math.tan(h.offset[0] * DEG), y: Math.tan(h.offset[1] * DEG) };
}

/** Radius of the shadow in degrees, as the player sees it. */
export function shadowDegrees(h: Pick<HoleSpec, 'radius'>): number {
  return Math.atan(SHADOW * Math.tan(h.radius * DEG)) / DEG;
}

/** The disc's tilt and roll (radians) at `time`: two slow swings that never fall into step. */
export function swung(h: Pick<HoleSpec, 'tilt' | 'roll' | 'swing'>, time: number, calm: number): { tilt: number; roll: number } {
  const [tilt, roll, period] = h.swing;
  const w = (2 * Math.PI) / period;
  return { tilt: (h.tilt + calm * tilt * Math.sin(w * time)) * DEG, roll: (h.roll + calm * roll * Math.sin(w * 0.73 * time + 1.1)) * DEG };
}

/** A place in the hole's own picture (Schwarzschild radii, before the roll) as tangents from the view axis. */
export function onScreen(h: Pick<HoleSpec, 'offset' | 'radius'>, roll: number, x: number, y: number): [number, number] {
  const p = placing(h);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  return [p.x + p.unit * (x * c - y * s), p.y + p.unit * (x * s + y * c)];
}

/** Share of its light a dot keeps at (tx, ty) from the view axis. */
export function calmAt(h: Pick<HoleSpec, 'calm' | 'calmFloor'>, tx: number, ty: number): number {
  const a = Math.tan(h.calm[0] * DEG);
  const b = Math.tan(h.calm[1] * DEG);
  const t = Math.min(1, Math.max(0, (Math.hypot(tx, ty) - a) / (b - a)));
  return h.calmFloor + (1 - h.calmFloor) * t * t * (3 - 2 * t);
}

/** The world's axes of the picture: straight ahead, right and up as the camera sees them. */
export function axes(h: Pick<HoleSpec, 'viewer' | 'aim'>): { eye: Vector3; ahead: Vector3; right: Vector3; up: Vector3 } {
  const eye = new Vector3(...h.viewer);
  const ahead = new Vector3(...h.aim).sub(eye).normalize();
  const right = new Vector3().crossVectors(ahead, new Vector3(0, 1, 0)).normalize();
  return { eye, ahead, right, up: new Vector3().crossVectors(right, ahead) };
}

/** World position of the point seen at tangents (tx, ty) at `distance` along the view axis. */
export function worldAt(h: Pick<HoleSpec, 'viewer' | 'aim'>, tx: number, ty: number, distance: number): Vector3 {
  const a = axes(h);
  return a.eye.addScaledVector(a.ahead, distance).addScaledVector(a.right, tx * distance).addScaledVector(a.up, ty * distance);
}

/**
 * How much wider a dot is drawn where there are fewer of them than were asked for (low detail), so
 * that the gas stays as full, and how much finer where there are more.
 */
export const fullness = (wanted: number, given: number): number => Math.max(0.8, Math.min(1.5, (wanted / Math.max(1, given)) ** 0.42));

/** Seconds after the world is entered in which even what is not there is drawn, so that its shader is ready before it is needed. */
export const WARM = 3;

/** The picture for the shader: turns places around the hole into world positions, and tells how calm they must be. */
export interface Picture {
  readonly tilt: { readonly cos: F; readonly sin: F };
  /** (x, y) in Schwarzschild radii around the hole to tangents from the view axis. */
  screen(x: F, y: F): V2;
  /** The same for what lies behind the disc and does not lean with it. */
  sky(x: F, y: F): V2;
  /** A screen place to the world, on the picture plane or at another distance. */
  place(screen: V2, distance?: number | F): V3;
  /** A small step on the screen as a direction in the world, about one unit long where the step is along the disc's length. */
  across(step: V2): V3;
  /** Share of its light a dot keeps there. */
  calm(screen: V2): F;
  /** Once a frame. */
  update(time: number): void;
}

export function picture(h: HoleSpec, reducedMotion: boolean): Picture {
  const p = placing(h);
  const a = axes(h);
  const swayed = reducedMotion ? 0.3 : 1;
  const cosTilt = uniform(1);
  const sinTilt = uniform(0);
  const cosRoll = uniform(1);
  const sinRoll = uniform(0);
  const eye = uniform(a.eye);
  const ahead = uniform(a.ahead);
  const right = uniform(a.right);
  const up = uniform(a.up);
  const update = (time: number): void => {
    const s = swung(h, time, swayed);
    cosTilt.value = Math.cos(s.tilt);
    sinTilt.value = Math.sin(s.tilt);
    cosRoll.value = Math.cos(s.roll);
    sinRoll.value = Math.sin(s.roll);
  };
  update(0);
  return {
    tilt: { cos: cosTilt as unknown as F, sin: sinTilt as unknown as F },
    screen: (x, y) => vec2(x.mul(cosRoll).sub(y.mul(sinRoll)).mul(p.unit).add(p.x), x.mul(sinRoll).add(y.mul(cosRoll)).mul(p.unit).add(p.y)) as unknown as V2,
    sky: (x, y) => vec2(x.mul(p.unit).add(p.x), y.mul(p.unit).add(p.y)) as unknown as V2,
    place: (s, distance = h.distance) => eye.add(ahead.add(right.mul(s.x)).add(up.mul(s.y)).mul(distance)) as unknown as V3,
    across: (s) => right.mul(s.x).add(up.mul(s.y)).div(p.unit * 0.06) as unknown as V3,
    calm: (s) => smoothstep(Math.tan(h.calm[0] * DEG), Math.tan(h.calm[1] * DEG), length(s)).mul(1 - h.calmFloor).add(h.calmFloor) as unknown as F,
    update,
  };
}
