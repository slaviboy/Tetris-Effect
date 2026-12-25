/**
 * What Christmas Eve's models are made of, worked out in plain numbers (`build-christmas.ts` reads and
 * writes the files): what the cottage keeps of its scan, and how Santa Claus sits in his sleigh.
 */
import type { HeightGrid, Soup } from './cherry-shape.ts';

// ---------------------------------------------------------------- the cottage: its own space in metres,
// x along the ridge of its roof, y up, z towards the yard, the middle of the house in the origin

/** The middle of the house in the scan, and how far its ridge is turned against the scan's x axis. */
export const HOUSE = { x: 6, z: 1.3, turn: Math.PI / 3 } as const;

/** Turns the scan so that the house stands along its own axes. */
export function toHouse(soup: Soup): void {
  const [c, s] = [Math.cos(HOUSE.turn), Math.sin(HOUSE.turn)];
  const { position: p, normal: n } = soup;
  for (let i = 0; i < p.length; i += 3) {
    const [x, z] = [p[i]! - HOUSE.x, p[i + 2]! - HOUSE.z];
    [p[i], p[i + 2]] = [x * c + z * s, z * c - x * s];
    [n[i], n[i + 2]] = [n[i]! * c + n[i + 2]! * s, n[i + 2]! * c - n[i]! * s];
  }
}

/** What of the yard stays with the house: a rectangle with round corners (metres). */
export const YARD = { x0: -12.6, x1: 13, z0: -8.4, z1: 10.6, round: 4 } as const;
/** The walls and what hangs over them: there the scan knows nothing of the ground. */
export const WALLS = { x0: -11.4, x1: 11.1, z0: -6.6, z1: 7.8 } as const;

/** Metres from the edge of the yard, negative inside. */
export function yardEdge(x: number, z: number): number {
  const [cx, cz] = [(YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2];
  const [a, b] = [Math.abs(x - cx) - (YARD.x1 - cx) + YARD.round, Math.abs(z - cz) - (YARD.z1 - cz) + YARD.round];
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - YARD.round;
}

/** The roof's height on the side of the yard: from its ridge down to the eaves. */
export const roofAt = (z: number): number => (z < 6 ? 11.3 - (z - 0.8) * 0.885 : 6.7 - (z - 6) * 0.45);

/** The bare little tree before the firewood: the scan has made lumps of its twigs. Its stump stays, with the snow on it. */
export const isLumpyTree = (x: number, y: number, z: number): boolean => x > -11.2 && x < -4.6 && z > 5.4 && z < 10.6 && y > (z > 7.5 ? 2.9 : roofAt(z) + 0.42);

/** The triangles of the scan that belong to the cottage and its yard. */
export function cottageOf(soup: Soup): number[] {
  const { position: p, index } = soup;
  const kept: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    let inside = true;
    for (let k = 0; k < 3 && inside; k++) {
      const i = index[t + k]! * 3;
      const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
      inside = yardEdge(x, z) < 0 && !isLumpyTree(x, y, z);
    }
    if (inside) kept.push(t / 3);
  }
  return kept;
}

/**
 * The height of the ground all round the house, a height a `step`: the lowest the piece reaches in
 * each square outside the walls, and evenly on from there both under the house and beyond the yard.
 */
