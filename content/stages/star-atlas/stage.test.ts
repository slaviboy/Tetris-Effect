import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, NumberKeyframeTrack, Scene, Sprite, type Object3D } from 'three/webgpu';
import { environmentUniforms, frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import slots from './slots.json';
import { EYE, addScaled3, seen } from './celestial';
import type { Director } from './director';
import { starAtlasBeasts, beastsSchema } from './beasts';
import { starAtlasEngraving } from './engraving';
import { starAtlasField } from './field';
import { starAtlasFigures } from './figures';
import { starAtlasGrid } from './grid';
import { starAtlasLeaf } from './leaf';
import { skyOf, type Sky } from './shared';
import { starAtlasVault } from './vault';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([starAtlasVault, starAtlasEngraving, starAtlasField, starAtlasFigures, starAtlasGrid, starAtlasBeasts, starAtlasLeaf] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Call = Parameters<NonNullable<EnvironmentComponent['onCall']>>[0];
type Layer = { id: string; type: string; params: Record<string, unknown> };
const ALL = stage.environment.layers as unknown as Layer[];
/** All but the ground itself, which is the host's `terrain`. */
const LAYERS = ALL.filter((l) => FACTORIES.has(l.type));
const BEASTS = beastsSchema.parse(ALL.find((l) => l.id === 'beasts')?.params).beasts;

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly sky: Sky;
  readonly director: Director;
  readonly files: { held: number };
  run(seconds: number, game?: Record<string, number>, each?: () => void): void;
  all(event: GameEvent): void;
  call(layer: string, action: string, params?: Record<string, unknown>, strength?: number): void;
  dispose(): void;
}

/** Something with a trunk and four legs that stand in turn, in place of the animals' files: it knows every clip the manifest asks for. */
function animal(): { scene: Group; animations: AnimationClip[] } {
  const scene = new Group();
  const skin = new MeshStandardMaterial();
  const trunk = new Mesh(new BoxGeometry(1, 1, 4, 2, 2, 8), skin);
  trunk.name = 'Object_48';
  trunk.position.y = 2;
  scene.add(trunk);
  const times = Array.from({ length: 13 }, (_, i) => i / 12);
  const tracks = ([['fore', 1.6, 0.25], ['hind', -1.6, 0.7]] as const).map(([name, z, when]) => {
    const leg = new Mesh(new BoxGeometry(0.3, 1.5, 0.3), skin);
    leg.name = name;
    leg.position.set(0, 1, z);
    scene.add(leg);
    return new NumberKeyframeTrack(`${name}.position[y]`, times, times.map((t) => 0.75 + 0.6 * Math.max(0, 0.4 - Math.cos((t - when) * Math.PI * 2))));
  });
  const names = new Set(BEASTS.flatMap((b) => [b.stand, b.walk, b.run].flatMap((c) => (c ? [c.clip] : []))));
  return { scene, animations: [...names].map((n) => new AnimationClip(n, 1, tracks)) };
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  const files = { held: 0 };
  const file = animal();
  const ctx = {
    stageId: 'star-atlas',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    assets: { url: (p: string) => p, json: () => null, loadGLTF: () => (files.held++, Promise.resolve(file)), release: () => files.held-- },
    ground: { height: (x: number, z: number) => -13.4 + 2 * Math.sin(x * 0.05) * Math.cos(z * 0.04), provide: () => undefined, surface: () => -13.4, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of LAYERS) {
    const c = FACTORIES.get(l.type)!;
    layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const sky = skyOf(ctx);
  const director = sky.atlas!.company!.director;
  let time = 50;
  let beat = 0;
  return {
    layers,
    sky,
    director,
    files,
    run(seconds, game = {}, each) {
      for (let i = 0; i < Math.round(seconds * 30); i++) {
        time += 1 / 30;
        beat += stage.music.bpm / 60 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          audio: { beat: Math.floor(beat), beatPhase: beat % 1, bpm: stage.music.bpm },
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
      expect(sky.atlas).toBeNull();
      expect(sky.lamps.map((l) => l.value.w)).toEqual([0, 0]);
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
const names = (b: Built): string[] => drawn(b, 'beasts').map((o) => o.name.replace(':particles', ''));
const dots = (b: Built): number => {
  let n = 0;
  for (const l of b.layers.values()) l.object.traverse((o) => (n += o instanceof Sprite ? o.count : 0));
  return n;
};
const clear = (lines: number, perfectClear = false): GameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear, combo: 0, backToBack: false }) as GameEvent;
/** Until nobody is out any more; nobody new sets out meanwhile. */
const empty = (b: Built): void => {
  const events = frameUniforms.worldEvents.value;
  frameUniforms.worldEvents.value = 0;
  b.director.dismissAll();
  for (let i = 0; i < 200 && b.director.acts.some((a) => a.phase !== 'away'); i++) b.run(0.1);
  expect(b.director.acts.map((a) => a.phase)).toEqual(['away', 'away']);
  // The constellations are back in their places, and the last gold has settled.
  b.run(5);
  frameUniforms.worldEvents.value = events;
};
/** Until the beast on that side stands before its stars. */
const awake = (b: Built, side: 0 | 1, game: Record<string, number> = {}): void => {
  for (let i = 0; i < 900 && b.director.acts[side].phase !== 'stand'; i++) b.run(0.1, game);
  expect(b.director.acts[side].phase).toBe('stand');
};

beforeEach(() => {
  frameUniforms.worldEvents.value = 1;
  frameUniforms.flashLimit.value = 1;
});

describe('Star Atlas, built', () => {
  let high: Built;
  beforeAll(async () => {
    frameUniforms.worldEvents.value = 1;
    high = await build();
  }, 60_000);
  afterAll(() => high.dispose());

  it('has all its layers, and lets the files of the animals go once their dots are taken', () => {
    expect([...high.layers.keys()]).toEqual(['vault', 'engraving', 'field', 'figures', 'grid', 'beasts', 'leaf']);
    expect(high.files.held).toBe(0);
    expect(high.sky.atlas!.figures).toHaveLength(10);
    expect(high.director.plans).toHaveLength(BEASTS.length);
  });

  it('keeps to its share of the machine at High', () => {
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(120_000);
    // Everything is drawn in the first seconds, so that every shader is ready before it is needed.
    high.run(0.2);
    expect(drawn(high).length).toBeLessThanOrEqual(13);
    // The grid of the finished atlas only comes late: until then it costs nothing.
    high.run(4);
    expect(drawn(high, 'grid')).toEqual([]);
    high.run(3, { progress: 0.9, daylight: 1 });
    expect(drawn(high, 'grid')).toHaveLength(1);
  });

  it('keeps its own hour: neither the host’s night nor the lift of a clear moves it', () => {
    high.run(1);
    expect(high.sky.u.day.value).toBe(0);
    environmentUniforms.daylight.value = 0.35;
    high.run(0.5);
    expect(high.sky.u.day.value).toBe(0);
    environmentUniforms.daylight.value = 1;
    high.run(0.5, { progress: 0.5, daylight: 0.7 });
    expect(high.sky.u.day.value).toBeCloseTo(0.7, 9);
  });

  it('draws on with every line that is cleared', () => {
    high.run(60, { progress: 0.02 });
    const pen = high.sky.atlas!.pens[1];
    const before = pen.drawn;
    high.all(clear(2));
    high.run(8);
    expect(pen.drawn).toBeGreaterThan(before + 1);
  });

  it('gathers a beast out of its lines, lets it stand, walk and go home; its light lies on the land as long', () => {
    empty(high);
    expect(names(high)).toEqual([]);
    expect(high.sky.lamps[0].value.w).toBe(0);
    awake(high, 0);
    expect(names(high)).toEqual(expect.arrayContaining(['starAtlasBole0', 'starAtlasBeast0']));
    const lamp = high.sky.lamps[0].value;
    expect(lamp.w).toBeGreaterThan(0.1);
    // Below the animal, on its side of the board, and no stronger than a glow.
    expect(lamp.x).toBeLessThan(-0.3);
    expect(lamp.y).toBeLessThan(-0.1);
    expect(lamp.w).toBeLessThan(0.25);
    const phases = new Set<string>();
    high.run(40, {}, () => phases.add(high.director.acts[0].phase));
    for (const p of ['stand', 'walk', 'dissolve', 'away']) expect(phases).toContain(p);
  });

  it('sends the one that stands there past the board at a QUAD: it lights the land, loses gold, and goes home', () => {
    empty(high);
    awake(high, 0);
    const act = high.director.acts[0];
    const bole = drawn(high, 'beasts').find((o) => o.name.startsWith('starAtlasBole0'))!;
    const behind = bole.renderOrder;
    const still = high.sky.lamps[0].value.w;
    const events = living.events.filter((e) => e.layer === 'beasts');
    expect(events.map((e) => [e.on, e.action])).toEqual([['clear>=4', 'pass']]);
    high.all(clear(4));
    high.call('beasts', 'pass');
    high.run(0.2);
    expect(act.phase).toBe('run');
    expect(names(high)).toContain('starAtlasStream');
    // It comes in front of the land.
    expect(bole.renderOrder).toBeGreaterThan(behind);
    const land = high.layers.get('engraving')!.object.renderOrder;
    expect(bole.renderOrder).toBeGreaterThan(land);
    let brightest = 0;
    let ran = 0;
    high.run(8, {}, () => {
      if (act.phase === 'run') ran += 1 / 30;
      brightest = Math.max(brightest, high.sky.lamps[0].value.w);
      expect(high.sky.lamps[0].value.x).toBeLessThan(-0.25);
    });
    expect(ran).toBeGreaterThan(6);
    expect(brightest).toBeGreaterThan(still * 3);
    expect(brightest).toBeLessThan(1.3);
    high.run(14, {}, () => expect(Number.isFinite(high.sky.lamps[0].value.w)).toBe(true));
    expect(names(high)).not.toContain('starAtlasStream');
    expect(high.sky.lamps[0].value.w).toBeLessThan(0.2);
  });

  it('sends the other side’s at the next QUAD, and holds both at once', () => {
    empty(high);
    // In the second half of a run both sides have figures that can wake.
    const late = { progress: 0.7, daylight: 1, heat: 1 };
    awake(high, 0, late);
    high.call('beasts', 'pass');
    high.run(0.5, late);
    high.call('beasts', 'pass');
    let both = 0;
    high.run(9, late, () => {
      if (high.director.acts.every((a) => a.phase === 'run')) both += 1 / 30;
    });
    expect(both).toBeGreaterThan(2);
    // Two bodies with the clay under them, and one cloud for the gold of both.
    expect(high.director.acts.map((a) => a.runs)).toEqual([expect.any(Number), expect.any(Number)]);
    expect(high.director.acts[1].runs).toBeGreaterThan(0);
  });

  it('sends everyone home when the game is over, or when it is told to', () => {
    empty(high);
    awake(high, 0);
    high.all({ kind: 'gameOver' } as unknown as GameEvent);
    high.run(0.2);
    expect(high.director.acts[0].phase).toBe('dissolve');
    empty(high);
    awake(high, 0);
    high.call('beasts', 'hide');
    high.run(6);
    expect(high.director.acts[0].phase).toBe('away');
  });

  it('answers a landing with a star that rings, on the side it fell on', () => {
    high.run(1);
    const rings = (high.sky as unknown as { ringValues: { x: number; w: number }[] }).ringValues;
    const newest = (): { x: number; w: number } => rings.filter((_, i) => i % 2 === 0).reduce((a, b) => (b.w > a.w ? b : a));
    for (const [column, side] of [[1, -1], [8, 1]] as const) {
      const before = newest().w;
      high.all({ kind: 'lock', column } as unknown as GameEvent);
      expect(newest().w).toBeGreaterThan(before);
      expect(Math.sign(newest().x)).toBe(side);
      high.run(0.5);
    }
  });

  it('stays quiet when the player has turned world events off', () => {
    empty(high);
    frameUniforms.worldEvents.value = 0;
    high.run(40);
    high.call('beasts', 'pass');
    high.run(3);
    expect(high.director.acts.every((a) => a.phase === 'away')).toBe(true);
    expect(names(high)).toEqual([]);
  });

  it('keeps every number it moves a number, and has every one the music asks for', () => {
    high.run(3, { progress: 0.7, daylight: 0.8, danger: 0.4, heat: 0.9 });
    for (const [id, l] of high.layers) for (const [name, x] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((x as { value: number }).value), `${id}.${name}`).toBe(true);
    for (const r of living.music) expect(Object.keys(high.layers.get(r.layer)!.reactive ?? {}), `${r.layer}.${r.target}`).toContain(r.target);
    for (const e of living.events) if ('params' in e && e.params && 'target' in e.params) expect(Object.keys(high.layers.get(e.layer)!.reactive ?? {})).toContain(e.params.target);
  });

  it('shows nothing between worlds', () => {
    for (const l of high.layers.values()) l.setPresence?.(0);
    high.run(0.1, { progress: 0.9, daylight: 1 });
    expect(drawn(high)).toEqual([]);
    for (const l of high.layers.values()) l.setPresence?.(1);
    high.run(0.1, { progress: 0.9, daylight: 1 });
    expect(drawn(high).length).toBeGreaterThanOrEqual(8);
  });
});

describe('Star Atlas at other qualities', () => {
  it('asks for much less at Low', async () => {
    const low = await build({ detail: 'low' });
    expect(dots(low)).toBeLessThan(160_000 * 0.5);
    expect(dots(low)).toBeGreaterThan(25_000);
    low.dispose();
  }, 60_000);

  it('moves less under reduced motion, and still sends a beast at a QUAD', async () => {
    const calm = await build({ detail: 'low', reducedMotion: true });
    expect(calm.sky.turning.range).toBeLessThan(0.5);
    awake(calm, 0);
    calm.call('beasts', 'pass');
    calm.run(1);
    expect(calm.director.acts[0].phase).toBe('run');
    calm.run(12);
    calm.dispose();
  }, 60_000);
});

describe('its manifest', () => {
  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['star-atlas', 'Star Atlas', 31]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#e6aa4c');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('is drawn from the back to the front: the beasts belong to figures that stand before them in the list', () => {
    expect(ALL.map((l) => l.id)).toEqual(['vault', 'land', 'engraving', 'field', 'figures', 'grid', 'beasts', 'leaf']);
  });

  it('leaves every tuned number to the code: what it says itself is only who is in the sky, and where', () => {
    for (const l of LAYERS) expect(Object.keys(l.params), l.id).toEqual(l.id === 'figures' || l.id === 'beasts' ? [l.id] : []);
    // The blocks would throw a few dark shapes on a land that has no other shadow.
    expect(ALL.find((l) => l.id === 'land')!.params.blockShadow).toBe(false);
  });

  it('hears the music through its slow drives', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive))).toEqual([]);
    for (const r of [...living.music, ...living.events]) expect(LAYERS.some((l) => l.id === r.layer), r.layer).toBe(true);
    // A star rings by itself now and then.
    expect(living.events.some((e) => e.on === 'ambient')).toBe(true);
  });
});

