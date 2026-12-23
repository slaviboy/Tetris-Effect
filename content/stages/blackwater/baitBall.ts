import { Group, Vector3, type Object3D } from 'three/webgpu';
import { exp, mix, sin, uniform, varying, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, linear, scaledCount, seeded, z, zColor, zVec3, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { ballPoint, inShader as m, shyFrom, type F, type Hunter, type V3, type Vec } from './water';

const schema = z.object({
  count: z.number().int().min(10).max(40_000).default(9000),
  center: zVec3,
  radius: z.number().positive().default(10),
  /** World units a second the fish swim. */
  speed: z.number().positive().default(3.2),
  /** Thickness and length of a fish. */
  size: z.number().positive().default(0.075),
  length: z.number().min(0).default(0.42),
  /** Away from the light, towards it, and where a flank catches it as the shoal turns. */
  color: zColor.default('#1f5fd0'),
  lit: zColor.default('#7fd2ff'),
  flash: zColor.default('#e6fbff'),
  brightness: z.number().min(0).default(0.6),
  bloom: z.number().min(0).default(0.12),
  /** The moon, seen from the shoal. */
  light: zVec3.default([0.1, 1, 0.35]),
  /** Bands of flashing flanks that sweep over the ball: light they add, and how many start in a second. */
  wave: z.object({ strength: z.number().min(0).default(1.4), pace: z.number().min(0).default(0.21) }).prefault({}),
  /** The hunter it opens for: a `model` layer of this world, how far its snout is ahead of its place and how high its body over it. */
  hunter: z.object({ layer: z.string(), child: z.number().int().min(0).default(0), snout: z.number().default(4), height: z.number().default(0), girth: z.number().positive().default(3.6), wake: z.number().positive().default(15) }).optional(),
  seed: z.number().default(3),
});
type Params = z.infer<typeof schema>;

/** The fish of a ball: latitude (sine), start, shell and turning speed, four numbers each. */
export function baitfish(count: number, radius: number, speed: number, seed: number): Float32Array {
  const rand = seeded(seed * 7001);
  const out = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const lat = rand() * 2 - 1;
    // Most of them near the skin, and hardly any at the very heart of it.
    const shell = 0.34 + 0.66 * rand() ** 0.42;
    const flat = Math.sqrt(1 - lat * lat);
    out.set([lat * 0.985, rand() * Math.PI * 2, shell, ((0.8 + 0.4 * rand()) * speed) / (radius * Math.max(0.42, flat * shell))], i * 4);
  }
  return out;
}

/** How a hunter's place becomes the shoal's: smoothed, with the way it goes. Pure, for its test. */
export class HunterTrack {
  readonly snout = new Vector3(0, 0, 1e4);
  readonly before = new Vector3(0, 0, 1e4);
  readonly way = new Vector3(0, 0, 1);
  private readonly last = new Vector3();
  private seen = false;

  /** `at` relative to the ball's centre; `step` is the time between `before` and `snout`. */
  update(at: Vector3 | null, dt: number, ahead: number, step: number): void {
    if (!at) {
      this.seen = false;
      this.snout.set(0, 0, 1e4);
      this.before.copy(this.snout);
      return;
    }
    if (this.seen && dt > 1e-5) {
      const moved = at.clone().sub(this.last);
      const speed = moved.length() / dt;
      if (speed > 0.05 && speed < 200) {
        moved.normalize();
        // It turns no faster than it swims: the hollow behind it must not swing about.
        this.way.lerp(moved, 1 - Math.exp(-dt / 0.25)).normalize();
        this.snout.copy(at).addScaledVector(this.way, ahead);
        this.before.copy(this.snout).addScaledVector(this.way, -speed * step);
      }
    } else {
      this.snout.copy(at).addScaledVector(this.way, ahead);
      this.before.copy(this.snout);
    }
    this.last.copy(at);
    this.seen = true;
  }
}

/**
 * A bait ball: thousands of small fish circling as one body that leans and bulges and is wrung by
 * the currents. Where its hunter goes through, it opens ahead of the snout and closes behind the
 * tail, and the fish that shy away flash their flanks.
 */