export function yardGround(position: Float32Array, box: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }, step = 1): HeightGrid {
  const nx = Math.round((box.x1 - box.x0) / step) + 1;
  const nz = Math.round((box.z1 - box.z0) / step) + 1;
  const low = new Float32Array(nx * nz).fill(Infinity);
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [position[i]!, position[i + 1]!, position[i + 2]!];
    if (x > WALLS.x0 && x < WALLS.x1 && z > WALLS.z0 && z < WALLS.z1) continue;
    if (yardEdge(x, z) > -0.5) continue;
    const [u, v] = [Math.round((x - box.x0) / step), Math.round((z - box.z0) / step)];
    if (u < 0 || v < 0 || u >= nx || v >= nz) continue;
    const k = v * nx + u;
    if (y < low[k]!) low[k] = y;
  }
  const known = low.map((h) => (Number.isFinite(h) ? 1 : 0));
  const mean = low.reduce((s, h, k) => s + (known[k] ? h : 0), 0) / known.reduce((s, k) => s + k, 0);
  let high = low.map((h, k) => (known[k] ? h : mean));
  // What is not known takes the mean of its neighbours, again and again: a skin stretched between what is.
  for (let round = 0; round < 1200; round++) {
    const next = high.slice();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const around = [i > 0 ? high[k - 1]! : high[k]!, i < nx - 1 ? high[k + 1]! : high[k]!, j > 0 ? high[k - nx]! : high[k]!, j < nz - 1 ? high[k + nx]! : high[k]!];
        const m = (around[0]! + around[1]! + around[2]! + around[3]!) / 4;
        // What is known gives a little too: photographs do not know a snowfield to the centimetre.
        next[k] = known[k] ? low[k]! * 0.6 + m * 0.4 : m;
      }
    high = next;
  }
  return { x0: box.x0, z0: box.z0, step, nx, nz, high };
}

// ---------------------------------------------------------------- Santa Claus: metres, his feet on the
// ground, the way he looks is z, his left is x

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of his hips as he stands, and how far his thighs and his shins are bent when he sits (radians from hanging straight down). */
export const HIPS = 0.98;
const THIGH = 1.4;
/** The turn of his legs, `s` metres down from the hips. */
export const bent = (s: number): number => THIGH * smooth(0, 0.22, s) - (THIGH - 0.12) * smooth(0.4, 0.62, s);

/** Sits him down: his legs go forward from the hips and down from the knees, the coat with them. The hips stay where they are. */
export function seated(position: Float32Array, normal: Float32Array): void {
  // The line through the middle of his legs, a point a centimetre.
  const line: [number, number][] = [[0, 0]];
  for (let k = 1; k <= 120; k++) {
    const turn = bent((k - 0.5) / 100);
    const [y, z] = line[k - 1]!;
    line.push([y - Math.cos(turn) / 100, z + Math.sin(turn) / 100]);
  }
  for (let i = 0; i < position.length; i += 3) {
    const s = HIPS - position[i + 1]!;
    if (s <= 0) continue;
    const at = Math.min(line.length - 1.001, s * 100);
    const [a, b, t] = [line[Math.floor(at)]!, line[Math.floor(at) + 1]!, at % 1];
    const turn = bent(s);
    const [c, d] = [Math.cos(turn), Math.sin(turn)];
    const off = position[i + 2]!;
    position[i + 1] = HIPS + a[0] + (b[0] - a[0]) * t + off * d;
    position[i + 2] = a[1] + (b[1] - a[1]) * t + off * c;
    const [ny, nz] = [normal[i + 1]!, normal[i + 2]!];
    normal[i + 1] = ny * c + nz * d;
    normal[i + 2] = nz * c - ny * d;
  }
}

/** His left shoulder and elbow as he was modelled, his arms held a little away from him. The right ones are their mirror images. */
export const SHOULDER = [0.244, 1.415, 0] as const;
export const ELBOW = [0.432, 1.221, 0.01] as const;

/** How far a point of him goes with an arm: -1 the right one .. 1 the left one, and how much of that with the forearm (0..1). */
export function armOf(x: number, y: number, z: number): readonly [number, number] {
  const side = x < 0 ? -1 : 1;
  const [px, py, pz] = [Math.abs(x) - SHOULDER[0], y - SHOULDER[1], z - SHOULDER[2]];
  const long = Math.hypot(ELBOW[0] - SHOULDER[0], ELBOW[1] - SHOULDER[1], ELBOW[2] - SHOULDER[2]);
  const way = [(ELBOW[0] - SHOULDER[0]) / long, (ELBOW[1] - SHOULDER[1]) / long, (ELBOW[2] - SHOULDER[2]) / long] as const;
  const along = px * way[0] + py * way[1] + pz * way[2];
  const off = Math.hypot(px - way[0] * along, py - way[1] * along, pz - way[2] * along);
  const upper = smooth(-0.05, 0.13, along) * (1 - smooth(0.14, 0.21, off));
  return [side * upper, upper > 0 ? smooth(long - 0.06, long + 0.06, along) : 0];
}
