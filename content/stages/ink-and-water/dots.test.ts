import { describe, expect, it } from 'vitest';
import { placeCards, runAt, runsOf, spotOn, tuftsOf } from './cards';
import { KIND, layMoss } from './moss';
import { inkMountains } from './mountains';
import { dropped, layRuns, watersOf } from './runs';
import { PIXEL, seenAt, WATER } from './sheet';
import stage from './stage.json';

/** What lives on the painted mountains: moss along their crests, and water in their flutes. */
const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const p = inkMountains.schema.parse(layers.find((l) => l.id === 'mountains')!.params);
const cards = placeCards(p.cards);
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('the moss', () => {
  const [count, stars] = [p.moss.count, p.stars.count];
  const dots = layMoss(cards, p.moss, p.stars, count, stars, p.seed);
  const each = <T>(f: (i: number) => T, from = stars): T[] => Array.from({ length: dots.count - from }, (_, i) => f(from + i));

  it('is as many dots as it is asked for, with the stars before them, and every number is one', () => {
    expect(dots.count).toBe(count + stars);
    for (const list of [dots.positions, dots.sizes, dots.tones, dots.shape, dots.place]) expect(list.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < dots.count; i++) expect(dots.shape[i * 4 + 1] === KIND.star).toBe(i < stars);
  });

  it('lies from the far mountains to the near ones, so that near dots cover far ones', () => {
    let last = Infinity;
    for (const d of each((i) => dots.place[i * 4 + 2]!, 0)) {
      expect(d).toBeLessThanOrEqual(last);
      last = d;
    }
  });

  it('sits in tufts on the crests, over the water, a pixel or two large', () => {
    const spots = tuftsOf(cards).map((t) => ({ t, ...spotOn(t.card, t.right, t.down) }));
    for (let i = stars; i < dots.count; i += 97) {
      const at = seenAt(dots.positions[i * 3]!, dots.positions[i * 3 + 1]!, dots.positions[i * 3 + 2]!);
      const distance = dots.place[i * 4 + 2]!;
      const near = Math.min(...spots.filter((q) => q.t.card.spec.distance === distance).map((q) => Math.hypot(q.az - at.az, (q.el - at.el) * 2)));
      expect(near).toBeLessThan(0.7);
      expect(dots.positions[i * 3 + 1]!).toBeGreaterThan(WATER);
      const pixels = dots.sizes[i]! / (distance * PIXEL);
      expect(pixels).toBeGreaterThan(0.4);
      expect(pixels).toBeLessThan(3.2);
    }
  });

  it('is ink for the most part, with some malachite and a little gold', () => {
    const kinds = each((i) => dots.shape[i * 4 + 1]!);
    const share = (k: number): number => kinds.filter((v) => v === k).length / kinds.length;
    expect(share(KIND.gold)).toBeCloseTo(p.moss.gold, 1);
    expect(share(KIND.green)).toBeCloseTo(p.moss.green, 1);
    expect(share(KIND.ink)).toBeGreaterThanOrEqual(0.45);
  });

  it('keeps the stars over the lake and most of them faint', () => {
    const light = Array.from({ length: stars }, (_, i) => dots.tones[i * 3]!);
    expect(mean(light)).toBeLessThan(p.stars.light * 0.5);
    expect(Math.max(...light)).toBeGreaterThan(p.stars.light * 0.7);
    for (let i = 0; i < stars; i++) expect(seenAt(dots.positions[i * 3]!, dots.positions[i * 3 + 1]!, dots.positions[i * 3 + 2]!).el).toBeGreaterThan(0);
  });

  it('is the same every time, and nothing where there is no mountain', () => {
    expect(layMoss(cards, p.moss, p.stars, 500, 50, p.seed).positions).toEqual(layMoss(cards, p.moss, p.stars, 500, 50, p.seed).positions);
    expect(layMoss([], p.moss, p.stars, 500, 50, p.seed).count).toBe(50);
  });
});

