/**
 * Finds the legs of a scanned spider and gives them joints: a scan is one skin without bones. The
 * tips of the legs are what is furthest from the head along the skin; rings of equal distance from a
 * tip give the middle line of its leg and how thick it is there: the foot is thinner than the shin,
 * and the line bends where the real leg has its other joints.
 *
 * It expects the animal as the scan has it: head towards -x, back up (+y), so its left is +z.
 */

export type P3 = readonly [x: number, y: number, z: number];

export interface Leg {
  /** `L1` the front leg at its left .. `R4` the hind leg at its right. */
  readonly name: string;
  /** Hip, knee, ankle, the last joint and the tip. */
  readonly joints: readonly P3[];
}
export interface Rig {
  readonly legs: readonly Leg[];
  /** Where the abdomen hangs on the body. */
  readonly waist: P3;
  /** The bones, in the order of the weights: body, abdomen, and four of each leg. */
  readonly bones: readonly string[];
  /** For every corner of the scan: up to four bones, and how much each of them moves it. */
  readonly bone: Uint8Array;
  readonly weight: Float32Array;
}

const LINE = 0.0004;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Corners that lie in one place are one point of the skin: a scan parts them where its picture has a seam. */
export function skinOf(soup: { readonly position: Float32Array }, index: Uint32Array): { readonly at: Float32Array; readonly of: Int32Array; readonly near: readonly (readonly number[])[] } {
  const places = new Map<string, number>();
  const of = new Int32Array(soup.position.length / 3).fill(-1);
  const at: number[] = [];
  for (const i of index) {
    if (of[i]! >= 0) continue;
    const p = [0, 1, 2].map((c) => soup.position[i * 3 + c]!);
    const key = p.map((v) => Math.round(v * 2e6)).join();
    let j = places.get(key);
    if (j === undefined) {
      places.set(key, (j = at.length / 3));
      at.push(...p);
    }
    of[i] = j;
  }
  const near = Array.from({ length: at.length / 3 }, () => new Set<number>());
  for (let t = 0; t < index.length; t += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const [i, j] = [of[index[t + a]!]!, of[index[t + b]!]!];
      if (i === j) continue;
      near[i]!.add(j);
      near[j]!.add(i);
    }
  return { at: Float32Array.from(at), of, near: near.map((s) => [...s]) };
}

type Skin = ReturnType<typeof skinOf>;

/** How far every point of the skin is from one of them, along the skin. */
export function alongSkin(skin: Skin, from: number): Float64Array {
  const { at, near } = skin;
  const far = new Float64Array(near.length).fill(Infinity);
  far[from] = 0;
  const heap: [number, number][] = [[0, from]];
  const swap = (a: number, b: number): void => {
    const h = heap[a]!;
    heap[a] = heap[b]!;
    heap[b] = h;
  };
  const push = (d: number, v: number): void => {
    let i = heap.push([d, v]) - 1;
    for (let p = (i - 1) >> 1; i > 0 && heap[p]![0] > heap[i]![0]; i = p, p = (i - 1) >> 1) swap(i, p);
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length === 0) return top;
    heap[0] = last;
    for (let i = 0; ; ) {
      let l = i * 2 + 1;
      if (l >= heap.length) break;
      if (l + 1 < heap.length && heap[l + 1]![0] < heap[l]![0]) l++;
      if (heap[i]![0] <= heap[l]![0]) break;
      swap(i, l);
      i = l;
    }
    return top;
  };
  while (heap.length > 0) {
    const [d, v] = pop();
    if (d > far[v]!) continue;
    for (const w of near[v]!) {
      const e = d + Math.hypot(at[v * 3]! - at[w * 3]!, at[v * 3 + 1]! - at[w * 3 + 1]!, at[v * 3 + 2]! - at[w * 3 + 2]!);
      if (e >= far[w]!) continue;
      far[w] = e;
      push(e, w);
    }
  }
  return far;
}

