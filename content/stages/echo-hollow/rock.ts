import { Color, Group, type Object3D } from 'three/webgpu';
import { abs, clamp, exp, float, floor, fract, length, max, mix, pow, sin, smoothstep, step, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, floatUniform, scaledCount, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { settled } from './colony';
import { answering, clearPulse, landingFrom, type Answers } from './echo';
import { EYE } from './field';
import { acrossOf, survey, type Scan } from './scan';
import { ACROSS, CHANCE, FRONT, LEVEL, OWN_WAY, SPELL, WANDER, type SeepShape } from './seep';
import { sightOf } from './sight';
import { cast, echoLight, hollow, HOLLOW_DEFAULTS, inSlices, lampLight, lit, other, pixelsAt, release, showSight, unmirror, water, zEcho, type EchoNodes, type F, type Hollow, type Stops, type V3 } from './shared';
import { solidRock, zStone } from './stone';

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const zPair = z.tuple([z.number(), z.number()]);
const zAnswer = z.object({ strength: z.number().min(0).max(4), reach: z.number().min(0).max(900), linger: z.number().min(0.05).max(20) });

const schema = z.object({
  seed: z.number().int().default(HOLLOW_DEFAULTS.seed),
  /** Height of the lake. */
  lake: z.number().default(HOLLOW_DEFAULTS.lake),
  /** Points of the survey at High detail, reflections included. */
  count: z.number().int().min(500).max(200_000).default(104_000),
  /** The picture surveyed, as tangents from the eye: a little more than a 21:9 screen, for the camera's sway. */
  picture: z.object({ side: z.number().min(0.3).max(2), down: z.number().min(0.1).max(1.5), up: z.number().min(0.1).max(1.5) }).default({ side: 0.97, down: 0.435, up: 0.39 }),
  /** Between these tangents from the middle the cave comes up from `calmLight` to its full light, and the points from `calmShare` to full number: nothing behind the board competes with it. */
  calm: zPair.default([0.2, 0.37]),
  calmLight: z.number().min(0).max(1).default(0.34),
  /** The same where no game is played: a menu shows the whole cave. */
  openLight: z.number().min(0).max(1).default(0.9),
  calmShare: z.number().min(0.1).max(1).default(0.5),
  /** Share of the points kept in the near lake, which returns little light. */
  deepShare: z.number().min(0.1).max(1).default(0.6),
  /** Shares of the points that draw outlines, and ridges, shores and the distance. */
  outlines: z.number().min(0).max(0.6).default(0.24),
  ridges: z.number().min(0).max(0.6).default(0.2),
  /** Diameter of a point in pixels of a 1080-line picture: near (40 units) and far (300). */
  dot: zPair.default([5.0, 3.1]),
  /** How far the sizes vary (0 none), and how much larger an outline's points are. */
  vary: z.number().min(0).max(1).default(0.35),
  edgeSize: z.number().min(0).max(2).default(0.22),
  /** The cave's colours by distance: [distance, colour as it looks on screen], near to far. */
  colors: z
    .array(z.tuple([z.number(), zHex]))
    .min(2)
    .default(HOLLOW_DEFAULTS.colors.map(([far, hex]): [number, string] => [far, hex])),
  /** Colour of edges that face the player, near by, and how much of it. */
  warm: zHex.default('#ffb27a'),
  warmth: z.number().min(0).max(2).default(0.42),
  /** Light of the rock that is always there: ridges and outlines at night, everything by day. */
  night: z.number().min(0).max(4).default(0.3),
  day: z.number().min(0).max(4).default(0.95),
  /** Distance the lasting light reaches: at nightfall and in full daylight (the near cave comes up first). */
  reach: zPair.default([70, 520]),
  /** How much a point on open rock keeps of the light an outline gets. */
  plain: z.number().min(0).max(1).default(0.5),
  /** How deep the slow waves are in which the light that stays breathes over the rock. */
  breath: z.number().min(0).max(1).default(0.4),
  /** Water that runs down the rock in beads of light (seep.ts); its light at night and by day, how much larger it draws a point, and between which distances it is lost from sight. */
  seep: z
    .object({
      apart: z.number().min(0.5).max(40),
      share: z.number().min(0).max(1),
      half: z.number().min(0.01).max(0.2),
      speed: z.number().min(0).max(60),
      gap: z.number().min(0.5).max(100),
      tail: z.number().min(0.1).max(50),
      light: zPair,
      swell: z.number().min(0).max(2),
      seen: zPair,
    })
    .default({ apart: 2.1, share: 0.7, half: 0.13, speed: 8.5, gap: 14, tail: 5.5, light: [1.1, 3], swell: 0.5, seen: [95, 190] }),
  /** Cold light of the glow-worms on the rock around them. */
  wormColor: zHex.default('#2fd9c4'),
  /** The same on the near rock, which is rose: a blue, so that the two make violet and not grey. */
  wormNear: zHex.default('#5a7dff'),
  wormLight: z.number().min(0).max(3).default(0.5),
  /** Light the world's clear front adds as it passes. */
  front: z.number().min(0).max(3).default(0.7),
  /** Glints of wet calcite: how many of the points, and how bright. */
  glints: z.number().min(0).max(0.2).default(0.022),
  glint: z.number().min(0).max(6).default(1.5),
  /** What a crest does to a point as it passes: how far it shakes it off the near rock (units), and how much larger it draws it. Size carries the crest where more light would only bleach the colour. */
  push: z.number().min(0).max(2).default(0.2),
  swell: z.number().min(0).max(2).default(0.5),
  /** How far over full the light on the rock may rise. What goes far beyond is bleached by the picture's own tone mapping: a crest over near rock would be pale pink and not rose. */
  hold: z.number().min(0.05).max(8).default(0.55),
  /** How far reflections are drawn out, as a share of their size. */
  smear: z.number().min(0).max(4).default(0.9),
  /** How a pulse of sound lights the rock. */
  echo: zEcho.default(HOLLOW_DEFAULTS.echo),
  /** What the player's moments send out: strength, how far it is heard, seconds of afterglow. */
  answers: z
    .object({ lock: zAnswer, fall: z.number().min(0).max(100), clear: z.array(zAnswer).length(4) })
    .default({
      lock: { strength: 0.62, reach: 34, linger: 2.4 },
      fall: 12,
      clear: [
        { strength: 0.85, reach: 110, linger: 3.2 },
        { strength: 0.95, reach: 160, linger: 3.8 },
        { strength: 1.05, reach: 230, linger: 4.4 },
        { strength: 1.25, reach: 440, linger: 6.5 },
      ],
    }),
  /** Strength of the return of a great pulse from the walls. */
  back: z.number().min(0).max(1).default(0.3),
  /** Colonies of glow-worms the cave holds (their light falls on the rock; the echoGlowworms layer draws them). */
  colonies: z.number().int().min(0).max(80).default(HOLLOW_DEFAULTS.colonies),
  /** The rock as solid stone, for a player who has things drawn as 3D models. */
  stone: zStone.default(zStone.parse({})),
});
type Params = z.infer<typeof schema>;

const linearOf = (hex: string): readonly [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
const asVec = (hex: string): V3 => cast<V3>(vec3(...linearOf(hex)));

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The cave's stops with their colours in linear light. */
export const linearStops = (stops: Stops): (readonly [number, readonly [number, number, number]])[] => stops.map(([far, hex]) => [far, linearOf(hex)] as const);

/** The cave's colour at a distance (linear), between its stops evenly in the logarithm of the distance. */
export function colorAt(stops: readonly (readonly [number, readonly [number, number, number]])[], far: number): [number, number, number] {
  let i = 0;
  while (i < stops.length - 2 && far > stops[i + 1]![0]) i++;
  const [d0, a] = stops[i]!;
  const [d1, b] = stops[i + 1]!;
  const t = Math.max(0, Math.min(1, Math.log(Math.max(1, far) / d0) / Math.log(d1 / d0)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Light that shapes the rock when nothing sounds: from the side the rock is seen to turn away, a
 * little from the water below, almost none in the crevices. Strong enough in its contrast to show
 * a fold two units wide.
 */
export function standingLight(nx: number, ny: number, nz: number, open: number): number {
  const key = Math.max(0, nx * -0.66 + ny * 0.36 + nz * 0.66);
  const low = Math.max(0, nx * 0.6 + ny * -0.66 + nz * 0.45);
  return (0.1 + 0.95 * key ** 1.4 + 0.3 * low) * (0.2 + 0.8 * open);
}

/** Diameter in pixels of a point at a distance, between its near size (40 units) and its far one (300). */
export const dotPixels = (dot: readonly [number, number], far: number): number => dot[0] + (dot[1] - dot[0]) * smooth(0, 1, Math.log(Math.max(40, far) / 40) / Math.log(300 / 40));

/** How much larger each point is drawn where there are fewer of them than at High detail (and finer where there are more), so that the rock keeps its body. */
export const fullness = (wanted: number, given: number): number => Math.max(0.8, Math.min(1.5, (wanted / Math.max(1, given)) ** 0.42));

/** Light as it is up to full, and beyond that ever less of what is more, to `much` over it at the most. */
export const heldLight = (light: number, much: number): number => Math.min(1, light) + much * (1 - Math.exp(-Math.max(0, light - 1) / much));
export const held = (light: F, much: number): F => cast<F>(light.min(1).add(exp(light.sub(1).max(0).div(-much)).oneMinus().mul(much)));

/** The water on the rock (`seepAt` in seep.ts), 0..1, at a place on rock whose normal's y is `level`. */
function seeping(real: V3, level: F, time: F, s: SeepShape): F {
  let u: F = cast<F>(real.x.mul(ACROSS[0]).add(real.z.mul(ACROSS[1])).div(s.apart));
  for (const [much, wave, byX, byZ] of WANDER) u = cast<F>(u.add(sin(real.y.mul(wave).add(real.x.mul(byX)).add(real.z.mul(byZ))).mul(much)));
  const cell = floor(u);
  const has = step(fract(cell.mul(CHANCE.has[0]).add(CHANCE.has[1])), s.share);
  const own = fract(cell.mul(CHANCE.own[0]).add(CHANCE.own[1]));
  let middle: F = cast<F>(float(0.5));
  for (const [much, wave, apart] of OWN_WAY) middle = cast<F>(middle.add(sin(real.y.mul(wave).add(cell.mul(apart))).mul(much)));
  const thread = smoothstep(s.half * 0.45, s.half, abs(u.sub(cell).sub(middle))).oneMinus().mul(own.mul(0.45).add(0.55));
  const behind = fract(real.y.add(own.mul(0.6).add(0.7).mul(s.speed).mul(time)).div(s.gap).add(own.mul(7)));
  const bead = smoothstep(0, FRONT, behind).mul(exp(behind.mul(-s.gap / s.tail)));
  const spell = smoothstep(SPELL.from, SPELL.full, sin(time.mul(SPELL.rate).add(cell.mul(SPELL.turn))).mul(0.5).add(0.5));
  return cast<F>(has.mul(thread).mul(bead).mul(spell).mul(smoothstep(LEVEL[0], LEVEL[1], abs(level)).oneMinus()));
}

/** Packs the survey for the cloud: size, colour, and what the shader needs of each point. `grow`: `fullness`. */
export function dress(scan: Scan, h: Pick<Hollow, 'cave' | 'colonies'>, p: Params, grow = 1): { sizes: Float32Array; colors: Float32Array; extra: Float32Array; extraB: Float32Array } {
  const n = scan.count;
  const sizes = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const extraB = new Float32Array(n * 4);
  const stops = linearStops(p.colors);
  const cold = linearOf(p.colors[p.colors.length - 1]![1]);
  let s = (p.seed * 40503 + 77) >>> 0;
  const rand = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const far = scan.far[i]!;
    const edge = scan.edge[i]!;
    const x = scan.place[i * 3]!;
    const y = scan.place[i * 3 + 1]!;
    const zz = scan.place[i * 3 + 2]!;
    const nx = scan.facing[i * 3]!;
    const ny = scan.facing[i * 3 + 1]!;
    const nz = scan.facing[i * 3 + 2]!;
    // Many small ones, a few large.
    const spread = 1 + p.vary * (rand() * 1.5 - 0.75) + (rand() < 0.03 ? p.vary * 1.8 : 0);
    sizes[i] = pixelsAt(dotPixels(p.dot, far) * spread * (1 + p.edgeSize * edge) * grow, far);
    const c = colorAt(stops, far);
    // Undersides see only the water: they are colder.
    const down = 0.28 * Math.max(0, -ny);
    for (let k = 0; k < 3; k++) colors[i * 3 + k] = c[k]! + (cold[k]! - c[k]!) * down;
    const calm = p.calmLight + (1 - p.calmLight) * smooth(p.calm[0], p.calm[1], Math.abs(acrossOf(x, zz)));
    extra[i * 4] = scan.mirror[i]!;
    extra[i * 4 + 1] = edge;
    extra[i * 4 + 2] = calm;
    extra[i * 4 + 3] = standingLight(nx, ny, nz, scan.open[i]!);
    extraB[i * 4] = nx;
    extraB[i * 4 + 1] = ny;
    extraB[i * 4 + 2] = nz;
    extraB[i * 4 + 3] = settled(h.colonies, x, h.cave.real(y), zz);
  }
  return { sizes, colors, extra, extraB };
}

/**
 * The cave: a survey of its rock in points, dark until something sounds. It owns the echoes (every
 * landing and clear sends one), keeps the memory of the rock that grows into daylight, mirrors
 * itself in the lake, and tells the world where its ground and its water are.
 */
export const echoCave: ComponentFactory<Params> = {
  type: 'echoCave',
  version: 1,
  description: 'A cavern surveyed in points of light: dark until an echo passes over it, mirrored in its lake.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx, { seed: p.seed, lake: p.lake, echo: p.echo, colonies: p.colonies, colors: p.colors });
    ctx.ground.provide((x, zz) => h.cave.floor(x, zz));
    ctx.ground.setWaterLevel(p.lake);
    const u = {
      memory: floatUniform(1),
      glow: floatUniform(1),
      shimmer: floatUniform(1),
      /** The water on the rock. */
      seep: floatUniform(1),
      /** How brightly it may answer (`answering` in echo.ts). */
      answer: floatUniform(1),
      /** 1 where no board stands in the middle (the menus). */
      open: floatUniform(0),
    };
    const drawn = h.solid ? await stoneOf(ctx, h, p, u) : await pointsOf(ctx, h, p, u);

    let turn = 0;
    let first = true;
    /** A hard drop locks its piece in the same moment: one landing, one pulse. */
    let dropped = false;
    const heard = (column: number | undefined, rows: number): void => {
      const from = landingFrom(column ?? 5, p.lake, turn++);
      const a: Answers['lock'] = p.answers.lock;
      const reach = (a.reach + p.answers.fall * Math.min(1, rows / 18)) * (1 - 0.25 * h.u.close.value);
      h.echo.send('small', { ...from, strength: a.strength * (1 + 0.3 * Math.min(1, rows / 18)), reach, linger: a.linger });
    };
    return {
      object: drawn.object,
      reactive: { ...drawn.reactive, memory: u.memory, glow: u.glow, shimmer: u.shimmer, seep: u.seep },
      update(frame) {
        h.tick(frame);
        dropped = false;
        // No stack, no goal and full light: nobody is playing. It comes slowly, so an empty board in a long run is no more than a lull.
        const g = frame.game;
        const idle = g.stackHeight < 0.002 && g.progress === 0 && g.combo < 0 && (g.daylight ?? 1) > 0.995 ? 1 : 0;
        u.open.value = first ? idle : u.open.value + (idle - u.open.value) * (1 - Math.exp(-Math.min(0.1, frame.dt) / (idle ? 4 : 0.7)));
        first = false;
        u.answer.value = answering(ctx.uniforms.effectsIntensity.value, ctx.uniforms.flashLimit.value);
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') {
          dropped = true;
          heard(e.column, e.rows);
        } else if (e.kind === 'lock') {
          if (!dropped) heard(e.column, 0);
        } else if (e.kind === 'clear') {
          const c = clearPulse(p.answers, e);
          h.echo.send('great', { x: 0, y: -6, z: 0, strength: c.strength, reach: c.reach * (1 - 0.2 * h.u.close.value), linger: c.linger, back: p.back });
        }
      },
      onCall(call) {
        // Something in the deep calls: a pulse from far away that comes towards the player.
        if (call.action !== 'burst') return;
        const n = (key: string, fallback: number): number => (typeof call.params[key] === 'number' ? (call.params[key] as number) : fallback);
        const from = Array.isArray(call.params.from) ? (call.params.from as unknown[]) : [-68, 4, -134];
        const [x, y, zz] = [0, 1, 2].map((i) => (typeof from[i] === 'number' ? (from[i] as number) : 0)) as [number, number, number];
        h.echo.send('great', { x: call.params.mirror === true && turn++ % 2 ? -x : x, y, z: zz, strength: n('strength', 0.5) * Math.min(1.2, call.strength), reach: n('reach', 220), linger: n('linger', 3.5) });
      },
      setPresence: drawn.setPresence,
      dispose() {
        ctx.ground.provide(null);
        ctx.ground.setWaterLevel(null);
        drawn.dispose();
        release(ctx, h);
      },
    };
  },
};

/** What moves the light on the rock, whichever way it is drawn. */
type Tune = Record<'memory' | 'glow' | 'shimmer' | 'seep' | 'answer' | 'open', ReturnType<typeof floatUniform>>;
interface Drawn {
  readonly object: Object3D;
  readonly reactive: Record<string, { value: number }>;
  setPresence(v: number): void;
  dispose(): void;
}

/** The rock as solid stone. */
async function stoneOf(ctx: EnvironmentContext, h: Hollow, p: Params, u: Tune): Promise<Drawn> {
  const rock = await solidRock(ctx, h, p.stone, [p.calm[0], p.calm[1], p.calmLight], { open: cast<F>(u.open), answer: cast<F>(u.answer), glow: cast<F>(u.glow), memory: cast<F>(u.memory) });
  const object = new Group();
  object.name = 'echo-cave';
  object.add(...rock.meshes);
  return { object, reactive: {}, setPresence: rock.setPresence, dispose: rock.dispose };
}

/** The rock as a survey of it, in points of light. */
async function pointsOf(ctx: EnvironmentContext, h: Hollow, p: Params, u: Tune): Promise<Drawn> {
  const wanted = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
  const scan = await inSlices(
    survey(h.cave, {
      count: wanted,
      seed: p.seed,
      side: p.picture.side,
      down: p.picture.down,
      up: p.picture.up,
      calm: p.calm,
      thin: p.calmShare,
      deep: p.deepShare,
      outlines: p.outlines,
      ridges: p.ridges,
    }),
  );
  // Whatever flies through the cave passes behind this rock.
  showSight(h, sightOf(scan, p.picture));
  const { sizes, colors, extra, extraB } = dress(scan, h, p, fullness(p.count, wanted));

  const time = cast<F>(ctx.uniforms.time);
  const eye = vec3(EYE.x, EYE.y, EYE.z);

  let echoes: EchoNodes | null = null;
  let wet: F | null = null;
  const cloud = dotCloud({
    positions: scan.place,
    sizes,
    colors,
    extra,
    extraB,
    seed: p.seed,
    bloom: 0.15,
    minPixels: 1.1,
    name: 'echo-cave:particles',
    position: (d) => {
      const real = unmirror(d.home, p.lake);
      const n = cast<V3>(d.extraB.xyz);
      echoes ??= echoLight(h, real, n);
      const seen0 = float(1).sub(smoothstep(p.seep.seen[0], p.seep.seen[1], length(real.sub(eye))));
      wet ??= cast<F>(seeping(real, cast<F>(n.y), cast<F>(time.mul(h.u.calmMotion)), p.seep).mul(seen0));
      const mirrored = step(1e-4, d.extra.x);
      // A crest shakes the points off the rock for a moment, along the way it faces.
      const seen = vec3(n.x, mix(n.y, n.y.negate(), mirrored), n.z);
      const shake = seen.mul(echoes.crest.min(1.4)).mul(p.push).mul(h.u.calmMotion).mul(length(d.home.sub(eye)).div(60).clamp(0.6, 2.5));
      return cast<V3>(d.home.add(shake).add(water(h, d.home, time).mul(mirrored)));
    },
    scale: () => cast<F>((echoes as EchoNodes).crest.min(1.5).mul(p.swell).add((wet as F).mul(p.seep.swell)).add(1)),
    stretch: (d) => cast<V3>(vec3(0, step(1e-4, d.extra.x).mul(d.size).mul(p.smear), 0)),
    light: (d) => {
      const { light } = echoes as EchoNodes;
      const edge = d.extra.y;
      const far = length(d.home.sub(eye));
      const facing = cast<V3>(d.extraB.xyz);
      const day = h.u.day;
      const mirrored = step(1e-4, d.extra.x);
      // The light that stays: outlines at night, all of it by day, the near cave first.
      const reach = mix(float(p.reach[0]), float(p.reach[1]), day).mul(h.u.close.mul(-0.4).add(1));
      const near = float(1).sub(smoothstep(reach.mul(0.45), reach, far));
      const sharp = mix(float(p.plain), float(1), edge);
      const night = pow(edge, 1.6).mul(p.night).mul(mix(float(0.35), float(1), near));
      const lasting = mix(night, sharp.mul(d.extra.w).mul(p.day).mul(mix(float(0.3), float(1), near)), day);
      // Each point breathes a little, neighbours nearly together.
      const breath = currents(cast<V3>(d.home.div(34)), cast<F>(time.mul(0.55))).x.mul(p.breath).add(1);
      const standing = lasting.mul(breath).mul(u.memory);
      // Beads of water on their way down, in the rock's own colour.
      const running = (wet as F).mul(mix(float(p.seep.light[0]), float(p.seep.light[1]), day)).mul(d.extra.w.mul(0.6).add(0.4)).mul(u.seep);
      // What answers the sound, warm on edges that face the player.
      const answered = light.mul(sharp.mul(0.75).add(0.25)).mul(d.extra.w.mul(0.55).add(0.5)).mul(u.answer);
      const front = clearFront(unmirror(d.home, p.lake)).mul(p.front).mul(sharp);
      const all = held(cast<F>(standing.add(running).add(answered.add(front).mul(u.glow))), p.hold);
      const toEye = clamp(facing.dot(eye.sub(d.home)).div(max(far, 1)), 0, 1);
      const warm = asVec(p.warm).mul(edge.mul(toEye).mul(p.warmth)).mul(float(1).sub(smoothstep(50, 125, far)));
      const color = d.color.add(warm);
      // Wet calcite: here and there a point catches something and lets it go again.
      const chance = other(d.seed, 97.3);
      const glint = step(chance, p.glints)
        .mul(pow(sin(time.mul(other(d.seed, 31.7).mul(0.7).add(0.35)).add(d.seed.mul(80))).mul(0.5).add(0.5), 14))
        .mul(p.glint)
        .mul(edge.mul(0.7).add(0.3))
        .mul(u.shimmer);
      // The glow-worms' cold light on the stone they live on: it takes the place of the stone's own colour, so the two never mix to grey.
      const lamps = d.extraB.w.mul(lit(h, cast<F>(d.extraB.w.oneMinus().mul(0.75))));
      const cold = mix(asVec(p.wormNear), asVec(p.wormColor), smoothstep(62, 125, far));
      const lightNow = mix(cast<V3>(color), cold, lamps.mul(0.8)).mul(all.add(glint).add(lamps.mul(p.wormLight).mul(d.extra.w.add(0.15)).mul(sharp)));
      const middle = mix(d.extra.z, max(d.extra.z, p.openLight), u.open);
      const lamp = lampLight(h, unmirror(d.home, p.lake), facing).mul(d.extra.w.add(0.35)).mul(sharp);
      return cast<V3>(lightNow.add(lamp).mul(middle).mul(mix(float(1), d.extra.x, mirrored)));
    },
  });
  return cloud;
}

/** For the tests: the layer's parameters with their defaults. */
export const rockParams = (given: Partial<z.input<typeof schema>> = {}): Params => schema.parse(given);
