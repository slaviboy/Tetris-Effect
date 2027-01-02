import { BufferAttribute, BufferGeometry, type Node, type Texture } from 'three/webgpu';
import { Break, Fn, If, Loop, attribute, cameraPosition, dFdx, dot, exp, float, length, log2, max, mix, normalize, positionWorld, smoothstep, sqrt, texture, uv, vec2, vec3 } from 'three/tsl';

/**
 * A view that a renderer has drawn once from the eye of the game, and that the level lights live (SDK 1.20): pictures in
 * which every point keeps its colour, how far away it is, and how much of each light reaches it. `scripts/baked-view.ts`
 * and `scripts/bake_view.py` make them; this shows them. When the eye moves, what is near moves against what is far, and
 * smoke, birds or a train of the level's own can stand behind a wall of the picture (`shows`).
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const f = (n: unknown): F => n as F;
const v2 = (n: unknown): V2 => n as V2;
const v3 = (n: unknown): V3 => n as V3;
const v4 = (n: unknown): V4 => n as V4;

/** A picture like a photograph: `side` as wide to the left and right as things are far away, from one rise to another (metres up for a metre ahead), and its points. */
export interface PaintedPicture {
  readonly side: number;
  readonly from: number;
  readonly to: number;
  readonly wide: number;
  readonly high: number;
}

export interface PaintedPlace {
  /** The eye it was drawn from (the world's units), and how many units a metre is (1). */
  readonly eye: readonly [x: number, y: number, z: number];
  readonly scale?: number;
  /** The distances its map can tell (metres), kept as logarithms. */
  readonly reach: readonly [near: number, far: number];
}

/** How far away a point is (metres straight ahead), out of the two bytes in which the map keeps it. */
export const metresOf = (high: number, low: number, reach: readonly [number, number]): number => reach[0] * (reach[1] / reach[0]) ** ((high * 256 + low) / 65535);

/** What is known of a point of the picture once it has been found. Everything in metres from the eye: to the right, up, and away as -z. */
export interface PaintedPoint {
  /** Across and up for a metre straight ahead. */
  readonly x: F;
  readonly y: F;
  /** Where it lies in the picture, and which of its smaller copies is the right one. */
  readonly spot: V2;
  readonly coarse: F;
  readonly at: V3;
  /** How far away it is, and the way to it. */
  readonly far: F;
  readonly dir: V3;
  /** The third number the map of distances keeps with them. */
  readonly third: F;
}

export interface PaintedLook {
  /** The map of distances, and the coarser one the eye goes by when it moves (things in it are solid: no stripes between leaves). */
  readonly place: Texture;
  readonly near: Texture;
  /** How many steps to search in (0: none, for a card with little time), one over the nearest metres a point may have, by how far up one looks, and the distance that is right without a search. */
  readonly steps: number;
  readonly nearest: (y: F) => F | number;
  readonly middle: number;
}

export interface PaintedView {
  readonly picture: PaintedPicture;
  /** Four walls round the eye, so many units away. The picture is on the one ahead; the others show it as in a mirror, for a screen or a headset that sees past its edges. */
  walls(deep: number): BufferGeometry;
  /** Where a place (across and up for a metre straight ahead) lies in the picture. */
  spotOf(x: F, y: F): V2;
  /** Metres straight ahead at a spot of the map, and the third number it keeps. */
  placeAt(map: Texture, spot: V2): { readonly ahead: F; readonly third: F };
  /** Whether a place (metres from the eye) shows, or something of the picture stands before it: 1 it shows. `give`: how much is forgiven. */
  shows(map: Texture, at: V3, give?: F | number): F;
  /** From the world to metres from the eye, and back. */
  fromEye(world: V3): V3;
  toWorld(at: V3): V3;
  /** What is seen at a point of the `walls`; only inside an `Fn` of their material. */
  look(how: PaintedLook): PaintedPoint;
}

/** The names of the corners' own numbers on the walls: straight away from the eye, and the way the picture runs. */
const FACE = 'wallFace';

function wallsOf(view: PaintedPicture, deep: number): BufferGeometry {
  const [across, down] = [8, 6];
  const [at, spot, faces, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (const [ex, ez, rx, rz] of [[0, -1, 1, 0], [1, 0, 0, -1], [0, 1, -1, 0], [-1, 0, 0, 1]] as const) {
    const first = at.length / 3;
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        const [s, v] = [((i / across) * 2 - 1) * view.side, j / down];
        at.push((ex + rx * s) * deep, (view.to - v * (view.to - view.from)) * deep, (ez + rz * s) * deep);
        spot.push(i / across, v);
        faces.push(ex, ez, rx, rz);
      }
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++) {
        const a = first + j * (across + 1) + i;
        index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
      }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  shape.setAttribute(FACE, new BufferAttribute(Float32Array.from(faces), 4));
  shape.setIndex(index);
  return shape;
}

