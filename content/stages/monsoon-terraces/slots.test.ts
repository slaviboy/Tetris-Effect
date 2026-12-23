import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { DEFAULT_LAND } from './landShape';
import { riceSchema } from './rice';
import stage from './stage.json';
import slots from './slots.json';
import { EYE, inPicture, seenAt, Terraces } from './terraces';

/**
 * The places kept for models (slots.json): where each stands and walks is worked out against this
 * world's own terraces, so that a model needs nothing but its file and its size when it arrives.
 */
type Vec = readonly number[];
interface Walk { to: Vec; via?: Vec[]; closed?: boolean; speed: number; stops?: { at: number; for: number; clip?: string }[] }
interface Instance { position: Vec; yaw?: number; scale: number; snapToGround?: boolean; walk?: Walk }
interface Layer { id: string; type: string; params: { src: string; render: string; instances: Instance[]; particles?: { jitter?: number }; animation?: { clip: string } } }
interface Slot { what: string; lookFor: string; search: string[] | string; layer: Layer; events: { layer: string; action: string; params: Record<string, unknown> }[] }

const coming = slots as unknown as Slot[];
const slot = (id: string): Layer => coming.find((s) => s.layer.id === id)!.layer;
const land = new Terraces(DEFAULT_LAND);

/** Half a body's length and half its width at scale 1, for a model one unit tall. */
const BODY: Record<string, readonly [number, number]> = { buffalo: [0.8, 0.24], egrets: [0.4, 0.13], planters: [0.3, 0.22] };

/** Places along a round, half a unit apart, with the way the walker faces there. */
function round(inst: Instance): { x: number; z: number; hx: number; hz: number }[] {
  const w = inst.walk!;
  const points = [inst.position, ...(w.via ?? []), w.to].map((v) => new Vector3(v[0], 0, v[2]));
  const line = new CatmullRomCurve3(points, w.closed ?? false, 'centripetal').getSpacedPoints(60);
  return line.slice(0, -1).map((p, i) => {
    const d = line[i + 1]!.clone().sub(p).normalize();
    return { x: p.x, z: p.z, hx: d.x, hz: d.z };
  });
}
const level = (x: number, z: number): number => land.step(land.smooth(x, z));
const away = (x: number, z: number): number => Math.hypot(x - EYE.x, z - EYE.z);
const azimuth = (x: number, z: number): number => Math.abs(seenAt(x, 0, z).azimuth);

describe('the places kept for models', () => {
  it('say what each is, what to look for and how to find it', () => {
    expect(coming.map((s) => s.layer.id)).toEqual(['buffalo', 'egrets', 'egrets-flying', 'planters', 'stilt-house', 'palms', 'bamboo']);
    const here = new Set(stage.environment.layers.map((l) => l.id));
    for (const s of coming) {
      const { id } = s.layer;
      expect(s.what.length, id).toBeGreaterThan(40);
      expect(s.lookFor.length, id).toBeGreaterThan(40);
      expect(s.search.length, id).toBeGreaterThan(0);
      expect(s.layer.type, id).toBe('model');
      expect(here.has(id)).toBe(false);
      expect(s.layer.params.src, id).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      for (const e of s.events) expect(e.layer).toBe(id);
    }
    // Animals and people in dots, what stands still as it is.
    for (const id of ['buffalo', 'egrets', 'egrets-flying', 'planters']) expect(slot(id).params.render).toBe('particles');
    for (const id of ['stilt-house', 'palms', 'bamboo']) expect(slot(id).params.render).toBe('solid');
  });

  it('call only for clips the layer already plays', () => {
    for (const s of coming) {
      const known = new Set([s.layer.params.animation?.clip, ...s.layer.params.instances.flatMap((i) => (i.walk?.stops ?? []).map((q) => q.clip))]);
      for (const e of s.events) if (e.action === 'clip') expect(known.has(e.params.clip as string), `${s.layer.id}: ${String(e.params.clip)}`).toBe(true);
    }
  });
});

