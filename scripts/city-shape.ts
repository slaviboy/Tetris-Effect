/**
 * What `build-city.ts` does to the triangles of a large model of a town: it cuts it into parts along
 * straight lines, sets them down somewhere else, finds out which faces can be seen at all from where the
 * viewer is, and gives each patch of the model's picture the room in a smaller one that its distance earns.
 */
import type { Soup } from './cherry-shape.ts';
import { draw, sheetOf } from './mars-shape.ts';

/** Only the part of a heap of triangles on one side of an upright or level plane: `keep` 1 the greater side of `at` along `axis` (0 x, 1 y, 2 z), -1 the lesser. Faces that lie across are cut. */
export function cutAt(soup: Soup, axis: 0 | 1 | 2, at: number, keep: 1 | -1): Soup {
  const n = soup.position.length / 3;
  const over = new Float64Array(n);
  for (let i = 0; i < n; i++) over[i] = (soup.position[i * 3 + axis]! - at) * keep;
  const [position, normal, uv] = [Array.from(soup.position), Array.from(soup.normal), Array.from(soup.uv)];
  const [index, picture]: [number[], number[]] = [[], []];
  const between = new Map<number, number>();
  // The corner where the edge from a (kept) to b (cut off) meets the plane; the same one for both faces at that edge.
  const middle = (a: number, b: number): number => {
    const key = a * n + b;
    const known = between.get(key);
    if (known !== undefined) return known;
    const k = over[a]! / (over[a]! - over[b]!);
    const i = position.length / 3;
    for (let c = 0; c < 3; c++) {
      position.push(soup.position[a * 3 + c]! + (soup.position[b * 3 + c]! - soup.position[a * 3 + c]!) * k);
      normal.push(soup.normal[a * 3 + c]! + (soup.normal[b * 3 + c]! - soup.normal[a * 3 + c]!) * k);
    }
    for (let c = 0; c < 2; c++) uv.push(soup.uv[a * 2 + c]! + (soup.uv[b * 2 + c]! - soup.uv[a * 2 + c]!) * k);
    between.set(key, i);
    return i;
  };
  for (let t = 0; t < soup.picture.length; t++) {
    const corners = [soup.index[t * 3]!, soup.index[t * 3 + 1]!, soup.index[t * 3 + 2]!];
    const shape: number[] = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [corners[k]!, corners[(k + 1) % 3]!];
      if (over[a]! >= 0) shape.push(a);
      if (over[a]! >= 0 && over[b]! < 0) shape.push(over[a] === 0 ? a : middle(a, b));
      else if (over[a]! < 0 && over[b]! > 0) shape.push(middle(b, a));
    }
    const round = shape.filter((v, k) => v !== shape[(k + 1) % shape.length]);
    for (let k = 1; k + 1 < round.length; k++) {
      index.push(round[0]!, round[k]!, round[k + 1]!);
      picture.push(soup.picture[t]!);
    }
  }
  return used({ position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from(index), picture: Uint8Array.from(picture) });
}

/** The same faces with only the corners they need. */
export function used(soup: Soup): Soup {
  const to = new Int32Array(soup.position.length / 3).fill(-1);
  let n = 0;
  const index = soup.index.map((i) => (to[i]! < 0 ? (to[i] = n++) : to[i]!));
  const [position, normal, uv] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2)];
  for (let i = 0; i < to.length; i++) {
    const k = to[i]!;
    if (k < 0) continue;
    for (let c = 0; c < 3; c++) {
      position[k * 3 + c] = soup.position[i * 3 + c]!;
      normal[k * 3 + c] = soup.normal[i * 3 + c]!;
    }
    for (let c = 0; c < 2; c++) uv[k * 2 + c] = soup.uv[i * 2 + c]!;
  }
  return { position, normal, uv, index, picture: soup.picture };
}

/** Only the faces for which `may` says yes; it is given the middle of the face. */
export function faces(soup: Soup, may: (x: number, y: number, z: number, face: number) => boolean): Soup {
  const [index, picture]: [number[], number[]] = [[], []];
  for (let t = 0; t < soup.picture.length; t++) {
    const m = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) m[c]! += soup.position[soup.index[t * 3 + k]! * 3 + c]! / 3;
    if (!may(m[0]!, m[1]!, m[2]!, t)) continue;
    index.push(soup.index[t * 3]!, soup.index[t * 3 + 1]!, soup.index[t * 3 + 2]!);
    picture.push(soup.picture[t]!);
  }
  return used({ ...soup, index: Uint32Array.from(index), picture: Uint8Array.from(picture) });
}

