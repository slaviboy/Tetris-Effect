import { describe, expect, it } from 'vitest';
import { placeFigures, type Figure } from './atlas';
import { beastsSchema } from './beasts';
import { EYE, VIEW_AXIS, addScaled3, cross3, dot3, offAxis, type Vec3 } from './celestial';
import { atlasSchema } from './figures';
import { fitBody, onBody, type Fit } from './fit';
import { Course, Passage, newStance } from './pass';
import stage from './stage.json';

/** The composition of the manifest: what stands where, before the viewer of a wide and of an ordinary screen. */
interface Layer {
  readonly id: string;
  readonly params: unknown;
}
const manifest = stage as unknown as { readonly camera: { readonly pitch: number; readonly yaw: number }; readonly environment: { readonly layers: readonly Layer[] } };
const params = (id: string): unknown => manifest.environment.layers.find((l) => l.id === id)?.params;
const atlas = atlasSchema.parse(params('figures'));
const beasts = beastsSchema.parse(params('beasts'));
const figures = placeFigures(atlas.figures, atlas.distance, atlas.front);

const TAN = Math.tan((21 * Math.PI) / 180);
const RIGHT: Vec3 = [1, 0, 0];
const UP = cross3(RIGHT, VIEW_AXIS);
/** Where a place in the sky lies in the picture: -1..1 across and up. */
const onScreen = (p: Vec3, aspect: number): { x: number; y: number } => {
  const depth = dot3(p, VIEW_AXIS);
  return { x: dot3(p, RIGHT) / depth / (TAN * aspect), y: dot3(p, UP) / depth / TAN };
};
/** The owner's screen, 2560 x 1080. */
const WIDE = 2560 / 1080;
const ORDINARY = 16 / 9;
/** Nothing bright or large comes nearer to the middle of the picture than this, in degrees. */
const CALM = 19;

const inFront = (f: Figure, p: Vec3): Vec3 => addScaled3(p, f.forward, 1);

describe('the composition', () => {
  it("is laid out for the stage's own camera", () => {
    // Half the board's height with its margins fills half of a 42 degree view.
    const distance = ((21.2 / 2) * 1.1) / TAN;
    const pitch = (manifest.camera.pitch * Math.PI) / 180;
    expect(EYE[0]).toBe(0);
    expect(EYE[1]).toBeCloseTo(Math.sin(pitch) * distance, 1);
    expect(EYE[2]).toBeCloseTo(Math.cos(pitch) * distance, 1);
    expect(manifest.camera.yaw).toBe(0);
  });

  it('has five figures on either side, drawn from the start of the run to its end', () => {
    for (const side of [0, 1] as const) {
      const own = figures.filter((f) => f.side === side);
      expect(own).toHaveLength(5);
      own.forEach((f, i) => {
        if (i > 0) expect(f.plan.at, f.plan.id).toBeGreaterThan((own[i - 1] as Figure).plan.at);
      });
      expect((own[0] as Figure).plan.at).toBeLessThanOrEqual(0.1);
      expect((own[4] as Figure).plan.at).toBeLessThanOrEqual(0.9);
    }
    // Something new is finished at each stage of the run.
    for (const [from, to] of [[0, 0.21], [0.21, 0.41], [0.41, 0.61], [0.61, 0.81]] as const) expect(figures.some((f) => f.plan.at > from && f.plan.at <= to)).toBe(true);
  });

  it('keeps every constellation out of the calm cone and inside a wide picture', () => {
    for (const f of figures) {
      for (const places of [f.stars, f.stars.map((s) => inFront(f, s))]) {
        for (const s of places) {
          expect(offAxis(s), f.plan.id).toBeGreaterThan(CALM + 1);
          const at = onScreen(s, WIDE);
          expect(Math.abs(at.x), f.plan.id).toBeLessThan(1);
          expect(at.y, f.plan.id).toBeLessThan(1);
        }
      }
    }
  });

  it('still shows half of the figures whole on an ordinary screen, and every beast', () => {
    const inside = (f: Figure, places: readonly Vec3[]): number => places.filter((s) => Math.abs(onScreen(s, ORDINARY).x) < 1).length / f.stars.length;
    const whole = figures.filter((f) => inside(f, f.stars) > 0.95).length;
    expect(whole).toBeGreaterThanOrEqual(5);
    // A figure whose beast stands in front of it is more than half in the picture.
    for (const b of beasts.beasts) {
      const f = figures.find((x) => x.plan.id === b.figure) as Figure;
      expect(inside(f, f.stars.map((s) => inFront(f, s))), b.figure).toBeGreaterThan(0.5);
    }
  });
});

/** The body as a box: half its length forward and back, its feet and its back (or its wings). */
function corners(fit: Fit, view: string): Vec3[] {
  const out: Vec3[] = [];
  const flat = view === 'below' || view === 'above';
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) for (const y of flat ? [-0.75, 0, 0.75] : [0, 0.35, 0.6]) out.push(onBody(fit, flat ? [x, 0.1, y] : [x, y, 0]));
  return out;
}

