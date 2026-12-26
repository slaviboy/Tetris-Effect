import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending } from 'three/webgpu';
import { attribute, float, mix, mrt, normalize, positionGeometry, positionWorld, sqrt, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, releaseWood, seenAt, tick, v2, v3, v4, woodLit, woodOf } from './air';
import { picture } from './pictures';
import { BACK, EYE, FLOOR, ROUND, SCALE, TRUNKS, groundAt, offRound, type Spot } from './place';

const schema = z.object({
  /** Trees of the wood behind the near ones (at the high setting). */
  count: z.number().int().min(0).max(600).default(150),
  calm: z.number().min(0).max(1).default(0.45),
});
type Params = z.infer<typeof schema>;

/** The picture of the oaks (`scripts/build-wilderness.ts far`): cells side by side, points a metre, metres of it under the ground. */
export const OAKS = { cells: 4, wide: 704, high: 1024, scale: 66, below: 0.4 } as const;

export interface FarTree extends Spot {
  /** Which of the four oaks; the last one has turned red. */
  readonly kind: number;
  /** Times its own height; below 0: mirrored. */
  readonly size: number;
  readonly chance: number;
}

const DEG = 180 / Math.PI;
/** The wood behind the near trunks, the furthest first. */
export function treesOf(count: number): FarTree[] {
  const rnd = seeded(29);
  const out: FarTree[] = [];
  const near: Spot[] = TRUNKS.filter((t) => t.ahead > 14).map((t) => ({ x: t.x, ahead: t.ahead }));
  for (let tries = 0; out.length < count && tries < count * 80; tries++) {
    const at = (rnd() - 0.5) * 112;
    const away = 21 + 62 * rnd() ** 0.9;
    const p = { x: Math.sin(at / DEG) * away, ahead: Math.cos(at / DEG) * away };
    if (offRound(ROUND, p) < 5 || offRound(BACK, p) < 1.6) continue;
    // Behind the glade the wood stays open: there the light comes in.
    if (at > 14 && at < 50 && away < 44 && rnd() < 0.6) continue;
    // And where the bear goes nothing stands before the mist.
    if (at > -23 && at < -9 && away < 32) continue;
    const apart = 2.4 + away * 0.035;
    if (near.some((n) => Math.hypot(n.x - p.x, n.ahead - p.ahead) < apart)) continue;
    near.push(p);
    // One in nine has begun to turn; one of them stands behind the glade.
    out.push({ ...p, kind: rnd() < 0.12 ? 3 : Math.floor(rnd() * 3), size: (0.92 + 0.4 * rnd()) * (rnd() < 0.5 ? -1 : 1), chance: rnd() });
  }
  return out.sort((a, b) => Math.hypot(b.x, b.ahead) - Math.hypot(a.x, a.ahead));
}

/** The wood behind: forest oaks whose crowns meet over the mist, as pictures of whole trees. */
export const behindLayer: ComponentFactory<Params> = {
  type: 'wildBehind',
  version: 1,
  description: 'The wood behind the near trunks: tall oaks that fade away into the mist.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const [paint, facing] = await Promise.all([picture(ctx, 'far-oaks', { color: true, turned: true }), picture(ctx, 'far-oaks-facing', { turned: true })]);
    const low = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const trees = treesOf(Math.round(p.count * low));

    const shape = new InstancedBufferGeometry();
    shape.setAttribute('position', new BufferAttribute(Float32Array.of(-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    const [foot, look] = [new Float32Array(trees.length * 4), new Float32Array(trees.length * 4)];
    trees.forEach((t, i) => {
      foot.set([EYE.x + t.x * SCALE, FLOOR + groundAt(t.x, t.ahead) * SCALE, EYE.z - t.ahead * SCALE, t.chance], i * 4);
      look.set([t.kind, t.size, 0, 0], i * 4);
    });
    shape.setAttribute('treeFoot', new InstancedBufferAttribute(foot, 4));
    shape.setAttribute('treeLook', new InstancedBufferAttribute(look, 4));
    shape.instanceCount = trees.length;

    const at0 = v4(attribute<'vec4'>('treeFoot', 'vec4'));
    const own = v4(attribute<'vec4'>('treeLook', 'vec4'));
    const to = v3(vec3(EYE.x, 0, EYE.z).sub(vec3(at0.x, 0, at0.z)));
    const across = v3(normalize(vec3(to.z, 0, to.x.negate())));
    const [wide, high] = [(OAKS.wide / OAKS.scale) * SCALE, (OAKS.high / OAKS.scale) * SCALE];
    const m = new MeshBasicNodeMaterial();
    m.name = 'wild-behind';
    const size = f(own.y.abs());
    m.positionNode = at0.xyz.add(across.mul(positionGeometry.x.mul(own.y).mul(wide))).add(vec3(0, positionGeometry.y.mul(high).sub(OAKS.below * SCALE).mul(size), 0));
    const spot = varying(v2(vec2(own.x.add(positionGeometry.x.mul(0.996).add(0.5)).div(OAKS.cells), positionGeometry.y.oneMinus())));
    const px = v4(texture(paint, spot));
    const face = v3(v4(texture(facing, spot)).xyz);
    const nx = f(face.x.mul(2).sub(1).mul(own.y.sign()));
    const ny = f(face.y.mul(2).sub(1));
    const nz = f(sqrt(nx.mul(nx).add(ny.mul(ny)).oneMinus().max(0.02)));
    const right = varying(v3(across));
    const out = varying(v3(normalize(to)));
    const normal = v3(normalize(right.mul(nx).add(vec3(0, ny, 0)).add(out.mul(nz))));
    const leaf = f(face.z);
    const chance = f(varying(f(at0.w)));
    const seen = seenAt(v3(positionWorld));
    // Bark is bark, whatever its picture says of it: the scans' own is dark at the foot and pale above it. No two crowns have quite the same green.
    const green = v3(px.rgb.mul(mix(vec3(0.86, 0.92, 0.72), vec3(1.25, 1.12, 0.8), chance)));
    const albedo = v3(mix(vec3(0.088, 0.077, 0.058), green, leaf));
    const lit = woodLit(g, { albedo, normal, at: v3(positionWorld), soft: 0.25, open: f(mix(float(0.8), 0.95, leaf)), thin: f(leaf.mul(0.42)), off: 0.6, fox: 0 });
    m.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(calm(seen.dir, p.calm))), 1.08), f(px.a.mul(presence)));
    m.mrtNode = mrt({ emissive: vec4(0, 0, 0, f(px.a.mul(presence))) });
    m.transparent = true;
    m.depthWrite = false;
    m.blending = NormalBlending;
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    const mesh = new Mesh(shape, m);
    mesh.name = 'behind';
    mesh.renderOrder = -40;
    mesh.frustumCulled = false;
    const group = new Group();
    group.name = 'behind';
    group.add(mesh);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        shape.dispose();
        m.dispose();
        paint.dispose();
        facing.dispose();
        releaseWood(ctx);
      },
    };
  },
};
