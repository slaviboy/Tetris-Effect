import { Group } from 'three/webgpu';
import { cameraPosition, dot, float, floor, fract, fwidth, max, mix, normalize, positionGeometry, smoothstep, step, uv, varying, vec3 } from 'three/tsl';
import { disposeKinds, floatUniform, frameUniforms, modelCopies, modelKinds, z, zColor, type ComponentFactory, type CopyNodes, type CopyPlace, type CopySurface, type KindOptions } from '@prismfall/sdk';
import { solidLight } from './bodies';
import { SEA, VIEW, groundHeight, regionAtNumber, swellAt } from './country';
import { hash2, num, type Num } from './maths';
import { BOATS, FARM, RINK, VILLAGE, type Settlement } from './settlements';
import { as, inSight, lampsByDay, lineOf, node, paint, real, releaseLine, tick, type F, type Line, type V3 } from './shared';

/** How long a house is unless the manifest says otherwise, and where its chimney ends (shares of that length, before it is turned). */
export const HOUSE_LENGTH = 9.8;
export const CHIMNEY = [-0.146, 0.65, 0.028] as const;
/** A street lamp's glass over the ground, a lantern's around the rink; the lamp in the kit stands at x = 10 and has its glass at 1.96. */
export const LAMP_HEIGHT = 2.74;
const RINK_LAMP = 1.5;
const KIT_LAMP = { x: 10, glass: 1.96 } as const;
/** A fishing boat: its length, how much of that lies under water, and its two lights (shares of its length: along it, over the water). */
export const BOAT = { length: 11.5, draught: 0.066, mast: [0.031, 0.37], deck: [-0.17, 0.17] } as const;

const schema = z.object({
  /** The house, and a lighter one for villages further away than `far`. */
  src: z.string().default('/content/shared/creatures/russian-cabin.glb'),
  farSrc: z.string().default('/content/shared/creatures/russian-cabin-far.glb'),
  far: z.number().positive().default(120),
  /** Street lamps and the lanterns of the rink; the boats of the fishing fleet. */
  kit: z.string().default('/content/shared/creatures/night-trackside.glb'),
  boat: z.string().default('/content/shared/creatures/fishing-boat.glb'),
  /** How long a house is, in units. */
  length: z.number().positive().default(HOUSE_LENGTH),
  /** What some of them are painted with; the others show their wood. */
  paints: z.array(zColor).min(1).default(['#ffffff', '#b0402c', '#ffffff', '#c98a3a', '#ffffff', '#5a7a62']),
  windows: zColor.default('#ffac4e'),
  lamps: zColor.default('#ffd49a'),
  light: z.number().min(0).default(1.5),
  calm: z.number().min(0).max(1).default(0.12),
});
type Params = z.infer<typeof schema>;

export interface House {
  /** Along the line (as its settlement counts it) and away from it. */
  readonly s: number;
  readonly a: number;
  /** The way its long wall looks: 0 at us (radians). */
  readonly turn: number;
  readonly seed: number;
}

const roll = (a: number, b: number): number => (hash2(num(a), num(b)) as Num).value;
const deepOf = (what: Pick<Settlement, 'radius'>): number => Math.min(what.radius * 0.5, 16);

/** Where the houses (or boats) of a place would be: the twin of the formulas in lights.ts, so that what shines belongs to what stands there. */
function berth(what: Settlement, h: number): { x: number; a: number; r1: number; r2: number; r3: number } {
  const deep = deepOf(what);
  const rows = Math.max(Math.floor((what.houses + 2) / 3), 1);
  const [r1, r2, r3] = [roll(h, what.seed * 977), roll(what.seed * 613, h + 31), roll(h + 57, what.seed * 311)];
  const street = (h % 3) - 1;
  const t = ((Math.floor(h / 3) + 0.5) / rows) * 2 - 1;
  const x = t * what.radius + (r1 - 0.5) * what.radius * 0.3 + (rows === 1 ? street * what.radius * 0.62 : 0);
  return { x, a: street * deep * 0.62 + (r2 - 0.5) * deep * 0.4 + t * t * (what.seed - 0.5) * deep, r1, r2, r3 };
}

/**
 * Where the houses of a place stand: along three bent streets. A house takes room, so one that
 * would stand in another is left out; those whose chimneys smoke are asked first.
 */
