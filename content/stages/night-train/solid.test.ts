import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial, Scene, Sprite, type InstancedBufferGeometry, type Object3D } from 'three/webgpu';
import { Noise2, frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext } from '@prismfall/sdk';
import stage from './stage.json';
import { CARRIAGE, windowsAlong } from './carriage';
import { EDGE, FAR_TRACK, FRONT, MARGIN, PERIOD, SEA, VIEW } from './country';
import { candidates, cleared, forestLayer, growth, reachOf } from './forest';
import { BOAT, CHIMNEY, boatsOf, headingOf, housesLayer, housesOf, lampsAt } from './houses';
import { headlandGrid } from './lighthouse';
import { lampsOf } from './lights';
import { strandGrid } from './lineside';
import nightTrain from './stage';
import { panesOf } from './scenery';
import { BOATS, FARM, RINK, Settlements, VILLAGE, mostInView, settlementAt, type Settlement } from './settlements';
import { lineOf, releaseLine } from './shared';
import { buildLandTile, tileReader, type TileReader } from './tile';

/** Night Train while the player has things drawn as 3D models. */
const woods = forestLayer.schema.parse({});
const village = (over: Partial<Settlement> = {}): Settlement => ({ kind: VILLAGE, s: 0, a: 150, radius: 28, houses: 34, church: true, lit: 0.7, seed: 0.42, ...over });

describe('the woods', () => {
  let read: TileReader;
  const all = candidates(7000, woods);
  beforeAll(async () => {
    read = tileReader(await buildLandTile(7, 512, async () => {}));
  }, 20_000);

  it('have a place for every tree that comes round out of sight', () => {
    expect(all.length).toBe(7000 + woods.single.count);
    for (const [i, t] of all.entries()) {
      if (i > 0) expect(t.a).toBeGreaterThanOrEqual(all[i - 1]!.a);
      // A whole share of the period, and longer than the picture is wide there with a tree's own width to spare.
      expect(PERIOD % t.stretch === 0 || Math.abs(PERIOD / t.stretch - Math.round(PERIOD / t.stretch)) < 1e-9).toBe(true);
      expect(t.stretch / 2).toBeGreaterThan(EDGE * (t.a + VIEW) + MARGIN + 5);
      expect(t.form).toBe(t.a < woods.single.far ? 0 : t.a < woods.models ? 1 : 2);
    }
    expect(candidates(7000, woods)).toEqual(all);
  });

  it('are planted where nothing in front of them will change any more', () => {
    // A border between two regions is laid ahead of the picture; a tree that has come round stands beyond it or before it, never under it.
    for (const t of all) {
      const d = t.a + VIEW;
      expect(reachOf(t.a)).toBeLessThan(FRONT.lead + FRONT.slant * d - (FRONT.spread * d + FRONT.near));
      // … and yet out of the picture, with its boughs.
      expect(reachOf(t.a)).toBeGreaterThan(EDGE * d + MARGIN + 5);
      expect(reachOf(t.a)).toBeLessThanOrEqual(t.stretch / 2 + 1);
    }
  });

  it('cover about the share of each region they are given, and none of the sea', () => {
    const share = (region: number): number => all.filter((t) => t.form > 0 && growth(t, t.home * t.stretch + 4000, region, woods, read)).length / 7000;
    for (const region of [0, 1, 3, 4]) {
      expect(share(region), `region ${region}`).toBeGreaterThan(woods.regions[region]! * 0.25);
      expect(share(region), `region ${region}`).toBeLessThan(woods.regions[region]! * 1.2);
    }
    expect(share(0)).toBeLessThan(share(1));
    expect(share(5)).toBe(0);
  });

  it('keep off the rails, the ice, the river and the peaks', () => {
    for (let region = 0; region < 5; region++) {
      for (const t of all) {
        const tree = growth(t, t.home * t.stretch + 1234, region, woods, read);
        if (!tree) continue;
        expect(Math.abs(t.a - FAR_TRACK.away[region]!)).toBeGreaterThan(7.9);
        expect(tree.y).toBeLessThan(woods.treeLine);
        if (region === 2) expect(tree.y).toBeGreaterThan(-13.1);
        if (region === 4) expect(tree.y).toBeGreaterThan(-26.2);
        expect(tree.height).toBeGreaterThan(woods.height[0] * 0.55);
        expect(tree.height).toBeLessThanOrEqual(woods.height[1]);
      }
    }
  });

  it('leave a village its fields, but not a rink or the boats', () => {
    expect(cleared(village(), 0, 150)).toBe(true);
    expect(cleared(village(), 36, 150)).toBe(true);
    expect(cleared(village(), 40, 150)).toBe(false);
    expect(cleared(village(), 0, 180)).toBe(false);
    expect(cleared(village({ kind: BOATS }), 0, 150)).toBe(false);
  });
});