/** Several heaps as one, and which face came from which of them. */
export function heap(parts: readonly Soup[]): { readonly soup: Soup; readonly from: Uint8Array } {
  const [corners, count] = [parts.reduce((n, p) => n + p.position.length / 3, 0), parts.reduce((n, p) => n + p.picture.length, 0)];
  const soup: Soup = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), uv: new Float32Array(corners * 2), index: new Uint32Array(count * 3), picture: new Uint8Array(count) };
  const from = new Uint8Array(count);
  let [at, t] = [0, 0];
  parts.forEach((p, k) => {
    soup.position.set(p.position, at * 3);
    soup.normal.set(p.normal, at * 3);
    soup.uv.set(p.uv, at * 2);
    for (let i = 0; i < p.index.length; i++) soup.index[t * 3 + i] = p.index[i]! + at;
    soup.picture.set(p.picture, t);
    from.fill(k, t, t + p.picture.length);
    at += p.position.length / 3;
    t += p.picture.length;
  });
  return { soup, from };
}

/** What an eye sees: how far to each side and how high and low (side or height over distance), and in how many points. */
export interface Look {
  readonly side: number;
  readonly low: number;
  readonly high: number;
  readonly wide: number;
  readonly tall: number;
}

/** Marks every face that at least one point of the picture shows to one of the eyes (they look along -z). A face with a corner that is seen counts as well: it may be too small for a point of its own. */
export function seenBy(position: Float32Array, index: Uint32Array, eyes: readonly (readonly [number, number, number])[], look: Look): Uint8Array {
  const n = position.length / 3;
  const seen = new Uint8Array(index.length / 3);
  const corner = new Float32Array(n * 3);
  for (const [ex, ey, ez] of eyes) {
    for (let i = 0; i < n; i++) {
      const ahead = ez - position[i * 3 + 2]!;
      const near = 1 / Math.max(ahead, 0.5);
      corner[i * 3] = (((position[i * 3]! - ex) * near) / look.side + 1) * 0.5 * look.wide;
      corner[i * 3 + 1] = ((look.high - (position[i * 3 + 1]! - ey) * near) / (look.high - look.low)) * look.tall;
      corner[i * 3 + 2] = near;
    }
    const sheet = sheetOf(look.wide, look.tall, true);
    draw(sheet, corner, index, (t) => [0, 1, 2].every((k) => ez - position[index[t * 3 + k]! * 3 + 2]! > 0.5));
    for (const t of sheet.face) if (t >= 0) seen[t] = 1;
  }
  const near = new Uint8Array(n);
  for (let t = 0; t < seen.length; t++) if (seen[t]) for (let k = 0; k < 3; k++) near[index[t * 3 + k]!] = 1;
  return seen.map((s, t) => (s || (near[index[t * 3]!]! & near[index[t * 3 + 1]!]! & near[index[t * 3 + 2]!]!) ? 1 : 0));
}

/** A patch of a picture and the room it gets in the new one: points of the old picture times `scale`, less its corner, are points of the new one. */
export interface Room {
  readonly picture: number;
  /** The corner of the patch in the old picture (points), and the size of its room in the new one. */
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly high: number;
  readonly scale: number;
  toX: number;
  toY: number;
}

export interface Packed {
  readonly rooms: readonly Room[];
  /** Which patch each corner belongs to. */
  readonly of: Uint32Array;
  readonly high: number;
}

/**
 * Finds the patches of the model's pictures that its faces still need (corners that hang together) and gives
 * each its own room in a picture `wide` points wide, tallest first, in rows, with `gap` points round it.
 * `fine(x, y, z)` says how many points a metre should have at a place of the model; no patch is made larger than it is.
 */