export function housesOf(what: Settlement, s: number, length: number): House[] {
  if (what.kind !== VILLAGE && what.kind !== FARM) return [];
  const order = Array.from({ length: what.houses }, (_, h) => h).sort((a, b) => (a % 3 === 1 && a < 11 ? 0 : 1) - (b % 3 === 1 && b < 11 ? 0 : 1) || a - b);
  const stood: House[] = [];
  for (const h of order) {
    const { x, a, r1, r2, r3 } = berth(what, h);
    const place = { s: s + x, a: what.a + a };
    // The church stands behind the houses, near the middle.
    const church = what.church && Math.hypot(x - (what.seed - 0.5) * what.radius * 0.7, a - deepOf(what) * 0.86) < length * 1.1;
    if (church || stood.some((o) => Math.abs(o.s - place.s) < length * 0.98 && Math.abs(o.a - place.a) < length * 0.72)) continue;
    // Most turn their long wall to the street, some the gable.
    stood.push({ ...place, turn: (r1 - 0.5) * 0.9 + (r3 > 0.66 ? Math.PI / 2 : 0) + (r2 > 0.5 ? Math.PI : 0), seed: r3 });
  }
  return stood;
}

/** The lamps of a place: along its middle street, around the rink, beside the holes in the lake's ice. */
export function lampsAt(what: Settlement, s: number, atSea: boolean): { s: number; a: number; glass: number }[] {
  if (what.kind === RINK) return Array.from({ length: 28 }, (_, n) => ({ s: s + Math.cos((n * Math.PI) / 14) * what.radius, a: what.a + Math.sin((n * Math.PI) / 14) * what.radius * 0.55, glass: RINK_LAMP }));
  if (what.kind === BOATS) return atSea ? [] : Array.from({ length: what.houses }, (_, h) => ({ s: s + berth(what, h).x, a: what.a + berth(what, h).a * 1.5, glass: LAMP_HEIGHT }));
  if (what.kind !== VILLAGE && what.kind !== FARM) return [];
  const many = Math.min(16, 1 + Math.floor(what.houses * 0.36));
  const deep = deepOf(what);
  return Array.from({ length: many }, (_, j) => {
    const t = ((j + 0.5) / many) * 2 - 1;
    return { s: s + t * what.radius * 1.02, a: what.a + deep * 0.31 + t * t * (what.seed - 0.5) * deep, glass: LAMP_HEIGHT };
  });
}

/** Which way a boat lies: its bow to the right or to the left, a little off. */
export const headingOf = (r2: number, r3: number): number => (r2 - 0.5) * 0.8 + (r3 > 0.5 ? Math.PI : 0);
export const boatsOf = (what: Settlement, s: number): House[] =>
  what.kind !== BOATS
    ? []
    : Array.from({ length: what.houses }, (_, h) => {
        const { x, a, r1, r2, r3 } = berth(what, h);
        return { s: s + x, a: what.a + a * 1.5, turn: headingOf(r2, r3), seed: r1 };
      });

