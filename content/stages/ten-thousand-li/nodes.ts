import type { Texture } from 'three/webgpu';
import { Break, Fn, If, Loop, abs, atan, clamp, dot, exp, float, length, max, mix, normalize, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise } from '@game/sdk';
import { GUSTS, f, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { EYE, FRONT, MOON, REACH, VIEWER } from './place';
import { NEAR, SIGNALS } from './signals';

/**
 * The light of this world for the shaders: the sky in a direction, what the air and the mist make of things far away,
 * the gusts and the signals that run along the Wall, and what stands before what. This world has hours of its own,
 * the same in the menus and in a run: every material here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;
/** The level way to the moon. */
const MOONWARD = [Math.sin(MOON[0] * RAD), 0, -Math.cos(MOON[0] * RAD)] as const;

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(air: Air, dir: V3): F {
  const c = air.p.calm;
  const side = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  const kept = mix(float(c.night), float(c.day), f(air.u.hour));
  return f(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

/** The level part of a direction, as long as one. */
export const levelOf = (dir: V3): V3 => v3(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-4))));

/** The light of the bare sky in a direction, without clouds, stars or fires: also what far things fade into. */
export function skyLight(air: Air, dir: V3): V3 {
  const c = air.u.color;
  const up = f(dir.y.max(0));
  const low = f(smoothstep(0, 0.3, up).oneMinus().pow(1.6).oneMinus());
  let sky = v3(mix(mix(c.horizon, c.middle, low), c.zenith, smoothstep(0.12, 0.75, up)));
  // The bright place where the sun is about to come up, right of the picture; the violet band across from it.
  const towards = f(dot(levelOf(dir), levelOf(v3(air.u.sun))));
  const warm = f(smoothstep(-0.55, 1, towards).mul(exp(up.div(-0.16))));
  sky = v3(mix(sky, c.glow, warm.mul(0.9)));
  const band = f(up.sub(0.09).div(0.08));
  return v3(mix(sky, c.belt, exp(band.mul(band).negate()).mul(smoothstep(-0.8, 0.35, towards).oneMinus()).mul(0.8)));
}

/** What the distance makes of a colour, `metres` away. */
export function distant(air: Air, color: V3, dir: V3, metres: F): V3 {
  const clear = f(exp(metres.div(air.u.clear).negate()));
  const veil = v3(mix(air.u.color.veil, skyLight(air, levelOf(dir)), clear.oneMinus().mul(0.75).add(0.1)));
  return v3(mix(veil, color, clear));
}

/** Metres to the first and to the last rank of the mist's billows; each stands further off than the one before it by the same share. */
const RANKS = [250, 6800] as const;

/** How high the billows of a rank stand `along` it (metres), about -1..1: long swells, round heads on them with clefts between, and smaller heads on those. */
function crestOf(air: Air, along: F, rank: F, small: F | number): F {
  const t = f(air.u.time);
  const at = (size: number, turn: number, k: number): F => f(bakedNoise(v3(vec3(along.add(t.mul(2.2)).div(size), rank.mul(turn).add(t.mul(1.1 / size)), k))));
  const heads = (size: number, turn: number, k: number): F => f(at(size, turn, k).abs().mul(-2.7).add(0.62));
  return f(at(820, 1.37, 1.7).mul(1.05).add(heads(230, 2.71, 5.3).mul(0.52)).add(heads(74, 3.43, 9.1).mul(0.24).mul(small)));
}

/**
 * The mist that lies in the valleys: how much of it is between the eye and a place (`metres` away along the
 * ground, `rise` up for each of them), and its light. From a ridge one sees a sea of mist from the side: rank
 * behind rank of billows, every crest bright before the shade of the next. So it is drawn, from the nearest rank to
 * the last one before the place; what is left lies in the plain mist under them, and slopes and towers rise out of it.
 */
