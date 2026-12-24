import { describe, expect, it } from 'vitest';
import { CARD_NAMES, cardGeometry, edgeAt, groupsOf, landAt, mistOn, placeCards, runAt, runsOf, skylineAt, spotOn, TABLE, tuftsOf, words, type Placed } from './cards';
import { inkMountains } from './mountains';
import { DEG, EYE, GROUPS, pointAt, seenAt, shoreAt, WATER } from './sheet';
import stage from './stage.json';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const p = inkMountains.schema.parse(layers.find((l) => l.id === 'mountains')!.params);
const cards = placeCards(p.cards);
const named = (name: string): Placed => cards.find((c) => c.name === name)!;
/** The top edge of the picture, 17.8 degrees up in its middle, as a height on the glass. */
const TOP = Math.tan(17.8 * DEG);
const inPicture = (az: number, el: number): boolean => Math.tan(el * DEG) / Math.cos(az * DEG) < TOP;

describe('what the script wrote', () => {
  it('has a place of its own in the picture for every card', () => {
    const [W, H] = TABLE.size;
    const rects = Object.values(TABLE.cards).map((c) => c.rect);
    for (const [x, y, w, h] of rects) {
      expect(x >= 0 && y >= 0 && x + w <= W && y + h <= H).toBe(true);
      expect(rects.filter(([a, b, c, d]) => a < x + w && x < a + c && b < y + h && y < b + d)).toHaveLength(1);
    }
  });

  it('gives every card a skyline between its shore and its summit', () => {
    for (const [name, c] of Object.entries(TABLE.cards)) {
      expect(c.el[0], name).toBeLessThan(c.foot);
      expect(c.top, name).toBeLessThanOrEqual(c.el[1]);
      // The line is taken at 73 places, so its highest point may just miss the summit.
      expect(Math.abs(Math.max(...c.skyline) - c.top), name).toBeLessThan(0.4);
      expect(Math.min(...c.skyline), name).toBeGreaterThanOrEqual(c.el[0] - 0.01);
      expect(c.skyline.every(Number.isFinite)).toBe(true);
    }
  });

  it('reads its lists as 16-bit numbers, low byte first', () => {
    expect([...words(btoa(String.fromCharCode(1, 0, 0, 1, 255, 255)))]).toEqual([1, 256, 65535]);
    expect(words(TABLE.moss).length % 3).toBe(0);
    expect(words(TABLE.runs).length % 10).toBe(0);
    const [moss, runs] = [words(TABLE.moss), words(TABLE.runs)];
    for (let i = 0; i < moss.length; i += 3) expect(moss[i]!).toBeLessThan(CARD_NAMES.length);
    for (let i = 0; i < runs.length; i += 10) expect(runs[i]!).toBeLessThan(CARD_NAMES.length);
  });
});