export function roomsFor(soup: Soup, sizes: readonly number[], wide: number, gap: number, fine: (x: number, y: number, z: number) => number): Packed {
  const n = soup.uv.length / 2;
  const up = Uint32Array.from({ length: n }, (_, i) => i);
  const root = (of: number): number => {
    let a = of;
    while (up[a] !== a) a = up[a] = up[up[a]!]!;
    return a;
  };
  for (let t = 0; t < soup.picture.length; t++) {
    up[root(soup.index[t * 3]!)] = root(soup.index[t * 3 + 1]!);
    up[root(soup.index[t * 3 + 1]!)] = root(soup.index[t * 3 + 2]!);
  }
  interface Patch { picture: number; x0: number; y0: number; x1: number; y1: number; inPicture: number; inPlace: number; need: number }
  const patches = new Map<number, Patch>();
  const p = soup.position;
  for (let t = 0; t < soup.picture.length; t++) {
    const [a, b, c] = [soup.index[t * 3]!, soup.index[t * 3 + 1]!, soup.index[t * 3 + 2]!];
    const size = sizes[soup.picture[t]!]!;
    const r = root(a);
    const q = patches.get(r) ?? { picture: soup.picture[t]!, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, inPicture: 0, inPlace: 0, need: 0 };
    patches.set(r, q);
    const [ux, uy, vx, vy] = [soup.uv[b * 2]! - soup.uv[a * 2]!, soup.uv[b * 2 + 1]! - soup.uv[a * 2 + 1]!, soup.uv[c * 2]! - soup.uv[a * 2]!, soup.uv[c * 2 + 1]! - soup.uv[a * 2 + 1]!];
    q.inPicture += Math.abs(ux * vy - uy * vx) * size * size;
    const [e, f] = [[0, 1, 2].map((k) => p[b * 3 + k]! - p[a * 3 + k]!), [0, 1, 2].map((k) => p[c * 3 + k]! - p[a * 3 + k]!)] as const;
    q.inPlace += Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!);
    for (const i of [a, b, c]) {
      const [x, y] = [soup.uv[i * 2]! * size, soup.uv[i * 2 + 1]! * size];
      [q.x0, q.y0, q.x1, q.y1] = [Math.min(q.x0, x), Math.min(q.y0, y), Math.max(q.x1, x), Math.max(q.y1, y)];
      q.need = Math.max(q.need, fine(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!));
    }
  }
  const order = [...patches].map(([r, q]) => {
    const has = Math.sqrt(q.inPicture / Math.max(q.inPlace, 1e-9));
    const scale = Math.min(1, q.need / Math.max(has, 1e-6));
    // A patch that keeps its size keeps its points: it is moved by whole ones.
    const [x, y] = [Math.floor(q.x0) - gap / scale, Math.floor(q.y0) - gap / scale];
    return { r, room: { picture: q.picture, x, y, wide: Math.ceil((q.x1 - x) * scale) + gap, high: Math.ceil((q.y1 - y) * scale) + gap, scale, toX: 0, toY: 0 } as Room };
  });
  order.sort((a, b) => b.room.high - a.room.high || b.room.wide - a.room.wide);
  let [x, y, row] = [0, 0, 0];
  for (const { room } of order) {
    if (room.wide > wide) throw new Error(`a patch of ${room.wide} points does not fit into ${wide}`);
    if (x + room.wide > wide) [x, y, row] = [0, y + row, 0];
    [room.toX, room.toY] = [x, y];
    x += room.wide;
    row = Math.max(row, room.high);
  }
  const number = new Map(order.map(({ r }, i) => [r, i]));
  return { rooms: order.map((o) => o.room), of: Uint32Array.from({ length: n }, (_, i) => number.get(root(i)) ?? 0), high: y + row };
}

/** One of the old pictures: its points, and which of them were painted at all. */
export interface Painting {
  readonly size: number;
  readonly rgb: Uint8Array;
  readonly own: Uint8Array;
}

/** The corners' places in the new picture (points). */
export function newPlaces(soup: Soup, sizes: readonly number[], packed: Packed): Float32Array {
  const out = new Float32Array(soup.uv.length);
  const picture = new Uint8Array(soup.uv.length / 2);
  for (let i = 0; i < soup.index.length; i++) picture[soup.index[i]!] = soup.picture[Math.floor(i / 3)]!;
  for (let i = 0; i < picture.length; i++) {
    const room = packed.rooms[packed.of[i]!]!;
    const size = sizes[picture[i]!]!;
    out[i * 2] = (soup.uv[i * 2]! * size - room.x) * room.scale + room.toX;
    out[i * 2 + 1] = (soup.uv[i * 2 + 1]! * size - room.y) * room.scale + room.toY;
  }
  return out;
}

/** Which points of the new picture the faces cover (their middles): 0 none. */
export function covered(places: Float32Array, index: Uint32Array, wide: number, high: number): Uint8Array {
  const corner = new Float32Array((places.length / 2) * 3);
  for (let i = 0; i < places.length / 2; i++) corner.set([places[i * 2]!, places[i * 2 + 1]!, 1], i * 3);
  const sheet = sheetOf(wide, high, true);
  draw(sheet, corner, index);
  return Uint8Array.from(sheet.face, (t) => (t < 0 ? 0 : 1));
}

/**
 * Within each room, the points that no face covers take what the nearest covered one has: for the edges, and for
 * the smaller copies of the picture. A room without a single covered point is left to `alone`.
 */