export function valleyMist(air: Air, dir: V3, metres: F, rise: F, ranks: number): { cover: F; color: V3 } {
  const { u, p } = air;
  const c = u.color;
  const { tall, soft, thick } = p.mist;
  const walk = Fn(() => {
    const level = f(length(dir.xz).max(1e-3));
    const [sx, sz] = [f(dir.x.div(level)), f(dir.z.div(level).negate())];
    const side = f(atan(sx, sz));
    const left = f(float(1).toVar());
    const light = v3(vec3(0, 0, 0).toVar());
    const set = (what: unknown, v: unknown): void => (what as { assign(v: unknown): void }).assign(v);
    const sunward = v3(levelOf(v3(u.sun)));
    // By night it is lit by the moon, over the viewer's left shoulder; then by the sun, from the right.
    const from = f(mix(MOONWARD[0], sunward.x, smoothstep(0.3, 0.5, u.hour)));
    const towards = f(dot(vec3(sx, 0, sz.negate()), sunward).mul(0.5).add(0.5));
    const bright = v3(mix(c.crest, c.glow, towards.mul(towards).mul(0.55)));
    const veil = v3(mix(c.veil, skyLight(air, levelOf(dir)), 0.45));
    const down = f(rise.negate().max(0.002));
    // A ridge with a tower stands in the mist before the slope of the great mountain: the mist takes both for one, or
    // the outline of that tower would be cut out of it.
    const own = f(float(VIEWER.high).add(rise.mul(metres)));
    const far = f(mix(metres, metres.max(1345), smoothstep(930, 1010, metres).mul(smoothstep(-34, -24, f(u.mist.sub(own))))));
    // Metres to where one looks into the mist, and whether the land one looks at lies under it (a knoll half way there: or
    // hardly looks out of it): then only the mist counts, and no edge of a hill down there may show.
    const into = f(float(VIEWER.high).sub(u.mist).max(1).div(down));
    const height = f(float(VIEWER.high).add(rise.mul(far)));
    const least = f(mix(float(-30), 5, smoothstep(1060, 1300, far)));
    const sunk = f(smoothstep(least, least.add(20), f(u.mist.sub(height))).mul(smoothstep(450, 900, far)));
    const ends = f(mix(far, into.mul(2.4), sunk));
    If(far.greaterThan(RANKS[0]).and(height.lessThan(u.mist.add(tall * 1.7))), () => {
      const share = Math.log(RANKS[1] / RANKS[0]) / ranks;
      Loop({ start: 0, end: ranks, type: 'int' } as never, (({ i }: { i: F }) => {
        const rank = f(float(i));
        const way = f(exp(rank.add(0.5).mul(share)).mul(RANKS[0]));
        If(way.greaterThan(ends).or(left.lessThan(0.02)), () => {
          Break();
        });
        const along = f(side.mul(way));
        const small = f(smoothstep(900, 3200, way).oneMinus());
        const crest = crestOf(air, along, rank, small);
        const under = f(u.mist.add(crest.mul(tall)).sub(VIEWER.high).sub(rise.mul(way)));
        const edge = f(way.mul(0.0035).add(soft));
        const there = f(smoothstep(edge.negate(), edge, under).mul(smoothstep(0.86, 1, way.div(ends)).oneMinus()).mul(smoothstep(RANKS[0], RANKS[0] * 1.9, way)));
        // A crest is bright, most of all on the side of the light; further down it lies in its own shade.
        const over = f(crest.sub(crestOf(air, f(along.add(from.mul(way.mul(0.02).add(24)))), rank, 0)));
        const lit = f(exp(under.max(0).div(tall * -0.55)).mul(0.72).add(over.mul(p.mist.light)).add(crest.mul(0.26)).clamp(0, 1));
        const body = v3(mix(veil, mix(c.mist, bright, lit), exp(way.mul(-0.8).div(u.clear))));
        set(light, light.add(body.mul(left.mul(there))));
        set(left, left.mul(there.oneMinus()));
      }) as never);
    });
    // The plain mist: it reaches up into the folds of the slopes, and over it hangs what the billows breathe out.
    const thins = f(far.mul(0.009).add(13));
    If(far.greaterThan(RANKS[0]).and(height.lessThan(u.mist.add(tall * 3).add(thins.mul(5)))), () => {
      const [x, away] = [f(sx.mul(far)), f(sz.mul(far))];
      // On the far shore it creeps up in tongues, so that no level line shows where it ends.
      const tongues = f(bakedNoise(v3(vec3(x.div(760).sub(u.time.mul(0.0024)), away.div(760), 7.7))).add(0.12).max(0).mul(tall * 3.2).mul(smoothstep(700, 2600, far)));
      const top = f(u.mist.add(bakedNoise(v3(vec3(x.div(330).add(u.time.mul(0.004)), away.div(330), 3.3))).mul(tall * 0.8)).add(tongues));
      const foot = f(height.sub(top));
      const over = f(mix(exp(foot.max(0).div(thins.negate())), float(1), sunk));
      const through = f(foot.negate().max(0).div(down).min(far));
      const plain = f(exp(through.mul(thick / -80)).mul(over.mul(smoothstep(300, 1300, far)).mul(-0.78 * Math.min(1, thick)).add(1)).mul(sunk.mul(Math.min(1, thick)).oneMinus()));
      // Close over the billows as bright as they are, so that no edge shows.
      const body = v3(mix(veil, mix(c.mist, bright, over.mul(over).mul(0.42).add(0.2)), exp(f(mix(far, into.mul(1.6), sunk)).mul(-0.8).div(u.clear))));
      set(light, light.add(body.mul(left.mul(plain.oneMinus()))));
      set(left, left.mul(plain));
    });
    return vec4(light, left);
  });
  const got = v4(walk());
  const cover = f(got.w.oneMinus().clamp(0, 1));
  return { cover, color: v3(got.xyz.div(cover.max(1e-3))) };
}

