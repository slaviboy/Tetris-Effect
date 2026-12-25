import { Vector4 } from 'three/webgpu';
import { cameraPosition, cos, exp, float, floor, fract, int, max, mix, sin, smoothstep, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, environmentUniforms, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { VIEW, shares, swellAt } from './country';
import { clamp01, follow, hash2, lerp, mod, num, type Num } from './maths';
import { BOAT, CHIMNEY, HOUSE_LENGTH, LAMP_HEIGHT } from './houses';
import { BOATS, DEEPEST, FARM, MOST_HOUSES, RINK, Settlements, VILLAGE, mostInView, type Settlement } from './settlements';
import { as, calm, heightNode, inSight, lampsByDay, lineOf, mirrored, node, paint, real, regionNode, releaseLine, tick, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** Times the light of everything people have lit. */
  brightness: z.number().min(0).default(1.9),
  /** Times the size of its dots (a window is about a third of a unit). */
  size: z.number().positive().default(1.1),
  /** How much larger they are drawn far away. */
  farther: z.number().min(0).default(0.75),
  /** Windows, street lamps, the rink's second lantern colour, and the lamps of the boats. */
  windows: zColor.default('#ffb258'),
  lamps: zColor.default('#ffd49a'),
  lantern: zColor.default('#ff4a58'),
  boats: zColor.default('#ffe2b0'),
  /** Light the houses and lamps throw on the snow around them. */
  pools: z.number().min(0).default(0.045),
  /** Moonlit smoke over the chimneys. */
  smoke: z.number().min(0).default(0.2),
  /** Snow falling through the light of the street lamps. */
  cones: z.number().min(0).default(0.62),
  /** The windows and the belfry of a village's church, when no model brings its own (see `scenery.ts`). */
  church: z.number().min(0).default(0),
  /** Light given back by ice and water. */
  reflections: z.number().min(0).default(0.7),
  /** Share of the lit windows that have gone out by the time the train is in the mountains. */
  late: z.number().min(0).max(1).default(0.62),
  /** A clear wakes people: the share of dark windows that light up again for each line, and the seconds they stay lit. */
  wake: z.number().min(0).max(1).default(0.12),
  wakeFor: z.number().positive().default(14),
  /** What is left of the light straight behind the board. */
  calm: z.number().min(0).max(1).default(0.1),
  haze: z.number().min(0).max(0.02).default(0.0011),
});
type Params = z.infer<typeof schema>;

/** What a dot of a settlement is. */
const WINDOW = 0;
const LAMP = 1;
const FLAKE = 2;
const POOL = 3;
const SMOKE = 4;
const CHURCH = 5;
const MIRROR = 6;

/** How many dots of each sort every place has (a small farm leaves most of them dark). */
export const POOLS = { window: MOST_HOUSES * 6, lamp: 16, flake: 16 * 9, pool: 40, smoke: 4 * 26, church: 14, mirror: 190 } as const;
export const DOTS_A_PLACE = Object.values(POOLS).reduce((a, b) => a + b, 0);

/** Lanterns around the rink, skaters on it, and small lamps on each of its strings. */
const RINK_RING = 28;
const RINK_SKATERS = 40;
const RINK_STRINGS = 6;
const RINK_BULBS = 26;

/** Street lamps in a settlement. */
export const lampsOf = (what: Pick<Settlement, 'kind' | 'houses'>): number => (what.kind === VILLAGE || what.kind === FARM ? Math.min(POOLS.lamp, 1 + Math.floor(what.houses * 0.36)) : 0);

/** Lights that burn in a settlement on a full evening: windows, lamps, lanterns, boats. */
export function lightsOf(what: Settlement): number {
  if (what.kind === RINK) return RINK_RING + RINK_SKATERS + RINK_STRINGS * RINK_BULBS;
  if (what.kind === BOATS) return what.houses * 2;
  if (what.kind === VILLAGE || what.kind === FARM) return Math.round(what.houses * 6 * what.lit) + lampsOf(what) + (what.church ? POOLS.church : 0);
  return 0;
}

/** Share of the evening's windows still lit at a place in the story: people go to bed, and a few are up before the morning. */
export function lateness(story: number, late: number): number {
  const k = mod(story, 6);
  const hours = [0.06, 0.34, 0.66, 1, 1, 0.8, 0.06];
  const i = Math.floor(k);
  return late * lerp(hours[i]!, hours[i + 1]!, k - i);
}

