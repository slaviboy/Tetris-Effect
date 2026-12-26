import { AdditiveBlending, BufferAttribute, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cross, exp, float, fract, max, mix, mrt, normalize, positionGeometry, screenSize, sin, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v3, v4, type F, type V3 } from './air';
import { DEEP, GOLD, WHITE } from './city';
import { calmNode, clearAir, ringAt } from './nodes';
import { EYE, FRONT, REACH } from './place';
import file from './lights.json';

const schema = z.object({
  /** Street lamps: how many of them at High detail (the brightest first), their light, how large one is (thousandths of its distance), how much they twinkle in the warm air. */
  lamps: z.object({ count: z.number().int().min(0).default(3600), light: z.number().min(0).default(1), size: z.number().positive().default(3.4), twinkle: z.number().min(0).max(1).default(0.45) }).prefault({}),
  /** Cars on the avenues: how many at High detail, their light, metres a second. */
  cars: z.object({ count: z.number().int().min(0).max(3000).default(900), light: z.number().min(0).default(1), speed: z.tuple([z.number(), z.number()]).default([9, 19]) }).prefault({}),
});
type Params = z.infer<typeof schema>;

const bytesOf = (data: string): DataView => {
  const text = atob(data);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return new DataView(out.buffer);
};

export interface LampList {
  readonly count: number;
  /** Across, up (parts of the distance straight ahead), how strong, 1 when it is white. */
  readonly at: Float32Array;
  /** Metres from the viewer, and the way of the light through the streets to it (0..1). */
  readonly own: Float32Array;
}

const metres = (share: number): number => REACH[0] * (REACH[1] / REACH[0]) ** share;

/** The street lamps that can be seen from the summit, the brightest first (`lights.json`, eight bytes each). */
export function lampsOf(list: { readonly count: number; readonly data: string }, most: number): LampList {
  const data = bytesOf(list.data);
  const count = Math.min(most, list.count);
  const [at, own] = [new Float32Array(count * 4), new Float32Array(count * 2)];
  for (let i = 0; i < count; i++) {
    const k = i * 8;
    at.set([(data.getUint16(k, true) / 65535) * 2 * FRONT.side - FRONT.side, FRONT.from + (data.getUint16(k + 2, true) / 65535) * (FRONT.to - FRONT.from), (data.getUint8(k + 4) / 255) * 3.2, data.getUint8(k + 5) > 127 ? 1 : 0], i * 4);
    own.set([metres(data.getUint8(k + 6) / 255), data.getUint8(k + 7) / 255], i * 2);
  }
  return { count, at, own };
}

/** An avenue: a point every `step` metres, four numbers each: across, up, metres from the viewer, 1 where it can be seen. */
export interface Road {
  readonly count: number;
  readonly points: Float32Array;
}
export function roadsOf(list: readonly { readonly count: number; readonly data: string }[]): Road[] {
  return list.map((r) => {
    const data = bytesOf(r.data);
    const points = new Float32Array(r.count * 4);
    for (let i = 0; i < r.count; i++) {
      const last = data.getUint8(i * 5 + 4);
      points.set([(data.getUint16(i * 5, true) / 65535) * 2 * FRONT.side - FRONT.side, FRONT.from + (data.getUint16(i * 5 + 2, true) / 65535) * (FRONT.to - FRONT.from), metres((last & 127) / 127), last >> 7], i * 4);
    }
    return { count: r.count, points };
  });
}

export interface Car {
  readonly road: number;
  /** 1 the way the points run, -1 against it. */
  readonly way: 1 | -1;
  /** Points a second. */
  readonly speed: number;
  at: number;
}

/** Cars spread over the avenues by their length, in little groups as the traffic lights let them go. */
export function carsOn(roads: readonly Road[], count: number, step: number, speed: readonly [number, number], seed = 11): Car[] {
  const rand = seeded(seed);
  const long = roads.reduce((s, r) => s + r.count, 0);
  const cars: Car[] = [];
  for (const [road, r] of roads.entries()) {
    const many = Math.round((count * r.count) / Math.max(1, long));
    for (let i = 0; i < many; ) {
      const [group, way] = [1 + Math.floor(rand() * 5), rand() < 0.5 ? 1 : -1] as const;
      const [from, fast] = [rand() * r.count, (speed[0] + rand() * (speed[1] - speed[0])) / step];
      for (let k = 0; k < group && i < many; k++, i++) cars.push({ road, way, speed: fast, at: (from + way * -k * (1 + rand()) + r.count) % r.count });
    }
  }
  return cars;
}

