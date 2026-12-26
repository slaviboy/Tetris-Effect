/**
 * Where everything stands in "Ozymandias": a colossus of Ramesses II, the pyramid of Menkaure with a sphinx
 * before it, another pyramid far behind, and the sand between them. `scripts/build-giza.ts` reads these numbers
 * too: run `pyramid`, `king`, `sphinx` or `stars` again when the numbers of that thing change.
 *
 * Two spaces: the place itself, in metres from the sand under the viewer's feet (x right, y up, z towards the
 * viewer, so that what is ahead has a negative z), and the world of the game, in which a metre is `METRE` units.
 */

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;
/** Units of the world to a metre. */
export const METRE = 7;
/** The viewer's eye, metres over the sand. */
export const UP = 2;

const RAD = Math.PI / 180;

/** What lies further away than `near` metres is drawn nearer than it is, and never further than `far`: the game's camera sees no more. On the way from the eye it stays where it was, so nobody can tell. */
export const REACH = { near: 90, far: 262 } as const;
export const drawnAt = (metres: number): number => (metres <= REACH.near ? metres : REACH.near + (REACH.far - REACH.near) * (1 - Math.exp(-(metres - REACH.near) / (REACH.far - REACH.near))));

/** From the place (metres) into the world. */
export function inWorld(x: number, y: number, z: number): readonly [number, number, number] {
  const up = y - UP;
  const far = Math.hypot(x, up, z);
  const k = far > REACH.near ? (drawnAt(far) / far) * METRE : METRE;
  return [EYE[0] + x * k, EYE[1] + up * k, EYE[2] + z * k];
}

/** So many degrees to the right of straight ahead, and so many metres away. */
export const seenAt = (degrees: number, far: number): readonly [x: number, z: number] => [Math.sin(degrees * RAD) * far, -Math.cos(degrees * RAD) * far];

/** Something that stands in the sand: where its foot is (metres), how far it is turned to its left (degrees; 0 looks along z, towards the viewer), and how many times larger than its model it is. */
export interface Standing {
  readonly at: readonly [x: number, z: number];
  readonly foot: number;
  readonly turn: number;
  readonly size: number;
}
const standing = (degrees: number, far: number, foot: number, turn: number, size: number): Standing => ({ at: seenAt(degrees, far), foot, turn, size });

/** The king: his model is in metres as he lies in Memphis, broken off under the knees; here he is as large as those of Abu Simbel. */
export const KING = standing(-25, 39.4, -6, 51, 2);
/** How far he leans back when a run begins (degrees), and how high the sand lies about him by day (metres of his own): his broken knees never show. */
export const KING_LEANS = 4;
export const KING_SAND = 1.7;

/** The pyramid of Menkaure: half of the side of what stands today, and as it was built, with its casing: half of its side, how steep (degrees). */
export const PYRAMID = { ...standing(23.5, 300, -1.5, 99.5, 1), half: 51.7, cased: 54.2, steep: 51.34 } as const;
export const HIGH = PYRAMID.cased * Math.tan(PYRAMID.steep * RAD);
/** The same scan once more, larger and far away: the pyramid of Khafre behind it. They all face the same way: north, east, south and west. */
export const FAR_PYRAMID = standing(-14, 1200, -4, 99.5, 2.1);

/** The sphinx before it. */
export const SPHINX = standing(28.5, 80, -1.2, -90.5, 13);

/** What of the two stands in the sand, seen from above: the middle of an oval and half of it (metres; to the right of who stands there, and before them). Neither model has its middle where it is put down. */
export interface Oval {
  readonly middle: readonly [number, number];
  readonly half: readonly [number, number];
}
export const KING_BODY: Oval = { middle: [0, -2.3], half: [2.7, 2.25] };
export const SPHINX_BODY: Oval = { middle: [0, -0.4], half: [3.6, 8.1] };

/** Which way the viewer looks (degrees from the north by way of the east), so that the pyramid's right wall is the one that faces east. */
export const HEADING = 279.5;
/** Giza; how far the sky has turned when a run begins (degrees: the hour of a winter's evening), and how far it turns back until the morning. */
export const GIZA = { lat: 29.9725, lon: 31.128 } as const;
export const WHEEL = { from: 34.5, back: 50 } as const;

/** Where the moon stands (degrees to the right of straight ahead, and up) when the sky has turned back by so much: it goes back as well, and the shadows with it. It stands lower than sand lies steep: the lee of the dune is dark. */
export const moonAt = (wheel: number): readonly [side: number, up: number] => {
  const t = Math.min(1, Math.max(0, wheel / WHEEL.back));
  return [-98 - 37 * t, 26 - 7 * t];
};
/** Where the sun stands that is so many degrees up: it rises where it does at midsummer, to the right behind the viewer. */
export const sunSide = (up: number): number => 142.5 + Math.min(1, Math.max(0, up / 27)) * 12;
/** The hills beyond the Nile keep the first sun from the sand: how high it has to stand (degrees) for the tip of the pyramid, and for its foot. */
export const FIRST_LIGHT = { tip: 0.4, foot: 3 } as const;

/** Where the wind blows to (one long). It has heaped up the dune and combed the ripples across: their crests run from the viewer to the pyramid, aslant to the light of the moon and of the morning. */
export const WIND = [0.92, 0.392] as const;
