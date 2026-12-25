import { describe, expect, it } from 'vitest';
import { BoxGeometry, Matrix4, Mesh, SphereGeometry, Vector3, type BufferGeometry } from 'three/webgpu';
import { EYE } from './field';
import { bodyOf, figureParams } from './figures';
import { standing } from './placing';
import { noPoints, surveyFigure, UNCOVERED, type FigureOptions, type FigurePoints, type Uncovered } from './figureScan';

/** Real models in points: rows over their faces, closer points along their edges, nothing where one cannot see. */
const LAKE = -12.5;
const PIXEL = 1407;
const options = (more: Partial<FigureOptions> = {}): FigureOptions => ({ apart: 4 / PIXEL, size: 6, lake: LAKE, mirrored: false, crease: 0.5, seed: 1, ...more });

/** A thing 2 units wide in its file, stood 6 units large at a place in the air. */
const stood = (foot = -8, turn: [number, number, number] = [35, 0, 0], at: [number, number] = [20, -30]): Matrix4 =>
  standing(figureParams({ src: 'x.glb', places: [{ at, on: 'air', size: 6, turn }] }).places[0]!, foot, [-1, -1, -1], [1, 1, 1]);

function look(geometry: BufferGeometry, to = stood(), more: Partial<FigureOptions> = {}, which = 0): { out: FigurePoints; n: number; uncovered: Uncovered } {
  const out = noPoints();
  const uncovered = surveyFigure(bodyOf(new Mesh(geometry)), to, which, options(more), out);
  return { out, n: out.far.length, uncovered };
}
const box = (): BufferGeometry => new BoxGeometry(2, 2, 2);
const ball = (): BufferGeometry => new SphereGeometry(1, 48, 32);
/** The points' places in the model's own file. */
function inFile(out: FigurePoints, to: Matrix4): [number, number, number][] {
  const m = new Matrix4().copy(to).invert().elements;
  return out.far.map((_, i) => {
    const [x, y, z] = [out.place[i * 3]!, out.place[i * 3 + 1]!, out.place[i * 3 + 2]!];
    return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
  });
}
const tangents = (out: FigurePoints): [number, number][] => out.far.map((_, i) => [(out.place[i * 3]! - EYE.x) / (EYE.z - out.place[i * 3 + 2]!), (out.place[i * 3 + 1]! - EYE.y) / (EYE.z - out.place[i * 3 + 2]!)]);

