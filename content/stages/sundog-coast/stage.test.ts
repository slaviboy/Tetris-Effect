import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Sprite, type Object3D } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo, type StageGameEvent } from '@prismfall/sdk';
import { dust } from './dust';
import { unfoldingTime } from './director';
import { display } from './glints';
import { ice } from './ice';
import living from './living.json';
import { BREATH_TIME } from './motion';
import { ARCS } from './optics';
import { puffs } from './puffs';
import { release, sundog, type Sundog } from './shared';
import { sky } from './sky';
import { smoke } from './smoke';
import { spindrift } from './spindrift';
import stage from './stage.json';
import { whale } from './whale';

const FACTORIES = new Map(([sky, ice, display, dust, smoke, spindrift, puffs, whale] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type Layer = { id: string; type: string; params: Record<string, unknown> };
const ALL = stage.environment.layers as unknown as Layer[];
/** This world's own; the animals and the tall ice are the engine's models (animals.test.ts). */
const LAYERS = ALL.filter((l) => l.type !== 'model');
const QUAD = { kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false } as const;

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly s: Sundog;
  run(seconds: number, game?: Record<string, number>): void;
  all(event: Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0]): void;
  dispose(): void;
}

/** The world's layers built together, in the manifest's order, as the game builds them. */
async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  let height: ((x: number, z: number) => number) | null = null;
  // Something long with a back and a belly, in place of the whale's file.
  const model = new Group();
  model.add(new Mesh(new BoxGeometry(28, 5, 5, 40, 6, 6), new MeshStandardMaterial()));
  let loaded = 0;
  const ctx = {
    stageId: 'sundog-coast',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    assets: { url: (p: string) => p, json: () => null, loadGLTF: () => (loaded++, Promise.resolve({ scene: model, animations: [] })), release: () => loaded-- },
    ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (fn: typeof height) => (height = fn), surface: () => -14, setWaterLevel: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of LAYERS) {
    const c = FACTORIES.get(l.type)!;
    layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const s = sundog(ctx);
  let time = 50;
  return {
    layers,
    s,
    run(seconds, game = {}) {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = { time, dt: 1 / 30, presence: 1, game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game } } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    dispose() {
      release(ctx, s);
      for (const l of layers.values()) l.dispose();
      expect(height).toBeNull();
      expect(loaded).toBe(0);
      expect(s.users).toBe(0);
    },
  };
}

/** What is drawn just now: every visible mesh and cloud of dots. */
function drawn(b: Built): (Mesh | Sprite)[] {
  const out: (Mesh | Sprite)[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (o instanceof Mesh || o instanceof Sprite) out.push(o);
    o.children.forEach(visit);
  };
  for (const l of b.layers.values()) visit(l.object);
  return out;
}
const dots = (b: Built): number => drawn(b).reduce((n, o) => n + (o instanceof Sprite ? o.count : 0), 0);
/** Bytes of vertex data: four buffers of four numbers for a dot, and the meshes. */
function bytes(b: Built): number {
  let sum = 0;
  const met = new Set<unknown>();
  for (const o of drawn(b)) {
    if (o instanceof Sprite) sum += o.count * 64;
    else if (!met.has(o.geometry)) {
      met.add(o.geometry);
      for (const a of Object.values(o.geometry.attributes)) sum += a.array.byteLength;
      sum += o.geometry.index?.array.byteLength ?? 0;
    }
  }
  return sum;
}

