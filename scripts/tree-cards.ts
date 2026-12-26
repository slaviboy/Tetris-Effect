/**
 * Flat pictures of whole trees, drawn from their full models: what a wood shows of a tree that stands
 * further away than its twigs are wide. Every point of the picture says how much of it the tree covers,
 * so that bare twigs stay fine lines instead of falling apart, and which way the wood faces there, so
 * that a level's own light falls on the picture as it falls on the model (`build-veil.ts`).
 */

/** A tree as triangles: metres, y up, its trunk at the origin. `wood`: which picture of bark each triangle has. */
export interface Tree {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint32Array;
  readonly wood: Uint8Array;
}

/** A picture of bark or of leaves: three bytes a point. */
export interface Bark {
  readonly data: Uint8Array;
  readonly wide: number;
  readonly high: number;
  /** For leaves: where the picture has a leaf (255) and where it has none (0), a byte a point. */
  readonly there?: Uint8Array;
}

export interface CardOptions {
  /** Size of the picture (points), and how many of them a metre is. The trunk stands in its middle, `below` metres over its lower edge. */
  readonly wide: number;
  readonly high: number;
  readonly scale: number;
  readonly below?: number;
  /** From which side the tree is seen (radians). */
  readonly turn?: number;
  /** Every point is worked out from so many times so many. */
  readonly fine?: number;
}

export interface Card {
  readonly wide: number;
  readonly high: number;
  /** Colour of the wood (0..1, three a point), as its picture has it; it runs on past the outline. */
  readonly colour: Float32Array;
  /** Which way it faces: right, up, towards the viewer (-1..1, three a point); runs on as well. */
  readonly facing: Float32Array;
  /** How much of the point the tree covers, 0..1. */
  readonly cover: Float32Array;
}

/** A picture as it was drawn: it also knows how far towards the viewer each point lies (metres from the trunk's middle; runs on as well). */
export interface DrawnCard extends Card {
  readonly out: Float32Array;
}

/** Lets the values of points that have some run on into those that have none, `steps` points far; what lies further off gets their mean. */
export function runOn(values: Float32Array, known: Uint8Array, wide: number, high: number, steps: number): void {
  const n = values.length / (wide * high);
  const mean = new Float64Array(n);
  let count = 0;
  for (let i = 0; i < known.length; i++) {
    if (!known[i]) continue;
    count++;
    for (let c = 0; c < n; c++) mean[c]! += values[i * n + c]!;
  }
  let edge: number[] = [];
  const have = Uint8Array.from(known);
  for (let i = 0; i < have.length; i++) if (have[i]) edge.push(i);
  const sum = new Float64Array(n);
  for (let s = 0; s < steps && edge.length > 0; s++) {
    const fresh = new Set<number>();
    for (const i of edge) {
      const [x, y] = [i % wide, Math.floor(i / wide)];
      if (x > 0 && !have[i - 1]) fresh.add(i - 1);
      if (x < wide - 1 && !have[i + 1]) fresh.add(i + 1);
      if (y > 0 && !have[i - wide]) fresh.add(i - wide);
      if (y < high - 1 && !have[i + wide]) fresh.add(i + wide);
    }
    for (const i of fresh) {
      const [x, y] = [i % wide, Math.floor(i / wide)];
      sum.fill(0);
      let near = 0;
      for (let b = Math.max(0, y - 1); b <= Math.min(high - 1, y + 1); b++)
        for (let a = Math.max(0, x - 1); a <= Math.min(wide - 1, x + 1); a++) {
          const k = b * wide + a;
          if (have[k] !== 1) continue;
          near++;
          for (let c = 0; c < n; c++) sum[c]! += values[k * n + c]!;
        }
      for (let c = 0; c < n; c++) values[i * n + c] = sum[c]! / near;
      have[i] = 2;
    }
    for (const i of fresh) have[i] = 1;
    edge = [...fresh];
  }
  for (let i = 0; i < have.length; i++) if (!have[i]) for (let c = 0; c < n; c++) values[i * n + c] = count ? mean[c]! / count : 0;
}

