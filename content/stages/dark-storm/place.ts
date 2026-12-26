/**
 * Where everything of Dark Storm is. The world's units are metres here: x to the right, y up, z towards
 * the viewer, who looks at the board from a height of some ten metres over the calm water and sails
 * beside the ship: she stays where she is, and the sea runs past. Pure numbers, for the layers, the
 * tests and the scripts.
 */

/** The game's camera when it stands still. */
export const EYE = { x: 0, y: 0.54, z: 31 } as const;
/** Height of the water when it is calm. */
export const SEA = -9.4;
export const OVER = EYE.y - SEA;

const RAD = Math.PI / 180;

/** The wind and the waves run to the left and towards the viewer: so many degrees from straight right. The ship runs before them. */
export const WIND_TO = 156;
export const DOWNWIND = { x: Math.cos(WIND_TO * RAD), z: Math.sin(WIND_TO * RAD) } as const;

/**
 * The ship: degrees to the right of straight ahead, metres from the eye, and which way her bow points
 * (degrees from straight left towards the viewer). She has the wind behind her and carries every sail,
 * in a storm in which no other ship can show an inch of canvas: so the sailors knew the Dutchman.
 */
export const SHIP = { at: 24, far: 72, bow: 30 } as const;
export const SHIP_AT = { x: EYE.x + Math.sin(SHIP.at * RAD) * SHIP.far, z: EYE.z - Math.cos(SHIP.at * RAD) * SHIP.far } as const;
/** The way she heads. */
export const AHEAD = { x: -Math.cos(SHIP.bow * RAD), z: Math.sin(SHIP.bow * RAD) } as const;
/** How fast she and the viewer sail (metres a second): so fast the water runs the other way. */
export const SPEED = 3.8;

/**
 * The point opposite the sun, round which every rainbow stands: degrees to the right of straight ahead.
 * The sun itself is behind the viewer and to the left.
 */
export const OPPOSITE = 13;

/** The way to something that stands so many degrees to the right and so many over a level horizon. */
export function toward(right: number, up: number): readonly [number, number, number] {
  return [Math.sin(right * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(right * RAD) * Math.cos(up * RAD)];
}

/**
 * What is further off than this is drawn nearer than it is, in its true direction and with its true
 * size in the picture: a sea of nine kilometres would not fit between the eye and the end of the world.
 */
export const NEAR = 500;
const LAST = 1840;
export const drawnAt = (far: number): number => (far <= NEAR ? far : NEAR + (LAST - NEAR) * (1 - Math.exp(-(far - NEAR) / (LAST - NEAR))));
export const DRAWN = { near: NEAR, more: LAST - NEAR } as const;
