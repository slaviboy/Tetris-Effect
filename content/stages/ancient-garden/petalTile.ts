import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType, type Node } from 'three/webgpu';
import { float, mix, smoothstep, texture, vec2 } from 'three/tsl';
import { seeded } from '@prismfall/sdk';
import { f, v2, type F, type V2 } from './air';

/**
 * Fallen petals: a square of ground or water with thousands of them lying on it, each with a rank
 * of its own. Asked for a share, it shows only those of a lower rank, so that a few petals become a
 * carpet, and a carpet comes apart, petal by petal.
 */

/** Metres the square measures, and points along its side. */
export const TILE = { metres: 2.6, size: 512, petals: 15_000 } as const;

/** The square's points: rank, shade, nothing, and whether a petal lies there. */
export function petalTile(seed = 3): DataTexture {
  const { size, petals, metres } = TILE;
  const rnd = seeded(seed);
  const data = new Uint8Array(size * size * 4);
  const px = size / metres;
  for (let i = 0; i < petals; i++) {
    const [cx, cy, turn] = [rnd() * size, rnd() * size, rnd() * Math.PI * 2];
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    // A petal of two centimetres, some of them seen half from the side.
    const long = (0.0105 + rnd() * 0.004) * px;
    const wide = long * (0.42 + rnd() * 0.4);
    const rank = Math.round((i / petals) * 255);
    const shade = Math.round(150 + rnd() * 105);
    const reach = Math.ceil(long) + 1;
    for (let y = -reach; y <= reach; y++)
      for (let x = -reach; x <= reach; x++) {
        const [u, v] = [(x * cos + y * sin) / long, (y * cos - x * sin) / wide];
        if (u * u + v * v > 1) continue;
        const at = ((((Math.floor(cy) + y) % size) + size) % size) * size + ((((Math.floor(cx) + x) % size) + size) % size);
        // The one of the lowest rank lies on top: it is there first.
        if (data[at * 4 + 3] === 255) continue;
        data.set([rank, Math.round(shade * (0.86 + 0.14 * u)), 0, 255], at * 4);
      }
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * How much of a place petals cover: `at` in metres, `share` 0 (none) .. 1 (a carpet), `far` metres
 * from the eye. x: how much, y: their shade.
 */
export function petalsAt(tile: DataTexture, at: V2, share: F, far: F): V2 {
  const layer = (uv: Node<'vec2'>): V2 => {
    const t = texture(tile, uv) as unknown as Node<'vec4'>;
    // Where the picture is finer than the screen its mean decides.
    const one = smoothstep(share.sub(0.01), share.add(0.01), t.x).oneMinus().mul(smoothstep(0.35, 0.6, t.a));
    const mean = share.mul(t.a).mul(1.35).min(0.94);
    return v2(vec2(mix(one, mean, smoothstep(16, 30, far)), mix(t.y, float(0.8), smoothstep(14, 30, far))));
  };
  const a = layer(v2(at.div(TILE.metres)));
  const b = layer(v2(vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6))).div(TILE.metres * 1.31).add(0.37)));
  const cover = f(a.x.oneMinus().mul(b.x.oneMinus()).oneMinus());
  return v2(vec2(cover, mix(b.y, a.y, smoothstep(-0.02, 0.02, a.x.sub(b.x)))));
}
