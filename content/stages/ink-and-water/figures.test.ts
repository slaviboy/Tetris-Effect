import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three/webgpu';
import { BLANK, drawingOrder } from './body';
import { layCrane, layParts } from './brush';
import { landAt, placeCards, skylineAt } from './cards';
import { inkCranes } from './cranes';
import { inkFigures } from './figures';
import { inkMountains } from './mountains';
import { DEG, EYE, seenAt, WATER } from './sheet';
import living from './living.json';
import stage from './stage.json';
import { alongWay, evenWay, headway, lanternDots, layFigure, paintsFor, PLAIN, type Point, type Runner } from './way';

interface Layer {
  id: string;
  type: string;
  params: Record<string, unknown>;
}
const layers = (stage as unknown as { environment: { layers: Layer[] } }).environment.layers;
const placed = layers.filter((l) => l.type === 'inkFigures');
const figures = placed.map((l) => ({ id: l.id, p: inkFigures.schema.parse(l.params) }));
const land = inkMountains.schema.parse(layers.find((l) => l.id === 'mountains')!.params);
const cards = placeCards(land.cards);
const length = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ways = figures.flatMap(({ id, p }) => (p.way ? p.way.lines.map((line) => ({ id, way: p.way!, line: evenWay(line, 16 / p.way!.lines.length) })) : []));

describe('a way through the picture', () => {
  it('is cut into even steps and is one smooth curve', () => {
    for (const { id, line } of ways) {
      const { points, spacing } = line;
      for (let i = 1; i < points.length; i++) expect(length(points[i]!, points[i - 1]!) / spacing, id).toBeGreaterThan(0.8);
      let last = alongWay(points, 0);
      for (let t = 0.02; t < points.length - 1; t += 0.02) {
        const here = alongWay(points, t);
        // Even speed, and no kink: a body bends along it.
        expect(length(here.at, last.at) / (0.02 * spacing)).toBeGreaterThan(0.75);
        expect(length(here.at, last.at) / (0.02 * spacing)).toBeLessThan(1.25);
        const cos = (here.to[0] * last.to[0] + here.to[1] * last.to[1] + here.to[2] * last.to[2]) / (Math.hypot(...here.to) * Math.hypot(...last.to));
        expect(cos).toBeGreaterThan(0.995);
        last = here;
      }
    }
  });

  it('goes straight on beyond its ends, where the head or the tail still is', () => {
    const { points } = evenWay([[0, 0, 0], [4, 0, 0], [8, 1, 0]], 8);
    expect(alongWay(points, -2).at[0]).toBeLessThan(-1.5);
    expect(alongWay(points, 9).at[0]).toBeGreaterThan(9);
  });

  it('is travelled forwards only, and the body is unseen before, after and at both ends', () => {
    const r: Runner = { start: 10, next: 0, pace: 1.1, aside: 0, above: 0, beat: 4 };
    let head = 0;
    let shown = 0;
    for (let t = 9; t < 60; t += 1 / 30) {
      const h = headway(r, t, 40, 16, 1.4, 0.1);
      expect(Math.abs(h.shown - shown)).toBeLessThan(0.03);
      shown = h.shown;
      if (shown === 0) continue;
      expect(h.head).toBeGreaterThanOrEqual(head);
      head = h.head;
    }
    expect(shown).toBe(0);
    // Its tail has left as well.
    expect(head).toBeGreaterThan(16);
  });
});

