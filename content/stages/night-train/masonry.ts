import { Group, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import { cameraPosition, cos, exp, float, floor, fract, max, mix, normalize, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { disposeKinds, environmentUniforms, modelCopies, modelKinds, type CopyNodes, type EnvironmentContext } from '@prismfall/sdk';
import { asMeant, asShown, as, type F, type Line, type V3 } from './shared';

/**
 * The tunnel's wall for whoever has things drawn as 3D models: dressed granite (a photographed
 * wall, Poly Haven "Japanese Stone Wall", CC0) between ribs of larger stones, refuges in the dark
 * between two lamps, two cables, and real lamps on it.
 */
const KIT = '/content/shared/creatures/night-trackside.glb';
const KIT_LAMP = { x: 10, glass: 1.96 } as const;
/** Units that the picture of the wall covers: a whole share of the period. */
const TILE = 8;
/** Ribs of the lining from one lamp to the next. */
const RIBS = 3;

export interface MasonryLook {
  /** From one lamp to the next, how many there are, and how far away the wall is. */
  readonly gap: number;
  readonly count: number;
  readonly wall: number;
  readonly lampY: number;
  readonly lamp: V3;
  readonly lampLight: number;
  readonly windowLight: number;
  /** Where the masonry stands along the line: 0 .. the period, at the middle of the picture. */
  readonly offset: number;
  /** How bright the lamps may be, and the light of our own windows on the wall. */
  readonly level: F;
  panes(wx: F, wy: F): F;
  /** The wall's share at a place of the picture. */
  wallAt(px: F, py: F): F;
}

async function picture(ctx: EnvironmentContext, src: string, color: boolean): Promise<Texture | null> {
  const url = ctx.assets.url(src);
  if (!url) return null;
  const t = await new TextureLoader().loadAsync(url);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

export async function masonry(ctx: EnvironmentContext, line: Line, p: MasonryLook): Promise<{ group: Group; color(px: F, py: F, outside: V3): V3; setPresence(v: number): void; dispose(): void }> {
  const { u } = line;
  const [stones, bumps] = await Promise.all([picture(ctx, 'textures/tunnel_diff.webp', true), picture(ctx, 'textures/tunnel_nor.webp', false)]);

  const color = (px: F, py: F, outside: V3): V3 => {
    const wx = as<F>(px.mul(p.wall));
    const wy = as<F>(py.mul(p.wall));
    const along = as<F>(wx.add(u.along).sub(p.offset));
    // What runs past draws out along the line, as far as it moves in a hundredth of a second.
    const blur = u.speed.mul(1 / 100);
    const taps = [-0.36, 0, 0.36];
    const read = (map: Texture | null, otherwise: V3): V3 =>
      map ? as<V3>(taps.reduce<V3>((sum, k) => as<V3>(sum.add(texture(map, vec2(along.add(blur.mul(k)).div(TILE), wy.div(TILE))).rgb)), as<V3>(vec3(0, 0, 0))).div(taps.length)) : otherwise;
    const stone = read(stones, as<V3>(vec3(0.3, 0.3, 0.3)));
    const bump = read(bumps, as<V3>(vec3(0.5, 0.5, 1))).mul(2).sub(1);

    // Ribs of larger stones stand out of it.
    const ribGap = p.gap / RIBS;
    const across = fract(along.div(ribGap)).sub(0.5).mul(ribGap);
    const off = across.abs();
    const rib = smoothstep(0.8, 0.72, off);
    const side = as<F>(across.sign()).mul(smoothstep(0.62, 0.76, off)).mul(smoothstep(0.95, 0.8, off));
    const joint = smoothstep(0.05, 0.015, fract(wy.div(1.9).add(floor(along.div(ribGap)).mul(0.37))).sub(0.5).abs()).mul(rib);
    // A refuge in the wall, halfway between two lamps: a niche with a round head, as deep as a man.
    const nx = fract(along.div(p.gap)).sub(0.5).mul(p.gap).add(p.gap / RIBS / 2);
    const foot = -13.5;
    const head = as<F>(max(wy.sub(foot + 4.6), 0));
    const arch = nx.mul(nx).add(head.mul(head)).sqrt().sub(1.7);
    const niche = smoothstep(0.06, -0.06, arch).mul(step(foot, wy));
    const lintel = smoothstep(0.75, 0.68, arch).mul(smoothstep(-0.02, 0.05, arch)).mul(step(foot, wy));

    const n = as<V3>(normalize(vec3(bump.x.mul(1.2).add(side.mul(1.5)), bump.y.mul(1.2), max(bump.z, 0.2))));
    // The two lamps nearest to a place light it.
    const near = fract(along.div(p.gap).add(0.5)).sub(0.5).mul(p.gap);
    const other = near.sub(as<F>(near.sign()).mul(p.gap));
    const from = (dx: F): F => {
      const to = vec3(dx.negate(), float(p.lampY).sub(wy), 2.1);
      const far = to.dot(to);
      return as<F>(max(n.dot(normalize(to)), 0).mul(14).div(far.add(5)));
    };
    const lit = from(as<F>(near)).add(from(as<F>(other))).mul(p.level).mul(p.lampLight);
    const ours = p.panes(wx, wy).mul(max(n.z, 0)).mul(p.windowLight).mul(environmentUniforms.music.body.mul(0.25).add(0.9)).mul(0.55);
    const light = p.lamp.mul(lit.add(ours)).add(vec3(0.012, 0.015, 0.026)).add(outside.mul(max(n.dot(vec3(-0.5, 0.35, 0.8)), 0)));
    const own = stone.mul(0.9).mul(mix(float(1), float(1.35), max(rib, lintel))).mul(float(1).sub(joint.mul(0.65)));
    // Two cables from bracket to bracket: dark, with a line of light along the top.
    const t = as<F>(fract(along.div(p.gap)).sub(0.5).abs().mul(2)).mul(2).sub(1);
    const hang = float(1).sub(t.mul(t)).mul(0.95);
    const cable = (drop: number): F => as<F>(wy.sub(float(p.lampY - drop).sub(hang)));
    const wires = [cable(2.3), cable(2.85)].map((d) => ({ dark: smoothstep(0.1, 0.06, d.abs()), top: smoothstep(0.05, 0.02, d.sub(0.045).abs()) }));
    const covered = max(wires[0]!.dark, wires[1]!.dark);
    const shine = max(wires[0]!.top, wires[1]!.top);
    let wall = as<V3>(own.mul(light).mul(mix(float(1), float(0.12), niche)));
    wall = as<V3>(mix(wall, light.mul(shine.mul(0.35).add(0.02)), covered));
    return as<V3>(wall.mul(0.92));
  };

  // ---- The lamps: real ones, drawn just before the plane on which the wall is drawn.
  const gltf = await ctx.assets.loadGLTF(KIT);
  const kind = (include: string) => modelKinds(gltf.scene, { include, unit: 'metre', origin: 'keep' })[0]!;
  const kinds = [kind('^Lamp$|Oil_Lamp'), kind('^LampGlass|^Glass$')];
  const places = Array.from({ length: p.count }, (_, k) => ({ x: k, y: 0, z: 0, scale: 1.7, chance: 0 }));
  const stretch = 1 / (p.gap * p.count);
  const position = (c: CopyNodes): V3 => {
    const middle = c.foot.x.add(0.5).div(p.count).sub(u.along.mul(stretch)).fract().sub(0.5).div(stretch);
    const there = step(0.5, p.wallAt(as<F>(middle.div(p.wall)), as<F>(float(p.lampY / p.wall))));
    const body = c.home.sub(c.foot).sub(vec3(KIT_LAMP.x, KIT_LAMP.glass, 0).mul(c.scale));
    const at = vec3(middle, p.lampY, -p.wall + 0.9).add(body.mul(there));
    // Nearer and smaller by the same share: it looks the same, and lies in front of all the land.
    return as<V3>(cameraPosition.add(at.mul(cameraPosition.z.add(0.62).div(p.wall))));
  };
  const flame = exp(sin(u.miles.mul(0.9)).mul(0.04));
  const lamps = modelCopies([{ kind: kinds[0]!, places }], { position, light: (c) => asMeant(asShown(line, as<V3>(c.albedo.mul(p.lamp).mul(c.normal.y.mul(-0.12).add(c.normal.z.mul(0.1)).add(0.2)).mul(p.level)))), name: 'night-train:tunnel:lamps' });
  const glasses = modelCopies([{ kind: kinds[1]!, places }], { position, light: (c) => asMeant(asShown(line, as<V3>(p.lamp.mul(cos(c.normal.x.mul(1.4)).mul(1.25)).mul(p.level).mul(flame)))), name: 'night-train:tunnel:glass' });
  const group = new Group();
  group.add(lamps.object, glasses.object);
  return {
    group,
    color,
    setPresence(v) {
      lamps.setPresence(v);
      glasses.setPresence(v);
    },
    dispose() {
      lamps.dispose();
      glasses.dispose();
      disposeKinds(kinds);
      stones?.dispose();
      bumps?.dispose();
      ctx.assets.release(KIT);
    },
  };
}