/** A distance as the way of a gust or a signal: 0 at the near tower, 1 at the last ridge. */
const LONG = Math.log(4200 / NEAR);

/** How strongly a gust blows `metres` away. */
export function gustAt(air: Air, metres: F): F {
  const way = f(metres.max(14).div(NEAR).log().div(LONG));
  let sum = f(float(0));
  for (let i = 0; i < GUSTS; i++) {
    const gust = v4(air.u.gusts.element(i));
    const off = f(way.sub(gust.x).div(air.p.gust.wide));
    // A soft front and a long tail.
    const shape = f(mix(exp(off.mul(off).mul(-1.1)), exp(off.mul(0.42)), smoothstep(-0.1, 0.1, off).oneMinus()));
    sum = f(sum.add(shape.mul(gust.w)));
  }
  return f(sum.min(2));
}

/** Seconds since the tower at so many metres began the `i`-th signal, how many fires it shows, and how strong the signal is; `back`: as it was so many seconds ago. */
const heard = (air: Air, i: number, metres: F, back?: F): { t: F; count: F; strength: F } => {
  const s = v4(air.u.signals.element(i));
  const t = f(s.x.sub(metres.max(NEAR).div(NEAR).log().mul(air.p.signal.pace)));
  return { t: back ? f(t.sub(back)) : t, count: f(s.y), strength: f(s.z) };
};

/** How strongly the `k`-th fire of a tower burns that stands so many metres away, or burnt `back` seconds ago: `burns` of signals.ts for the shaders. */
export function burnAt(air: Air, metres: F, k: F, back?: F): F {
  const s = air.p.signal;
  let most = f(float(0));
  for (let i = 0; i < SIGNALS; i++) {
    const { t, count, strength } = heard(air, i, metres, back);
    const own = f(t.sub(k.mul(s.gap)));
    const bump = f(own.sub(0.55).div(0.4));
    const out = f(smoothstep(0, s.fall, t.sub(count.sub(1).mul(s.gap)).sub(s.hold)).oneMinus());
    most = f(max(most, smoothstep(0, 0.6, own).mul(exp(bump.mul(bump).negate()).mul(0.7).add(1)).mul(out).mul(smoothstep(k.add(0.4), k.add(0.6), count)).mul(strength)));
  }
  return most;
}

/** The light all fires of a tower throw together on what stands so many metres away: 1 for one steady fire. */
export function signalLight(air: Air, metres: F): F {
  const s = air.p.signal;
  let sum = f(float(0));
  for (let i = 0; i < SIGNALS; i++) {
    const { t, count, strength } = heard(air, i, metres);
    const lit = f(clamp(t.div(s.gap).add(0.35), 0, count));
    const out = f(smoothstep(0, s.fall, t.sub(count.sub(1).mul(s.gap)).sub(s.hold)).oneMinus());
    sum = f(sum.add(lit.max(1e-4).pow(0.75).mul(out).mul(strength)));
  }
  return f(sum.min(5));
}