/** The middle line of what is nearest to a tip: a point every `LINE` metres, and how thick the skin's ring there is. */
function middleLine(skin: Skin, far: Float64Array, upTo: number): { readonly at: P3; readonly thick: number }[] {
  const rings: number[][] = [];
  for (let i = 0; i < far.length; i++) if (far[i]! < upTo) (rings[Math.floor(far[i]! / LINE)] ??= []).push(i);
  const line: { at: P3; thick: number }[] = [];
  for (let k = 0; k < rings.length; k++) {
    const ring = rings[k] ?? [];
    if (ring.length < 3) {
      // Between two rings of corners there may be none.
      if (line.length > 0) line.push(line.at(-1)!);
      continue;
    }
    const mid = [0, 1, 2].map((c) => ring.reduce((s, i) => s + skin.at[i * 3 + c]!, 0) / ring.length) as unknown as P3;
    const thick = Math.sqrt(ring.reduce((s, i) => s + (skin.at[i * 3]! - mid[0]) ** 2 + (skin.at[i * 3 + 1]! - mid[1]) ** 2 + (skin.at[i * 3 + 2]! - mid[2]) ** 2, 0) / ring.length);
    line.push({ at: mid, thick });
  }
  return line;
}

/** Where a line is best broken into `pieces` straight ones: the places of its joints, both ends among them. */
export function breaksOf(line: readonly P3[], pieces: number, shortest = 6): readonly number[] {
  const n = line.length;
  const off = (a: number, b: number): number => {
    const [p, q] = [line[a]!, line[b]!];
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
    const long = Math.hypot(...d) || 1;
    let sum = 0;
    for (let i = a + 1; i < b; i++) {
      const r = line[i]!;
      const e = [r[0] - p[0], r[1] - p[1], r[2] - p[2]] as const;
      const along = (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / long;
      sum += e[0] ** 2 + e[1] ** 2 + e[2] ** 2 - along ** 2;
    }
    return sum;
  };
  const best = Array.from({ length: pieces + 1 }, () => new Float64Array(n).fill(Infinity));
  const back = Array.from({ length: pieces + 1 }, () => new Int32Array(n));
  best[0]![0] = 0;
  for (let k = 1; k <= pieces; k++)
    for (let b = shortest * k; b < n; b++)
      for (let a = shortest * (k - 1); a <= b - shortest; a++) {
        if (best[k - 1]![a]! === Infinity) continue;
        const e = best[k - 1]![a]! + off(a, b);
        if (e < best[k]![b]!) {
          best[k]![b] = e;
          back[k]![b] = a;
        }
      }
  const found = [n - 1];
  for (let k = pieces; k > 0; k--) found.unshift(back[k]![found[0]!]!);
  return found;
}

export function rigOf(soup: { readonly position: Float32Array }, index: Uint32Array): Rig {
  const skin = skinOf(soup, index);
  const { at } = skin;
  const n = at.length / 3;
  const place = (i: number): P3 => [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
  // The top of the head's shield: over the middle of the body, before its waist.
  let head = 0;
  let closest = Infinity;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = place(i);
    const e = Math.hypot(x + 0.006, z + 0.0005) + (y < 0.002 ? 1 : 0);
    if (e < closest) [closest, head] = [e, i];
  }
  const fromHead = alongSkin(skin, head);
  // The tips: again and again what is furthest from the head and from the tips already found.
  const tips: { readonly tip: number; readonly far: Float64Array }[] = [];
  const free = Float64Array.from(fromHead);
  for (let k = 0; k < 9; k++) {
    let tip = 0;
    for (let i = 0; i < n; i++) if (free[i]! < Infinity && free[i]! > free[tip]!) tip = i;
    const far = alongSkin(skin, tip);
    tips.push({ tip, far });
    for (let i = 0; i < n; i++) free[i] = Math.min(free[i]!, far[i]!);
  }
  // One of the nine is the end of the abdomen: it lies in the middle, behind.
  const tail = tips.findIndex(({ tip }) => Math.abs(place(tip)[2]) < 0.004);
  if (tail < 0) throw new Error('no abdomen');
  const legTips = tips.filter((_, k) => k !== tail);
  const bones: string[] = ['body', 'abdomen'];
  const bone = new Uint8Array(n * 4);
  const weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) weight[i * 4] = 1;

  // The waist: the thinnest ring between the abdomen's middle and the body.
  const hind = tips[tail]!.far;
  const belly = middleLine(skin, hind, 0.04);
  let waistAt = 0;
  for (let k = Math.round(0.014 / LINE); k < belly.length; k++) {
    if (belly[k]!.at[0] < -0.003) break;
    if (waistAt === 0 || belly[k]!.thick < belly[waistAt]!.thick) waistAt = k;
  }
  const waist = belly[waistAt]!.at;
  for (let i = 0; i < n; i++) {
    const w = smooth(waistAt * LINE + 0.0008, waistAt * LINE - 0.0012, hind[i]!);
    if (w > 0) set(i, 1, w);
  }

  const legs = legTips
    .map(({ tip, far }) => {
      const line = middleLine(skin, far, 0.05);
      // It ends where it goes into the body: there the ring runs round more than a leg.
      const end = line.findIndex((r, k) => k > 20 && r.thick > 0.00105) - 2;
      const own = line.slice(0, end).map((r) => r.at);
      // The shin is half as thick again as the foot: its end is the ankle. The knee is the bend above it, the last joint the one below.
      let ankle = Math.round(0.004 / LINE);
      while (ankle < end / 2 && !line.slice(ankle, ankle + 3).every((r) => r.thick > 0.00046)) ankle++;
      const last = breaksOf(own.slice(0, ankle + 1), 2, Math.floor(ankle * 0.28))[1]!;
      const knee = ankle + breaksOf(own.slice(ankle), 2, Math.floor((end - ankle) * 0.36))[1]!;
      const cuts = [0, last, ankle, knee, end - 1] as const;
      return { tip, far, own, cuts, side: place(tip)[2] > 0 ? 'L' : 'R', x: place(tip)[0] };
    })
    .sort((a, b) => (a.side === b.side ? a.x - b.x : a.side < b.side ? -1 : 1))
    .map((leg, order) => {
      const name = `${leg.side}${(order % 4) + 1}`;
      const [toe, last, ankle, knee, hip] = leg.cuts;
      const first = bones.push(`${name}-thigh`, `${name}-shin`, `${name}-foot`, `${name}-toe`) - 4;
      const reach = [hip, knee, ankle, last].map((k) => k * LINE);
      for (let i = 0; i < n; i++) {
        const d = leg.far[i]!;
        if (d > reach[0]! + 0.0012) continue;
        // How much of a corner is at least as far out as each of the bones.
        const out = [smooth(reach[0]! + 0.0012, reach[0]! - 0.0006, d), ...reach.slice(1).map((r) => smooth(r + 0.0007, r - 0.0007, d)), 0];
        const share = [1 - out[0]!, out[0]! - out[1]!, out[1]! - out[2]!, out[2]! - out[3]!, out[3]! - out[4]!];
        const found = share.map((w, k) => [k === 0 ? 0 : first + k - 1, w] as const).filter(([, w]) => w > 0.001);
        found.sort((a, b) => b[1] - a[1]);
        for (let k = 0; k < 4; k++) {
          bone[i * 4 + k] = found[k]?.[0] ?? 0;
          weight[i * 4 + k] = found[k]?.[1] ?? 0;
        }
      }
      return { name, joints: [hip, knee, ankle, last, toe].map((k) => leg.own[k]!) };
    });

  function set(i: number, which: number, w: number): void {
    bone[i * 4] = which;
    weight[i * 4] = w;
    bone[i * 4 + 1] = 0;
    weight[i * 4 + 1] = 1 - w;
  }

  // From the points of the skin to the corners of the scan.
  const corners = soup.position.length / 3;
  const [ofBone, ofWeight] = [new Uint8Array(corners * 4), new Float32Array(corners * 4)];
  for (let i = 0; i < corners; i++) {
    const j = skin.of[i]!;
    if (j < 0) continue;
    const sum = weight[j * 4]! + weight[j * 4 + 1]! + weight[j * 4 + 2]! + weight[j * 4 + 3]!;
    for (let k = 0; k < 4; k++) {
      ofBone[i * 4 + k] = bone[j * 4 + k]!;
      ofWeight[i * 4 + k] = weight[j * 4 + k]! / sum;
    }
  }
  return { legs, waist, bones, bone: ofBone, weight: ofWeight };
}
