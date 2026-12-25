import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Sprite, type Object3D, type Vector4 } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import { inkCranes } from './cranes';
import { inkFigures } from './figures';
import living from './living.json';
import { inkMountains } from './mountains';
import { inkPaper } from './paper';
import { inkPlumes } from './plumes';
import { closeSheet, GROUPS, openSheet, WATER, type Sheet } from './sheet';
import stage from './stage.json';
import { inkWater } from './water';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([inkPaper, inkMountains, inkWater, inkPlumes, inkCranes, inkFigures] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Call = Parameters<NonNullable<EnvironmentComponent['onCall']>>[0];
type Layer = { id: string; type: string; params: Record<string, unknown> };
const LAYERS = stage.environment.layers as unknown as Layer[];

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly sheet: Sheet;
  readonly files: { held: number };
  /** The ground and the level of the water, as the layers have told the game. */
  readonly ground: { height: ((x: number, z: number) => number) | null; water: number | null };
  run(seconds: number, game?: Record<string, number>, each?: () => void): void;
  all(event: GameEvent): void;
  call(layer: string, action: string, params?: Record<string, unknown>): void;
  dispose(): void;
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  const files = { held: 0 };
  const ground: Built['ground'] = { height: null, water: null };
  // Something with a body and two wings in place of the models' files.
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry(0.9, 0.2, 0.15, 4, 2, 2), new MeshStandardMaterial()), new Mesh(new BoxGeometry(0.2, 0.02, 1.2, 2, 1, 6), new MeshStandardMaterial()));
  const ctx = {
    stageId: 'ink-and-water',
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    // No picture here: the mountains take a plain point instead.
    assets: { url: () => null, json: () => null, loadGLTF: () => (files.held++, Promise.resolve({ scene, animations: [] })), release: () => files.held-- },
    ground: { height: (x: number, z: number) => ground.height?.(x, z) ?? -200, provide: (fn: Built['ground']['height']) => (ground.height = fn), surface: () => WATER, setWaterLevel: (y: number | null) => (ground.water = y) },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of LAYERS) {
    const c = FACTORIES.get(l.type)!;
    layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const sheet = openSheet(ctx);
  let time = 50;
  return {
    layers,
    sheet,
    files,
    ground,
    run(seconds, game = {}, each) {
      for (let i = 0; i < Math.round(seconds * 30); i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          levels: { music: 1, animation: 1, events: 1 },
          music: { active: true, motion: 0.3, body: 0.3, swell: 0.2 },
          game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0.02, heat: 0, clearWave: 0, stackHeight: 0.2, pieceX: 0, daylight: 0, ...game },
        } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
        each?.();
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    call(layer, action, params = {}) {
      layers.get(layer)!.onCall?.({ action, params } as unknown as Call);
    },
    dispose() {
      closeSheet(ctx, sheet);
      for (const l of [...layers.values()].reverse()) l.dispose();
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
const dots = (b: Built): number => drawn(b).reduce((n, o) => n + (o instanceof Sprite ? o.count : 0), 0);
const names = (b: Built): string[] => drawn(b).map((o) => o.name);
const clear = (lines: number): GameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear: false, combo: 0, backToBack: false }) as unknown as GameEvent;
const DAY = { daylight: 1, progress: 0.95 };
/** How many of the four towers a QUAD leaves are painted. */
const towers = (b: Built): number => b.sheet.groupValues.slice(GROUPS - 4).filter((v) => v.x > 0.99).length;

describe('Ink and Water, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
    high.run(0.2);
  });
  afterAll(() => high.dispose());

  it('has all its layers, gives the models back when their dots are taken, and keeps the four whose pictures it paints with', () => {
    expect([...high.layers.keys()]).toEqual(['paper', 'mountains', 'lake', 'blooms', 'cranes', 'koi', 'boat', 'pine', 'pavilion', 'bamboo', 'dragon']);
    expect(high.files.held).toBe(4);
    expect(high.ground.water).toBe(WATER);
  });

  it('keeps to its share of the machine at High', () => {
    // The stand-in for the models here has two materials: a brushed figure is four draw calls, black and light for each.
    expect(drawn(high).length).toBeLessThanOrEqual(20);
    high.all(clear(4));
    high.call('dragon', 'pass');
    high.run(4, DAY);
    // With the cranes and the dragon in the air and everything painted.
    expect(names(high).some((n) => n.startsWith('ink:cranes'))).toBe(true);
    expect(drawn(high).length).toBeLessThanOrEqual(33);
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(120_000);
    let points = 0;
    for (const o of drawn(high)) if (o instanceof Mesh && !/figure|brushed/.test(o.name)) points += (o.geometry.index?.count ?? 0) / 3;
    expect(points).toBeLessThan(12_000);
  });

  it('is painted before the board and never over it, everything behind before what stands on it', () => {
    const order = new Map(drawn(high).map((o) => [o.name.replace(/:particles$/, ''), o.renderOrder]));
    for (const [name, at] of order) expect(at, name).toBeLessThan(-1);
    const at = (name: string): number => order.get(name)!;
    expect(at('ink:paper')).toBeLessThan(Math.min(...drawn(high).filter((o) => o.name === 'ink:behind').map((o) => o.renderOrder)));
    // Each lot of mountains: black first, then its light, before the next lot.
    const lots = drawn(high).filter((o) => o.name === 'ink:behind' || o.name === 'ink:mountains').sort((a, b) => a.renderOrder - b.renderOrder);
    lots.forEach((o, i) => expect(o.name).toBe(i % 2 === 0 ? 'ink:behind' : 'ink:mountains'));
    expect(at('ink:moss')).toBeGreaterThan(lots[lots.length - 1]!.renderOrder);
    expect(at('ink:cranes')).toBeGreaterThan(at('ink:plumes'));
    // The figures come after the land they stand on and before what drifts in front of it; what swims lies under the lake's own strokes.
    expect(at('ink:behind-figure')).toBeGreaterThan(at('ink:moss'));
    expect(at('ink:brushed')).toBeGreaterThan(at('ink:behind-figure'));
    expect(at('ink:brushed')).toBeLessThan(at('ink:plumes'));
    expect(high.layers.get('koi')!.object.children[0]!.renderOrder).toBeLessThan(drawn(high).find((o) => o.name.startsWith('ink:lake'))!.renderOrder);
  });

  it('is land where the mountains stand, for whatever will be put on them', () => {
    expect(high.ground.height!(-104, -127)).toBeGreaterThan(10);
    expect(high.ground.height!(0, -60)).toBe(WATER);
  });

  it('answers a landing with a drop on its own side, and rings where it goes in', () => {
    high.run(12, DAY);
    const [ringsBefore, now] = [high.sheet.ringValues.map((r) => r.z), frameUniforms.time.value];
    high.all({ kind: 'lock', column: 1 } as unknown as GameEvent);
    high.run(1.5, DAY);
    const fresh = high.sheet.ringValues.filter((r, i) => r.z !== ringsBefore[i]);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.x).toBeLessThan(0);
    // It falls in under a second: the landing and its answer belong together.
    expect(fresh[0]!.z - now).toBeLessThan(0.9);
  });

  it('wets the picture after a clear, more for more lines', () => {
    const strength = (lines: number): number => {
      high.run(1, DAY);
      high.all(clear(lines));
      const b = high.sheet.u.brush.value as Vector4;
      return b.x > b.z ? b.y : b.w;
    };
    const all = [1, 2, 3, 4].map(strength);
    expect(all[0]).toBeGreaterThan(0.5);
    for (let i = 1; i < 4; i++) expect(all[i]!).toBeGreaterThan(all[i - 1]!);
    expect(all[3]).toBeLessThanOrEqual(1.1);
  });

  it('keeps every number it moves a number', () => {
    for (const [id, l] of high.layers) for (const [name, u] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((u as { value: number }).value), `${id}.${name}`).toBe(true);
    for (const list of [high.sheet.ringValues, high.sheet.groupValues]) for (const v of list) expect([v.x, v.y, v.z, v.w].every(Number.isFinite)).toBe(true);
  });
});