describe('the mountains as they stand', () => {
  it('are all there, the farthest first, each by a name of its own', () => {
    expect(cards).toHaveLength(p.cards.length);
    expect(new Set(cards.map((c) => c.name)).size).toBe(cards.length);
    for (let i = 1; i < cards.length; i++) expect(cards[i]!.spec.distance).toBeLessThanOrEqual(cards[i - 1]!.spec.distance);
  });

  it('stand in the lake: every shoreline is the water\'s at that distance', () => {
    for (const c of cards) {
      expect(c.foot, c.name).toBeCloseTo(shoreAt(c.spec.distance), 6);
      expect(spotOn(c, 0.5, (c.info.el[1] - c.info.foot) / (c.info.el[1] - c.info.el[0])).el, c.name).toBeCloseTo(c.foot, 6);
      expect(pointAt(c.spec.az, c.foot, c.spec.distance)[1], c.name).toBeCloseTo(WATER, 6);
    }
  });

  it('show both great summits under the top of the picture, one on either side of the board', () => {
    for (const [name, side] of [['host', -1], ['guest', 1]] as const) {
      const c = named(name);
      let best = c.az0;
      for (let az = c.az0; az <= c.az1; az += 0.1) if (skylineAt(c, az) > skylineAt(c, best)) best = az;
      expect(best * side, name).toBeGreaterThan(25);
      expect(best * side, name).toBeLessThan(39);
      expect(inPicture(best, skylineAt(c, best)), name).toBe(true);
    }
  });

  it('leave the board alone: the two great ones end beside it, only the far coast goes on behind it', () => {
    for (const c of cards) {
      if (c.name === 'coast' || c.spec.peak > 0) continue;
      // The held piece and the next ones reach 15.4 degrees from the middle.
      for (let az = -12; az <= 12; az += 0.5) expect(edgeAt(c, az), c.name).toBe(0);
      expect(Math.max(edgeAt(c, -15.4), edgeAt(c, 15.4)), c.name).toBeLessThan(0.5);
    }
    const coast = named('coast');
    for (let az = -24; az <= 28; az += 0.5) expect(edgeAt(coast, az)).toBe(1);
    // Low, where the pool of night is deepest.
    expect(coast.top).toBeLessThan(4);
  });

  it('are drawn in lots that do not cover each other, but for the towers of a QUAD', () => {
    const lots = [cards.filter((c) => c.spec.distance > 500), cards.filter((c) => c.spec.distance <= 250 && c.spec.distance > 140), cards.filter((c) => c.spec.distance <= 140)];
    expect(lots.map((l) => l.length)).toEqual([1, 2, 2]);
    for (const lot of lots) for (const a of lot) for (const b of lot) if (a !== b) for (let az = -45; az <= 45; az += 0.5) expect(Math.min(edgeAt(a, az), edgeAt(b, az))).toBe(0);
  });

  it('are the skyline the script measured, turned round where a card is turned round', () => {
    for (const c of cards) {
      const { skyline } = c.info;
      for (const k of [6, 24, 36, 60]) {
        const right = k / (skyline.length - 1);
        const across = c.spec.flip ? 1 - right : right;
        const az = c.az0 + (c.az1 - c.az0) * across;
        expect(spotOn(c, right, 0).az, c.name).toBeCloseTo(az, 6);
        expect(skylineAt(c, az), c.name).toBeCloseTo(Math.max(c.foot, skyline[k]! * c.spec.scale + c.drop), 6);
      }
      expect(skylineAt(c, c.az0 - 1)).toBe(c.foot);
    }
  });

  it('are painted one after the other: those that wait for progress, and the four a QUAD leaves in turn', () => {
    const { arrivals, group } = groupsOf(p.cards);
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
    expect(arrivals.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...arrivals)).toBeLessThan(0.9);
    for (const c of cards) expect(c.group, c.name).toBe(c.spec.peak > 0 ? GROUPS - 5 + c.spec.peak : c.spec.arrive > 0 ? 1 + arrivals.indexOf(c.spec.arrive) : 0);
    expect(cards.filter((c) => c.spec.peak > 0).map((c) => group(c.spec)).sort((a, b) => a - b)).toEqual([8, 9, 10, 11]);
    // The towers stand on both sides of the board.
    expect(cards.filter((c) => c.spec.peak > 0 && c.spec.az < 0)).toHaveLength(2);
  });

  it('are land where they stand, islets and all, and the lake everywhere else', () => {
    const host = named('host');
    for (const az of [-33.5, -28, -24]) {
      const [x, , z] = pointAt(az, 0, host.spec.distance);
      const land = landAt(cards, x, z);
      expect(land.card?.name).toBe('host');
      expect(seenAt(x, land.y, z).el).toBeCloseTo(skylineAt(host, az), 5);
    }
    const islet = named('islet-l');
    expect(landAt(cards, ...(([x, , z]) => [x, z] as const)(pointAt(islet.spec.az, 0, islet.spec.distance))).card?.name).toBe('islet-l');
    for (const [az, d] of [[0, 150], [24, 90], [-30, 60], [19.6, 330]] as const) {
      const [x, , z] = pointAt(az, 0, d);
      expect(landAt(cards, x, z), `${az}, ${d}`).toEqual({ y: WATER, card: null });
    }
    const mist = mistOn(host);
    expect(mist.foot).toBe(host.foot);
    expect(mist.depth).toBeGreaterThan(3);
  });
});

