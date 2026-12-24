import { Vector4 } from 'three/webgpu';
import { clamp, cos, dot, exp, floor, max, mix, normalize, sin, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, floatUniform, scaledCount, seeded, z, type CallInfo, type ComponentFactory, type EnvironmentContext, type StageGameEvent } from '@prismfall/sdk';
import { lerp, type Vent } from './basin';
import { EruptionClock, habitSchema, type Habit } from './eruption';
import { bowAngleNode, bowNode, calmNode, chance, down, element, f, flightNode, heatNode, throwNode, up, v3 } from './nodes';
import { joinSprings, leaveSprings, REDUCED } from './shared';

/**
 * The geysers. Every droplet leaves its vent again and again in its own time; how fast it leaves is
 * how hard the vent threw at that moment (eruption.ts), and from there it flies on its own, slowed
 * by the air and carried by the wind. Heavy drops make the jet and fall back, fine spray hangs and
 * drifts, a skirt of splashes stands round the vent. By night the water shows its heat and cools as
 * it flies; by day it is white, and where the angle to the sun is right each drop shows its colour
 * of the rainbow (bow.ts).
 */
const habit = (every: [number, number], length: [number, number], strength: [number, number], more: Partial<Habit> = {}) => habitSchema.default(habitSchema.parse({ every, length, strength, ...more }));

const schema = z.object({
  /** Droplets at High, and each geyser's share in the order of the basin's list. */
  count: z.number().int().min(0).max(120_000).default(52_000),
  shares: z.array(z.number().min(0)).min(1).max(4).default([0.42, 0.18, 0.29, 0.11]),
  /** What they are: heavy drops, fine spray, splashes at the foot. */
  mix: z.tuple([z.number(), z.number(), z.number()]).default([0.58, 0.36, 0.06]),
  /** How far the fine spray is blown out from the jet, as a multiple of the jet's own opening. */
  veil: z.number().min(0).default(3.8),
  /** Apparent diameter in pixels of a 1080-line picture, smallest and largest. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.6, 4.4]),
  /** Light of the water by night (its heat) and by day; seconds in which a flying drop loses most of its heat; a slow spray cools further. */
  heatLight: z.number().min(0).default(1.15),
  dayLight: z.number().min(0).default(0.95),
  cooling: z.number().positive().default(8),
  /**
   * The rainbow: its light in the fine spray, the share of it that shows in the thick of the jet
   * (where the drops outshine each other), the white light added inside it, how much larger a drop
   * looks while it shines in the bow, and how far its colour takes the place of its white.
   */
  bow: z
    .object({ light: z.number().min(0).default(2.3), jet: z.number().min(0).max(1).default(0.3), inside: z.number().min(0).default(0.12), swell: z.number().min(0).default(1.6), pure: z.number().min(0).max(1).default(0.9) })
    .prefault({}),
  /** How much of its water a geyser throws at a strength: share = `flow[0]` + `flow[1]` × strength^1.5. */
  flow: z.tuple([z.number().min(0), z.number().min(0)]).default([0.004, 1.35]),
  /** How each geyser keeps its own hours, in the order of the basin's list: grand, summit, fan, spouter. */
  habits: z
    .tuple([
      habit([58, 96], [7, 9.5], [0.5, 0.68], { warn: 5, from: 0, first: 26 }),
      habit([44, 78], [6, 8.5], [0.6, 0.85], { warn: 4.5, from: 0.6, first: 38 }),
      habit([30, 52], [6, 10], [0.5, 0.75], { warn: 3.5, from: 0.2, first: 12 }),
      habit([1.5, 5.5], [7, 13], [0.3, 0.55], { warn: 1.6, from: 0, first: 1.5 }),
    ])
    .prefault([undefined, undefined, undefined, undefined]),
  seed: z.number().default(19),
  /** What a clear of 1, 2 and 3 lines plays: strength of the geyser and the seconds it lasts. */
  clear: z.array(z.tuple([z.number(), z.number()])).length(3).default([[0.5, 5.2], [0.72, 6.2], [0.95, 7.4]]),
  /** Those strengths are for the fan and the summit. As a multiple of them: the grand geyser, which stands in for the fan until that has woken, and the spouter, which plays on the right every time. */
  standIn: z.tuple([z.number().min(0), z.number().min(0)]).default([0.52, 1.4]),
  /** What a QUAD or a perfect clear plays: the grand geyser's strength and seconds, and the summit's answer: its strength, seconds and how long after. */
  quad: z.object({ strength: z.number().default(1), length: z.number().default(9.6), answer: z.number().default(0.95), answerLength: z.number().default(7.6), after: z.number().default(1.7) }).prefault({}),
});
type Params = z.infer<typeof schema>;