describe('a run through it', () => {
  it('is painted from an empty sheet: islets as it goes on, a tower for every QUAD, and a new run begins again', async () => {
    const b = await build();
    const { u, groupValues } = b.sheet;
    b.run(0.1, { progress: 0, daylight: 0 });
    expect(towers(b)).toBe(0);
    expect([groupValues[1]!.x, groupValues[2]!.x]).toEqual([0, 0]);
    const start = u.front.value;
    b.run(12, { progress: 0.35, daylight: 0.6 });
    expect(groupValues[1]!.x).toBe(1);
    expect(u.front.value).toBeGreaterThan(start);
    b.run(12, { progress: 0.7, daylight: 1 });
    expect(groupValues[2]!.x).toBe(1);
    for (let k = 1; k <= 4; k++) {
      b.all(clear(4));
      b.run(30, { progress: 0.7 + k * 0.05, daylight: 1 });
      expect(towers(b), `after QUAD ${k}`).toBe(k);
    }
    // A fifth one takes the first away under the mist and paints it anew.
    b.all(clear(4));
    b.run(3, { progress: 0.95, daylight: 1 });
    expect(towers(b)).toBe(3);
    b.run(27, { progress: 0.95, daylight: 1 });
    expect(towers(b)).toBe(4);
    b.run(12, { progress: 0, daylight: 0, stackHeight: 0 });
    expect(towers(b)).toBe(0);
    expect(u.colour.value).toBeLessThan(0.05);
    b.dispose();
  });

  it('is a finished painting in the menus, without the pool behind a board that is not there', async () => {
    const b = await build();
    const menu = { progress: 0, daylight: 1, stackHeight: 0, level: 1 };
    b.run(0.1, menu);
    expect(towers(b)).toBe(4);
    expect(b.sheet.u.valley.value).toBeLessThan(0.2);
    expect(b.sheet.u.colour.value).toBe(1);
    // A game begins: the night of it is not there at once, but the pool is.
    b.run(1.2, { progress: 0, daylight: 0.8, stackHeight: 0.05 });
    expect(b.sheet.u.valley.value).toBeGreaterThan(0.95);
    b.dispose();
  });

  it('goes on by itself when nobody plays: drops fall on the music\'s word, and cranes pass far away', async () => {
    const b = await build();
    b.run(2, DAY);
    expect(names(b).some((n) => n.startsWith('ink:cranes'))).toBe(false);
    b.call('cranes', 'pass');
    b.run(4, DAY);
    expect(names(b).some((n) => n.startsWith('ink:cranes'))).toBe(true);
    const before = b.sheet.ringValues.map((r) => r.z);
    b.call('blooms', 'burst', { count: 2 });
    b.run(2, DAY);
    expect(b.sheet.ringValues.filter((r, i) => r.z !== before[i])).toHaveLength(2);
    b.call('mountains', 'burst', { strength: 0.85 });
    const { brush } = b.sheet.u;
    expect(Math.max((brush.value as Vector4).x, (brush.value as Vector4).z)).toBe(frameUniforms.time.value);
    b.dispose();
  });

  it('stays calm where the player asks for calm: no cranes and no strokes, but the picture still gains its towers', async () => {
    const b = await build();
    const kept = frameUniforms.worldEvents.value;
    frameUniforms.worldEvents.value = 0;
    b.all(clear(4));
    b.run(10, DAY);
    expect(names(b).some((n) => n.startsWith('ink:cranes'))).toBe(false);
    expect(towers(b)).toBe(1);
    frameUniforms.worldEvents.value = kept;
    b.dispose();
  });
});