describe('a model made ready to be painted', () => {
  // Four dots: nose, tail, back, belly of a fish that looks along +x.
  const dots = { count: 4, positions: new Float32Array([2, 5, 0, -2, 5, 0, 0, 5.5, 0, 0, 4.5, 0]), normals: new Float32Array([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0]), colors: new Float32Array([1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1]) };

  it('looks along -z after its turn, is one long and centred on its spine', () => {
    const laid = layFigure(dots, [0, 90, 0], false);
    expect([...laid.place.slice(0, 3)].map((v) => Math.round(v * 1e4) / 1e4 + 0)).toEqual([0, 0, -0.5]);
    expect(laid.along[0]).toBeCloseTo(0, 5);
    expect(laid.along[1]).toBeCloseTo(1, 5);
    expect(laid.normal[2]).toBeCloseTo(-1, 5);
    expect([...laid.white]).toEqual([1, 0, 0, 1]);
  });

  it('has its blank dots drawn first, taken from all over it, and every dot once', () => {
    const { order, blank } = drawingOrder(1000, 0.9);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 1000 }, (_, i) => i));
    expect(blank / 1000).toBeCloseTo(BLANK.share, 2);
    for (let part = 0; part < 5; part++) expect(order.slice(0, blank).filter((i) => Math.floor(i / 200) === part).length).toBeGreaterThan(blank / 7);
    expect(drawingOrder(1000, 0).blank).toBe(0);
  });

  it('or stands with its foot on the ground, one high', () => {
    const laid = layFigure(dots, [0, 0, 0], true);
    expect(laid.place[7]).toBeCloseTo(1, 5);
    expect(laid.place[10]).toBeCloseTo(0, 5);
  });

  it('is painted in shell white, ink and cinnabar: a koi in all three, a brown hull in ink alone', () => {
    const koi = { ...PLAIN, red: 1 };
    expect(paintsFor(koi, 0.8, 0.78, 0.72)).toEqual({ white: 1, red: 0 });
    expect(paintsFor(koi, 0.6, 0.09, 0.03)).toEqual({ white: 0, red: 1 });
    expect(paintsFor(koi, 0.02, 0.02, 0.02)).toEqual({ white: 0, red: 0 });
    // Without `red` the same patch is only a light grey, and old wood is never red.
    expect(paintsFor(PLAIN, 0.6, 0.09, 0.03)).toMatchObject({ red: 0 });
    expect(paintsFor(koi, 0.21, 0.15, 0.1).red).toBe(0);
    expect(paintsFor({ ...PLAIN, levels: [0.12, 0.9] }, 0.21, 0.15, 0.1).white).toBeLessThan(0.05);
  });

  it('is given its shades by its shape where it has no skin: ink above, white below, red on the crest alone', () => {
    // A body ten long along z: its back, its belly, the crest on its back, a claw beside it; nose and tail give it its length.
    const at = [[0, 0.2, 5], [0, -0.2, 5], [0, 0.5, 5], [0.5, -0.3, 5], [0, 0, 0], [0, 0, 10]];
    const to = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
    const sculpt = { count: 6, positions: new Float32Array(at.flat()), normals: new Float32Array(to.flat()), colors: new Float32Array(18).fill(0.75) };
    const laid = layFigure(sculpt, [0, 0, 0], false, { ...PLAIN, red: 1, carve: 0.0265 });
    expect([...laid.white.slice(0, 4)]).toEqual([0, 1, 1, 1]);
    expect([...laid.red.slice(0, 4)]).toEqual([0, 0, 1, 0]);
  });

  it('hangs a lantern on a pole where the model has none', () => {
    const laid = lanternDots(200, [0, 1.3, -3], 0.15, 0.2, [0, 0.5, -2.8]);
    const at = Array.from({ length: 200 }, (_, i) => [...laid.place.slice(i * 3, i * 3 + 3)] as [number, number, number]);
    const paper = at.filter((_, i) => laid.white[i] === 1);
    expect(paper).toHaveLength(150);
    for (const [x, y, z] of paper) expect(((x / 0.15) ** 2 + ((y - 1.3) / 0.2) ** 2 + ((z + 3) / 0.15) ** 2)).toBeCloseTo(1, 4);
    const pole = at.filter((_, i) => laid.white[i] === 0);
    expect(Math.min(...pole.map((q) => q[1]))).toBeCloseTo(0.5, 1);
    // It ends above the lantern, which hangs from it.
    expect(Math.max(...pole.map((q) => q[1]))).toBeGreaterThan(1.5);
  });
});

