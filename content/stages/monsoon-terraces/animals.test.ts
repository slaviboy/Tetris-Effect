import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { DEFAULT_LAND } from './landShape';
import living from './living.json';
import { riceSchema } from './rice';
import stage from './stage.json';
import { EYE, inPicture, seenAt, Terraces } from './terraces';

/** The animals, the house and the trees, which are models, against the terraces they were laid out for. */
type Vec = readonly number[];
interface Walk { to: Vec; via?: Vec[]; closed?: boolean; speed: number; stops?: { at: number; for: number; clip?: string }[] }
interface Instance { position: Vec; yaw?: number; scale: number; snapToGround?: boolean; walk?: Walk }
interface Layer {
  id: string;
  type: string;
  params: { src: string; render: string; recenter?: boolean; instances: Instance[]; particles?: { jitter?: number }; animation?: { clip: string }; materials?: { match: string }[] };
  bind?: { target: string; feature: string }[];
}
const models = (stage.environment.layers as unknown as Layer[]).filter((l) => l.type === 'model');
const layer = (id: string): Layer => models.find((l) => l.id === id)!;
const events = living.events as { layer: string; on: string; action: string; params?: Record<string, unknown> }[];
const land = new Terraces(DEFAULT_LAND);

/** How tall each one is in its file; a scale of 1 is this many units in the world. */
const TALL: Readonly<Record<string, number>> = { buffalo: 1.35, ibises: 1.25, 'stilt-house': 100.1, palms: 6.284, 'palms-leaning': 5.675, bamboo: 2.616 };
/** Half the buffalo's length and half its width, and how high its mouth stays above its feet when it grazes. */
const BODY = { half: 1.08, wide: 0.33, mouth: 0.1 } as const;
/** Where the ibis sets its feet down in the round its clip walks, x and z in its own units. */
const FEET = [[0.58, -0.18], [0.47, 0.03], [0.54, 0.54], [0.48, 0.99], [0.53, 1.32], [0.25, 1.4], [-0.01, 1.49], [-0.32, 1.12], [-0.57, 0.83], [-0.49, 0.4], [-0.57, 0.17], [-0.54, -0.25], [-0.34, -0.71], [-0.2, -1.08], [0.37, -1.08], [0.71, -0.78], [0.49, -0.35]] as const;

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
/** What a yaw makes of a place in a model's own units. */
function placed(inst: Instance, x: number, z: number): { x: number; z: number } {
  const [c, s] = [Math.cos(((inst.yaw ?? 0) * Math.PI) / 180), Math.sin(((inst.yaw ?? 0) * Math.PI) / 180)];
  return { x: inst.position[0]! + (x * c + z * s) * inst.scale, z: inst.position[2]! + (z * c - x * s) * inst.scale };
}
const steps = (inst: Instance): { x: number; z: number }[] => FEET.map(([x, z]) => placed(inst, x, z));
const level = (x: number, z: number): number => land.step(land.smooth(x, z));
const away = (x: number, z: number): number => Math.hypot(x - EYE.x, z - EYE.z);
const azimuth = (x: number, z: number): number => Math.abs(seenAt(x, 0, z).azimuth);

describe('the models of this world', () => {
  it('are drawn in dots when they live, and as they are when they stand', () => {
    expect(models.map((l) => l.id)).toEqual(['buffalo', 'ibises', 'ibises-flying', 'stilt-house', 'palms', 'palms-leaning', 'bamboo']);
    for (const l of models) expect(l.params.render, l.id).toBe(['buffalo', 'ibises', 'ibises-flying'].includes(l.id) ? 'particles' : 'solid');
  });

  it('are called only for clips they already play', () => {
    for (const l of models) {
      const known = new Set([l.params.animation?.clip, ...l.params.instances.flatMap((i) => (i.walk?.stops ?? []).map((q) => q.clip))]);
      for (const e of events) if (e.layer === l.id && e.action === 'clip') expect(known.has(e.params!.clip as string), `${l.id}: ${String(e.params!.clip)}`).toBe(true);
    }
  });
});

