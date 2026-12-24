import { describe, expect, it } from 'vitest';
import { asSeen, BRIGHTEST, edgeLight, fallOn, glowing, NIGHT, wingLight, type Pane } from './light';
import { Num, type Val, type Vec } from './motion';
import { lamps, monarchSwarm } from './swarm';

type Rgb = [number, number, number];
const n = (v: number): Num => new Num(v);
const vec = (v: readonly number[]): Vec => ({ x: n(v[0] as number), y: n(v[1] as number), z: n(v[2] as number) });
const num = (v: Val): number => (v as Num).v;
const rgb = (v: Vec): Rgb => [num(v.x), num(v.y), num(v.z)];
const unit = (v: readonly [number, number, number]): Rgb => {
  const k = Math.hypot(...v);
  return [v[0] / k, v[1] / k, v[2] / k];
};
const luma = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** 0 grey .. 1 a pure colour. */
const depth = (c: Rgb): number => (Math.max(...c) - Math.min(...c)) / Math.max(1e-9, ...c);

const p = monarchSwarm.schema.parse({});
const light = lamps(p.light, p.glow);
const ORANGE: Rgb = [0.72, 0.22, 0.02];
const BLACK: Rgb = [0.02, 0.016, 0.014];
const WHITE: Rgb = [0.75, 0.7, 0.6];

type Setting = { [K in keyof Pane]?: number | Rgb } & { paint?: Rgb; bright?: number; inside?: number };
const pane = (o: Setting = {}): Pane => {
  const f = (k: keyof Pane, d: number): Num => n((o[k] as number | undefined) ?? d);
  return {
    face: vec(unit((o.face as Rgb | undefined) ?? [0, 0.6, 0.8])),
    eye: vec(unit((o.eye as Rgb | undefined) ?? [0, 0, 1])),
    sun: f('sun', 1),
    shade: f('shade', 1),
    open: f('open', 0.5),
    day: f('day', 1),
    glow: f('glow', p.glow.strength),
  };
};
/** The light given to the material, without the glow: `day` the hour. */
const given = (o: Setting = {}): Rgb => {
  const at = pane(o);
  return rgb(wingLight(vec(o.paint ?? ORANGE), fallOn(at, light), at.day, n(o.bright ?? 1), light));
};
/** What the player sees of its glow. */
const glow = (o: Setting = {}): Rgb => {
  const at = pane(o);
  return rgb(asSeen(edgeLight(glowing(vec(o.paint ?? ORANGE), n(o.inside ?? 1)), fallOn(at, light), at.day, n(1), light), at.day));
};
/** What the player sees of all of it: the host's night takes most of a lit surface's light and tints the rest. */
const shown = (o: Setting): Rgb => {
  const [a, b] = [rgb(asSeen(vec(given(o)), pane(o).day)), glow(o)];
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
};

/** The mean over wings turned every way, in the open and under others: what a whole tree looks like. */
const tree = (o: Setting): Rgb => {
  const sum: Rgb = [0, 0, 0];
  const count = 240;
  for (let k = 0; k < count; k++) {
    const y = ((k + 0.5) / count) * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    const c = shown({ ...o, face: [r * Math.cos(k * 2.4), y, r * Math.sin(k * 2.4)], shade: 0.25 + 0.75 * ((k * 0.618) % 1) });
    for (const i of [0, 1, 2]) sum[i] = sum[i]! + c[i]! / count;
  }
  return sum;
};

