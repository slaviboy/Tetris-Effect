import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, Vector3, type Node, type Object3D } from 'three/webgpu';
import { abs, attribute, cameraPosition, dot as product, exp, float, max, mix, mrt, normalize, positionWorld, reflect, sin, smoothstep, step as from, uniform, varying, vec3, vec4 } from 'three/tsl';
import { dotCloud, environmentUniforms, fishBody, fishPicture, floatUniform, linear, poseFish, revealMask, scaledCount, seeded, shoalOf, z, zColor, zVec3, type ComponentFactory, type FishBody } from '@prismfall/sdk';
import { ballPoint, inShader as m, shyFrom, type F, type Hunter, type V3, type Vec } from './water';

type V2 = Node<'vec2'>;
type V4 = Node<'vec4'>;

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
  /**
   * The same shoal for a player who has things drawn as solid 3D models: the scan of a sardine
   * (`scripts/fish-model.ts`), fewer of them (`share`) and a little larger, `length` world units each.
   */
  solid: z
    .object({
      src: z.string().default('/content/shared/creatures/sardine.glb'),
      share: z.number().positive().max(1).default(0.6),
      length: z.number().positive().default(0.95),
      light: z.number().min(0).default(1.6),
    })
    .prefault({}),
  seed: z.number().default(3),
});
type Params = z.infer<typeof schema>;

/** The ball as it is drawn. */
interface Shoal {
  readonly object: Object3D;
  setPresence(v: number): void;
  dispose(): void;
}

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
 * tail, and the fish that shy away flash their flanks. In dots each is a stroke of light; drawn as
 * solid models each is a scanned sardine.
 */
