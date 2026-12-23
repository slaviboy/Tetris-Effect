/**
 * The light on a monarch's wings (pure TypeScript, unit-tested; the same lines run in the shader,
 * see `motion.ts`).
 *
 * A wing is a thin stained pane with two faces. The upper one is orange, the under side a pale tan,
 * which is why a sleeping cluster looks like dead leaves and a waking one like fire. Sun on the far
 * side of a wing shines through it, deeper and more saturated than sun on the near side. Under the
 * moon there is next to no colour; what warmth is left is a faint glow along the wing edges.
 */
import { DAYLIGHT } from '@prismfall/sdk';
import type { Val, Vec } from './motion';

export type Rgb = readonly [number, number, number];

const each = (f: (c: 0 | 1 | 2) => Val): Vec => ({ x: f(0), y: f(1), z: f(2) });
const part = (v: Vec, c: 0 | 1 | 2): Val => (c === 0 ? v.x : c === 1 ? v.y : v.z);

/**
 * What the host's night leaves of a lit surface (CONTENT_GUIDE.md, section 6.1): this share of its
 * light, in this colour. The light here is worked out as it is to be seen, so it is divided by it at
 * the end; otherwise the first sun on a tree would be a dull brown, and the kick of a clear, which
 * lifts the night for a second, would light up ten thousand insects at once.
 */
export const NIGHT = { share: DAYLIGHT.floor, tint: DAYLIGHT.tint } as const;
const left = (day: Val, c: 0 | 1 | 2): Val => day.mix(NIGHT.share, 1).mul(day.mix(NIGHT.tint[c], 1));
const undone = (day: Val, c: 0 | 1 | 2): Val => day.mul(0).add(1).div(left(day, c));

/** What is seen of light given to the material, once the night has taken its share. */
export const asSeen = (v: Vec, day: Val): Vec => each((c) => part(v, c).mul(left(day, c)));

/** What the manifest sets of the light (linear colours, strengths included). */
export interface Lamps {
  /** The way to the sun and to the moon (unit vectors). */
  readonly sunAt: Rgb;
  readonly moonAt: Rgb;
  readonly sun: Rgb;
  readonly moon: Rgb;
  /** What the open sky and the others about it send into the shade, by day. */
  readonly sky: Rgb;
  readonly floor: Rgb;
  /** The under side's own colour, and how far it covers the upper side's pattern there. */
  readonly under: Rgb;
  readonly underShare: number;
  /** Light that comes through a wing, against light it throws back. */
  readonly through: number;
  /** The colour of the glow along the edges. */
  readonly glow: Rgb;
  /** The colour of a tree the sun has not reached, and how much of their own its insects keep there. */
  readonly dim: Rgb;
  readonly asleep: number;
  /** How bright the first sun leaves a tree while the rest of the world is still dark: a share of its light by day. */
  readonly dawn: number;
}

/** One dot of a wing, and what falls on it. */
export interface Pane {
  /** Its colour on the upper side. */
  readonly paint: Vec;
  /** 0 inside the wing .. 1 at its margin. */
  readonly edge: Val;
  /** The way the upper face looks, and the way to the eye (unit vectors, the world's axes). */
  readonly face: Vec;
  readonly eye: Vec;
  /** 1 where the sun has reached it. */
  readonly sun: Val;
  /** How open its place is to the light: 1 on the sun's side of a cluster, little under the others. */
  readonly shade: Val;
  /** How far the wings are open or beating, 0..1: an edge shows more of its glow then. */
  readonly open: Val;
  /** The run's daylight, 0..1. */
  readonly day: Val;
  /** Strength of the glow and of all light (1 = as set). */
  readonly glow: Val;
  readonly bright: Val;
}

/** The brightest a sunlit wing gets, and where it begins to be held back: above it the picture's tone curve would bleach orange to salmon. */
export const BRIGHTEST = { knee: 0.5, top: 0.78 } as const;

