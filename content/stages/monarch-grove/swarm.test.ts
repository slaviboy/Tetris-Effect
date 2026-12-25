import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type InstancedBufferGeometry } from 'three/webgpu';
import { frameUniforms, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import { flatten, plainWings, wingImage } from './anatomy';
import { clearHalf, TREES, type Size } from './grove';
import { EYE } from './motion';
import { clusters, homes, monarchSwarm, packHomes, paneGeometry, restingSurface, restraint, share, SIZES, STRIPS, towards } from './swarm';

const params = monarchSwarm.schema.parse({});
/** Corners the graphics card works out a frame: two panes an insect, each of so many strips. */
const cornersOf = (size: Size): number => (STRIPS[size] + 1) * 4;
const countAt = (density: number): { insects: number; corners: number } => {
  const grown = homes(params, density);
  return SIZES.reduce((sum, size) => ({ insects: sum.insects + grown[size].length, corners: sum.corners + grown[size].length * cornersOf(size) }), { insects: 0, corners: 0 });
};

describe('how many there are', () => {
  it('stays within the budget at High, and at Ultra within 1.5 times that', () => {
    const high = countAt(share('high', 1, params.density));
    expect(high.corners).toBeLessThanOrEqual(160_000);
    // So many that the bark disappears under them.
    expect(high.insects).toBeGreaterThan(15_000);
    // However many particles the player asks for.
    expect(countAt(share('ultra', 2, params.density)).corners).toBeLessThanOrEqual(160_000 * 1.5);
  });

  it('falls with the quality, and never to nothing', () => {
    const [low, medium, high, ultra] = (['low', 'medium', 'high', 'ultra'] as const).map((detail) => share(detail, 1, 1)) as [number, number, number, number];
    expect(high).toBe(1);
    expect(low).toBeLessThan(medium);
    expect(medium).toBeLessThan(high);
    expect(ultra).toBeGreaterThan(high);
    expect(ultra).toBeLessThanOrEqual(1.4);
    expect(low).toBeGreaterThan(0.1);
    expect(countAt(low).insects).toBeGreaterThan(4_000);
  });

  it('bends the wings of those only that come close', () => {
    const grown = homes(params, 1);
    expect(grown.fine.length).toBeLessThan(grown.near.length / 4);
    expect(STRIPS.fine).toBeGreaterThan(1);
    for (const size of ['near', 'mid', 'far'] as const) expect(STRIPS[size]).toBe(1);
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
        expect(distance).toBeLessThan(75);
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
    for (const [azimuth, elevation] of [[21.3, 42], [140, 48], [0, 0]] as const) expect(Math.hypot(...towards(azimuth, elevation))).toBeCloseTo(1, 9);
    expect(towards(0, 0)[2]).toBeCloseTo(-1, 9);
    expect(towards(90, 0)[0]).toBeCloseTo(1, 9);
    expect(towards(180, 0)[2]).toBeCloseTo(1, 9);
    expect(towards(21.3, 42)[1]).toBeGreaterThan(0.6);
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

  it('two panes an insect that share a hinge, and lie over the whole picture of a wing', () => {
    const image = wingImage(flat);
    for (const strips of [1, 2, 3]) {
      const g = paneGeometry(image, strips);
      const corners = Array.from({ length: g.position.length / 3 }, (_, i) => [...g.position.subarray(i * 3, i * 3 + 3)] as [number, number, number]);
      expect(corners).toHaveLength((strips + 1) * 4);
      expect(g.index).toHaveLength(strips * 12);
      expect(Math.max(...g.index)).toBe(corners.length - 1);
      for (const side of [-1, 1]) {
        const mine = corners.filter((c) => c[2] === side);
        expect(mine).toHaveLength(corners.length / 2);
        for (const [k, range] of [[0, image.u], [1, image.v]] as const) {
          expect(Math.min(...mine.map((c) => c[k]))).toBeCloseTo(range[0], 6);
          expect(Math.max(...mine.map((c) => c[k]))).toBeCloseTo(range[1], 6);
        }
      }
      // Triangles of one pane keep to it.
      for (let t = 0; t < g.index.length; t += 3) expect(new Set([0, 1, 2].map((k) => corners[g.index[t + k]!]![2])).size).toBe(1);
    }
  });

  it('sixteen numbers an insect, and those on the ground are marked', () => {
    const grown = homes(params, 0.3);
    const list = [...grown.mid, ...grown.near];
    const packed = packHomes(list);
    for (const a of Object.values(packed)) {
      expect(a).toHaveLength(list.length * 4);
      expect(a.every(Number.isFinite)).toBe(true);
    }
    expect(list.some((h) => h.lie === 1)).toBe(true);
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
      quality: { detail: 'high', particles: 0.1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
      assets: { loadGLTF: () => (loaded++, Promise.resolve({ scene: model, animations: [] })), release: () => loaded-- },
      ground: { height: () => -12.5 },
    } as unknown as EnvironmentContext;
  };
  const frame = (dt: number, daylight: number): EnvFrame =>
    ({ time: 0, dt, presence: 1, game: { daylight, progress: daylight, heat: 0.2 }, music: { active: true, intensity: 0.7, phrase: 0.3 }, levels: { music: 1 } }) as unknown as EnvFrame;
  const insects = (c: EnvironmentComponent): Mesh[] => c.object.children.filter((o) => o.name.startsWith('monarchs-')) as Mesh[];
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
    expect(insects(c).length).toBeLessThanOrEqual(4);
    expect(new Set(insects(c).map((m) => m.material)).size).toBe(1);
    const grown = homes(params, share('high', 0.1, params.density));
    let bytes = 0;
    for (const m of insects(c)) {
      const g = m.geometry as InstancedBufferGeometry;
      expect(Object.keys(g.attributes).length).toBeLessThanOrEqual(8);
      expect(g.instanceCount).toBe(grown[m.name.replace('monarchs-', '') as keyof typeof grown].length);
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
      // They leave their home: nothing may be culled by it.
      expect(m.frustumCulled).toBe(false);
    }
    expect(bytes).toBeLessThan(1_000_000);
    // With the depth of the firs and the light on the photograph.
    let draws = 0;
    c.object.traverse((o) => (draws += o instanceof Mesh ? 1 : 0));
    expect(draws).toBeLessThanOrEqual(6);
    c.dispose();
  });

  it('draws those in front first, so that what they hide need not be painted', async () => {
    const c = await monarchSwarm.create(context(), params);
    const order = Object.fromEntries(insects(c).map((m) => [m.name.replace('monarchs-', ''), m.renderOrder]));
    expect(order.fine!).toBeLessThan(order.near!);
    expect(order.near!).toBeLessThan(order.mid!);
    expect(order.mid!).toBeLessThan(order.far!);
    for (const m of insects(c)) {
      const home = (m.geometry as InstancedBufferGeometry).getAttribute('bugHome');
      const away = (i: number): number => Math.hypot(home.getX(i) - EYE.x, home.getY(i) - EYE.y, home.getZ(i) - EYE.z);
      for (let i = 1; i < home.count; i++) expect(away(i)).toBeGreaterThanOrEqual(away(i - 1) - 1e-3);
    }
    c.dispose();
  });

  it('lives through a run with clears, landings and call-ins, and leaves nothing behind', async () => {
    const c = await monarchSwarm.create(context(), params);
    let freed = 0;
    const all: Mesh[] = [];
    c.object.traverse((o) => {
      if (o instanceof Mesh) all.push(o);
    });
    for (const m of all) m.geometry.addEventListener('dispose', () => freed++);
    for (let k = 0; k < 400; k++) {
      c.update?.(frame(1 / 30, Math.min(1, k / 300)));
      if (k % 40 === 5) c.onGameEvent?.({ kind: 'lock', column: k % 10 } as never);
      if (k % 90 === 20) c.onGameEvent?.({ kind: 'clear', lines: 1 + ((k / 90) | 0) } as never);
      if (k % 150 === 70) c.onCall?.({ action: 'burst', params: { lines: 2 }, trigger: 'ambient', strength: 1, time: 0 });
      if (k === 200) c.onCall?.({ action: 'pass', params: {}, trigger: 'progress>=0.72', strength: 1, time: 0 });
    }
    // A stopped clock and a missing number do no harm.
    c.update?.(frame(0, 1));
    for (const target of ['brightness', 'glow', 'glints', 'breath', 'bask', 'flight', 'wind']) expect(Number.isFinite(c.reactive?.[target]?.value)).toBe(true);
    c.setPresence?.(0);
    expect(c.object.visible).toBe(false);
    c.setPresence?.(0.5);
    expect(c.object.visible).toBe(true);
    c.dispose();
    expect(freed).toBe(all.length);
  });

  it('gives the model back even when it cannot be read', async () => {
    const broken = context();
    (broken.assets as unknown as { loadGLTF: () => Promise<unknown> }).loadGLTF = () => (loaded++, Promise.resolve({ scene: null, animations: [] }));
    await expect(monarchSwarm.create(broken, params)).rejects.toThrow();
    expect(loaded).toBe(0);
  });
});