export const baitBall: ComponentFactory<Params> = {
  type: 'blackwaterBaitBall',
  version: 1,
  description: 'A bait ball in dots: thousands of fish circling as one, that opens around the hunter swimming through it.',
  schema,
  create(ctx, p) {
    const n = Math.max(1, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const fish = baitfish(n, p.radius, p.speed, p.seed);
    const rand = seeded(p.seed * 311);
    const sizes = new Float32Array(n);
    for (let i = 0; i < n; i++) sizes[i] = p.size * (0.75 + 0.6 * rand());
    const u = { brightness: floatUniform(1), wave: floatUniform(1), pace: floatUniform(ctx.quality.reducedMotion ? 0.6 : 1) };
    const clock = uniform(p.seed * 13.7);
    const track = new HunterTrack();
    const snout = uniform(track.snout);
    const before = uniform(track.before);
    const way = uniform(track.way);
    const v = (x: unknown): Vec<F> => {
      const w = x as V3;
      return [w.x as unknown as F, w.y as unknown as F, w.z as unknown as F];
    };
    const node = (x: unknown): F => x as F;
    const step = 0.12;
    const swim = (dot: DotNodes, time: F, hunter: unknown): { at: Vec<F>; alarm: F } => {
      const at = ballPoint(m, m.num(p.radius), { lat: node(dot.extra.x), start: node(dot.extra.y), shell: node(dot.extra.z), turn: node(dot.extra.w) }, time);
      if (!p.hunter) return { at, alarm: m.num(0) };
      const h: Hunter<F> = { snout: v(hunter), way: v(way), girth: m.num(p.hunter.girth), wake: m.num(p.hunter.wake) };
      return shyFrom(m, at, h);
    };
    const moon = new Vector3(...p.light).normalize();
    const dark = linear(p.color);
    const lit = linear(p.lit);
    const flash = linear(p.flash);
    let alarm: F = m.num(0);
    const cloud = dotCloud({
      positions: new Float32Array(n * 3),
      sizes,
      extra: fish,
      seed: p.seed,
      bloom: p.bloom,
      near: [4, 12],
      position: (dot) => {
        const now = swim(dot, clock as unknown as F, snout);
        alarm = now.alarm;
        return vec3(now.at[0], now.at[1], now.at[2]) as unknown as V3;
      },
      stretch: (dot, at) => {
        const then = swim(dot, m.sub(clock as unknown as F, m.num(step)), before).at;
        const moved = at.sub(vec3(then[0], then[1], then[2]));
        // As long as a fish, whatever its speed (a little longer when it bolts).
        return moved.normalize().mul(p.length).add(moved.mul(0.25)) as unknown as V3;
      },
      light: (dot, at) => {
        const side = at.div(p.radius).dot(vec3(moon.x, moon.y, moon.z)).mul(0.5).add(0.5).clamp(0, 1);
        const body = mix(vec3(dark.x, dark.y, dark.z), vec3(lit.x, lit.y, lit.z), side.pow(1.4)).mul(side.mul(0.85).add(0.3)).mul(dot.seed.mul(0.7).add(0.55));
        // Flanks catch the light one after the other as the shoal turns.
        const band = sin(at.x.mul(0.9).add(at.y.mul(1.7)).sub(at.z.mul(0.6)).div(p.radius).mul(2.2).sub(clock.mul(p.wave.pace * Math.PI * 2)).add(dot.seed.mul(0.7)));
        const sweep = exp(band.sub(1).div(0.16)).mul(p.wave.strength).mul(u.wave);
        const bright = sweep.add(alarm.mul(1.7)).mul(side.mul(0.6).add(0.4));
        return varying(body.add(vec3(flash.x, flash.y, flash.z).mul(bright)).mul(u.brightness).mul(p.brightness)) as unknown as V3;
      },
      name: 'baitBall:particles',
    });
    const group = new Group();
    const home = new Vector3(...p.center);
    group.position.copy(home);
    group.add(cloud.object);
    const at = new Vector3();
    let time = 0;
    return {
      object: group,
      reactive: { brightness: u.brightness, wave: u.wave, pace: u.pace },
      update(frame) {
        const dt = frame.dt * u.pace.value;
        time += dt;
        clock.value += dt;
        // The whole ball wanders a little.
        group.position.set(home.x + 1.4 * Math.sin(time * 0.11), home.y + 1.1 * Math.sin(time * 0.083 + 1.3), home.z + 1.6 * Math.sin(time * 0.071 + 2.6));
        if (!p.hunter) return;
        const layer: Object3D | null = ctx.layer?.(p.hunter.layer) ?? null;
        const body = layer?.children[p.hunter.child] ?? null;
        if (body && body.visible) {
          body.getWorldPosition(at);
          at.y += p.hunter.height;
          at.sub(group.getWorldPosition(new Vector3()));
          track.update(at, frame.dt, p.hunter.snout, step);
        } else track.update(null, frame.dt, 0, step);
      },
      setPresence(v2) {
        cloud.setPresence(v2);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
