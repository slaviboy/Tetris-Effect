import { describe, expect, test } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from 'three/webgpu';
import { plainGlass } from './AssetCache';

const holding = (...materials: (MeshPhysicalMaterial | MeshStandardMaterial)[]): Group => {
  const g = new Group();
  for (const m of materials) g.add(new Mesh(new BoxGeometry(), m));
  return g;
};

describe('glass of a loaded model', () => {
  test('is looked through without a copy of the picture behind it', () => {
    const pane = new MeshPhysicalMaterial({ transmission: 0.9, roughness: 0 });
    plainGlass(holding(pane));
    expect(pane.transmission).toBe(0);
    expect(pane.transparent).toBe(true);
    expect(pane.depthWrite).toBe(false);
    expect(pane.opacity).toBeGreaterThan(0.2);
    expect(pane.opacity).toBeLessThan(0.5);
    expect(pane.roughness).toBe(0);
  });

  test('keeps the clearness it was made with where it has one', () => {
    const eye = new MeshPhysicalMaterial({ transmission: 1, transparent: true, opacity: 0.25 });
    plainGlass(holding(eye));
    expect(eye.transmission).toBe(0);
    expect(eye.opacity).toBe(0.25);
  });

  test('where a map says which part is glass, the rest does not become clear', () => {
    const cabin = new MeshPhysicalMaterial({ transmission: 1 });
    cabin.transmissionMap = new Texture();
    plainGlass(holding(cabin));
    expect(cabin.transmission).toBe(0);
    expect(cabin.transmissionMap).toBeNull();
    expect(cabin.transparent).toBe(false);
    expect(cabin.opacity).toBe(1);
  });

  test('leaves everything else alone, also where one mesh has several materials', () => {
    const wood = new MeshStandardMaterial({ color: '#884422' });
    const pane = new MeshPhysicalMaterial({ transmission: 0.5 });
    const g = new Group();
    g.add(new Mesh(new BoxGeometry(), [wood, pane]));
    plainGlass(g);
    expect([wood.transparent, wood.opacity]).toEqual([false, 1]);
    expect([pane.transmission, pane.transparent]).toEqual([0, true]);
  });
});