describe('those that wade', () => {
  it('stay in the water of one step, whichever way they face', () => {
    for (const id of ['buffalo', 'egrets', 'planters']) {
      const [half, wide] = BODY[id]!;
      slot(id).params.instances.forEach((inst, n) => {
        const way = round(inst);
        const k = level(way[0]!.x, way[0]!.z);
        let dry = 0;
        for (const p of way) {
          expect(level(p.x, p.z), `${id} ${n}`).toBe(k);
          expect(land.ground(p.x, p.z), `${id} ${n} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe('water');
          for (const [f, s] of [[half, 0], [-half, 0], [0, wide], [0, -wide]] as const) {
            const [x, z] = [p.x + (p.hx * f - p.hz * s) * inst.scale, p.z + (p.hz * f + p.hx * s) * inst.scale];
            if (land.ground(x, z) !== 'water' || level(x, z) !== k) dry++;
          }
        }
        // A tail or a bent neck may hang over the bank for a moment.
        expect(dry / (way.length * 4), `${id} ${n}`).toBeLessThan(0.08);
      });
    }
  });

  it('are beside the board, in the picture and in sight', () => {
    for (const id of ['buffalo', 'egrets', 'planters'])
      slot(id).params.instances.forEach((inst, n) => {
        for (const p of round(inst)) {
          const y = land.height(p.x, p.z);
          expect(azimuth(p.x, p.z), `${id} ${n}`).toBeGreaterThan(20.5);
          expect(azimuth(p.x, p.z), `${id} ${n}`).toBeLessThan(35);
          expect(inPicture(y, p.z), `${id} ${n}`).toBeGreaterThan(-0.95);
          expect(land.inSight(p.x, y + 0.6 * inst.scale, p.z), `${id} ${n}`).toBe(true);
        }
      });
  });

  it('cannot walk into each other', () => {
    const all = ['buffalo', 'egrets', 'planters'].flatMap((id) => slot(id).params.instances.map((inst, n) => ({ name: `${id} ${n}`, half: BODY[id]![0] * inst.scale, way: round(inst) })));
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i]!, all[j]!];
        let least = Infinity;
        for (const p of a.way) for (const q of b.way) least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z));
        // Whole rounds apart, or at least so far that two bodies side by side do not touch.
        expect(least, `${a.name} and ${b.name}`).toBeGreaterThan(Math.min(a.half, b.half) * 0.9);
      }
  });

  it('have open water kept for them where the rice would stand in their way', () => {
    const { fallow } = riceSchema.parse({});
    const [bx, bz, radius] = fallow[0]!;
    for (const inst of slot('buffalo').params.instances.slice(0, 2)) for (const p of round(inst)) expect(Math.hypot(p.x - bx, p.z - bz)).toBeLessThan(radius);
    const house = slot('stilt-house').params.instances[0]!.position;
    expect(Math.hypot(house[0]! - fallow[1]![0], house[2]! - fallow[1]![1])).toBeLessThan(2);
  });
});

describe('the egrets in the air', () => {
  it('fly round the hills clear of the ground and of the board', () => {
    for (const [n, inst] of slot('egrets-flying').params.instances.entries()) {
      const w = inst.walk!;
      const points = [inst.position, ...(w.via ?? []), w.to].map((v) => new Vector3(v[0], v[1], v[2]));
      for (const p of new CatmullRomCurve3(points, true, 'centripetal').getSpacedPoints(160)) {
        expect(p.y - land.height(p.x, p.z), `egret ${n}`).toBeGreaterThan(3);
        expect(azimuth(p.x, p.z), `egret ${n}`).toBeGreaterThan(20);
      }
      expect(inst.snapToGround).toBe(false);
    }
  });
});

describe('what stands', () => {
  it('stands on a bank or in its pond, beside the board, on both hills', () => {
    for (const id of ['palms', 'bamboo']) {
      const places = slot(id).params.instances.map((i) => i.position);
      for (const p of places) {
        expect(land.ground(p[0]!, p[2]!), `${id} at ${p[0]}, ${p[2]}`).toBe('bank');
        expect(azimuth(p[0]!, p[2]!), `${id} at ${p[0]}, ${p[2]}`).toBeGreaterThan(24);
        // A trunk stands on something: the ground a step aside on the bank is the same.
        expect(Math.abs(land.height(p[0]!, p[2]!) - land.levels[level(p[0]!, p[2]!)]!)).toBeLessThan(DEFAULT_LAND.bank.height + 1e-6);
      }
      expect(places.some((p) => p[0]! < 0) && places.some((p) => p[0]! > 0)).toBe(true);
    }
    const house = slot('stilt-house').params.instances[0]!;
    expect(land.ground(house.position[0]!, house.position[2]!)).toBe('water');
    expect(land.inSight(house.position[0]!, land.height(house.position[0]!, house.position[2]!) + 6, house.position[2]!)).toBe(true);
  });

  it('is no taller than the picture and frames it', () => {
    for (const id of ['palms', 'bamboo', 'stilt-house'])
      for (const inst of slot(id).params.instances) {
        const [x, , z] = inst.position as [number, number, number];
        const top = Math.atan2(land.height(x, z) + inst.scale - EYE.y, away(x, z)) * (180 / Math.PI);
        expect(top, `${id} at ${x}, ${z}`).toBeLessThan(12);
      }
  });

  it('does not stand in anyone’s way', () => {
    const still = ['palms', 'bamboo'].flatMap((id) => slot(id).params.instances.map((i) => i.position));
    for (const id of ['buffalo', 'egrets', 'planters'])
      for (const inst of slot(id).params.instances)
        for (const p of round(inst)) for (const s of still) expect(Math.hypot(p.x - s[0]!, p.z - s[2]!), `${id} and the tree at ${s[0]}, ${s[2]}`).toBeGreaterThan(1.5);
  });
});