/** What people have built, in the places whose lights are drawn by the layer before it: log houses with snow on their roofs and light in their panes, lamps, a fishing fleet. */
export const housesLayer: ComponentFactory<Params> = {
  type: 'nightTrainHouses',
  version: 1,
  description: 'Log houses, street lamps and fishing boats, while things are drawn as 3D models (after the layer nightTrainLights, whose places they stand in).',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const group = new Group();
    group.name = 'night-train:houses';
    if (ctx.quality.objects !== 'solid') return { object: group, reactive: {}, dispose: () => releaseLine(ctx, line) };

    const files = [p.src, p.farSrc, p.kit, p.boat];
    const [near, distant, kit, boat] = (await Promise.all(files.map((src) => ctx.assets.loadGLTF(src)))).map((g) => g.scene);
    const kind = (from: typeof near, options: KindOptions) => modelKinds(from!, options)[0]!;
    const lampParts: KindOptions = { unit: 'metre', origin: 'keep' };
    const kinds = {
      house: kind(near, { unit: 'width' }),
      far: kind(distant, { unit: 'width' }),
      lamp: kind(kit, { ...lampParts, include: '^Lamp$|^LampPost|Oil_Lamp' }),
      glass: kind(kit, { ...lampParts, include: '^LampGlass|^Glass$' }),
      boat: kind(boat, { unit: 'width' }),
    };
    /** How far the place the buffers count from lies behind by now. */
    const shift = floatUniform(0);
    const carried = as<V3>(vec3(shift, 0, 0));
    const night = lampsByDay(line.u.hour);
    const houses = modelCopies([{ kind: kinds.house, places: [], room: 60 }, { kind: kinds.far, places: [], room: 220 }], {
      position: (c) => as<V3>(c.home.add(carried)),
      light: houseLight(line, p),
      name: 'night-train:houses',
    });
    const lampAt = (c: CopyNodes): V3 => as<V3>(c.home.sub(vec3(c.scale.mul(KIT_LAMP.x), 0, 0)).add(carried));
    const lamps = modelCopies([{ kind: kinds.lamp, places: [], room: 160 }], {
      position: lampAt,
      light: (c) => solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(c.albedo.mul(1.6)), snow: 1, gloss: 0.3, calm: p.calm }),
      name: 'night-train:street-lamps',
    });
    const glasses = modelCopies([{ kind: kinds.glass, places: [], room: 160 }], {
      position: lampAt,
      light: (c) => solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(vec3(0.05, 0.05, 0.05)), calm: p.calm, glow: as<V3>(paint(p.lamps).mul(1.7).mul(night)) }),
      name: 'night-train:street-lamps:glass',
    });
    const time = as<F>(frameUniforms.time);
    const boats = modelCopies([{ kind: kinds.boat, places: [], room: 40 }], {
      // They ride the swell, and nod a little on it.
      position: (c) => {
        const x = as<F>(c.foot.x.add(shift));
        const swell = swellAt(real(as<F>(x.add(line.u.along))), real(as<F>(c.foot.z.negate())), real(time));
        const body = c.home.sub(c.foot);
        const nod = body.x.mul(node(swell.hs)).mul(0.8).sub(body.z.mul(node(swell.ha)).mul(0.8));
        return as<V3>(vec3(x.add(node(swell.ds)), c.foot.y.add(node(swell.dy)).add(nod), c.foot.z).add(body));
      },
      light: (c) => {
        // The lamp at the masthead shines down on the deck, and there is light in the wheelhouse.
        const g = varying(as<V3>(positionGeometry));
        const room = step(0.1, g.x).mul(step(g.x, 0.235)).mul(step(0.19, g.y)).mul(step(g.y, 0.262)).mul(step(dot(c.albedo, vec3(0.33, 0.33, 0.33)), 0.12));
        const down = max(c.normal.y, 0).mul(smoothstep(0.3, 0, g.x.sub(0.03).abs())).mul(0.22).mul(step(0.08, g.y));
        const glow = paint(p.windows).mul(room.mul(1.25)).add(paint(p.lamps).mul(c.albedo).mul(down)).mul(night);
        return solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(c.albedo.mul(0.9)), snow: 0.35, gloss: 0.12, edge: 0.4, calm: p.calm, glow: as<V3>(glow) });
      },
      name: 'night-train:boats',
    });
    const all = [houses, lamps, glasses, boats];
    group.add(...all.map((c) => c.object));
    const stands = { house: houses.stands[0]!, far: houses.stands[1]!, lamp: lamps.stands[0]!, glass: glasses.stands[0]!, boat: boats.stands[0]! };

    /** The ground at a place, as it is seen now. */
    const groundAt = (s: number, a: number): number => value(groundHeight(num(s), num(a), num(regionAtNumber(s - line.journey.distance, a + VIEW, line.journey.from, line.frontsInView)), line.read));
    /** What a settlement has built, worked out once, while it lies outside the picture. */
    const build = (what: Settlement, s: number): Record<keyof typeof stands, CopyPlace[]> => {
      const atSea = Math.round(regionAtNumber(s - line.journey.distance, what.a + VIEW, line.journey.from, line.frontsInView)) % 6 === 5;
      const out: Record<keyof typeof stands, CopyPlace[]> = { house: [], far: [], lamp: [], glass: [], boat: [] };
      const r = p.length * 0.36;
      for (const h of housesOf(what, s, p.length)) {
        const y = Math.min(...[[0, 0], [-r, -0.7 * r], [r, -0.7 * r], [-r, 0.7 * r], [r, 0.7 * r]].map(([ds, da]) => groundAt(h.s + ds!, h.a + da!))) - 0.12;
        out[h.a > p.far ? 'far' : 'house'].push({ x: h.s, y, z: -h.a, yaw: h.turn, scale: p.length * (0.92 + 0.2 * h.seed), data: [h.seed, what.lit, h.a, 0] });
      }
      for (const l of lampsAt(what, s, atSea)) {
        const place = { x: l.s, y: groundAt(l.s, l.a), z: -l.a, scale: l.glass / KIT_LAMP.glass };
        out.lamp.push(place);
        out.glass.push(place);
      }
      if (atSea) for (const b of boatsOf(what, s)) out.boat.push({ x: b.s, y: SEA - BOAT.draught * BOAT.length, z: -b.a, yaw: b.turn, scale: BOAT.length });
      return out;
    };
    const known = new Map<object, Record<keyof typeof stands, CopyPlace[]>>();
    let seen = -1;
    let origin = 0;
    const settle = (): void => {
      const towns = line.settlements;
      if (!towns || towns.version === seen) return;
      seen = towns.version;
      origin = line.journey.distance;
      const held = towns.slots.filter((o) => o !== null);
      for (const o of known.keys()) if (!held.includes(o as (typeof held)[number])) known.delete(o);
      const fill = { house: 0, far: 0, lamp: 0, glass: 0, boat: 0 };
      for (const o of held) {
        let own = known.get(o);
        if (!own) known.set(o, (own = build(o.what, o.s)));
        for (const key of Object.keys(stands) as (keyof typeof stands)[]) for (const place of own[key]) if (fill[key] < stands[key].room) stands[key].set(fill[key]++, { ...place, x: place.x - origin });
      }
      for (const key of Object.keys(stands) as (keyof typeof stands)[]) stands[key].show(fill[key]);
    };
    const sight = inSight(line, group);
    return {
      object: group,
      reactive: {},
      update(frame) {
        tick(line, frame);
        settle();
        shift.value = origin - line.journey.distance;
        sight.look();
      },
      setPresence(v) {
        for (const c of all) c.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        for (const c of all) c.dispose();
        disposeKinds(Object.values(kinds));
        for (const src of files) ctx.assets.release(src);
        releaseLine(ctx, line);
      },
    };
  },
};

