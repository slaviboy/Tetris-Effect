import { Vector3, Vector4, type Object3D } from 'three/webgpu';
import { exp, float, int, mix, sin, smoothstep, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, zVec3, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { cometGrowth } from './cometPhysics';
import { FEET, Followed, Planted, Treads, Walk, type Gait, type OnTread, type WalkPlan } from './gait';
import { MAX_WALKERS, addRing, addStep, cast, fullness, giants, put3, put4, tint, type F, type V3, type V4 } from './shared';
import { EYE, WIND, ramp, spotAt } from './valley';

const gaitSchema = z.object({
  /** Four legs or a hunter's two. */
  legs: z.union([z.literal(2), z.literal(4)]).default(4),
  /** Ground between two prints of one foot; between left and right prints; how far behind the fore print the hind foot lands (units). */
  stride: z.number().positive(),
  gauge: z.number().positive(),
  behind: z.number().default(0.5),
  /** How many strides later the hind foot reaches the fore foot's print: 1 for a short trunk, 2 for a long one. */
  laps: z.union([z.literal(1), z.literal(2)]).default(1),
  /** Share of its stride a foot stands on the ground. */
  duty: z.number().min(0.5).max(0.9).default(0.7),
});

const stopsSchema = z.array(z.object({ at: z.number().min(0).max(1), for: z.number().min(0), clip: z.string().optional() })).max(8);

/** What an animal is to the ground it walks on. */
const treadSchema = z.object({
  gait: gaitSchema,
  /** The bones of its feet, in the model that shows it (left hind, left fore, right hind, right fore; a hunter's left and right): the ground then answers where and when those really come down, and the gait is only what stands in for them. */
  feet: z.array(z.string().min(1)).max(4).default([]),
  /** The room its body takes: half its length, how far it reaches to either side, height of the back. */
  body: z.object({ length: z.number().positive(), radius: z.number().positive(), height: z.number().positive() }),
  /** How heavily it treads (1: a grown giant), and how loud its steps are. */
  weight: z.number().min(0).max(2).default(1),
  sound: z.number().min(0).max(1).default(0.3),
  /** The ring of dew each foot throws: how far it spreads and the size of its dots. */
  dew: z.object({ reach: z.number().positive().default(3.4), size: z.number().positive().default(0.2) }).prefault({}),
  /** Its breath, white in the cool air: seconds between two, how high its head is and how far ahead of its middle, how far the breath reaches and the size of its dots (units), its light; and how high it holds its head while it stands (share: a grazing animal breathes low over the ground). `from`: the bone of its mouth in the model that shows it; `height` and `ahead` are then counted from there, wherever the head is just now. */
  breath: z
    .object({ every: z.number().positive().default(5), height: z.number().default(6), ahead: z.number().default(8), reach: z.number().positive().default(4), size: z.number().positive().default(0.3), light: z.number().min(0).default(1), standing: z.number().min(0).max(1).default(0.35), from: z.string().optional() })
    .optional(),
});

const herdSchema = treadSchema.extend({
  id: z.string().min(1),
  /** The path, with the fields and the meaning of a `model` instance's `position` and `walk`: a model given the same numbers walks this very ground. */
  position: zVec3,
  via: z.array(zVec3).max(32).default([]),
  to: zVec3,
  closed: z.boolean().default(true),
  smooth: z.boolean().default(true),
  /** Units a second. */
  speed: z.number().positive(),
  ease: z.number().min(0).default(1.2),
  fade: z.number().min(0).max(0.45).default(0.12),
  stops: stopsSchema.default([]),
  /** How much each animal's pace wanders around `speed`, and the seed of their moods: the `particles.seed` of the `model` layer that will show them (one without `glow.trail`), so that its animals hurry and dawdle as these do. */
  stroll: z.number().min(0).max(0.6).default(0),
  seed: z.number().int().default(1),
  /** The animals: where along the path each walks (0..1), how far its path lies beside it (x, z), its size (1: grown; a young one takes shorter, quicker steps), and its own halts in place of the herd's: companions rest at the same time by resting at different places. */
  animals: z
    .array(z.object({ phase: z.number().default(0), shift: z.tuple([z.number(), z.number()]).default([0, 0]), size: z.number().positive().default(1), stops: stopsSchema.optional() }))
    .min(1)
    .max(8)
    .default([{ phase: 0, shift: [0, 0], size: 1 }]),
  /** Share of the run over which it comes into the valley; [0, 0]: it is there from the start. */
  from: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0, 0]),
});
export type Herd = z.infer<typeof herdSchema>;

