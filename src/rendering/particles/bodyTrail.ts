import { DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat, SkinnedMesh, Vector3, type Mesh, type Node, type Object3D, type Skeleton } from 'three/webgpu';
import { cos, floor, fract, int, ivec2, max, min, mix, mod, modelWorldMatrixInverse, sin, smoothstep, textureLoad, uniform, vec3, vec4 } from 'three/tsl';
import { seeded } from '../environments/components/common';
import { currents } from '../shaders/currents';
import { dotCloud, type DotCloud } from './dotCloud';
import type { SurfaceSampleSet } from './meshSampler';

/**
 * Trails that follow what a body really did (since SDK 1.10): lights left hanging where a wing tip,
 * a tail or a hoof has just been, as plankton glows where something has swum through it.
 *
 * A wake computed from a creature's speed alone can only stream straight back. Here a few hundred
 * points of the body, those that swing the most, are followed on the CPU: about thirty times a
 * second their places in the world go into the next row of a small texture that holds the last
 * second or two. A dot of the trail belongs to one of these points and to one moment: it looks up
 * where the point was then, and stays there, drifting with the water, until it has faded and is
 * shed anew. So wings draw ribbons, a tail draws a wave, and a gallop draws the arcs of its hooves,
 * whatever the clip, the path and the turns.
 *
 * One texture and one draw call serve all instances of a layer.
 */

/** A point of a body: which sample of which sample set. */
export interface BodyPoint {
  readonly set: number;
  readonly index: number;
}

/** World places of a few points of a model's surface in its present pose (skinned, morphed or rigid). */
export class PosedPoints {
  readonly count: number;
  private readonly joints: { skeleton: Skeleton; joint: number; m: Matrix4 }[] = [];
  private readonly items: {
    mesh: Mesh;
    /** Its place in the bind space of its skeleton, or in the mesh's own space. */
    bind: Vector3;
    joints: number[];
    weights: number[];
    /** Detached skins and rigid meshes move with this mesh as well. */
    outer: number;
    morph: { deltas: Float32Array; count: number; index: number; targets: number } | null;
  }[] = [];
  private readonly outers: { mesh: Mesh; skin: SkinnedMesh | null; m: Matrix4 }[] = [];

  constructor(sets: readonly SurfaceSampleSet[], points: readonly BodyPoint[]) {
    const jointIndex = new Map<string, number>();
    const outerIndex = new Map<Mesh, number>();
    this.count = points.length;
    for (const { set: s, index } of points) {
      const set = sets[s]!;
      const { mesh } = set;
      const skin = mesh instanceof SkinnedMesh && set.skinIndex && set.skinWeight ? mesh : null;
      const bind = new Vector3().fromArray(set.position, index * 3);
      const joints: number[] = [];
      const weights: number[] = [];
      if (skin) {
        for (let k = 0; k < 4; k++) {
          const w = set.skinWeight![index * 4 + k] as number;
          if (w <= 0) continue;
          const joint = set.skinIndex![index * 4 + k] as number;
          const key = `${skin.skeleton.uuid}:${joint}`;
          let at = jointIndex.get(key);
          if (at === undefined) {
            at = this.joints.length;
            this.joints.push({ skeleton: skin.skeleton, joint, m: new Matrix4() });
            jointIndex.set(key, at);
          }
          joints.push(at);
          weights.push(w);
        }
      }
      let outer = -1;
      // An attached skin's joints already place it in the world; everything else needs its mesh.
      if (!skin || skin.bindMode !== 'attached') {
        outer = outerIndex.get(mesh) ?? -1;
        if (outer < 0) {
          outer = this.outers.length;
          this.outers.push({ mesh, skin, m: new Matrix4() });
          outerIndex.set(mesh, outer);
        }
      }
      this.items.push({ mesh, bind, joints, weights, outer, morph: set.morph && set.morph.targets > 0 ? { deltas: set.morph.deltas, count: set.count, index, targets: set.morph.targets } : null });
    }
  }

  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly sum = new Vector3();