describe('the light on a wing', () => {
  it('is pale until the sun has come to its tree, and orange from then on, at any hour', () => {
    for (const day of [0.05, 0.3, 1]) {
      const asleep = tree({ day, sun: 0, open: 0.3 });
      const awake = tree({ day, sun: 1, open: 0.6 });
      expect(depth(asleep)).toBeLessThan(0.75);
      expect(depth(awake)).toBeGreaterThan(depth(asleep) + 0.05);
      expect(depth(awake)).toBeGreaterThan(0.8);
      expect(luma(awake)).toBeGreaterThan(luma(asleep) * 1.15);
    }
  });

  it('comes in with the sun, not with the hour: a woken tree is bright in a dark world', () => {
    const first = tree({ day: 0.05, sun: 1 });
    const noon = tree({ day: 1, sun: 1 });
    expect(first[0]).toBeGreaterThan(noon[0] * 0.5);
    expect(first[0]).toBeLessThan(noon[0]);
  });

  it('never gets so bright by day that the orange would bleach, whichever way it is turned', () => {
    const turns: Rgb[] = [[0, 1, 0], [0, 0.6, 0.8], [0.4, -0.8, 0.4], [-0.6, 0.7, -0.3], [0, 0.85, -0.52], [0.9, 0.1, 0.4]];
    for (const face of turns) {
      for (const paint of [ORANGE, WHITE]) expect(Math.max(...given({ face, paint, open: 1 }))).toBeLessThan(BRIGHTEST.top);
      // And it keeps its hue: held back as a whole, not channel by channel.
      expect(depth(given({ face, open: 1 }))).toBeGreaterThan(0.75);
    }
  });

  it('shines through from behind, deeper in colour than from the front', () => {
    // The sun stands beyond the grove: a wing that faces it shows its under side lit from behind.
    const from: Rgb = [...light.sunAt];
    const lit = given({ face: from, eye: from });
    const through = given({ face: from, eye: [-from[0], -from[1], -from[2]] });
    expect(luma(through)).toBeGreaterThan(luma(lit) * 0.3);
    expect(through[1] / through[0]).toBeLessThan(lit[1] / lit[0] + 0.06);
    expect(depth(through)).toBeGreaterThan(0.75);
  });

  it('falls on the open ones: a wave of openings is a wave of light', () => {
    for (const day of [0, 1]) expect(luma(shown({ day, sun: day, open: 1 }))).toBeGreaterThan(luma(shown({ day, sun: day, open: 0 })) * 1.02);
  });

  it('leaves the ones under the others in the shade', () => {
    expect(luma(shown({ shade: 0.15 }))).toBeLessThan(luma(shown({ shade: 1 })) * 0.8);
    expect(luma(shown({ shade: 0.15 }))).toBeGreaterThan(0);
  });

  it('keeps the black of the margin black', () => {
    for (const day of [0, 0.5, 1]) {
      const sun = day > 0 ? 1 : 0;
      expect(luma(rgb(asSeen(vec(given({ day, sun, paint: BLACK })), n(day))))).toBeLessThan(luma(rgb(asSeen(vec(given({ day, sun })), n(day)))) * 0.5);
    }
  });
});

describe('at night', () => {
  it('the host takes its share, and none of it by day', () => {
    expect(rgb(asSeen(vec([1, 1, 1]), n(1)))).toEqual([1, 1, 1]);
    rgb(asSeen(vec([1, 1, 1]), n(0))).forEach((v, c) => expect(v).toBeCloseTo(NIGHT.share * NIGHT.tint[c]!, 9));
  });

  it('the moon shows shapes and hardly a colour, darker than any day', () => {
    const night = rgb(asSeen(vec(given({ day: 0, sun: 0, paint: WHITE })), n(0)));
    expect(night[2]).toBeGreaterThan(night[0]);
    const orange = rgb(asSeen(vec(given({ day: 0, sun: 0 })), n(0)));
    expect(luma(orange)).toBeGreaterThan(0.004);
    expect(luma(orange)).toBeLessThan(luma(shown({ day: 1, sun: 1 })) * 0.7);
    expect(depth(orange)).toBeLessThan(depth(shown({ day: 1, sun: 1 })));
  });

  it('a clear, which lifts the night for a second, does not light up a sleeping tree', () => {
    // The kick shows up to three tenths of a day (`kickLift` of the host).
    const still = luma(tree({ day: 0, sun: 0 }));
    const kicked = luma(tree({ day: 0.3, sun: 0 }));
    expect(kicked).toBeLessThan(still * 1.35);
    expect(kicked).toBeGreaterThan(still * 0.8);
  });

  it('the white spots and the outline carry a warm light, the orange an ember of it and the black none', () => {
    const at = (paint: Rgb, inside: number): number => num(glowing(vec(paint), n(inside)));
    expect(at(WHITE, 1)).toBe(1);
    expect(at(BLACK, 0)).toBeGreaterThan(0.6);
    expect(at(ORANGE, 1)).toBeGreaterThan(0.1);
    expect(at(ORANGE, 1)).toBeLessThan(at(WHITE, 1) * 0.5);
    expect(at(BLACK, 1)).toBeLessThan(0.02);
  });

  it('more of it where the wings are open, and in the colour of a lamp', () => {
    const night = { day: 0, sun: 0, paint: WHITE };
    expect(luma(glow({ ...night, open: 1 }))).toBeGreaterThan(luma(glow({ ...night, open: 0 })) * 4);
    const seen = glow({ ...night, open: 1 });
    expect(seen[0]).toBeGreaterThan(seen[1] * 1.3);
    expect(seen[1]).toBeGreaterThan(seen[2] * 1.3);
  });

  it('and next to none of it in the sun', () => {
    expect(glow({ day: 1, sun: 1, paint: WHITE, open: 1 })[0]).toBeLessThan(glow({ day: 0, sun: 0, paint: WHITE, open: 1 })[0] * 0.1);
  });
});
