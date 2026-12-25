import { Group, Quaternion, Vector3, type Material, type Mesh, type Object3D } from 'three/webgpu';
import { acos, clamp, cos, dot, float, length, max, mix, normalize, sin, smoothstep, vec3 } from 'three/tsl';
import { disposeKinds, dotCloud, floatUniform, modelCopies, modelKinds, sampleModelDots, scaledCount, z, zColor, type ComponentFactory, type CopyPlace, type ModelKind } from '@prismfall/sdk';
import { FILES, PALMS, crownOf, footOf, type Palm } from './grove';
import { castShade } from './shadows';
import { WIND, airOf, f, inDust, lightOn, paint, releaseAir, sideOf, tick, v3, windNode, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** How far the fronds give way to the wind (0 = stiff). */
  bend: z.number().min(0).default(1.25),
  /** Times the light of the leaves and of the trunks. */
  leaves: z.number().min(0).default(1.15),
  wood: z.number().min(0).default(1),
  /** Colour the leaves are drawn towards: dust lies on them. */
  dusty: zColor.default('#b59a62'),
  dust: z.number().min(0).max(1).default(0.3),
  /** Dots a palm, for who has things drawn in dots. */
  dots: z.number().int().min(0).max(40_000).default(9000),
});
type Params = z.infer<typeof schema>;

const LEAF = '_lft_|_dac_stk_|ruit';
const WOOD = '_trunk|_cut_|_crown|_dead_';

/** How far the top of a trunk is pushed over at a wind of 1 (units). */
const LEAN = 1.5;