  /** Writes the places (three numbers a point) from the world matrices as they stand. */
  write(out: Float32Array): void {
    for (const j of this.joints) j.m.multiplyMatrices(j.skeleton.bones[j.joint]!.matrixWorld, j.skeleton.boneInverses[j.joint]!);
    for (const o of this.outers) {
      o.m.copy(o.mesh.matrixWorld);
      if (o.skin) o.m.multiply(o.skin.bindMatrixInverse);
    }
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]!;
      const { p, q, sum } = this;
      p.copy(it.bind);
      const influences = it.mesh.morphTargetInfluences;
      if (it.morph && influences) {
        const { deltas, count, index, targets } = it.morph;
        for (let t = 0; t < targets; t++) {
          const w = influences[t] ?? 0;
          if (w === 0) continue;
          const d = (t * count + index) * 3;
          p.x += (deltas[d] as number) * w;
          p.y += (deltas[d + 1] as number) * w;
          p.z += (deltas[d + 2] as number) * w;
        }
      }
      if (it.joints.length > 0) {
        p.applyMatrix4((it.mesh as SkinnedMesh).bindMatrix);
        sum.set(0, 0, 0);
        for (let k = 0; k < it.joints.length; k++) sum.addScaledVector(q.copy(p).applyMatrix4(this.joints[it.joints[k]!]!.m), it.weights[k]!);
        p.copy(sum);
      }
      if (it.outer >= 0) p.applyMatrix4(this.outers[it.outer]!.m);
      out[i * 3] = p.x;
      out[i * 3 + 1] = p.y;
      out[i * 3 + 2] = p.z;
    }
  }
}

/** Up to `limit` points spread over all sets in proportion (samples are random, so any prefix is an even subset). */
export function candidatePoints(sets: readonly SurfaceSampleSet[], limit: number): BodyPoint[] {
  const total = sets.reduce((n, s) => n + s.count, 0);
  const share = Math.min(1, limit / Math.max(1, total));
  return sets.flatMap((s, set) => Array.from({ length: Math.min(s.count, Math.max(1, Math.round(s.count * share))) }, (_, index) => ({ set, index })));
}

/**
 * How far each point swings about its own middle place while `pose` runs through a cycle (0..1), as
 * a share of the most mobile one. A body that does not move at all gives the points that stand
 * furthest from its middle instead: fins, wing tips, the end of a tail.
 */
export function swingOf(points: PosedPoints, pose: (cycle: number) => void, steps = 10): Float32Array {
  const n = points.count;
  const now = new Float32Array(n * 3);
  const mean = new Float64Array(n * 3);
  const square = new Float64Array(n * 3);
  for (let s = 0; s < steps; s++) {
    pose(s / steps);
    points.write(now);
    for (let i = 0; i < n * 3; i++) {
      const v = now[i] as number;
      mean[i] = (mean[i] as number) + v / steps;
      square[i] = (square[i] as number) + (v * v) / steps;
    }
  }
  const out = new Float32Array(n);
  let most = 0;
  let size = 0;
  const middle = [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += mean[i * 3 + c] as number;
    return sum / Math.max(1, n);
  }) as [number, number, number];
  const reach = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let variance = 0;
    for (let c = 0; c < 3; c++) variance += Math.max(0, (square[i * 3 + c] as number) - (mean[i * 3 + c] as number) ** 2);
    out[i] = Math.sqrt(variance);
    most = Math.max(most, out[i] as number);
    reach[i] = Math.hypot((mean[i * 3] as number) - middle[0], (mean[i * 3 + 1] as number) - middle[1], (mean[i * 3 + 2] as number) - middle[2]);
    size = Math.max(size, reach[i] as number);
  }
  const still = most < size * 1e-3;
  for (let i = 0; i < n; i++) out[i] = still ? (reach[i] as number) / Math.max(1e-9, size) : (out[i] as number) / most;
  return out;
}

/** Picks `count` different points, the more likely the further they swing; a few come from the calm parts of the body. */
export function pickEmitters(swing: Float32Array, count: number, rand: () => number): number[] {
  const keyed = Array.from(swing, (s, i) => ({ i, key: -Math.log(Math.max(1e-12, rand())) / (0.03 + s * s) }));
  keyed.sort((a, b) => a.key - b.key);
  return keyed.slice(0, Math.max(0, Math.min(count, keyed.length))).map((k) => k.i);
}

/** Rows longer apart than this many steps are a gap (a hidden tab, a long stall): nothing is drawn across it. */
const MAX_FILL = 5;

/**
 * The last moments of every followed point: a ring of rows, `step` seconds apart, each with the
 * place of every point and the light it was shed with. Pure (the texture only shows `data`), so the
 * tests can read it as the shader does.
 */
export class TrailHistory {
  /** Seconds between rows. */
  readonly step: number;
  readonly rows: number;
  /** x, y, z, light for every point, row after row. */
  readonly data: Float32Array;
  /** The newest row and the time it stands for. */
  head = 0;
  headTime = Number.NaN;
  /** The newest row as it was before new ones are added. */
  private readonly last: Float32Array;

  constructor(
    readonly points: number,
    readonly seconds: number,
    /** Speeds (world units per second) between which a point's light comes up. */
    private readonly speeds: readonly [number, number],
    /** A point that moves further than this in one step was put somewhere else, it did not travel. */
    private readonly jump: number,
  ) {
    this.step = Math.max(1 / 30, seconds / 44);
    this.rows = Math.ceil(seconds / this.step) + 3;
    this.data = new Float32Array(Math.max(1, points) * this.rows * 4);
    this.last = new Float32Array(points * 4);
  }

