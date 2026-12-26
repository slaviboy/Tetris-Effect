/**
 * The ropes of a modelled ship as lines. A rope four centimetres thick is thinner than a point of the
 * picture when the ship is eighty metres away: as a mesh it breaks up into crawling dots. So every thin
 * tube of the rigging is replaced by the line through its middle and its thickness, which the game
 * draws as a ribbon that is never thinner than a point, but as faint as it is thin.
 */

export type P3 = readonly [x: number, y: number, z: number];

export interface Rope {
  readonly line: readonly P3[];
  /** Metres across. */
  readonly thick: number;
}

export interface Mesh {
  readonly position: Float32Array;
  readonly index: Uint32Array;
}

export interface Piece {
  /** Its triangles, by their number in the mesh. */
  readonly triangles: readonly number[];
  /** Its corners, each place once. */
  readonly corners: readonly number[];
  /** Metres from end to end, and its skin over that length: how thick a straight rod of that skin would be. */
  readonly long: number;
  readonly thick: number;
}

/** Corners that lie at the same place are one corner. */
export function welded(position: Float32Array): Int32Array {
  const known = new Map<string, number>();
  return Int32Array.from({ length: position.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round(position[i * 3 + k]! * 5000)).join();
    const first = known.get(key);
    if (first !== undefined) return first;
    known.set(key, i);
    return i;
  });
}

const at = (mesh: Mesh, i: number): P3 => [mesh.position[i * 3]!, mesh.position[i * 3 + 1]!, mesh.position[i * 3 + 2]!];
const apart = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The pieces of a mesh that hang together. */
export function piecesOf(mesh: Mesh): Piece[] {
  const one = welded(mesh.position);
  const up = Int32Array.from(one);
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) r = up[r] = up[up[r]!]!;
    return r;
  };
  const count = mesh.index.length / 3;
  for (let t = 0; t < count; t++) {
    const a = root(one[mesh.index[t * 3]!]!);
    up[root(one[mesh.index[t * 3 + 1]!]!)] = a;
    up[root(one[mesh.index[t * 3 + 2]!]!)] = a;
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < count; t++) {
    const r = root(one[mesh.index[t * 3]!]!);
    const group = groups.get(r);
    if (group) group.push(t);
    else groups.set(r, [t]);
  }
  return [...groups.values()].map((triangles) => {
    const corners = [...new Set(triangles.flatMap((t) => [0, 1, 2].map((k) => one[mesh.index[t * 3 + k]!]!)))];
    let skin = 0;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const t of triangles) {
      const [a, b, c] = [0, 1, 2].map((k) => at(mesh, mesh.index[t * 3 + k]!)) as [P3, P3, P3];
      const [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)] as [number[], number[]];
      skin += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
    for (const c of corners) for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k]!, mesh.position[c * 3 + k]!);
      high[k] = Math.max(high[k]!, mesh.position[c * 3 + k]!);
    }
    const long = Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!);
    return { triangles, corners, long, thick: skin / (Math.PI * long || 1) };
  });
}

/** Leaves out what lies on the way between its neighbours anyway, to within `off` metres. */
export function straightened(line: readonly P3[], off: number): P3[] {
  if (line.length < 3) return [...line];
  const [a, b] = [line[0]!, line[line.length - 1]!];
  const way = b.map((x, k) => x - a[k]!);
  const long2 = way.reduce((s, x) => s + x * x, 0) || 1;
  let [worst, where] = [0, 0];
  line.forEach((p, i) => {
    const t = Math.min(1, Math.max(0, p.reduce((s, x, k) => s + (x - a[k]!) * way[k]!, 0) / long2));
    const d = apart(p, a.map((x, k) => x + way[k]! * t) as unknown as P3);
    if (d > worst) [worst, where] = [d, i];
  });
  if (worst <= off) return [a, b];
  return [...straightened(line.slice(0, where + 1), off).slice(0, -1), ...straightened(line.slice(where), off)];
}

/** The line through the middle of a thin tube, or null if the piece is none (a ring, a knot, a block). */
export function ropeOf(mesh: Mesh, piece: Piece): Rope | null {
  const one = welded(mesh.position);
  return ropeWith(mesh, piece, one);
}

function ropeWith(mesh: Mesh, piece: Piece, one: Int32Array): Rope | null {
  const beside = new Map<number, Map<number, number>>();
  const join = (a: number, b: number): void => {
    const d = apart(at(mesh, a), at(mesh, b));
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const known = beside.get(p);
      if (known) known.set(q, d);
      else beside.set(p, new Map([[q, d]]));
    }
  };
  for (const t of piece.triangles) {
    const [a, b, c] = [0, 1, 2].map((k) => one[mesh.index[t * 3 + k]!]!) as [number, number, number];
    join(a, b);
    join(b, c);
    join(c, a);
  }
  /** How far every corner is from one of them, along the skin. */
  const from = (start: number): Map<number, number> => {
    const far = new Map([[start, 0]]);
    const open = new Set([start]);
    while (open.size > 0) {
      let next = -1;
      for (const i of open) if (next < 0 || far.get(i)! < far.get(next)!) next = i;
      open.delete(next);
      for (const [q, d] of beside.get(next) ?? []) {
        const way = far.get(next)! + d;
        if (way < (far.get(q) ?? Infinity) - 1e-9) {
          far.set(q, way);
          open.add(q);
        }
      }
    }
    return far;
  };
  const furthest = (far: Map<number, number>): number => [...far].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const end = furthest(from(piece.corners[0]!));
  const far = from(end);
  const rows = [...far].sort((a, b) => a[1] - b[1]);
  const long = rows[rows.length - 1]![1];
  const thick = (piece.thick * piece.long) / Math.max(long, 1e-6);
  if (long < thick * 5) return null;
  // Corners that are as far from the end lie round the rope in a ring: its middle is a point of the line.
  const line: P3[] = [];
  let ring: number[] = [];
  let begun = 0;
  let widest = 0;
  const close = (): void => {
    if (ring.length === 0) return;
    const middle = [0, 1, 2].map((k) => ring.reduce((s, i) => s + mesh.position[i * 3 + k]!, 0) / ring.length) as unknown as P3;
    widest = Math.max(widest, ...ring.map((i) => apart(at(mesh, i), middle)));
    line.push(middle);
    ring = [];
  };
  const wide = thick * 1.5 + 0.012;
  for (const [i, d] of rows) {
    if (ring.length > 0 && d - begun > wide) close();
    if (ring.length === 0) begun = d;
    ring.push(i);
  }
  close();
  // Two halves of a loop are as far from the end as each other: their middle is in the air.
  if (widest > thick * 2.2 + 0.05 || line.length < 2) return null;
  return { line: straightened(line, 0.012), thick };
}