export function filled(data: Uint8Array | Float32Array, channels: number, own: Uint8Array, wide: number, rooms: readonly Room[], alone: (room: Room, out: number) => void): void {
  for (const r of rooms) {
    const from = new Int32Array(r.wide * r.high).fill(-1);
    let any = false;
    for (let v = 0; v < r.high; v++)
      for (let u = 0; u < r.wide; u++)
        if (own[(r.toY + v) * wide + r.toX + u]) {
          from[v * r.wide + u] = v * r.wide + u;
          any = true;
        }
    if (!any) {
      for (let v = 0; v < r.high; v++) for (let u = 0; u < r.wide; u++) alone(r, ((r.toY + v) * wide + r.toX + u) * channels);
      continue;
    }
    const far = (o: number, u: number, v: number): number => (from[o]! < 0 ? Infinity : (((from[o]! % r.wide) - u) ** 2 + (Math.floor(from[o]! / r.wide) - v) ** 2));
    const take = (o: number, u: number, v: number, near: number): void => {
      if (far(near, u, v) < far(o, u, v)) from[o] = from[near]!;
    };
    // Twice over it, down and up, is enough for the few points round a patch.
    for (let v = 0; v < r.high; v++)
      for (let u = 0; u < r.wide; u++) {
        const o = v * r.wide + u;
        if (u > 0) take(o, u, v, o - 1);
        if (v > 0) take(o, u, v, o - r.wide);
      }
    for (let v = r.high - 1; v >= 0; v--)
      for (let u = r.wide - 1; u >= 0; u--) {
        const o = v * r.wide + u;
        if (u + 1 < r.wide) take(o, u, v, o + 1);
        if (v + 1 < r.high) take(o, u, v, o + r.wide);
      }
    for (let v = 0; v < r.high; v++)
      for (let u = r.wide - 2; u >= 0; u--) take(v * r.wide + u, u, v, v * r.wide + u + 1);
    for (let v = 0; v < r.high; v++)
      for (let u = 1; u < r.wide; u++) take(v * r.wide + u, u, v, v * r.wide + u - 1);
    for (let v = 0; v < r.high; v++)
      for (let u = 0; u < r.wide; u++) {
        const o = v * r.wide + u;
        if (from[o] === o || from[o]! < 0) continue;
        const [a, b] = [((r.toY + v) * wide + r.toX + u) * channels, ((r.toY + Math.floor(from[o]! / r.wide)) * wide + r.toX + (from[o]! % r.wide)) * channels];
        for (let c = 0; c < channels; c++) data[a + c] = data[b + c]!;
      }
  }
}

/** The new picture: every point has the mean of what it covers of the old one, counting only what was painted there. */
export function repainted(soup: Soup, paintings: readonly Painting[], packed: Packed, wide: number, high: number): { readonly rgb: Uint8Array; readonly own: Uint8Array } {
  const places = newPlaces(soup, paintings.map((p) => p.size), packed);
  const own = covered(places, soup.index, wide, high);
  const rgb = new Uint8Array(wide * high * 3);
  const sum = [0, 0, 0];
  const mean = (r: Room, u: number, v: number): boolean => {
    const { size, rgb: from, own: painted } = paintings[r.picture]!;
    const [x0, y0, step] = [r.x + u / r.scale, r.y + v / r.scale, 1 / r.scale];
    let all = 0;
    sum.fill(0);
    const [xa, xb, ya, yb] = [Math.floor(x0 + 1e-3), Math.ceil(x0 + step - 1e-3), Math.floor(y0 + 1e-3), Math.ceil(y0 + step - 1e-3)];
    for (let y = Math.max(0, ya); y < Math.min(size, yb); y++) {
      const h = Math.min(y + 1, y0 + step) - Math.max(y, y0);
      for (let x = Math.max(0, xa); x < Math.min(size, xb); x++) {
        const o = y * size + x;
        if (!painted[o]) continue;
        const w = h * (Math.min(x + 1, x0 + step) - Math.max(x, x0));
        all += w;
        for (let c = 0; c < 3; c++) sum[c]! += from[o * 3 + c]! * w;
      }
    }
    if (all <= 0) return false;
    for (let c = 0; c < 3; c++) sum[c]! /= all;
    return true;
  };
  for (const r of packed.rooms)
    for (let v = 0; v < r.high; v++)
      for (let u = 0; u < r.wide; u++) {
        const o = (r.toY + v) * wide + r.toX + u;
        if (!own[o]) continue;
        if (mean(r, u, v)) for (let c = 0; c < 3; c++) rgb[o * 3 + c] = Math.round(sum[c]!);
        else own[o] = 0;
      }
  // A patch smaller than a point: the colour in its middle.
  filled(rgb, 3, own, wide, packed.rooms, (r, out) => {
    let found = false;
    for (let reach = 0; reach < 4 && !found; reach++) for (let v = -reach; v <= reach && !found; v++) for (let u = -reach; u <= reach && !found; u++) found = mean(r, r.wide / 2 + u, r.high / 2 + v);
    for (let c = 0; c < 3; c++) rgb[out + c] = found ? Math.round(sum[c]!) : 90;
  });
  return { rgb, own };
}