  /**
   * Adds the rows that are due. `now` holds the points' places, `level` the light (0..1) their
   * bodies shed with (one for all points, or one a point). True when something was added.
   */
  push(time: number, now: Float32Array, level: number | Float32Array): boolean {
    const { points, rows, step, data, last } = this;
    const start = Number.isNaN(this.headTime) || time < this.headTime - 1e-3;
    if (start) {
      data.fill(0);
      this.head = 0;
      this.headTime = time;
      for (let i = 0; i < points; i++) data.set([now[i * 3] as number, now[i * 3 + 1] as number, now[i * 3 + 2] as number, 0], i * 4);
      return true;
    }
    let due = Math.floor((time - this.headTime) / step + 1e-6);
    if (due < 1) return false;
    if (due > rows) {
      this.headTime += (due - rows) * step;
      due = rows;
    }
    const gap = due > MAX_FILL;
    const from = this.head * points * 4;
    last.set(data.subarray(from, from + points * 4));
    const elapsed = due * step;
    for (let k = 1; k <= due; k++) {
      this.head = (this.head + 1) % rows;
      this.headTime += step;
      const f = k / due;
      const row = this.head * points * 4;
      for (let i = 0; i < points; i++) {
        const x0 = last[i * 4] as number;
        const y0 = last[i * 4 + 1] as number;
        const z0 = last[i * 4 + 2] as number;
        const dx = (now[i * 3] as number) - x0;
        const dy = (now[i * 3 + 1] as number) - y0;
        const dz = (now[i * 3 + 2] as number) - z0;
        const far = Math.hypot(dx, dy, dz);
        const torn = gap || far > this.jump * due;
        const s = Math.min(1, Math.max(0, (far / elapsed - this.speeds[0]) / Math.max(1e-6, this.speeds[1] - this.speeds[0])));
        const light = (typeof level === 'number' ? level : (level[i] ?? 0)) * s * s * (3 - 2 * s);
        data[row + i * 4] = torn ? (now[i * 3] as number) : x0 + dx * f;
        data[row + i * 4 + 1] = torn ? (now[i * 3 + 1] as number) : y0 + dy * f;
        data[row + i * 4 + 2] = torn ? (now[i * 3 + 2] as number) : z0 + dz * f;
        data[row + i * 4 + 3] = torn ? 0 : light;
      }
    }
    return true;
  }

  /** Where point `i` was at `time` and with what light it shed: what the shader reads. */
  at(i: number, time: number, out: Vector3): number {
    const back = Math.min(this.rows - 2, Math.max(0, (this.headTime - time) / this.step));
    const k = Math.floor(back);
    const f = back - k;
    const a = (((this.head - k) % this.rows) + this.rows) % this.rows;
    const b = (((this.head - k - 1) % this.rows) + this.rows) % this.rows;
    const pa = (a * this.points + i) * 4;
    const pb = (b * this.points + i) * 4;
    const d = this.data;
    out.set(0, 0, 0);
    for (let c = 0; c < 3; c++) out.setComponent(c, (d[pa + c] as number) * (1 - f) + (d[pb + c] as number) * f);
    return Math.min(d[pa + 3] as number, d[pb + 3] as number);
  }
}

export interface BodyTrailOptions {
  /** Dots for each instance. */
  readonly count: number;
  /** Seconds a dot hangs before it is shed anew. */
  readonly seconds: number;
  /** How far the water (or the air) carries it by then, world units. */
  readonly spread: number;
  /** How far it rises by then (negative sinks), world units. */
  readonly rise: number;
  /** Body speeds, world units per second, between which the shed light comes up. */
  readonly speeds: readonly [number, number];
  /** Dot diameter in world units, and its light (linear RGB). */
  readonly size: number;
  readonly color: readonly [number, number, number];
  readonly bloom: number;
  readonly twinkle: number;
  /** World size of the body, to tell travel from being put somewhere else. */
  readonly bodySize: number;
  readonly seed: number;
}

/** One body that leaves a trail: its samples (its own meshes) and how much of it is there now. */
export interface TrailBody {
  readonly sets: readonly SurfaceSampleSet[];
  level: number;
}

export interface BodyTrail {
  readonly object: Object3D;
  readonly brightness: { value: number };
  /** Follows the bodies (call once a frame, after posing them). */
  update(time: number): void;
  setPresence(presence: number): void;
  dispose(): void;
}

type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;