/**
 * The ropes of a net that is one piece, such as the shrouds with the rungs between them that sailors
 * climb: its corners lie in small rings round the knots, and the ropes run from knot to knot. Null, if
 * the piece is none.
 */
export function netOf(mesh: Mesh, piece: Piece, one = welded(mesh.position), knot = 0.045): Rope[] | null {
  const group = new Map<number, number>(piece.corners.map((c) => [c, c]));
  const root = (i: number): number => {
    let r = i;
    while (group.get(r) !== r) r = group.get(r)!;
    return r;
  };
  for (const [i, a] of piece.corners.entries()) for (const b of piece.corners.slice(i + 1)) if (apart(at(mesh, a), at(mesh, b)) < knot) group.set(root(b), root(a));
  const rings = new Map<number, number[]>();
  for (const c of piece.corners) {
    const ring = rings.get(root(c));
    if (ring) ring.push(c);
    else rings.set(root(c), [c]);
  }
  const knots = new Map([...rings].map(([r, ring]) => [r, [0, 1, 2].map((k) => ring.reduce((s, i) => s + mesh.position[i * 3 + k]!, 0) / ring.length) as unknown as P3]));
  // Round a rope there are at least three corners; round a mast's edge there is one.
  for (const [r, ring] of rings) if (ring.length < 3 || ring.some((i) => apart(at(mesh, i), knots.get(r)!) > knot * 2.5)) return null;
  const beside = new Map<number, Set<number>>([...rings.keys()].map((r) => [r, new Set()]));
  for (const t of piece.triangles)
    for (const k of [0, 1, 2]) {
      const [a, b] = [root(one[mesh.index[t * 3 + k]!]!), root(one[mesh.index[t * 3 + ((k + 1) % 3)]!]!)];
      if (a === b) continue;
      beside.get(a)!.add(b);
      beside.get(b)!.add(a);
    }
  // From knot to knot, straight on as long as a rope goes on.
  const gone = new Set<string>();
  const name = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const onward = (from: number, over: number): number | null => {
    const [p, q] = [knots.get(from)!, knots.get(over)!];
    let [best, much]: [number | null, number] = [null, 0.93];
    for (const next of beside.get(over)!) {
      if (next === from || gone.has(name(over, next))) continue;
      const r = knots.get(next)!;
      const dot = q.reduce((s, x, k) => s + (x - p[k]!) * (r[k]! - x), 0) / (apart(p, q) * apart(q, r) || 1);
      if (dot > much) [best, much] = [next, dot];
    }
    return best;
  };
  const lines: P3[][] = [];
  let metres = 0;
  for (const [a, others] of beside)
    for (const b of others) {
      if (gone.has(name(a, b))) continue;
      const way = [a, b];
      gone.add(name(a, b));
      for (const turn of [0, 1]) {
        for (let next = onward(way[way.length - 2]!, way[way.length - 1]!); next !== null; next = onward(way[way.length - 2]!, way[way.length - 1]!)) {
          gone.add(name(way[way.length - 1]!, next));
          way.push(next);
        }
        if (turn === 0) way.reverse();
      }
      const line = way.map((i) => knots.get(i)!);
      metres += line.slice(1).reduce((s, q, i) => s + apart(q, line[i]!), 0);
      lines.push(line);
    }
  const thick = (piece.thick * piece.long) / metres;
  return thick < 0.08 ? lines.map((line) => ({ line: straightened(line, 0.02), thick })) : null;
}

/** Takes the thin tubes out of a mesh. `rest`: the triangles that stay. */
export function ropesOf(mesh: Mesh, thinner = 0.062, longer = 0.35): { readonly ropes: Rope[]; readonly rest: Uint32Array } {
  const one = welded(mesh.position);
  const ropes: Rope[] = [];
  const rest: number[] = [];
  for (const piece of piecesOf(mesh)) {
    const rope = piece.thick < thinner && piece.long > longer ? ropeWith(mesh, piece, one) : null;
    const net = !rope && piece.long > 4 && piece.triangles.length > 200 ? netOf(mesh, piece, one) : null;
    if (rope) ropes.push(rope);
    else if (net) ropes.push(...net);
    else for (const t of piece.triangles) rest.push(mesh.index[t * 3]!, mesh.index[t * 3 + 1]!, mesh.index[t * 3 + 2]!);
  }
  return { ropes, rest: Uint32Array.from(rest) };
}
