import { Group, Vector4, type Object3D } from 'three/webgpu';
import { abs, cameraPosition, dot, exp, float, int, length, max, mix, normalize, sin, smoothstep, step, uniform, uniformArray, varying, vec3 } from 'three/tsl';
import { colorUniform, currents, dotCloud, floatUniform, frameUniforms, sampleModelDots, scaledCount, seeded, z, zColor, zVec3, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { bodyDot, bodyLight, bodyNodes, bodyOpacity, drawingOrder, surfaceNodes } from './body';
import { brushFigures, layParts, type BrushDot, type BrushPart } from './brush';
import { as, closeSheet, GLOW, grainAt, mistNode, OPEN_MIST, openSheet, paintedBy, tickSheet, viewOf, WATER, type F, type V3, type V4 } from './sheet';
import { evenWay, frameNode, headway, lampLight, lanternDots, layFigure, wayNode, type Laid, type Runner, type Tones } from './way';

/**
 * Ink and Water: any model painted in this world's own ink.
 *
 * The built-in `model` layer draws a body in dots of its own light, which would stay the same while
 * the picture around it turns from silver to gold. Here a model's dots are painted as the cranes
 * are: silver by night, shell white, ink and cinnabar by day, each when the wet front reaches it,
 * and lost in the same mist as the ridge it stands on. A figure either **stands** (a boat, a pagoda,
 * a pine: with its reflection in the lake, rocking or swaying a little, with a lamp if it has one)
 * or goes a **way** (a fish under the surface, a dragon through the mist): then its body bends along
 * the way, and a wave runs through it from the head to the tail. The model needs no skeleton, only a
 * straight pose. What is known by its outline and stands (leaves, roofs, a hull) is laid on with a
 * `brush` (brush.ts); so is what lives while the player has objects drawn as 3D models, and in dots
 * otherwise.
 */

const schema = z.object({
  src: z.string(),
  /** Turns the model (degrees about x, then y, then z) upright and, if it goes a way, to look along -z. */
  turn: zVec3.default([0, 0, 0]),
  /** `dots`: points on its surface; `brush`: the surface itself, painted, as every figure is while objects are drawn as 3D models. */
  drawn: z.enum(['dots', 'brush']).default('dots'),
  /** Dots of one figure at High detail, and a dot's diameter against the figure's size. */
  count: z.number().int().min(20).max(30_000).default(3000),
  dot: z.number().positive().default(0.011),
  /** Ink of its dark parts, thickness of the white on light ones, its light at night, and how far it hides what is behind it. */
  ink: z.number().min(0).max(1).default(0.95),
  wash: z.number().min(0).max(1).default(0.75),
  glow: z.number().min(0).default(0.7),
  solid: z.number().min(0).max(1).default(0.9),
  /** The luminances (linear) between which the model's colours turn from ink into white, and how far its reds are painted in cinnabar. */
  levels: z.tuple([z.number().min(0), z.number().positive()]).default([0.06, 0.4]),
  red: z.number().min(0).max(1).default(0),
  /** For a sculpt without a skin: ink on its back, white below and on all that stands out from its middle line by more than this share of its length. */
  carve: z.number().positive().max(0.5).optional(),
  /** How far mist covers it (0: never). */
  mist: z.number().min(0).max(1).default(1),
  /** Figures that stand: where (y is above the lake, or above the ridge there), how high, how turned (degrees). */
  stand: z.array(z.object({ position: zVec3, size: z.number().positive(), yaw: z.number().default(0) })).max(12).default([]),
  /** Strength of their reflection (0: they do not stand at the water). What of them lies under the water is not seen: a boat takes a `position` below 0. */
  mirror: z.number().min(0).max(1).default(0),
  /** Rocking on the water: degrees, and the seconds of one roll. */
  rock: z.tuple([z.number().min(0), z.number().positive()]).default([0, 6]),
  /** How far the air moves its top (share of its height); its foot stays where it is. */
  sway: z.number().min(0).max(0.5).default(0),
  /** A lamp on it: where (figure heights from the middle of its foot), how far its light reaches, its colour and its light at night; and the lantern itself, if the model has none: how many dots, half its width and height, and the foot of the pole it hangs on. */
  lamp: z
    .object({
      at: zVec3,
      radius: z.number().positive().default(0.35),
      color: zColor.default('#ffc98a'),
      light: z.number().min(0).default(2.4),
      lantern: z.object({ dots: z.number().int().min(0).max(600).default(120), wide: z.number().positive().default(0.08), high: z.number().positive().default(0.11), foot: zVec3 }).optional(),
    })
    .optional(),
  /** Progress of the run at which it is painted, from its foot upwards (0: there from the start). */
  arrive: z.number().min(0).max(1).default(0),
  /** Figures that go a way through the picture. */
  way: z
    .object({
      /** One way or two (points in world units; the figures take them in turn), and the length of a body. */
      lines: z.array(z.array(zVec3).min(3).max(12)).min(1).max(2),
      size: z.number().positive(),
      /** How many go it, each at its own pace, and the seconds one takes. */
      figures: z.number().int().min(1).max(12).default(1),
      seconds: z.number().positive().default(40),
      /** Seconds one stays away before it comes again. `[0, 0]`: only when an event calls it (`pass`). */
      every: z.tuple([z.number().min(0), z.number().min(0)]).default([4, 14]),
      /** How far beside and above the way they keep, each in its own place. */
      aside: z.number().min(0).default(0),
      above: z.number().min(0).default(0),
      /** The wave through a body: its height against the body's length, how many stand on it, how many pass in a second. */
      wave: z.tuple([z.number().min(0).max(0.4), z.number().positive(), z.number().min(0)]).default([0.045, 0.9, 0.9]),
      /** How much of the wave goes up and down (0: all of it sideways, as a fish's), and how far the head shares in it. */
      upward: z.number().min(0).max(1).default(0),
      head: z.number().min(0).max(1).default(0.12),
      /** Share of the way over which it comes out of the paper, and goes back into it. */
      fade: z.number().min(0.01).max(0.45).default(0.1),
    })
    .optional(),
  seed: z.number().int().default(1),
});
type Params = z.infer<typeof schema>;

/** Points the ways are handed to the shader in, all together. */
const POINTS = 16;
/** A reflection makes do with half the dots. */
const MIRRORED = 0.5;

export const inkFigures: ComponentFactory<Params> = {
  type: 'inkFigures',
  version: 1,
  description: "Any model painted in this world's dots, silver by night, shell white and ink by day: standing (with its reflection, a lamp) or going a way through the picture with a wave running through its body.",
  schema,
  async create(ctx, p) {
    const s = openSheet(ctx);
    const { way } = p;
    const calm = ctx.quality.reducedMotion ? 0.35 : 1;
    const tones: Tones = { levels: p.levels, red: p.red, carve: p.carve };
    let laid: Laid | null = null;
    let parts: BrushPart[] = [];
    try {
      const gltf = await ctx.assets.loadGLTF(p.src);
      if (p.drawn === 'brush' || ctx.quality.objects === 'solid') {
        // Its textures are painted from: the file stays open. The dots are its lantern, if it has one.
        parts = layParts(gltf.scene as Object3D, p.turn, !way, tones);
        const lantern = p.lamp?.lantern;
        if (lantern) laid = lanternDots(lantern.dots, p.lamp!.at, lantern.wide, lantern.high, lantern.foot);
      } else {
        laid = layFigure(sampleModelDots(gltf.scene as Object3D, Math.max(16, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles)), p.seed), p.turn, !way, tones);
        ctx.assets.release(p.src);
      }
    } catch (err) {
      console.warn(`[ink-and-water] "${p.src}" is not painted:`, String(err));
    }
    const figures = way ? way.figures : p.stand.length;
    const body = laid?.count ?? 0;
    const per = Math.floor(body * (!way && p.mirror > 0 ? 1 + MIRRORED : 1));
    const n = per * figures;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const { order, blank } = drawingOrder(body, p.solid);
    for (let i = 0; laid && i < n; i++) {
      // The likeness in the lake takes every other dot.
      const mirrored = i % per >= body;
      const k = mirrored ? (((i % per) - body) * 2) % body : i % per;
      const from = order[k]!;
      positions.set(laid.place.subarray(from * 3, from * 3 + 3), i * 3);
      normals.set(laid.normal.subarray(from * 3, from * 3 + 3), i * 3);
      extra.set([Math.floor(i / per), laid.white[from]!, laid.along[from]!, ((from * 0.7549) % 1) * 0.6 + 0.7], i * 4);
      extraB.set([mirrored ? 1 : 0, k < blank ? 1 : 0, laid.red[from]!], i * 4);
    }
    const table = (): Vector4[] => Array.from({ length: Math.max(1, figures) }, () => new Vector4());
    // One that stands: its foot and its height. One under way: how far its head is, how far aside and above it keeps.
    const where = table();
    // Its heading (sine, cosine), or its length in points of its way and where that way begins; its own phase; how much of it is there.
    const how = table();
    // The mist it stands in: which one, its foot, its depth (degrees).
    const veil = table();
    const uWhere = uniformArray(where, 'vec4');
    const uHow = uniformArray(how, 'vec4');
    const uVeil = uniformArray(veil, 'vec4');
    const stops = way ? POINTS / way.lines.length : 0;
    const lines = way ? way.lines.map((line) => evenWay(line, stops)) : [];
    const uWay = uniformArray(way ? lines.flatMap((l) => l.points.map((q) => new Vector4(...q, 0))) : [new Vector4()], 'vec4');
    const lamp = p.lamp ? colorUniform(p.lamp.color) : null;
    const glow = floatUniform(1);
    const pace = floatUniform(1);
    const beat = uniform(0);

    /** A place on a body: on its surface in the figure's own space, whose it is, how far from its head, and 1 for its likeness in the lake. */
    interface Spot {
      readonly home: V3;
      readonly normal: V3;
      readonly figure: F;
      readonly share: F;
      readonly mirrored: F;
    }
    /** What the corners of a triangle hand on to the surface between them; a dot keeps it for itself. */
    type Carry = (v: V3) => V3;

    /** Where a dot of a body under way is: on the way, as far behind the head as it is in the body. */
    const going = (d: Spot, a: V4, b: V4, carry: Carry) => {
      const w = way!;
      const { share } = d;
      const { at: line, to } = wayNode(uWay, as<F>(b.y), stops, as<F>(a.x.sub(share.mul(b.x))));
      const { along, side, up } = frameNode(to);
      const reach = mix(float(w.head), float(1), share.mul(share)).mul(w.wave[0] * w.size * calm);
      const swing = sin(share.mul(w.wave[1]).sub(beat).mul(Math.PI * 2).add(b.z)).mul(reach);
      const at = as<V3>(line.add(side.mul(d.home.x.mul(w.size).add(a.y).add(swing.mul(1 - w.upward)))).add(up.mul(d.home.y.mul(w.size).add(a.z).add(swing.mul(w.upward)))));
      const normal = side.mul(d.normal.x).add(up.mul(d.normal.y)).sub(along.mul(d.normal.z));
      const seen = carry(at);
      return { position: at, at: seen, real: seen, normal: carry(as<V3>(normal)), size: float(w.size) as F, kept: as<F>(b.w) };
    };
    /** Where a place of a body that stands is, rocked and moved by the air; or its likeness in the lake. */
    const standing = (d: Spot, a: V4, b: V4, carry: Carry) => {
      const roll = sin(frameUniforms.time.mul((Math.PI * 2) / p.rock[1]).add(b.z)).mul((p.rock[0] * Math.PI * calm) / 180);
      const turn = (v: V3): V3 => as<V3>(vec3(v.x.mul(b.y).add(v.z.mul(b.x)), v.y, v.z.mul(b.y).sub(v.x.mul(b.x))));
      const local = turn(as<V3>(vec3(d.home.x.sub(d.home.y.mul(roll)), d.home.y.add(d.home.x.mul(roll)), d.home.z)));
      const air = currents(as<V3>(local.mul(2.2).add(a.xyz)), as<F>(s.u.flowClock.mul(0.8))).mul(d.home.y.max(0).pow(1.6).mul(p.sway * calm));
      const there = as<V3>(a.xyz.add(local.add(air).mul(a.w)));
      const under = d.mirrored;
      const wave = sin(viewOf(there).el.mul(7).add(s.u.waterClock.mul(1.3))).mul(a.w).mul(0.02 * calm);
      const position = as<V3>(vec3(there.x.add(wave.mul(under)), mix(there.y, float(WATER * 2).sub(there.y), under), there.z));
      const real = carry(there);
      const broken = grainAt(s, as<F>(viewOf(real).az.div(23)), as<F>(d.home.y.mul(0.7).add(s.u.waterClock.mul(0.03)))).w;
      // A hull draws water: what lies under the surface shows neither itself nor its likeness.
      const over = p.mirror > 0 ? smoothstep(WATER - 0.02, WATER + 0.06, real.y) : float(1);
      const mirrored = exp(d.home.y.mul(-1.3)).mul(p.mirror).mul(smoothstep(0.3, 0.66, broken));
      // It is painted from the foot upwards; a lamp may hang higher than its top.
      const from = d.home.y.clamp(0, 1).mul(0.8);
      const painted = smoothstep(from, from.add(0.2), b.w);
      return { position, at: carry(position), real, normal: carry(turn(d.normal)), size: as<F>(a.w), kept: as<F>(painted.mul(over).mul(mix(float(1), mirrored, under))) };
    };
    /** Where a place on a body is, how it is turned to the eye, and how much of it the mist leaves. */
    const seat = (d: Spot, carry: Carry) => {
      const f = int(d.figure.add(0.5));
      const [a, b, v] = [as<V4>(uWhere.element(f)), as<V4>(uHow.element(f)), as<V4>(uVeil.element(f))];
      const m = way ? going(d, a, b, carry) : standing(d, a, b, carry);
      const normal = normalize(m.normal.add(vec3(0, 1e-5, 0)));
      const facing = abs(dot(normal, normalize(cameraPosition.sub(m.at))));
      const view = viewOf(m.real);
      const clear = float(1).sub(mistNode(s, view.az, view.el, as<F>(view.el.sub(v.y).div(v.z.max(0.05))), as<F>(v.x)).mul(p.mist));
      return { ...m, rim: as<F>(smoothstep(0.5, 0.08, facing)), lit: as<F>(normal.y), shown: as<F>(m.kept.mul(clear)) };
    };
    // By day the lamp is out; at night it is the warmest thing in the picture, and small.
    const warm = lamp ? as<V3>(lamp.div(max(lamp.x, max(lamp.y, lamp.z)))) : null;
    const lampOn = (home: V3, night: F): F => as<F>(lampLight(as<F>(length(home.sub(vec3(...p.lamp!.at)))), p.lamp!.radius).mul(p.lamp!.light).mul(night));

    const nodes = (d: DotNodes) => {
      const m = seat({ home: d.home, normal: d.color, figure: d.extra.x, share: d.extra.z, mirrored: d.extraB.x }, (v) => v);
      const inks = bodyNodes(s, m.at, { white: as<F>(d.extra.y), red: as<F>(d.extraB.z), rim: m.rim, lit: m.lit }, as<F>(d.extraB.y), m.shown, p, as<F>(glow));
      if (!warm) return { ...m, inks, pale: s.tones.moonlit };
      const lit = lampOn(d.home, inks.night).mul(d.extra.y.mul(0.8).add(0.2)).mul(m.shown).mul(float(1).sub(d.extraB.y)).div(GLOW);
      const shine = as<F>(inks.shine.add(lit).clamp(0, 1));
      return { ...m, inks: { ...inks, shine }, pale: as<V3>(mix(s.tones.moonlit, warm, lit.div(max(inks.shine.add(lit), 1e-4)))) };
    };
    let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
    const of = (d: DotNodes) => {
      if (last?.d !== d) last = { d, n: nodes(d) };
      return last.n;
    };
    const painted = (d: BrushDot) => {
      const m = seat({ home: d.home, normal: d.normal, figure: as<F>(d.who.x), share: d.along, mirrored: as<F>(d.who.y) }, (v) => as<V3>(varying(v)));
      const { cover, color, night } = surfaceNodes(s, m.at, { white: d.white, red: d.red, rim: m.rim, lit: m.lit }, m.shown, p, as<F>(glow));
      return { position: m.position, cover, color: warm ? as<V3>(color.add(warm.mul(lampOn(d.home, night).mul(d.white.mul(0.7).add(0.3))))) : color };
    };
    // What swims lies under the strokes that are painted on the lake.
    const sunk = way ? way.lines.every((l) => l.every((q) => q[1] < WATER)) : false;
    const cloud = dotCloud({
      positions,
      sizes: 1,
      colors: normals,
      extra,
      extraB,
      seed: 60 + p.seed,
      blend: 'normal',
      minPixels: 1.1,
      haze: { color: '#000000', density: 1e-6 },
      name: 'ink:figures',
      renderOrder: sunk ? -17 : -13,
      position: (d) => of(d).at,
      scale: (d) => {
        const m = of(d);
        return as<F>(m.size.mul(p.dot).mul(d.extra.w).mul(bodyDot(as<F>(d.extraB.y), m.rim)).mul(d.extraB.x.mul(0.3).add(1)).mul(step(1e-3, m.shown)));
      },
      light: (d) => bodyLight(s, of(d).inks, of(d).pale),
      opacity: (d) => bodyOpacity(of(d).inks),
    });

    const brushed = brushFigures(s, parts, figures, p.mirror > 0 && !way, tones, painted, sunk ? -17 : -14);
    const object = new Group();
    object.name = 'ink:figures';
    object.add(cloud.object, ...brushed.meshes);

    const rand = seeded(p.seed * 71 + 13);
    const spread = (reach: number): number => (rand() * 2 - 1) * reach;
    const runners: Runner[] = Array.from({ length: way ? figures : 0 }, () => ({ start: -1e9, next: -1, pace: 0.86 + rand() * 0.3, aside: spread(way!.aside), above: spread(way!.above), beat: rand() * Math.PI * 2 }));
    const phases = p.stand.map(() => rand() * Math.PI * 2);
    const alone = way ? way.every[1] > 0 : false;
    const seconds = (way?.seconds ?? 1) * (ctx.quality.reducedMotion ? 1.6 : 1);
    const free = (r: Runner): boolean => now >= r.start + seconds / r.pace;
    let now = 0;
    let first = true;

    const walk = (w: NonNullable<Params['way']>, presence: number): void => {
      let any = false;
      runners.forEach((r, i) => {
        // At first they are spread over the whole way: the water is never empty.
        if (first && alone) r.start = now - (seconds / r.pace) * ((i + 0.3 + rand() * 0.4) / runners.length);
        else if (alone && free(r)) {
          if (r.next < r.start) r.next = now + w.every[0] + rand() * (w.every[1] - w.every[0]);
          else if (now >= r.next) r.start = now;
        }
        const mine = i % lines.length;
        const long = w.size / lines[mine]!.spacing;
        const h = headway(r, now, seconds, stops, long, w.fade);
        where[i]!.set(h.head, r.aside, r.above, 0);
        how[i]!.set(long, mine * stops, r.beat, h.shown);
        veil[i]!.set(OPEN_MIST.phase, OPEN_MIST.foot, OPEN_MIST.depth, 0);
        any = any || h.shown > 0;
      });
      cloud.object.visible = n > 0 && any && presence > 1e-3;
      for (const m of brushed.meshes) m.visible = any && presence > 1e-3;
    };
    const stand = (progress: number, light: number, dt: number, presence: number): void => {
      const come = p.arrive <= 0 ? 1 : paintedBy(progress, light) >= p.arrive ? 1 : 0;
      let any = false;
      p.stand.forEach((o, i) => {
        const h = how[i]!;
        if (first) {
          const [x, y, zz] = o.position;
          const mist = s.mistAt(x, zz);
          where[i]!.set(x, Math.max(WATER, ctx.ground.height(x, zz)) + y, zz, o.size);
          veil[i]!.set(mist.phase, mist.foot, mist.depth, 0);
          h.set(Math.sin((o.yaw * Math.PI) / 180), Math.cos((o.yaw * Math.PI) / 180), phases[i]!, come);
        }
        h.w += Math.max(-dt / 3, Math.min(dt / s.params.painting, come - h.w));
        any = any || h.w > 0;
      });
      cloud.object.visible = n > 0 && any && presence > 1e-3;
      for (const m of brushed.meshes) m.visible = any && presence > 1e-3;
    };
    return {
      object,
      reactive: { glow, pace, density: cloud.reactive.density, dotSize: cloud.reactive.size },
      update(frame) {
        tickSheet(s, ctx, frame);
        now = frame.time;
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        if (way) {
          beat.value = (beat.value + dt * way.wave[2] * pace.value * calm) % 1;
          walk(way, frame.presence);
        } else stand(frame.game.progress, frame.game.daylight ?? 1, dt, frame.presence);
        first = false;
      },
      onCall(call) {
        // `pass`: the next one that is away sets out now.
        if (call.action !== 'pass' || frameUniforms.worldEvents.value <= 0) return;
        const r = runners.find(free);
        if (r) r.start = now;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        brushed.dispose();
        if (parts.length > 0) ctx.assets.release(p.src);
        closeSheet(ctx, s);
      },
    };
  },
};
