/**
 * What `build-giza.ts` does with numbers alone, so that it can be tested: how a wall of the scanned pyramid is
 * laid out flat, which points of a scan's picture are sky and not stone, and how the light a picture was taken in
 * is evened out.
 */

const RAD = Math.PI / 180;

/** One of the four sides of a pyramid: which way it faces. */
export interface Wall {
  /** Along the ground, one long: outwards, and to the right for who looks at it from outside. */
  readonly out: readonly [x: number, z: number];
  readonly right: readonly [x: number, z: number];
  /** How steep it is, degrees, and how far from the middle its foot lies. */
  readonly steep: number;
  readonly foot: number;
}
export const wallOf = (outX: number, outZ: number, steep: number, foot: number): Wall => ({ out: [outX, outZ], right: [outZ, -outX], steep, foot });

/** A place (metres from the middle of the pyramid's foot) as it lies on the wall: how far to the right, how far up along the slope from its foot, how far out of it. */
export function onWall(w: Wall, x: number, y: number, z: number): readonly [right: number, up: number, out: number] {
  const away = x * w.out[0] + z * w.out[1] - w.foot;
  const [c, s] = [Math.cos(w.steep * RAD), Math.sin(w.steep * RAD)];
  return [x * w.right[0] + z * w.right[1], y * s - away * c, y * c + away * s];
}

/** Stone is warm: red over blue. What is as blue as this is the sky that a photograph saw over the edge. */
export const isSky = (r: number, _g: number, b: number): boolean => b > r * 0.94 && b > 70;

/** The mean of what is known round every point (weights 0 or 1), over a square that reaches `reach` points to every side; NaN where nothing is. Any number of channels. */
export function softened(v: Float32Array, channels: number, known: Uint8Array, wide: number, high: number, reach: number): Float32Array {
  const out = new Float32Array(v.length).fill(NaN);
  const row = new Float64Array((wide + 1) * (high + 1));
  const count = new Float64Array((wide + 1) * (high + 1));
  const total = (t: Float64Array, x0: number, y0: number, x1: number, y1: number): number => t[y1 * (wide + 1) + x1]! - t[y0 * (wide + 1) + x1]! - t[y1 * (wide + 1) + x0]! + t[y0 * (wide + 1) + x0]!;
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < high; y++) {
      let [sum, n] = [0, 0];
      for (let x = 0; x < wide; x++) {
        const o = y * wide + x;
        if (known[o]) {
          sum += v[o * channels + c]!;
          n++;
        }
        row[(y + 1) * (wide + 1) + x + 1] = row[y * (wide + 1) + x + 1]! + sum;
        count[(y + 1) * (wide + 1) + x + 1] = count[y * (wide + 1) + x + 1]! + n;
      }
    }
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const [x0, y0, x1, y1] = [Math.max(0, x - reach), Math.max(0, y - reach), Math.min(wide, x + reach + 1), Math.min(high, y + reach + 1)];
        const n = total(count, x0, y0, x1, y1);
        if (n > 0) out[(y * wide + x) * channels + c] = total(row, x0, y0, x1, y1) / n;
      }
  }
  return out;
}

// ---------------------------------------------------------------- the king's gold

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
type Outline = readonly (readonly [x: number, y: number])[];

/** How far inside an outline a place lies (metres; less than nothing outside). */
export function within(o: Outline, x: number, y: number): number {
  let [inside, near] = [false, Infinity];
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [[ax, ay], [bx, by]] = [o[i]!, o[j]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    near = Math.min(near, Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y));
  }
  return inside ? near : -near;
}

/** What of him was gold, seen from the front (metres from his foot, upright): the outline, and between which depths (z) it counts. */
const GOLD: readonly { readonly outline: Outline; readonly z?: readonly [number, number] }[] = [
  // The headcloth: its wing beside the ear, its two ends on the breast, its band over the brow.
  { outline: [[-0.62, 9.02], [-1.12, 7.66], [-1.0, 7.55], [-0.3, 7.5], [-0.3, 8.1], [-0.4, 9.02]], z: [-9, -1.1] },
  { outline: [[0.4, 9.02], [0.9, 8.6], [0.95, 7.6], [0.35, 7.6]], z: [-9, -1.05] },
  { outline: [[-1.02, 7.62], [-0.33, 7.62], [-0.33, 6.95], [-0.3, 6.36], [-0.62, 6.38], [-0.88, 6.7]] },
  { outline: [[0.42, 7.3], [0.68, 7.72], [1.08, 7.35], [1.08, 6.75], [0.85, 6.42], [0.4, 6.42]] },
  { outline: [[-0.6, 8.98], [-0.52, 8.36], [-0.25, 8.42], [0.05, 8.44], [0.35, 8.42], [0.56, 8.36], [0.62, 8.98], [0.3, 8.9], [0, 8.88], [-0.3, 8.9]] },
  // The cobra on his brow, and its tail up the crown; his beard.
  { outline: [[-0.1, 8.46], [0.2, 8.46], [0.2, 9.12], [0.14, 9.7], [0.02, 9.7], [-0.08, 9.12]] },
  { outline: [[-0.22, 6.56], [0.23, 6.56], [0.23, 7.4], [-0.19, 7.4]] },
  // His belt, and the bands round his wrist.
  { outline: [[-0.82, 4.4], [0.84, 4.4], [0.84, 4.78], [-0.78, 4.84]], z: [-1.3, 9] },
  { outline: [[-1.5, 3.72], [-1.02, 3.72], [-1.02, 4.04], [-1.5, 4.04]] },
];
/** How much of a place of the king was covered with gold, 0..1. */
export function gilded(x: number, y: number, z: number): number {
  let most = 0;
  for (const { outline, z: deep } of GOLD) {
    if (deep && (z < deep[0] || z > deep[1])) continue;
    most = Math.max(most, ramp(-0.012, 0.012, within(outline, x, y)));
  }
  return most;
}
