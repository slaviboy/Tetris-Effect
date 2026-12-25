import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Scene, Sprite, Vector3, type Object3D } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import slots from './slots.json';
import { horizonDisc } from './disc';
import { horizonDust } from './dust';
import composition from './music/main';
import { horizonRocks } from './rocks';
import { horizonSky } from './sky';
import { horizonStar } from './star';
import { DEG } from './view';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([horizonSky, horizonDisc, horizonStar, horizonRocks, horizonDust] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Call = Parameters<NonNullable<EnvironmentComponent['onCall']>>[0];
const LAYERS = stage.environment.layers as unknown as { id: string; type: string; params: Record<string, unknown> }[];

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly files: { held: number };
  run(seconds: number, game?: Record<string, number>, each?: () => void): void;
  all(event: GameEvent): void;
  call(layer: string, action: string, params?: Record<string, unknown>, strength?: number): void;
  dispose(): void;
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  const files = { held: 0 };
  // Something round in place of the scans.
  const scene = new Group();
  scene.add(new Mesh(new IcosahedronGeometry(0.4, 3), new MeshStandardMaterial()));
  const ctx = {
    stageId: 'event-horizon',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    assets: { url: (p: string) => p, json: () => null, loadGLTF: () => (files.held++, Promise.resolve({ scene, animations: [] })), release: () => files.held-- },
    ground: { height: () => -20, provide: () => undefined, surface: () => -20, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of LAYERS) {
    const c = FACTORIES.get(l.type)!;
    layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  let time = 40;
  return {
    layers,
    files,
    run(seconds, game = {}, each) {
      for (let i = 0; i < Math.round(seconds * 30); i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          levels: { animation: 1, events: 1 },
          music: { active: true, intensity: 0.5, calm: 0, motion: 0 },
          game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0.02, heat: 0, clearWave: 0, stackHeight: 0.2, pieceX: 0, daylight: 0, ...game },
        } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
        each?.();
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    call(layer, action, params = {}, strength = 1) {
      layers.get(layer)!.onCall?.({ action, params, strength } as unknown as Call);
    },
    dispose() {
      for (const l of [...layers.values()].reverse()) l.dispose();
      expect(files.held).toBe(0);
    },
  };
}

const drawn = (b: Built, layer?: string): (Mesh | Sprite)[] => {
  const out: (Mesh | Sprite)[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (o instanceof Mesh || o instanceof Sprite) out.push(o);
    o.children.forEach(visit);
  };
  for (const [id, l] of b.layers) if (!layer || layer === id) visit(l.object);
  return out;
};
const dots = (b: Built): number => {
  let n = 0;
  for (const l of b.layers.values()) l.object.traverse((o) => (n += o instanceof Sprite ? o.count : 0));
  return n;
};
const clear = (lines: number, perfectClear = false): GameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear, combo: 0, backToBack: false }) as GameEvent;
const lock = (column: number): GameEvent => ({ kind: 'lock', column }) as unknown as GameEvent;
/** Where the rocks stand. */
const rocksOf = (b: Built): Vector3[] => {
  const out: Vector3[] = [];
  const m = new Matrix4();
  b.layers.get('rocks')!.object.traverse((o) => {
    if (!(o instanceof InstancedMesh)) return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      out.push(new Vector3().setFromMatrixPosition(m));
    }
  });
  return out;
};

beforeEach(() => {
  frameUniforms.worldEvents.value = 1;
  frameUniforms.flashLimit.value = 1;
});

