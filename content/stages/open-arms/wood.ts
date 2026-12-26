import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cross, dot, float, max, mix, mrt, normalize, positionGeometry, sin, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, clearFrontMotion, floatUniform, frameUniforms, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4 } from './air';
import { GOLD } from './city';
import { burstLight, calmNode, clearAir, distant } from './nodes';
import { picture } from './pictures';
import { EYE, STATUE, seen } from './place';
import list from './summit.json';

const schema = z.object({
  light: z.number().min(0).default(1),
  /** How far the crowns bend in the wind (parts of their height). */
  sway: z.number().min(0).default(0.012),
});
type Params = z.infer<typeof schema>;

/** The pictures of `textures/wood.webp`, side by side: how wide one is in heights of its tree, and how much of that lies under the foot (printed by `scripts/build-corcovado.ts trees`). */
export const CELLS: readonly (readonly [size: number, below: number])[] = [[1.7747, 0.0577], [1.6674, 0.0563], [1.7501, 0.0224], [1.3048, 0.0254], [1.1883, 0.0417], [0.9951, 0.0405], [2.0168, 0.0155]];

/** The trees round the terrace, the farthest first: eight numbers each, as `summit.json` has them. */
export function treesOf(numbers: readonly number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 7 < numbers.length; i += 8) out.push(numbers.slice(i, i + 8));
  return out.sort((a, b) => a[2]! ** 2 + a[0]! ** 2 < b[2]! ** 2 + b[0]! ** 2 ? 1 : -1);
}

