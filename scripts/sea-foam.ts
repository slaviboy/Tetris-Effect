/**
 * The foam that a broken wave leaves on the water, as a tile without seams. Air rises through it and
 * pushes holes open, small ones first, which grow and meet until only a net is left; and the water
 * under it turns, which draws the net out into curls. Both are worked out here: holes of three sizes,
 * on a sheet that has been stirred. Numbers, not a picture: 1 lies where foam stays longest, and the
 * values are spread evenly, so that a threshold at 0.8 leaves just a fifth of the water white.
 */

const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Distance to the nearest and the second nearest of the points in a net of `cells` a side, for a place of the tile (0..1); in cells. */
function holes(cells: number, seed: number): (x: number, y: number) => readonly [near: number, next: number] {
  const rnd = seeded(seed);
  const points = Float32Array.from({ length: cells * cells * 2 }, () => 0.06 + 0.88 * rnd());
  return (x, y) => {
    const [u, v] = [(x - Math.floor(x)) * cells, (y - Math.floor(y)) * cells];
    const [cx, cy] = [Math.floor(u), Math.floor(v)];
    let [a, b] = [9, 9];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const p = (((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 2;
        const d = Math.hypot(cx + i + points[p]! - u, cy + j + points[p + 1]! - v);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    return [a, b];
  };
}

/** Water that turns: where a drop at a place of the tile came from, `long` seconds ago. */
function stirred(seed: number, turns = 9): (x: number, y: number, long: number, steps: number) => readonly [number, number] {
  const rnd = seeded(seed);
  const eddies = Array.from({ length: turns }, () => {
    const n = 1 + Math.floor(rnd() * 4);
    const way = rnd() * 2 * Math.PI;
    const ny = Math.round(Math.sin(way) * n);
    const nx = Math.round(Math.cos(way) * n) || (ny === 0 ? 1 : 0);
    return { nx, ny, a: 0.5 / Math.hypot(nx, ny), phase: rnd() * 2 * Math.PI, w: (rnd() - 0.5) * 3 };
  });
  return (x, y, long, steps) => {
    const h = long / steps;
    for (let s = 0; s < steps; s++) {
      let [vx, vy] = [0, 0];
      for (const e of eddies) {
        const c = Math.cos(2 * Math.PI * (e.nx * x + e.ny * y) + e.phase - e.w * s * h) * e.a;
        vx += c * e.ny;
        vy -= c * e.nx;
      }
      x -= vx * h;
      y -= vy * h;
    }
    return [x, y];
  };
}

/** Spreads values evenly over 0..1, in their own order. */
export function evened(values: Float32Array): Float32Array {
  const [low, high] = values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const bins = 4096;
  const at = (v: number): number => Math.min(bins - 1, Math.floor(((v - low!) / (high! - low! || 1)) * bins));
  const count = new Float64Array(bins + 1);
  for (const v of values) count[at(v) + 1]!++;
  for (let i = 1; i <= bins; i++) count[i]! += count[i - 1]!;
  return values.map((v) => (count[at(v)]! + count[at(v) + 1]!) / 2 / values.length);
}

export interface Foam {
  readonly side: number;
  /** Where foam stays, 0..1 evenly spread; and its bubbles, 0..1. */
  readonly net: Float32Array;
  readonly grain: Float32Array;
}

export function seaFoam(side = 1024, seed = 3): Foam {
  const net = new Float32Array(side * side);
  const grain = new Float32Array(side * side);
  const flow = stirred(seed);
  const [large, middle, small] = [holes(9, seed + 1), holes(23, seed + 2), holes(57, seed + 3)];
  const [fine, finest] = [holes(150, seed + 4), holes(340, seed + 5)];
  const edge = ([a, b]: readonly [number, number], wide: number): number => Math.max(0, 1 - (b - a) / wide);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const [x, y] = [(i + 0.5) / side, (j + 0.5) / side];
      // The large holes are the oldest and have been drawn out furthest.
      const [ax, ay] = flow(x, y, 0.085, 10);
      const [bx, by] = flow(x, y, 0.045, 6);
      const [cx, cy] = flow(x, y, 0.018, 3);
      net[j * side + i] = edge(large(ax, ay), 0.62) * 0.46 + edge(middle(bx, by), 0.7) * 0.34 + edge(small(cx, cy), 0.8) * 0.2;
      grain[j * side + i] = 1 - (fine(cx, cy)[0] * 0.75 + finest(x, y)[0] * 0.55);
    }
  }
  return { side, net: evened(net), grain: evened(grain) };
}
