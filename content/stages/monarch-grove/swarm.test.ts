import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type InstancedBufferGeometry } from 'three/webgpu';
import { frameUniforms, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import { butterflyDots, flatten, plainWings } from './anatomy';
import { clearHalf, TREES } from './grove';
import { EYE } from './motion';
import { clusters, homes, insectGeometry, monarchSwarm, packHomes, restingSurface, restraint, share, SIZES, towards } from './swarm';
import { groveLitter } from './undergrowth';

const params = monarchSwarm.schema.parse({});
const LITTER = groveLitter.schema.parse({}).count;
const dotsAt = (density: number): number => {
  const grown = homes(params, density);
  return SIZES.reduce((sum, size) => sum + grown[size].length * params.dots[size], 0);
};

describe('how many there are', () => {
  it('stays within the budget at High, and at Ultra within 1.4 times that', () => {
    const high = dotsAt(share('high', 1, params.density));
    expect(high + LITTER).toBeLessThanOrEqual(160_000);
    expect(high).toBeGreaterThan(100_000);
    // However many particles the player asks for.
    expect(dotsAt(share('ultra', 2, params.density)) + LITTER * 1.4).toBeLessThanOrEqual(160_000 * 1.4);
  });

  it('falls with the quality, and never to nothing', () => {
    const [low, medium, high, ultra] = (['low', 'medium', 'high', 'ultra'] as const).map((detail) => share(detail, 1, 1)) as [number, number, number, number];
    expect(high).toBe(1);
    expect(low).toBeLessThan(medium);
    expect(medium).toBeLessThan(high);
    expect(ultra).toBeGreaterThan(high);
    expect(ultra).toBeLessThanOrEqual(1.4);
    expect(low).toBeGreaterThan(0.1);
  });

  it('spends its dots where they are seen: the finest insects are the fewest', () => {
    const grown = homes(params, 1);
    expect(grown.fine.length).toBeLessThan(grown.near.length);
    expect(params.dots.fine).toBeGreaterThan(params.dots.near);
    expect(params.dots.near).toBeGreaterThan(params.dots.mid);
    expect(params.dots.mid).toBeGreaterThan(params.dots.far);
  });
});

describe('where a landing is felt', () => {
  const grown = homes(params, 1);
  const near = [...grown.near, ...grown.fine];
  const [left, right] = clusters(near);

  it('there are clusters on both sides, on the near trees, in the picture and clear of the board', () => {
    for (const [side, spots] of [[-1, left], [1, right]] as const) {
      expect(spots.length).toBeGreaterThanOrEqual(3);
      for (const [x, y, z] of spots) {
        expect(Math.sign(x)).toBe(side);
        expect(Math.abs(x)).toBeGreaterThan(clearHalf(z));
        const distance = Math.hypot(x, EYE.z - z);
        expect(distance).toBeLessThan(70);
        const elevation = (Math.atan2(y - EYE.y, distance) * 180) / Math.PI;
        expect(elevation).toBeGreaterThan(-20);
        expect(elevation).toBeLessThan(19);
      }
      // The one nearest to the board is the first to feel it.
      expect(Math.abs(spots[0]![0])).toBe(Math.min(...spots.map((s) => Math.abs(s[0]))));
    }
  });

  it('and butterflies hang thickly at each of them, two never being the same bunch', () => {
    for (const spots of [left, right]) {
      for (const [x, y, z] of spots) expect(near.filter((h) => Math.hypot(h.x - x, h.y - y, h.z - z) < 3).length).toBeGreaterThan(20);
      for (const a of spots) for (const b of spots) if (a !== b) expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(3);
    }
  });

  it('at every quality, and in an empty forest nowhere', () => {
    for (const density of [0.35, 1.4]) {
      const some = homes(params, density);
      for (const spots of clusters([...some.near, ...some.fine])) expect(spots.length).toBeGreaterThanOrEqual(2);
    }
    expect(clusters([])).toEqual([[], []]);
  });
});

describe('sun and moon', () => {
  it('stand where the manifest says: ahead of the player, or behind', () => {
    for (const [azimuth, elevation] of [[-12, 58], [140, 48], [0, 0]] as const) expect(Math.hypot(...towards(azimuth, elevation))).toBeCloseTo(1, 9);
    expect(towards(0, 0)[2]).toBeCloseTo(-1, 9);
    expect(towards(90, 0)[0]).toBeCloseTo(1, 9);
    expect(towards(180, 0)[2]).toBeCloseTo(1, 9);
    expect(towards(-12, 58)[1]).toBeGreaterThan(0.8);
  });
});

describe('under reduced motion', () => {
  it('less than half of everything that moves is left, and the breath stays', () => {
    const full = restraint(false);
    const less = restraint(true);
    expect(full).toEqual({ breath: 1, calm: 1, flight: 1 });
    expect(less.flight).toBeLessThanOrEqual(1 / 3);
    expect(less.calm).toBeLessThanOrEqual(0.34);
    expect(less.breath).toBeLessThan(1);
    expect(less.breath).toBeGreaterThan(0.3);
  });
});

describe('what goes to the graphics card', () => {
  const flat = flatten(plainWings());
  const dots = butterflyDots(flat, { dots: 18, margin: 0.27, spots: 0.17, cover: 1 });

  it('one triangle a dot, large enough for its round', () => {
    const g = insectGeometry(dots, [1, 0.74, 1]);
    expect(g.position).toHaveLength(dots.length * 9);
    for (let v = 0; v < 3; v++) {
      const [x0, y0] = [g.position[v * 3]!, g.position[v * 3 + 1]!];
      const [x1, y1] = [g.position[((v + 1) % 3) * 3]!, g.position[((v + 1) % 3) * 3 + 1]!];
      // Distance of the side from the middle: the unit circle fits in.
      expect(Math.abs(x0 * y1 - x1 * y0) / Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThanOrEqual(0.999);
    }
    for (const a of [g.position, g.at, g.paint]) expect(a.every(Number.isFinite)).toBe(true);
    // The tint turns the wing, not the white spots in it.
    const spot = dots.findIndex((d) => d.kind === 'spot');
    expect(g.paint[spot * 12 + 1]).toBeCloseTo(dots[spot]!.g, 6);
    const cell = dots.findIndex((d) => d.kind === 'cell');
    expect(g.paint[cell * 12 + 1]).toBeCloseTo(dots[cell]!.g * 0.74, 6);
  });

  it('sixteen numbers an insect, and those on the ground are marked', () => {
    const list = homes(params, 0.3).mid;
    const packed = packHomes(list);
    for (const a of Object.values(packed)) {
      expect(a).toHaveLength(list.length * 4);
      expect(a.every(Number.isFinite)).toBe(true);
    }
    list.forEach((h, i) => {
      expect(packed.path[i * 4 + 1]! < -0.5).toBe(h.lie === 1);
      expect(TREES[Math.floor(packed.self[i * 4 + 2]! + 0.5)]).toBe(TREES[h.tree]);
    });
    expect(packHomes([]).home).toHaveLength(4);
  });

  it('the plain wings stand in for a model that is not a butterfly', () => {
    const box = new Group();
    box.add(new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial()));
    const stand = restingSurface(box, 3);
    expect(stand.area).toBeCloseTo(flat.area, 6);
    expect(stand.wing.length).toBe(flat.wing.length);
  });
});

describe('the swarm, built', () => {
  let loaded = 0;
  const context = (quality: Partial<QualityInfo> = {}): EnvironmentContext => {
    const model = new Group();
    model.add(new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial()));
    return {
      quality: { detail: 'high', particles: 0.1, reflections: 'off', reducedMotion: false, ...quality },
      assets: { loadGLTF: () => (loaded++, Promise.resolve({ scene: model, animations: [] })), release: () => loaded-- },
      ground: { height: () => -12.5 },
    } as unknown as EnvironmentContext;
  };
  const frame = (dt: number, daylight: number): EnvFrame =>
    ({ time: 0, dt, presence: 1, game: { daylight, progress: daylight, heat: 0.2 }, music: { active: true, intensity: 0.7, phrase: 0.3 }, levels: { music: 1 } }) as unknown as EnvFrame;
  const meshes = (c: EnvironmentComponent): Mesh[] => c.object.children as Mesh[];
  let motion = 1;
  beforeEach(() => {
    loaded = 0;
    motion = frameUniforms.waveMotion.value;
    frameUniforms.waveMotion.value = 1;
  });
  afterEach(() => {
    frameUniforms.waveMotion.value = motion;
  });

  it('is a handful of draw calls with room to spare in vertex buffers, and gives the model back', async () => {
    const c = await monarchSwarm.create(context(), params);
    expect(loaded).toBe(0);
    expect(meshes(c).length).toBeLessThanOrEqual(4);
    expect(new Set(meshes(c).map((m) => m.material)).size).toBe(1);
    const grown = homes(params, share('high', 0.1, params.density));
    let bytes = 0;
    for (const m of meshes(c)) {
      const g = m.geometry as InstancedBufferGeometry;
      expect(Object.keys(g.attributes).length).toBeLessThanOrEqual(8);
      expect(g.instanceCount).toBe(grown[m.name.replace('monarchs-', '') as keyof typeof grown].length);
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
      // They leave their home: nothing may be culled by it.
      expect(m.frustumCulled).toBe(false);
    }
    expect(bytes).toBeLessThan(1_000_000);
    c.dispose();
  });

  it('lives through a run with clears, landings and call-ins, and leaves nothing behind', async () => {
    const c = await monarchSwarm.create(context(), params);
    let freed = 0;
    for (const m of meshes(c)) m.geometry.addEventListener('dispose', () => freed++);
    for (let k = 0; k < 400; k++) {
      c.update?.(frame(1 / 30, Math.min(1, k / 300)));
      if (k % 40 === 5) c.onGameEvent?.({ kind: 'lock', column: k % 10 } as never);
      if (k % 90 === 20) c.onGameEvent?.({ kind: 'clear', lines: 1 + ((k / 90) | 0) } as never);
      if (k % 150 === 70) c.onCall?.({ action: 'burst', params: { lines: 2 }, trigger: 'ambient', strength: 1, time: 0 });
    }
    // A stopped clock and a missing number do no harm.
    c.update?.(frame(0, 1));
    for (const target of ['brightness', 'glow', 'glints', 'breath', 'bask', 'flight', 'wind']) expect(Number.isFinite(c.reactive?.[target]?.value)).toBe(true);
    c.setPresence?.(0);
    expect(c.object.visible).toBe(false);
    c.setPresence?.(0.5);
    expect(c.object.visible).toBe(true);
    const drawn = meshes(c).length;
    c.dispose();
    expect(freed).toBe(drawn);
  });

  it('gives the model back even when it cannot be read', async () => {
    const broken = context();
    (broken.assets as unknown as { loadGLTF: () => Promise<unknown> }).loadGLTF = () => (loaded++, Promise.resolve({ scene: null, animations: [] }));
    await expect(monarchSwarm.create(broken, params)).rejects.toThrow();
    expect(loaded).toBe(0);
  });
});