/** The wood on the flanks of Corcovado: real trees of these latitudes as pictures that take the light of the hour. One draw call. */
export const woodLayer: ComponentFactory<Params> = {
  type: 'rioWood',
  version: 1,
  description: 'The wood round the terrace of Corcovado: orchid trees, figs, palms, a flame tree in blossom.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const [paint, facing] = await Promise.all([picture(ctx, 'wood', { color: true, fine: 4 }), picture(ctx, 'wood-facing', { fine: 4 })]);
    const own = { light: floatUniform(p.light), sway: floatUniform(p.sway), presence: floatUniform(1) };
    const trees = treesOf(list.trees);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const [place, look, own2] = [new Float32Array(trees.length * 4), new Float32Array(trees.length * 4), new Float32Array(trees.length * 4)];
    trees.forEach((t, i) => {
      const [size, below] = CELLS[t[4]!] ?? [1, 0];
      place.set([t[0]!, t[1]!, t[2]!, t[3]!], i * 4);
      look.set([t[4]!, t[5]! > 0 ? -1 : 1, size, below], i * 4);
      own2.set([(i * 0.6180339) % 1, t[6]!, t[7]!, 0], i * 4);
    });
    geometry.setAttribute('treeAt', new InstancedBufferAttribute(place, 4));
    geometry.setAttribute('treeLook', new InstancedBufferAttribute(look, 4));
    geometry.setAttribute('treeOwn', new InstancedBufferAttribute(own2, 4));
    geometry.instanceCount = trees.length;

    const time = f(frameUniforms.time);
    const base = v4(attribute<'vec4'>('treeAt', 'vec4'));
    const its = v4(attribute<'vec4'>('treeLook', 'vec4'));
    const mine = v4(attribute<'vec4'>('treeOwn', 'vec4'));
    const foot = v3(base.xyz);
    // Its picture stands square to the eye, as it was drawn.
    const look3 = v3(normalize(foot));
    const right = v3(normalize(cross(look3, vec3(0, 1, 0))));
    const over = v3(cross(right, look3));
    const [across, up] = [f(positionGeometry.x), f(positionGeometry.y)];
    const calm = ctx.quality.reducedMotion ? 0.35 : 1;
    const gust = f(sin(time.mul(mine.x.mul(0.5).add(0.6)).add(mine.x.mul(41))).add(clearFrontMotion(v3(foot.add(vec3(...EYE)))).mul(3)));
    const bend = f(gust.mul(up.mul(up)).mul(calm).mul(own.sway));
    const P = v3(foot.add(right.mul(across.mul(its.y).mul(its.z).add(bend).mul(base.w))).add(over.mul(up.mul(its.z).sub(its.w).mul(base.w))));

    const m = new MeshBasicNodeMaterial();
    m.name = 'wood';
    m.positionNode = v3(P.add(vec3(...EYE)));
    const kinds = CELLS.length || 1;
    const q = v2(varying(vec2(its.x.add(across.mul(0.996).add(0.5)).div(kinds), up.oneMinus())));
    const px = v4(texture(paint, q));
    const face = v3(v4(texture(facing, q)).xyz);
    const [nx, ny] = [f(face.x.mul(2).sub(1).mul(varying(its.y))), f(face.y.mul(2).sub(1))];
    const nz = f(sqrt(nx.mul(nx).add(ny.mul(ny)).oneMinus().max(0.02)));
    const n = v3(normalize(v3(varying(right)).mul(nx).add(v3(varying(over)).mul(ny)).sub(v3(varying(look3)).mul(nz))));
    const leaf = f(face.z);
    const [chance, flood, lamp] = [f(varying(mine.x)), f(varying(mine.y)), f(varying(mine.z))];
    const at = v3(varying(P));
    const dir = v3(normalize(at));

    // No two crowns of quite the same green, and all of them as deep a green as the wood on the hills behind: the leaves of the models are yellower.
    const bright = f(dot(px.rgb, vec3(0.2126, 0.7152, 0.0722)));
    // The red blossoms of the flame tree stay red.
    const blossom = f(smoothstep(1.2, 1.7, px.r.div(px.g.max(0.002))));
    const deepened = v3(mix(px.rgb, vec3(0.62, 1.06, 0.5).mul(bright), blossom.oneMinus().mul(0.72)));
    const green = v3(deepened.mul(mix(vec3(0.76, 0.92, 0.9), vec3(1.12, 1, 0.8), chance)).mul(chance.mul(5.3).fract().mul(0.35).add(0.78)));
    const albedo = v3(mix(vec3(0.1, 0.088, 0.075), green, leaf));
    // Deep inside and low down a crown is dark.
    const deep = f(varying(smoothstep(0.1, 0.8, up)).mul(0.62).add(0.38));
    const towards = (to: readonly [number, number, number]): ReturnType<typeof v3> => v3(normalize(vec3(...to).sub(at)));
    const statue = seen(STATUE.east, STATUE.north, STATUE.floor + 20);
    const wrap = (k: ReturnType<typeof f>): ReturnType<typeof f> => f(k.add(0.35).div(1.35).max(0));
    const sun = f(u.amount.sun);
    const risen = f(smoothstep(chance.mul(3), chance.mul(3).add(3.5), sun));
    const through = f(leaf.mul(max(dot(n, u.sun).negate(), 0)).mul(0.35));
    const lit = v3(
      v3(c.key).mul(wrap(f(dot(n, u.sun))).add(through).mul(risen))
        .add(v3(c.fill).mul(n.y.mul(0.45).add(0.6)))
        .add(vec3(...GOLD).mul(lamp.mul(u.amount.lamps).mul(wrap(f(dot(n, towards([statue[0], statue[1] - 14, statue[2]])))).add(0.25)).mul(1.6)))
        .add(vec3(1, 0.94, 0.84).mul(flood.mul(u.amount.floods).mul(wrap(f(dot(n, towards(statue))))).mul(2.2)))
        .mul(deep)
        .add(burstLight(air, at, n)),
    );
    const color = distant(air, v3(albedo.mul(lit)), dir, clearAir(air, f(at.length()), f(float(690))));
    const cover = f(px.a.mul(own.presence));
    m.colorNode = vec4(asShown(v3(color.mul(own.light).mul(calmNode(air, dir))), 1.05), cover);
    m.mrtNode = mrt({ emissive: vec4(float(0), 0, 0, cover) });
    m.transparent = true;
    m.depthWrite = false;
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    const mesh = new Mesh(geometry, m);
    mesh.name = 'wood';
    // Over city and sky, before anything that glows near by.
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return {
      object: mesh,
      reactive: { light: own.light, sway: own.sway },
      setPresence(v) {
        own.presence.value = v;
        mesh.visible = v > 1e-3;
      },
      dispose() {
        geometry.dispose();
        m.dispose();
        paint.dispose();
        facing.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