describe('a model in points', () => {
  it('has them on its surface, on the side one sees', () => {
    for (const geometry of [box(), ball()]) {
      const { out, n } = look(geometry, stood(), {}, 3);
      expect(n).toBeGreaterThan(300);
      for (const all of [out.place, out.facing]) expect(all.length).toBe(3 * n);
      for (const all of [out.edge, out.mirror, out.which]) expect(all.length).toBe(n);
      const round = geometry instanceof SphereGeometry;
      for (const [i, [x, y, z]] of inFile(out, stood()).entries()) {
        const off = round ? Math.hypot(x, y, z) : Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
        expect(off).toBeGreaterThan(0.96);
        expect(off).toBeLessThan(1.02);
        const [px, py, pz] = [out.place[i * 3]!, out.place[i * 3 + 1]!, out.place[i * 3 + 2]!];
        const towards = out.facing[i * 3]! * (EYE.x - px) + out.facing[i * 3 + 1]! * (EYE.y - py) + out.facing[i * 3 + 2]! * (EYE.z - pz);
        expect(towards / out.far[i]!).toBeGreaterThan(-0.05);
        expect(out.far[i]).toBeCloseTo(Math.hypot(px - EYE.x, py - EYE.y, pz - EYE.z), 3);
        expect(out.which[i]).toBe(3);
        expect(out.mirror[i]).toBe(0);
      }
    }
  });

  it('draws where it ends and where its faces meet, and keeps rows on the faces', () => {
    // The twelve edges of the box in the picture. Its top is seen very much from the side.
    const seen = (x: number, y: number, z: number): [number, number] => {
      const p = new Vector3(x, y, z).applyMatrix4(stood());
      return [(p.x - EYE.x) / (EYE.z - p.z), (p.y - EYE.y) / (EYE.z - p.z)];
    };
    const edges = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[seen(-1, a, b), seen(1, a, b)], [seen(a, -1, b), seen(a, 1, b)], [seen(a, b, -1), seen(a, b, 1)]])) as [[number, number], [number, number]][];
    const toEdge = ([u, v]: [number, number]): number =>
      Math.min(
        ...edges.map(([a, b]) => {
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(u - a[0] - t * dx, v - a[1] - t * dy) * PIXEL;
        }),
      );
    const { out } = look(box());
    let [outline, ridge, open] = [0, 0, 0];
    for (const [i, p] of tangents(out).entries()) {
      const edge = out.edge[i]!;
      if (edge === 1) outline++;
      else if (edge > 0) ridge++;
      else open++;
      // In pixels, where the points of a row are 4 apart.
      if (edge > 0) expect(toEdge(p), `${p}`).toBeLessThan(2);
    }
    expect(outline).toBeGreaterThan(60);
    expect(ridge).toBeGreaterThan(15);
    expect(open).toBeGreaterThan(200);
    // A ball has an outline and no ridge.
    const round = look(ball());
    expect(round.out.edge.some((e) => e > 0 && e < 1)).toBe(false);
    expect(round.out.edge.filter((e) => e === 1).length).toBeGreaterThan(60);
  });

  it('leaves the ridges out that are blunter than asked', () => {
    expect(look(box(), stood(), { crease: 1.9 }).out.edge.some((e) => e > 0 && e < 1)).toBe(false);
  });

  it('puts no two of them closer together than the points of an edge', () => {
    const at = tangents(look(box()).out);
    let least = Infinity;
    for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1]));
    expect(least * PIXEL).toBeGreaterThan(0.55 * 0.78 * 4);
  });

  it('lays its rows along level courses, a little out of true', () => {
    const { out } = look(box(), stood(-8, [0, 0, 0]));
    // On an upright face the points of one row share a height, but for the dip.
    const rows = new Map<number, number>();
    for (let i = 0; i < out.far.length; i++) {
      if (out.edge[i]! > 0 || Math.abs(out.facing[i * 3 + 1]!) > 0.5) continue;
      const depth = EYE.z - (-30);
      const course = (out.place[i * 3 + 1]! + 0.05 * out.place[i * 3]! + 0.11 * out.place[i * 3 + 2]!) / ((1.3 * 4 * depth) / PIXEL);
      expect(Math.abs(course - Math.round(course))).toBeLessThan(0.2);
      rows.set(Math.round(course), (rows.get(Math.round(course)) ?? 0) + 1);
    }
    expect(rows.size).toBeGreaterThan(8);
  });

  it('takes fewer points the further away it stands, and the fewer the further apart they are', () => {
    const near = look(ball(), stood(-8, [0, 0, 0], [20, -30])).n;
    const far = look(ball(), stood(-8, [0, 0, 0], [40, -90])).n;
    const [a, b] = [Math.hypot(20, EYE.z + 30), Math.hypot(40, EYE.z + 90)];
    expect(far / near).toBeGreaterThan(0.6 * (a / b) ** 2);
    expect(far / near).toBeLessThan(1.8 * (a / b) ** 2);
    expect(look(ball(), stood(), { apart: 8 / PIXEL }).n).toBeLessThan(0.4 * look(ball()).n);
  });

  it('is the same every time', () => {
    expect(look(ball()).out).toEqual(look(ball()).out);
  });
});