describe('the list of models', () => {
  it('says what each is, what to look for and how to find it', () => {
    expect(slots.map((s) => s.layer.id)).toEqual(['telescope', 'armillary', 'globe', 'observatory']);
    for (const s of slots) {
      const { id, type, params } = s.layer;
      expect(s.what.length, id).toBeGreaterThan(40);
      expect(s.lookFor.length, id).toBeGreaterThan(40);
      expect(s.search.length, id).toBeGreaterThan(0);
      expect(ALL.some((l) => l.id === id)).toBe(false);
      expect(type).toBe('model');
      expect(params.src).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      // Gold in dots, as everything here.
      expect([params.render, params.particles.style]).toEqual(['particles', 'glow']);
    }
  });

  it('stands them beside the board and behind the way of the beasts, within what the budget has left', () => {
    let sum = 0;
    for (const { layer } of slots) {
      sum += layer.params.particles.count;
      for (const i of layer.params.instances) {
        const at = seen(addScaled3([i.position[0] as number, -13.4, i.position[2] as number], EYE, -1));
        expect(Math.abs(at.azimuth), layer.id).toBeGreaterThan(22);
        expect(Math.abs(at.azimuth), layer.id).toBeLessThan(42);
        expect(at.distance, layer.id).toBeGreaterThan(60);
      }
    }
    expect(sum).toBeLessThan(16_000);
  });
});
