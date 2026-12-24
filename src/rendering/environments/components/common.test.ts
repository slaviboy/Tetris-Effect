import { describe, expect, it } from 'vitest';
import { Color, type Node } from 'three/webgpu';
import { environmentUniforms } from '../../shaders/environmentUniforms';
import { hazeColor, zHaze } from './common';

/** Every node a node is made of, itself included. */
function parts(node: Node): Node[] {
  const out: Node[] = [];
  (node as unknown as { traverse(visit: (n: Node) => void): void }).traverse((n) => out.push(n));
  return out;
}
const colours = (nodes: readonly Node[]): string[] => nodes.map((n) => (n as { value?: unknown }).value).filter((v): v is Color => v instanceof Color).map((c) => `#${c.getHexString()}`);

describe('the colour of a haze', () => {
  it('is the one colour it always was unless the night has its own', () => {
    const nodes = parts(hazeColor(zHaze.parse({ color: '#f8e8d4', density: 0.002 })));
    expect(colours(nodes)).toEqual(['#f8e8d4']);
    expect(nodes).not.toContain(environmentUniforms.daylight);
  });

  it('goes from the night to the day with the light of the run', () => {
    const nodes = parts(hazeColor(zHaze.parse({ color: '#f8e8d4', density: 0.002, night: '#4f5c86' })));
    // mix(night, day, daylight): the first is what is left at 0.
    expect(colours(nodes)).toEqual(['#4f5c86', '#f8e8d4']);
    expect(nodes).toContain(environmentUniforms.daylight);
  });

  it('refuses a colour that is none', () => {
    expect(zHaze.safeParse({ color: '#f8e8d4', density: 0.002, night: 'blue' }).success).toBe(false);
  });
});