// ---------------------------------------------------------------- what stands where

/** One divided by the metres straight ahead, out of the two numbers in which the map keeps them. */
const nearOf = (place: V3): F => f(exp(place.x.mul(256 / 257).add(place.y.div(257)).mul(-Math.log(REACH[1] / REACH[0]))).div(REACH[0]));
const read = (map: Texture, spot: V2, level: F | number = 0): V3 => v3(v4(texture(map, spot).level(float(level as number))).rgb);

/** Where a place (across and up for a metre straight ahead) lies in the picture ahead. */
export const spotOf = (x: F, y: F): V2 => v2(vec2(x.div(FRONT.side).mul(0.5).add(0.5), float(FRONT.to).sub(y).div(FRONT.to - FRONT.from)));

/**
 * The picture as it is seen from beside the place it was drawn from: what is near moves against what is far, and
 * hides it. `x` and `y` say where one looks (across and up for a metre straight ahead), `off` how far the eye is
 * from the picture's own (metres). It goes from near to far along the line on which the answer must lie, until
 * something is there. `map` says how far things are, with crowns and bushes as solid things: between a leaf and the
 * sky behind it, one point beside the other, the search would tear them to stripes. Gives where to look in the picture.
 */
export function shifted(map: Texture, x: F, y: F, off: V3, steps: number): V2 {
  const walk = Fn(() => {
    const by = v2(vec2(off.x.add(x.mul(off.z)), off.y.add(y.mul(off.z))));
    // Nothing is nearer than this: the slope below the viewer falls away.
    const most = f(mix(float(1 / 17), float(1 / 34), smoothstep(-0.42, -0.1, y)));
    const each = f(most.div(steps));
    const near = f(most.toVar());
    const found = v2(vec2(x, y).toVar());
    const before = f(most.toVar());
    const set = (to: unknown, v: unknown): void => (to as { assign(v: unknown): void }).assign(v);
    Loop({ start: 0, end: steps, type: 'int' } as never, () => {
      const at = v2(vec2(x, y).add(by.mul(near)));
      const here = nearOf(read(map, spotOf(f(at.x), f(at.y))));
      If(here.greaterThanEqual(near), () => {
        // Between this step and the last one: where the line meets the surface.
        const share = f(before.div(before.add(here.sub(near)).max(1e-6)).clamp(0, 1));
        set(found, vec2(x, y).add(by.mul(near.add(each).sub(each.mul(share)))));
        Break();
      });
      set(before, near.sub(here));
      set(near, near.sub(each));
      set(found, at);
    });
    return found;
  });
  return v2(walk());
}

/** Whether a place (metres from the eye) shows, or something of the picture ahead stands before it: 1 it shows. */
export function shows(map: Texture, at: V3, give: F | number = 1.5): F {
  const deep = f(at.z.negate().max(1));
  const spot = spotOf(f(at.x.div(deep)), f(at.y.div(deep)));
  const there = nearOf(read(map, spot));
  // Compared as one over the distance, so that far away more is forgiven.
  const own = f(float(1).div(deep));
  const slack = f(own.mul(own).mul(give));
  const inside = f(smoothstep(0, 0.004, spot.x).mul(smoothstep(0.996, 1, spot.x).oneMinus()).mul(smoothstep(0, 0.002, spot.y)));
  return f(mix(float(1), smoothstep(own.add(slack.mul(0.5)), own.add(slack.mul(1.5)), there).oneMinus(), inside));
}

/** Metres straight ahead (in the band round the viewer: along the ground) at a place of a map, and how much of it is leaves and grass. */
export function placeAt(map: Texture, spot: V2): { ahead: F; soft: F } {
  const place = read(map, spot);
  return { ahead: f(float(1).div(nearOf(place))), soft: f(place.z) };
}

/** From the world to metres from the eye. */
export const fromEye = (world: V3): V3 => v3(world.sub(vec3(...EYE)));

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));