/** The geysers by their place in the basin's list. */
export const GRAND = 0;
export const SUMMIT = 1;
export const FAN = 2;
export const SPOUTER = 3;

export interface Play {
  readonly geyser: number;
  readonly strength: number;
  readonly length: number;
  readonly after: number;
}

/**
 * What the basin plays for a clear. One, two or three lines: a geyser on one side, the sides taking
 * turns, higher for more lines, and from two on the great one of that side behind it; before the fan
 * and the summit have woken, the grand geyser and the spouter stand in for them. Four lines, or a
 * perfect clear: the grand geyser at its full height, and the summit answers.
 * `events` is the player's world-events setting: 1 full, 0.5 calm, 0 none.
 */
export function answer(p: Pick<Params, 'clear' | 'standIn' | 'quad'>, lines: number, perfect: boolean, turn: number, arrival: number, events: number): Play[] {
  if (events <= 0 || lines <= 0) return [];
  const calm = lerp(0.55, 1, events);
  if (lines >= 4 || perfect) {
    return [
      { geyser: GRAND, strength: p.quad.strength * calm, length: p.quad.length, after: 0 },
      { geyser: SUMMIT, strength: p.quad.answer * calm, length: p.quad.answerLength, after: p.quad.after },
      { geyser: SPOUTER, strength: calm, length: p.quad.length, after: 0.5 },
    ];
  }
  const [strength, length] = p.clear[Math.min(3, lines) - 1] as [number, number];
  const left = turn % 2 === 0;
  if (left) {
    const grand: Play = { geyser: GRAND, strength: strength * p.standIn[0] * calm, length, after: 0 };
    if (arrival < 0.2) return [grand];
    const fan: Play = { geyser: FAN, strength: strength * calm, length, after: 0 };
    return lines >= 2 ? [fan, { ...grand, after: 0.3 }] : [fan];
  }
  const plays: Play[] = [{ geyser: SPOUTER, strength: Math.min(1, strength * p.standIn[1]) * calm, length, after: 0 }];
  if (arrival >= 0.6 || lines === 3) plays.push({ geyser: SUMMIT, strength: strength * calm, length, after: 0.3 });
  return plays;
}

export interface Droplets {
  readonly count: number;
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Gravity it feels (fine spray falls slowly), its own brightness, whether it is spray. */
  readonly colors: Float32Array;
  /** Geyser, air drag, phase, seconds between two flights. */
  readonly extra: Float32Array;
  /** Direction round the jet, distance from its axis (1 = the edge of the jet), share of the vent's speed, a number of its own. */
  readonly extraB: Float32Array;
}