const schema = z.object({
  /**
   * A herd is shown by the `model` layer of its name, whose instances walk by the herd's numbers, one
   * for each animal. The feet come down under that layer's own animals, wherever a call-in may have
   * stopped them; only until its model is loaded does the herd here walk on its own.
   */
  herds: z.array(herdSchema).max(6).default([]),
  /** After a QUAD, while the pieces fall, the giants stand still for about so many seconds, each in its own time (0: they walk on). */
  hush: z.number().min(0).default(7),
  /**
   * The one that comes past close by, which a `model` layer sends by its own `pass` calls: that
   * layer's id, and what its animal is to the ground. Its feet come down under it, the view trembles
   * with them, and mist and ferns open around it.
   */
  follow: treadSchema.extend({ layer: z.string().min(1) }).optional(),
  /**
   * Dew and spores thrown up by a footfall. `dots` a print, and times `close` for a step nearby;
   * `life`: seconds the spores hang; `rise`: how high the crown of drops leaps, as a share of how
   * far it spreads; `pull`: the fall of a drop (units a second squared; twenty is the earth's where
   * two units are a metre); their colours at night and by day; their light at night and, times
   * `byDay`, in the full morning.
   */
  dew: z
    .object({
      dots: z.number().int().min(8).max(300).default(72),
      close: z.number().min(1).max(6).default(4),
      life: z.number().positive().default(1.9),
      rise: z.number().min(0).default(0.8),
      pull: z.number().positive().default(19),
      night: zColor.default('#c4f6e6'),
      day: zColor.default('#fff0cc'),
      brightness: z.number().min(0).default(2.6),
      byDay: z.number().min(0).default(1.4),
    })
    .prefault({}),
  /** The giants' breath: dots of one, seconds it hangs, its colours and light at night and by day, when the air is warmer. */
  breath: z
    .object({
      dots: z.number().int().min(0).max(400).default(110),
      life: z.number().positive().default(4.6),
      night: z.object({ color: zColor.default('#bfe0ea'), light: z.number().min(0).default(0.5) }).prefault({}),
      day: z.object({ color: zColor.default('#ffe8cc'), light: z.number().min(0).default(0.3) }).prefault({}),
    })
    .prefault({}),
  /** The answer to a landing piece: one heavy step on its side, between these bearings and distances, its weight, its shake of the view (0..1), its sound, the shortest time between two (s). */
  step: z
    .object({
      azimuth: z.tuple([z.number(), z.number()]).default([22, 30]),
      distance: z.tuple([z.number(), z.number()]).default([37, 47]),
      weight: z.number().min(0).max(2).default(1),
      reach: z.number().positive().default(3.8),
      size: z.number().positive().default(0.18),
      shake: z.number().min(0).max(1).default(0.13),
      sound: z.number().min(0).max(1).default(0.45),
      rest: z.number().min(0).default(0.3),
    })
    .prefault({}),
  /** Rings on the river: the shortest time between two that feet make (s), and the small ones that rise on their own: every so many seconds, how strong. */
  rings: z.object({ rest: z.number().min(0).default(0.42), alone: z.tuple([z.number().positive(), z.number().positive()]).default([2.2, 5.5]), strength: z.number().min(0).default(0.4) }).prefault({}),
  /** Steps nearer than this move the ferns (units from the player). */
  nearby: z.number().positive().default(74),
  /**
   * How many of the giants are heard at a time: the nearest that walk. The engine plays six steps a
   * second at most, first come, first served; all fourteen would ask for more than twenty, and the
   * answer to a landing would be lost among them. Of one alone the four beats can be told, too.
   */
  voices: z.number().int().min(0).max(MAX_WALKERS).default(1),
  seed: z.number().int().default(17),
});
type Params = z.infer<typeof schema>;