const value = (r: unknown): number => (r as Num).value;

/** 1 between two edges, softened over a pixel. */
const between = (v: F, low: number, high: number, soft: F): F => as<F>(smoothstep(float(low).sub(soft), float(low).add(soft), v).mul(smoothstep(float(high).add(soft), float(high).sub(soft), v)));

function houseLight(line: Line, p: Params): (c: CopySurface) => V3 {
  const warm = paint(p.windows);
  const paints = p.paints.map(paint);
  return (c) => {
    // The windows share one place in its picture: four panes in a white frame. Far away, where a pane is less than a pixel, the whole window shines.
    const where = uv();
    const soft = as<F>(max(fwidth(where.x), fwidth(where.y)).mul(0.5).max(1e-4));
    const cell = between(as<F>(where.x), 0.757, 1.01, as<F>(float(1e-4))).mul(step(where.y, 0.352));
    const panes = between(as<F>(where.x), 0.881, 0.915, soft).add(between(as<F>(where.x), 0.928, 0.961, soft)).mul(between(as<F>(where.y), 0.068, 0.153, soft).add(between(as<F>(where.y), 0.173, 0.228, soft)));
    const whole = between(as<F>(where.x), 0.874, 0.968, soft).mul(between(as<F>(where.y), 0.06, 0.236, soft));
    const pane = mix(panes, whole.mul(0.8), smoothstep(0.008, 0.03, soft)).mul(cell);
    // Each window is its own: which, by where it is on the house.
    const local = varying(as<V3>(positionGeometry));
    const nth = floor(local.x.mul(8).add(20)).add(floor(local.z.mul(8).add(20)).mul(41));
    const chance = node(hash2(real(as<F>(nth)), real(as<F>(c.data.x.mul(977)))));
    const lit = step(chance, c.data.y.mul(0.95));
    const morning = mix(float(1), float(0.62), smoothstep(0.6, 1, line.u.hour));
    const further = smoothstep(70, 300, c.data.z).mul(1.7).add(1);
    const glow = as<V3>(warm.mul(vec3(1, chance.mul(0.4).add(0.8), chance.mul(0.7).add(0.5))).mul(pane).mul(lit).mul(chance.mul(0.6).add(0.7)).mul(morning).mul(further).mul(p.light));
    // Paint on the logs of some of them, and on none of their frames.
    const which = floor(fract(c.data.x.mul(7.31)).mul(paints.length));
    const coat = paints.reduce<V3>((sum, k, i) => as<V3>(sum.add(k.mul(step(which.sub(i).abs(), 0.5)))), as<V3>(vec3(0, 0, 0)));
    const eye = normalize(cameraPosition.sub(c.at));
    return solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(c.albedo.mul(mix(coat, vec3(1, 1, 1), cell)).mul(1.9)), snow: 1, edge: 0.4, gloss: 0.02, calm: p.calm, glow: as<V3>(glow.mul(dot(c.normal, eye).abs().mul(0.3).add(0.75))) });
  };
}