export function paintedView(picture: PaintedPicture, place: PaintedPlace): PaintedView {
  const { side, from, to, wide, high } = picture;
  const { eye, reach, scale = 1 } = place;
  const spotOf = (x: F, y: F): V2 => v2(vec2(x.div(side).mul(0.5).add(0.5), float(to).sub(y).div(to - from)));
  const read = (map: Texture, spot: V2): V3 => v3(v4(texture(map, spot).level(float(0))).rgb);
  /** One over the metres straight ahead: the same numbers as `metresOf`. */
  const nearOf = (coded: V3): F => f(exp(coded.x.mul(256 / 257).add(coded.y.div(257)).mul(-Math.log(reach[1] / reach[0]))).div(reach[0]));

  /**
   * The picture as it is seen from beside the place it was drawn from. `x` and `y` say where one looks, `off` how far the
   * eye is from the picture's own (metres). It goes from near to far along the line on which the answer must lie, until
   * something is there.
   */
  const shifted = (map: Texture, x: F, y: F, off: V3, steps: number, most: F): V2 => {
    const walk = Fn(() => {
      const by = v2(vec2(off.x.add(x.mul(off.z)), off.y.add(y.mul(off.z))));
      const each = f(most.div(steps));
      const near = f(most.toVar());
      const found = v2(vec2(x, y).toVar());
      const before = f(most.toVar());
      const set = (what: unknown, v: unknown): void => (what as { assign(v: unknown): void }).assign(v);
      Loop({ start: 0, end: steps, type: 'int' } as never, () => {
        const at = v2(vec2(x, y).add(by.mul(near)));
        const here = nearOf(read(map, spotOf(f(at.x), f(at.y))));
        If(here.greaterThanEqual(near), () => {
          // Between this step and the last one: where the line meets the surface.
          const share = f(before.div(before.add(here.sub(near)).max(1e-6)).clamp(0, 1));
          set(found, vec2(x, y).add(by.mul(near.add(each).sub(each.mul(share)))));
          Break();
        });
        set(before, near.sub(here));
        set(near, near.sub(each));
        set(found, at);
      });
      return found;
    });
    return v2(walk());
  };

  const placeAt = (map: Texture, spot: V2): { ahead: F; third: F } => {
    const coded = read(map, spot);
    return { ahead: f(float(1).div(nearOf(coded))), third: f(coded.z) };
  };

  return {
    picture,
    walls: (deep) => wallsOf(picture, deep),
    spotOf,
    placeAt,
    fromEye: (world) => v3(world.sub(vec3(...eye)).div(scale)),
    toWorld: (at) => v3(at.mul(scale).add(vec3(...eye))),
    shows(map, at, give = 1.5) {
      const deep = f(at.z.negate().max(1));
      const spot = spotOf(f(at.x.div(deep)), f(at.y.div(deep)));
      const there = nearOf(read(map, spot));
      // Compared as one over the distance, so that far away more is forgiven.
      const own = f(float(1).div(deep));
      const slack = f(own.mul(own).mul(give));
      const inside = f(smoothstep(0, 0.004, spot.x).mul(smoothstep(0.996, 1, spot.x).oneMinus()).mul(smoothstep(0, 0.002, spot.y)));
      return f(mix(float(1), smoothstep(own.add(slack.mul(0.5)), own.add(slack.mul(1.5)), there).oneMinus(), inside));
    },
    look({ place: map, near, steps, nearest, middle }) {
      const face = v4(attribute<'vec4'>(FACE, 'vec4'));
      /** A direction as the wall it falls on sees it: along the picture, up, and straight ahead. */
      const turned_ = (v: V3): V3 => v3(vec3(v.x.mul(face.z).add(v.z.mul(face.w)), v.y, v.x.mul(face.x).add(v.z.mul(face.y))));
      const way = turned_(v3(positionWorld.sub(cameraPosition)));
      const deep = f(way.z.max(1));
      const [lx, ly] = [f(way.x.div(deep)), f(way.y.div(deep))];
      const moved = turned_(v3(cameraPosition.sub(vec3(...eye)).div(scale)));
      const off = v3(vec3(moved.x, moved.y, moved.z.negate()));
      const found = steps > 0 ? shifted(near, lx, ly, off, steps, f(float(nearest(ly) as number))) : v2(vec2(lx, ly).add(vec2(off.x.add(lx.mul(off.z)), off.y.add(ly.mul(off.z))).div(middle)));
      const [x, y] = [f(found.x), f(found.y)];
      const spot = spotOf(x, y);
      const there = placeAt(map, spot);
      return {
        x,
        y,
        spot,
        // How many of the picture's points fall on one of the screen.
        coarse: f(log2(max(length(dFdx(uv()).mul(vec2(wide, high))), 0.01)).sub(0.35).max(0)),
        at: v3(vec3(x, y, -1).mul(there.ahead)),
        far: f(there.ahead.mul(sqrt(x.mul(x).add(1)))),
        dir: v3(normalize(vec3(x, y, -1))),
        third: there.third,
      };
    },
  };
}

/** Light as the pictures keep it: the root of its share of the brightest they can tell. */
export const unrooted = (v: V3, most: number): V3 => v3(v.mul(v).mul(most));

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));

/** What would be brighter than white is held back as a whole: it gets bright, but it keeps its colour. */
export function heldBack(color: V3, from = 0.64, room = 0.34): V3 {
  const most = f(max(max(color.r, color.g), color.b).max(1e-4));
  const less = f(exp(most.sub(from).max(0).div(-room * 1.12)).oneMinus().mul(room).add(from));
  return v3(color.mul(mix(float(1), less.div(most), smoothstep(from - 0.02, from + 0.02, most))));
}
