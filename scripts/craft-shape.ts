/**
 * The working part of the models of spacecraft (`mars-craft.ts`): plain numbers, no files, so that it can be
 * tested. Laying pictures side by side in one, cutting large faces into small ones, and working out how much
 * of the sky and of the ground every corner sees.
 */
import type { Rays } from './light.ts';

/** Where a picture lies in the one that holds them all, in points. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Lays pictures on shelves, the highest first, `gap` points apart. Throws when they do not fit. */
export function shelved(sizes: readonly (readonly [wide: number, high: number])[], wide: number, high: number, gap = 4): Spot[] {
  const out: Spot[] = [];
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]![1] - sizes[a]![1] || sizes[b]![0] - sizes[a]![0]);
  const shelves: { y: number; high: number; x: number }[] = [];
  let low = 0;
  for (const i of order) {
    const [w, h] = sizes[i]!;
    let shelf = shelves.find((s) => s.high >= h && s.x + w <= wide);
    if (!shelf) {
      if (low + h > high || w > wide) throw new Error(`a picture of ${w} x ${h} has no room in ${wide} x ${high}`);
      shelf = { y: low, high: h, x: 0 };
      shelves.push(shelf);
      low += h + gap;
    }
    out[i] = { x: shelf.x, y: shelf.y };
    shelf.x += w + gap;
  }
  return out;
}

/** A surface whose corners have any number of numbers each, the first three of them the place. */
export interface Cornered {
  /** Numbers a corner. */
  readonly size: number;
  readonly corner: Float32Array;
  readonly index: Uint32Array;
}

/**
 * Cuts every face with a side longer than `most` until none is left. A side is halved for both of its faces, also where
 * they do not share their corners, so no crack opens.
 */
export function cutSmall(m: Cornered, most: number): Cornered {
  const { size } = m;
  const corner = Array.from(m.corner);
  let index = Array.from(m.index);
  for (let round = 0; round < 12; round++) {
    const middles = new Map<string, number>();
    const long = (a: number, b: number): boolean => Math.hypot(corner[a * size]! - corner[b * size]!, corner[a * size + 1]! - corner[b * size + 1]!, corner[a * size + 2]! - corner[b * size + 2]!) > most;
    const middle = (a: number, b: number): number => {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      let i = middles.get(key);
      if (i === undefined) {
        i = corner.length / size;
        for (let c = 0; c < size; c++) corner.push((corner[a * size + c]! + corner[b * size + c]!) / 2);
        middles.set(key, i);
      }
      return i;
    };
    const next: number[] = [];
    let cut = false;
    for (let t = 0; t < index.length; t += 3) {
      let [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
      const many = Number(long(a, b)) + Number(long(b, c)) + Number(long(c, a));
      if (!many) {
        next.push(a, b, c);
        continue;
      }
      cut = true;
      if (many === 3) {
        const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
        next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        continue;
      }
      // Turned until the first side is long, and with two of them until the last one is the short one.
      while (!long(a, b) || (many === 2 && long(c, a))) [a, b, c] = [b, c, a];
      const ab = middle(a, b);
      if (many === 1) next.push(a, ab, c, ab, b, c);
      else {
        const bc = middle(b, c);
        next.push(ab, b, bc, a, ab, bc, a, bc, c);
      }
    }
    index = next;
    if (!cut) break;
  }
  return { size, corner: Float32Array.from(corner), index: Uint32Array.from(index) };
}

/** Directions spread evenly over the half room above a level plane, more of them the steeper they are, as light counts on it. */
export function halfRoom(many: number): Float32Array {
  const out = new Float32Array(many * 3);
  for (let i = 0; i < many; i++) {
    const r = Math.sqrt((i + 0.5) / many);
    const a = i * 2.399963;
    out.set([r * Math.cos(a), Math.sqrt(1 - r * r), r * Math.sin(a)], i * 3);
  }
  return out;
}

/**
 * How much of the light of the sky and of the ground arrives at a corner (0..1 each, together at most 1): the shares
 * of the half room before it where nothing stands in the way. `ground` is asked how bright the level ground is at the
 * place a ray meets it. Beyond `far` nothing stands in the way any more.
 */
export function openTo(rays: Rays, at: readonly [number, number, number], normal: readonly [number, number, number], directions: Float32Array, ground: (x: number, z: number) => number, out: Float64Array, far = 3): void {
  const [nx, ny, nz] = normal;
  // Two directions across the normal.
  const [hx, hy, hz] = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let [tx, ty, tz] = [hy * nz - hz * ny, hz * nx - hx * nz, hx * ny - hy * nx];
  const long = Math.hypot(tx, ty, tz);
  [tx, ty, tz] = [tx / long, ty / long, tz / long];
  const [bx, by, bz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
  let [sky, low] = [0, 0];
  const many = directions.length / 3;
  for (let i = 0; i < many; i++) {
    const [u, v, w] = [directions[i * 3]!, directions[i * 3 + 1]!, directions[i * 3 + 2]!];
    const [dx, dy, dz] = [tx * u + nx * v + bx * w, ty * u + ny * v + by * w, tz * u + nz * v + bz * w];
    // The ground ends a ray that goes down.
    const reach = dy < -1e-3 ? Math.min(far, at[1] / -dy) : far;
    if (reach > 0 && rays.blocked(at[0], at[1], at[2], dx || 1e-9, dy || 1e-9, dz || 1e-9, reach)) continue;
    if (dy >= 0) sky++;
    else low += ground(at[0] + dx * (at[1] / -dy), at[2] + dz * (at[1] / -dy));
  }
  out[0] = sky / many;
  out[1] = low / many;
}
