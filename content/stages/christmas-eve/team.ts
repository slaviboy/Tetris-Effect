import { AnimationMixer, BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Material, type Node, type Object3D } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { abs, atan, attribute, clamp, dot, float, fract, length, max, mix, sin, smoothstep, step, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { dotCloud, floatUniform, linear, scaledCount, seeded, z, type ComponentFactory, type EnvFrame } from '@prismfall/sdk';
import { eveOf, f, lampColor, mirrored, nearLit, releaseEve, seenFrom, setOut, sideOf, snowOn, tick, v2, v3, type F, type V2, type V3 } from './air';
import { AT_MOON, AT_TREE, LANDS, LASTS, LEAVES, greeting, onSnow } from './flight';
import { groundAt, lerp, smooth } from './land';
import { cornersOf, dressed, meshesOf, standing, type Shade, type Skin } from './models';
import { REINS, between, turnArm, waving, type Way } from './poses';
import { strapsOf } from './straps';

const schema = z.object({
  /** Seconds at least between two flights that the music calls. */
  rest: z.number().min(10).default(50),
  dust: z.number().int().min(0).max(20_000).default(5200),
});
type Params = z.infer<typeof schema>;

export const SLEIGH_FILE = '/content/shared/creatures/santa-sleigh.glb';
export const DEER_FILE = '/content/shared/creatures/elk.glb';

/** How much larger than their files they are, how far before the middle of the sleigh each pair goes, and how far apart its two deer (metres). */
const SLEIGH = 1.25;
const DEER = 1.16;
const PAIRS = [4.3, 7.55] as const;
const APART = 0.68;
/** Where Santa's own space is in the sleigh's (scripts/build-christmas.ts), and where the lanterns hang (the sleigh's space). */
const SANTA: Way = [0, -0.08, -0.36];
const LANTERN: Way = [0.69, 1.3, 1.09];
/** Metres a second of the clips at scale 1, and seconds of each: what their root went before it was taken out. */
const TROT = { stride: 4.705, lasts: 0.6 } as const;
const RUN = { stride: 5.04, lasts: 0.4 } as const;
/** Steps a second in the air: long and calm. */
const GALLOP = 1.35;
/** How far the sleigh tips to its right, where the viewer is, as he greets them at the tree (radians). */
const GREETS = 0.46;

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

interface Deer {
  readonly root: Object3D;
  readonly mixer: AnimationMixer;
  readonly stand: AnimationAction;
  readonly trot: AnimationAction;
  readonly run: AnimationAction;
  readonly neck: Object3D;
  readonly throat: Object3D;
  readonly head: Object3D;
  readonly hips: Object3D;
  readonly ahead: number;
  readonly side: number;
  readonly phase: number;
}

/** The clips' own way over the ground is taken out of them: here the flight carries them. */
function onTheSpot(clip: AnimationClip): AnimationClip {
  const out = clip.clone();
  out.tracks = out.tracks.filter((t) => !/RigRoot\S*\.position$/.test(t.name));
  return out;
}

/** The harness on a deer's coat, by where a point of it is while the deer stands (metres): how much red leather, gold and white there is. */
function harness(r: V3, head: boolean): { readonly red: F; readonly gold: F } {
  const strap = (d: F, half: number): F => f(smoothstep(half, half - 0.012, abs(d)));
  if (head) {
    const nose = f(r.z.sub(1.165).mul(0.93).add(r.y.sub(1.42).mul(-0.36)));
    const brow = f(r.z.sub(1.0).mul(0.8).add(r.y.sub(1.6).mul(-0.6)));
    return { red: f(strap(nose, 0.022).add(strap(brow, 0.018)).min(1)), gold: f(float(0)) };
  }
  // A collar round the foot of the neck, a strap behind the front legs, one along the back, a blanket with a golden hem.
  const across = f(r.y.sub(1.16).mul(0.55).add(r.z.sub(0.6).mul(0.835)));
  const round = f(atan(r.x, r.y.sub(1.16).mul(0.835).sub(r.z.sub(0.6).mul(0.55))));
  const collar = strap(across, 0.062);
  const bell = v2(vec2(fract(round.mul(1.75).add(0.5)).sub(0.5).div(1.75).mul(0.24), across));
  const bells = f(smoothstep(0.034, 0.024, length(bell)).mul(collar));
  const girth = f(strap(f(r.z.sub(0.2)), 0.04).mul(step(0.5, r.y)));
  const back = f(strap(r.x, 0.035).mul(smoothstep(1.1, 1.2, r.y)).mul(step(0.1, r.z)).mul(step(r.z, 0.6)));
  const edge = f(max(abs(r.z.add(0.17)).sub(0.3), float(1.04).sub(r.y).add(abs(sin(r.z.mul(21))).mul(0.035))));
  const blanket = f(smoothstep(0.008, -0.008, edge));
  const hem = f(blanket.mul(smoothstep(-0.05, -0.036, edge)));
  return { red: f(max(max(collar, girth), max(back, blanket))), gold: f(max(bells, hem)) };
}

const _basis = new Matrix4();
const [_q, _r, _s] = [new Quaternion(), new Quaternion(), new Quaternion()];
const [_side, _up, _way, _a, _b, _c, _d] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/**
 * Santa Claus and his sleigh: four deer in harness, lanterns, presents. The team stands before the
 * cottage. A QUAD sends it out, over the snow, up past the moon, close by the star of the tree and
 * back; when a run begins it comes home out of the snowfall.
 */
export const teamLayer: ComponentFactory<Params> = {
  type: 'christmasTeam',
  version: 1,
  description: 'Santa Claus in his sleigh with four harnessed deer: parked before the cottage, and out over the valley when a QUAD calls him.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const group = new Group();
    group.name = 'team';
    const brightness = floatUniform(1);
    const lantern = floatUniform(1);
    const presence = floatUniform(1);
    const dots = ctx.quality.objects === 'solid' ? undefined : 24;
    const [sleighFile, deerFile] = await Promise.all([ctx.assets.loadGLTF(SLEIGH_FILE), ctx.assets.loadGLTF(DEER_FILE)]);
    const materials: Material[] = [];
    const geometries: { dispose(): void }[] = [];
    const lamp = f(f(g.lamps.sleigh).mul(lantern));
    // On the snow it stands in the shadow of the house; in the air the moon has it, and the gold it leaves behind lights it.
    const moonlit = f(mix(float(1.5), 0.35, g.teamDown));
    const golden = v3(lampColor().mul(lamp).mul(g.teamDown.oneMinus()).mul(0.42));
    const finish = (lit: V3, at: V3, bloom?: V3): Shade => ({ color: v3(lit.mul(brightness).mul(mix(float(0.72), 1, sideOf(seenFrom(at).dir)))), ...(bloom ? { bloom } : {}) });
    const back = (s: Skin): V3 => {
      const { dir } = seenFrom(s.at);
      return v3(dir.sub(s.normal.mul(dot(dir, s.normal).mul(2))));
    };
    const rim = (s: Skin): F => f(dot(seenFrom(s.at).dir, s.normal).abs().oneMinus().pow(4));

    // ---- The sleigh and who sits in it
    const sleigh = new Group();
    sleigh.name = 'sleigh';
    sleigh.scale.setScalar(SLEIGH);
    const root = sleighFile.scene as never as Object3D;
    const [body] = meshesOf(root, /^sleigh$/);
    const [figure] = meshesOf(root, /^santa$/);
    if (!body || !figure) throw new Error('santa-sleigh.glb lacks a mesh');
    const stuff = varying(attribute<'vec2'>('_stuff', 'vec2')) as unknown as V2;
    /** Brings a mesh of the file into plain metres, so that a shader can turn parts of it. */
    const unpacked = (mesh: Mesh, less: Way = [0, 0, 0]): Mesh => {
      const own = new Mesh(mesh.geometry.clone(), mesh.material);
      const corners = cornersOf(mesh, root);
      for (let i = 0; i < corners.length; i++) corners[i]! -= less[i % 3]!;
      // Its other numbers too: two bytes a corner are not what a graphics card reads.
      for (const [name, packed] of Object.entries(own.geometry.attributes)) {
        const plain = new Float32Array(packed.count * packed.itemSize);
        for (let i = 0; i < packed.count; i++) for (let k = 0; k < packed.itemSize; k++) plain[i * packed.itemSize + k] = packed.getComponent(i, k);
        own.geometry.setAttribute(name, new BufferAttribute(plain, packed.itemSize));
      }
      own.geometry.setAttribute('position', new BufferAttribute(corners, 3));
      geometries.push(own.geometry);
      return own;
    };
    const car = unpacked(body);
    standing(car, car);
    car.material = dressed(
      car,
      f(presence),
      (s) => {
        const metal = f(stuff.x);
        const shine = mirrored(g, back(s), lamp);
        const lacquer = v3(s.albedo.mul(vec3(1.9, 1.25, 1.2)));
        const glow = v3(vec3(1, 0.68, 0.3).mul(stuff.y).mul(lamp).mul(2.4));
        const own = v3(shine.mul(mix(vec3(1).mul(rim(s).mul(0.7).add(0.012)), vec3(1, 0.72, 0.3).mul(0.85), metal)));
        const snow = f(snowOn(f(s.normal.y.sub(0.28)), s.at, -0.05, 0.3).mul(metal.mul(-0.6).add(1)).mul(0.7));
        const lit = nearLit(g, { albedo: v3(mix(lacquer.mul(metal.mul(-0.55).add(1)), vec3(0.86, 0.9, 0.97), snow)), normal: s.normal, at: s.at, soft: 0.15, open: f(s.normal.y.mul(0.35).add(0.65)), moonlit, glow: v3(own.mul(snow.oneMinus()).add(glow).add(lacquer.mul(golden))) });
        return finish(lit, s.at, v3(glow.mul(0.05)));
      },
      { cutout: 0.4, twoSided: true, dots },
    );
    materials.push(car.material as Material);
    sleigh.add(car);

    const santa = unpacked(figure, SANTA);
    santa.position.set(...SANTA);
    standing(santa, santa);
    // Where his hands are in the file: the part of the forearms that is farthest from the elbows.
    const arms = santa.geometry.getAttribute('_arm');
    const hand = ((): Way => {
      const at = santa.geometry.getAttribute('position');
      let best = 0;
      let out: Way = [0.6, 0.95, 0.05];
      for (let i = 0; i < at.count; i++) {
        if (arms.getX(i) < 0.95 || arms.getY(i) < 0.95) continue;
        const far = Math.hypot(at.getX(i) - 0.432, at.getY(i) - 1.221, at.getZ(i) - 0.01);
        if (far > best) [best, out] = [far, [at.getX(i), at.getY(i), at.getZ(i)]];
      }
      return out;
    })();
    const turns = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()] as const;
    const [upperL, foreL, upperR, foreR] = turns.map((m) => uniform(m)) as unknown as [Node<'mat4'>, Node<'mat4'>, Node<'mat4'>, Node<'mat4'>];
    const arm = attribute<'vec2'>('_arm', 'vec2') as unknown as V2;
    santa.material = dressed(
      santa,
      f(presence),
      (s) => {
        const lit = nearLit(g, { albedo: v3(s.albedo.mul(1.1)), normal: s.normal, at: s.at, soft: 0.22, open: f(s.normal.y.mul(0.35).add(0.65)), moonlit, lamps: 1.15, glow: v3(s.albedo.mul(golden)) });
        return finish(v3(lit.add(mirrored(g, back(s), 0).mul(rim(s)).mul(0.35))), s.at);
      },
      {
        cutout: 0.4,
        twoSided: true,
        dots,
        // An arm goes with its shoulder, its forearm with its elbow as well.
        bend: (v, w) => {
          const by = (m: Node<'mat4'>): V3 => v3(m.mul(vec4(v, w)).xyz);
          const left = step(0, arm.x);
          const upper = v3(mix(by(upperR), by(upperL), left));
          const fore = v3(mix(by(foreR), by(foreL), left));
          return v3(mix(v, mix(upper, fore, arm.y), abs(arm.x)));
        },
      },
    );
    materials.push(santa.material as Material);
    sleigh.add(santa);
    group.add(sleigh);

    // ---- The deer
    const deerRoot = deerFile.scene as never as Object3D;
    const rest = v3(varying(attribute<'vec3'>('rest', 'vec3')));
    for (const mesh of meshesOf(deerRoot)) standing(mesh, deerRoot);
    const coats = new Map<string, Material>();
    const coat = (mesh: Mesh): Material => {
      const name = (mesh.material as Material).name;
      const known = coats.get(name);
      if (known) return known;
      const head = /head/i.test(name);
      const horn = /chifre/i.test(name);
      const eye = !head && !horn && !/body/i.test(name);
      const made = dressed(
        mesh,
        f(presence),
        (s) => {
          const grey = f(dot(s.albedo, vec3(0.3, 0.6, 0.1)));
          let albedo = s.albedo;
          let gold: F = float(0);
          if (horn) albedo = v3(mix(vec3(grey), s.albedo, 0.6).mul(1.35));
          else if (!eye) {
            // The winter coat of a reindeer: grey-brown, a white mane and a pale belly, dark legs.
            const mane = f(smoothstep(0.34, 0.58, rest.z).mul(smoothstep(1.06, 0.86, rest.z)).mul(smoothstep(1.62, 1.3, rest.y)));
            const belly = f(smoothstep(0.98, 0.76, rest.y).mul(smoothstep(0.6, 0.72, rest.y)));
            const legs = f(smoothstep(0.72, 0.5, rest.y));
            const fur = v3(mix(vec3(grey).mul(vec3(1.08, 0.97, 0.86)), s.albedo, 0.4).mul(1.5));
            albedo = v3(mix(fur, vec3(grey.mul(1.5).add(0.36)).mul(vec3(1, 0.96, 0.9)), max(mane.mul(0.85), belly.mul(0.6))).mul(legs.mul(-0.45).add(1)));
            const h = harness(rest, head);
            gold = h.gold;
            albedo = v3(mix(mix(albedo, paint('#b3101d').mul(1.1), h.red), vec3(0.42, 0.24, 0.06), h.gold));
          }
          const shine = v3(mirrored(g, back(s), lamp));
          const glow = v3(shine.mul(vec3(1, 0.72, 0.3)).mul(gold).mul(0.8).add(shine.mul(rim(s)).mul(0.22)).add(eye ? shine.mul(0.5) : vec3(0)));
          const lit = nearLit(g, { albedo, normal: s.normal, at: s.at, soft: 0.25, open: f(s.normal.y.mul(0.35).add(0.65)), moonlit, glow: v3(glow.add(albedo.mul(golden))) });
          return finish(lit, s.at);
        },
        { dots },
      );
      coats.set(name, made);
      materials.push(made);
      return made;
    };
    const clip = (name: string): AnimationClip => {
      const found = (deerFile.animations as AnimationClip[]).find((a) => a.name === name);
      if (!found) throw new Error(`elk.glb has no clip ${name}`);
      return onTheSpot(found);
    };
    const [stands, trots, runs] = [clip('Stand_Breathing_01'), clip('Trot'), clip('Run')];
    const rnd = seeded(12);
    const deer: Deer[] = [];
    for (const ahead of PAIRS)
      for (const side of [1, -1]) {
        const own = cloneSkinned(deerRoot) as Object3D;
        own.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh) return;
          mesh.material = coat(mesh);
          mesh.frustumCulled = false;
        });
        const holder = new Group();
        holder.name = `deer-${deer.length}`;
        holder.scale.setScalar(DEER * (0.97 + rnd() * 0.06));
        holder.add(own);
        const mixer = new AnimationMixer(own);
        const [stand, trot, run] = [stands, trots, runs].map((a) => mixer.clipAction(a).play()) as [AnimationAction, AnimationAction, AnimationAction];
        const joint = (name: string): Object3D => own.getObjectByName(name) ?? own;
        deer.push({ root: holder, mixer, stand, trot, run, neck: joint('RigNeck1_019'), throat: joint('RigNeck3_021'), head: joint('RigHead_00'), hips: joint('RigPelvis_02'), ahead, side, phase: rnd() });
        group.add(holder);
      }

    // ---- Reins and traces
    const leather = dressed(
      new Mesh(car.geometry),
      f(presence),
      (s) => finish(nearLit(g, { albedo: v3(vec3(0.1, 0.03, 0.022)), normal: v3(vec3(0, 1, 0)), at: s.at, soft: 0.5, glow: v3(lampColor().mul(lamp).mul(0.01)) }), s.at),
      { twoSided: true },
    );
    materials.push(leather);
    const straps = strapsOf(16, 0.034, leather);
    group.add(straps.mesh);

    /** Lights look larger than they are from far away: 1 near by, `most` at a great distance. */
    const afar = (at: V3, from: number, most: number): F => f(clamp(seenFrom(at).far.div(from), 1, most));

    // ---- The light of the two lanterns
    const [lampL, lampR] = [uniform(new Vector3()), uniform(new Vector3())];
    const flames = dotCloud({
      positions: new Float32Array(6),
      extra: Float32Array.of(1, 0, 0, 0, 0, 0, 0, 0),
      sizes: 1.5,
      seed: 2,
      bloom: 0.2,
      maxPixels: 160,
      renderOrder: 5,
      name: 'lanterns:particles',
      position: (d) => mix(lampR, lampL, d.extra.x) as never,
      scale: (_d, at) => afar(v3(at), 90, 1.9) as never,
      light: (d, at) => lampColor().mul(lamp).mul(sin(g.time.mul(7).add(d.extra.x.mul(3))).mul(0.06).add(1)).mul(seenFrom(v3(at)).far.mul(g.veil).negate().exp()).mul(0.62) as never,
    });
    group.add(flames.object);

    // ---- What is left behind it: gold dust in the air, snow that flies up on the ground
    const flight = g.flight;
    const at3: [number, number, number] = [0, 0, 0];
    const trail = (count: number, spans: readonly (readonly [number, number])[], put: (t: number, i: number, at: [number, number, number]) => void): void => {
      const total = spans.reduce((n, [a, b]) => n + b - a, 0);
      for (let i = 0; i < count; i++) {
        let u = ((i + rnd()) / count) * total;
        let t = 0;
        for (const [a, b] of spans) {
          if (u <= b - a) {
            t = a + u;
            break;
          }
          u -= b - a;
        }
        put(t, i, flight.placeAt(flight.metresAt(t), at3));
      }
    };
    const dustCount = scaledCount(p.dust, ctx.quality.detail, ctx.quality.particles);
    const [dustAt, dustOf] = [new Float32Array(dustCount * 3), new Float32Array(dustCount * 4)];
    trail(dustCount, [[LEAVES, LANDS]], (t, i, [x, y, z1]) => {
      const [r, a] = [Math.sqrt(rnd()) * 1.15, rnd() * 6.283];
      dustAt.set([x + Math.cos(a) * r, y + 0.7 + Math.sin(a) * r * 0.7, z1 + (rnd() - 0.5) * 1.6], i * 3);
      dustOf.set([t, 1.6 + rnd() * 2.6, rnd() * 2 - 1, rnd()], i * 4);
    });
    const ageOf = (d: { readonly extra: { readonly x: F; readonly y: F } }): F => f(g.flown.sub(d.extra.x).div(d.extra.y));
    const alive = (age: F): F => f(step(0, age).mul(step(age, 1)));
    const dust = dotCloud({
      positions: dustAt,
      extra: dustOf,
      sizes: 0.26,
      seed: 9,
      bloom: 0.3,
      minPixels: 1.3,
      maxPixels: 26,
      renderOrder: 5,
      name: 'dust:particles',
      position: (d) => {
        const age = f(ageOf(d as never).max(0));
        const s = f(age.mul(d.extra.y));
        const whirl = f(s.mul(1.7).add(d.extra.w.mul(6.28)));
        return d.home.add(vec3(sin(whirl).mul(0.35).mul(s).add(d.extra.z.mul(s).mul(0.5)), s.mul(s).mul(-0.32).sub(s.mul(0.25)), sin(whirl.add(1.6)).mul(0.35).mul(s))) as never;
      },
      scale: (d, at) => {
        const age = ageOf(d as never);
        return alive(age).mul(age.oneMinus().max(0).mul(0.7).add(0.3)).mul(afar(v3(at), 55, 2.5)) as never;
      },
      light: (d, at) => {
        const age = ageOf(d as never);
        const glitter = f(sin(g.time.mul(d.extra.w.mul(9).add(6)).add(d.extra.w.mul(80))).mul(0.5).add(0.5));
        const left = f(age.oneMinus().max(0).pow(1.6).mul(alive(age)));
        return mix(vec3(1, 0.55, 0.16), vec3(1, 0.82, 0.5), glitter).mul(glitter.mul(glitter).mul(2.2).add(0.35)).mul(left).mul(seenFrom(v3(at)).far.mul(g.veil).negate().exp()).mul(1.5) as never;
      },
    });
    const sprayCount = scaledCount(900, ctx.quality.detail, ctx.quality.particles);
    const [sprayAt, sprayOf] = [new Float32Array(sprayCount * 3), new Float32Array(sprayCount * 4)];
    trail(sprayCount, [[0.7, LEAVES + 0.15], [LANDS - 0.1, LASTS - 1.6]], (t, i, [x, , z1]) => {
      const q = { x: x + (rnd() - 0.5) * 2.6, z: z1 + (rnd() - 0.5) * 2.6 };
      sprayAt.set([q.x, groundAt(q) + 0.05, q.z], i * 3);
      sprayOf.set([t + rnd() * 0.12, 0.7 + rnd() * 0.9, rnd() * 2 - 1, rnd()], i * 4);
    });
    const spray = dotCloud({
      positions: sprayAt,
      extra: sprayOf,
      sizes: 0.7,
      seed: 10,
      blend: 'normal',
      maxPixels: 60,
      renderOrder: 6,
      name: 'spray:particles',
      position: (d) => {
        const s = f(ageOf(d as never).max(0).mul(d.extra.y));
        return d.home.add(vec3(d.extra.z.mul(s).mul(1.4), s.mul(d.extra.w.mul(2.2).add(1)).sub(s.mul(s).mul(1.7)).max(0), d.extra.w.sub(0.5).mul(s).mul(1.6))) as never;
      },
      scale: (d) => {
        const age = ageOf(d as never);
        return alive(age).mul(age.mul(1.3).add(0.35)) as never;
      },
      opacity: (d) => {
        const age = ageOf(d as never);
        return alive(age).mul(age.oneMinus().max(0).pow(1.4)).mul(0.34).mul(presence) as never;
      },
      light: (_d, at) => nearLit(g, { albedo: v3(vec3(0.88, 0.92, 1)), normal: v3(vec3(0, 1, 0)), at: v3(at), soft: 1, moonlit: 0.6 }) as never,
    });
    (spray.object.material as Material).userData.ownNight = true;
    group.add(dust.object, spray.object);

    // ---- Every frame
    const here: [number, number, number] = [0, 0, 0];
    /** Puts something on the way: `metres` along it, `side` metres to its left. Gives how far it leans over. */
    const put = (o: Object3D, metres: number, side: number, lean: number, long: number, snow: number): void => {
      flight.placeAt(metres - long, here);
      _a.fromArray(here);
      flight.placeAt(metres + long, here);
      _way.fromArray(here).sub(_a).normalize();
      flight.placeAt(metres, here);
      _up.set(0, 1, 0);
      _side.crossVectors(_up, _way).normalize();
      _up.crossVectors(_way, _side).normalize();
      // Leaning into the turn.
      if (lean !== 0) {
        _side.applyAxisAngle(_way, lean);
        _up.crossVectors(_way, _side).normalize();
      }
      o.position.fromArray(here).addScaledVector(_side, side);
      if (snow > 0) o.position.y += (groundAt(o.position) - o.position.y) * snow;
      _basis.makeBasis(_side, _up, _way);
      o.quaternion.setFromRotationMatrix(_basis);
    };
    /** Turns a joint about the body's own upright axis and nods it. */
    const turned = (joint: Object3D, body: Object3D, yaw: number, nod: number): void => {
      joint.parent!.updateWorldMatrix(true, false);
      joint.parent!.getWorldQuaternion(_q);
      body.getWorldQuaternion(_r);
      _d.set(0, 1, 0).applyQuaternion(_r);
      _s.setFromAxisAngle(_d, yaw);
      _d.set(1, 0, 0).applyQuaternion(_r);
      _s.premultiply(_r.setFromAxisAngle(_d, nod));
      // The turn in the world, seen from the joint it hangs on.
      joint.quaternion.premultiply(_r.copy(_q).invert().multiply(_s).multiply(_q));
    };
    let gait = 0;
    let sinceFlight = Infinity;
    let passed = LASTS;
    const reduced = ctx.quality.reducedMotion;
    const move = (dt: number): void => {
      const t = g.flightAge;
      const going = t < LASTS;
      const m = going ? flight.metresAt(t) : 0;
      const speed = going ? (flight.metresAt(Math.min(LASTS, t + 0.03)) - flight.metresAt(Math.max(0, t - 0.03))) / 0.06 : 0;
      const snow = going ? onSnow(t) : 1;
      // How hard it turns: the way it looks three metres on, against three metres back.
      flight.placeAt(m - 5, here);
      _a.fromArray(here);
      flight.placeAt(m, here);
      _b.fromArray(here);
      flight.placeAt(m + 5, here);
      _c.fromArray(here).sub(_b);
      _b.sub(_a);
      const turn = Math.atan2(_b.z * _c.x - _b.x * _c.z, _b.x * _c.x + _b.z * _c.z) / 5;
      const lean = lerp(Math.max(-0.75, Math.min(0.75, Math.atan((-turn * speed * speed) / 9.81) * 0.7)), GREETS, greeting(t)) * (1 - snow);
      put(sleigh, m, 0, lean, 1.5, snow);
      const life = g.time.value;
      if (snow < 1) sleigh.position.y += Math.sin(life * 2.1) * 0.1 * (1 - snow);
      // Trot and gallop share one beat, so that one runs into the other.
      const [stay, trot, run] = [smooth(1.1, 0.25, speed), smooth(0.25, 1.1, speed) * smooth(10.5, 7.5, speed) * snow, Math.max(1 - snow, smooth(7.5, 10.5, speed))];
      const perMetre = trot > run ? 1 / (TROT.stride * DEER) : 1 / (RUN.stride * DEER);
      gait += dt * (snow * speed * perMetre + (1 - snow) * GALLOP);
      deer.forEach((d, i) => {
        put(d.root, m + d.ahead, d.side * APART, lean * 0.8, 1, snow);
        if (snow < 1) d.root.position.y += Math.sin((gait + d.phase) * 6.283) * 0.13 * (1 - snow);
        const beat = gait + d.phase;
        d.stand.setEffectiveWeight(stay);
        d.trot.setEffectiveWeight(trot);
        d.run.setEffectiveWeight(run);
        d.stand.time = (life * (0.9 + i * 0.05) + i * 1.37) % stands.duration;
        d.trot.time = (beat % 1) * trots.duration;
        d.run.time = (beat % 1) * runs.duration;
        d.mixer.update(0);
        // Each looks about a little, in its own time.
        const look = (Math.sin(life * 0.31 + i * 2.4) + 0.5 * Math.sin(life * 0.83 + i * 5.1)) * 0.24 * (reduced ? 0.4 : 1) * (0.3 + 0.7 * stay);
        turned(d.throat, d.root, look, 0.1 * Math.sin(life * 0.47 + i * 1.9) * stay);
        d.root.updateMatrixWorld(true);
      });
      // He waves when he passes the tree and the moon, and now and then while he waits.
      const wave = going ? Math.max(smooth(AT_TREE - 1.6, AT_TREE - 1, t) * smooth(AT_TREE + 1.6, AT_TREE + 1, t), smooth(AT_MOON - 1.4, AT_MOON - 0.9, t) * smooth(AT_MOON + 1.4, AT_MOON + 0.9, t)) : smooth(0.86, 0.93, Math.sin(life * 0.17));
      const arms2 = between(REINS, waving(reduced ? 0 : Math.sin(life * 6.5)), wave);
      sleigh.updateMatrixWorld(true);
      const left = turnArm(REINS, 1, hand, turns[0], turns[1]).add(_d.set(...SANTA)).applyMatrix4(sleigh.matrixWorld).clone();
      const right = turnArm(arms2, -1, hand, turns[2], turns[3]).add(_d.set(...SANTA)).applyMatrix4(sleigh.matrixWorld).clone();
      // The reins go from his left hand while he waves.
      right.lerp(left, wave);

      // ---- Straps: from the sleigh to the collars, from his hands to the heads
      straps.begin();
      const at = (o: Object3D, out: Vector3, side: number, up: number, on: number): Vector3 => {
        o.getWorldPosition(out);
        _side.setFromMatrixColumn(sleigh.matrixWorld, 0).normalize();
        _way.setFromMatrixColumn(sleigh.matrixWorld, 2).normalize();
        return out.addScaledVector(_side, side).addScaledVector(_way, on).add(_d.set(0, up, 0));
      };
      const front = (side: number): Vector3 => new Vector3(0.42 * side, 0.52, 1.52).applyMatrix4(sleigh.matrixWorld);
      for (const side of [1, -1]) {
        const [wheel, lead] = [deer.find((d) => d.side === side && d.ahead === PAIRS[0])!, deer.find((d) => d.side === side && d.ahead === PAIRS[1])!];
        // Traces along both flanks of each deer: from the sleigh to the first pair, and from its collars on to the second.
        for (const flank of [0.27, -0.27]) {
          straps.span(front(side), at(wheel.hips, new Vector3(), flank * 1.05, -0.1, 0), 0.06);
          straps.span(at(wheel.neck, new Vector3(), flank, 0.02, 0.1), at(lead.hips, new Vector3(), flank * 1.05, -0.1, 0), 0.09);
        }
        const [bit1, bit2] = [at(wheel.head, new Vector3(), 0.12 * side, -0.06, 0.26), at(lead.head, new Vector3(), 0.12 * side, -0.06, 0.26)];
        const palm = side === 1 ? left : right;
        straps.span(palm, bit1, 0.22);
        straps.span(palm, at(wheel.neck, new Vector3(), 0.2 * side, 0.34, 0.2), 0.16);
        straps.span(at(wheel.neck, new Vector3(), 0.2 * side, 0.34, 0.2), bit2, 0.18);
      }
      straps.end();

      // ---- What the others need to know of it
      const lampAt = (side: number, out: Vector3): Vector3 => out.set(LANTERN[0] * side, LANTERN[1], LANTERN[2]).applyMatrix4(sleigh.matrixWorld);
      lampAt(1, lampL.value);
      lampAt(-1, lampR.value);
      g.sleighAt.value.copy(lampL.value).add(lampR.value).multiplyScalar(0.5);
      g.teamAt.value.copy(sleigh.position);
      _way.setFromMatrixColumn(sleigh.matrixWorld, 2);
      g.teamWay.value.set(_way.x, 0, _way.z).normalize();
      g.teamDown.value = snow;
      // The star answers him as he goes by.
      if (passed < AT_TREE && t >= AT_TREE && going) g.cheerLeft = 1;
      passed = going ? t : 0;
    };
    g.flightAge = LASTS;
    move(0);

    return {
      object: group,
      reactive: { brightness, lantern },
      update(frame: EnvFrame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        sinceFlight = g.flightAge < LASTS ? 0 : sinceFlight + dt;
        move(dt);
        const flying = g.flightAge < LASTS;
        dust.object.visible = flying && ctx.uniforms.worldEvents.value > 0;
        spray.object.visible = flying;
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) setOut(g);
      },
      onCall(call) {
        // The music and the clock ask him; he has to have been at home for a while.
        const asked = call.trigger === 'ambient' || call.trigger.startsWith('music');
        if (!asked || sinceFlight > p.rest) setOut(g);
      },
      setPresence(v) {
        presence.value = v;
        for (const cloud of [flames, dust, spray]) cloud.setPresence(v);
      },
      dispose() {
        for (const cloud of [flames, dust, spray]) cloud.dispose();
        for (const m of materials) m.dispose();
        for (const made of geometries) made.dispose();
        straps.mesh.geometry.dispose();
        for (const d of deer) d.mixer.stopAllAction();
        ctx.assets.release(SLEIGH_FILE);
        ctx.assets.release(DEER_FILE);
        releaseEve(ctx);
      },
    };
  },
};
