import { describe, expect, it } from 'vitest';
import assets from './assets.json';
import { clearHalf, FLOOR, PUDDLES, TREES } from './grove';
import living from './living.json';
import { CLEAR_FAR, EYE } from './motion';
import slots from './slots.json';
import stage from './stage.json';
import { monarchSwarm } from './swarm';

type Layer = (typeof stage.environment.layers)[number];
const layer = (id: string): Layer => stage.environment.layers.find((l) => l.id === id) as Layer;
interface Instance {
  readonly position: readonly number[];
  readonly scale?: number;
  readonly pass?: boolean;
  readonly walk?: { readonly to: readonly number[]; readonly via?: readonly (readonly number[])[] };
}
const slot = (id: string): readonly Instance[] => slots.find((s) => s.layer.id === id)!.layer.params.instances as readonly Instance[];
const trunks = TREES.filter((t) => !t.spray);

describe('the places for the models', () => {
  it('put a fir exactly under every tree the monarchs cover, as tall as the grove takes it to be', () => {
    const firs = slot('firs');
    expect(firs).toHaveLength(trunks.length);
    trunks.forEach((t, i) => {
      const fir = firs[i]!;
      expect(Math.hypot(fir.position[0]! - t.x, fir.position[2]! - t.z)).toBeLessThan(0.1);
      // `y` counts from the ground under it.
      expect(fir.position[1]).toBe(0);
      expect(fir.scale).toBe(t.height);
    });
  });

  it('keep out of the space behind and beside the board', () => {
    for (const s of slots) {
      for (const i of s.layer.params.instances as readonly Instance[]) {
        if (i.pass) continue;
        const stops = [i.position, ...(i.walk?.via ?? []), ...(i.walk ? [i.walk.to] : [])];
        for (const [x, , z] of stops as [number, number, number][]) {
          if (Math.hypot(x, EYE.z - z) < 165) expect(Math.abs(x), `${s.layer.id} at ${x}, ${z}`).toBeGreaterThan(clearHalf(z));
          else expect(Math.abs(x) / (EYE.z - z)).toBeGreaterThan(CLEAR_FAR * 0.7);
        }
      }
    }
  });

  it('leave the wet ground to those who drink there', () => {
    for (const id of ['snags', 'ferns', 'logs', 'young-firs']) {
      for (const { position } of slot(id)) {
        for (const p of PUDDLES) expect(((position[0]! - p.x) / p.rx) ** 2 + ((position[2]! - p.z) / p.rz) ** 2, `${id} at ${position.join(', ')}`).toBeGreaterThan(1);
      }
    }
  });

  it('say what to look for, and stand in the same haze as the rest', () => {
    const haze = layer('monarchs').params.haze;
    for (const s of slots) {
      expect(s.what.length).toBeGreaterThan(60);
      expect(s.lookFor).toMatch(/CC0/);
      expect(s.search).toHaveLength(3);
      expect(s.layer.params.haze).toEqual(haze);
    }
    expect(new Set(slots.map((s) => s.layer.id)).size).toBe(slots.length);
  });
});

describe('the floor', () => {
  it('is dark under the near and middle trees and where it is wet', () => {
    const pools = (layer('floor').params as unknown as { shade: { at: [number, number]; radius: number }[] }).shade;
    const pool = (x: number, z: number): boolean => pools.some((s) => Math.hypot(s.at[0] - x, s.at[1] - z) < s.radius * 0.3);
    for (const t of trunks) if (t.size !== 'far') expect(pool(t.x, t.z), t.id).toBe(true);
    for (const p of PUDDLES) expect(pool(p.x, p.z), p.tree).toBe(true);
  });

  it('is where the grove takes it to be', () => {
    const height = (layer('floor').params as unknown as { height: { base: number; layers: { amplitude: number; band?: object }[] } }).height;
    expect(height.base).toBe(FLOOR);
    // Level enough near by that the insects on the ground are not under it.
    for (const l of height.layers) if (!l.band) expect(l.amplitude).toBeLessThan(1.5);
  });
});

describe('the world', () => {
  it('has one haze: what stands in it fades into the same air', () => {
    const hazes = ['floor', 'litter', 'monarchs'].map((id) => layer(id).params.haze);
    for (const h of hazes) expect(h).toEqual(hazes[0]);
    expect(monarchSwarm.schema.parse({}).haze).toEqual(hazes[0]);
  });

  it('is night by itself: what the sun lights waits for it', () => {
    const bound = (id: string): string[] => layer(id).bind.map((b: { feature: string; target: string }) => `${b.feature} ${b.target}`);
    expect(bound('rays-left')).toContain('game.night intensity');
    expect(bound('rays-right')).toContain('game.night intensity');
    expect(bound('sky')).toEqual(['game.night dusk', 'game.night stars']);
    expect(bound('floor')).toEqual(['game.night light']);
  });

  it('keeps the blocks its only bright orange before the board: cool behind it, tangerine in it', () => {
    const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number];
    for (const c of Object.values(stage.blocks.palette)) {
      const [r, g, b] = rgb(c);
      expect(r).toBeGreaterThan(g * 1.4);
      expect(g).toBeGreaterThan(b * 1.6);
    }
    for (const c of [stage.fog.color, stage.backdrop.top, stage.backdrop.bottom, stage.backdrop.glow, layer('monarchs').params.haze!.color]) {
      const [r, g, b] = rgb(c);
      expect(Math.max(g, b)).toBeGreaterThan(r);
    }
  });

  it('answers the music on several time scales, and never the beat with light', () => {
    const roles = new Set(living.music.map((m) => m.role));
    for (const role of ['large', 'mid', 'fine', 'section']) expect(roles).toContain(role);
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    // What follows an accent is a few edges that catch the light, nothing global.
    for (const m of living.music) if (['beat', 'accent', 'downbeat'].includes(m.drive)) expect(m.target).toBe('glints');
    const ids = new Set(stage.environment.layers.map((l) => l.id));
    for (const r of [...living.music, ...living.events]) expect(ids).toContain(r.layer);
  });

  it('names every file it is made of', () => {
    const files = assets.files.map((f) => f.path);
    for (const f of ['stage.ts', 'anatomy.ts', 'grove.ts', 'motion.ts', 'light.ts', 'director.ts', 'swarm.ts', 'undergrowth.ts', 'music/main.ts']) expect(files).toContain(f);
    expect(files).toContain(stage.thumbnail);
    expect(new Set(files).size).toBe(files.length);
  });
});