/** The dots of every place: which place, what each is, and the numbers it was dealt. */
function deal(places: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array; extra: Float32Array; extraB: Float32Array } {
  const n = places * DOTS_A_PLACE;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const extraB = new Float32Array(n * 4);
  const rnd = seeded(313);
  let at = 0;
  for (let place = 0; place < places; place++) {
    /** `j` the house or lamp it belongs to, `i` its number among its own sort. */
    const put = (role: number, j: number, i: number, size: number): void => {
      positions.set([rnd(), rnd(), rnd()], at * 3);
      sizes[at] = size;
      // A window's own warmth: some yellower, some nearly red.
      const t = rnd();
      colors.set([1, 0.86 + 0.28 * t, 0.7 + 0.7 * t * t], at * 3);
      extra.set([place, role, j, i], at * 4);
      extraB.set([rnd(), rnd(), rnd(), rnd()], at * 4);
      at++;
    };
    for (let i = 0; i < POOLS.window; i++) put(WINDOW, Math.floor(i / 6), i, 0.44 * (0.8 + rnd() * 0.45));
    for (let i = 0; i < POOLS.lamp; i++) put(LAMP, i, i, 0.5);
    for (let i = 0; i < POOLS.flake; i++) put(FLAKE, i % POOLS.lamp, i, 0.11 + rnd() * 0.08);
    for (let i = 0; i < POOLS.pool; i++) put(POOL, i < POOLS.lamp ? i : i - POOLS.lamp, i, i < POOLS.lamp ? 1.5 : 1.15);
    for (let i = 0; i < POOLS.smoke; i++) put(SMOKE, (i % 4) * 3 + 1, i, 0.32 + rnd() * 0.3);
    for (let i = 0; i < POOLS.church; i++) put(CHURCH, 0, i, i < 10 ? 0.36 : 0.3);
    for (let i = 0; i < POOLS.mirror; i++) put(MIRROR, 0, i, 0.34 + rnd() * 0.2);
  }
  return { positions, sizes, colors, extra, extraB };
}

/**
 * The light of people: windows in their houses' rows, street lamps with a little snow falling
 * through each, smoke, a church above the roofs, a skating rink far out on the ice, the fishing
 * fleet. Nothing of the houses is drawn, only what shines out of them, and on ice and water its
 * reflection.
 */
