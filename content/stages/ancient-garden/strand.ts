/** How a strand of blossom hangs in still air: the course the builder (`scripts/cherry-shape.ts`, `along`) and the shader in `cherry.ts` follow as well. */
export interface Hung {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way it leaves its branch (unit), and over how many metres its own weight bends it down. */
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly bend: number;
}

/** Where it is `s` metres from its branch: out along its way at first, then straight down. */
export function hang(t: Hung, s: number): [number, number, number] {
  const out = t.bend * (1 - Math.exp(-s / t.bend));
  return [t.x + t.dx * out, t.y + t.dy * out - (s - out), t.z + t.dz * out];
}
