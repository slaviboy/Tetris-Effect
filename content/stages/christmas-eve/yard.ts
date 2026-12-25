/** The part of the yard that came with the house (scripts/christmas-shape.ts): metres of the scan from its edge, negative inside. */
export function yardEdge(x: number, z: number): number {
  const [a, b] = [Math.abs(x - 0.2) - 12.8 + 4, Math.abs(z - 1.1) - 9.5 + 4];
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 4;
}
