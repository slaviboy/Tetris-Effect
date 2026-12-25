import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Scene, Sprite, type Object3D } from 'three/webgpu';
import { environmentUniforms, frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import { echoBats } from './bats';
import { PULSE_SLOTS } from './echo';
import { EYE } from './field';
import { echoFigures, figureParams } from './figures';
import type { Place } from './placing';
import { LEFT, RIGHT } from './flight';
import { echoLake } from './lake';
import { echoMist } from './mist';
import track from './music/main';
import { echoCave } from './rock';
import { hollow, release, type Hollow } from './shared';
import { echoGlowworms } from './worms';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([echoCave, echoLake, echoMist, echoGlowworms, echoBats, echoFigures] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Call = Parameters<NonNullable<EnvironmentComponent['onCall']>>[0];
type Layer = { id: string; type: string; params: Record<string, unknown> };
const LAYERS = stage.environment.layers as unknown as Layer[];

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly h: Hollow;
  readonly ground: { height: ((x: number, z: number) => number) | null; water: number | null; held: number };
  run(seconds: number, game?: Record<string, number>, each?: () => void): void;
  all(event: GameEvent): void;
  call(layer: string, action: string, params?: Record<string, unknown>, strength?: number): void;
  dispose(): void;
}

/** Something with wings and a body, in place of the files of the models. */
function thing(): Group {
  const group = new Group();
  const skin = new MeshStandardMaterial();
  group.add(new Mesh(new BoxGeometry(10, 0.4, 2, 20, 1, 4), skin), new Mesh(new BoxGeometry(1, 1, 4, 2, 2, 8), skin));
  return group;
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  const ground: Built['ground'] = { height: null, water: null, held: 0 };
  const model = thing();
  const ctx = {
    stageId: 'echo-hollow',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    assets: { url: (p: string) => p, json: () => null, loadGLTF: () => (ground.held++, Promise.resolve({ scene: model, animations: [] })), release: () => ground.held-- },
    ground: { height: (x: number, z: number) => ground.height?.(x, z) ?? -14, provide: (fn: typeof ground.height) => (ground.height = fn), surface: () => ground.water ?? -14, setWaterLevel: (y: number | null) => (ground.water = y) },
    sounds: { emit: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of LAYERS) {
    // The fish are the host's own kind of layer, which has tests of its own.
    const c = FACTORIES.get(l.type);
    if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const h = await hollow(ctx);
  let time = 50;
  return {
    layers,
    h,
    ground,
    run(seconds, game = {}, each) {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          levels: { animation: 1, events: 1 },
          music: { active: true, intensity: 0.5, calm: 0, motion: 0 },
          game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0.2, pieceX: 0, daylight: 0, ...game },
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
      release(ctx, h);
      for (const l of layers.values()) l.dispose();
      expect(ground).toEqual({ height: null, water: null, held: 0 });
      expect(h.users).toBe(0);
      expect(h.sight).toBeNull();
      expect(h.bats).toBeNull();
      expect(h.u.lamp.value.w).toBe(0);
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
const dots = (b: Built): number => {
  let n = 0;
  for (const l of b.layers.values()) l.object.traverse((o) => (n += o instanceof Sprite ? o.count : 0));
  return n;
};
const clear = (lines: number, perfectClear = false): GameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear, combo: 0, backToBack: false }) as GameEvent;
const drop = (column: number, rows: number): GameEvent => ({ kind: 'hardDrop', column, rows }) as unknown as GameEvent;
const lock = (column: number): GameEvent => ({ kind: 'lock', column }) as unknown as GameEvent;
/** Pulses alive of a kind, in the order of the ring. */
const pulses = (b: Built, kind: keyof typeof PULSE_SLOTS): number => {
  const from = kind === 'great' ? 0 : kind === 'small' ? PULSE_SLOTS.great : PULSE_SLOTS.great + PULSE_SLOTS.small;
  return b.h.echo.pulses.slice(from, from + PULSE_SLOTS[kind]).filter((p) => p.strength > 0).length;
};
/** Waits until nothing sounds. */
const silence = (b: Built): void => {
  b.run(45);
  expect(pulses(b, 'great') + pulses(b, 'small')).toBe(0);
};

describe('Echo Hollow, built', () => {
  let high: Built;
  beforeAll(async () => {
    frameUniforms.worldEvents.value = 1;
    high = await build();
  }, 30_000);
  afterAll(() => high.dispose());

  it('has all its layers, and says where its ground and its water are', () => {
    expect([...high.layers.keys()]).toEqual(['cave', 'lake', 'mist', 'glowworms', 'bats', 'crystals', 'stalagmites', 'flowstone', 'boat']);
    expect(high.ground.water).toBe(-12.5);
    expect(high.ground.height!(28.8, -9.6)).toBeCloseTo(high.h.cave.floor(28.8, -9.6), 6);
    // The bat's file is let go as soon as its points are taken; the four that stand here lend their bodies.
    expect(high.ground.held).toBe(4);
  });

  it('keeps to its share of the machine at High', () => {
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(130_000);
    high.run(0.2);
    // One drawing for each layer of the cave; for a model its points and each part of its body, two in the stand-in.
    const [bodies, points] = [drawn(high).filter((o) => o instanceof InstancedMesh), drawn(high).filter((o) => !(o instanceof InstancedMesh))];
    expect(points.length).toBeLessThanOrEqual(5 + 4);
    expect(bodies.length).toBeLessThanOrEqual(2 * 4);
  });

  it('is dark at the start of a run, and remembers more of itself as the light comes', () => {
    high.run(1);
    expect(high.h.u.day.value).toBe(0);
    const first = high.h.u.growth.value;
    expect(first).toBeLessThan(0.12);
    high.run(20, { progress: 0.5, daylight: 0.6 });
    const half = high.h.u.growth.value;
    expect(half).toBeGreaterThan(first + 0.2);
    high.run(40, { progress: 1, daylight: 1 });
    expect(high.h.u.day.value).toBe(1);
    expect(high.h.u.growth.value).toBeGreaterThan(0.95);
    high.run(60);
    expect(high.h.u.growth.value).toBeLessThan(0.12);
  });

  it('keeps its own hours: neither the host’s night nor a clear’s lift moves them', () => {
    high.run(1);
    const before = high.h.u.day.value;
    environmentUniforms.daylight.value = 0.4;
    high.run(0.2);
    expect(high.h.u.day.value).toBe(before);
    environmentUniforms.daylight.value = 1;
  });

  it('answers a landing once, on the side of the board it fell on', () => {
    silence(high);
    // A hard drop locks its piece in the same moment.
    high.all(drop(1, 14));
    high.all(lock(1));
    expect(pulses(high, 'small')).toBe(1);
    const p = high.h.echo.pulses.find((x) => x.strength > 0 && x.reach > 30 && x.reach < 60)!;
    expect(p.x).toBeLessThan(-12);
    high.run(0.5);
    high.all(lock(9));
    expect(pulses(high, 'small')).toBe(2);
    // The next hard drop is heard again.
    high.run(0.5);
    high.all(drop(8, 3));
    high.all(lock(8));
    expect(pulses(high, 'small')).toBe(3);
  });

  it('answers a clear with a great pulse that comes back from the walls, heard further the more lines it has', () => {
    let last = 0;
    for (const lines of [1, 2, 3, 4]) {
      silence(high);
      high.all(clear(lines));
      const great = high.h.echo.pulses.filter((x) => x.strength > 0 && x.back > 0);
      expect(great.length).toBe(1);
      expect(great[0]!.reach).toBeGreaterThan(last);
      last = great[0]!.reach;
      expect(high.h.echo.lightAt(0, 10, -60)).toBeLessThan(0.05);
      // A second and a half later it has reached the columns, and later the far galleries.
      high.run(1.9);
      expect(high.h.echo.lightAt(-40, 0, -45)).toBeGreaterThan(0.4);
    }
    high.run(4);
    expect(high.h.echo.lightAt(0, -4, -190)).toBeGreaterThan(0.4);
  });

  it('is smaller while the player is in danger: the echoes die nearer', () => {
    silence(high);
    high.run(12, { danger: 1 });
    expect(high.h.u.close.value).toBeGreaterThan(0.95);
    high.all(clear(4));
    const reach = high.h.echo.pulses.find((x) => x.strength > 0 && x.back > 0)!.reach;
    expect(reach).toBeLessThan(440 * 0.85);
    high.run(12);
    expect(high.h.u.close.value).toBeLessThan(0.05);
  });

  it('lets the deep answer by itself: a call from far away travels to the player', () => {
    silence(high);
    const calls = living.events.filter((e) => e.layer === 'cave' && 'group' in e && e.group === 'deep-by-itself') as { params: { from: number[]; strength: number; reach: number } }[];
    expect(calls.length).toBe(3);
    for (const c of calls) {
      high.call('cave', 'burst', c.params);
      const p = high.h.echo.pulses.find((x) => x.strength > 0 && x.z === c.params.from[2])!;
      expect([p.x, p.y]).toEqual([c.params.from[0], c.params.from[1]]);
      // It is much quieter than what the player does, and does not reach the board itself.
      expect(p.strength).toBeLessThan(0.4);
      expect(p.reach).toBeLessThan(Math.hypot(p.x - EYE.x, p.y - EYE.y, p.z - EYE.z));
      silence(high);
    }
  });

  it('pours its bats out of the galleries in turn, when the light of the echo has reached them', () => {
    silence(high);
    const events = stage.events.filter((e) => e.layer === 'bats' && e.action === 'burst');
    expect(events.map((e) => e.on)).toEqual(['clear>=4', 'perfect']);
    const bats = high.h.bats!;
    /** Which way each wave comes, how long after the clear, and for how long. */
    const seen: { gallery: number; after: number; lasts: number }[] = [];
    for (let quad = 0; quad < 2; quad++) {
      high.all(clear(4));
      high.call('bats', 'burst');
      let [t, began, ended] = [0, -1, -1];
      high.run(30, {}, () => {
        t += 1 / 30;
        const flies = bats.stream.flying;
        if (flies && began < 0) began = t;
        if (!flies && began >= 0 && ended < 0) ended = t;
      });
      seen.push({ gallery: bats.gallery, after: began, lasts: ended - began });
    }
    expect(seen.map((s) => s.gallery)).toEqual([LEFT, RIGHT]);
    for (const s of seen) {
      expect(s.after).toBeGreaterThan(0.3);
      expect(s.after).toBeLessThan(4);
      expect(s.lasts).toBeGreaterThan(8);
      expect(s.lasts).toBeLessThan(16);
    }
    // A call may name one.
    high.call('bats', 'burst', { from: 'right' });
    high.run(5);
    expect(bats.gallery).toBe(RIGHT);
    high.run(30);
  });

  it('lets single bats cross, whose calls light the rock on their way', () => {
    silence(high);
    high.call('bats', 'pass', { count: 2 });
    let most = 0;
    let own = 0;
    high.run(10, {}, () => {
      most = Math.max(most, high.h.bats!.alone);
      own = Math.max(own, pulses(high, 'own'));
    });
    expect(most).toBe(2);
    expect(own).toBeGreaterThanOrEqual(2);
    high.run(20);
    expect(high.h.bats!.alone).toBe(0);
  });

  it('drips by itself, each drop with an echo of its own', () => {
    silence(high);
    let heard = 0;
    let before = 0;
    high.run(30, {}, () => {
      const now = pulses(high, 'own');
      if (now > before) heard++;
      before = now;
    });
    // One in four seconds or so.
    expect(heard).toBeGreaterThan(3);
    expect(heard).toBeLessThan(16);
  });

  it('stays quiet when the player has turned world events off', () => {
    frameUniforms.worldEvents.value = 0;
    high.run(30);
    high.call('bats', 'burst');
    high.call('bats', 'pass', { count: 4 });
    high.run(4, {}, () => {
      expect(high.h.bats!.stream.flying).toBe(false);
      expect(high.h.bats!.alone).toBe(0);
    });
    // The cave still answers what is played: without that there would be nothing to see.
    high.all(clear(1));
    expect(pulses(high, 'great')).toBe(1);
    frameUniforms.worldEvents.value = 1;
  });

  it('keeps every number it moves a number', () => {
    high.run(3, { progress: 0.7, daylight: 0.8, danger: 0.4, heat: 0.9 });
    for (const [id, l] of high.layers) for (const [name, x] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((x as { value: number }).value), `${id}.${name}`).toBe(true);
    const { u } = high.h;
    for (const x of [u.growth, u.day, u.close, u.calmMotion, u.ripple, u.lampReach]) expect(Number.isFinite(x.value)).toBe(true);
    for (const l of [...living.music, ...stage.sectionStates.states]) expect(Object.keys(high.layers.get(l.layer)!.reactive ?? {}), `${l.layer}.${l.target}`).toContain(l.target);
  });

  it('shows nothing between worlds', () => {
    for (const l of high.layers.values()) l.setPresence?.(0);
    high.run(0.1);
    expect(drawn(high)).toEqual([]);
    for (const l of high.layers.values()) l.setPresence?.(1);
    high.run(0.1);
    expect(drawn(high).length).toBeGreaterThanOrEqual(4);
  });
});

describe('Echo Hollow at other qualities', () => {
  it('asks for much less at Low', async () => {
    const low = await build({ detail: 'low' });
    expect(dots(low)).toBeLessThan(160_000 * 0.5);
    expect(dots(low)).toBeGreaterThan(25_000);
    low.dispose();
  }, 60_000);

  it('moves less under reduced motion: fewer and slower bats, quieter water', async () => {
    const [calm, full] = [await build({ detail: 'low', reducedMotion: true }), await build({ detail: 'low' })];
    expect(calm.h.u.calmMotion.value).toBeLessThan(0.5);
    expect(full.h.u.calmMotion.value).toBe(1);
    const flock = (b: Built): number => {
      let n = 0;
      b.layers.get('bats')!.object.traverse((o) => (n += o instanceof Sprite ? o.count : 0));
      return n;
    };
    expect(flock(calm)).toBeLessThan(flock(full) * 0.6);
    // The echoes stay: they are what one sees by.
    for (const b of [calm, full]) b.all(clear(2));
    expect(pulses(calm, 'great')).toBe(1);
    calm.dispose();
    full.dispose();
  }, 60_000);
});

describe('its models', () => {
  let b: Built;
  const things = LAYERS.filter((l) => l.type === 'echoFigures');
  const placesOf = (id: string): Place[] => figureParams(things.find((l) => l.id === id)!.params as unknown as Parameters<typeof figureParams>[0]).places;
  const bodies = (): Mesh[] => drawn(b).filter((o): o is Mesh => o instanceof InstancedMesh);
  beforeAll(async () => {
    b = await build({ detail: 'medium' });
  }, 60_000);
  afterAll(() => b.dispose());

  it('has crystals, stones and flowstone, a boat, and fish', () => {
    expect(things.map((l) => l.id)).toEqual(['crystals', 'stalagmites', 'flowstone', 'boat']);
    const fish = LAYERS.find((l) => l.id === 'cave-fish')!;
    expect(fish.type).toBe('model');
    for (const l of [...things, fish]) expect(l.params.src, l.id).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
  });

  it('draws each as one body, wherever it stands; the boat and its lantern come later in the run', () => {
    b.run(20);
    // The stand-in for the files has two parts.
    expect(bodies().length).toBe(2 * (things.length - 1));
    expect(b.h.u.lamp.value.w).toBeLessThan(0.05);
    b.run(40, { progress: 1, daylight: 1 });
    expect(bodies().length).toBe(2 * things.length);
    const lamp = b.h.u.lamp.value;
    const [boat] = placesOf('boat');
    expect(lamp.w).toBeGreaterThan(1);
    expect(lamp.y).toBeGreaterThan(-12.5);
    expect(Math.hypot(lamp.x - boat!.at[0], lamp.z - boat!.at[1])).toBeLessThan(boat!.size);
  });

  it('lets the fish swim in water, clear of the banks, on rounds that close', () => {
    const { instances } = LAYERS.find((l) => l.id === 'cave-fish')!.params as unknown as { instances: { position: number[]; walk: { to: number[]; via: number[][]; closed: boolean } }[] };
    expect(instances.length).toBeGreaterThanOrEqual(4);
    for (const { position, walk } of instances) {
      expect(walk.closed).toBe(true);
      for (const [x, y, z] of [position, ...walk.via, walk.to] as [number, number, number][]) {
        expect(y).toBeLessThan(-12.5 - 0.5);
        expect(b.h.cave.floor(x, z), `${x}, ${z}`).toBeLessThan(y - 1.2);
      }
    }
  });
});

describe('its manifest', () => {
  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['echo-hollow', 'Echo Hollow', 41]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#d872ff');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('digs the cave first: every other layer lives in it', () => {
    expect(LAYERS[0]!.type).toBe('echoCave');
  });

  it('writes down the numbers the code was tuned with', () => {
    for (const l of LAYERS) {
      const c = FACTORIES.get(l.type);
      // What a model needs is its own: it has no defaults to agree with.
      if (c && c.type !== 'echoFigures') expect(c.schema.parse(l.params), l.id).toEqual(c.schema.parse({}));
    }
  });

  it('names sections its track has', () => {
    const known = new Set<string>(track.sections.flatMap((s) => [s.name, s.kind]));
    for (const state of stage.sectionStates.states) for (const name of state.section) expect(known.has(name), name).toBe(true);
  });

  it('hears the music through its slow drives; the beat only finds glints and rings', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    const onBeat = living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive));
    expect(onBeat.map((r) => `${r.layer}.${r.target}`)).toEqual(['cave.shimmer', 'lake.ring']);
    for (const r of [...living.music, ...living.events]) expect(LAYERS.some((l) => l.id === r.layer), r.layer).toBe(true);
    // Something happens by itself every few seconds.
    expect(living.events.filter((e) => e.on === 'ambient').length).toBeGreaterThanOrEqual(4);
  });
});