export const lightsLayer: ComponentFactory<Params> = {
  type: 'nightTrainLights',
  version: 1,
  description: 'Villages, farms, a skating rink and fishing boats as the light they give: windows, lamps, snow in lamplight, smoke and reflections.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    // Real houses have windows of their own (houses.ts): then only their light on ice and water is drawn here, and the smoke over their chimneys.
    const solid = ctx.quality.objects === 'solid';
    const places = mostInView();
    const settlements = new Settlements(places, (s, a) => (line.read(num(s), num(a)).hills as Num).value);
    line.settlements = settlements;
    const where = Array.from({ length: places }, () => new Vector4(1e5, 60, 1, 0));
    const what = Array.from({ length: places }, () => new Vector4());
    const whereNode = uniformArray(where, 'vec4');
    const whatNode = uniformArray(what, 'vec4');
    const late = floatUniform(0);
    const data = deal(places);
    const time = as<F>(frameUniforms.time);
    const tint = { windows: paint(p.windows), lamps: paint(p.lamps), lantern: paint(p.lantern), boats: paint(p.boats) };
    /** 1 where a whole number is `k`. */
    const is = (v: F, k: number): F => as<F>(float(1).sub(v.sub(k).abs().min(1)));
    let found = { shine: float(0) as unknown as F, color: vec3(0, 0, 0) as unknown as V3, size: float(1) as unknown as F, tall: float(0) as unknown as F, wide: float(0) as unknown as F };

    const cloud = dotCloud({
      positions: data.positions,
      sizes: data.sizes,
      colors: data.colors,
      extra: data.extra,
      extraB: data.extraB,
      seed: 313,
      minPixels: 2.1,
      haze: { color: '#000000', density: p.haze },
      bloom: 0.34,
      renderOrder: -9,
      name: 'night-train:lights:particles',
      position: (dt) => {
        const A = as<V4>(whereNode.element(int(dt.extra.x)));
        const B = as<V4>(whatNode.element(int(dt.extra.x)));
        const role = as<F>(dt.extra.y);
        const j = as<F>(dt.extra.z);
        const i = as<F>(dt.extra.w);
        const radius = as<F>(A.z);
        const kind = as<F>(A.w);
        const seed = as<F>(B.x);
        const houses = as<F>(B.y);
        const mirror = is(role, MIRROR);
        const isWindow = as<F>(is(role, WINDOW).max(mirror));
        const homes = as<F>(is(kind, FARM).add(is(kind, VILLAGE)));
        const rink = is(kind, RINK);
        const boats = is(kind, BOATS);
        // A reflection belongs to one of the first windows, lanterns or boat lamps; which one is dealt anew for every place.
        const count = as<F>(houses.mul(6).mul(homes).add(rink.mul(RINK_RING + RINK_SKATERS + RINK_STRINGS * RINK_BULBS)).add(boats.mul(houses.mul(2))));
        const source = as<F>(mix(i, floor(fract(i.mul(0.61803).add(seed)).mul(count)), mirror));
        const share = as<F>(mix(float(6), float(2), boats.mul(mirror)));
        const house = as<F>(mix(j, floor(source.div(share)), mirror));
        const pane = as<F>(source.sub(floor(source.div(share)).mul(share)));

        // Every house has its own front: two windows wide with one under the gable, three wide on one floor or two, or long and low.
        const r3 = node(hash2(real(house.add(57)), real(seed.mul(311))));
        const r4 = node(hash2(real(seed.mul(733)), real(house.add(13))));
        const three = step(0.42, r3).mul(step(r3, 0.84));
        const long = step(0.84, r3);
        const across = as<F>(float(2).add(three).add(long.mul(4)));
        const storey = as<F>(floor(pane.div(across)));
        const gable = step(1.5, storey);
        const col = as<F>(pane.sub(storey.mul(across)).sub(across.sub(1).div(2)).mul(float(1).sub(gable)));
        const storeys = as<F>(mix(mix(mix(float(1), float(3), step(0.5, r4)), mix(float(1), float(2), step(0.4, r4)), three), float(1), long));
        const front = as<F>(step(storey.add(0.5), storeys).mul(float(1).sub(gable.mul(step(4.5, pane)))));

        // Houses stand along three bent streets; a farm's one or two beside its yard.
        const deep = as<F>(radius.mul(0.5).min(DEEPEST * 0.8));
        const r1 = node(hash2(real(house), real(seed.mul(977))));
        const r2 = node(hash2(real(seed.mul(613)), real(house.add(31))));
        const street = house.mod(3).sub(1);
        const row = floor(house.div(3));
        const rows = max(floor(houses.add(2).div(3)), 1);
        const t = row.add(0.5).div(rows).mul(2).sub(1);
        const hx = t.mul(radius).add(r1.sub(0.5).mul(radius).mul(0.3)).add(street.mul(radius).mul(is(as<F>(rows), 1)).mul(0.62));
        const ha = street.mul(deep).mul(0.62).add(r2.sub(0.5).mul(deep).mul(0.4)).add(t.mul(t).mul(seed.sub(0.5)).mul(deep));
        const turn = r1.sub(0.5).mul(1.3);
        const gap = fract(r3.mul(17)).mul(0.5).add(0.64);
        const windowX = hx.add(col.mul(gap).mul(cos(turn)));
        const windowA = ha.add(col.mul(gap).mul(sin(turn)));
        const windowY = storey.mul(fract(r3.mul(29)).mul(0.25).add(0.85)).add(r4.mul(1.1)).add(0.5);

        // Street lamps between two of the streets.
        const lamps = floor(houses.mul(0.36)).add(1).min(POOLS.lamp);
        const lt = j.add(0.5).div(lamps).mul(2).sub(1);
        const lampX = lt.mul(radius).mul(1.02);
        const lampA = deep.mul(0.31).add(lt.mul(lt).mul(seed.sub(0.5)).mul(deep));
        const lampOn = step(j.add(0.5), lamps).mul(homes);

        // The rink: lanterns around an oval, people skating round it with a light, strings of lamps above.
        const n = source;
        const ring = step(n, RINK_RING - 0.5);
        const skates = step(RINK_RING - 0.5, n).mul(step(n, RINK_RING + RINK_SKATERS - 0.5));
        const strung = step(RINK_RING + RINK_SKATERS - 0.5, n);
        const pace = r1.mul(0.13).add(0.13);
        const lane = r2.mul(0.6).add(0.3);
        const angle = as<F>(
          n
            .mul((Math.PI * 2) / RINK_RING)
            .mul(ring)
            .add(n.mul(2.39996).add(time.mul(pace)).mul(skates)),
        );
        const oval = ring.add(lane.add(sin(time.mul(2.6).add(n)).mul(0.012)).mul(skates));
        const bulb = n.sub(RINK_RING + RINK_SKATERS);
        const string = floor(bulb.div(RINK_BULBS));
        const along = fract(bulb.div(RINK_BULBS));
        const a0 = string.mul(0.62).add(0.2);
        const a1 = a0.add(2.75);
        const rinkX = cos(angle).mul(oval).mul(float(1).sub(strung)).add(mix(cos(a0), cos(a1), along).mul(strung)).mul(radius);
        const rinkA = sin(angle).mul(oval).mul(float(1).sub(strung)).add(mix(sin(a0), sin(a1), along).mul(strung)).mul(radius).mul(0.55);
        const rinkY = ring.mul(1.5).add(skates.mul(1.05)).add(strung.mul(float(4.3).sub(along.mul(float(1).sub(along)).mul(5.2))));

        // Boats ride the swell: one light at the masthead, one low over the net.
        const low = step(0.5, pane);
        // On a real boat, or on the lamp post beside a hole in the ice, they burn where their lamps are (houses.ts).
        const atSea = solid ? as<F>(node(shares(real(regionNode(line, as<F>(A.x), as<F>(A.y.add(VIEW)))))[5]!).round()) : as<F>(float(1));
        const heading = as<F>(r2.sub(0.5).mul(0.8).add(step(0.5, r3).mul(Math.PI)));
        const out = solid ? mix(float(BOAT.mast[0]), float(BOAT.deck[0]), low).mul(BOAT.length).mul(atSea) : float(0);
        const boatX = hx.add(cos(heading).mul(out));
        const boatA = ha.mul(1.5).add(sin(heading).mul(out));
        const boatY = solid ? mix(float(LAMP_HEIGHT), mix(float(BOAT.mast[1]), float(BOAT.deck[1]), low).mul(BOAT.length), atSea) : mix(float(3.1), float(1.1), low);

        const px = as<F>(windowX.mul(homes).add(rinkX.mul(rink)).add(boatX.mul(boats)));
        const pa = as<F>(windowA.mul(homes).add(rinkA.mul(rink)).add(boatA.mul(boats)));
        const py = as<F>(windowY.mul(homes).add(rinkY.mul(rink)).add(boatY.mul(boats)));

        // Everything else hangs on a lamp, a house or the church.
        const isLamp = is(role, LAMP);
        const isFlake = is(role, FLAKE);
        const isPool = is(role, POOL);
        const isSmoke = is(role, SMOKE);
        const isChurch = is(role, CHURCH);
        const underLamp = isPool.mul(step(i, POOLS.lamp - 0.5));
        const byHouse = as<F>(isPool.sub(underLamp).add(isSmoke));
        const fall = fract(dt.extraB.x.add(time.mul(0.2)));
        const around = dt.extraB.z.mul(Math.PI * 2);
        const spread = fall.mul(1.15).add(0.1).mul(sqrt(dt.extraB.y));
        const rise = fract(dt.extraB.x.add(time.mul(0.034)));
        // Where a real house has its chimney (the twin of its turn in houses.ts).
        const faces = as<F>(r1.sub(0.5).mul(0.9).add(step(0.66, r3).mul(Math.PI / 2)).add(step(0.5, r2).mul(Math.PI)));
        const grown = r3.mul(0.2).add(0.92).mul(solid ? HOUSE_LENGTH : 0);
        const chimneyX = cos(faces).mul(CHIMNEY[0]).add(sin(faces).mul(CHIMNEY[2])).mul(grown).mul(isSmoke);
        const chimneyA = sin(faces).mul(CHIMNEY[0]).sub(cos(faces).mul(CHIMNEY[2])).mul(grown).mul(isSmoke);
        const chimneyY = solid ? grown.mul(CHIMNEY[1]) : float(1.9);
        const lancet = i.mod(5).sub(2);
        const belfry = step(9.5, i);
        const churchX = seed.sub(0.5).mul(radius).mul(0.7).add(mix(lancet.mul(0.78), i.sub(11).mul(0.36), belfry));
        const churchY = mix(floor(i.div(5)).mul(1.15).add(1.1), i.sub(10).mul(0.95).add(4.6), belfry);
        const dx = as<F>(
          px
            .mul(isWindow)
            .add(lampX.add(cos(around).mul(spread).mul(isFlake)).mul(isLamp.add(isFlake).add(underLamp)))
            .add(hx.add(chimneyX).add(rise.mul(rise).mul(4.6).mul(isSmoke)).mul(byHouse))
            .add(churchX.mul(isChurch)),
        );
        const da = as<F>(
          pa
            .mul(isWindow)
            .add(lampA.add(sin(around).mul(spread).mul(isFlake)).mul(isLamp.add(isFlake).add(underLamp)))
            .add(ha.add(chimneyA).mul(byHouse))
            .add(deep.mul(0.86).mul(isChurch)),
        );
        const dy = as<F>(
          py
            .mul(isWindow)
            .add(isLamp.mul(2.7))
            .add(isFlake.mul(float(2.55).sub(fall.mul(2.5))))
            .add(isPool.mul(0.2))
            .add(isSmoke.mul(rise.mul(8.5).add(chimneyY)))
            .add(churchY.mul(isChurch)),
        );

        const x = as<F>(A.x.add(dx));
        const a = as<F>(A.y.add(da));
        const s = as<F>(x.add(u.along));
        const region = regionNode(line, x, as<F>(a.add(VIEW)));
        const w = shares(real(region)).map((r) => node(r));
        const swell = swellAt(real(s), real(a), real(time));
        const afloat = as<F>(boats.mul(w[5]!));
        const ground = heightNode(line, s, a, region).add(node(swell.dy).mul(afloat));
        const smokeDrift = as<V3>(currents(as<V3>(vec3(dx.div(9).add(seed.mul(41)), rise.mul(1.4), dt.extraB.y.mul(1.3))), as<F>(time.mul(0.5))).mul(rise.mul(1.5)).mul(isSmoke));
        const own = as<V3>(vec3(x.add(node(swell.ds).mul(afloat)), ground.add(dy), a.negate()).add(smokeDrift));

        // On ice and water the same light again, upside down.
        const smear = as<F>(dt.extraB.x.sub(0.5).mul(dt.extraB.y.add(0.35)).mul(mix(float(0.3), float(0.62), w[5]!)));
        const { at: below, wet, near } = mirrored(line, own, smear, w[5]!);
        // The rougher the water, the wider the path of light lies on it.
        const sideways = dt.extraB.z.sub(0.5).mul(mix(float(0.5), float(1.3), w[5]!)).mul(cameraPosition.z.sub(below.z).div(70));
        const at = as<V3>(mix(own, below.add(vec3(sideways, 0, 0)), mirror));

        // How bright: lit or dark, awake or asleep.
        const awake = node(hash2(real(source.add(3)), real(seed.mul(391).add(house))));
        const bed2 = node(hash2(real(seed.mul(173).add(7)), real(source)));
        const lit = step(awake, B.z.mul(fract(r4.mul(13)).mul(0.95).add(0.5))).mul(front).mul(smoothstep(late.sub(0.015), late.add(0.015), bed2)).mul(awake.mul(1.1).add(0.6));
        const exists = step(house.add(0.5), houses);
        const flicker = sin(time.mul(bed2.mul(1.6).add(0.5)).add(awake.mul(40))).mul(0.07).add(0.95);
        const houseLight = exists.mul(lit).mul(flicker).mul(homes).mul(solid ? mirror : float(1));
        const mast = step(pane, 1.5).mul(exists).mul(mix(float(1.3), float(0.7).mul(atSea), low)).mul(boats);
        const rinkLight = rink.mul(ring.mul(1.15).add(skates.mul(0.9)).add(strung.mul(0.62)));
        const main = as<F>(houseLight.add(mast).add(rinkLight));
        const redder = rink.mul(max(ring.mul(is(as<F>(n.mod(4)), 0)), strung.mul(is(as<F>(n.mod(3)), 0))));
        const houseColor = as<V3>(tint.windows.mul(dt.color));
        const mainColor = as<V3>(mix(houseColor.mul(homes.add(rink)).add(tint.boats.mul(boats)), tint.lantern.mul(1.2), redder));
        const sourceExists = step(i, count.sub(0.5)).max(float(1).sub(rink));
        // Over a real chimney it is a soft plume, not a string of points.
        const smokeThick = smoothstep(0, 0.1, rise).mul(float(1).sub(rise)).mul(exists).mul(p.smoke).mul(solid ? 0.17 : 1);
        const churchLight = as<F>(isChurch.mul(B.w).mul(mix(float(1.05), float(1.35), belfry)).mul(p.church));
        const shine = as<F>(
          main
            .mul(isWindow)
            .mul(sourceExists)
            .mul(mix(float(1), wet.mul(p.reflections).mul(count.mul(0.014).add(0.03).min(1)).mul(exp(smear.abs().mul(-3.2))).mul(sin(time.mul(dt.extraB.w.mul(1.9).add(0.8)).add(dt.extraB.z.mul(40))).mul(0.4).add(0.6)), mirror))
            .add(lampOn.mul(isLamp).mul(1.25))
            .add(lampOn.mul(isFlake).mul(p.cones).mul(float(1).sub(fall.mul(0.72))).mul(u.snowfall.mul(0.75).add(0.25)))
            .add(lampOn.mul(underLamp).mul(p.pools).mul(1.3))
            .add(exists.mul(homes).mul(isPool.sub(underLamp)).mul(p.pools))
            .add(isSmoke.mul(homes).mul(smokeThick))
            .add(churchLight),
        );
        const color = as<V3>(
          mainColor
            .mul(isWindow)
            .add(tint.lamps.mul(isLamp.add(isFlake).add(isPool)))
            .add(tint.windows.mul(isChurch))
            .add(u.color.snow.mul(isSmoke)),
        );
        found = {
          shine,
          color,
          // Far away a window is less than a pixel: drawn larger there, a street of them runs together into a string of light.
          size: as<F>(float(1).add(rise.mul(solid ? 7 : 2.2).add(solid ? 2.6 : 0).mul(isSmoke)).mul(mix(float(1), float(1.25), boats.mul(isWindow))).mul(smoothstep(90, 300, a).mul(isWindow.add(isLamp).add(isChurch)).mul(p.farther).add(1)).mul(mix(float(1), near, mirror))),
          tall: as<F>(isWindow.mul(homes).mul(float(1).sub(mirror)).mul(0.14).add(isChurch.mul(float(1).sub(belfry)).mul(0.5)).add(mirror.mul(0.5))),
          // Light on level snow is seen as a flat ellipse.
          wide: as<F>(isPool.mul(mix(float(4.6), float(7), underLamp))),
        };
        return at;
      },
      light: (_dt, at) => {
        // Lamps pale as the morning comes; smoke does not.
        const day = lampsByDay(u.hour);
        const answer = clearFront(at).mul(0.9).add(1);
        const music = environmentUniforms.music.body.mul(0.16).add(0.95);
        return as<V3>(found.color.mul(found.shine).mul(day).mul(answer).mul(music).mul(calm(at, p.calm)).mul(u.gain));
      },
      scale: () => as<F>(found.size.mul(step(1e-4, found.shine))),
      stretch: () => as<V3>(vec3(found.wide, found.tall, 0)),
    });
    cloud.reactive.brightness.value = p.brightness;
    cloud.reactive.size.value = p.size;
    // The pools of places are fixed; fewer particles only thins what is small (see `density`).
    cloud.reactive.density.value = clamp01(scaledCount(1000, 'high', ctx.quality.particles) / 1000 + 0.25);

    const sight = inSight(line, cloud.object);
    let seenVersion = -1;
    let seenChange = line.changes;
    let wake = 0;
    const refresh = (): void => {
      if (seenChange !== line.changes) {
        seenChange = line.changes;
        settlements.clear();
      }
      settlements.update(line.journey.distance, line.journey.from, line.frontsInView);
      const all = settlements.version !== seenVersion;
      seenVersion = settlements.version;
      for (let i = 0; i < places; i++) {
        const o = settlements.slots[i];
        const a = where[i]!;
        if (!o) {
          if (all) {
            a.set(1e5, 60, 1, 0);
            what[i]!.set(0, 0, 0, 0);
          }
          continue;
        }
        a.x = o.s - line.journey.distance;
        if (!all) continue;
        a.set(a.x, o.what.a, o.what.radius, o.what.kind);
        what[i]!.set(o.what.seed, o.what.houses, o.what.lit, o.what.church ? 1 : 0);
      }
    };

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        sight.look();
        refresh();
        wake = Math.max(0, wake - (frame.dt / p.wakeFor) * (p.wake * 4));
        const goal = Math.max(0, lateness(line.journey.story, p.late) - wake);
        late.value += (goal - late.value) * follow(frame.dt, 2.5);
      },
      onGameEvent(e) {
        if (e.kind === 'clear') wake = Math.min(0.7, wake + p.wake * e.lines * Math.min(1, frameUniforms.worldEvents.value + 0.3));
      },
      setPresence(v) {
        cloud.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        line.settlements = null;
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