describe('their sheets', () => {
  const g = cardGeometry(cards);
  const get = (name: string, i: number): number[] => {
    const a = g.getAttribute(name);
    return Array.from({ length: a.itemSize }, (_, c) => a.array[i * a.itemSize + c] as number);
  };
  const n = g.getAttribute('position').count;

  it('are curved round the viewer, each at its own distance, and few triangles', () => {
    for (let i = 0; i < n; i++) {
      const [x, , z] = get('position', i) as [number, number, number];
      expect(Math.hypot(x - EYE.x, z - EYE.z)).toBeCloseTo(get('kind', i)[3]!, 2);
    }
    expect(g.index!.count / 3).toBeLessThan(6000);
    expect(Math.max(...g.index!.array)).toBe(n - 1);
  });

  it('have their likeness exactly upside down under the lake', () => {
    // Every card lies twice in the list, the likeness first, point for point.
    let start = 0;
    for (const c of cards) {
      let many = 0;
      while (start + many < n && get('kind', start + many)[3] === c.spec.distance && get('form', start + many)[3] === 1) many++;
      expect(many, c.name).toBeGreaterThan(30);
      for (let i = 0; i < many; i += 7) {
        const [low, high] = [get('position', start + i), get('position', start + many + i)];
        expect(low[0]!).toBe(high[0]!);
        expect(low[2]!).toBe(high[2]!);
        expect(low[1]! + high[1]!).toBeCloseTo(WATER * 2, 3);
        for (const same of ['real', 'uv', 'edge', 'kind']) expect(get(same, start + i)).toEqual(get(same, start + many + i));
      }
      start += many * 2;
    }
    expect(start).toBe(n);
  });

  it('show each its own part of the picture, from above the summit to a hair under the shore', () => {
    const [W, H] = TABLE.size;
    for (let i = 0; i < n; i++) {
      const c = cards.find((q) => q.spec.distance === get('kind', i)[3])!;
      const [x, y, w, h] = c.info.rect;
      const [u, v] = get('uv', i) as [number, number];
      expect(u * W).toBeGreaterThanOrEqual(x - 0.01);
      expect(u * W).toBeLessThanOrEqual(x + w + 0.01);
      expect((1 - v) * H).toBeGreaterThanOrEqual(y - 0.01);
      expect((1 - v) * H).toBeLessThanOrEqual(y + h + 0.01);
      const [, el] = get('real', i) as [number, number];
      expect(el).toBeGreaterThan(c.foot - 0.6);
      expect(el).toBeLessThan(c.top + 0.6);
      const [, order, rise] = get('form', i) as [number, number, number];
      for (const share of [order, rise]) expect(share >= 0 && share <= 1).toBe(true);
    }
  });
});

describe('what the script found on them', () => {
  const tufts = tuftsOf(cards);
  const runs = runsOf(cards);

  it('puts moss along the crests: on the mountain, never in the air above it or under its shore', () => {
    for (const c of cards) expect(tufts.filter((t) => t.card === c).length, c.name).toBeGreaterThan(200);
    for (const t of tufts) {
      const at = spotOn(t.card, t.right, t.down);
      expect(at.el).toBeLessThan(skylineAt(t.card, at.az) + 0.3);
      expect(at.el).toBeGreaterThan(t.card.foot);
    }
  });

  it('lets water run down only, from under a crest to the lake at the lowest', () => {
    for (const c of cards) if (c.name !== 'coast') expect(runs.filter((r) => r.card === c).length, c.name).toBeGreaterThanOrEqual(14);
    for (const r of runs) {
      let [, last] = runAt(r.points, 0);
      expect(last).toBeLessThan(skylineAt(r.card, r.points[0]![0]) + 0.3);
      for (let k = 1; k <= 20; k++) {
        const [, el] = runAt(r.points, k / 20);
        expect(el).toBeLessThan(last + 0.05);
        last = el;
      }
      expect(last).toBeGreaterThan(r.card.foot - 0.3);
      expect(r.length).toBeGreaterThan(1);
    }
  });

  it('follows one curve through its first and its last point', () => {
    const { points } = runs[0]!;
    expect(runAt(points, 0)).toEqual([...points[0]!]);
    expect(runAt(points, 1)).toEqual([...points[3]!]);
  });
});