/** One animal's walk as the engine's `model` layer would be given it. */
export function planOf(h: Herd, i: number): WalkPlan {
  const { shift, phase, stops } = h.animals[i] as Herd['animals'][number];
  // Its mood is drawn as the `model` layer draws it for its walkers, one after the other.
  const moods = seeded(h.seed * 6151 + 104_729);
  let mood = 0;
  for (let k = 0; k <= i; k++) mood = moods() * Math.PI * 2;
  const moved = (p: readonly [number, number, number]): [number, number, number] => [p[0] + shift[0], p[1], p[2] + shift[1]];
  return { position: moved(h.position), via: h.via.map(moved), to: moved(h.to), closed: h.closed, smooth: h.smooth, speed: h.speed, phase, fade: h.fade, stops: stops ?? h.stops, ease: h.ease, stroll: h.stroll, mood };
}

/** Its gait: a smaller animal's steps are shorter, and at the herd's pace it takes more of them. */
export const gaitOf = (h: Herd, i: number): Gait => {
  const size = (h.animals[i] as Herd['animals'][number]).size;
  return { legs: h.gait.legs, stride: h.gait.stride * size, gauge: h.gait.gauge * size, behind: h.gait.behind * size, laps: h.gait.laps, duty: h.gait.duty };
};

/** The feet and the mouth of an animal whose model is there. */
class Body {
  readonly planted: Planted;
  private readonly names: readonly string[];
  private readonly mouthName: string | undefined;
  private readonly places: Float64Array;
  private readonly at = new Vector3();
  private model: Object3D | null = null;
  private feet: readonly Object3D[] = [];
  private mouthBone: Object3D | null = null;

  constructor(o: Pick<z.infer<typeof treadSchema>, 'feet' | 'breath'>, onTread: OnTread) {
    this.names = o.feet;
    this.mouthName = o.breath?.from;
    this.places = new Float64Array(o.feet.length * 2);
    this.planted = new Planted(o.feet.length, onTread);
  }

  /** Takes this model for its own (its bones are looked up once): whether it has all the feet. */
  is(model: Object3D): boolean {
    if (this.model !== model) {
      this.model = model;
      this.feet = this.names.flatMap((name) => model.getObjectByName(name) ?? []);
      this.mouthBone = (this.mouthName && model.getObjectByName(this.mouthName)) || null;
      this.planted.lose();
    }
    return this.feet.length > 0 && this.feet.length === this.names.length;
  }

  tread(pace: number, time: number): void {
    this.feet.forEach((bone, i) => {
      bone.getWorldPosition(this.at);
      this.places[i * 2] = this.at.x;
      this.places[i * 2 + 1] = this.at.z;
    });
    this.planted.update(this.places, pace, time);
  }

  /** Where its breath comes from just now. */
  mouth(): Vector3 | null {
    return this.mouthBone?.getWorldPosition(this.at) ?? null;
  }
}

/** Places for the answers to landings, and for the one that passes close by. */
const ANSWERS = 5;
const PASSING = FEET.length;
/** Breaths of one animal that may hang in the air at once, and seconds one takes to leave it. */
const BREATHS = 2;
const EXHALE = 1.1;
/** How far mist and ferns open around an animal (1: as wide as its body): they stir about its legs, and it can be seen. */
const STIR = 0.35;

/**
 * Whose print or breath goes where among the dots: four prints for every animal, those of the answers
 * to landings and of the one that comes past; after them the breaths, that one's last.
 */
export function placesOf(animals: number): { readonly count: number; readonly firstBreath: number; foot(who: number, foot: number): number; answer(k: number): number; passer(foot: number): number; breath(who: number, turn: number): number } {
  const answers = animals * FEET.length;
  const firstBreath = answers + ANSWERS + PASSING;
  return {
    count: firstBreath + (animals + 1) * BREATHS,
    firstBreath,
    foot: (who, foot) => who * FEET.length + foot,
    answer: (k) => answers + (k % ANSWERS),
    passer: (foot) => answers + ANSWERS + foot,
    breath: (who, turn) => firstBreath + who * BREATHS + (turn % BREATHS),
  };
}