describe('what people have built', () => {
  /** Everything there is on one round of the line, region by region. */
  const everything = Array.from({ length: 6 }, (_, region) => [0, 1, 2, 3].flatMap((lane) => Array.from({ length: PERIOD / (lane < 2 ? 256 : 512) }, (_, plot) => settlementAt(lane, plot, region)))).flat();

  it('are houses that never stand in one another, nor in the church', () => {
    const long = 9.8;
    let most = 0;
    for (const what of everything) {
      const houses = housesOf(what, what.s, long);
      if (what.kind !== VILLAGE && what.kind !== FARM) {
        expect(houses).toEqual([]);
        continue;
      }
      expect(houses.length).toBeGreaterThan(0);
      expect(houses.length).toBeLessThanOrEqual(what.houses);
      most = Math.max(most, houses.length);
      for (const [i, h] of houses.entries()) {
        expect(Math.abs(h.s - what.s)).toBeLessThan(what.radius * 1.2);
        for (const o of houses.slice(i + 1)) expect(Math.abs(h.s - o.s) > long * 0.97 || Math.abs(h.a - o.a) > long * 0.71).toBe(true);
      }
    }
    expect(most).toBeGreaterThan(9);
  });

  it('smoke only where a house has kept its place', () => {
    // The lights let the houses 1, 4, 7 and 10 smoke: nearly all of them must be there.
    let [asked, found] = [0, 0];
    for (const what of everything.filter((w) => w.kind === VILLAGE && !w.church)) {
      const all = housesOf({ ...what, church: false }, 0, 9.8);
      const alone = [1, 4, 7, 10].filter((h) => h < what.houses).length;
      asked += alone;
      found += Math.min(alone, all.length);
    }
    expect(found / asked).toBeGreaterThan(0.9);
    // The chimney's end is above the roof and over the house.
    expect(CHIMNEY[1]).toBeGreaterThan(0.5);
    expect(Math.abs(CHIMNEY[0])).toBeLessThan(0.5);
  });

  it('have as many street lamps as the level lights, and lanterns round the rink', () => {
    for (const what of everything.filter((w) => w.kind === VILLAGE || w.kind === FARM)) expect(lampsAt(what, what.s, false)).toHaveLength(lampsOf(what));
    const ring = lampsAt(village({ kind: RINK, radius: 18 }), 100, false);
    expect(ring).toHaveLength(28);
    for (const l of ring) expect(((l.s - 100) / 18) ** 2 + ((l.a - 150) / (18 * 0.55)) ** 2).toBeCloseTo(1, 6);
  });

  it('are boats on the sea, and lamps beside holes in the ice on the lake', () => {
    const fleet = village({ kind: BOATS, houses: 5, church: false });
    expect(lampsAt(fleet, 0, true)).toEqual([]);
    expect(lampsAt(fleet, 0, false)).toHaveLength(5);
    const boats = boatsOf(fleet, 10);
    expect(boats).toHaveLength(5);
    for (const b of boats) expect(Math.min(Math.abs(b.turn), Math.abs(b.turn - Math.PI))).toBeLessThan(0.41);
    expect(headingOf(0.5, 0.2)).toBe(0);
    expect(boatsOf(village(), 0)).toEqual([]);
    // Their lamps are over the water and on the boat.
    for (const [x, y] of [BOAT.mast, BOAT.deck]) {
      expect(Math.abs(x)).toBeLessThan(0.5);
      expect(y).toBeGreaterThan(0.1);
    }
  });

  it('fits into the places the buffers have', () => {
    // Everything in view at once, all the way round.
    const towns = new Settlements(mostInView());
    let [houses, lamps, boats] = [0, 0, 0];
    for (let distance = 0; distance < PERIOD * 6; distance += 60) {
      towns.update(distance, Math.floor(distance / PERIOD) % 6, []);
      let [h, l, b] = [0, 0, 0];
      for (const o of towns.slots) {
        if (!o) continue;
        h += housesOf(o.what, 0, 9.8).length;
        l += lampsAt(o.what, 0, false).length;
        b += boatsOf(o.what, 0).length;
      }
      [houses, lamps, boats] = [Math.max(houses, h), Math.max(lamps, l), Math.max(boats, b)];
    }
    expect(houses).toBeLessThanOrEqual(220);
    expect(lamps).toBeLessThanOrEqual(160);
    expect(boats).toBeLessThanOrEqual(40);
  });
});