/** The droplets of all geysers. `drag` and `air`: see the shared parameters. Where the settings leave fewer of them than `p.count`, each is a little larger, so that a column stays a column. */
export function seedDroplets(vents: readonly Vent[], p: Pick<Params, 'count' | 'shares' | 'mix' | 'pixels' | 'veil'>, count: number, drag: readonly [number, number], spray: number, gravity: number, air: readonly number[]): Droplets {
  const rand = seeded(733);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  const total = vents.reduce((a, _, i) => a + (p.shares[i] ?? 0), 0) || 1;
  const kinds = p.mix[0] + p.mix[1] + p.mix[2] || 1;
  const fuller = Math.max(1, p.count / Math.max(1, count)) ** 0.36;
  let i = 0;
  vents.forEach((v, g) => {
    const n = g === vents.length - 1 ? count - i : Math.min(count - i, Math.round((count * (p.shares[g] ?? 0)) / total));
    const pixel = (Math.hypot(v.x, v.y + v.height * 0.5 - 2.65, v.z - 30.26) / 1410) * fuller;
    const long = Math.min(spray, (air[g] as number) * 1.9 + 2.5);
    for (let j = 0; j < n; j++) {
      const pick = rand() * kinds;
      const fine = pick >= p.mix[0] && pick < p.mix[0] + p.mix[1];
      const skirt = pick >= p.mix[0] + p.mix[1];
      positions.set([v.x, v.y, v.z], i * 3);
      sizes[i] = pixel * (fine ? lerp(p.pixels[0], p.pixels[0] * 1.5, rand() ** 2) : lerp(p.pixels[0], p.pixels[1], rand() ** 2.2));
      colors.set([fine ? gravity * 0.3 : gravity, 0.65 + rand() * 0.6, fine ? 1 : 0], i * 3);
      const k = fine ? drag[1] * (0.75 + rand() * 0.5) : drag[0] * (0.8 + rand() * 0.5);
      extra.set([g, k, rand(), fine ? long : (air[g] as number) * (skirt ? 0.5 : 1.1)], i * 4);
      // Most of the water goes nearly the whole way up; some is torn off lower. The skirt is thrown wide and low.
      const speed = skirt ? 0.12 + rand() * 0.3 : fine ? 0.55 + rand() * 0.75 : 1 - 0.5 * rand() ** 2.4;
      extraB.set([rand() * Math.PI * 2, skirt ? 1.6 + rand() * 2.6 : Math.sqrt(rand()) * (fine ? p.veil : 1), speed, rand()], i * 4);
      i++;
    }
  });
  return { count: i, positions, sizes, colors, extra, extraB };
}

