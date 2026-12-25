import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Sprite, type Object3D } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import assets from './assets.json';
import { PHOTO_AT, TREES } from './grove';
import living from './living.json';
import { groveMist } from './mist';
import stage from './stage.json';
import { monarchSwarm, towards } from './swarm';

type Layer = (typeof stage.environment.layers)[number];
const layer = (id: string): Layer => stage.environment.layers.find((l) => l.id === id) as Layer;
const params = (id: string): Record<string, unknown> => layer(id).params as unknown as Record<string, unknown>;

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([monarchSwarm, groveMist] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  run(seconds: number, game?: Record<string, number>): void;
  dispose(): void;
}
async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  let time = 50;
  const ctx = {
    stageId: 'monarch-grove',
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    assets: {
      loadGLTF: () => {
        const scene = new Group();
        scene.add(new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial()));
        return Promise.resolve({ scene, animations: [] });
      },
      release: () => undefined,
    },
    ground: { height: () => 0 },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of stage.environment.layers) {
    const c = FACTORIES.get(l.type);
    if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  return {
    layers,
    run(seconds, game = {}) {
      for (let i = 0; i < Math.round(seconds * 30); i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = { time, dt: 1 / 30, presence: 1, levels: { music: 1 }, music: { active: true, intensity: 0.5, phrase: (time / 7.83) % 1 }, game: { progress: 0, heat: 0, daylight: 0, ...game } } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
      }
    },
    dispose() {
      for (const l of layers.values()) l.dispose();
    },
  };
}
const drawn = (b: Built): (Mesh | Sprite)[] => {
  const out: (Mesh | Sprite)[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (o instanceof Mesh || o instanceof Sprite) out.push(o);
    o.children.forEach(visit);
  };
  for (const l of b.layers.values()) visit(l.object);
  return out;
};
const kept = { motion: frameUniforms.waveMotion.value, flash: frameUniforms.flashLimit.value, time: frameUniforms.time.value };
afterEach(() => {
  frameUniforms.waveMotion.value = kept.motion;
  frameUniforms.flashLimit.value = kept.flash;
});

describe('Monarch Grove, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
  });
  afterAll(() => {
    high.dispose();
    frameUniforms.time.value = kept.time;
  });

  it('has the photograph first, then what stands in it, and the insects before what adds light in the air', () => {
    const order = stage.environment.layers.map((l) => l.id);
    expect(order).toEqual(['sky', 'rays-left', 'rays-right', 'mist', 'monarchs', 'motes']);
    expect([...high.layers.keys()]).toEqual(['mist', 'monarchs']);
  });

  it('keeps to its share of the machine at High', () => {
    high.run(0.2);
    // Four of insects, one for the depth of the firs and one of mist; the light on the photograph only when there is some.
    expect(drawn(high)).toHaveLength(6);
    high.run(0.2, { daylight: 0.4 });
    expect(drawn(high)).toHaveLength(7);
    let bytes = 0;
    for (const o of drawn(high)) if (o instanceof Mesh) bytes += Object.values(o.geometry.attributes).reduce((sum, a) => sum + a.array.byteLength, o.geometry.index?.array.byteLength ?? 0);
    expect(bytes).toBeLessThan(3e6);
  });

  it('has everything that is asked of a layer: bindings, states, music and calls', () => {
    const targets = (id: string): string[] | null => {
      const built = high.layers.get(id);
      return built ? Object.keys(built.reactive ?? {}) : null;
    };
    const ids = new Set(stage.environment.layers.map((l) => l.id));
    const ask = (id: string, target: string, by: string): void => {
      expect(ids, by).toContain(id);
      const has = targets(id);
      if (has) expect(has, `${by}: ${id}.${target}`).toContain(target);
    };
    for (const l of stage.environment.layers) for (const b of (l.bind ?? []) as { target: string }[]) ask(l.id, b.target, 'bind');
    for (const s of stage.sectionStates.states) ask(s.layer, s.target, 'section');
    for (const m of living.music) ask(m.layer, m.target, 'music');
    for (const e of [...living.events, ...stage.events] as { layer: string; action: string; params: Record<string, unknown> }[]) {
      expect(ids).toContain(e.layer);
      if (e.action === 'pulse') ask(e.layer, e.params['target'] as string, 'pulse');
    }
    for (const key of Object.keys(living.classes)) expect(ids, key).toContain(key.split('.')[0]);
  });

  it('answers a call with a lift, and the late one with the great flight', async () => {
    const b = await build({ particles: 0.05 });
    frameUniforms.waveMotion.value = 1;
    const swarm = b.layers.get('monarchs')!;
    b.run(1, { daylight: 1, progress: 0.7 });
    for (const action of ['burst', 'pass', 'wave'] as const) expect(() => swarm.onCall?.({ action, params: {}, trigger: 'test', strength: 1, time: 0 })).not.toThrow();
    b.run(1, { daylight: 1, progress: 0.7 });
    b.dispose();
  });

  it('is lighter on a smaller machine', async () => {
    const low = await build({ detail: 'low' });
    const insects = (b: Built): number => drawn(b).reduce((sum, o) => sum + (o instanceof Mesh && o.name.startsWith('monarchs-') ? (o.geometry as unknown as { instanceCount: number }).instanceCount : 0), 0);
    expect(insects(low) / insects(high)).toBeLessThan(0.45);
    expect(insects(low)).toBeGreaterThan(4_000);
    low.dispose();
  });
});