describe('Ink and Water at other qualities, and its figures', () => {
  it('holds its budget at Ultra and asks for much less at Low', async () => {
    const ultra = await build({ detail: 'ultra' });
    ultra.run(0.1);
    expect(dots(ultra)).toBeLessThanOrEqual(160_000 * 1.4);
    ultra.dispose();
    const low = await build({ detail: 'low' });
    low.run(0.1);
    expect(dots(low)).toBeLessThan(160_000 * 0.36);
    expect(dots(low)).toBeGreaterThan(20_000);
    low.dispose();
  });

  it('moves at a third of the pace under reduced motion', async () => {
    const clocks = async (reducedMotion: boolean): Promise<number> => {
      const b = await build({ reducedMotion });
      b.run(3);
      const { mistClock, waterClock } = b.sheet.u;
      const sum = mistClock.value + waterClock.value;
      b.dispose();
      return sum;
    };
    const [calm, lively] = [await clocks(true), await clocks(false)];
    expect(calm / lively).toBeCloseTo(0.35, 2);
  });

  it('has its figures standing from their moment on, and the dragon comes when it is called', async () => {
    const b = await build();
    const shown = (id: string): boolean => drawn(b).some((o) => o.parent === b.layers.get(id)!.object);
    b.run(0.1);
    // A run begins with the boat, the bamboo and the koi; the pagoda and the pine are painted on the way.
    expect(['koi', 'boat', 'pine', 'pavilion', 'bamboo', 'dragon'].filter(shown)).toEqual(['koi', 'boat', 'bamboo']);
    b.run(1, { progress: 0.36, daylight: 0.3 });
    expect([shown('pavilion'), shown('pine')]).toEqual([true, false]);
    b.run(1, { progress: 0.5, daylight: 0.8 });
    expect(shown('pine')).toBe(true);
    b.call('dragon', 'pass');
    b.run(3);
    expect(shown('dragon')).toBe(true);
    b.run(30);
    expect(shown('dragon')).toBe(false);
    b.dispose();
    expect(b.files.held).toBe(0);
  });

  it('lets go of everything it took', async () => {
    const b = await build();
    b.run(0.1);
    b.dispose();
    expect(b.ground.height).toBeNull();
    expect(b.ground.water).toBeNull();
    expect(b.sheet.users).toBe(0);
  });
});

