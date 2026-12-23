import { describe, expect, it } from 'vitest';
import { Group, Mesh, PerspectiveCamera, type Object3D } from 'three/webgpu';
import { unveil } from './unveil';

/** What a renderer would draw or compile, by the rules it goes by. */
const seen = (root: Object3D): string[] => {
  const camera = new PerspectiveCamera();
  const names: string[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (o.layers.test(camera.layers) && !o.frustumCulled) names.push(o.name);
    o.children.forEach(visit);
  };
  visit(root);
  return names;
};

const named = <T extends Object3D>(o: T, name: string): T => {
  o.name = name;
  return o;
};

describe('unveil', () => {
  const scene = (): { root: Group; hidden: Mesh; body: Mesh; dots: Mesh; shadow: Mesh } => {
    const root = named(new Group(), 'root');
    const hidden = named(new Mesh(), 'hidden');
    hidden.visible = false;
    hidden.add(named(new Mesh(), 'inside'));
    const body = named(new Mesh(), 'body');
    body.layers.mask = 0;
    const dots = named(new Mesh(), 'dots');
    body.add(dots);
    const shadow = named(new Mesh(), 'shadow');
    shadow.layers.set(3);
    root.add(hidden, body, shadow);
    return { root, hidden, body, dots, shadow };
  };

  it('lets the renderer find everything, whatever hides it', () => {
    const { root } = scene();
    expect(seen(root)).toEqual([]);
    unveil(root);
    // What belongs to a layer of its own (a shadow's) stays there: that camera compiles it.
    expect(seen(root)).toEqual(['root', 'hidden', 'inside', 'body', 'dots']);
  });

  it('puts everything back exactly as it was', () => {
    const { root, hidden, body, dots, shadow } = scene();
    dots.frustumCulled = false;
    const restore = unveil(root);
    restore();
    expect(hidden.visible).toBe(false);
    expect(body.visible).toBe(true);
    expect(body.layers.mask).toBe(0);
    expect(body.frustumCulled).toBe(true);
    expect(dots.frustumCulled).toBe(false);
    expect(dots.layers.mask).toBe(1);
    expect(shadow.layers.mask).toBe(1 << 3);
  });
});