/** Trails of all `bodies` of one layer, from the same `emitters` of each. */
export function createBodyTrail(bodies: readonly TrailBody[], emitters: readonly BodyPoint[], o: BodyTrailOptions, time: F): BodyTrail {
  const perBody = emitters.length;
  const points = perBody * bodies.length;
  const followed = bodies.map((b) => new PosedPoints(b.sets, emitters));
  const history = new TrailHistory(points, o.seconds, o.speeds, Math.max(0.5, o.bodySize * 0.5));
  const texture = new DataTexture(history.data, Math.max(1, points), history.rows, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  // Dots of one point are shed evenly through the time they live, so they hang in a thread.
  const each = Math.max(1, Math.round(o.count / Math.max(1, perBody)));
  const count = points * each;
  const extra = new Float32Array(count * 4);
  const rand = seeded(o.seed * 7919);
  let at = 0;
  for (let p = 0; p < points; p++) {
    const offset = rand();
    for (let k = 0; k < each; k++) {
      extra.set([p, (k + offset) / each, rand(), rand()], at * 4);
      at++;
    }
  }
  /** Share of a life that has passed for dot phase 0, seconds since the newest row, and that row. */
  const u = { phase: uniform(0), since: uniform(0), head: uniform(0) };

  const read = (extraNode: V4) => {
    const age = fract(u.phase.add(extraNode.y));
    const back = age.mul(o.seconds).sub(u.since).div(history.step).clamp(0, history.rows - 2);
    const k = floor(back);
    const row = (n: F): V4 => {
      const r = mod(u.head.sub(n).add(history.rows * 2), history.rows);
      return textureLoad(texture, ivec2(int(extraNode.x.add(0.5)), int(r.add(0.5)))) as unknown as V4;
    };
    const newer = row(k as unknown as F);
    const older = row(k.add(1) as unknown as F);
    return { age: age as unknown as F, place: mix(newer.xyz, older.xyz, back.sub(k)) as unknown as V3, light: min(newer.w, older.w) as unknown as F };
  };
  // Both hooks read the same dot: build the lookup once.
  let shared: ReturnType<typeof read> | null = null;
  const of = (extraNode: V4): ReturnType<typeof read> => (shared ??= read(extraNode));

  const eddy = Math.max(1.5, o.spread * 5);
  const cloud: DotCloud = dotCloud({
    positions: new Float32Array(count * 3),
    sizes: o.size,
    extra,
    seed: o.seed,
    bloom: o.bloom,
    name: 'trail:particles',
    position: (d) => {
      const { age, place } = of(d.extra);
      const carried = currents(place.div(eddy) as unknown as V3, time).mul(o.spread).mul(age.mul(age));
      // Each dot also strays a little on its own, or a thread would stay a hairline.
      const turn = d.extra.z.mul(Math.PI * 2);
      const own = vec3(cos(turn), d.extra.w.mul(2).sub(1), sin(turn)).mul(age.mul(0.8).add(0.12)).mul(o.spread * 0.35);
      const world = place.add(carried).add(own).add(vec3(0, age.mul(o.rise), 0));
      return modelWorldMatrixInverse.mul(vec4(world, 1)).xyz as unknown as V3;
    },
    light: (d) => {
      const { age, light } = of(d.extra);
      const fade = smoothstep(0, 0.05, age).mul(max(age.oneMinus(), 0).pow(1.7));
      const twinkle = sin(time.mul(d.seed.mul(6).add(3)).add(d.seed.mul(90))).mul(o.twinkle * 0.5).add(1 - o.twinkle * 0.5);
      return vec3(...o.color).mul(light).mul(fade).mul(twinkle) as unknown as V3;
    },
    scale: (d) => {
      const { age, light } = of(d.extra);
      return smoothstep(0, 0.02, light).mul(age.mul(-0.55).add(1)).mul(d.seed.mul(0.6).add(0.7)) as unknown as F;
    },
  });

  const now = new Float32Array(points * 3);
  const levels = new Float32Array(points);
  /** When a body last left anything. */
  let shed = Number.NEGATIVE_INFINITY;
  return {
    object: cloud.object,
    brightness: cloud.reactive.brightness,
    update(t) {
      if (bodies.some((b) => b.level > 0)) shed = t;
      // Creatures waiting for their call: once the tape is dark from end to end it stays so by itself.
      if (t - shed > (history.rows + 1) * history.step) return;
      followed.forEach((f, b) => {
        const { level } = bodies[b]!;
        // Whatever is not there leaves nothing, wherever it is: no need to pose it.
        if (level > 0) f.write(now.subarray(b * perBody * 3, (b + 1) * perBody * 3));
        levels.fill(level, b * perBody, (b + 1) * perBody);
      });
      if (history.push(t, now, levels)) texture.needsUpdate = true;
      u.phase.value = (t / o.seconds) % 1;
      u.since.value = t - history.headTime;
      u.head.value = history.head;
    },
    setPresence: cloud.setPresence,
    dispose() {
      cloud.dispose();
      texture.dispose();
    },
  };
}