/** The date palms at the left: real ones, whose fronds stream out in the wind as hair does, and whose trunks give a little. */
export const palmsLayer: ComponentFactory<Params> = {
  type: 'sandstormPalms',
  version: 1,
  description: 'A handful of date palms whose fronds stream out in the wind of the storm.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const group = new Group();
    const brightness = floatUniform(1);
    const bend = floatUniform(p.bend);
    const names = ['tall', 'leaning'] as const;
    const scenes = await Promise.all(names.map((k) => ctx.assets.loadGLTF(FILES[k])));

    const wind = (foot: V3): F => windNode(air, f(foot.x), f(foot.z));
    /** A trunk is a rod: its top gives most. `up` is how high over the foot, in shares of the crown's height. */
    const sway = (foot: V3, up: F, chance: F): V3 => {
      const w = wind(foot);
      const swing = sin(u.time.mul(1.15).add(chance.mul(40))).mul(0.16).add(1);
      return v3(vec3(WIND.x, -0.05, WIND.z).mul(w.mul(swing).mul(up.mul(up)).mul(LEAN)));
    };
    /**
     * Where a frond's point is in the wind: its way from the crown's heart turns towards where the wind
     * goes, the more the further out it is, and keeps its length. What stands against the wind is
     * thrown up first and goes over the top, as it does in every storm, and the dry ones that hang go
     * under it: straight back through the heart they would fold. `crown` is the heart (from the foot) and how long the fronds are.
     */
    const stream = (home: V3, foot: V3, crown: V4, chance: F): V3 => {
      const heart = v3(foot.add(crown.xyz));
      const way = v3(home.sub(heart));
      const far = f(max(length(way), 1e-3));
      const dir = v3(way.div(far));
      const r = f(clamp(far.div(crown.w), 0, 1.15));
      const w = wind(foot);
      // Every frond trembles in its own time; its tip more than its foot.
      const own = f(dir.x.mul(7).add(dir.z.mul(9)).add(chance.mul(31)));
      const shake = sin(u.time.mul(7.3).add(own.mul(3)).sub(r.mul(4))).mul(0.6).add(sin(u.time.mul(12.7).add(own.mul(5)).sub(r.mul(7))).mul(0.4)).mul(w).mul(0.1);
      const beat = sin(u.time.mul(2.3).add(own)).mul(0.17).add(1);
      // What hangs under the crown is heavy and dead, and gives less.
      const hang = f(smoothstep(-0.75, 0.05, dir.y).mul(0.7).add(0.3));
      const give = f(r.mul(r.mul(0.45).add(0.55)).mul(w).mul(beat).mul(bend).mul(hang));
      const turned = f(give.div(give.add(0.85)));
      const lee = vec3(WIND.x, 0, WIND.z);
      const against = f(smoothstep(-0.35, 0.9, dot(dir, lee).negate()));
      const over = f(smoothstep(-0.42, -0.2, dir.y).mul(2.5).sub(1));
      const up = v3(normalize(dir.add(vec3(0, against.mul(turned.mul(3).min(1)).mul(over), 0))));
      const c = f(clamp(dot(up, lee), -0.998, 0.998));
      const beside = v3(normalize(up.sub(lee.mul(c))));
      const angle = f(acos(c).mul(turned.oneMinus()));
      const out = v3(lee.mul(cos(angle)).add(beside.mul(sin(angle))).add(vec3(WIND.z, 0.9, WIND.x).mul(shake.mul(r))));
      return v3(heart.add(normalize(out.add(vec3(0, turned.mul(-0.1), 0))).mul(far)).add(sway(foot, float(1), chance)));
    };

    const lit = (at: V3, normal: V3, albedo: V3, leaf: boolean): V3 => {
      const direct = lightOn(air, normal, leaf ? 0.35 : 0.1);
      const thin = leaf ? f(max(dot(normal, u.light).negate(), 0).mul(0.45)) : float(0);
      let c = v3(albedo.mul(direct.add(u.color.sun.mul(thin))));
      c = v3(c.mul(mix(0.6, 1, sideOf(at, 10, 20))));
      return inDust(air, v3(c.mul(brightness)), at);
    };

    const turn = (q: Palm): number => (q.yaw * Math.PI) / 180;
    const drop: (() => void)[] = [];
    const kinds: ModelKind[] = [];
    if (ctx.quality.objects === 'solid') {
      const sets = (part: string) =>
        names.map((name, k) => {
          const [kind] = modelKinds(scenes[k]!.scene as unknown as Object3D, { include: part, unit: 'metre', origin: 'keep' });
          kinds.push(kind!);
          const places: CopyPlace[] = PALMS.filter((q) => q.kind === name).map((q) => {
            const c = crownOf(q);
            const [x, y, z1] = footOf(q);
            return { x, y, z: z1, yaw: turn(q), scale: q.scale, data: [c.x, c.y, c.z, c.reach] };
          });
          return { kind: kind!, places };
        });
      const leaves = sets(LEAF);
      const wood = sets(WOOD);
      const green = modelCopies(leaves, {
        name: 'palm leaves',
        twoSided: true,
        cutout: 0.35,
        position: (c) => stream(c.home, c.foot, c.data, c.chance) as never,
        light: (c) => lit(c.at, c.normal, v3(mix(c.albedo, paint(p.dusty).mul(dot(c.albedo, vec3(0.3, 0.6, 0.1)).mul(1.6).add(0.05)), p.dust).mul(p.leaves)), true) as never,
      });
      const trunks = modelCopies(wood, {
        name: 'palm trunks',
        position: (c) => {
          const up = f(clamp(c.home.y.sub(c.foot.y).div(c.data.y), 0, 1.2));
          return c.home.add(sway(c.foot, up, c.chance)) as never;
        },
        light: (c) => lit(c.at, c.normal, v3(c.albedo.mul(p.wood * 1.5)), false) as never,
      });
      for (const m of [green, trunks]) {
        m.object.traverse((o) => {
          const mat = (o as Mesh).material as Material | undefined;
          if (mat) mat.userData.ownNight = true;
        });
        group.add(m.object);
        drop.push(() => m.dispose());
      }
      // Their shadows on the sand, from the same triangles.
      const up = new Vector3(0, 1, 0);
      const casters = [...leaves, ...wood].flatMap(({ kind, places }) =>
        places.flatMap((q) => {
          const t = new Quaternion().setFromAxisAngle(up, q.yaw ?? 0);
          return kind.parts.map(({ geometry }) => ({ geometry, place: (v: Vector3) => v.multiplyScalar(q.scale ?? 1).applyQuaternion(t).add(new Vector3(q.x, q.y, q.z)) }));
        }),
      );
      castShade(ctx, 'palms', casters);
      drop.push(() => disposeKinds(kinds));
    } else {
      const n = scaledCount(p.dots, ctx.quality.detail, ctx.quality.particles);
      const models = scenes.map((s, k) => sampleModelDots(s.scene as unknown as Object3D, n, 5 + k));
      const total = PALMS.length * n;
      const [positions, colors, extra, extraB, sizes] = [new Float32Array(total * 3), new Float32Array(total * 3), new Float32Array(total * 4), new Float32Array(total * 4), new Float32Array(total)];
      const up = new Vector3(0, 1, 0);
      const v = new Vector3();
      let i = 0;
      for (const q of PALMS) {
        const m = models[names.indexOf(q.kind)]!;
        const t = new Quaternion().setFromAxisAngle(up, turn(q));
        const [x, y, z1] = footOf(q);
        const c = crownOf(q);
        for (let k = 0; k < Math.min(n, m.count); k++, i++) {
          v.fromArray(m.positions, k * 3).multiplyScalar(q.scale).applyQuaternion(t);
          const trunk = v.y < c.y - 0.6 && Math.hypot(v.x - (c.x * v.y) / c.y, v.z - (c.z * v.y) / c.y) < 1.4 * q.scale ? 0 : 1;
          v.add(new Vector3(x, y, z1)).toArray(positions, i * 3);
          colors.set(m.colors.subarray(k * 3, k * 3 + 3), i * 3);
          extra.set([c.x, c.y, c.z, c.reach], i * 4);
          extraB.set([x, y, z1, trunk], i * 4);
          sizes[i] = 0.13;
        }
      }
      const cloud = dotCloud({
        positions: positions.subarray(0, i * 3),
        sizes: sizes.subarray(0, i),
        colors: colors.subarray(0, i * 3),
        extra: extra.subarray(0, i * 4),
        extraB: extraB.subarray(0, i * 4),
        blend: 'solid',
        name: 'palms',
        position: (d) => {
          const foot = v3(d.extraB.xyz);
          const chance = f(foot.x.mul(0.13));
          const bent = stream(d.home, foot, d.extra, chance);
          const rod = d.home.add(sway(foot, f(clamp(d.home.y.sub(foot.y).div(d.extra.y), 0, 1.2)), chance));
          return mix(rod, bent, d.extraB.w) as never;
        },
        light: (d, at) => {
          const out = v3(normalize(at.sub(d.extraB.xyz.add(d.extra.xyz)).add(vec3(0, 1.5, 0))));
          return lit(at, out, v3(d.color.mul(1.6)), true) as never;
        },
      });
      (cloud.object.material as Material).userData.ownNight = true;
      group.add(cloud.object);
      drop.push(() => cloud.dispose());
    }
    return {
      object: group,
      reactive: { brightness, bend },
      update(frame) {
        tick(ctx, air, frame);
      },
      dispose() {
        for (const d of drop) d();
        for (const k of names) ctx.assets.release(FILES[k]);
        releaseAir(ctx);
      },
    };
  },
};
