import { DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cross, dot, mix, normalWorld, normalize, positionWorld, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, releaseWood, seenAt, tick, v3, v4, woodLit, woodOf } from './air';
import { picture } from './pictures';
import { shapeOf } from './shapes';
import { CROWN, EYE, FLOOR, SCALE, TRUNKS, UNSEEN, fallenLies, groundAt, type Bark, type Trunk } from './place';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.45),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/trunks.glb';

/** How fine a trunk is that stands so far away (metres): 0 the finest of its models. */
export const fineOf = (away: number): number => (away < 9 ? 0 : away < 16 ? 1 : away < 23 ? 2 : 3);

/** Where a trunk stands in the world, leaning by as much as it does. */
export function standsAt(t: Trunk): Matrix4 {
  const size = t.size * SCALE;
  // Its foot goes a hand's breadth into the ground.
  const foot = groundAt(t.x, t.ahead) - 0.12;
  const [lx, la] = t.lean ?? [0, 0];
  const lean = new Matrix4().set(1, lx / CROWN, 0, 0, 0, 1, 0, 0, 0, -la / CROWN, 1, 0, 0, 0, 0, 1);
  const own = new Matrix4().makeRotationY(t.yaw).scale(new Vector3(size, size * Math.max(1, 1.12 / t.size), size));
  return new Matrix4().makeTranslation(EYE.x + t.x * SCALE, FLOOR + foot * SCALE, EYE.z - t.ahead * SCALE).multiply(lean).multiply(own);
}

/** The trunks close by, out of two scans, and the mossy one that has fallen behind the stump. */
export const trunksLayer: ComponentFactory<Params> = {
  type: 'wildTrunks',
  version: 1,
  description: 'Old oaks close by, some of them covered with moss, and a fallen one behind the stump.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'trunks';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const file = await ctx.assets.loadGLTF(FILE);
    const [oak, oakFacing, moss, mossFacing, carpet] = await Promise.all([
      picture(ctx, 'bark-oak', { color: true, again: true, turned: true, fine: 8 }),
      picture(ctx, 'bark-oak-facing', { again: true, turned: true }),
      picture(ctx, 'bark-moss', { color: true, again: true, turned: true, fine: 8 }),
      picture(ctx, 'bark-moss-facing', { again: true, turned: true }),
      picture(ctx, 'floor-moss', { color: true, again: true }),
    ]);
    const maps: Readonly<Record<Bark, readonly [Texture, Texture]>> = { oak: [oak, oakFacing], moss: [moss, mossFacing] };

    /** Its bark; `up`: which way the trunk grows, `lies` for the fallen one. */
    const bark = (kind: Bark, up: Vector3, lies: boolean): MeshBasicNodeMaterial => {
      const m = new MeshBasicNodeMaterial();
      m.name = `bark:${kind}${lies ? ':fallen' : ''}`;
      const grows = v3(uniform(up));
      const at = v3(positionWorld);
      const out = v3(normalize(varying(v3(normalWorld))));
      const right = v3(normalize(cross(grows, out)));
      const paint = v4(texture(maps[kind][0], uv()));
      const n = v3(v4(texture(maps[kind][1], uv())).xyz.mul(2).sub(1));
      const flip = f(varying(f(attribute<'float'>('_flip', 'float'))));
      const normal = v3(normalize(right.mul(n.x).add(grows.mul(n.y.mul(flip))).add(out.mul(n.z.max(0.2)))));
      const seen = seenAt(at);
      // Moss climbs from the ground on the side the light does not reach, and covers whatever lies.
      const high = f(seen.at.y);
      const patches = f(bakedNoise(v3(seen.at.mul(2.3))).mul(0.6).add(bakedNoise(v3(seen.at.mul(7.1))).mul(0.4)));
      const damp = lies ? f(smoothstep(-0.25, 0.75, normal.y.add(patches.mul(0.7)))) : f(smoothstep(0.15, 0.7, smoothstep(2.4, 0, high).mul(0.62).add(patches.mul(0.85)).add(dot(out, vec3(-0.7, 0, 0.7)).mul(0.14))));
      const spot = lies ? vec2(seen.at.x, high.sub(seen.at.z)) : vec2(uv().x.mul(kind === 'oak' ? 2 : 1.5), high);
      const green = v3(v4(texture(carpet, spot)).rgb.mul(vec3(0.62, 0.86, 0.34)));
      const worn = v3(paint.rgb.mul(kind === 'oak' ? 0.62 : 0.72));
      const albedo = v3(mix(worn, green, damp.mul(0.82)));
      const lit = woodLit(g, { albedo, normal, at, soft: 0.06, open: f(smoothstep(0, 1.1, high).mul(0.45).add(0.55)), off: lies ? 0.3 : 0.75 });
      m.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(calm(seen.dir, p.calm))), 1.08), 1);
      m.opacityNode = revealMask(presence, 1400);
      m.alphaTest = 0.5;
      m.side = DoubleSide;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      return m;
    };

    const root = file.scene as unknown as Object3D;
    const materials = { oak: bark('oak', new Vector3(0, 1, 0), false), moss: bark('moss', new Vector3(0, 1, 0), false) } as const;
    const shapes: BufferGeometry[] = [];
    const all = [...TRUNKS, ...UNSEEN];
    for (const kind of ['oak', 'moss'] as const)
      for (let fine = 0; fine < 4; fine++) {
        const own = all.filter((t) => t.bark === kind && fineOf(Math.hypot(t.x, t.ahead)) === fine);
        if (own.length === 0) continue;
        const shape = shapeOf(root, `${kind}-${fine}`);
        shapes.push(shape);
        const mesh = new InstancedMesh(shape, materials[kind], own.length);
        own.forEach((t, i) => mesh.setMatrixAt(i, standsAt(t)));
        mesh.name = `trunks:${kind}-${fine}`;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    // ---- The fallen one
    const lies = fallenLies();
    const [right, up, front] = lies.axes.map((a) => new Vector3(a[0], a[1], a[2]).multiplyScalar(SCALE)) as [Vector3, Vector3, Vector3];
    const fallenMaterial = bark('moss', up.clone().normalize(), true);
    const shape = shapeOf(root, 'moss-0');
    shapes.push(shape);
    const fallen = new Mesh(shape, fallenMaterial);
    fallen.name = 'trunks:fallen';
    fallen.matrixAutoUpdate = false;
    fallen.matrix.makeBasis(right, up, front).setPosition(EYE.x + lies.foot[0]! * SCALE, FLOOR + lies.foot[1]! * SCALE, EYE.z + lies.foot[2]! * SCALE);
    fallen.frustumCulled = false;
    group.add(fallen);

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
        for (const s of shapes) s.dispose();
        for (const m of [materials.oak, materials.moss, fallenMaterial]) m.dispose();
        for (const t of [oak, oakFacing, moss, mossFacing, carpet]) t.dispose();
        ctx.assets.release(FILE);
        releaseWood(ctx);
      },
    };
  },
};
