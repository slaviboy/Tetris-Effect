import { describe, expect, it } from 'vitest';
import { asSeen, BRIGHTEST, edgeLight, NIGHT, wingLight, type Pane } from './light';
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
const ORANGE: Rgb = [0.62, 0.2, 0.025];
const BLACK: Rgb = [0.03, 0.02, 0.015];
const WHITE: Rgb = [0.75, 0.7, 0.6];

type Setting = { [K in keyof Pane]?: number | Rgb };
const pane = (o: Setting = {}): Pane => {
  const f = (k: keyof Pane, d: number): Num => n((o[k] as number | undefined) ?? d);
  return {
    paint: vec((o.paint as Rgb | undefined) ?? ORANGE),
    face: vec(unit((o.face as Rgb | undefined) ?? [0, 0.6, 0.8])),
    eye: vec(unit((o.eye as Rgb | undefined) ?? [0, 0, 1])),
    edge: f('edge', 0.3),
    sun: f('sun', 1),
    shade: f('shade', 1),
    open: f('open', 0.5),
    day: f('day', 1),
    glow: f('glow', p.glow.strength),
    bright: f('bright', 1),
  };
};
/** What the player sees of it: the host's night takes most of a lit surface's light and tints the rest. */
const shown = (o: Setting): Rgb => {
  const at = pane(o);
  const [a, b] = [rgb(asSeen(wingLight(at, light), at.day)), rgb(asSeen(edgeLight(at, light), at.day))];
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
  it('is grey until the sun has come to its tree, and orange from then on, at any hour', () => {
    for (const day of [0.05, 0.3, 1]) {
      const asleep = tree({ day, sun: 0, open: 0.3 });
      const awake = tree({ day, sun: 1, open: 0.6 });
      expect(depth(asleep)).toBeLessThan(0.6);
      expect(depth(awake)).toBeGreaterThan(0.75);
      expect(awake[0]).toBeGreaterThan(asleep[0] * 1.6);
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
      for (const paint of [ORANGE, WHITE]) {
        const c = rgb(wingLight(pane({ face, paint, open: 1 }), light));
        expect(Math.max(...c)).toBeLessThan(BRIGHTEST.top);
      }
      // And it keeps its hue: held back as a whole, not channel by channel.
      expect(depth(rgb(wingLight(pane({ face, open: 1 }), light)))).toBeGreaterThan(0.75);
    }
  });

  it('shines through from behind, deeper in colour than from the front', () => {
    // The sun stands beyond the grove: a wing that faces it shows its under side lit from behind.
    const toSun = light.sunAt;
    const from: Rgb = [toSun[0], toSun[1], toSun[2]];
    const lit = rgb(wingLight(pane({ face: from, eye: from }), light));
    const through = rgb(wingLight(pane({ face: from, eye: [-from[0], -from[1], -from[2]] }), light));
    expect(luma(through)).toBeGreaterThan(luma(lit) * 0.3);
    expect(through[1] / through[0]).toBeLessThan(lit[1] / lit[0] + 0.02);
    expect(depth(through)).toBeGreaterThan(0.8);
  });

  it('falls on the open ones: a wave of openings is a wave of light', () => {
    for (const day of [0, 1]) expect(luma(shown({ day, sun: day, open: 1 }))).toBeGreaterThan(luma(shown({ day, sun: day, open: 0 })) * 1.04);
  });

  it('leaves the ones under the others in the shade', () => {
    expect(luma(shown({ shade: 0.15 }))).toBeLessThan(luma(shown({ shade: 1 })) * 0.7);
    expect(luma(shown({ shade: 0.15 }))).toBeGreaterThan(0);
  });

  it('keeps the black of the margin black', () => {
    for (const day of [0, 0.5, 1]) expect(luma(shown({ day, paint: BLACK, edge: 0 }))).toBeLessThan(luma(shown({ day, edge: 0 })) * 0.45);
  });
});

describe('at night', () => {
  it('the host takes its share, and none of it by day', () => {
    expect(rgb(asSeen(vec([1, 1, 1]), n(1)))).toEqual([1, 1, 1]);
    rgb(asSeen(vec([1, 1, 1]), n(0))).forEach((v, c) => expect(v).toBeCloseTo(NIGHT.share * NIGHT.tint[c]!, 9));
  });

  it('the moon shows shapes and hardly a colour, darker than any day', () => {
    const night = shown({ day: 0, sun: 0, edge: 0 });
    expect(depth(night)).toBeLessThan(0.6);
    expect(luma(night)).toBeGreaterThan(0.004);
    expect(luma(night)).toBeLessThan(luma(shown({ day: 1, sun: 1, edge: 0 })) * 0.7);
  });

  it('a clear, which lifts the night for a second, does not light up a sleeping tree', () => {
    // The kick shows up to three tenths of a day (`kickLift` of the host).
    const still = luma(tree({ day: 0, sun: 0 }));
    const kicked = luma(tree({ day: 0.3, sun: 0 }));
    expect(kicked).toBeLessThan(still * 1.15);
    expect(kicked).toBeGreaterThan(still * 0.8);
  });

  it('the edges carry a warm light of their own, more of it where the wings are open', () => {
    const glow = (o: Setting): Rgb => rgb(edgeLight(pane({ day: 0, sun: 0, ...o }), light));
    const rim = glow({ edge: 1, open: 1 });
    expect(luma(rim)).toBeGreaterThan(luma(glow({ edge: 0.3, open: 1 })) * 5);
    expect(luma(rim)).toBeGreaterThan(luma(glow({ edge: 1, open: 0 })) * 3);
    const seen = shown({ day: 0, sun: 0, edge: 1, open: 1, paint: BLACK });
    expect(seen[0]).toBeGreaterThan(seen[2]);
  });

  it('and next to none of it in the sun', () => {
    const rim = (day: number, sun: number): number => rgb(asSeen(edgeLight(pane({ day, sun, edge: 1, open: 1 }), light), n(day)))[0];
    expect(rim(1, 1)).toBeLessThan(rim(0, 0) * 0.1);
  });
});