describe('Event Horizon, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
  }, 60_000);
  afterAll(() => high.dispose());

  it('has all its layers and keeps to its share of the machine', () => {
    expect([...high.layers.keys()]).toEqual(['sky', 'disc', 'star', 'comet', 'rocks', 'dust']);
    expect(high.files.held).toBe(2);
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(140_000);
    // In the first seconds everything is drawn once, so that every shader is ready before it is needed.
    high.run(0.2);
    expect(drawn(high).length).toBeLessThanOrEqual(12);
    expect(drawn(high, 'star')).toHaveLength(1);
  });

  it('draws nothing of a star, a comet or a clump while there is none', () => {
    high.run(4);
    expect(drawn(high, 'star')).toEqual([]);
    expect(drawn(high, 'comet')).toEqual([]);
    expect(drawn(high, 'disc').map((o) => o.name)).toEqual(['disc:particles', 'photon-ring:particles']);
  });

  it('answers a landing with a clump of gas that is gone a few seconds later', () => {
    high.all(lock(2));
    high.run(0.1);
    expect(drawn(high, 'disc').map((o) => o.name)).toContain('clumps:particles');
    high.run(5);
    expect(drawn(high, 'disc').map((o) => o.name)).toContain('clumps:particles');
    high.run(1);
    expect(drawn(high, 'disc').map((o) => o.name)).not.toContain('clumps:particles');
  });

  it('sends a star at a QUAD and at a perfect clear, and at nothing less', () => {
    for (const lines of [1, 2, 3]) high.all(clear(lines));
    high.run(0.5);
    expect(drawn(high, 'star')).toEqual([]);
    high.all(clear(4));
    let there = 0;
    high.run(20, {}, () => (there += drawn(high, 'star').length / 30));
    // It falls for about five seconds, and what is left of it is in the disc some eight later.
    expect(there).toBeGreaterThan(11);
    expect(there).toBeLessThan(15);
    high.all(clear(1, true));
    high.run(0.1);
    expect(drawn(high, 'star')).toHaveLength(1);
    high.run(16);
  });

  it('lets a comet by when an event calls it, and never by itself', () => {
    high.run(5);
    expect(drawn(high, 'comet')).toEqual([]);
    high.call('comet', 'pass');
    high.run(1);
    expect(drawn(high, 'comet')).toHaveLength(1);
    high.run(40);
    expect(drawn(high, 'comet')).toEqual([]);
    for (const e of [...stage.events, ...living.events].filter((e) => e.layer === 'comet')) expect(e.action).toBe('pass');
  });

  it('stays quiet when the player has turned world events off', () => {
    frameUniforms.worldEvents.value = 0;
    high.all(clear(4));
    high.call('comet', 'pass');
    high.run(1);
    expect(drawn(high, 'star')).toEqual([]);
    expect(drawn(high, 'comet')).toEqual([]);
  });

  it('keeps the two largest rocks for later in the run, and moves none of them by jumps', () => {
    high.run(60, { daylight: 0 });
    let last = rocksOf(high);
    expect(last).toHaveLength(8);
    const far = (v: Vector3): number => Math.abs(v.x) / 125;
    // Seen from the board's side: two wait far outside.
    expect(last.filter((v) => far(v) > 1.1 || Math.abs(v.y) / 125 > 0.9).length).toBeGreaterThanOrEqual(2);
    high.run(60, { daylight: 1 }, () => {
      const now = rocksOf(high);
      now.forEach((v, i) => expect(v.distanceTo(last[i]!), `rock ${i}`).toBeLessThan(0.35));
      last = now;
    });
    for (const v of last) expect(v.z).toBeLessThan(-70);
  });

  it('keeps every number it moves a number, and has every one the music and the run ask for', () => {
    for (const lines of [1, 4]) high.all(clear(lines));
    high.run(3, { progress: 0.7, daylight: 0.8, danger: 0.4, heat: 0.9 });
    for (const [id, l] of high.layers) for (const [name, x] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((x as { value: number }).value), `${id}.${name}`).toBe(true);
    const has = (layer: string, target: string): void => expect(Object.keys(high.layers.get(layer)!.reactive ?? {}), `${layer}.${target}`).toContain(target);
    for (const r of [...living.music, ...stage.reactivity.bindings, ...stage.sectionStates.states]) has(r.layer, r.target);
    for (const e of living.events) if ('target' in e.params) has(e.layer, e.params.target as string);
    for (const name of Object.keys(living.classes)) has(...(name.split('.') as [string, string]));
  });

  it('shows nothing between worlds', () => {
    high.all(clear(4));
    high.all(lock(7));
    for (const l of high.layers.values()) l.setPresence?.(0);
    high.run(0.1);
    expect(drawn(high)).toEqual([]);
    for (const l of high.layers.values()) l.setPresence?.(1);
    high.run(0.1);
    expect(drawn(high).length).toBeGreaterThanOrEqual(8);
  });
});

