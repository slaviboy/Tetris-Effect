/**
 * The glow-worms: where their lights are and when each is lit. Pure TypeScript.
 *
 * Fungus gnat larvae live in colonies on a damp roof, each a steady cold light with a curtain of
 * silk hung round it, strung with drops that catch the light: from below, a sky with its own
 * constellations. Nothing of the animal is drawn, only the light. The colonies are founded one
 * after another through a run and spread from their founders outwards.
 */
import { EYE, randoms, type Cave, type Hit } from './field';
import { waterReturns } from './scan';

export interface Colony {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radius in which most of it lives. */
  readonly r: number;
  /** Share of the run at which its founder is lit; below 0 it is lit before the run begins. */
  readonly from: number;
  /** 0 greener .. 1 bluer. */
  readonly hue: number;
}

export interface WormOptions {
  /** Lights on the roof (their reflections and threads come on top). */
  readonly count: number;
  readonly seed: number;
  /** The picture they are looked for in, as tangents from the eye. */
  readonly side: number;
  readonly up: number;
  readonly down: number;
  /** Share of the lights near enough that hang threads, the longest thread (world units) and the space between its drops. */
  readonly threads: number;
  readonly thread: number;
  readonly bead: number;
}

export interface Worms {
  readonly count: number;
  /** Lights on the roof; the rest are drops and reflections. */
  readonly lamps: number;
  readonly place: Float32Array;
  /** Diameter in pixels of a 1080-line picture. */
  readonly pixels: Float32Array;
  readonly light: Float32Array;
  /** Share of the run at which each is lit. */
  readonly birth: Float32Array;
  readonly hue: Float32Array;
  /** 0 for a light, else how far down its thread a drop hangs (world units). */
  readonly hang: Float32Array;
  /** 0 for the light itself, 1 for its image in the lake. */
  readonly mirror: Float32Array;
  readonly far: Float32Array;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Founds `count` colonies on roofs that can be seen. The first is there from the start; the far ones follow first: the sky grows towards the player. */
export function colonies(cave: Cave, count: number, seed: number): Colony[] {
  const rand = randoms(seed * 2917 + 5);
  const hit: Hit = { x: 0, y: 0, z: 0 };
  const face: Hit = { x: 0, y: 0, z: 0 };
  const found: { x: number; y: number; z: number; r: number; far: number; hue: number; at: number }[] = [];
  for (let i = 0; i < count * 40 && found.length < count; i++) {
    const across = (rand() < 0.5 ? -1 : 1) * (0.12 + 0.82 * rand());
    const far = cave.look(across, -0.01 + 0.39 * rand(), hit);
    if (far < 55 || hit.y < cave.lake + 8) continue;
    cave.normal(hit.x, hit.y, hit.z, 0.8, face);
    if (face.y > -0.45) continue;
    if (found.some((c) => Math.hypot(c.x - hit.x, c.z - hit.z) < 9)) continue;
    found.push({ x: hit.x, y: hit.y, z: hit.z, r: 4.5 + 8 * rand() * rand() + far * 0.02, far, hue: rand(), at: 0.62 * rand() + 0.38 * (1 - smooth(70, 240, far)) });
  }
  const order = [...found].sort((a, b) => a.at - b.at);
  return found.map((c) => {
    const turn = order.indexOf(c);
    return { x: c.x, y: c.y, z: c.z, r: c.r, hue: c.hue, from: turn === 0 ? -0.1 : 0.02 + 0.72 * (turn / Math.max(1, order.length - 1)) };
  });
}

/** How thick the lights are at a place, 0..1: near a founder most. */
export function settled(all: readonly Colony[], x: number, y: number, z: number): number {
  let sum = 0;
  for (const c of all) {
    const q = ((x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2) / (c.r * c.r);
    if (q < 9) sum += Math.exp(-q);
  }
  return Math.min(1, sum);
}

/** Places every light, its drops and its image in the water. In slices, for `inSlices`. */
export function* settle(cave: Cave, all: readonly Colony[], o: WormOptions): Generator<void, Worms> {
  const rand = randoms(o.seed * 3571 + 17);
  const place: number[] = [];
  const pixels: number[] = [];
  const light: number[] = [];
  const birth: number[] = [];
  const hue: number[] = [];
  const hang: number[] = [];
  const mirror: number[] = [];
  const fars: number[] = [];
  const hit: Hit = { x: 0, y: 0, z: 0 };
  const face: Hit = { x: 0, y: 0, z: 0 };
  const put = (x: number, y: number, z: number, px: number, b: number, at: number, h: number, down: number, image: number, far: number): void => {
    place.push(x, y, z);
    pixels.push(px);
    light.push(b);
    birth.push(at);
    hue.push(h);
    hang.push(down);
    mirror.push(image);
    fars.push(far);
  };
  let lamps = 0;
  for (let i = 0; i < o.count * 14 && lamps < o.count; i++) {
    if (i % 600 === 599) yield;
    const across = -o.side + 2 * o.side * rand();
    // Fewer behind the board.
    if (rand() > 0.4 + 0.6 * smooth(0.18, 0.34, Math.abs(across))) continue;
    const far = cave.look(across, -0.03 + (o.up + 0.03) * rand(), hit);
    if (far < 55 || hit.y < cave.lake + 6) continue;
    // Whose colony, and how near its founder?
    let own: Colony | null = null;
    let q = Number.POSITIVE_INFINITY;
    let thick = 0;
    for (const c of all) {
      const d = ((hit.x - c.x) ** 2 + (hit.y - c.y) ** 2 + (hit.z - c.z) ** 2) / (c.r * c.r);
      if (d < 9) thick += Math.exp(-d);
      if (d < q) {
        q = d;
        own = c;
      }
    }
    if (rand() > 0.07 + thick) continue;
    cave.normal(hit.x, hit.y, hit.z, 0.6, face);
    if (face.y > -0.3) continue;
    // Many faint ones and a few bright.
    const b = Math.min(3, 0.24 * rand() ** -0.6);
    const lone = q > 5;
    const at = lone ? 0.3 + 0.68 * rand() : Math.min(0.97, own!.from + 0.17 * Math.sqrt(q) + 0.07 * rand());
    const h = Math.max(0, Math.min(1, (own ? own.hue : 0.5) + (rand() - 0.5) * 0.35));
    const px = 3.2 + 1.9 * Math.log2(1 + 1.8 * b);
    lamps++;
    put(hit.x, hit.y - 0.15, hit.z, px, b, at, h, 0, 0, far);
    if (far < 175 && rand() < o.threads) {
      // Its silk: a drop every so often, bright near the light and lost further down.
      const strings = b > 0.8 ? 3 : b > 0.4 ? 2 : 1;
      for (let s = 0; s < strings; s++) {
        const long = o.thread * (0.25 + 0.75 * rand()) * Math.min(1, 0.55 + 0.35 * b);
        const ox = (rand() - 0.5) * 0.9;
        const oz = (rand() - 0.5) * 0.9;
        const gap = o.bead * (0.85 + 0.3 * rand()) * Math.max(1, far / 95);
        for (let d = gap; d < long; d += gap * (0.8 + 0.4 * rand())) put(hit.x + ox, hit.y - 0.15 - d, hit.z + oz, 2.3 + 0.8 * rand(), Math.min(1.3, 0.2 + b) * (0.16 + 0.62 * Math.exp((-2.1 * d) / long)) * (0.6 + 0.8 * rand()), Math.min(1, at + 0.03 + 0.05 * (d / long)), h, d, 0, far);
      }
    }
    // Its image: seen in the water if no bank or column stands before it.
    const depth = EYE.z - hit.z;
    const y = 2 * cave.lake - hit.y;
    const rise = (y - EYE.y) / depth;
    if (rise < -o.down) continue;
    const away = Math.hypot(hit.x - EYE.x, y - EYE.y, depth);
    const first = cave.look((hit.x - EYE.x) / depth, rise, face);
    if (first > 0 && first < away - 3) continue;
    put(hit.x, y + 0.15, hit.z, px * 0.92, b * waterReturns(rise), at, h, 0, 1, away);
  }
  return {
    count: pixels.length,
    lamps,
    place: Float32Array.from(place),
    pixels: Float32Array.from(pixels),
    light: Float32Array.from(light),
    birth: Float32Array.from(birth),
    hue: Float32Array.from(hue),
    hang: Float32Array.from(hang),
    mirror: Float32Array.from(mirror),
    far: Float32Array.from(fars),
  };
}

/**
 * How far the roof has been settled, 0..1: it grows with the run's light and its progress. Where
 * there is no progress to go by (the menus, a game without a goal) the light alone decides.
 */
export function growthFor(progress: number, daylight: number): number {
  const far = progress > 0 ? 0.62 + 0.38 * smooth(0.45, 0.95, progress) : 1;
  return Math.max(0, Math.min(1, daylight * far));
}

/** One step of the growth following its target: lights come slowly and go out sooner for a new run. */
export function easeGrowth(now: number, target: number, dt: number): number {
  const seconds = target > now ? 5 : 1.5;
  return now + (target - now) * (1 - Math.exp(-Math.max(0, dt) / seconds));
}

/** How lit a light born at `birth` is, 0..1. The shader computes the same. */
export const LIT_OVER = 0.045;
export const litAt = (growth: number, birth: number): number => smooth(birth, birth + LIT_OVER, growth * (1 + LIT_OVER));
