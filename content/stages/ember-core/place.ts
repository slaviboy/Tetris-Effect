/**
 * Where the level is: the valley of Geldingadalir in Iceland on the first morning of its volcano, seen
 * from the hillside across the new lava. `scripts/build-eruption.ts` reads these numbers too: run it again
 * (`maps land`) when one of them changes.
 *
 * Two spaces: the site's (metres along the scan's axes, y up from the valley's old floor), in which the
 * pictures lie, and the world's (the game's camera at `CAMERA`, looking along -z), in which the land stands.
 * A unit of the world is a metre.
 */

/** The game's camera. */
export const CAMERA = [0, 1.08, 31] as const;
/** The viewer on the hillside: a place of the site, metres over the ground there, and the way they look (degrees from the site's -z to the right). */
export const VIEW = { x: 12, z: -107, up: 9.5, bearing: 167.6 } as const;
/** Height of the viewer's eye over the valley's old floor: the ground there and `up`. */
export const EYE_HIGH = 27.8;

/** The square of the site whose ground is in pictures: its outer corner and its side. */
export const GROUND = { x0: -230, z0: -140, size: 512 } as const;
/** The part of it where the lava lies: the photograph of its heat. */
export const LAVA = { x0: -152, z0: -96, wide: 307.2, high: 230.4 } as const;

/** The vents along the fissure, from the one that stands left to the highest: places of the site, and their height over the old floor. */
export const VENTS = [
  { x: 127.0, y: 20.3, z: 11.7 },
  { x: 128.9, y: 30.6, z: 33.5 },
  { x: 127.0, y: 35.3, z: 66.4 },
] as const;

/** Degrees to the right of straight ahead at which the sun stands: it comes up behind the viewer's left shoulder and lights the valley from the side. */
export const SUN = -84;

/** What the numbers in the picture of light stand for, group by group: the cone with its fountains, the near streams, the far lobes. */
export const GROUPS = ['cone', 'near', 'far'] as const;
export type Group = (typeof GROUPS)[number];

const TURN = (VIEW.bearing * Math.PI) / 180;
export const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];

/** A place of the site (its height over the old floor) in the world. */
export function inWorld(x: number, y: number, z: number): readonly [number, number, number] {
  const [dx, dz] = [x - VIEW.x, z - VIEW.z];
  return [CAMERA[0] + dx * COS + dz * SIN, y - EYE_HIGH + CAMERA[1], CAMERA[2] - dx * SIN + dz * COS];
}
/** The way back. */
export function onSite(x: number, y: number, z: number): readonly [number, number, number] {
  const [dx, dz] = [x - CAMERA[0], z - CAMERA[2]];
  return [VIEW.x + dx * COS - dz * SIN, y - CAMERA[1] + EYE_HIGH, VIEW.z + dx * SIN + dz * COS];
}

/**
 * The hills go on for eleven kilometres, the game's camera ends after two, and its stars stand at 1600: what
 * lies further than `AS_IS` metres is drawn nearer on the line of sight, where it looks just the same.
 */
export const AS_IS = 850;
export const ROOM = 620;
export const SOFT = 3000;
export const drawnAt = (metres: number): number => (metres <= AS_IS ? metres : AS_IS + ROOM * (1 - Math.exp((AS_IS - metres) / SOFT)));
/** The way back: how far away it really is. The land's shader works it out the same way. */
export const trulyAt = (drawn: number): number => (drawn <= AS_IS ? drawn : AS_IS - SOFT * Math.log(Math.max(1e-3, 1 - (drawn - AS_IS) / ROOM)));

/** A direction over the ground, from the site into the world. */
export const turned = (x: number, z: number): readonly [number, number] => [x * COS + z * SIN, -x * SIN + z * COS];