/**
 * The giants as the ground knows them: they walk real paths at real gaits (gait.ts), and wherever a foot
 * comes down it throws a crown of dew and spores, parts the ferns, puts rings into the river and is
 * heard; their breath hangs white in the cool air, high over the ferns where no mist would be. When
 * the comet breaks they stand still, and go on when it is over. Where their bodies are is written
 * into the shared state, for the mist and the ferns to open around them. Put this layer after the
 * land and before the ferns, the mist and the `model` layers that show the herds.
 */
export const herds: ComponentFactory<Params> = {
  type: 'giantsHerds',
  version: 1,
  description: 'What herds of giants are to the ground they walk on, on real paths at real gaits: their breath hangs in the cool air, every footfall throws a crown of dew in dots, moves ferns, mist and river, and is heard; a landing piece is one heavy step near the player.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const valley = g.valley;
    const time = cast<F>(ctx.uniforms.time);
    const rand = seeded(p.seed * 9173);
    const animals = p.herds.flatMap((herd) => herd.animals.map((animal, i) => ({ herd, animal, i }))).slice(0, MAX_WALKERS - 1);

    // ---- Where the last prints are ----
    const places = placesOf(animals.length);
    const slots = places.count;
    const prints = Array.from({ length: slots }, () => new Vector4(0, -100, 0, -1000));
    const kinds = Array.from({ length: slots }, () => new Vector4(0, 1, 0.1, 1));
    const printU = cast<{ element(i: unknown): V4 }>(uniformArray(prints, 'vec4'));
    const kindU = cast<{ element(i: unknown): V4 }>(uniformArray(kinds, 'vec4'));
    /** Of a breath: the way its animal walks times its pace, and the way it faces. */
    const ways = Array.from({ length: slots }, () => new Vector4(0, 0, 0, 1));
    const wayU = cast<{ element(i: unknown): V4 }>(uniformArray(ways, 'vec4'));
    const u = { dew: floatUniform(1), spread: floatUniform(1) };

    // ---- The dew ----
    const each = Math.max(12, scaledCount(p.dew.dots, ctx.quality.detail, ctx.quality.particles));
    const larger = fullness(each / p.dew.dots);
    // A step close by is seen dot by dot: it gets more of them.
    const breathing = p.breath.dots > 0 ? Math.max(8, scaledCount(p.breath.dots, ctx.quality.detail, ctx.quality.particles)) : 0;
    const dotsOf = (slot: number): number => (slot >= places.firstBreath ? breathing : slot < places.answer(0) ? each : Math.round(each * p.dew.close));
    let n = 0;
    for (let s = 0; s < slots; s++) n += dotsOf(s);
    const home = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    for (let s = 0, k = 0; s < slots; s++) {
      const dots = dotsOf(s);
      if (s >= places.firstBreath) {
        for (let j = 0; j < dots; j++, k++) {
          // How far along the jet, its place across it, how long after the first of the breath it leaves.
          const turn = rand() * Math.PI * 2;
          const off = Math.sqrt(rand());
          put3(home, k, s, 1, 0);
          size[k] = (0.6 + 0.8 * rand() * rand()) * larger;
          put4(extra, k, 0.35 + 0.65 * rand(), (rand() - 0.5) * 2, Math.cos(turn) * off, Math.sin(turn) * off);
          put4(extraB, k, 0, EXHALE * rand(), rand() * 6.28, 0.5 + 0.7 * rand());
        }
        continue;
      }
      for (let j = 0; j < dots; j++, k++) {
        const angle = ((j + rand()) / dots) * Math.PI * 2 * 3;
        // Three in four make the ring itself, the others hang over the print: spores, slow to sink.
        const spore = rand() < 0.26;
        put3(home, k, s, 0, 0);
        size[k] = (0.55 + 0.75 * rand() * rand()) * (spore ? 0.85 : 1) * larger;
        put4(extra, k, spore ? 0.1 + 0.75 * rand() : 0.86 + 0.16 * rand(), spore ? 0.7 + 0.9 * rand() : 0.45 + 0.75 * rand() * rand(), Math.cos(angle), Math.sin(angle));
        put4(extraB, k, spore ? 1 : 0, 0.06 * rand(), rand() * 6.28, 0.65 + 0.6 * rand());
      }
    }
    const night = tint(p.dew.night);
    const day = tint(p.dew.day, p.dew.byDay);
    /** A drop's leap: how high it goes and what share of its flight is over. */
    const leap = (dot: DotNodes, kind: V4, age: F): { high: F; share: F } => {
      const high = cast<F>(kind.y.mul(dot.extra.y).mul(p.dew.rise));
      return { high, share: cast<F>(age.div(sqrt(high.mul(8 / p.dew.pull)).max(0.05)).min(1)) };
    };
    const cloud = dotCloud({
      positions: home,
      sizes: size,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.1,
      minPixels: 1.3,
      position: (dot) => {
        const at = printU.element(int(dot.home.x));
        const kind = kindU.element(int(dot.home.x));
        const age = time.sub(at.w).sub(dot.extraB.y).max(0);
        const spore = dot.extraB.x;
        const { high, share } = leap(dot, kind, cast<F>(age));
        // Drops leap up in a crown and fall back; spores go up with them, hang and are carried off.
        const out = float(1).sub(exp(age.mul(-2.6))).mul(dot.extra.x).add(0.1).mul(kind.y).mul(u.spread);
        const up = mix(high.mul(4).mul(share).mul(float(1).sub(share)), high.mul(1.25).mul(float(1).sub(exp(age.mul(-3)))).sub(age.mul(0.45)).max(0), spore);
        const drift = spore.mul(age).mul(0.7);
        const thrown = vec3(at.x.add(dot.extra.z.mul(out)).add(drift.mul(WIND.x)), at.y.add(up).add(0.12), at.z.add(dot.extra.w.mul(out)).add(drift.mul(WIND.z)));
        // A breath leaves the head as a jet, slows down in the air, widens, rises, and the wind draws it out to a wisp.
        const way = wayU.element(int(dot.home.x));
        const along = float(1).sub(exp(age.mul(-1.35))).mul(dot.extra.x).mul(kind.y);
        const wide = along.mul(0.27).add(age.mul(kind.y).mul(0.035)).add(kind.y.mul(0.035));
        const curl = sin(age.mul(1.5).add(dot.extraB.z)).mul(age).mul(kind.y.mul(0.022));
        const gone = age.mul(dot.extra.x.mul(kind.y).mul(0.22).add(0.5));
        const blown = vec3(
          at.x.add(way.x.mul(dot.extraB.y)).add(way.z.mul(along)).add(way.w.mul(dot.extra.z).mul(wide)).add(gone.mul(WIND.x)),
          at.y.add(dot.extra.w.mul(wide)).add(age.mul(kind.y).mul(0.06)).add(curl),
          at.z.add(way.y.mul(dot.extraB.y)).add(way.w.mul(along)).sub(way.z.mul(dot.extra.z).mul(wide)).add(gone.mul(WIND.z)),
        );
        return cast<V3>(mix(thrown, blown, dot.home.y));
      },
      light: (dot) => {
        const at = printU.element(int(dot.home.x));
        const kind = kindU.element(int(dot.home.x));
        const age = time.sub(at.w).sub(dot.extraB.y).max(0);
        const t = age.div(kind.w).clamp(0, 1);
        const { share } = leap(dot, kind, cast<F>(age));
        const shown = smoothstep(0, 0.05, t).mul(mix(smoothstep(1, 0.72, share), float(1).sub(t).pow(1.6).mul(0.7), dot.extraB.x));
        const glitter = sin(time.mul(dot.extraB.w.mul(9)).add(dot.extraB.z)).mul(0.35).add(0.8);
        const thrown = mix(night, day, g.air.day).mul(shown.mul(glitter).mul(u.dew).mul(p.dew.brightness));
        const breath = mix(tint(p.breath.night.color, p.breath.night.light), tint(p.breath.day.color, p.breath.day.light), g.air.day).mul(smoothstep(0, 0.1, t).mul(float(1).sub(t).pow(1.5)));
        return cast<V3>(mix(thrown, breath, dot.home.y).mul(dot.extraB.w).mul(kind.x));
      },
      scale: (dot) => {
        const at = printU.element(int(dot.home.x));
        const kind = kindU.element(int(dot.home.x));
        const age = time.sub(at.w).sub(dot.extraB.y);
        const wider = age.div(kind.w).mul(0.9).mul(dot.home.y).add(1);
        return cast<F>(kind.z.mul(step(0, age)).mul(step(age, kind.w)).mul(wider));
      },
      renderOrder: 2,
      name: 'dew:particles',
    });

    /** Whoever breathes: when it does next, and into which of its two places. */
    const lungs = Array.from({ length: animals.length + 1 }, () => ({ next: 1 + 4 * rand(), turn: 0 }));
    const breathe = (who: number, o: { readonly breath?: z.infer<typeof treadSchema>['breath'] }, size: number, x: number, zz: number, hx: number, hz: number, pace: number, there: number, body: Body | null = null): void => {
      const lung = lungs[who] as (typeof lungs)[number];
      if (!o.breath || breathing === 0 || now < lung.next) return;
      const { every, height, ahead, reach, size: wide, light, standing } = o.breath;
      lung.next = now + every * (0.8 + 0.4 * rand());
      if (there < 0.05) return;
      const slot = places.breath(who, lung.turn++);
      const mouth = body?.mouth() ?? null;
      const px = (mouth ? mouth.x : x) + hx * ahead * size;
      const pz = (mouth ? mouth.z : zz) + hz * ahead * size;
      const high = mouth ? mouth.y + height * size : Math.max(valley.height(px, pz), valley.river.level) + height * size * (standing + (1 - standing) * Math.min(1, pace / 2));
      (prints[slot] as Vector4).set(px, high, pz, now);
      (kinds[slot] as Vector4).set(light * there, reach * (0.7 + 0.3 * size), wide, p.breath.life);
      (ways[slot] as Vector4).set(hx * pace, hz * pace, hx, hz);
    };

    // ---- The walkers ----
    let now = 0;
    let lastRing = -1000;
    const print = (slot: number, x: number, zz: number, when: number, weight: number, dew: { readonly reach: number; readonly size: number }): number => {
      const y = Math.max(valley.height(x, zz), valley.river.level);
      (prints[slot] as Vector4).set(x, y, zz, when);
      (kinds[slot] as Vector4).set(Math.min(1.3, 0.35 + 0.65 * weight), dew.reach * (0.5 + 0.5 * weight), dew.size, p.dew.life * (0.7 + 0.3 * weight));
      if (Math.hypot(x - EYE.x, zz - EYE.z) < p.nearby) addStep(g, x, zz, when, weight);
      if (when - lastRing > p.rings.rest && addRing(g, x, zz, when, Math.min(1, weight))) lastRing = when;
      return y;
    };
    /** Who is heard just now, and how far away each is that walks (nearer than it is while it is heard, so that two do not take turns step by step). */
    const heard = new Uint8Array(animals.length);
    const away = new Float64Array(animals.length);
    const listen = (voices: number): void => {
      for (let w = 0; w < heard.length; w++) if (heard[w]) away[w] = (away[w] as number) * 0.8;
      for (let w = 0; w < heard.length; w++) {
        const own = away[w] as number;
        let nearer = 0;
        for (let v = 0; v < heard.length; v++) if ((away[v] as number) < own || (away[v] === own && v < w)) nearer++;
        heard[w] = own < Infinity && nearer < voices ? 1 : 0;
      }
    };
    const walkers = animals.map(({ herd, animal, i }, w) => {
      /** How much of it has come into the valley; seconds it has been held up, how much it is held now (0..1), and how soon it halts after the others. */
      const there = { share: herd.from[1] <= 0 ? 1 : 0, held: 0, halt: 0, late: 1.3 * rand() };
      /** Whether its own feet tell where it treads. */
      const seen = { planted: false };
      const weight = herd.weight * Math.min(1, animal.size * animal.size);
      const tread = (foot: number, x: number, zz: number, when: number, shown: number): void => {
        const felt = weight * shown * there.share;
        if (felt < 0.04) return;
        const y = print(places.foot(w, foot), x, zz, when + there.held, felt, herd.dew);
        if (heard[w]) ctx.sounds.emit('footstep', x, y, zz, herd.sound * felt);
      };
      return { herd, animal, i, treads: new Treads(new Walk(planOf(herd, i)), gaitOf(herd, i), tread), followed: new Followed(gaitOf(herd, i), (...step) => !seen.planted && tread(...step)), body: new Body(herd, tread), seen, there };
    });
    /** Until when they stand and look up (from a QUAD), and since when. */
    const hush = { from: -1000, to: -1000 };
    g.tracks = p.herds.map((herd) => {
      const first = animals.findIndex((a) => a.herd === herd);
      const walk = new Walk({ ...planOf(herd, 0), phase: 0 });
      const at = { x: 0, z: 0, hx: 0, hz: 1 };
      const points = new Float32Array(2 * 96);
      for (let i = 0; i < 96; i++) {
        walk.place((walk.length * i) / 96, at);
        points[i * 2] = at.x;
        points[i * 2 + 1] = at.z;
      }
      return { first: Math.max(0, first), points, height: herd.body.height, radius: herd.body.radius };
    });

    // ---- The one that comes past ----
    /** A tread close by may shake the view by a hair. */
    const tremble = (x: number, zz: number, felt: number): void => {
      const strength = p.step.shake * (1 - ramp(34, 90, Math.hypot(x - EYE.x, zz - EYE.z))) * felt * frameUniforms.worldEvents.value;
      if (strength > 0.02) ctx.shakeWorld?.(strength, 0.5);
    };
    const { follow } = p;
    const hunt = follow && ((): { readonly followed: Followed; readonly body: Body; readonly seen: { planted: boolean } } => {
      const seen = { planted: false };
      const tread: OnTread = (foot, x, zz, when) => {
        const y = print(places.passer(foot), x, zz, when, follow.weight, follow.dew);
        ctx.sounds.emit('footstep', x, y, zz, follow.sound * follow.weight);
        tremble(x, zz, follow.weight);
      };
      return { followed: new Followed(follow.gait, (...step) => !seen.planted && tread(...step)), body: new Body(follow, tread), seen };
    })();
    const passed = g.bodyValues[MAX_WALKERS - 1] as Vector4;
    const passAt = g.walkerValues[MAX_WALKERS - 1] as Vector4;

    // ---- A step for every landing ----
    let answer = 0;
    let lastAnswer = -1000;
    let rows = 0;
    const land = (column: number): void => {
      const since = now - lastAnswer;
      if (since < p.step.rest) return;
      lastAnswer = now;
      const off = Math.min(1, Math.abs(column - 5) / 4.5);
      const side = column === 5 ? (rand() < 0.5 ? -1 : 1) : Math.sign(column - 5);
      const [a0, a1] = p.step.azimuth;
      const [d0, d1] = p.step.distance;
      const at = spotAt(side * (a0 + (a1 - a0) * Math.min(1, 0.7 * off + 0.35 * rand())), d0 + (d1 - d0) * rand());
      // Pieces that rain down make lighter steps than one that is set down with care.
      const weight = p.step.weight * (0.62 + 0.38 * Math.min(1, since / 1.1)) * (0.8 + 0.2 * Math.min(1, rows / 14));
      const y = print(places.answer(answer++), at.x, at.z, now, weight, p.step);
      if (p.step.sound > 0) ctx.sounds.emit('footstep', at.x, y, at.z, p.step.sound * weight);
      const strength = p.step.shake * weight * frameUniforms.worldEvents.value;
      if (strength > 0.02) ctx.shakeWorld?.(strength, 0.45);
    };

    let nextRing = 1.5;
    return {
      object: cloud.object,
      reactive: { dew: u.dew, spread: u.spread },
      update(f) {
        now = f.time;
        const dt = Math.min(0.25, f.dt);
        const come = cometGrowth(f.game.progress, f.game.daylight ?? 1, 1);
        for (let w = 0; w < walkers.length; w++) {
          const { herd, animal, i, treads, followed, body, seen, there } = walkers[w] as (typeof walkers)[number];
          const goal = herd.from[1] <= 0 ? 1 : ramp(herd.from[0], Math.max(herd.from[0] + 1e-3, herd.from[1]), come);
          there.share += (goal - there.share) * (1 - Math.exp(-dt / 2.5));
          const model = ctx.layer?.(herd.id)?.children[i];
          let { place } = treads;
          let shown = 1;
          let pace = 0;
          if (model) {
            // A layer shows it: where its model is, there it treads.
            ({ place } = followed);
            const { x, z: zz } = place;
            there.held = 0;
            seen.planted = body.is(model);
            if (model.visible) {
              followed.update(model.position.x, model.position.z, f.time);
              pace = Math.min(12, Math.hypot(place.x - x, place.z - zz) / Math.max(1e-3, dt));
              if (seen.planted) body.tread(pace, f.time);
            } else {
              followed.lose();
              body.planted.lose();
              shown = 0;
            }
          } else {
            const stand = now >= hush.from + there.late && now < hush.to + there.late ? 1 : 0;
            there.halt += (stand - there.halt) * (1 - Math.exp(-dt / 0.45));
            there.held += dt * there.halt;
            treads.update(f.time - there.held);
            shown = treads.state.shown;
            pace = treads.state.pace * herd.speed * (1 - there.halt);
          }
          const half = herd.body.length * animal.size;
          (g.walkerValues[w] as Vector4).set(place.x, place.z, place.hx * half, place.hz * half);
          (g.bodyValues[w] as Vector4).set(herd.body.radius * animal.size, there.share * shown * STIR, 0, 0);
          breathe(w, herd, animal.size, place.x, place.z, place.hx, place.hz, pace, there.share * shown, model ? body : null);
          away[w] = pace > 0.2 && there.share * shown > 0.2 ? Math.hypot(place.x - EYE.x, place.z - EYE.z) : Infinity;
        }
        // Whoever comes past close by is heard before the herds.
        listen(Math.max(0, p.voices - (passed.y > 0.05 ? 1 : 0)));
        if (follow && hunt) {
          // The model layer hides whoever is not on the way past.
          const { followed, body, seen } = hunt;
          const animal = ctx.layer?.(follow.layer)?.children.find((o) => o.visible);
          if (animal) {
            const { place } = followed;
            const { x, z: zz } = place;
            followed.update(animal.position.x, animal.position.z, f.time);
            seen.planted = body.is(animal);
            if (seen.planted) body.tread(Math.min(30, Math.hypot(place.x - x, place.z - zz) / Math.max(1e-3, dt)), f.time);
            passAt.set(place.x, place.z, place.hx * follow.body.length, place.hz * follow.body.length);
            passed.set(follow.body.radius, Math.min(1, passed.y + dt / 0.6), 0, 0);
            breathe(animals.length, follow, 1, place.x, place.z, place.hx, place.hz, 6, 1, body);
          } else {
            followed.lose();
            body.planted.lose();
            passed.y = Math.max(0, passed.y - dt / 0.6);
          }
        }
        // Fish and drops from overhanging ferns: the river is never quite still.
        nextRing -= dt;
        if (nextRing <= 0) {
          const [r0, r1] = p.rings.alone;
          nextRing = r0 + (r1 - r0) * rand();
          for (let tries = 0; tries < 6; tries++) {
            const at = spotAt(21 + 20 * rand(), 44 + 70 * rand() * rand());
            if (valley.shore(at.x, at.z) > -2.5) continue;
            if (f.time - lastRing > p.rings.rest) {
              addRing(g, at.x, at.z, f.time, p.rings.strength * (0.6 + 0.4 * rand()));
              lastRing = f.time;
            }
            break;
          }
        }
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') rows = e.rows;
        else if (e.kind === 'lock') {
          land(e.column ?? 5);
          rows = 0;
        } else if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear) && frameUniforms.worldEvents.value > 0 && p.hush > 0) {
          if (now > hush.to) hush.from = now + 0.6;
          hush.to = now + 0.6 + p.hush;
        }
      },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