describe('Event Horizon at other qualities', () => {
  it('asks for much less at Low, and for no more than twice at Ultra', async () => {
    const low = await build({ detail: 'low' });
    expect(dots(low)).toBeLessThan(80_000);
    expect(dots(low)).toBeGreaterThan(40_000);
    low.dispose();
    const ultra = await build({ detail: 'ultra', particles: 1.5 });
    expect(dots(ultra)).toBeLessThan(340_000);
    expect(drawn(ultra).length).toBeLessThanOrEqual(12);
    ultra.dispose();
  }, 60_000);

  it('takes everything slower under reduced motion, and still sends its star', async () => {
    const calm = await build({ detail: 'low', reducedMotion: true });
    calm.run(4);
    const before = rocksOf(calm);
    calm.run(10);
    const moved = rocksOf(calm).map((v, i) => v.distanceTo(before[i]!));
    expect(Math.max(...moved)).toBeLessThan(8);
    calm.all(clear(4));
    let there = 0;
    calm.run(30, {}, () => (there += drawn(calm, 'star').length / 30));
    expect(there).toBeGreaterThan(18);
    calm.dispose();
  }, 60_000);
});

describe('its manifest', () => {
  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['event-horizon', 'Event Horizon', 32]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#7f62ff');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('names sections its track has', () => {
    const known = new Set<string>(composition.sections.flatMap((s) => [s.name, s.kind]));
    for (const state of stage.sectionStates.states) for (const name of state.section) expect(known.has(name), name).toBe(true);
  });

  it('hears the music through its slow drives, never the beat', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(12);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive))).toEqual([]);
    for (const e of [...living.events, ...stage.events]) expect(LAYERS.some((l) => l.id === e.layer), e.layer).toBe(true);
    // Something falls in by itself now and then.
    expect(living.events.filter((e) => e.on === 'ambient').length).toBeGreaterThanOrEqual(2);
  });
});

describe('the list of models', () => {
  it('says what each is, what to look for and how to find it', () => {
    expect(slots.map((s) => s.layer.id)).toEqual(['probe', 'astronaut', 'station', 'cracked-asteroid']);
    for (const s of slots) {
      const { id, type, params } = s.layer;
      expect(s.what.length, id).toBeGreaterThan(40);
      expect(s.lookFor.length, id).toBeGreaterThan(40);
      expect(s.search.length, id).toBeGreaterThan(0);
      expect(LAYERS.some((l) => l.id === id)).toBe(false);
      expect(type).toBe('model');
      expect(params.src).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      expect([params.render, params.particles.style, params.particles.blend]).toEqual(['particles', 'glow', 'additive']);
      // The disc is drawn before them: only a filled body hides it.
      expect(params.particles.occlude).toEqual({ fill: 1, color: '#000000' });
      for (const e of s.events) expect(e.layer).toBe(id);
    }
  });

  it('leaves room for their dots', () => {
    const wanted = slots.reduce((sum, { layer }) => sum + layer.params.particles.count * layer.params.instances.length, 0);
    const givenUp = 96_000 - (slots[2]!.change as Record<string, number>)['disc.count']! + (7500 - (slots[3]!.change as Record<string, number>)['rocks.count']!);
    expect(wanted - givenUp).toBeLessThan(12_000);
  });

  it('keeps them out of the calm middle', () => {
    for (const { layer } of slots) {
      for (const i of layer.params.instances as { position: number[]; pass?: boolean; walk?: { to: number[]; via: number[][] } }[]) {
        if (i.pass) continue;
        for (const [x, y, z] of [i.position, ...(i.walk ? [i.walk.to, ...i.walk.via] : [])] as [number, number, number][]) {
          expect(Math.atan2(Math.hypot(x, y), 30.36 - z) / DEG, layer.id).toBeGreaterThan(24);
        }
      }
    }
  });
});

describe('Event Horizon with solid rocks', () => {
  it('shows the scans alone, in the same places, with no dots on them', async () => {
    const [solid, dotted] = [await build({ objects: 'solid' }), await build()];
    for (const b of [solid, dotted]) b.run(2);
    const [stones, cloud] = [solid, dotted].map((b) => drawn(b, 'rocks'));
    expect(stones!.length).toBeGreaterThan(0);
    expect(stones!.every((o) => o instanceof InstancedMesh)).toBe(true);
    expect(cloud!.some((o) => o instanceof Sprite)).toBe(true);
    const [a, z] = [rocksOf(solid), rocksOf(dotted)];
    expect(a).toHaveLength(z.length);
    a.forEach((p, i) => expect(p.distanceTo(z[i]!)).toBeLessThan(1e-3));
    solid.dispose();
    dotted.dispose();
  }, 60_000);
});
