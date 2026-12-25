import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  SRGBColorSpace,
  TextureLoader,
  type Node,
  type Texture,
} from 'three/webgpu';
import { cameraPosition, normalize, positionGeometry, sign, texture, uv, varying, vec3 } from 'three/tsl';
import type { EnvironmentContext } from '../../../sdk/types';
import { disposeKinds, modelCopies, modelKinds, type CopiesOptions, type CopyPlace, type CopySurface, type ModelKind } from './modelCopies';

/**
 * Real conifers for a landscape (SDK 1.11): nine firs, a spruce and a larch, each as a near model,
 * a lighter one, and a flat picture for the thousands that stand far away. The picture carries the
 * way the needles face as well as their colour, so one light falls on the whole wood.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;
const cast = <T>(node: unknown): T => node as T;

const FIRS = '/content/shared/creatures/mountain-firs.glb';
const CARDS = '/content/shared/textures/tree-cards';

interface TreeSource {
  /** Which cell of the pictures shows it, and what the cell measures in heights of the tree. */
  readonly card: number;
  readonly wide: number;
  readonly tall: number;
  /** Its height in metres, for a wood in which each kind has its own. */
  readonly height: number;
  /** Where its near and its lighter model stand in the pack (x, z). */
  readonly near: readonly [number, number];
  readonly mid: readonly [number, number];
}

/** The kinds that have all three forms (sizes of the cells: scripts/bake_tree_cards.py). */
export const TREES = {
  'fir-tall': { card: 0, wide: 0.647, tall: 1.294, height: 9.3, near: [0, -10], mid: [0, -20] },
  'fir-bent': { card: 1, wide: 0.577, tall: 1.154, height: 9.2, near: [6, -10], mid: [6, -20] },
  'fir-broken': { card: 2, wide: 0.628, tall: 1.257, height: 8.1, near: [12, -10], mid: [12, -20] },
  'fir-full': { card: 3, wide: 0.708, tall: 1.416, height: 6.6, near: [27, -10], mid: [27, -20] },
  'fir-young': { card: 4, wide: 0.754, tall: 1.508, height: 4.4, near: [18, -10], mid: [18, -20] },
  'fir-small': { card: 5, wide: 0.747, tall: 1.494, height: 4.2, near: [22, -10], mid: [22, -20] },
} as const satisfies Record<string, TreeSource>;
export type TreeName = keyof typeof TREES;

/** Kinds that are drawn far away only. */
export const FAR_TREES = {
  spruce: { card: 6, wide: 0.547, tall: 1.094, height: 16.6 },
  larch: { card: 7, wide: 0.64, tall: 1.28, height: 17.3 },
} as const;
const CELLS = 8;

/** Every foot in the pack, so that each branch goes to the tree it belongs to. */
const FEET: readonly (readonly [number, number])[] = [0, 6, 12, 18, 22, 27, 31, 33, 35].flatMap((x) => [[x, -10], [x, -20]] as const);

