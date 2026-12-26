import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, NormalBlending, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import { attribute, float, mix, mrt, normalize, positionGeometry, positionWorld, sin, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { f, meadowLit, meadowOf, releaseMeadow, sideOf, tick, toEye, v2, v3, v4 } from './air';
import { CM, EYE, LIGHT_AT } from './place';
import cells from './meadow.json';

const schema = z.object({
  /** Plants far off and half way (at the high setting). */
  far: z.number().int().min(0).max(400).default(96),
  mid: z.number().int().min(0).max(200).default(44),
  calm: z.number().min(0).max(1).default(0.5),
  /** How far the wind bends them. */
  wind: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

export type Cell = keyof typeof cells;
const DEG = Math.PI / 180;

/** A plant of the meadow: a picture that stands `away` units off, its top so many degrees over level. */
export interface Stem {
  readonly cell: Cell;
  readonly at: number;
  readonly away: number;
  readonly top: number;
  /** Times its own size; below 0: mirrored. */
  readonly size: number;
  /** Degrees it leans to the right. */
  readonly lean: number;
  readonly chance: number;
}

const KINDS = ['foxtail', 'foxtail-straight', 'plume', 'plume-narrow', 'kitsune', 'quaking', 'foxtail-leaves', 'blade', 'thistle', 'thistle-side'] as const;

/** Those a little behind the web, placed one by one: they stand at its sides and leave the light and the board free. */
export const NEAR: readonly Stem[] = [
  { cell: 'foxtail:near', at: 36, away: 50, top: 14, size: 1.15, lean: 3, chance: 0.1 },
  { cell: 'foxtail-leaves:near', at: 41, away: 56, top: 6, size: 1.05, lean: -4, chance: 0.35 },
  { cell: 'foxtail-straight:near', at: 27.5, away: 58, top: -3.5, size: 1, lean: 4, chance: 0.6 },
  { cell: 'kitsune:near', at: -38, away: 54, top: 10, size: 1.05, lean: -3, chance: 0.8 },
  { cell: 'plume:near', at: -31.5, away: 60, top: -1, size: 1, lean: 5, chance: 0.45 },
  { cell: 'quaking:near', at: 13.6, away: 60, top: -7, size: 1.1, lean: -3, chance: 0.25 },
  { cell: 'foxtail:near', at: -14.5, away: 58, top: -7.5, size: -0.95, lean: 2, chance: 0.7 },
];
/** Blades close before the lens, in the lower corners: dark, wide strokes. */
export const FRONT: readonly Stem[] = [
  { cell: 'blade:mid', at: -40, away: 15.5, top: -5, size: 0.82, lean: 12, chance: 0.2 },
  { cell: 'foxtail-leaves:mid', at: 44, away: 15, top: -9, size: 0.7, lean: -6, chance: 0.5 },
];

export function stemsOf(far: number, mid: number): { readonly far: Stem[]; readonly mid: Stem[] } {
  const rnd = seeded(29);
  const sow = (count: number, of: 'far' | 'mid', from: number, to: number, low: number, high: number): Stem[] =>
    Array.from({ length: count }, () => {
      const at = -48 + 96 * rnd();
      const away = from + (to - from) * rnd();
      // Low behind the board and before the light, higher at the sides.
      const open = Math.min(1, Math.max(0, (Math.abs(at) - 6) / 24)) * (1 - 0.8 * Math.exp(-(((at - LIGHT_AT.at) / 6.5) ** 2)));
      const kind = KINDS[Math.floor(rnd() * KINDS.length)]!;
      const thistle = kind.startsWith('thistle');
      return { cell: `${kind}:${of}` as Cell, at, away, top: low + (high - low) * open * rnd() ** 0.8 - 3 * rnd(), size: (0.85 + 0.55 * rnd()) * (thistle ? 1.25 : 1) * (rnd() < 0.5 ? -1 : 1), lean: (rnd() - 0.5) * 16, chance: rnd() };
    }).sort((a, b) => b.away - a.away);
  return { far: sow(far, 'far', 105, 190, -4, 9), mid: sow(mid, 'mid', 64, 98, -9, 12) };
}

function pictures(stems: readonly Stem[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const [foot, cell, size] = [new Float32Array(stems.length * 4), new Float32Array(stems.length * 4), new Float32Array(stems.length * 4)];
  stems.forEach((s, i) => {
    const c = cells[s.cell];
    const scale = CM * Math.abs(s.size);
    const [x, z1] = [Math.sin(s.at * DEG) * s.away, Math.cos(s.at * DEG) * s.away];
    const top = EYE.y + Math.tan(s.top * DEG) * s.away;
    foot.set([EYE.x + x, top - c.up * scale, EYE.z - z1, s.chance], i * 4);
    cell.set([c.x, 1 - c.y - c.high, c.wide, c.high], i * 4);
    size.set([c.across * scale * Math.sign(s.size), c.up * scale, Math.tan(s.lean * DEG), 0], i * 4);
  });
  g.setAttribute('stemFoot', new InstancedBufferAttribute(foot, 4));
  g.setAttribute('stemCell', new InstancedBufferAttribute(cell, 4));
  g.setAttribute('stemSize', new InstancedBufferAttribute(size, 4));
  g.instanceCount = stems.length;
  return g;
}

/** The meadow behind the web and close before the lens: scans of real plants, as a lens draws them that is not focused on them. */
export const meadowLayer: ComponentFactory<Params> = {
  type: 'webMeadow',
  version: 1,
  description: 'Foxtail, silver grass, quaking grass and thistles out of focus, rank behind rank, bending in the wind.',
  schema,
  async create(ctx, p) {
    const g = meadowOf(ctx);
    const group = new Group();
    group.name = 'meadow';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const bend = floatUniform(1);
    const loader = new TextureLoader();
    const load = async (file: string, color: boolean): Promise<Texture> => {
      const url = ctx.assets.url(file);
      if (!url) throw new Error(`${file} is missing`);
      const map = await loader.loadAsync(url);
      map.colorSpace = color ? SRGBColorSpace : NoColorSpace;
      map.minFilter = LinearMipmapLinearFilter;
      return map;
    };
    const [paint, facing] = await Promise.all([load('textures/meadow.webp', true), load('textures/meadow-facing.webp', false)]);

    const foot = v4(attribute<'vec4'>('stemFoot', 'vec4'));
    const cell = v4(attribute<'vec4'>('stemCell', 'vec4'));
    const size = v4(attribute<'vec4'>('stemSize', 'vec4'));
    const to = v3(toEye(v3(foot.xyz)).mul(vec3(1, 0, 1)));
    const out = v3(normalize(to));
    const across = v3(vec3(out.z, 0, out.x.negate()));
    const high = f(positionGeometry.y);
    const own = f(foot.w.mul(6.28));
    const t = f(g.clock);
    // Every plant sways about its foot, in its own time.
    const sway = f(sin(t.mul(foot.w.mul(0.5).add(0.62)).add(own)).mul(0.6).add(sin(t.mul(1.63).add(own.mul(2.3))).mul(0.25)).add(0.25).mul(high.mul(high)).mul(size.y.mul(0.016 * p.wind * (g.reduced ? 0.3 : 1))).mul(bend));
    const material = new MeshBasicNodeMaterial();
    material.name = 'web-meadow';
    material.positionNode = foot.xyz.add(across.mul(positionGeometry.x.mul(size.x).add(high.mul(size.y).mul(size.z)).add(sway))).add(vec3(0, high.mul(size.y), 0));
    const uv = varying(v2(vec2(cell.x.add(positionGeometry.x.add(0.5).mul(cell.z)), cell.y.add(high.mul(cell.w)))));
    const picture = v4(texture(paint, uv));
    const n = v3(v4(texture(facing, uv)).xyz.mul(2).sub(1));
    const right = varying(v3(across.mul(size.x.sign())));
    const front = varying(out);
    const normal = v3(normalize(right.mul(n.x).add(vec3(0, n.y, 0)).add(front.mul(n.z))));
    const at = v3(positionWorld);
    const dir = v3(normalize(toEye(at)).negate());
    const lit = meadowLit(g, { albedo: v3(picture.rgb), normal, at, through: 0.9, soft: 0.4 });
    const shown = v3(asShown(v3(lit.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.08));
    const cover = f(picture.a.mul(presence));
    material.colorNode = vec4(shown, cover);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, cover) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = NormalBlending;
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    const few = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const stems = stemsOf(Math.round(p.far * few), Math.round(p.mid * few));
    const ranks: Mesh[] = ([['far', stems.far, -60], ['mid', stems.mid, -52], ['near', NEAR, -42], ['front', FRONT, -6]] as const).map(([name, of, order]) => {
      const mesh = new Mesh(pictures(of), material);
      mesh.name = `meadow:${name}`;
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    });

    return {
      object: group,
      reactive: { brightness, bend },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        for (const mesh of ranks) mesh.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of ranks) mesh.geometry.dispose();
        material.dispose();
        paint.dispose();
        facing.dispose();
        releaseMeadow(ctx);
      },
    };
  },
};