describe('a model made ready for the brush', () => {
  const parts = (): ReturnType<typeof layParts> => {
    const root = new Group();
    // A hull along x with a mast on it, off the origin and twice as large as its file says.
    const hull = new Mesh(new BoxGeometry(4, 1, 1), new MeshStandardMaterial({ color: '#808080' }));
    const mast = new Mesh(new PlaneGeometry(0.2, 3), new MeshStandardMaterial());
    mast.position.set(1, 2, 0);
    root.add(hull, mast);
    root.position.set(7, 3, -2);
    root.scale.setScalar(2);
    return layParts(root, [0, 90, 0]);
  };

  it('is one figure: one high with its foot on the ground, all its parts where they belong, turned together', () => {
    const [hull, mast] = parts();
    hull!.geometry.computeBoundingBox();
    mast!.geometry.computeBoundingBox();
    const [h, m] = [hull!.geometry.boundingBox!, mast!.geometry.boundingBox!];
    // Hull from -0.5 to 0.5, mast from 0.5 to 3.5: four high in the file.
    expect([h.min.y, h.max.y, m.min.y, m.max.y].map((v) => Math.round(v * 1e4) / 1e4 + 0)).toEqual([0, 0.25, 0.25, 1]);
    // What looked along x now looks along -z: the mast stands towards the bow.
    expect((m.min.z + m.max.z) / 2).toBeCloseTo(-0.25, 4);
    expect(h.max.z - h.min.z).toBeCloseTo(1, 4);
    const { normal } = hull!.geometry.attributes;
    for (let i = 0; i < normal!.count; i++) expect(Math.hypot(normal!.getX(i), normal!.getY(i), normal!.getZ(i))).toBeCloseTo(1, 4);
  });

  it('keeps its triangles and colours, and shares nothing with the file it came from', () => {
    const [hull] = parts();
    expect(hull!.geometry.index!.count / 3).toBe(12);
    expect(hull!.map).toBeNull();
    expect(hull!.color[0]).toBeCloseTo(0.2159, 3);
    expect(hull!.geometry.getAttribute('uv').count).toBe(hull!.geometry.getAttribute('position').count);
  });
});

describe('what lives, made ready for the brush', () => {
  it('is laid along its way: one long and centred on its spine, every corner knowing how far from the head it is', () => {
    const root = new Group();
    // Ten long along z, its head at the far end of the file's own axis.
    root.add(new Mesh(new BoxGeometry(1, 2, 10, 1, 1, 10), new MeshStandardMaterial()));
    root.position.set(3, 8, 1);
    const [body] = layParts(root, [0, 0, 0], false);
    const { position, along } = body!.geometry.attributes;
    body!.geometry.computeBoundingBox();
    const box = body!.geometry.boundingBox!;
    expect(Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z)).toBeCloseTo(1, 1);
    const [far, near] = [[0, 0], [0, 0]] as [number[], number[]];
    for (let i = 0; i < position!.count; i++) {
      expect(along!.getX(i)).toBeGreaterThanOrEqual(0);
      expect(along!.getX(i)).toBeLessThanOrEqual(1);
      const to = along!.getX(i) > 0.9 ? far : along!.getX(i) < 0.1 ? near : null;
      if (to) [to[0], to[1]] = [to[0]! + position!.getZ(i), to[1]! + 1];
    }
    // Head and tail are at its two ends.
    expect(Math.abs(far[0]! / far[1]! - near[0]! / near[1]!)).toBeGreaterThan(0.8);
  });

  it('is a crane with its wings known: left, right, and a body between them', () => {
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(0.2, 0.2, 0.9, 4, 2, 12), new MeshStandardMaterial()), new Mesh(new BoxGeometry(1.2, 0.02, 0.25, 40, 1, 4), new MeshStandardMaterial()));
    const parts = layCrane(root);
    expect(parts).toHaveLength(2);
    const wings = new Set<number>();
    for (const { geometry } of parts) {
      const { position, normal, along } = geometry.attributes;
      expect(along!.count).toBe(position!.count);
      for (let i = 0; i < position!.count; i++) {
        expect([position!.getX(i), position!.getY(i), position!.getZ(i)].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(normal!.getX(i), normal!.getY(i), normal!.getZ(i))).toBeCloseTo(1, 2);
        wings.add(Math.sign(along!.getX(i)));
      }
      expect(geometry.index!.count).toBeGreaterThan(0);
    }
    expect([...wings].sort()).toEqual([-1, 0, 1]);
  });
});