describe('the train and what stands beside the line', () => {
  it('has its windows between the ends of a carriage, the same from both sides', () => {
    const windows = windowsAlong();
    expect(windows).toHaveLength(12);
    windows.forEach((x, i) => {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(2 * CARRIAGE.half);
      if (i > 0) expect(x - windows[i - 1]!).toBeGreaterThan(1);
      expect(x + windows[11 - i]!).toBeCloseTo(2 * CARRIAGE.half, 6);
    });
    expect(CARRIAGE.pitch).toBeGreaterThan(2 * CARRIAGE.half);
    expect(CARRIAGE.walls).toHaveLength(CARRIAGE.windows.length - 1);
    CARRIAGE.walls.forEach((w, i) => expect(w > CARRIAGE.windows[i]! && w < CARRIAGE.windows[i + 1]!).toBe(true));
  });

  it('strings its wires without a gap from support to support', () => {
    const g = strandGrid({ spans: [-2, 1], steps: 5, strands: [{ up: 1, away: 2 }, { up: 3, away: 4 }] });
    const p = g.getAttribute('position');
    expect(p.count).toBe(2 * 4 * 6 * 2);
    expect(g.index!.count).toBe(2 * 4 * 5 * 6);
    for (let i = 0; i < g.index!.count; i++) expect(g.index!.getX(i)).toBeLessThan(p.count);
    // Each strip begins at a support (0) and ends at the next (1).
    const ends = Array.from({ length: p.count }, (_, i) => p.getY(i));
    expect(Math.min(...ends)).toBe(0);
    expect(Math.max(...ends)).toBe(1);
    expect(new Set(Array.from({ length: p.count }, (_, i) => p.getX(i)))).toEqual(new Set([-2, -1, 0, 1]));
  });

  it('lights whole panes, not points', () => {
    const lamps = stage.environment.layers.find((l) => l.id === 'station')!.params.lamps as Parameters<typeof panesOf>[0];
    const g = panesOf(lamps)!;
    const pane = g.getAttribute('pane');
    expect(pane.count).toBe(lamps.length * 24);
    for (let i = 0; i < pane.count; i++) {
      expect(pane.getX(i)).toBeGreaterThan(-0.51);
      expect(pane.getX(i)).toBeLessThan(1.51);
      expect(pane.getY(i)).toBeGreaterThan(-0.01);
      expect(pane.getY(i)).toBeLessThan(1.01);
      expect(lamps[pane.getW(i)]).toBeDefined();
    }
    expect(panesOf([])).toBeNull();
  });

  it('lets the headland rise out of the haze over the sea', () => {
    const g = headlandGrid(60, 4, new Noise2(17));
    const p = g.getAttribute('position');
    let top = 0;
    for (let i = 0; i < p.count; i++) {
      expect(Number.isFinite(p.getX(i) + p.getY(i))).toBe(true);
      if (i % 5 === 0) expect(p.getY(i)).toBeLessThan(0);
      top = Math.max(top, p.getY(i));
    }
    expect(top).toBeGreaterThan(60);
    expect(top).toBeLessThan(200);
    expect(SEA).toBeLessThan(0);
  });
});

