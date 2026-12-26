import { cos, sin, vec3 } from 'three/tsl';
import { f, v3, type Sands, type V3 } from './air';
import { ground, heap } from './dunes';
import { KING, KING_LEANS, SPHINX, type Standing } from './place';

const RAD = Math.PI / 180;

/** The two statues: which model, where it stands, how far the sand has moved it (degrees), and how far round it one looks for the height of the sand (metres). */
export interface Figure {
  readonly name: 'king' | 'sphinx';
  readonly stands: Standing;
  readonly leans: number;
  readonly reach: number;
}
export const THE_KING: Figure = { name: 'king', stands: KING, leans: KING_LEANS, reach: 2.4 };
export const FIGURES: readonly Figure[] = [THE_KING, { name: 'sphinx', stands: SPHINX, leans: 0, reach: 4 }];

type Three = readonly [number, number, number];

/** From a statue's own metres to those of the place. It leans back as much as the sand has moved it. */
export function stands(g: Sands, o: Figure, v: V3, moves: boolean): V3 {
  const { at, foot, turn, size } = o.stands;
  const a = f(g.heaped.mul(o.leans * RAD));
  const [ca, sa] = [f(cos(a)), f(sin(a))];
  const up = v3(vec3(v.x, v.y.mul(ca).add(v.z.mul(sa)), v.z.mul(ca).sub(v.y.mul(sa))));
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const turned = v3(vec3(up.x.mul(c).add(up.z.mul(s)), up.y, up.z.mul(c).sub(up.x.mul(s))));
  return moves ? v3(turned.mul(size).add(vec3(at[0], foot, at[1]))) : turned;
}
/** The same for numbers: `heaped` is how much of the night's sand lies there. */
export function standsAt(o: Figure, v: Three, heaped: number, moves = true): Three {
  const { at, foot, turn, size } = o.stands;
  const [ca, sa] = [Math.cos(heaped * o.leans * RAD), Math.sin(heaped * o.leans * RAD)];
  const [y, z] = [v[1] * ca + v[2] * sa, v[2] * ca - v[1] * sa];
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const [x, back] = [v[0] * c + z * s, z * c - v[0] * s];
  return moves ? [x * size + at[0], y * size + foot, back * size + at[1]] : [x, y, back];
}

/** How high the sand lies about a thing: evened to a slope (its middle, how it rises to the right, and towards the viewer), by day, and what the night adds. Metres. */
export function sandAbout(o: Standing, reach: number): { readonly day: Three; readonly night: Three } {
  const plane = (h: (x: number, z: number) => number): Three => {
    const [x, y] = o.at;
    const [l, r, a, b] = [h(x - reach, y), h(x + reach, y), h(x, y - reach), h(x, y + reach)];
    // What lies before it is what is seen.
    return [(l + r + 2 * b) / 4, (r - l) / (2 * reach), (b - a) / (2 * reach)];
  };
  return { day: plane(ground), night: plane(heap) };
}