/** A flat tree, one unit tall, as a kind of `modelCopies`. */
function cardKind(card: { card: number; wide: number; tall: number }, source: MeshBasicMaterial): ModelKind {
  const g = new BufferGeometry();
  const [w, t] = [card.wide / 2, card.tall];
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-w, 0, 0, w, 0, 0, w, t, 0, -w, t, 0), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), 3));
  g.setAttribute('shape', new BufferAttribute(Float32Array.of(0, 1, 0, 1, t, 1, t, 1), 2));
  // Half a point in from the cell's edges, where its neighbours begin.
  const [u0, u1] = [(card.card + 0.004) / CELLS, (card.card + 0.996) / CELLS];
  g.setAttribute('uv', new BufferAttribute(Float32Array.of(u0, 0.002, u1, 0.002, u1, 0.998, u0, 0.998), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return { parts: [{ geometry: g, source }], height: t, radius: w, triangles: 2 };
}

export interface TreeKinds {
  readonly names: readonly (TreeName | keyof typeof FAR_TREES)[];
  /** One kind for each name (empty ones for trees that only exist far away). */
  readonly near: readonly ModelKind[];
  readonly mid: readonly ModelKind[];
  readonly far: readonly ModelKind[];
  /** Height in metres, by name. */
  readonly heights: readonly number[];
  /** Where a corner of a flat tree is: upright on its foot, turned to whoever looks. `flip` below 0 mirrors it; `slim` makes it narrower. */
  card(foot: V3, size: F, flip: F, slim?: number): V3;
  /** The way its needles face at a point (world, unit). */
  facing(foot: V3, flip: F): V3;
  dispose(): void;
}

async function picture(ctx: EnvironmentContext, path: string, color: boolean): Promise<Texture | null> {
  const url = ctx.assets.url(path);
  if (!url) return null;
  const t = await new TextureLoader().loadAsync(url);
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

const NONE: ModelKind = { parts: [], height: 0, radius: 0, triangles: 0 };

/** Loads the wanted trees in all their forms. */
export async function treeKinds(ctx: EnvironmentContext, names: readonly (TreeName | keyof typeof FAR_TREES)[]): Promise<TreeKinds> {
  const [pack, map, normals] = await Promise.all([ctx.assets.loadGLTF(FIRS), picture(ctx, `${CARDS}.webp`, true), picture(ctx, `${CARDS}-normal.webp`, false)]);
  const all = modelKinds(pack.scene, { feet: FEET });
  const at = (place: readonly [number, number]): ModelKind => all[FEET.findIndex(([x, z]) => x === place[0] && z === place[1])] ?? NONE;
  const paper = new MeshBasicMaterial({ map, alphaTest: 0.4, side: DoubleSide });
  paper.name = 'tree-cards';
  const known = (name: string): TreeSource | null => (name in TREES ? TREES[name as TreeName] : null);
  const cards = names.map((name) => cardKind(known(name) ?? FAR_TREES[name as keyof typeof FAR_TREES], paper));
  const right = (foot: V3): V3 => {
    const to = cameraPosition.sub(foot);
    return cast<V3>(normalize(vec3(to.z, 0, to.x.negate())));
  };
  return {
    names,
    near: names.map((name) => (known(name) ? at(known(name)!.near) : NONE)),
    mid: names.map((name) => (known(name) ? at(known(name)!.mid) : NONE)),
    far: cards,
    heights: names.map((name) => (known(name) ?? FAR_TREES[name as keyof typeof FAR_TREES]).height),
    card(foot, size, flip, slim = 1) {
      const p = cast<V3>(positionGeometry);
      return cast<V3>(foot.add(right(foot).mul(p.x.mul(sign(flip)).mul(size).mul(slim))).add(vec3(0, p.y.mul(size), 0)));
    },
    facing(foot, flip) {
      if (!normals) return cast<V3>(vec3(0, 1, 0));
      const across = varying(right(foot));
      const n = texture(normals, uv()).xyz.mul(2).sub(1);
      const towards = vec3(across.z.negate(), 0, across.x);
      return cast<V3>(normalize(across.mul(n.x.mul(sign(flip))).add(vec3(0, n.y, 0)).add(towards.mul(n.z))));
    },
    dispose() {
      disposeKinds([...all, ...cards]);
      paper.dispose();
      map?.dispose();
      normals?.dispose();
      ctx.assets.release(FIRS);
    },
  };
}

/** One tree of a wood: its foot, its height (units) and which of the kinds it is. */
export interface TreePlace extends CopyPlace {
  readonly kind: number;
}

export interface WoodOptions extends Omit<CopiesOptions, 'position'> {
  /** Up to where a tree is the near model, and the lighter one (units from the viewer's place). */
  readonly near?: number;
  readonly mid?: number;
  /** Where the viewer stands (default the origin). */
  readonly from?: readonly [number, number];
}

export interface Wood {
  readonly object: Group;
  readonly count: number;
  readonly triangles: number;
  setPresence(presence: number): void;
  dispose(): void;
}

/** Stands a wood: near trees as models, the far ones as pictures that turn to the viewer. */
export function wood(trees: TreeKinds, places: readonly TreePlace[], options: WoodOptions = {}): Wood {
  const { near = 60, mid = 170, from = [0, 0], light, paint, air, ...rest } = options;
  const far = (p: TreePlace): number => Math.hypot(p.x - from[0], p.z - from[1]);
  const sorted = [...places].sort((a, b) => far(a) - far(b));
  const flat = (p: TreePlace): boolean => far(p) >= mid || trees.near[p.kind]!.parts.length === 0;
  const pick = (kinds: readonly ModelKind[], when: (p: TreePlace) => boolean) => kinds.map((kind, k) => ({ kind, places: sorted.filter((p) => p.kind === k && when(p)) }));
  const models = modelCopies([...pick(trees.near, (p) => !flat(p) && far(p) < near), ...pick(trees.mid, (p) => !flat(p) && far(p) >= near)], { ...rest, light, paint, air, twoSided: true, fuller: rest.fuller ?? [40, 160] });
  const turned = (c: CopySurface): CopySurface => ({ ...c, normal: trees.facing(c.foot, cast<F>(c.chance.sub(0.5))) });
  const cards = modelCopies(
    pick(trees.far, flat),
    {
      ...rest,
      position: (c) => trees.card(c.foot, c.scale, cast<F>(c.chance.sub(0.5))),
      light: light && ((c) => light(turned(c))),
      paint: paint && ((c) => paint(turned(c))),
      air: air && ((c, lit) => air(turned(c), lit)),
      cutout: rest.cutout ?? 0.4,
      fuller: rest.fuller ?? [200, 900],
      name: `${rest.name ?? 'wood'}:far`,
    },
  );
  const group = new Group();
  group.name = rest.name ?? 'wood';
  group.add(models.object, cards.object);
  return {
    object: group,
    count: models.count + cards.count,
    triangles: models.triangles + cards.triangles,
    setPresence(v) {
      models.setPresence(v);
      cards.setPresence(v);
    },
    dispose() {
      models.dispose();
      cards.dispose();
    },
  };
}