describe('those that wade', () => {
  it('keep a buffalo in the water of one step, whichever way it faces, its mouth at the water when it grazes', () => {
    layer('buffalo').params.instances.forEach((inst, n) => {
      const way = round(inst);
      const k = level(way[0]!.x, way[0]!.z);
      let dry = 0;
      for (const p of way) {
        expect(level(p.x, p.z), `buffalo ${n}`).toBe(k);
        expect(land.ground(p.x, p.z), `buffalo ${n} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe('water');
        for (const [f, s] of [[BODY.half, 0], [-BODY.half, 0], [0, BODY.wide], [0, -BODY.wide]] as const) {
          const [x, z] = [p.x + (p.hx * f - p.hz * s) * inst.scale, p.z + (p.hz * f + p.hx * s) * inst.scale];
          if (land.ground(x, z) !== 'water' || level(x, z) !== k) dry++;
        }
      }
      // A tail or a bent neck may hang over the bank for a moment.
      expect(dry / (way.length * 4), `buffalo ${n}`).toBeLessThan(0.08);
      const mouth = inst.position[1]! + BODY.mouth * inst.scale;
      expect(mouth, `buffalo ${n}`).toBeLessThan(0);
      expect(mouth, `buffalo ${n}`).toBeGreaterThan(-0.3);
      for (const v of [...inst.walk!.via!, inst.walk!.to]) expect(v[1]).toBe(inst.position[1]);
    });
  });

  it('let every ibis set all its feet down in the water of one step', () => {
    const { instances, recenter } = layer('ibises').params;
    // The round is measured from the file's own origin.
    expect(recenter).toBe(false);
    instances.forEach((inst, n) => {
      const k = level(inst.position[0]!, inst.position[2]!);
      for (const f of steps(inst)) {
        expect(land.ground(f.x, f.z), `ibis ${n} at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`).toBe('water');
        expect(level(f.x, f.z), `ibis ${n}`).toBe(k);
      }
    });
  });

  it('are beside the board, in the picture and in sight', () => {
    const all = [...layer('buffalo').params.instances.map((i) => ({ i, at: round(i) as { x: number; z: number }[], tall: TALL.buffalo! })), ...layer('ibises').params.instances.map((i) => ({ i, at: steps(i), tall: TALL.ibises! }))];
    all.forEach(({ i, at, tall }, n) => {
      for (const p of at) {
        const y = land.height(p.x, p.z);
        expect(azimuth(p.x, p.z), `${n}`).toBeGreaterThan(20.5);
        expect(azimuth(p.x, p.z), `${n}`).toBeLessThan(35);
        expect(inPicture(y, p.z), `${n}`).toBeGreaterThan(-0.95);
        expect(land.inSight(p.x, y + 0.6 * tall * i.scale, p.z), `${n}`).toBe(true);
      }
    });
  });

  it('cannot walk into each other', () => {
    const all = [
      ...layer('buffalo').params.instances.map((i, n) => ({ name: `buffalo ${n}`, room: BODY.half * i.scale, way: round(i) as { x: number; z: number }[] })),
      ...layer('ibises').params.instances.map((i, n) => ({ name: `ibis ${n}`, room: 0.45 * i.scale, way: steps(i) })),
    ];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i]!, all[j]!];
        let least = Infinity;
        for (const p of a.way) for (const q of b.way) least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z));
        // Whole rounds apart, or at least so far that two bodies side by side do not touch.
        expect(least, `${a.name} and ${b.name}`).toBeGreaterThan(Math.min(a.room, b.room) * 0.9);
      }
  });

  it('have open water kept for them where the rice would stand in their way', () => {
    const { fallow } = riceSchema.parse({});
    const [bx, bz, radius] = fallow[0]!;
    for (const inst of layer('buffalo').params.instances.slice(0, 2)) for (const p of round(inst)) expect(Math.hypot(p.x - bx, p.z - bz)).toBeLessThan(radius);
    const house = layer('stilt-house').params.instances[0]!.position;
    expect(Math.hypot(house[0]! - fallow[1]![0], house[2]! - fallow[1]![1])).toBeLessThan(2);
  });
});

describe('the ibises in the air', () => {
  it('fly round the hills clear of the ground and of the board, and look where they fly', () => {
    for (const [n, inst] of layer('ibises-flying').params.instances.entries()) {
      const w = inst.walk!;
      const points = [inst.position, ...(w.via ?? []), w.to].map((v) => new Vector3(v[0], v[1], v[2]));
      for (const p of new CatmullRomCurve3(points, true, 'centripetal').getSpacedPoints(160)) {
        expect(p.y - land.height(p.x, p.z), `ibis ${n}`).toBeGreaterThan(3);
        expect(azimuth(p.x, p.z), `ibis ${n}`).toBeGreaterThan(20);
      }
      expect(inst.snapToGround).toBe(false);
      // The file looks along -z.
      expect(inst.yaw).toBe(180);
    }
  });

  it('are there while the others are gone, and no longer', () => {
    for (const on of ['clear>=3', 'section:break']) {
      const gone = events.find((e) => e.layer === 'ibises' && e.on === on)!;
      const flying = events.find((e) => e.layer === 'ibises-flying' && e.on === on)!;
      expect([gone.action, flying.action]).toEqual(['hide', 'reveal']);
      expect(gone.params!.hold).toBeGreaterThan(flying.params!.hold as number);
    }
  });
});

describe('what stands', () => {
  const trees = ['palms', 'palms-leaning', 'bamboo'];

  it('stands on a bank or in its pond, beside the board, on both hills', () => {
    for (const id of trees) {
      const places = layer(id).params.instances.map((i) => i.position);
      for (const p of places) {
        expect(land.ground(p[0]!, p[2]!), `${id} at ${p[0]}, ${p[2]}`).toBe('bank');
        expect(azimuth(p[0]!, p[2]!), `${id} at ${p[0]}, ${p[2]}`).toBeGreaterThan(24);
        // A trunk stands on something: the ground a step aside on the bank is the same.
        expect(Math.abs(land.height(p[0]!, p[2]!) - land.levels[level(p[0]!, p[2]!)]!)).toBeLessThan(DEFAULT_LAND.bank.height + 1e-6);
      }
      expect(places.some((p) => p[0]! < 0) && places.some((p) => p[0]! > 0), id).toBe(true);
    }
    const house = layer('stilt-house').params.instances[0]!;
    expect(land.ground(house.position[0]!, house.position[2]!)).toBe('water');
    expect(land.inSight(house.position[0]!, land.height(house.position[0]!, house.position[2]!) + 6, house.position[2]!)).toBe(true);
    // The panes set into its walls carry the name that is lit.
    expect(new RegExp(layer('stilt-house').params.materials![0]!.match).test('window')).toBe(true);
  });

  it('is no taller than the picture and frames it', () => {
    for (const id of [...trees, 'stilt-house'])
      for (const inst of layer(id).params.instances) {
        const [x, , z] = inst.position as [number, number, number];
        const top = Math.atan2(land.height(x, z) + TALL[id]! * inst.scale - EYE.y, away(x, z)) * (180 / Math.PI);
        expect(top, `${id} at ${x}, ${z}`).toBeLessThan(12);
      }
  });

  it('leans out over the water, towards the valley, and not into the board', () => {
    for (const inst of layer('palms-leaning').params.instances) {
      // Its crown hangs over a place 1.8 units along its own -x.
      const crown = placed(inst, -1.8, 0);
      expect(Math.abs(crown.x)).toBeLessThan(Math.abs(inst.position[0]!) - 3);
      expect(azimuth(crown.x, crown.z)).toBeGreaterThan(23);
    }
    for (const id of ['palms', 'palms-leaning']) expect(layer(id).params.recenter).toBe(false);
  });

  it('does not stand in anyone’s way', () => {
    const still = trees.flatMap((id) => layer(id).params.instances.map((i) => i.position));
    const ways = [...layer('buffalo').params.instances.map((i) => round(i) as { x: number; z: number }[]), ...layer('ibises').params.instances.map(steps)];
    for (const way of ways) for (const p of way) for (const s of still) expect(Math.hypot(p.x - s[0]!, p.z - s[2]!), `the tree at ${s[0]}, ${s[2]}`).toBeGreaterThan(1.5);
  });
});