function create(ctx: EnvironmentContext, p: Params) {
  const springs = joinSprings(ctx);
  const { basin, thermal, fountains, jets, params, u } = springs;
  const reduced = ctx.quality.reducedMotion;
  const pace = reduced ? REDUCED.pace : 1;
  const time = f(ctx.uniforms.time);
  const bow = floatUniform(p.bow.light);
  const bright = floatUniform(1);
  // Each vent: speed at full strength, how far the jet opens, the way it leans; and the wind over it.
  const ventA = uniformArray(basin.vents.map((v, i) => new Vector4((jets[i]?.speed ?? 1) * (reduced ? Math.sqrt(REDUCED.height) : 1), v.spread, v.lean[0], v.lean[1])), 'vec4');
  const ventB = uniformArray(basin.vents.map((v) => {
    const w = springs.windAt(v.x, v.z);
    return new Vector4(w.x, w.z, v.y, v.height);
  }), 'vec4');
  const seeds = seedDroplets(basin.vents, p, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), params.drag, params.spray, params.gravity, jets.map((j) => j.air));

  type Dot = Parameters<NonNullable<Parameters<typeof dotCloud>[0]['position']>>[0];
  /** The droplet's present flight: when it left (exact, whatever the time), how long ago, and how hard the vent threw then. */
  const flight = (d: Dot) => {
    const every = d.extra.w.div(pace);
    const lap = floor(time.div(every).add(d.extra.z));
    const born = f(lap.sub(d.extra.z).mul(every));
    const age = f(time.sub(born));
    return { born, age, flown: f(age.mul(pace)), strength: throwNode(u.eruptions, f(d.extra.x), born), lap };
  };
  const place = (d: Dot, fl: ReturnType<typeof flight>) => {
    const a = element(ventA, f(d.extra.x));
    const b = element(ventB, f(d.extra.x));
    // The jet sways from spurt to spurt: all the water of one spurt goes the same way.
    const spurt = floor(fl.born.div(0.4));
    const swayA = chance(f(spurt.add(d.extra.x.mul(57)))).sub(0.5);
    const swayB = chance(f(spurt.add(d.extra.x.mul(57)).add(311))).sub(0.5);
    const lap = chance(f(d.extraB.w.mul(97).add(fl.lap.mul(0.137))));
    const round = d.extraB.x.add(lap.mul(2.4));
    const open = a.y.mul(d.extraB.y);
    const way = vec3(a.z.add(cos(round).mul(open)).add(swayA.mul(a.y).mul(0.9)), 1, a.w.add(sin(round).mul(open)).add(swayB.mul(a.y).mul(0.9)));
    const speed = a.x.mul(sqrt(fl.strength)).mul(d.extraB.z).mul(lap.mul(0.1).add(0.95));
    return flightNode(v3(way.mul(speed)), v3(vec3(b.x.mul(d.color.z.mul(0.75).add(0.25)), 0, b.y.mul(d.color.z.mul(0.75).add(0.25)))), f(d.color.x), f(d.extra.y), fl.flown);
  };
  /** The bow's colour in a drop at `at`: nothing unless the drop is at one of the bow's angles. */
  const arcAt = (d: Dot, at: Parameters<typeof bowAngleNode>[0]) => v3(bowNode(bowAngleNode(at, v3(u.opposite))).mul(u.bow).mul(mix(p.bow.jet, 1, d.color.z)));
  const brightest = (c: ReturnType<typeof arcAt>) => clamp(max(c.x, max(c.y, c.z)), 0, 1);
  const cloud = dotCloud({
    positions: seeds.positions,
    sizes: seeds.sizes,
    colors: seeds.colors,
    extra: seeds.extra,
    extraB: seeds.extraB,
    seed: 53,
    bloom: 0.16,
    minPixels: 1.15,
    haze: { color: '#000000', density: params.hazeDensity },
    renderOrder: -4,
    name: 'springs-geysers:particles',
    position: (d) => {
      const fl = flight(d);
      const off = place(d, fl);
      const loose = up(0.6, 5, fl.flown).mul(d.color.z);
      const eddy = currents(v3(d.home.add(off).div(17)), f(time.mul(0.27 * pace))).mul(loose).mul(reduced ? 1.4 : 4.6);
      return v3(d.home.add(off).add(eddy));
    },
    light: (d, at) => {
      const fl = flight(d);
      const fine = f(d.color.z);
      // Heat goes out of it as it flies.
      const t = f(exp(fl.flown.div(-p.cooling)).mul(mix(1, 0.86, fine)));
      const night = heatNode(thermal.heat, t).mul(p.heatLight).mul(mix(1, 0.62, fine));
      const arc = arcAt(d, at);
      const grey = dot(arc, vec3(0.34, 0.4, 0.26));
      const colours = mix(arc, vec3(grey, grey, grey), u.pale).mul(bow);
      // Inside the bow every drop throws a little white light back.
      const inside = down(37, 42.3, bowAngleNode(at, v3(u.opposite))).mul(p.bow.inside).mul(u.bow);
      const side = dot(normalize(at.sub(d.home).mul(vec3(1, 0, 1)).add(vec3(1e-4, 0, 0))), v3(u.toLight)).mul(0.16).add(0.92);
      const day = vec3(0.84, 0.92, 1).mul(p.dayLight).mul(side).mul(mix(1, 0.42, fine));
      // A drop in the bow is seen in its colour, not in white.
      const white = brightest(arc).mul(p.bow.pure).oneMinus();
      const seen = mix(night, day, up(0.36, 0.84, f(u.day))).add(inside).mul(white).add(colours);
      const shown = up(0, 0.05, f(fl.age.div(d.extra.w.div(pace)))).mul(down(0.62, 1, f(fl.age.div(d.extra.w.div(pace)))).mul(fine).add(fine.oneMinus()));
      return v3(seen.mul(shown).mul(d.color.y).mul(bright).mul(clearFront(at).mul(0.5).add(1)).mul(mix(0.2, 1, calmNode(at))));
    },
    scale: (d, at) => {
      const fl = flight(d);
      const b = element(ventB, f(d.extra.x));
      const share = fl.strength.mul(sqrt(fl.strength)).mul(p.flow[1]).add(p.flow[0]);
      const thrown = step(0.012, fl.strength).mul(step(chance(f(d.extraB.w.mul(531).add(fl.lap.mul(0.173)))), share));
      // Heavy drops are gone when they are back on the ground; spray fades before.
      const above = step(b.z.sub(0.4), at.y);
      const spread = mix(1, clamp(fl.flown.mul(0.05).add(0.9), 0.9, 1.4), d.color.z);
      return f(thrown.mul(above).mul(spread).mul(brightest(arcAt(d, at)).mul(p.bow.swell).add(1)));
    },
  });

  const clock = new EruptionClock(p.habits.slice(0, basin.vents.length), p.seed);
  const large = (g: number): boolean => g !== SPOUTER;
  /** Answers still to come. */
  const waiting: { geyser: number; strength: number; length: number; at: number }[] = Array.from({ length: 6 }, () => ({ geyser: 0, strength: 0, length: 0, at: -1 }));
  let turn = 0;
  const play = (geyser: number, strength: number, length: number, after = 0): void => {
    if (after <= 0) {
      fountains.play(geyser, springs.now, strength, length);
      return;
    }
    const slot = waiting.find((w) => w.at < 0);
    if (slot) Object.assign(slot, { geyser, strength, length, at: springs.now + after });
  };
  return {
    object: cloud.object,
    reactive: { ...cloud.reactive, light: bright, bow },
    update(frame: Parameters<typeof springs.tick>[0]) {
      springs.tick(frame);
      for (const w of waiting) {
        if (w.at < 0 || springs.now < w.at) continue;
        fountains.play(w.geyser, springs.now, w.strength, w.length);
        w.at = -1;
      }
      const events = ctx.uniforms.worldEvents.value;
      clock.update(springs.now, u.arrival.value, fountains, large, events <= 0 ? 0 : lerp(0.5, 1, events));
    },
    onGameEvent(e: StageGameEvent) {
      if (e.kind === 'clear') {
        for (const a of answer(p, e.lines, e.perfectClear, turn, u.arrival.value, ctx.uniforms.worldEvents.value)) play(a.geyser, a.strength, a.length, a.after);
        turn++;
      } else if (e.kind === 'danger' && e.active) {
        // The ground is uneasy: the small one boils over.
        play(SPOUTER, 0.7 * ctx.uniforms.worldEvents.value, 5);
      }
    },
    /** `burst` with `{ geyser: 'fan', strength: 0.7, seconds: 6, warn: 3 }`: a call-in or a cue of the music plays one. */
    onCall(call: CallInfo) {
      if (call.action !== 'burst') return;
      const name = typeof call.params.geyser === 'string' ? call.params.geyser : 'spouter';
      const g = basin.vents.findIndex((v) => v.id === name);
      const events = ctx.uniforms.worldEvents.value;
      const awake = u.arrival.value >= (p.habits[g]?.from ?? 0);
      if (g < 0 || events <= 0 || !awake || (large(g) && fountains.until(GRAND) > springs.now && g !== GRAND)) return;
      const number = (key: string, fallback: number): number => (typeof call.params[key] === 'number' ? (call.params[key] as number) : fallback);
      const strength = number('strength', 0.6) * Math.min(1.2, 0.7 + 0.3 * call.strength) * lerp(0.5, 1, events);
      fountains.play(g, springs.now, Math.min(1, strength), number('seconds', 6), number('warn', 0));
    },
    setPresence: cloud.setPresence,
    dispose() {
      cloud.dispose();
      leaveSprings(ctx);
    },
  };
}

export const springsGeysers: ComponentFactory<Params> = {
  type: 'springsGeysers',
  version: 1,
  description: 'Four geysers of dots: surging jets, drifting spray and a rainbow where the angle to the sun is right. They keep their own hours and answer the clears.',
  schema,
  create,
};