describe('Night Train, built of solid things', () => {
  const held = { files: 0 };
  const named = (names: readonly string[]): Group => {
    const scene = new Group();
    names.forEach((name) => {
      const material = new MeshStandardNodeMaterial();
      material.name = name === 'LampGlass' ? 'Glass' : `${name}_paint`;
      const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
      mesh.name = name;
      scene.add(mesh);
    });
    return scene;
  };
  const model = (src: string): Group => named(src.includes('trackside') ? ['Pole', 'Lamp', 'LampGlass', 'LampPost', 'Post'] : src.includes('carriage') ? ['Body', 'Glass'] : ['Thing']);
  const factories = new Map<string, ComponentFactory>();
  const layers = new Map<string, EnvironmentComponent>();
  let ctx: EnvironmentContext;
  let time = 50;
  const run = (seconds: number, game: Record<string, number> = {}): void => {
    for (let i = 0; i < seconds * 20; i++) {
      time += 0.05;
      frameUniforms.time.value = time;
      const frame = { time, dt: 0.05, presence: 1, levels: { animation: 1 }, music: { active: true, intensity: 0.55, calm: 0, motion: 0 }, game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game } } as unknown as EnvFrame;
      for (const l of layers.values()) l.update?.(frame);
    }
  };
  /** Copies drawn now, by the name of what they are. */
  const seen = (name: string): number => {
    let n = 0;
    for (const l of layers.values()) l.object.traverseVisible((o: Object3D) => (n += o instanceof Mesh && o.name.startsWith(`night-train:${name}`) ? ((o.geometry as InstancedBufferGeometry).instanceCount ?? 1) : 0));
    return n;
  };

  beforeAll(async () => {
    frameUniforms.worldEvents.value = 1;
    nightTrain.register!({ components: { register: (c: ComponentFactory) => factories.set(c.type, c) } } as never);
    ctx = {
      stageId: 'night-train',
      scene: new Scene(),
      quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'solid' },
      uniforms: frameUniforms,
      ground: { height: () => -14, provide: () => undefined, surface: () => -14, setWaterLevel: () => undefined },
      sounds: { emit: () => undefined },
      assets: { url: () => null, loadGLTF: (src: string) => (held.files++, Promise.resolve({ scene: model(src), animations: [] })), release: () => held.files-- },
    } as unknown as EnvironmentContext;
    for (const l of stage.environment.layers) {
      const c = factories.get(l.type);
      if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
    }
  }, 30_000);
  afterAll(() => {
    for (const l of layers.values()) l.dispose();
    // What was loaded has been given back.
    expect(held.files).toBe(0);
  });

  it('draws the country with points of light only where light, snow and steam are', () => {
    run(1);
    let points = 0;
    for (const id of ['trackside', 'land', 'lighthouse', 'express', 'firs', 'church', 'station', 'engine'])
      layers.get(id)!.object.traverse((o) => (points += o instanceof Sprite ? o.count : 0));
    // In dots these layers have over a hundred thousand.
    expect(points).toBeLessThan(30_000);
    for (const id of ['firs', 'station', 'church']) layers.get(id)!.object.traverse((o) => expect(o).not.toBeInstanceOf(Sprite));
  });

  it('has a wood, a village, poles and lamps', () => {
    run(1, { progress: 0.2, daylight: 0.2 });
    expect(seen('houses')).toBeGreaterThan(4);
    expect(seen('street-lamps')).toBeGreaterThan(2);
    expect(seen('poles')).toBe(3);
    expect(seen('forest:far')).toBeGreaterThan(200);
  });

  it('changes its woods and villages in the dark of the tunnel', async () => {
    const line = await lineOf(ctx);
    const before = line.changes;
    for (const l of layers.values()) l.onGameEvent?.({ kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false } as never);
    let hidden = 0;
    for (let i = 0; i < 9; i++) {
      run(1, { progress: 0.2, daylight: 0.2 });
      hidden += line.hidden ? 1 : 0;
    }
    expect(line.changes).toBeGreaterThan(before);
    expect(hidden).toBeGreaterThan(1);
    expect(seen('forest:far')).toBeGreaterThan(50);
    releaseLine(ctx, line);
  });

  it('puts the fleet on the sea and no tree on it', () => {
    // Long enough for the last border to pass.
    run(160, { progress: 0.98, daylight: 1 });
    expect(seen('boats')).toBeGreaterThan(2);
    expect(seen('forest')).toBeLessThan(40);
  }, 30_000);

  it('knows its own layers', () => {
    expect(factories.get(housesLayer.type)).toBe(housesLayer);
    expect([...layers.keys()]).toEqual(expect.arrayContaining(['houses', 'forest', 'trackside', 'tunnel']));
  });
});