/** Draws a tree as it is seen from far away. */
export function cardOf(tree: Tree, barks: readonly Bark[], o: CardOptions): DrawnCard {
  const fine = o.fine ?? 4;
  const [w, h, scale] = [o.wide * fine, o.high * fine, o.scale * fine];
  const [cos, sin] = [Math.cos(o.turn ?? 0), Math.sin(o.turn ?? 0)];
  const [midX, foot] = [w / 2, h - (o.below ?? 0) * scale];
  const { position: p, normal: nor, uv, index, wood } = tree;
  const near = new Float32Array(w * h).fill(-Infinity);
  // What is nearest at every fine point: its triangle, and where in it.
  const which = new Int32Array(w * h).fill(-1);
  const [ua, ub] = [new Float32Array(w * h), new Float32Array(w * h)];
  const wrap = (x: number, size: number): number => Math.min(size - 1, Math.floor((x - Math.floor(x)) * size));
  const corner = (i: number): readonly [number, number, number] => {
    const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    return [midX + (x * cos + z * sin) * scale, foot - y * scale, z * cos - x * sin];
  };
  for (let t = 0; t < index.length / 3; t++) {
    const [ax, ay, az] = corner(index[t * 3]!);
    const [bx, by, bz] = corner(index[t * 3 + 1]!);
    const [cx, cy, cz] = corner(index[t * 3 + 2]!);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
    const leaf = barks[wood[t]!]?.there ? barks[wood[t]!]! : null;
    const [i, j, l] = [index[t * 3]! * 2, index[t * 3 + 1]! * 2, index[t * 3 + 2]! * 2];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
        const c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const depth = az + (bz - az) * b + (cz - az) * c;
        const at = y * w + x;
        if (depth <= near[at]!) continue;
        if (leaf) {
          const a = 1 - b - c;
          const [u, v] = [uv[i]! * a + uv[j]! * b + uv[l]! * c, uv[i + 1]! * a + uv[j + 1]! * b + uv[l + 1]! * c];
          if (leaf.there![wrap(v, leaf.high) * leaf.wide + wrap(u, leaf.wide)]! < 128) continue;
        }
        near[at] = depth;
        which[at] = t;
        ua[at] = b;
        ub[at] = c;
      }
  }
  const points = o.wide * o.high;
  const [colour, facing, cover, out, known] = [new Float32Array(points * 3), new Float32Array(points * 3), new Float32Array(points), new Float32Array(points), new Uint8Array(points)];
  for (let v = 0; v < o.high; v++)
    for (let u = 0; u < o.wide; u++) {
      const at = v * o.wide + u;
      let [hits, far] = [0, 0];
      const [rgb, dir] = [[0, 0, 0], [0, 0, 0]];
      for (let b = 0; b < fine; b++)
        for (let a = 0; a < fine; a++) {
          const k = (v * fine + b) * w + u * fine + a;
          const t = which[k]!;
          if (t < 0) continue;
          hits++;
          far += near[k]!;
          const [i, j, l] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
          const [q, r] = [ua[k]!, ub[k]!];
          const s = 1 - q - r;
          const mix = (from: Float32Array, n: number, c: number): number => from[i * n + c]! * s + from[j * n + c]! * q + from[l * n + c]! * r;
          const bark = barks[wood[t]!]!;
          const spot = (wrap(mix(uv, 2, 1), bark.high) * bark.wide + wrap(mix(uv, 2, 0), bark.wide)) * 3;
          for (let c = 0; c < 3; c++) rgb[c]! += bark.data[spot + c]! / 255;
          const [nx, ny, nz] = [mix(nor, 3, 0), mix(nor, 3, 1), mix(nor, 3, 2)];
          const away = nz * cos - nx * sin;
          // A twig is seen from outside, whichever way its triangle was wound.
          const side = away < 0 ? -1 : 1;
          dir[0]! += (nx * cos + nz * sin) * side;
          dir[1]! += ny * side;
          dir[2]! += away * side;
        }
      if (hits === 0) continue;
      cover[at] = hits / fine ** 2;
      out[at] = far / hits;
      known[at] = 1;
      const long = Math.hypot(dir[0]!, dir[1]!, dir[2]!) || 1;
      for (let c = 0; c < 3; c++) {
        colour[at * 3 + c] = rgb[c]! / hits;
        facing[at * 3 + c] = dir[c]! / long;
      }
    }
  runOn(colour, known, o.wide, o.high, 24);
  runOn(facing, known, o.wide, o.high, 24);
  runOn(out, known, o.wide, o.high, 24);
  return { wide: o.wide, high: o.high, colour, facing, cover, out };
}
