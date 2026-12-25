import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { cameraPosition, dot, exp, max, normalize, pow } from 'three/tsl';
import { EDGE, LAND_FAR, MARGIN, PERIOD, VIEW } from './country';
import { lerp } from './maths';
import { as, type F, type V3 } from './shared';

/**
 * The ground of the country as a surface: its grid, and how light falls on it. The dots of the land
 * lie on it (land.ts), or it is the whole land by itself (landSurface.ts).
 */

/** The height of the eye. */
export const EYE_LEVEL = 1.5;

/** Where the ground ends, from the eye: lost in the haze, and inside the sky's dome at every angle of the picture (beyond it the sky would shine through). */
export const HORIZON = 1200;

/** Distances of the ground mesh's rows from the board plane: close together nearby, wide apart in the far hills, a few more out to the horizon. */
export function meshRows(count: number): number[] {
  const out: number[] = [];
  const far = Math.max(5, Math.round(count * 0.06));
  const near = count - far;
  // It begins just below the picture, and behind the plane on which the tunnel's wall is drawn.
  const d0 = VIEW + 0.75;
  const d1 = LAND_FAR + VIEW + 20;
  for (let i = 0; i < near; i++) {
    const t = i / (near - 1);
    // Halfway between even steps on the screen and even steps in the land.
    const even = d0 * Math.pow(d1 / d0, t);
    const land = d0 + (d1 - d0) * t;
    out.push(lerp(even, land, 0.3) - VIEW);
  }
  for (let i = 1; i <= far; i++) out.push(d1 * Math.pow(HORIZON / d1, i / far) - VIEW);
  return out;
}

/** Column width of a row: a whole share of the period, so the columns can stand still in the country. */
export function columnWidth(d: number, columns: number): number {
  const wide = (2 * (EDGE * d + MARGIN)) / (columns - 2);
  return PERIOD / Math.max(1, Math.floor(PERIOD / wide));
}

/** The grid: for every corner its column (from the middle), its distance away, and its row's column width. */
export function landGrid(rows: number, columns: number): BufferGeometry {
  const lines = meshRows(rows);
  const data = new Float32Array(lines.length * columns * 3);
  lines.forEach((a, r) => {
    const w = columnWidth(a + VIEW, columns);
    for (let k = 0; k < columns; k++) data.set([k - (columns - 1) / 2, a, w], (r * columns + k) * 3);
  });
  const index = new Uint32Array((lines.length - 1) * (columns - 1) * 6);
  let o = 0;
  for (let r = 0; r + 1 < lines.length; r++) {
    for (let k = 0; k + 1 < columns; k++) {
      const i = r * columns + k;
      index.set([i, i + 1, i + columns, i + 1, i + columns + 1, i + columns], o);
      o += 6;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** Moonlight (or the morning's) on snow: soft at the edge, as light sinks into it. */
export const onSnow = (n: V3, light: V3): F => as<F>(pow(dot(n, light).add(0.22).div(1.22).clamp(0, 1), 1.35));

/**
 * How much of a low light a rough level surface throws back at the eye: the share of its facets
 * tilted just so. Narrow under a low moon on ice, wide on open water.
 */
export function glade(at: V3, n: V3, light: V3, rough: number): F {
  const eye = normalize(cameraPosition.sub(at));
  const half = normalize(light.add(eye));
  const lean = half.div(max(half.y, 0.05)).sub(n.div(max(n.y, 0.2)));
  return as<F>(exp(lean.x.mul(lean.x).add(lean.z.mul(lean.z)).div(-2 * rough * rough)));
}