/** Where a car is on its road: four numbers as in `Road.points`, mixed between two of them; unseen while either is. */
export function carAt(road: Road, at: number, out: Float32Array, k: number): void {
  const i = Math.min(road.count - 2, Math.max(0, Math.floor(at)));
  const [t, a, b, p] = [Math.min(1, Math.max(0, at - i)), i * 4, i * 4 + 4, road.points];
  for (let c = 0; c < 3; c++) out[k + c] = p[a + c]! + (p[b + c]! - p[a + c]!) * t;
  out[k + 3] = p[a + 3]! * p[b + 3]!;
}

/** A square with its corners at -1..1, drawn many times. */
function square(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

/** A point of light in the picture of the city, turned to the eye: where it stands, and its corners at `size` parts of its distance. */
function pointAt(across: F, up: F, size: F): { place: V3; dir: V3; corner: V3 } {
  const ray = v3(vec3(across, up, -1));
  const dir = v3(normalize(ray));
  const place = v3(ray.mul(DEEP - 14).add(vec3(...EYE)));
  const toEye = v3(normalize(v3(cameraPosition).sub(place)));
  const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
  const over = v3(cross(toEye, right));
  const wide = f(size.mul(DEEP));
  return { place, dir, corner: v3(place.add(right.mul(positionGeometry.x.mul(wide))).add(over.mul(positionGeometry.y.mul(wide)))) };
}

/** What a small light looks like: a hot point and a little glow around it. `d`: 0 in its middle .. 1 at the edge. */
const spark = (d: F): F => f(exp(d.mul(d).mul(-26)).mul(1.5).add(exp(d.mul(-5.5)).mul(0.2)).mul(smoothstep(1, 0.7, d)));

/** The city's lights that can be told one from the other: every street lamp in sight, and the cars on the avenues. */
export const lampLayer: ComponentFactory<Params> = {
  type: 'rioLamps',
  version: 1,
  description: 'Every street lamp that is seen from the summit, as a point of light that twinkles, and the cars on the avenues. After a landing a ring of light runs out through the streets.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { light: floatUniform(p.lamps.light), cars: floatUniform(p.cars.light), twinkle: floatUniform(p.lamps.twinkle), presence: floatUniform(1) };
    const group = new Group();
    group.name = 'lamps';
    const time = f(frameUniforms.time);
    // A lamp is never smaller than a point the screen can show.
    const pixel = f(float(2 * Math.tan((21 * Math.PI) / 180)).div(screenSize.y));

    const list = lampsOf(file.lamps, scaledCount(p.lamps.count, ctx.quality.detail, 1));
    const shape = square(list.count);
    shape.setAttribute('lampAt', new InstancedBufferAttribute(list.at, 4));
    shape.setAttribute('lampOwn', new InstancedBufferAttribute(list.own, 2));
    const lampAt = v4(attribute<'vec4'>('lampAt', 'vec4'));
    const lampOwn = attribute<'vec2'>('lampOwn', 'vec2');
    const size = f(max(float(p.lamps.size / 1000), pixel.mul(3.1)).mul(lampAt.z.mul(0.12).add(0.72)));
    const lamp = pointAt(f(lampAt.x), f(lampAt.y), size);
    const seed = f(fract(sin(lampAt.x.mul(913.7).add(lampAt.y.mul(3711.3))).mul(4375.85)));
    const far = f(lampOwn.x);
    // Warm air rises between here and there: the farther, the more they tremble.
    const tremble = f(bakedNoise(v3(vec3(seed.mul(61), time.mul(seed.mul(0.9).add(0.8)), seed.mul(17)))).mul(own.twinkle).mul(smoothstep(500, 6000, far).mul(0.9).add(0.25)));
    const shows = clearAir(air, far, f(float(20)));
    const ring = ringAt(air, f(lampOwn.y));
    const bright = f(lampAt.z.mul(0.34).add(0.5).mul(tremble.add(1)).mul(ring.mul(1.35).add(1)).mul(shows).mul(own.light).mul(u.amount.lamps).mul(calmNode(air, lamp.dir)).mul(own.presence));
    const color = v3(mix(vec3(GOLD[0], GOLD[1] * 1.06, GOLD[2] * 1.5), vec3(WHITE[0], WHITE[1] * 1.04, WHITE[2] * 1.12), lampAt.w));
    const lamps = new MeshBasicNodeMaterial();
    lamps.positionNode = lamp.corner;
    const off = f((varying(positionGeometry.xy as never) as unknown as V3).length());
    const lampLight = v3(varying(v3(color.mul(bright))).mul(spark(off)));
    lamps.colorNode = vec4(lampLight, 1);
    lamps.mrtNode = mrt({ emissive: vec4(lampLight.mul(0.3), 1) });

    // ---- the avenues
    const roads = roadsOf(file.roads);
    const cars = carsOn(roads, scaledCount(p.cars.count, ctx.quality.detail, 1), file.step, p.cars.speed);
    const carShape = square(cars.length);
    const places = new InstancedBufferAttribute(new Float32Array(cars.length * 4), 4);
    places.setUsage(DynamicDrawUsage);
    const facing = new InstancedBufferAttribute(new Float32Array(cars.length), 1);
    facing.setUsage(DynamicDrawUsage);
    carShape.setAttribute('carAt', places);
    carShape.setAttribute('carFront', facing);
    const carAtNode = v4(attribute<'vec4'>('carAt', 'vec4'));
    const front = f(attribute<'float'>('carFront', 'float'));
    const carPoint = pointAt(f(carAtNode.x), f(carAtNode.y), f(max(float(0.0019), pixel.mul(2.1))));
    const carLight = v3(mix(vec3(1.5, 0.1, 0.045), vec3(1.35, 1.22, 1), front).mul(mix(float(0.75), float(1.25), front)).mul(carAtNode.w).mul(clearAir(air, f(carAtNode.z), f(float(5)))).mul(own.cars).mul(u.amount.lamps.pow(0.6)).mul(calmNode(air, carPoint.dir)).mul(own.presence));
    const traffic = new MeshBasicNodeMaterial();
    traffic.positionNode = carPoint.corner;
    const carOff = f((varying(positionGeometry.xy as never) as unknown as V3).length());
    const carGlow = v3(varying(carLight).mul(spark(carOff)));
    traffic.colorNode = vec4(carGlow, 1);
    traffic.mrtNode = mrt({ emissive: vec4(carGlow.mul(0.22), 1) });

    for (const [material, geometry, name] of [
      [lamps, shape, 'street lamps'],
      [traffic, carShape, 'cars'],
    ] as const) {
      material.name = name;
      material.blending = AdditiveBlending;
      material.transparent = true;
      material.depthWrite = false;
      material.fog = false;
      material.userData.ownNight = true;
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = -20;
      group.add(mesh);
    }

    const slow = ctx.quality.reducedMotion ? 0.5 : 1;
    const pace = floatUniform(1);
    const drive = (dt: number): void => {
      const out = places.array as Float32Array;
      const ahead = facing.array as Float32Array;
      for (const [i, car] of cars.entries()) {
        const road = roads[car.road]!;
        car.at += car.way * car.speed * dt * slow * pace.value;
        if (car.at < 0) car.at += road.count;
        else if (car.at >= road.count) car.at -= road.count;
        carAt(road, car.at, out, i * 4);
        // Which way it drives, as seen from here: towards the viewer one sees its headlights. It keeps to its right.
        const k = Math.min(road.count - 2, Math.max(0, Math.floor(car.at))) * 4;
        const [dx, dy] = [(road.points[k + 4]! - road.points[k]!) * car.way, (road.points[k + 5]! - road.points[k + 1]!) * car.way];
        const long = Math.hypot(dx, dy) || 1;
        const lane = 7 / Math.max(300, out[i * 4 + 2]!);
        out[i * 4] = out[i * 4]! + (-dy / long) * lane * 0.8;
        out[i * 4 + 1] = out[i * 4 + 1]! + (dx / long) * lane * -0.3;
        ahead[i] = dy < 0 ? 1 : 0;
      }
      places.needsUpdate = true;
      facing.needsUpdate = true;
    };
    drive(0);

    return {
      object: group,
      reactive: { light: own.light, cars: own.cars, twinkle: own.twinkle, pace },
      update(frame) {
        const on = u.amount.lamps.value > 0.004 && own.presence.value > 1e-3;
        group.visible = on;
        if (on) drive(Math.min(0.1, Math.max(0, frame.dt)));
      },
      setPresence(v) {
        own.presence.value = v;
      },
      dispose() {
        shape.dispose();
        carShape.dispose();
        lamps.dispose();
        traffic.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
