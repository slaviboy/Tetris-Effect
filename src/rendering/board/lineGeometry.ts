import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Shape, ShapeGeometry, Vector2 } from 'three/webgpu';
import type { Point } from '../../game/grid/lattice';
import { along, type Line, type LinePoint } from './outlines';

/** Where a bar stands beside its line: from `near` to `far` outside it, and from `back` to `front` in depth. */
export interface BarSize {
  readonly near: number;
  readonly far: number;
  readonly back: number;
  readonly front: number;
}

/** A bar that follows a line: the frame of a well whose edge is not straight. */
export function createBar(line: Line, { near, far, back, front }: BarSize): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  /** A flat piece with the corners left below, right below, left above, right above, as seen from outside. */
  const face = (corners: readonly (readonly [Point, number])[], normals: readonly (readonly [number, number, number])[]): void => {
    const first = position.length / 3;
    corners.forEach(([p, z], i) => {
      position.push(p.x, p.y, z);
      normal.push(...(normals[i] as readonly [number, number, number]));
    });
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  };
  const way = (p: LinePoint, side: number): [number, number, number] => [p.outX * side, p.outY * side, 0];
  const ahead = (p: LinePoint, side: number): [number, number, number] => [p.outY * side, -p.outX * side, 0];
  const same = <T>(v: T): T[] => [v, v, v, v];
  const { points, closed } = line;
  const joints = closed ? points.length : points.length - 1;
  for (let i = 0; i < joints; i++) {
    const a = points[i] as LinePoint;
    const b = points[(i + 1) % points.length] as LinePoint;
    const [na, nb, fa, fb] = [along(a, near), along(b, near), along(a, far), along(b, far)];
    face([[na, front], [nb, front], [fa, front], [fb, front]], same([0, 0, 1]));
    face([[nb, back], [na, back], [fb, back], [fa, back]], same([0, 0, -1]));
    face([[fb, back], [fa, back], [fb, front], [fa, front]], [way(b, 1), way(a, 1), way(b, 1), way(a, 1)]);
    face([[na, back], [nb, back], [na, front], [nb, front]], [way(a, -1), way(b, -1), way(a, -1), way(b, -1)]);
  }
  if (!closed && points.length > 1) {
    const [a, b] = [points[0] as LinePoint, points[points.length - 1] as LinePoint];
    face([[along(a, far), back], [along(a, near), back], [along(a, far), front], [along(a, near), front]], same(ahead(a, -1)));
    face([[along(b, near), back], [along(b, far), back], [along(b, near), front], [along(b, far), front]], same(ahead(b, 1)));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** A plate with any outline; `uv` runs from 0 to 1 over the box around the middle of the well. */
export function createPlate(outline: readonly Point[], width: number, height: number): BufferGeometry {
  const g = new ShapeGeometry(new Shape(outline.map((p) => new Vector2(p.x, p.y))));
  const at = g.getAttribute('position');
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) uv.set([at.getX(i) / width + 0.5, at.getY(i) / height + 0.5], i * 2);
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

/**
 * A plate between two lines that run from left to right, every point of `top` right above one of `bottom`. However they
 * bend, its parts stay the same (`Morph`).
 */
export function createSheet(bottom: readonly Point[], top: readonly Point[], width: number, height: number): BufferGeometry {
  const g = new BufferGeometry();
  const points = bottom.flatMap((p, i) => [p, top[i] as Point]);
  const flat = <T extends Point>(of: readonly T[], each: (p: T) => readonly number[], size: number): BufferAttribute => new BufferAttribute(new Float32Array(of.flatMap(each)), size);
  g.setAttribute('position', flat(points, (p) => [p.x, p.y, 0], 3));
  g.setAttribute('normal', flat(points, () => [0, 0, 1], 3));
  g.setAttribute('uv', flat(points, (p) => [p.x / width + 0.5, p.y / height + 0.5], 2));
  g.setIndex(bottom.slice(1).flatMap((_, i) => [0, 2, 1, 1, 2, 3].map((k) => i * 2 + k)));
  return g;
}

/**
 * A mesh's shape on its way between two others that have the same parts: the floor of a well of
 * triangles as it folds over.
 */
export class Morph {
  readonly geometry: BufferGeometry;
  private readonly moving: readonly { readonly to: BufferAttribute; readonly a: Float32Array; readonly b: Float32Array }[];

  /** Takes both; the one that is drawn has the parts of the first. */
  constructor(a: BufferGeometry, b: BufferGeometry) {
    this.geometry = a;
    this.moving = Object.keys(a.attributes).map((name) => {
      const to = a.getAttribute(name) as BufferAttribute;
      return { to: to.setUsage(DynamicDrawUsage), a: Float32Array.from(to.array), b: Float32Array.from(b.getAttribute(name).array) };
    });
    b.dispose();
  }

  /** 0: the first, 1: the second. */
  set(k: number): void {
    for (const { to, a, b } of this.moving) {
      for (let i = 0; i < a.length; i++) to.array[i] = (a[i] as number) + ((b[i] as number) - (a[i] as number)) * k;
      to.needsUpdate = true;
    }
  }
}

/** `across` of what is filled: further inside a line than any band reaches. */
export const INSIDE = -9;

/**
 * A flat band along lines that change all the time (the outline of where a piece will land). Each
 * point of it knows how far outside the line it is and how strong it shows: `across`, for the material.
 */
export class Band {
  readonly geometry = new BufferGeometry();
  private readonly position: BufferAttribute;
  private readonly across: BufferAttribute;
  private readonly index: BufferAttribute;
  private points = 0;
  private corners = 0;

  constructor(private readonly most: number, private readonly inner: number, private readonly outer: number) {
    const dynamic = (items: number, size: number): BufferAttribute => new BufferAttribute(new Float32Array(items * size), size).setUsage(DynamicDrawUsage);
    this.position = dynamic(most * 2, 3);
    this.across = dynamic(most * 2, 2);
    this.index = new BufferAttribute(new Uint16Array(most * 6), 1).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('across', this.across);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
  }

  clear(): void {
    this.points = 0;
    this.corners = 0;
  }

  /** Adds a band along a closed line; lines there is no room for are left out. */
  add({ points }: Line, strength: number): void {
    const n = points.length;
    if (this.points + n > this.most) return;
    points.forEach((p, i) => {
      for (const [side, distance] of [this.inner, this.outer].entries()) {
        const at = (this.points + i) * 2 + side;
        const { x, y } = along(p, distance);
        this.position.setXYZ(at, x, y, 0);
        this.across.setXY(at, distance, strength);
      }
      const [a, b] = [(this.points + i) * 2, (this.points + ((i + 1) % n)) * 2];
      for (const corner of [a, b, a + 1, a + 1, b, b + 1]) this.index.setX(this.corners++, corner);
    });
    this.points += n;
  }

  /** Fills a cell with these corners. */
  fill(corners: readonly Point[], strength: number): void {
    // Every point of a line has room for two corners.
    const first = this.points * 2;
    const points = Math.ceil(corners.length / 2);
    if (this.points + points > this.most) return;
    corners.forEach(({ x, y }, i) => {
      this.position.setXYZ(first + i, x, y, 0);
      this.across.setXY(first + i, INSIDE, strength);
    });
    for (let i = 2; i < corners.length; i++) for (const corner of [0, i - 1, i]) this.index.setX(this.corners++, first + corner);
    this.points += points;
  }

  /** Hands what was added to the renderer. */
  commit(): void {
    for (const a of [this.position, this.across, this.index]) a.needsUpdate = true;
    this.geometry.setDrawRange(0, this.corners);
  }

  get empty(): boolean {
    return this.corners === 0;
  }
}
