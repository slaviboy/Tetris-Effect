import { AnimationMixer, Vector4, type AnimationClip, type Object3D } from 'three/webgpu';
import { cameraPosition, cos, dot, exp, float, floor, int, mix, normalize, pow, sin, smoothstep, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { clearFront, dotCloud, frameUniforms, sampleModelDots, scaledCount, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { EDGE, FAR_TRACK, MARGIN, PERIOD, REGION_COUNT, SEA, VIEW, farTrack, shares } from './country';
import { hash2 } from './maths';
import { VILLAGE } from './settlements';
import { as, calm, heightNode, inSight, lineOf, node, paint, real, regionNode, releaseLine, tick, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** The model: a GLB, nose along +z, standing on its own ground. */
  src: z.string(),
  /** Only the meshes or materials whose name matches. */
  include: z.string().optional(),
  /**
   * Where it stands. `land`: again and again beside the line, on the ground, carried by with it.
   * `express`: at the head of every train that passes on the far track. `church`: in the villages
   * that have one, where its windows already shine. `lighthouse`: under the lamp of the coast
   * (after that layer in the manifest; `lift` is counted from the lamp).
   */
  at: z.enum(['land', 'express', 'church', 'lighthouse']).default('land'),
  /** Its height in units, from the smallest to the largest (trains, houses and lamps here are about a unit to the metre). */
  height: z.tuple([z.number().positive(), z.number().positive()]),
  /** `land`: distances from the board plane between which they stand, and the wanted distance from one to the next along the line. */
  away: z.tuple([z.number().min(4), z.number().max(620)]).default([24, 40]),
  spacing: z.number().positive().default(40),
  /** `land`: the chance that a place is taken, in each of the six regions. */
  regions: z.array(z.number().min(0).max(1)).length(REGION_COUNT).default([0.5, 0.5, 0, 0.5, 0, 0]),
  /** Turn about the upright in degrees: each has its own between the two. 0 looks towards us. */
  yaw: z.tuple([z.number(), z.number()]).default([0, 360]),
  /** Units above the ground (negative sinks it), and along the train for `express`. */
  lift: z.number().default(0),
  shift: z.number().default(0),
  /** Dots of one of them at High detail, and their size in units. */
  dots: z.number().int().min(20).max(30_000).default(1400),
  dotSize: z.number().positive().default(0.24),
  brightness: z.number().min(0).default(3.2),
  /** 0 = snow under the hour's light, 1 = the model's own colours; and a cast over both. */
  own: z.number().min(0).max(1).default(0.45),
  tint: zColor.default('#ffffff'),
  /** Light along its outline. */
  edge: z.number().min(0).default(0.5),
  /** An animated one breathes between two moments of a clip, `seconds` for a turn, each in its own time. */
  poses: z.object({ clip: z.string(), times: z.tuple([z.number().min(0), z.number().min(0)]), seconds: z.number().positive().default(9) }).optional(),
  calm: z.number().min(0).max(1).default(0.12),
  seed: z.number().int().default(1),
});
type Params = z.infer<typeof schema>;

/** Places a train's engine, a village's church or the lighthouse can take at once. */
const GUESTS = { express: 2, church: 4, lighthouse: 1 } as const;

/** Standing places along the line: how many are drawn, and how far apart. Together they are always longer than the picture is wide there. */
export function standing(p: Pick<Params, 'away' | 'spacing' | 'height'>): { count: number; gap: number; cells: number } {
  const wide = 2 * (EDGE * (Math.max(p.away[0], p.away[1]) + VIEW) + MARGIN + p.height[1]);
  const count = Math.max(1, Math.ceil(wide / p.spacing) + 1);
  const cells = Math.max(1, Math.floor(PERIOD / Math.max(wide * (count / Math.max(1, count - 1)), count * p.spacing))) * count;
  return { count, gap: PERIOD / cells, cells };
}

/** The dots of a model: where each is in one pose and in another, its normal and its colour, all for a model one unit tall. */
export function unitDots(root: Object3D, clips: readonly AnimationClip[], count: number, p: Pick<Params, 'seed' | 'poses' | 'include'>) {
  const wanted = p.include ? new RegExp(p.include) : null;
  const take = (at: number | null) => {
    const clip = at === null ? undefined : clips.find((c) => c.name === p.poses?.clip);
    if (!clip) return sampleModelDots(root, count, p.seed, wanted ? (m) => wanted.test(m.name) : undefined);
    const mixer = new AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.setTime(Math.min(at!, clip.duration));
    // The same seed finds the same places on the skin, wherever the pose has carried them.
    const dots = sampleModelDots(root, count, p.seed, wanted ? (m) => wanted.test(m.name) : undefined);
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    return dots;
  };
  const a = take(p.poses ? p.poses.times[0] : null);
  const b = p.poses ? take(p.poses.times[1]) : a;
  const k = 1 / Math.max(1e-6, a.max[1] - a.min[1]);
  const middle = [(a.min[0] + a.max[0]) / 2, a.min[1], (a.min[2] + a.max[2]) / 2];
  const unit = (v: Float32Array): Float32Array => v.map((x, i) => (x - middle[i % 3]!) * k);
  return { count: a.count, first: unit(a.positions), second: unit(b.positions), normals: a.normals, colors: a.colors };
}

/**
 * Real models as part of the country: their surface sampled into dots, carried by with the land,
 * lit by its moon and its morning. Snow-covered firs along the line, a station, the engine of a
 * passing train, a village church.
 */
export const sceneryLayer: ComponentFactory<Params> = {
  type: 'nightTrainScenery',
  version: 1,
  description: 'A model as dots that belong to the land of Night Train: standing beside the line, at the head of a passing train, or where a village has its church.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const q = ctx.quality;
    const each = Math.max(40, scaledCount(p.dots, q.detail, Math.min(1.2, q.particles)));
    const gltf = await ctx.assets.loadGLTF(p.src);
    const model = unitDots(gltf.scene, gltf.animations, each, p);
    const onLand = p.at === 'land';
    const places = onLand ? standing(p) : { count: GUESTS[p.at as keyof typeof GUESTS], gap: 1, cells: 1 };
    const n = places.count * model.count;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    for (let i = 0; i < places.count; i++) {
      positions.set(model.first, i * model.count * 3);
      colors.set(model.colors, i * model.count * 3);
      for (let d = 0; d < model.count; d++) {
        const o = (i * model.count + d) * 4;
        for (let c = 0; c < 3; c++) {
          extra[o + c] = model.second[d * 3 + c]!;
          extraB[o + c] = model.normals[d * 3 + c]!;
        }
        extra[o + 3] = i;
      }
    }

    /** For the engine and the churches: x in view, distance away, 1 when there is one, its own number. */
    const guests = Array.from({ length: onLand ? 1 : places.count }, () => new Vector4());
    const guestNode = uniformArray(guests, 'vec4');
    const time = as<F>(frameUniforms.time);
    const tint = paint(p.tint);
    const { gap, count, cells } = places;
    // Far out it is brought nearer and made smaller by the same share as its light, which looks the same.
    const { away: miles, drawn } = line.beacon ?? { away: 4000, drawn: 1250 };
    let found = { normal: vec3(0, 1, 0) as unknown as V3, there: float(0) as unknown as F };
    const cloud = dotCloud({
      positions,
      sizes: p.dotSize,
      colors,
      extra,
      extraB,
      seed: 40 + p.seed,
      minPixels: 1.1,
      haze: { color: '#000000', density: 0.0012 },
      bloom: 0.14,
      renderOrder: -10,
      name: `night-train:scenery:${p.at}:particles`,
      position: (dt) => {
        const i = as<F>(dt.extra.w);
        let x: F;
        let a: F;
        let there: F;
        let own: F;
        let foot: F;
        if (onLand) {
          // Its place along the line is counted from the start of the period, so each round brings others.
          const round = floor(u.along.div(gap).sub(i).div(count).add(0.5));
          const cell = as<F>(i.add(round.mul(count)));
          const number = as<F>(cell.sub(floor(cell.div(cells)).mul(cells)));
          own = node(hash2(real(number), real(float(p.seed + 3))));
          const dice = node(hash2(real(number), real(float(p.seed + 11))));
          const depth = node(hash2(real(number), real(float(p.seed + 23))));
          x = as<F>(cell.add(own.sub(0.5).mul(0.6)).mul(gap).sub(u.along));
          a = as<F>(mix(float(p.away[0]), float(p.away[1]), depth));
          const region = regionNode(line, x, as<F>(a.add(VIEW)));
          const w = shares(real(as<F>(region.add(own).floor()))).map((v) => node(v));
          const chance = p.regions.reduce<F>((sum, k, r) => as<F>(sum.add(w[r]!.mul(k))), as<F>(float(0)));
          there = as<F>(step(dice, chance.sub(1e-3)));
          foot = heightNode(line, as<F>(x.add(u.along)), a, region);
        } else {
          const G = as<V4>(guestNode.element(int(i)));
          x = as<F>(G.x);
          a = as<F>(G.y);
          there = as<F>(G.z);
          own = as<F>(G.w);
          const region = regionNode(line, x, as<F>(a.add(VIEW)));
          foot = p.at === 'lighthouse' ? as<F>(a.add(SEA)) : heightNode(line, as<F>(x.add(u.along)), a, region);
          if (p.at === 'express') {
            // On the far track, wherever that runs (it lies further off in the gorge).
            const track = farTrack(real(region));
            a = node(track.away);
            foot = node(track.bed);
          }
        }
        const tall = mix(float(p.height[0]), float(p.height[1]), own.mul(7.13).fract());
        // From one pose to the other and back, resting in both.
        const swing = p.poses ? smoothstep(-0.35, 0.35, sin(time.mul((Math.PI * 2) / p.poses.seconds).add(own.mul(40)))) : float(0);
        const body = mix(dt.home, dt.extra.xyz, swing).mul(tall);
        const turn = mix(float(p.yaw[0]), float(p.yaw[1]), own.mul(3.71).fract()).mul(Math.PI / 180);
        const c = cos(turn);
        const s = sin(turn);
        const around = (v: V3): V3 => as<V3>(vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))));
        found = { normal: around(as<V3>(dt.extraB.xyz)), there };
        if (p.at === 'lighthouse') {
          const base = vec3(x.mul(miles), foot.add(p.lift).sub(cameraPosition.y), -miles);
          return as<V3>(cameraPosition.add(base.add(around(as<V3>(body))).mul(drawn / miles)));
        }
        return as<V3>(vec3(x.add(p.shift), foot.add(p.lift), a.negate()).add(around(as<V3>(body))));
      },
      light: (dt, at) => {
        const eye = as<V3>(normalize(cameraPosition.sub(at)));
        const facing = dot(found.normal, eye);
        const lit = pow(dot(found.normal, u.lamp).add(0.2).div(1.2).clamp(0, 1), 1.3);
        const rim = pow(float(1).sub(facing.abs()), 2.5).mul(p.edge);
        const snow = mix(u.color.shade.mul(0.45), u.color.snow, lit);
        const own = dt.color.mul(mix(u.color.shade.mul(0.8), u.color.snow, lit.mul(0.8).add(0.2)));
        const color = as<V3>(mix(snow, own, p.own).add(u.color.snow.mul(rim)).mul(tint));
        // What faces away is hidden by the body in front of it.
        const seen = smoothstep(-0.12, 0.2, facing);
        const far = exp(at.z.mul(0.0008));
        return as<V3>(color.mul(seen).mul(far).mul(clearFront(at).mul(0.8).add(1)).mul(calm(at, p.calm)).mul(u.gain));
      },
      scale: (dt) => as<F>(found.there.mul(sqrt(dt.seed).mul(0.5).add(0.7))),
    });
    cloud.reactive.brightness.value = p.brightness;
    const sight = inSight(line, cloud.object);

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        sight.look();
        if (p.at === 'express') {
          const trains = line.traffic?.trains;
          for (let i = 0; i < guests.length; i++) {
            const t = trains?.[i];
            if (t?.active) guests[i]!.set(t.head, FAR_TRACK.away[0], 1, (t.number * 0.37) % 1);
            else guests[i]!.set(-1e5, FAR_TRACK.away[0], 0, 0);
          }
        } else if (p.at === 'lighthouse') {
          const b = line.beacon;
          guests[0]!.set(b?.bearing ?? 0, b?.lamp ?? 0, b && b.there > 0.5 ? 1 : 0, 0);
        } else if (p.at === 'church') {
          let k = 0;
          for (const o of line.settlements?.slots ?? []) {
            if (k >= guests.length) break;
            if (!o || o.what.kind !== VILLAGE || !o.what.church) continue;
            const { seed, radius, a } = o.what;
            guests[k++]!.set(o.s - line.journey.distance + (seed - 0.5) * radius * 0.7, a + Math.min(radius * 0.5, 16) * 0.86, 1, seed);
          }
          while (k < guests.length) guests[k++]!.set(-1e5, 100, 0, 0);
        }
      },
      setPresence(v) {
        cloud.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        ctx.assets.release(p.src);
        releaseLine(ctx, line);
      },
    };
  },
};