/** `v` with its brightest channel held below `top`: the colour stays as saturated as it was. */
function held(v: Vec): Vec {
  const most = v.x.max(v.y).max(v.z);
  const over = most.sub(BRIGHTEST.knee).max(0);
  const kept = most.min(BRIGHTEST.knee).add(over.div(over.div(BRIGHTEST.top - BRIGHTEST.knee).add(1))).div(most.max(1e-4));
  return each((c) => part(v, c).mul(kept));
}

const facing = (a: Vec, b: Rgb): Val => a.x.mul(b[0]).add(a.y.mul(b[1])).add(a.z.mul(b[2]));

/** Linear light the dot throws back or lets through, as the material is to be given it. */
export function wingLight(p: Pane, l: Lamps): Vec {
  const seen = p.face.x.mul(p.eye.x).add(p.face.y.mul(p.eye.y)).add(p.face.z.mul(p.eye.z));
  const upper = seen.smoothstep(-0.06, 0.06);
  const luma = p.paint.x.mul(0.2126).add(p.paint.y.mul(0.7152)).add(p.paint.z.mul(0.0722));
  // The under side keeps the pattern's light and dark, under a pale skin of its own.
  const pattern = luma.mul(1.9).add(0.05).min(1).mul(l.underShare);
  const own = each((c) => upper.mix(part(p.paint, c).mul(1 - l.underShare).add(pattern.mul(l.under[c])), part(p.paint, c)));
  // Before the sun has come to a tree it is grey, whatever the hour: most of the colour is in the light.
  const grey = own.x.mul(0.3).add(own.y.mul(0.5)).add(own.z.mul(0.2));
  const colour = p.sun.mul(1 - l.asleep).add(l.asleep);
  const skin = each((c) => colour.mix(grey.mul(l.dim[c]), part(own, c)));

  const toSun = facing(p.face, l.sunAt);
  const near = toSun.mul(seen).smoothstep(-0.02, 0.02);
  // Spread wings catch more of it than folded ones: a wave of openings is a wave of light.
  const direct = toSun.abs().mul(0.8).add(0.2).mul(p.open.mul(0.55).add(0.72)).mul(p.sun).mul(p.shade.smoothstep(0.3, 0.95));
  const moonlit = facing(p.face, l.moonAt).abs().mul(0.7).add(0.3).mul(p.shade.mul(0.75).add(0.25));
  // A face turned up sees the sky, one turned down sees the others about it.
  const high = p.face.y.mul(upper.mul(2).sub(1)).mul(0.5).add(0.5);
  const about = p.shade.mul(0.6).add(0.4).mul(p.day.max(p.sun.mul(0.6)));
  // By the moon the eye sees shapes, hardly colours: a little of the orange stays.
  const pale = grey.mul(0.72);
  const moonShare = moonlit.mul(p.sun.mul(0.75).oneMinus()).mul(p.day.oneMinus());
  const sunlit = each((c) => {
    const back = part(skin, c).mul(l.sun[c]);
    // Through the pane: its own colour twice over.
    const through = part(p.paint, c).mul(part(p.paint, c).mul(0.55).add(0.45)).mul(l.sun[c] * l.through);
    const shadow = part(skin, c).mul(high.mix(l.floor[c], l.sky[c])).mul(about);
    return near.mix(through, back).mul(direct).add(shadow);
  });
  const kept = held(sunlit);
  const first = p.day.mix(l.dawn, 1);
  return each((c) => {
    const moon = pale.add(part(own, c).mul(0.28)).mul(l.moon[c]).mul(moonShare);
    return part(kept, c).mul(first).add(moon).mul(undone(p.day, c)).mul(p.bright);
  });
}

/** The faint warm light along the wing edges: the grove's own light at night, next to nothing in the sun. */
export function edgeLight(p: Pane, l: Lamps): Vec {
  const night = p.day.oneMinus().mul(0.85).add(0.15);
  const warm = p.edge.mul(p.edge).mul(p.open.mul(0.8).add(0.2)).mul(night).mul(p.sun.mul(-0.8).add(1)).mul(p.glow).mul(p.bright);
  return each((c) => warm.mul(l.glow[c]).mul(undone(p.day, c)));
}