describe('its manifest', () => {
  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['ink-and-water', 'Ink and Water', 28]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
    expect(stage.description.length).toBeGreaterThan(80);
    expect(LAYERS[0]!.type).toBe('inkPaper');
  });

  it('sends the front of a clear over the whole picture while the brush is on its way', () => {
    const { near, far, travel } = stage.clearWave;
    // Even in the logarithm of the distance: at the great mountains in well under two seconds.
    const at = (d: number): number => (Math.log(d / near) / Math.log(far / near)) * travel;
    expect(at(60)).toBeLessThan(1);
    expect(at(190)).toBeLessThan(1.9);
    expect(far).toBeGreaterThan(330);
  });

  it('hears the music through targets that are there, and the beat in one place only', async () => {
    const b = await build();
    for (const r of living.music) expect(b.layers.get(r.layer)?.reactive, `${r.layer}.${r.target}`).toHaveProperty(r.target);
    for (const name of Object.keys(living.classes)) {
      const [layer, target] = name.split('.') as [string, string];
      expect(b.layers.get(layer)?.reactive, name).toHaveProperty(target);
    }
    for (const e of living.events) {
      const { reactive } = b.layers.get(e.layer)!;
      if (e.action === 'pulse') expect(reactive).toHaveProperty((e.params as unknown as { target: string }).target);
      expect(['pass', 'burst', 'pulse', 'wave']).toContain(e.action);
    }
    const onBeat = living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive));
    expect(onBeat.map((r) => `${r.layer}.${r.target}`)).toEqual(['paper.ripple']);
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.events.filter((e) => e.layer !== 'dragon').length).toBeLessThanOrEqual(9);
    b.dispose();
  });
});
