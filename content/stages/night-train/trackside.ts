import { Group, Vector4 } from 'three/webgpu';
import { abs, cameraPosition, dot, exp, float, floor, fract, int, max, mix, normalize, pow, sin, smoothstep, sqrt, step, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import { clearFront, dotCloud, environmentUniforms, frameUniforms, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { PERIOD, VIEW, shares } from './country';
import { glassHeight, lineside } from './lineside';
import { clamp01, follow, hash2 } from './maths';
import { as, calm, heightNode, inSight, lineOf, node, paint, real, regionNode, releaseLine, tick, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** Dots of frost along each telegraph wire, and the wires' heights over the board's middle. */
  frost: z.number().int().min(0).max(6000).default(1300),
  wires: z.array(z.number()).min(1).max(6).default([2.5, 3.5, 4.4, 5.6]),
  /** How far a wire hangs through between two of its supports, and how bright its frost is. */
  sag: z.number().min(0).default(2.7),
  wireLight: z.number().min(0).default(1.1),
  /** Fence posts beside the line, as the frost on them. */
  fenceLight: z.number().min(0).default(1),
  /** The signal lamps, which stand low over the snow: glass, height over the ground, light at rest and when a landing wakes one, and how long that lasts. */
  glass: zColor.default('#ff2f4c'),
  amber: zColor.default('#ffab4a'),
  lampHeight: z.number().min(0.5).default(2.1),
  rest: z.number().min(0).default(0.24),
  wake: z.number().min(0).default(1.9),
  wakeFor: z.number().positive().default(1.7),
  /** Snow thrown up beside the rails by a landing: light, height in units, and life in seconds. */
  puff: z.number().min(0).default(0.95),
  puffHeight: z.number().positive().default(4.4),
  puffFor: z.number().positive().default(1.9),
  /** What is left of the light straight behind the board. */
  calm: z.number().min(0).max(1).default(0.14),
  /** While things are drawn as 3D models: how tall the telegraph poles are, how far their wires hang through, and times the size of the lamps. */
  real: z.object({ pole: z.number().positive().default(13.2), sag: z.number().min(0).default(1.7), lamp: z.number().positive().default(1.5) }).prefault({}),
});
type Params = z.infer<typeof schema>;

/** Distances from the board plane: the telegraph line, the fence, the signal lamps. */
export const WIRE_AWAY = 15.5;
export const FENCE_AWAY = 7.5;
export const LAMP_AWAY = 13;
/** Lamps in play, evenly spaced along their own stretch of line, which is longer than the picture is wide there. */
export const LAMPS = 4;
export const LAMP_STRETCH = PERIOD / 60;
export const LAMP_GAP = LAMP_STRETCH / LAMPS;
/** Supports of the wires in one period. */
const SUPPORTS = 192;
const SPAN = PERIOD / SUPPORTS;
const WIRE_STRETCH = SPAN * 3;
const POST_GAP = PERIOD / 960;
const POST_STRETCH = POST_GAP * 12;
/** Puffs of snow in the air at once, dots in each, where they rise, and the share of our speed at which they fall behind (the train's own wind draws them along). */
export const PUFFS = 6;
const PUFF_DOTS = 150;
const PUFF_AWAY = 8;
const PUFF_LAG = 0.6;

const WIRE = 0;
const INSULATOR = 1;
const POST = 2;
const LENS = 3;
const HALO = 4;
const POOL = 5;
const FLAKE = 6;
const PUFF = 7;
const SHINE = 8;
/** Grains of snow lit by each lamp, and flakes that fall through its light. */
const GRAINS = 110;
const FLAKES = 34;

/** Where a lamp is in view after `distance` units of travel. */
export const lampAt = (i: number, distance: number): number => ((((((i + 0.5) / LAMPS - distance / LAMP_STRETCH) % 1) + 1) % 1) - 0.5) * LAMP_STRETCH;

/** The lamp that answers a landing on a side of the board: in the open part of that side, and the longest to stay there. */
export function answeringLamp(distance: number, side: -1 | 1, away = LAMP_AWAY): number {
  let best = 0;
  let least = Infinity;
  // They drift to the left, so on either side the one a little to the right of the middle stays in view longest.
  const wish = (side < 0 ? -0.48 : 0.62) * (away + VIEW);
  for (let i = 0; i < LAMPS; i++) {
    const miss = Math.abs(lampAt(i, distance) - wish);
    if (miss < least) {
      least = miss;
      best = i;
    }
  }
  return best;
}

/**
 * Where the snow is stirred for a landing in a column (0..10): beside the board on the side the
 * piece came down, on the right further out, since from there the land carries it back towards the
 * board.
 */
export function puffAt(column: number): { x: number; away: number } {
  const off = Math.abs(column - 5);
  return { x: column < 5 ? -14 - off * 0.6 : 21 + off * 0.6, away: PUFF_AWAY + off * 0.3 };
}

/** A lamp's light as it answers: up in a tenth of a second and slowly down again, never quicker. */
export class LampGlow {
  readonly level = new Float32Array(LAMPS);
  private readonly aim = new Float32Array(LAMPS);

  wake(i: number, strength: number): void {
    this.aim[i] = Math.max(this.aim[i]!, strength);
  }

  step(dt: number, seconds: number): void {
    for (let i = 0; i < LAMPS; i++) {
      const aim = this.aim[i]!;
      const now = this.level[i]!;
      this.level[i] = now + (aim - now) * follow(dt, aim > now ? 0.11 : seconds * 0.55);
      // The wish itself fades, so a lamp never snaps back.
      this.aim[i] = aim * Math.exp(-dt / (seconds * 0.5));
    }
  }
}

/**
 * The near edge of the country: telegraph wires that rise and fall as frost, fence posts, and the
 * line's signal lamps in ruby glass. A landing wakes the next lamp on its side and stirs the snow
 * beside the rails.
 */
export const tracksideLayer: ComponentFactory<Params> = {
  type: 'nightTrainTrackside',
  version: 1,
  description: 'Beside the line: telegraph wires and fence posts as frost, ruby signal lamps that answer a landing, and snow stirred from the rails.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    // Real poles, posts and lamps for whoever has things drawn as 3D models: then the dots are only the lamps' light and the snow.
    const solid = ctx.quality.objects === 'solid';
    const lampHeight = solid ? glassHeight(p.real.lamp) : p.lampHeight;
    const density = Math.min(1.3, Math.max(0.35, ctx.quality.particles)) * (ctx.quality.detail === 'low' ? 0.6 : 1);
    const perWire = Math.round(p.frost * density);
    const n = (solid ? 0 : p.wires.length * (perWire + 9) + 12 * 13 + Math.round(620 * density)) + LAMPS * ((solid ? 3 : 4) + GRAINS + FLAKES) + PUFFS * PUFF_DOTS;
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const rnd = seeded(521);
    let at = 0;
    const put = (role: number, home: readonly [number, number, number], size: number, which: number): void => {
      positions.set(home, at * 3);
      sizes[at] = size;
      extra.set([role, which, rnd(), rnd()], at * 4);
      extraB.set([rnd(), rnd(), rnd(), rnd()], at * 4);
      at++;
    };
    if (!solid) p.wires.forEach((y, w) => {
      const away = WIRE_AWAY + (w % 2) * 0.9;
      for (let i = 0; i < perWire; i++) put(WIRE, [(i + rnd()) / perWire, y, away], 0.066 + 0.07 * rnd() * rnd(), w);
      // Glass insulators, where a wire is held.
      for (let k = 0; k < 9; k++) put(INSULATOR, [(Math.floor(k / 3) + 0.5) / 3, y + 0.05 + (k % 3) * 0.09, away], 0.1, w);
    });
    if (!solid) for (let post = 0; post < 12; post++) for (let k = 0; k < 13; k++) put(POST, [(post + 0.5) / 12, k < 9 ? k / 9 : 1 + (k - 9) * 0.03, FENCE_AWAY], k < 9 ? 0.095 : 0.12, post);
    if (!solid) for (let i = 0; i < Math.round(620 * density); i++) put(POST, [rnd(), i % 2 ? 0.42 : 0.82, FENCE_AWAY], 0.05, -1);
    for (let l = 0; l < LAMPS; l++) {
      if (!solid) put(LENS, [0, 0, 0], 0.5, l);
      put(HALO, [0, 0, 0], 3.6, l);
      // Its light on the snow: two flat, soft pools (`home.y`: how far they are drawn out along the line) and the grains that glitter in them.
      put(SHINE, [0, 3.4, 0.4], 1.5, l);
      put(SHINE, [0, 9, 0], 2.1, l);
      for (let k = 0; k < GRAINS; k++) {
        const r = Math.pow(rnd(), 0.75) * 7.5;
        const a = rnd() * Math.PI * 2;
        put(POOL, [Math.cos(a) * r, r, Math.sin(a) * r * 0.85], 0.1 + rnd() * rnd() * 0.14, l);
      }
      for (let k = 0; k < FLAKES; k++) put(FLAKE, [(rnd() - 0.5) * 6.4, rnd(), (rnd() - 0.5) * 3.4], 0.07 + rnd() * 0.05, l);
    }
    for (let b = 0; b < PUFFS; b++) for (let k = 0; k < PUFF_DOTS; k++) put(PUFF, [(rnd() + rnd() - 1) * 2.6, Math.pow(rnd(), 1.5), (rnd() - 0.5) * 2.4], 0.08 + rnd() * rnd() * 0.14, b);

    const time = as<F>(frameUniforms.time);
    const glow = uniform(new Vector4());
    const puffs = Array.from({ length: PUFFS }, () => new Vector4(0, 1e3, 0, 0));
    const puffNode = uniformArray(puffs, 'vec4');
    const glass = paint(p.glass);
    const amber = paint(p.amber);
    const is = (v: F, k: number): F => as<F>(float(1).sub(v.sub(k).abs().min(1)));
    let found = { color: vec3(0, 0, 0) as unknown as V3, size: float(1) as unknown as F, stretch: vec3(0, 0, 0) as unknown as V3 };
    const inverse = (length: number): number => 1 / length;

    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      extraB,
      seed: 521,
      minPixels: 1.1,
      haze: { color: '#000000', density: 0.0008 },
      bloom: 0.3,
      renderOrder: -6,
      name: 'night-train:trackside:particles',
      position: (dt) => {
        const role = as<F>(dt.extra.x);
        const which = as<F>(dt.extra.y);
        const wire = is(role, WIRE);
        const insulator = is(role, INSULATOR);
        const post = is(role, POST);
        const lens = is(role, LENS);
        const halo = is(role, HALO);
        const pool = is(role, POOL);
        const flake = is(role, FLAKE);
        const puff = is(role, PUFF);
        const shine = is(role, SHINE);
        const lamp = as<F>(lens.add(halo).add(pool).add(flake).add(shine));

        // What stands along the line comes round on its own stretch of it.
        const back = as<F>(wire.add(insulator).mul(inverse(WIRE_STRETCH)).add(post.mul(inverse(POST_STRETCH))).add(lamp.mul(inverse(LAMP_STRETCH))).add(puff));
        const home = as<F>(mix(as<F>(dt.home.x), as<F>(which.add(0.5).div(LAMPS)), lamp).mul(float(1).sub(puff)));
        const standing = home.sub(u.along.mul(back)).fract().sub(0.5).div(back).mul(float(1).sub(puff));
        const P = as<V4>(puffNode.element(int(which.max(0).min(PUFFS - 1))));
        const age = as<F>(P.y);
        const life = age.div(as<F>(dt.extraB.x.mul(0.5).add(0.55)).mul(p.puffFor)).clamp(0, 1);
        const x = as<F>(
          standing
            .add(dt.home.x.mul(pool.add(flake)))
            .add(P.x.add(dt.home.x.mul(life.mul(1.5).add(0.5))).mul(puff)),
        );
        const s = as<F>(x.add(u.along));

        // Wires: parabolas from support to support, trembling a little in the wind.
        const along = fract(s.div(SPAN));
        const hang = along.mul(float(1).sub(along)).mul(4);
        const reach = floor(s.div(SPAN)).mod(SUPPORTS);
        const tremble = sin(time.mul(1.1).add(reach.mul(2.1)).add(which)).mul(hang).mul(0.07);
        const wireY = dt.home.y.sub(hang.mul(which.mul(0.16).add(1)).mul(p.sag)).add(tremble);

        const away = as<F>(
          dt.home.z
            .mul(wire.add(insulator).add(post))
            .add(float(LAMP_AWAY).mul(lamp))
            .add(dt.home.z.mul(pool.add(flake).add(shine)))
            .add(P.w.add(dt.home.z).mul(puff)),
        );
        const region = regionNode(line, x, as<F>(away.add(VIEW)));
        const ground = heightNode(line, s, away, region);

        // Every post has a height and a lean of its own.
        const number = floor(s.div(POST_GAP));
        const single = step(0, which);
        const own = node(hash2(real(number.mod(960)), real(float(3)))).sub(0.5).mul(single).add(0.5);
        const postY = dt.home.y.mul(own.mul(0.7).add(1.7)).add(0.1).sub(float(1).sub(single).mul(fract(s.div(POST_GAP)).mul(float(1).sub(fract(s.div(POST_GAP)))).mul(0.5)));
        const lean = own.sub(0.5).mul(0.34).mul(dt.home.y).mul(single);

        const lampY = as<F>(ground.add(lampHeight));
        const drop = fract(dt.home.y.add(time.mul(0.16)));
        const throwUp = life.mul(float(2).sub(life)).mul(dt.home.y).mul(p.puffHeight).mul(P.z);
        const y = as<F>(
          wireY
            .mul(wire)
            .add(dt.home.y.mul(insulator))
            .add(ground.add(postY).mul(post))
            .add(lampY.mul(lens.add(halo)))
            .add(ground.add(0.12).mul(pool.add(shine)))
            .add(max(lampY.add(3).sub(drop.mul(7)), ground.add(0.05)).mul(flake))
            .add(ground.max(-13.4).add(0.1).add(throwUp).mul(puff)),
        );
        const at = as<V3>(vec3(x.add(lean), y, away.negate()));

        // Light. Frost glints where a wire turns just so between the moon and the eye.
        const w = shares(real(region)).map((r) => node(r));
        const eye = as<V3>(normalize(cameraPosition.sub(at)));
        const half = as<V3>(normalize(as<V3>(u.moon).add(eye)));
        const slope = float(1).sub(along.mul(2)).mul(-4 * p.sag).div(SPAN);
        const run = as<V3>(normalize(vec3(1, slope, 0)));
        const sheen = pow(float(1).sub(dot(run, half).mul(dot(run, half))), 34);
        const moonOnWire = sheen.mul(1.5).add(0.32).mul(u.moonlight.mul(0.75).add(0.25));
        const crystal = smoothstep(0.05, 0, abs(fract(dt.extraB.y.mul(31).add(x.mul(0.045).mul(dt.extraB.z.add(0.6)))).sub(0.5))).mul(1.6);
        const hasWires = float(1).sub(w[4]!.mul(0.75));
        const wireLight = u.color.snow.mul(moonOnWire.add(crystal.mul(dt.extraB.w)).mul(p.wireLight).mul(hasWires).mul(environmentUniforms.music.motion.mul(0.35).add(0.9)));
        const insulatorLight = mix(u.color.glint, vec3(0.45, 1, 0.9), 0.35).mul(0.42).mul(hasWires);
        const hasFence = w[0]!.add(w[1]!).add(w[2]!.mul(0.4)).add(w[3]!.mul(0.5)).add(w[5]!.mul(0.55));
        const cap = smoothstep(0.86, 1, dt.home.y).mul(single);
        const postLight = u.color.snow.mul(cap.mul(0.75).add(0.4).add(crystal.mul(0.4))).mul(p.fenceLight).mul(hasFence).mul(mix(float(0.42), float(1), single));

        // Lamps: ruby, every fourth amber. At rest a spark in the glass, awake a glow on the snow.
        const bright = as<F>(dot(glow, chosen(which)));
        const level = bright.mul(p.wake).add(p.rest);
        const lampColor = as<V3>(mix(glass, amber, is(which, 2)));
        const falloff = exp(dt.home.y.mul(-0.42));
        const flakeR = sqrt(dt.home.x.mul(dt.home.x).add(dt.home.z.mul(dt.home.z)).add(drop.mul(7).sub(3).mul(drop.mul(7).sub(3))));
        const lampLight = lampColor.mul(
          lens
            .mul(level.mul(1.25).add(0.4))
            .add(halo.mul(level).mul(0.06))
            .add(shine.mul(level).mul(0.09))
            .add(pool.mul(level).mul(falloff).mul(dt.extraB.x.mul(1.1).add(0.5)))
            .add(flake.mul(level).mul(exp(flakeR.mul(-0.75))).mul(0.95).mul(smoothstep(0, 0.12, drop)).mul(smoothstep(1, 0.8, drop))),
        );
        const powder = life.mul(9).min(1).mul(pow(float(1).sub(life), 1.5)).mul(P.z).mul(p.puff);
        const puffLight = mix(u.color.snow, amber, 0.16).mul(powder);
        found = {
          color: as<V3>(wireLight.mul(wire).add(insulatorLight.mul(insulator)).add(postLight.mul(post)).add(lampLight).add(puffLight.mul(puff))),
          size: as<F>(float(1).add(bright.mul(lens).mul(0.35)).add(life.mul(puff).mul(1.4))),
          // What runs past close by draws out along the line, as far as it moves in a fiftieth of a second.
          stretch: as<V3>(vec3(u.speed.mul(1 / 50).mul(post.mul(single).add(pool.mul(0.5)).add(puff.mul(0.6)).add(insulator)).add(dt.home.y.mul(shine)), 0, 0)),
        };
        return at;
      },
      light: (_dt, at) => as<V3>(found.color.mul(clearFront(at).mul(0.8).add(1)).mul(calm(at, p.calm)).mul(u.gain)),
      scale: () => found.size,
      stretch: () => found.stretch,
    });

    const group = new Group();
    group.name = 'night-train:trackside';
    const things = solid
      ? await lineside(ctx, line, {
          wireAway: WIRE_AWAY,
          fenceAway: FENCE_AWAY,
          lampAway: LAMP_AWAY,
          lamps: LAMPS,
          lampStretch: LAMP_STRETCH,
          pole: p.real.pole,
          sag: p.real.sag,
          wireLight: p.wireLight,
          lamp: p.real.lamp,
          calm: p.calm,
          glass: (which) => as<V3>(mix(glass, amber, is(which, 2)).mul(dot(glow, chosen(which)).mul(p.wake).add(p.rest)).mul(1.1)),
        })
      : null;
    if (things) group.add(things.group);
    group.add(cloud.object);
    const sight = inSight(line, group);
    const glows = new LampGlow();
    let next = 0;
    let lastHard = -9;
    const stir = (column: number, strength: number): void => {
      const { x, away } = puffAt(column);
      puffs[next]!.set(x, 0, strength, away);
      next = (next + 1) % PUFFS;
    };

    return {
      object: group,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        sight.look();
        glows.step(frame.dt, p.wakeFor);
        glow.value.set(glows.level[0]!, glows.level[1]!, glows.level[2]!, glows.level[3]!);
        for (const b of puffs) {
          b.y = Math.min(1e3, b.y + frame.dt);
          b.x -= line.journey.speed * PUFF_LAG * frame.dt;
        }
      },
      onGameEvent(e) {
        const events = 0.35 + 0.65 * frameUniforms.worldEvents.value;
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const column = e.column ?? 5;
          const side = column < 5 ? -1 : 1;
          if (e.kind === 'hardDrop') {
            lastHard = frameUniforms.time.value;
            stir(column, clamp01(0.6 + e.rows * 0.03) * events);
          } else {
            glows.wake(answeringLamp(line.journey.distance, side), events * Math.min(1, frameUniforms.flashLimit.value + 0.25));
            if (frameUniforms.time.value - lastHard > 0.3) stir(column, 0.55 * events);
          }
        } else if (e.kind === 'clear') {
          for (let i = 0; i < LAMPS; i++) glows.wake(i, (0.35 + 0.12 * e.lines) * events);
        }
      },
      setPresence(v) {
        cloud.setPresence(v);
        things?.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        things?.dispose();
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};

/** 1 in the component of a lamp's own number: picks its light out of the four. */
function chosen(which: F): V4 {
  const one = (k: number): F => as<F>(max(float(1).sub(which.sub(k).abs()), 0));
  return as<V4>(vec4(one(0), one(1), one(2), one(3)));
}