describe('what one does not see', () => {
  it('is not drawn: a part of it behind another', () => {
    // A small box behind a large one, on the line of sight.
    const to = stood(-8, [0, 0, 0]);
    const large = bodyOf(new Mesh(box()));
    const small = bodyOf(new Mesh(new BoxGeometry(0.3, 0.3, 0.3)));
    const eye = new Matrix4().copy(to).invert().elements;
    const from = [eye[0]! * EYE.x + eye[4]! * EYE.y + eye[8]! * EYE.z + eye[12]!, eye[1]! * EYE.x + eye[5]! * EYE.y + eye[9]! * EYE.z + eye[13]!, eye[2]! * EYE.x + eye[6]! * EYE.y + eye[10]! * EYE.z + eye[14]!];
    const l = Math.hypot(...from);
    const behind = small.positions.map((v, i) => v - (from[i % 3]! / l) * 4);
    const both = {
      positions: Float32Array.from([...large.positions, ...behind]),
      normals: Float32Array.from([...large.normals, ...small.normals]),
      index: Uint32Array.from([...large.index, ...small.index].map((v, i) => (i < large.index.length ? v : v + large.positions.length / 3))),
    };
    const [alone, together] = [noPoints(), noPoints()];
    surveyFigure(large, to, 0, options(), alone);
    surveyFigure(both, to, 0, options(), together);
    expect(together).toEqual(alone);
  });

  it('is not drawn: what lies under the water', () => {
    for (const mirrored of [false, true]) {
      const { out, n } = look(ball(), stood(LAKE - 3), { mirrored });
      expect(n).toBeGreaterThan(80);
      for (let i = 0; i < n; i++) expect(mirrored ? 2 * LAKE - out.place[i * 3 + 1]! : out.place[i * 3 + 1]!).toBeGreaterThan(LAKE - 0.05);
    }
    expect(look(ball(), stood(LAKE - 7)).n).toBe(0);
  });

  it('is not drawn: what stands behind rock, and its body is told', () => {
    const rock = 20 / (EYE.z + 30);
    const { out, uncovered } = look(ball(), stood(), { hidden: (across, _, far) => across > rock && far > 10 });
    const all = tangents(out);
    expect(all.length).toBeGreaterThan(100);
    for (const [u] of all) expect(u).toBeLessThanOrEqual(rock + 1e-6);
    const [left, , wide] = uncovered.box;
    expect(uncovered.seen.length).toBe(UNCOVERED ** 2);
    const row = Array.from({ length: UNCOVERED }, (_, i) => ({ u: left + ((i + 0.5) / UNCOVERED) * wide, seen: uncovered.seen[(UNCOVERED / 2) * UNCOVERED + i]! }));
    const step = wide / UNCOVERED;
    const [open, shut] = [row.filter((c) => c.u < rock - 2 * step).slice(4), row.filter((c) => c.u > rock + 2 * step).slice(0, -4)];
    expect(open.length).toBeGreaterThan(10);
    expect(shut.length).toBeGreaterThan(10);
    for (const c of open) expect(c.seen).toBeGreaterThan(200);
    for (const c of shut) expect(c.seen).toBeLessThan(55);
    // Nothing before it: all of it is seen.
    expect(look(ball()).uncovered.seen.every((s) => s === 255)).toBe(true);
  });
});

describe('its image in the lake', () => {
  it('hangs under it and shows the side that is turned down', () => {
    const [real, image] = [look(ball()), look(ball(), stood(), { mirrored: true })];
    expect(image.n).toBeGreaterThan(200);
    const mean = (all: number[]): number => all.filter((_, i) => i % 3 === 1).reduce((a, b) => a + b, 0) / (all.length / 3);
    expect(mean(image.out.facing)).toBeLessThan(mean(real.out.facing) - 0.1);
    for (let i = 0; i < image.n; i++) {
      expect(image.out.place[i * 3 + 1]).toBeLessThanOrEqual(LAKE);
      expect(image.out.mirror[i]).toBeGreaterThan(0);
      expect(image.out.mirror[i]).toBeLessThan(1);
    }
  });
});
