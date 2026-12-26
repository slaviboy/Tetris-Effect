/**
 * How freely every leaf of a crown lies: towards which sides light gets through to it. A crown is too fine for
 * rays from leaf to leaf, so its leaves are poured into a grid, and what lies on the way outwards swallows the
 * light. What comes of it are four numbers a leaf, out of which a shader has the light from any side:
 * open(way) = a + b · way.
 */

/** Points of the leaves, and what area of leaf each of them stands for. */
export interface Leafage {
  readonly at: Float32Array;
  readonly area: Float32Array;
}

/** Evenly spread ways, all round. */
export function waysRound(n: number): readonly (readonly [number, number, number])[] {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
  });
}

/**
 * For every place of `at` its four numbers (a, bx, by, bz). `cell`: the width of a cell of the grid; `thick`:
 * how much of the light an area of leaf as large as a cell's side swallows (Beer's law; leaves that lie anyhow
 * hide half their area).
 */
export function openness(leaves: Leafage, at: Float32Array, cell: number, thick = 0.5, ways = waysRound(40)): Float32Array {
  const n = leaves.area.length;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) {
    low[i % 3] = Math.min(low[i % 3]!, leaves.at[i]!);
    high[i % 3] = Math.max(high[i % 3]!, leaves.at[i]!);
  }
  const size = low.map((l, c) => Math.max(1, Math.ceil((high[c]! - l) / cell) + 1));
  const grid = new Float32Array(size[0]! * size[1]! * size[2]!);
  const cellAt = (x: number, y: number, z: number): number => {
    const [i, j, k] = [Math.round((x - low[0]!) / cell), Math.round((y - low[1]!) / cell), Math.round((z - low[2]!) / cell)];
    return i < 0 || j < 0 || k < 0 || i >= size[0]! || j >= size[1]! || k >= size[2]! ? -1 : (k * size[1]! + j) * size[0]! + i;
  };
  for (let i = 0; i < n; i++) grid[cellAt(leaves.at[i * 3]!, leaves.at[i * 3 + 1]!, leaves.at[i * 3 + 2]!)]! += leaves.area[i]! / (cell * cell);
  const far = Math.hypot(...size.map((s) => s * cell));
  const out = new Float32Array((at.length / 3) * 4);
  for (let p = 0; p < at.length / 3; p++) {
    const [x, y, z] = [at[p * 3]!, at[p * 3 + 1]!, at[p * 3 + 2]!];
    for (const w of ways) {
      let leaf = 0;
      // The leaf itself, and those it hangs among, do not count: half a cell on, it begins.
      for (let d = cell; d < far; d += cell) {
        const c = cellAt(x + w[0] * d, y + w[1] * d, z + w[2] * d);
        if (c < 0) continue;
        leaf += grid[c]!;
        if (leaf * thick > 7) break;
      }
      const through = Math.exp(-leaf * thick) / ways.length;
      out[p * 4]! += through;
      for (let c = 0; c < 3; c++) out[p * 4 + 1 + c]! += 3 * through * w[c]!;
    }
  }
  return out;
}

/** The light a leaf gets from the side `way` (one long). */
export const openTo = (o: ArrayLike<number>, i: number, way: readonly [number, number, number]): number => Math.min(1, Math.max(0, o[i * 4]! + o[i * 4 + 1]! * way[0] + o[i * 4 + 2]! * way[1] + o[i * 4 + 3]! * way[2]));
