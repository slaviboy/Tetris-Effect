import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping, type Node } from 'three/webgpu';
import { float, texture3D } from 'three/tsl';

/**
 * The noise of `mx_noise_float` out of a texture. In a shader that function hashes the eight corners
 * of a lattice cell every time it is asked, some four hundred operations; a sky and its mirror in the
 * water ask it twenty times for every pixel. Here it is worked out once, on the CPU, and read back
 * with one look into a volume of 4 MB that lives as long as the page.
 */

/** Lattice cells along a side of the volume: after so many the noise begins again. */
export const NOISE_PERIOD = 16;
/** Samples along a lattice cell. */
const FINE = 8;
/** Texels along a side. */
export const NOISE_SIZE = NOISE_PERIOD * FINE;
/**
 * Between two samples the graphics card draws a straight line, which cuts every hill a little low.
 * Each sample is raised by this share of what it stands above its six neighbours, so that the line
 * is as often too high as too low: a third of the error is left.
 */
const EVEN = 1 / 12;

const rotl = (x: number, k: number): number => (x << k) | (x >>> (32 - k));

/** The hash of a lattice point (MaterialX's, after Bob Jenkins): only its last four bits are used, to choose one of sixteen slopes. */
function slopeAt(x: number, y: number, z: number): number {
  const seed = (0xdeadbeef + (3 << 2) + 13) | 0;
  let a = (seed + x) | 0;
  let b = (seed + y) | 0;
  let c = (seed + z) | 0;
  c = ((c ^ b) - rotl(b, 14)) | 0;
  a = ((a ^ c) - rotl(c, 11)) | 0;
  b = ((b ^ a) - rotl(a, 25)) | 0;
  c = ((c ^ b) - rotl(b, 16)) | 0;
  a = ((a ^ c) - rotl(c, 4)) | 0;
  b = ((b ^ a) - rotl(a, 14)) | 0;
  c = ((c ^ b) - rotl(b, 24)) | 0;
  return c & 15;
}

const slope = (h: number, x: number, y: number, z: number): number => {
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Noise inside a lattice cell, from the slopes at its eight corners (x fastest). */
function inCell(s: ArrayLike<number>, x: number, y: number, z: number, u: number, v: number, w: number): number {
  const corner = (n: number): number => slope(s[n] as number, x - (n & 1), y - ((n >> 1) & 1), z - (n >> 2));
  const near = lerp(lerp(corner(0), corner(1), u), lerp(corner(2), corner(3), u), v);
  const far = lerp(lerp(corner(4), corner(5), u), lerp(corner(6), corner(7), u), v);
  return 0.982 * lerp(near, far, w);
}

/** `mx_noise_float` of a three-dimensional point in plain numbers: about -1 to 1, 0 at every lattice point. */
export function noiseAt(x: number, y: number, z: number): number {
  const [X, Y, Z] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const slopes = Array.from({ length: 8 }, (_, n) => slopeAt(X + (n & 1), Y + ((n >> 1) & 1), Z + (n >> 2)));
  return inCell(slopes, x - X, y - Y, z - Z, fade(x - X), fade(y - Y), fade(z - Z));
}

/**
 * The volume as numbers: `NOISE_SIZE` cubed, x fastest. The lattice runs from -8 to 7 along every
 * axis, so up to there it is the very noise of the shader, and beyond it closes on itself.
 */
export function noiseValues(): Float32Array {
  const n = NOISE_SIZE;
  const signed = (i: number): number => ((i + NOISE_PERIOD / 2) % NOISE_PERIOD) - NOISE_PERIOD / 2;
  const inside = Array.from({ length: FINE }, (_, i) => (i + 0.5) / FINE);
  const faded = inside.map(fade);
  const raw = new Float32Array(n ** 3);
  const slopes = new Uint8Array(8);
  for (let cz = 0; cz < NOISE_PERIOD; cz++) {
    for (let cy = 0; cy < NOISE_PERIOD; cy++) {
      for (let cx = 0; cx < NOISE_PERIOD; cx++) {
        for (let c = 0; c < 8; c++) slopes[c] = slopeAt(signed(cx + (c & 1)), signed(cy + ((c >> 1) & 1)), signed(cz + (c >> 2)));
        for (let k = 0; k < FINE; k++) {
          for (let j = 0; j < FINE; j++) {
            const row = ((cz * FINE + k) * n + cy * FINE + j) * n + cx * FINE;
            for (let i = 0; i < FINE; i++) {
              raw[row + i] = inCell(slopes, inside[i] as number, inside[j] as number, inside[k] as number, faded[i] as number, faded[j] as number, faded[k] as number);
            }
          }
        }
      }
    }
  }
  const out = new Float32Array(n ** 3);
  const next = (i: number, by: number): number => (i + by + n) % n;
  for (let k = 0, at = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++, at++) {
        const own = raw[at] as number;
        const row = at - i;
        const layer = k * n * n;
        const beside = (raw[row + next(i, 1)] as number) + (raw[row + next(i, -1)] as number);
        const along = (raw[layer + next(j, 1) * n + i] as number) + (raw[layer + next(j, -1) * n + i] as number);
        const above = (raw[(next(k, 1) * n + j) * n + i] as number) + (raw[(next(k, -1) * n + j) * n + i] as number);
        out[at] = own - EVEN * (beside + along + above - 6 * own);
      }
    }
  }
  return out;
}

let volume: Data3DTexture | null = null;

/** The volume every world reads, made when it is first asked for. */
function noiseVolume(): Data3DTexture {
  if (volume) return volume;
  const tex = new Data3DTexture(Uint16Array.from(noiseValues(), DataUtils.toHalfFloat), NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  tex.name = 'baked noise';
  tex.format = RedFormat;
  tex.type = HalfFloatType;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.needsUpdate = true;
  volume = tex;
  return tex;
}

/**
 * `mx_noise_float(point)` for a three-dimensional point, read from the baked volume: the same noise
 * to within a few thousandths and a small part of the cost, but beginning again every 16 units of the
 * point (within 8 of the origin it is the shader's own pattern). For vertex and fragment stages alike.
 */
export function bakedNoise(point: Node<'vec3'>): Node<'float'> {
  return texture3D(noiseVolume(), point.div(NOISE_PERIOD)).level(float(0)).r as unknown as Node<'float'>;
}