describe('the water in the flutes', () => {
  const runs = runsOf(cards);
  const waters = watersOf(runs, p.runs);
  const dots = layRuns(runs, p.runs, p.runs.count, p.seed);

  it('always runs in the share of them the world asks for, the deeper ones first; the others wait for a clear', () => {
    const trickles = waters.filter((w) => !w.fall && w.flow > 0);
    expect(trickles).toHaveLength(Math.round((runs.length - p.runs.falls.length) * p.runs.always));
    for (const w of trickles) expect(w.flow).toBe(p.runs.trickle);
    const deep = (wet: boolean): number => mean(runs.filter((_, i) => !waters[i]!.fall && waters[i]!.flow > 0 === wet).map((r) => r.strength));
    expect(deep(true)).toBeGreaterThan(deep(false));
    expect(watersOf(runs, { ...p.runs, always: 0 }).filter((w) => w.flow > 0)).toHaveLength(p.runs.falls.length);
    expect(watersOf(runs, { ...p.runs, always: 1 }).every((w) => w.flow > 0)).toBe(true);
  });

  it('has the falls the manifest names: on the great mountains, clear of the board, down to the lake', () => {
    const falls = runs.filter((_, i) => waters[i]!.fall);
    expect(falls).toHaveLength(p.runs.falls.length);
    expect(falls.length).toBeGreaterThanOrEqual(2);
    for (const r of falls) {
      const foot = runAt(r.points, 1);
      expect(Math.abs(foot[0])).toBeGreaterThan(24);
      expect(foot[1]).toBeLessThan(r.card.foot + 0.3);
      expect(r.length).toBeGreaterThan(10);
    }
    expect(new Set(falls.map((r) => Math.sign(r.points[0]![0]))).size).toBe(2);
  });

  it('gives every run its part of the dots, and a fall many times as many', () => {
    expect(dots.count).toBe(p.runs.count);
    for (const list of [dots.homes, dots.sizes, dots.bend, dots.more, dots.pace]) expect(list.every(Number.isFinite)).toBe(true);
    // The dots of a run lie together; its head tells which one it is.
    const many = new Map<string, number>();
    const key = (az: number, el: number): string => `${Math.fround(az).toFixed(4)},${Math.fround(el).toFixed(4)}`;
    for (let i = 0; i < dots.count; i++) {
      const k = key(dots.homes[i * 3]!, dots.homes[i * 3 + 1]!);
      many.set(k, (many.get(k) ?? 0) + 1);
    }
    const share = (i: number): number => many.get(key(...(runs[i]!.points[0]! as [number, number]))) ?? 0;
    const of = (fall: boolean): number[] => runs.flatMap((r, i) => (!!waters[i]!.fall === fall && r.card.name !== 'coast' ? [share(i)] : []));
    expect(Math.min(...of(true))).toBeGreaterThan(mean(of(false)) * 4);
    expect(Math.min(...of(false))).toBeGreaterThan(4);
  });

  it('knows for each drop where it falls from and to, how fast, in which group of the picture', () => {
    for (let i = 0; i < dots.count; i += 61) {
      const [az, el] = [dots.homes[i * 3]!, dots.homes[i * 3 + 1]!];
      const run = runs.find((r) => Math.abs(r.points[0]![0] - az) < 1e-3 && Math.abs(r.points[0]![1] - el) < 1e-3)!;
      const [daz, del] = [dots.more[i * 4 + 1]!, dots.more[i * 4 + 2]!];
      expect(az + daz).toBeCloseTo(run.points[3]![0], 3);
      expect(el + del).toBeCloseTo(run.points[3]![1], 3);
      const [falls, , flow, packed] = [0, 1, 2, 3].map((c) => dots.pace[i * 4 + c]!) as [number, number, number, number];
      // From a second, on the shortest, to nine from the crest to the foot.
      expect(1 / falls).toBeGreaterThan(0.7);
      expect(1 / falls).toBeLessThan(9);
      expect(flow >= 0 && flow <= 1).toBe(true);
      expect(Math.floor(packed)).toBe(run.card.group);
      expect(packed - Math.floor(packed)).toBeLessThan(0.91);
    }
  });

  it('falls faster and faster, and all the way', () => {
    expect([dropped(0), dropped(1)]).toEqual([0, 1]);
    let step = 0;
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const now = dropped(t) - dropped(t - 0.05);
      expect(now).toBeGreaterThan(step);
      step = now;
    }
  });
});