describe('the figures of this world', () => {
  it('are koi, a boat, a pine, a pagoda, bamboo and a dragon: what lives in dots, what stands laid on with a brush', () => {
    expect(placed.map((l) => l.id)).toEqual(['koi', 'boat', 'pine', 'pavilion', 'bamboo', 'dragon']);
    for (const { id, params } of placed) {
      expect(params.src, id).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      // Nothing is misspelt: every number given is one the component knows.
      const known = inkFigures.schema.parse(params) as unknown as Record<string, unknown>;
      for (const key of Object.keys(params)) expect(known, id).toHaveProperty(key);
      expect(known.drawn, id).toBe(params.way ? 'dots' : 'brush');
    }
    // The dragon only comes when it is called: by the drop, by the rarest of clears, and at the end of a run.
    const calls = living.events.filter((e) => placed.some((l) => l.id === e.layer));
    for (const e of calls) expect(e).toMatchObject({ layer: 'dragon', action: 'pass' });
    expect(calls.map((e) => e.on)).toEqual(['music:drop', 'perfect', 'progress>=0.9', 'combo>=7']);
    expect(figures.find((f) => f.id === 'dragon')!.p.way!.every).toEqual([0, 0]);
  });

  it('stand on the lake or on a ridge that can be seen, beside the board and inside a wide picture', () => {
    for (const { id, p } of figures) {
      if (!p.way) expect(p.stand.length, id).toBeGreaterThan(0);
      for (const { position, size } of p.stand) {
        const seen = seenAt(...position);
        expect(Math.abs(seen.az), id).toBeGreaterThan(21);
        expect(Math.abs(seen.az), id).toBeLessThan(42);
        const { y, card } = landAt(cards, position[0], position[2]);
        if (p.mirror > 0) {
          expect(card, id).toBeNull();
          // It draws water, but floats.
          expect(position[1] / size, id).toBeLessThanOrEqual(0);
          expect(position[1] / size, id).toBeGreaterThan(-0.35);
          continue;
        }
        if (seen.distance < 40) {
          // The bamboo grows from below the picture: its foot is out of sight, its crown is not.
          expect(seenAt(position[0], WATER + position[1], position[2]).el, id).toBeLessThan(-20);
          expect(seenAt(position[0], WATER + position[1] + size, position[2]).el, id).toBeGreaterThan(5);
          // And it stands behind the plane the blocks fly out on, but never close to the lens.
          expect(EYE.z - position[2], id).toBeGreaterThan(9);
          continue;
        }
        expect(card, id).not.toBeNull();
        expect(Math.abs(position[1]), id).toBeLessThanOrEqual(1);
        // Painted when the ground it stands on is there, not before.
        expect(p.arrive, id).toBeGreaterThanOrEqual(card!.spec.arrive);
        const foot = seenAt(position[0], y + position[1], position[2]);
        const top = seenAt(position[0], y + position[1] + size, position[2]);
        const before = cards.filter((c) => c.spec.peak === 0 && c.spec.distance < seen.distance * 0.96).map((c) => skylineAt(c, seen.az));
        expect(foot.el, `${id}: hidden behind what stands nearer`).toBeGreaterThan(Math.max(-90, ...before));
        expect(Math.tan(top.el * DEG) / Math.cos(top.az * DEG), `${id}: its top`).toBeLessThan(0.32);
      }
    }
  });

  it('go their ways round the calm middle, never across the board, and never in a circle', () => {
    for (const { id, way, line } of ways) {
      let turn = 0;
      let heading: number | null = null;
      let most = 0;
      for (let t = 0; t <= line.points.length - 1; t += 0.05) {
        const { at, to } = alongWay(line.points, t);
        const seen = seenAt(...at);
        const glass = Math.tan(seen.el * DEG) / Math.cos(seen.az * DEG);
        const beside = Math.atan((way.aside + way.size * way.wave[0]) / seen.distance) / DEG;
        if (glass < 0.36) expect(Math.abs(seen.az) - beside, `${id} at ${t.toFixed(1)}`).toBeGreaterThan(21);
        const now = Math.atan2(to[0], to[2]);
        if (heading !== null) turn += Math.atan2(Math.sin(now - heading), Math.cos(now - heading));
        heading = now;
        most = Math.max(most, Math.abs(turn));
      }
      if (id === 'koi') expect(most / DEG).toBeLessThan(170);
    }
    const koi = ways.filter((w) => w.id === 'koi');
    expect(koi).toHaveLength(2);
    for (const { line } of koi) for (const q of line.points) expect(q[1]).toBeLessThan(WATER - 0.5);
  });

  it('fit into what the world may cost, together with everything it draws already', () => {
    const count = (id: string, key = 'count'): number => layers.find((l) => l.id === id)!.params[key] as number;
    const cranes = inkCranes.schema.parse(layers.find((l) => l.id === 'cranes')!.params);
    const own = land.moss.count + land.stars.count + land.runs.count + count('lake') + count('blooms') * count('blooms', 'blooms') + cranes.count * 16;
    const theirs = figures.reduce((sum, { p }) => sum + (p.drawn === 'brush' ? (p.lamp?.lantern?.dots ?? 0) : p.count) * (p.way ? p.way.figures : p.stand.length * (p.mirror > 0 ? 1.5 : 1)), 0);
    expect(own).toBeLessThanOrEqual(130_000);
    expect(own + theirs).toBeLessThanOrEqual(160_000);
  });
});
