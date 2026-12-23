import { describe, expect, it } from 'vitest';
import { AdditiveBlending, NormalBlending, Sprite, type SpriteNodeMaterial } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { dotCloud, packDots } from './dotCloud';

const three = new Float32Array([0, 0, 0, 1, 2, 3, -4, 5, -6]);

describe('dot cloud data', () => {
  it('packs home and size, colour and a random number of its own for every dot', () => {
    const { count, place, paint } = packDots({ positions: three, sizes: new Float32Array([0.1, 0.2, 0.3]), colors: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 2]), seed: 4 });
    expect(count).toBe(3);
    expect([...place.slice(4, 8)]).toEqual([1, 2, 3, expect.closeTo(0.2, 6)]);
    expect([...paint.slice(8, 11)]).toEqual([0, 0, 2]);
    const seeds = [paint[3]!, paint[7]!, paint[11]!];
    expect(new Set(seeds).size).toBe(3);
    for (const s of seeds) expect(s).toBeGreaterThanOrEqual(0);
    for (const s of seeds) expect(s).toBeLessThan(1);
  });

  it('is the same cloud every time for one seed, another for another', () => {
    const seeds = (seed: number): number[] => {
      const { paint } = packDots({ positions: three, sizes: 1, seed });
      return [paint[3]!, paint[7]!, paint[11]!];
    };
    expect(seeds(7)).toEqual(seeds(7));
    expect(seeds(7)).not.toEqual(seeds(8));
  });

  it('takes one size for all and defaults to white', () => {
    const { place, paint } = packDots({ positions: three, sizes: 0.5 });
    expect([place[3], place[7], place[11]]).toEqual([0.5, 0.5, 0.5]);
    expect([...paint.slice(0, 3)]).toEqual([1, 1, 1]);
  });

  it('keeps one hidden dot when there is nothing to draw (an empty vertex buffer is an error)', () => {
    const { count, place } = packDots({ positions: new Float32Array(0), sizes: 1 });
    expect(count).toBe(0);
    expect(place).toHaveLength(4);
    const cloud = dotCloud({ positions: new Float32Array(0), sizes: 1 });
    expect(cloud.object.visible).toBe(false);
    cloud.setPresence(1);
    expect(cloud.object.visible).toBe(false);
    cloud.dispose();
  });
});

describe('dot cloud', () => {
  it('draws every dot in one call and never culls or writes the depth of light', () => {
    const cloud = dotCloud({ positions: three, sizes: 0.2, name: 'test:particles' });
    expect(cloud.object).toBeInstanceOf(Sprite);
    expect(cloud.object.count).toBe(3);
    expect(cloud.object.frustumCulled).toBe(false);
    expect(cloud.object.name).toBe('test:particles');
    const m = cloud.object.material as unknown as SpriteNodeMaterial;
    expect(m.blending).toBe(AdditiveBlending);
    // Built-in fog adds its colour across an additive quad; the cloud fades itself.
    expect(m.fog).toBe(false);
    expect(m.depthWrite).toBe(false);
    cloud.dispose();
  });

  it('lets solid dots hide what is behind them and soft ones lie over it', () => {
    const solid = dotCloud({ positions: three, sizes: 0.2, blend: 'solid' });
    const ms = solid.object.material as unknown as SpriteNodeMaterial;
    expect(ms.transparent).toBe(false);
    expect(ms.depthWrite).toBe(true);
    expect(ms.fog).toBe(true);
    const normal = dotCloud({ positions: three, sizes: 0.2, blend: 'normal', haze: { color: '#ffffff', density: 0.004 } });
    const mn = normal.object.material as unknown as SpriteNodeMaterial;
    expect(mn.blending).toBe(NormalBlending);
    expect(mn.depthWrite).toBe(false);
    // The world's own haze takes the place of the scene fog.
    expect(mn.fog).toBe(false);
    solid.dispose();
    normal.dispose();
  });

  it('gives the hooks the dot, and asks for its place once', () => {
    let places = 0;
    const cloud = dotCloud({
      positions: three,
      sizes: 0.2,
      extra: new Float32Array(12).fill(1),
      position: (d) => {
        places++;
        return d.home.add(vec3(0, d.extra.x, 0)) as never;
      },
      light: (d, at) => d.color.mul(at.y) as never,
      scale: (d) => d.seed.add(0.5) as never,
      stretch: () => vec3(1, 0, 0) as never,
      opacity: () => float(1) as never,
    });
    expect(places).toBe(1);
    const m = cloud.object.material as unknown as SpriteNodeMaterial;
    expect(m.rotationNode).toBeTruthy();
    cloud.dispose();
  });

  it('fades with its world and stops drawing when it is gone', () => {
    const cloud = dotCloud({ positions: three, sizes: 0.2 });
    cloud.setPresence(0);
    expect(cloud.object.visible).toBe(false);
    cloud.setPresence(0.4);
    expect(cloud.object.visible).toBe(true);
    cloud.dispose();
  });
});