describe('the beasts', () => {
  const cast = beasts.beasts.map((b) => {
    const figure = figures.find((f) => f.plan.id === b.figure) as Figure;
    return { b, figure, fit: fitBody(figure.plate, figure.constellation, b.stars.map(([star, x, y]) => ({ star, at: [x, y] as const })), b.view, 1) };
  });

  it('belong to constellations of the atlas, on both sides, and fit their stars', () => {
    expect(cast.length).toBeGreaterThanOrEqual(5);
    expect(cast.length).toBeLessThanOrEqual(7);
    for (const { b, figure, fit } of cast) {
      expect(figure, b.figure).toBeDefined();
      expect(fit.miss, b.figure).toBeLessThan(0.13);
      // Turned, not mirrored: forward, up and right stay a right-handed frame.
      expect(dot3(cross3(fit.forward, fit.up), fit.side), b.figure).toBeCloseTo(1, 6);
    }
    expect(new Set(cast.map((c) => c.figure.side)).size).toBe(2);
    for (const side of [0, 1]) expect(cast.filter((c) => c.figure.side === side && c.b.runs).length).toBeGreaterThanOrEqual(2);
  });

  it('stand beside the board, walking included, and inside a wide picture', () => {
    for (const { b, figure, fit } of cast) {
      for (const walked of [0, b.advance]) {
        for (const c of corners(fit, b.view)) {
          const p = addScaled3(inFront(figure, c), fit.forward, walked * fit.scale);
          expect(offAxis(p), `${b.figure} after ${walked}`).toBeGreaterThan(CALM - 2);
          expect(Math.abs(onScreen(p, WIDE).x), b.figure).toBeLessThan(1.06);
          expect(Math.abs(onScreen(p, WIDE).y), b.figure).toBeLessThan(1);
        }
      }
    }
  });

  it('pass the board on their own side, clear of it from the first step to the last, large and whole in a wide picture', () => {
    const runners = cast.filter((c) => c.b.runs);
    for (const { b, figure, fit } of runners) {
      const side = figure.side === 0 ? -1 : 1;
      const bird = b.view === 'below' || b.view === 'above';
      const [tall, wide] = bird ? [0.2, 0.72] : [0.6, 0.14];
      const passage = new Passage();
      passage.lay({ origin: inFront(figure, fit.origin), forward: fit.forward, up: fit.up, length: fit.scale, side, middle: tall / 2, wide, grow: b.grow, bank: b.bank }, new Course(b.moments ?? beasts.pass.moments), beasts.pass);
      const at = newStance();
      let largest = 0;
      for (let t = 0; t <= 1; t += 0.01) {
        passage.at(t, at);
        const right = cross3([at.fx, at.fy, at.fz], [at.ux, at.uy, at.uz]);
        const on = (x: number, y: number, z: number): Vec3 => {
          const part = (k: 0 | 1 | 2): number => ([at.x, at.y, at.z][k] as number) + (([at.fx, at.fy, at.fz][k] as number) * x + ([at.ux, at.uy, at.uz][k] as number) * y + right[k] * z) * at.length;
          return [part(0), part(1), part(2)];
        };
        for (const x of [-0.5, -0.3, 0, 0.25, 0.5]) {
          for (const y of [0, tall]) {
            // A bird is widest at its shoulders, and slender at its beak and its tail.
            const half = bird && Math.abs(x) > 0.27 ? wide * 0.25 : wide;
            for (const z of [-half, half]) {
              const p = on(x, y, z);
              expect(p[0] * side, `${b.figure} at ${t.toFixed(2)}`).toBeGreaterThan(0);
              // The piece previews beside the board end at thirteen degrees.
              expect(offAxis(p), `${b.figure} at ${t.toFixed(2)}`).toBeGreaterThan(CALM - 4);
              // The last leap may brush the upper edge.
              expect(Math.abs(onScreen(p, WIDE).y), `${b.figure} at ${t.toFixed(2)}`).toBeLessThan(t < 0.9 ? 0.95 : 1.12);
              // From its nose to its haunches it is always there; its tail may trail out of the picture.
              expect(Math.abs(onScreen(p, WIDE).x), `${b.figure} at ${t.toFixed(2)}`).toBeLessThan(x < -0.3 ? 1.2 : 1.05);
            }
          }
        }
        // On an ordinary screen its head is in the picture all the way.
        expect(Math.abs(onScreen(on(0.42, tall / 2, 0), ORDINARY).x), `${b.figure} at ${t.toFixed(2)}`).toBeLessThan(0.9);
        largest = Math.max(largest, (Math.max(1, wide * 2) * at.length) / Math.hypot(at.x, at.y, at.z));
      }
      // Larger than anything else in the sky: it (or a bird's span) fills the free side of the picture.
      expect((largest * 180) / Math.PI, b.figure).toBeGreaterThan(22);
    }
    expect(runners.length).toBe(6);
  });
});