describe('Sundog Coast, built', () => {
  let high: Built;
  const whaleThere = (): boolean => high.layers.get('whale')!.object.visible;
  const breathe = (params: Record<string, unknown> = {}): void => high.layers.get('whale')!.onCall?.({ action: 'burst', params, trigger: 'ambient', strength: 1, time: 0 });
  beforeAll(async () => {
    high = await build();
  }, 60_000);
  afterAll(() => high.dispose());

  it('has all its layers, the light first and the ground second', () => {
    expect([...high.layers.keys()]).toEqual(['sky', 'ice', 'display', 'dust', 'sea-smoke', 'spindrift', 'powder', 'whale']);
  });

  it('keeps to its share of the machine at High, with the whale there and every star out', () => {
    high.run(0.2);
    breathe();
    high.run(0.2);
    expect(whaleThere()).toBe(true);
    expect(drawn(high).length).toBeLessThanOrEqual(12);
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(130_000);
    expect(bytes(high)).toBeLessThan(30e6);
    high.run(BREATH_TIME + 6);
  });

  it('moves the light from the moon to the sun, puts out the stars and brings an arc at each stage', () => {
    const { u, director } = high.s;
    const stars = (): boolean => drawn(high).some((o) => o.name === 'sundog:stars:particles');
    high.run(1, { daylight: 0 });
    const moon = u.sun.value.x;
    expect(stars()).toBe(true);
    for (const a of ['circle', 'cza', 'lateral', 'halo46'] as const) expect(director.arcs[a].steady).toBe(0);
    high.run(25, { daylight: 1, progress: 0.99 });
    expect(u.sun.value.x).toBeGreaterThan(moon + 1);
    expect(u.sun.value.x).toBeLessThan(6);
    expect(stars()).toBe(false);
    for (const a of ARCS) expect(director.arcs[a].steady).toBeGreaterThan(0.3);
    high.run(25, { daylight: 0 });
    expect(stars()).toBe(true);
  });

  it('answers a QUAD with the whole display, slowly, and is itself again half a minute later', () => {
    const { director, arcValues } = high.s;
    high.run(20, { progress: 0.1 });
    const before = arcValues.map((v) => v.x + v.y * v.z);
    high.all(QUAD);
    high.run(1, { progress: 0.1 });
    expect(director.complete).toBeLessThan(0.05);
    high.run(unfoldingTime(4), { progress: 0.1 });
    expect(director.complete).toBeGreaterThan(0.9);
    // Under it all: the shaders have been told.
    for (const [i, v] of arcValues.entries()) expect(v.x + v.y * v.z).toBeGreaterThan(before[i]! + 1);
    high.run(30, { progress: 0.1 });
    expect(director.complete).toBe(0);
  });

  it('sends one light out under the ice for a landing, from under the piece, and a puff of powder beside the board', () => {
    const { values } = high.s.strikes;
    const lit = (): number => values.filter((v) => v.z > frameUniforms.time.value - 0.02).length;
    const land = (kind: 'hardDrop' | 'lock', column: number, rows = 0): void => high.all({ kind, column, rows, piece: 'T' } as unknown as StageGameEvent);
    high.run(1);
    expect(lit()).toBe(0);
    // A drop and the lock that ends it are one landing.
    land('hardDrop', 2, 12);
    land('lock', 2);
    expect(lit()).toBe(1);
    const first = values.reduce((a, b) => (b.z > a.z ? b : a));
    expect(first.x).toBe(-3);
    expect(first.w).toBeGreaterThan(0.9);
    // One that is only set down is one as well, a gentler one.
    high.run(1);
    land('lock', 8);
    expect(lit()).toBe(1);
    const second = values.reduce((a, b) => (b.z > a.z ? b : a));
    expect(second.x).toBe(3);
    expect(second.w).toBeLessThan(first.w);
    expect(second.w).toBeGreaterThan(0.3);
  });

  it('keeps the middle quiet through a run and lets it shine in the menus', () => {
    const { rest } = high.s.u;
    high.run(5, { daylight: 1, progress: 0 });
    expect(rest.value).toBe(1);
    // The run begins: before the light has gone, the middle is quiet.
    high.run(1, { daylight: 0.9 });
    expect(rest.value).toBe(0);
    high.run(10, { daylight: 1, progress: 0.95, stackHeight: 0.4 });
    expect(rest.value).toBe(0);
  });

  it('hides the whale’s far side: a black body, and its light on top of it', () => {
    breathe();
    high.run(0.2);
    const [body, skin] = ['sundog:whale', 'sundog:whale:skin'].map((name) => drawn(high).find((o) => o.name === name) as Mesh);
    expect(body!.geometry).toBe(skin!.geometry);
    // The light comes before the dots that stand on it and the breath in front of it.
    expect(skin!.renderOrder).toBeLessThan(drawn(high).find((o) => o.name === 'sundog:whale:particles')!.renderOrder);
    expect((skin!.material as { transparent: boolean }).transparent).toBe(true);
    expect((body!.material as { transparent: boolean }).transparent).toBe(false);
    high.run(BREATH_TIME + 8);
    expect(whaleThere()).toBe(false);
  });

  it('has every value that the music, the run and the track’s sections move', () => {
    const targets = (id: string): string[] => Object.keys(high.layers.get(id)?.reactive ?? {});
    const wanted: { layer: string; target: string }[] = [...living.music, ...stage.reactivity.bindings, ...stage.sectionStates.states];
    for (const e of living.events as { layer: string; action: string; params?: { target?: string } }[]) if (e.action === 'pulse' && high.layers.has(e.layer)) wanted.push({ layer: e.layer, target: e.params!.target! });
    expect(wanted.length).toBeGreaterThan(25);
    for (const { layer, target } of wanted) expect(targets(layer), `${layer}.${target}`).toContain(target);
    for (const name of Object.keys(living.classes)) expect(targets(name.split('.')[0]!), name).toContain(name.split('.')[1]);
  });

  it('lets one whale breathe at a time, for as long as its breath hangs, in one lead and then in the other', () => {
    expect(whaleThere()).toBe(false);
    breathe({ wait: 2 });
    high.run(1.5);
    expect(whaleThere()).toBe(false);
    high.run(1);
    expect(whaleThere()).toBe(true);
    breathe();
    high.run(20);
    expect(whaleThere()).toBe(false);
  });

  it('sends the whale half as often when world events are calm, and never when they are off', () => {
    const visits = (events: number): number => {
      frameUniforms.worldEvents.value = events;
      let n = 0;
      for (let i = 0; i < 4; i++) {
        breathe();
        high.run(0.2);
        if (whaleThere()) n++;
        high.run(20);
      }
      frameUniforms.worldEvents.value = 1;
      return n;
    };
    expect(visits(0.5)).toBe(2);
    expect(visits(0)).toBe(0);
  });

  it('keeps every number it moves a number', () => {
    for (const [id, l] of high.layers) for (const [name, u] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((u as { value: number }).value), `${id}.${name}`).toBe(true);
    for (const v of high.s.arcValues) expect([v.x, v.y, v.z].every(Number.isFinite)).toBe(true);
  });
});