export const baitBall: ComponentFactory<Params> = {
  type: 'blackwaterBaitBall',
  version: 1,
  description: 'A bait ball: thousands of fish circling as one, that opens around the hunter swimming through it.',
  schema,
  async create(ctx, p) {
    const solid = ctx.quality.objects === 'solid';
    const n = Math.max(1, scaledCount(p.count * (solid ? p.solid.share : 1), ctx.quality.detail, ctx.quality.particles));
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
    const swim = (own: V4, time: F, hunter: unknown): { at: Vec<F>; alarm: F } => {
      const at = ballPoint(m, m.num(p.radius), { lat: node(own.x), start: node(own.y), shell: node(own.z), turn: node(own.w) }, time);
      if (!p.hunter) return { at, alarm: m.num(0) };
      const h: Hunter<F> = { snout: v(hunter), way: v(way), girth: m.num(p.hunter.girth), wake: m.num(p.hunter.wake) };
      return shyFrom(m, at, h);
    };
    const moon = new Vector3(...p.light).normalize();
    const dark = linear(p.color);
    const lit = linear(p.lit);
    const flash = linear(p.flash);
    /** How far a place in the ball lies towards the moon (0..1), and the light on a flank there that turns into it. */
    const shine = (at: V3, seed: F, alarm: F): { side: F; body: V3; bright: F } => {
      const side = at.div(p.radius).dot(vec3(moon.x, moon.y, moon.z)).mul(0.5).add(0.5).clamp(0, 1);
      const body = mix(vec3(dark.x, dark.y, dark.z), vec3(lit.x, lit.y, lit.z), side.pow(1.4)).mul(side.mul(0.85).add(0.3)).mul(seed.mul(0.7).add(0.55));
      // Flanks catch the light one after the other as the shoal turns.
      const band = sin(at.x.mul(0.9).add(at.y.mul(1.7)).sub(at.z.mul(0.6)).div(p.radius).mul(2.2).sub(clock.mul(p.wave.pace * Math.PI * 2)).add(seed.mul(0.7)));
      const sweep = exp(band.sub(1).div(0.16)).mul(p.wave.strength).mul(u.wave);
      const bright = sweep.add(alarm.mul(1.7)).mul(side.mul(0.6).add(0.4));
      return { side: side as unknown as F, body: body as unknown as V3, bright: bright as unknown as F };
    };
    let alarm: F = m.num(0);
    const shoal = solid ? await sardines() : strokes();

    /** Every fish a stroke of light. */
    function strokes(): Shoal {
      const cloud = dotCloud({
        positions: new Float32Array(n * 3),
        sizes,
        extra: fish,
        seed: p.seed,
        bloom: p.bloom,
        near: [4, 12],
        position: (dot) => {
          const now = swim(dot.extra, clock as unknown as F, snout);
          alarm = now.alarm;
          return vec3(now.at[0], now.at[1], now.at[2]) as unknown as V3;
        },
        stretch: (dot, at) => {
          const then = swim(dot.extra, m.sub(clock as unknown as F, m.num(step)), before).at;
          const moved = at.sub(vec3(then[0], then[1], then[2]));
          // As long as a fish, whatever its speed (a little longer when it bolts).
          return moved.normalize().mul(p.length).add(moved.mul(0.25)) as unknown as V3;
        },
        light: (dot, at) => {
          const { body, bright } = shine(at as unknown as V3, dot.seed as unknown as F, alarm);
          return varying(body.add(vec3(flash.x, flash.y, flash.z).mul(bright)).mul(u.brightness).mul(p.brightness)) as unknown as V3;
        },
        name: 'baitBall:particles',
      });
      return cloud;
    }

    /** Every fish a sardine: its own picture, silver flanks that mirror the light from above and flash as they turn. */
    async function sardines(): Promise<Shoal> {
      const file: FishBody = fishBody((await ctx.assets.loadGLTF(p.solid.src)).scene, ctx.quality.detail === 'low' ? 'far' : 'middle');
      const geometry = shoalOf(file, n, { extra: { data: fish, size: 4 }, own: { data: Float32Array.from({ length: n * 2 }, () => rand()), size: 2 } });
      const extra = attribute('extra', 'vec4') as unknown as V4;
      const own = attribute('own', 'vec2') as unknown as V2;
      const now = swim(extra, clock as unknown as F, snout);
      const then = swim(extra, m.sub(clock as unknown as F, m.num(step)), before).at;
      const at = vec3(now.at[0], now.at[1], now.at[2]) as unknown as V3;
      const pose = poseFish({
        at,
        ahead: normalize(at.sub(vec3(then[0], then[1], then[2]))) as unknown as V3,
        // Never quite straight up: one that dives would not know which way its back turns.
        up: vec3(0.03, 1, 0.14) as unknown as V3,
        length: own.y.mul(0.5).add(0.75).mul(p.solid.length) as unknown as F,
        beat: clock.mul(13).add(own.x.mul(Math.PI * 2)) as unknown as F,
        swing: 0.07,
      });
      const presence = floatUniform(1);
      const material = new MeshBasicNodeMaterial();
      material.positionNode = pose.position;
      const picture = fishPicture(file.map);
      const light = shine(at, own.x as unknown as F, now.alarm);
      const turned = normalize(varying(pose.normal)) as unknown as V3;
      const toEye = normalize(cameraPosition.sub(positionWorld)) as unknown as V3;
      const facing = product(turned, toEye);
      const face = turned.mul(from(0, facing).mul(2).sub(1)) as unknown as V3;
      const marks = product(picture.color, vec3(0.25, 0.5, 0.25));
      const silver = smoothstep(0.1, 0.42, marks);
      // A mirror for what is above: it shows the moonlit water when it leans back, the deep when it does not.
      const above = smoothstep(-0.35, 0.75, reflect(toEye.negate(), face).y);
      const skin = varying(light.body).mul(marks.mul(face.y.mul(0.35).add(0.75)).add(silver.mul(above).mul(0.55)));
      const bright = vec3(flash.x, flash.y, flash.z).mul(varying(light.bright)).mul(silver.mul(abs(facing).mul(0.7).add(0.3)));
      const dusk = mix(float(0.75), float(1), environmentUniforms.daylight);
      const all = skin.add(bright.mul(0.7)).mul(p.solid.light * p.brightness).mul(u.brightness).mul(dusk);
      material.colorNode = vec4(all, 1);
      material.mrtNode = mrt({ emissive: vec4(max(all, 0).mul(p.bloom), 1) });
      material.opacityNode = revealMask(presence).mul(from(0.5, picture.there));
      material.alphaTest = 0.5;
      material.side = DoubleSide;
      material.userData.ownNight = true;
      const mesh = new Mesh(geometry, material);
      mesh.name = 'baitBall';
      mesh.frustumCulled = false;
      return {
        object: mesh,
        setPresence(v2) {
          presence.value = v2;
          mesh.visible = v2 > 0.01;
        },
        dispose() {
          geometry.dispose();
          material.dispose();
          ctx.assets.release(p.solid.src);
        },
      };
    }

    const group = new Group();
    const home = new Vector3(...p.center);
    group.position.copy(home);
    group.add(shoal.object);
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
        shoal.setPresence(v2);
      },
      dispose() {
        shoal.dispose();
      },
    };
  },
};