describe('the photograph', () => {
  it('is turned so that its own firs stand where the grove has them', () => {
    const pano = params('sky')['panorama'] as { offset: number; elevation: [number, number]; detail: { uRange: [number, number] } };
    expect(pano.offset).toBe(PHOTO_AT);
    // The sharp part of it covers all that a wide screen shows, and more than any swing of the camera.
    expect((PHOTO_AT - pano.detail.uRange[0]) * 360).toBeGreaterThan(50);
    expect((pano.detail.uRange[1] - PHOTO_AT) * 360).toBeGreaterThan(50);
    expect(pano.elevation[0]).toBeLessThan(-26);
    expect(pano.elevation[1]).toBeGreaterThan(24);
  });

  it('has its sun where the light on the wings and the shafts come from', () => {
    const sun = towards(...monarchSwarm.schema.parse(params('monarchs')).light.sunAt);
    for (const id of ['rays-left', 'rays-right']) (params(id)['sun'] as number[]).forEach((v, i) => expect(v).toBeCloseTo(sun[i]!, 2));
  });
});

describe('the world', () => {
  it('is night by itself: what the sun lights waits for it, and the moon lights the wood', () => {
    const bound = (id: string): string[] => ((layer(id).bind ?? []) as { feature: string; target: string; amount: number }[]).map((b) => `${b.feature} ${b.target} ${Math.sign(b.amount)}`);
    expect(bound('rays-left')).toEqual(['game.night intensity -1']);
    expect(bound('rays-right')).toEqual(['game.night intensity -1']);
    expect(bound('sky')).toEqual(['game.night exposure 1']);
  });

  it('keeps the blocks tangerine: orange, and never red', () => {
    const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number];
    for (const c of Object.values(stage.blocks.palette)) {
      const [r, g, b] = rgb(c);
      expect(r).toBeGreaterThan(g * 1.4);
      expect(g).toBeGreaterThan(r * 0.55);
      expect(g).toBeGreaterThan(b * 2);
    }
    // What the renderer puts behind the board is cool.
    for (const c of [stage.fog.color, stage.backdrop.top, stage.backdrop.bottom, stage.backdrop.glow]) {
      const [r, g, b] = rgb(c);
      expect(Math.max(g, b)).toBeGreaterThan(r);
    }
  });

  it('has something new to the end of a run', () => {
    // The last tree wakes when the light is nearly whole, and later the great flight comes once by itself.
    expect(Math.max(...TREES.map((t) => t.dawn))).toBeGreaterThan(0.8);
    expect(stage.events.some((e) => e.on === 'progress>=0.72' && e.action === 'pass')).toBe(true);
  });

  it('answers the music on several time scales, and never the beat with light', () => {
    const roles = new Set(living.music.map((m) => m.role));
    for (const role of ['large', 'mid', 'fine', 'section']) expect(roles).toContain(role);
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    // What follows an accent is a few edges that catch the light, nothing global.
    for (const m of living.music) if (['beat', 'accent', 'downbeat'].includes(m.drive)) expect(m.target).toBe('glints');
  });

  it('names every file it is made of', () => {
    const files = assets.files.map((f) => f.path);
    for (const f of ['stage.ts', 'anatomy.ts', 'grove.ts', 'motion.ts', 'light.ts', 'director.ts', 'swarm.ts', 'wood.ts', 'mist.ts', 'music/main.ts']) expect(files).toContain(f);
    const pano = params('sky')['panorama'] as { src: string; detail: { src: string } };
    for (const f of [pano.src, pano.detail.src, stage.thumbnail]) expect(files).toContain(f);
    expect(new Set(files).size).toBe(files.length);
  });
});

describe('Monarch Grove with solid butterflies', () => {
  it('draws the same insects in as many draw calls, without the fine dots on their wings', async () => {
    const [solid, dotted] = [await build({ objects: 'solid' }), await build()];
    for (const b of [solid, dotted]) b.run(1);
    const wings = (b: Built): Mesh[] => drawn(b).filter((o): o is Mesh => o instanceof Mesh && o.name.startsWith('monarchs-'));
    expect(wings(solid).map((m) => m.name)).toEqual(wings(dotted).map((m) => m.name));
    for (const m of wings(solid)) expect((m.material as { name: string }).name).toBe('monarchs');
    for (const m of wings(dotted)) expect((m.material as { name: string }).name).toBe('monarchs:particles');
    expect(drawn(solid)).toHaveLength(drawn(dotted).length);
    solid.dispose();
    dotted.dispose();
  }, 60_000);
});