describe('Sundog Coast at other qualities', () => {
  it('holds its budget at Ultra and asks for much less at Low', async () => {
    const ultra = await build({ detail: 'ultra' });
    ultra.run(0.1);
    expect(dots(ultra)).toBeLessThanOrEqual(160_000 * 1.4);
    expect(bytes(ultra)).toBeLessThan(30e6);
    ultra.dispose();
    const low = await build({ detail: 'low' });
    low.run(0.1);
    expect(dots(low)).toBeLessThan(160_000 * 0.4);
    expect(dots(low)).toBeGreaterThan(30_000);
    low.dispose();
  }, 60_000);

  it('blows, drifts and breathes at a third of the pace under reduced motion', async () => {
    const [full, calm] = [await build({ detail: 'low' }), await build({ detail: 'low', reducedMotion: true })];
    for (const b of [full, calm]) b.run(3);
    expect(calm.s.u.drift.value / full.s.u.drift.value).toBeCloseTo(1 / 3, 5);
    const breathing = (b: Built): number => {
      b.layers.get('whale')!.onCall?.({ action: 'burst', params: {}, trigger: 'ambient', strength: 1, time: 0 });
      let t = 0;
      do {
        b.run(0.5);
        t += 0.5;
      } while (b.layers.get('whale')!.object.visible && t < 90);
      return t;
    };
    expect(breathing(calm) / breathing(full)).toBeGreaterThan(2.7);
    full.dispose();
    calm.dispose();
  }, 60_000);
});

describe('its manifest', () => {
  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['sundog-coast', 'Sundog Coast', 16]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#4fb4ff');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
    expect([stage.music.bpm, stage.music.beatsPerBar]).toEqual([142, 3]);
  });

  it('writes no parameter that its layer does not know', () => {
    /** Every key of `given` must have come through the schema. */
    const known = (given: unknown, parsed: unknown, path: string): void => {
      if (given === null || typeof given !== 'object') return;
      for (const [k, v] of Object.entries(given)) {
        expect(parsed !== null && typeof parsed === 'object' && k in parsed, `${path}.${k}`).toBe(true);
        known(v, (parsed as Record<string, unknown>)[k], `${path}.${k}`);
      }
    };
    for (const l of LAYERS) known(l.params, FACTORIES.get(l.type)!.schema.parse(l.params), l.id);
  });

  it('hears the music through the drives only, and the beat on nothing but the glints on the snow', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.events.length).toBeGreaterThanOrEqual(4);
    // Four to nine of them by the music or by themselves; the clears' own come on top.
    expect(living.events.filter((e) => !e.on.startsWith('clear')).length).toBeLessThanOrEqual(9);
    expect(living.description.length).toBeGreaterThan(40);
    const onBeat = living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive));
    expect(onBeat.map((r) => r.layer)).toEqual(['dust']);
    for (const r of [...living.music, ...living.events]) if (r.layer !== '*') expect(ALL.some((l) => l.id === r.layer), r.layer).toBe(true);
  });

  it('lets the whale be a rare guest', () => {
    const visits = living.events.filter((e) => e.layer === 'whale' && e.on === 'ambient');
    expect(visits.length).toBe(1);
    expect((visits[0] as { every: number[] }).every[0]).toBeGreaterThanOrEqual(60);
  });
});

describe('Sundog Coast with a solid whale', () => {
  it('shows a skin that carries its own light, and only drops as dots', async () => {
    const [solid, dotted] = [await build({ objects: 'solid' }), await build()];
    const breath = (b: Built): number => {
      b.layers.get('whale')!.onCall?.({ action: 'burst', params: {}, trigger: 'ambient', strength: 1, time: 0 });
      b.run(1);
      expect(b.layers.get('whale')!.object.visible).toBe(true);
      const names = drawn(b).map((o) => o.name);
      expect(names).toEqual(expect.arrayContaining(['sundog:whale', 'sundog:whale:skin', 'sundog:whale:particles']));
      return (drawn(b).find((o) => o.name === 'sundog:whale:particles') as Sprite).count;
    };
    const [drops, all] = [breath(solid), breath(dotted)];
    expect(drops).toBeGreaterThan(500);
    expect(drops).toBeLessThan(all * 0.7);
    solid.dispose();
    dotted.dispose();
  }, 60_000);
});
