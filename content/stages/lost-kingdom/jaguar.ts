import { AnimationMixer, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, PlaneGeometry, Quaternion, Vector3, Vector4, type AnimationAction, type AnimationClip, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Fn, Loop, abs, cameraPosition, dot, float, int, length, max, mix, mrt, normalWorld, normalize, positionGeometry, positionWorld, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, floatUniform, noBloom, restOf, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, sharedPicture, v2, v3, v4, type Air, type F, type V3, type V4 } from './air';
import { calmNode, distant, fromEye, greyOf, held, lightOn, placeAt, seenFrom, shows, spotOf, toWorld, unrooted } from './nodes';
import { EYE, EYE_HIGH, JAGUAR, MOONLIGHT, MOST, NEAR, SCALE, SUNS, sideOf } from './place';
import { Eased, Rest, WASH, type Doing } from './rest';

const schema = z.object({
  brightness: z.number().min(0).default(1),
  /** How much larger than its model it is. */
  size: z.number().positive().default(1.08),
  /** How dark its shadow is on the altar. */
  shadow: z.number().min(0).max(1).default(0.85),
  /** How brightly its eyes throw light back at night. */
  eyes: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

const MODEL = '/content/shared/creatures/resting-jaguar.glb';
const RAD = Math.PI / 180;
/** Dots to a metre of it, for who wants animals in dots. */
const DOTS = 46;
/** Where it stands on the altar's top, and which way it looks (degrees to the right of towards the viewer). */
const STANDS = { x: JAGUAR.x + 0.02, y: JAGUAR.y, z: JAGUAR.z, facing: 97 } as const;
/** The joints that turn its head, and how much of the turn each of them takes on. */
const NECK = [['Neck1_M', 0.25], ['Neck2_M', 0.3], ['Head_M', 0.45]] as const;
/** How far it turns its head from where its body points, and how far up and down (radians). */
const TURNS = { side: 1.15, up: 0.42, down: 0.3 } as const;
/** How far the line from the middle of its head to its nose slopes down while it looks straight ahead. */
const GAZE = 0.7;
/** What it looks at when a line is cleared, and when the rooms wake (metres of the site). */
const BOARD = new Vector3(0, 2.2, 10.4);
const GATEWAY = new Vector3(15, 8, 34);

/** What of it throws a shadow: from joint to joint, how thick it is there and how far under them (in the model's units). */
const LIMBS: readonly (readonly [from: string, to: string, thick: number, under?: number])[] = [
  ['Root_M', 'Chest_M', 0.15, 0.16], ['Neck_M', 'Head_M', 0.09], ['Head_M', 'Nose_M', 0.08],
  ['Shoulder_R', 'Elbow_R', 0.065], ['Elbow_R', 'Wrist_R', 0.042], ['Wrist_R', 'Fingers2_R', 0.045],
  ['Shoulder_L', 'Elbow_L', 0.065], ['Elbow_L', 'Wrist_L', 0.042], ['Wrist_L', 'Fingers2_L', 0.045],
  ['Hip_R', 'Knee_R', 0.085], ['Knee_R', 'Ankle_R', 0.045], ['Ankle_R', 'Toes1_R', 0.03], ['Toes1_R', 'Toes2_R', 0.04],
  ['Hip_L', 'Knee_L', 0.085], ['Knee_L', 'Ankle_L', 0.045], ['Ankle_L', 'Toes1_L', 0.03], ['Toes1_L', 'Toes2_L', 0.04],
  ['Tail0_M', 'Tail12_M', 0.022], ['Tail12_M', 'Tail16_M', 0.022],
];

/** Towards a light of the pictures, as the viewer has it (z towards the viewer). */
const towards = ([bearing, up]: readonly [number, number]): Vector3 => {
  const [a, e] = [sideOf(bearing) * RAD, up * RAD];
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};
const LIGHTS = { moon: towards(MOONLIGHT), morning: towards(SUNS.morning), late: towards(SUNS.late) } as const;

interface Maps {
  readonly open: Texture;
  readonly sun: Texture;
  readonly place: Texture;
}
interface Own {
  readonly brightness: F;
  readonly presence: F;
  readonly shadow: F;
  readonly eyes: F;
}

/** What light there is on the altar's top, out of the picture of the stones. On a flat place under the open sky the numbers of moon and sun are the sines of their heights. */
function onTheAltar(maps: Maps): { readonly open: V3; readonly sun: V3 } {
  const at = seenFrom(v3(vec3(STANDS.x, STANDS.y, STANDS.z)));
  const spot = spotOf(NEAR, f(at.x.div(at.z.negate())), f(at.y.div(at.z.negate())));
  const taken = (map: Texture): V3 => v3(varying(v3(v4(texture(map, spot).level(float(5))).rgb)));
  return { open: unrooted(taken(maps.open), MOST.open), sun: unrooted(taken(maps.sun), MOST.sun) };
}

function bodyMaterial(air: Air, own: Own, maps: Maps, stuff: MeshStandardMaterial, dots: boolean): MeshBasicNodeMaterial {
  const { u } = air;
  const eyes = /ojos|eye/i.test(stuff.name);
  const at = v3(fromEye(v3(positionWorld)));
  const look = v3(normalize(positionWorld.sub(cameraPosition)));
  const n = v3(normalize(varying(v3(normalWorld))));
  const there = onTheAltar(maps);
  const high = f(at.y.add(EYE_HIGH - STANDS.y));
  // Sky from above, less of it under the belly and between the legs; the stone throws a little back.
  const under = f(smoothstep(-0.05, 0.7, high).mul(0.5).add(0.5));
  const above = f(n.y.mul(0.36).add(0.7).mul(under));
  const faces = (to: Vector3, up: number): F => f(max(dot(n, vec3(to.x, to.y, to.z)).mul(0.88).add(0.12), 0).div(Math.max(0.3, Math.sin(up * RAD))));
  const light = lightOn(air, {
    open: v3(vec3(there.open.x.mul(above), there.open.y.mul(n.z.negate().mul(0.45).add(0.6)).mul(under), there.open.z.mul(faces(LIGHTS.moon, MOONLIGHT[1])))),
    sun: v3(vec3(there.sun.x.mul(faces(LIGHTS.morning, SUNS.morning[1])), there.sun.y.mul(faces(LIGHTS.late, SUNS.late[1])), 0)),
    jade: f(float(0.02)),
  });
  const [r, g, b] = eyes ? [0.34, 0.25, 0.07] : [stuff.color.r, stuff.color.g, stuff.color.b];
  const own_ = v3(stuff.map ? v3(v4(texture(stuff.map, uv())).rgb).mul(vec3(r, g, b)) : vec3(r, g, b));
  // Its paws have been through the wood today.
  const paint = v3(own_.mul(mix(vec3(0.42, 0.32, 0.21), vec3(1, 1, 1), smoothstep(0.05, 0.19, high))));
  let lit = v3(paint.mul(light.straight.add(light.other)));
  // Fur shines a little along its edge, where the light comes through it.
  const edge = f(dot(look, n).abs().oneMinus().clamp(0, 1).pow(3));
  if (!eyes) lit = v3(lit.add(v3(light.straight.mul(0.5).add(light.other)).mul(paint.add(0.05)).mul(edge).mul(0.5)));
  else {
    // At night they throw back what light there is, and that of the old rooms once it is awake.
    const night = f(smoothstep(0.3, 0.6, u.hour).oneMinus());
    const meets = f(dot(n, look).negate().clamp(0, 1).pow(1.5));
    lit = v3(lit.add(v3(mix(vec3(0.6, 0.92, 0.38), v3(u.jade), u.awake.sub(0.3).clamp(0, 0.7))).mul(night).mul(meets.mul(0.8).add(0.2)).mul(own.eyes)));
  }
  const material = new MeshBasicNodeMaterial();
  material.name = `jaguar: ${stuff.name}`;
  const seen = f(shows(maps.place, NEAR, at, 0.5).mul(dots ? bodyDots(DOTS) : float(1)).mul(own.presence));
  material.colorNode = vec4(asShown(v3(distant(air, held(lit), look, f(length(at))).mul(own.brightness).mul(calmNode(air, look))), 1.05).mul(own.presence), 1);
  material.opacityNode = seen;
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, seen) });
  material.alphaTest = 0.04;
  // Drawn after the picture of what stands close by, which would cover it.
  material.transparent = true;
  material.depthWrite = true;
  material.blending = NormalBlending;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** Its shadow on the altar: what its limbs hide of moon and sun, and what they hide of the sky. */
class Shadow {
  readonly mesh: Mesh;
  /** Each limb as it lies on the stone (metres from where it stands): along the light, and straight down with its height. */
  private readonly along = LIMBS.map(() => new Vector4());
  private readonly down = LIMBS.map(() => new Vector4());
  /** How thick a limb is, how soft its shadow gets there, how high its two ends are. */
  private readonly how = LIMBS.map(() => new Vector4());

  constructor(air: Air, own: Own, maps: Maps) {
    const [along, down, how] = [uniformArray(this.along, 'vec4'), uniformArray(this.down, 'vec4'), uniformArray(this.how, 'vec4')];
    const shape = new PlaneGeometry(4.4, 3.4).rotateX(-Math.PI / 2);
    const material = new MeshBasicNodeMaterial();
    material.name = 'shadow of the jaguar';
    const place = v3(vec3(positionGeometry.x.add(STANDS.x), STANDS.y - EYE_HIGH + 0.01, positionGeometry.z.sub(STANDS.z)));
    material.positionNode = toWorld(place);
    const here = v3(varying(place));
    const q = v2(varying(vec2(positionGeometry.x, positionGeometry.z)));
    /** How far a point is from a limb on the stone, and where along it (0..1). */
    const near = (limb: V4): { readonly far: F; readonly share: F } => {
      const [a, b] = [v2(limb.xy), v2(v2(limb.zw).sub(v2(limb.xy)))];
      const share = f(dot(q.sub(a), b).div(dot(b, b).max(1e-6)).clamp(0, 1));
      return { far: f(length(q.sub(a).sub(b.mul(share)))), share };
    };
    const hidden = Fn(() => {
      const left = v2(vec2(1, 1).toVar());
      Loop({ start: int(0), end: int(LIMBS.length) }, ({ i }) => {
        const h = v4(how.element(i));
        const cast = near(v4(along.element(i)));
        const over = near(v4(down.element(i)));
        const up = f(mix(h.z, h.w, over.share).max(0.02));
        const d2 = f(over.far.mul(over.far).add(up.mul(up)));
        left.mulAssign(vec2(smoothstep(h.x.sub(h.y), h.x.add(h.y), cast.far), h.x.mul(h.x).mul(up).div(d2.mul(d2.sqrt())).mul(2.1).min(0.75).oneMinus()));
      });
      return left;
    });
    const left = v2(hidden());
    const [free, sky] = [f(left.x), f(left.y)];
    const deep = f(here.z.negate());
    const stone = placeAt(maps.place, spotOf(NEAR, f(here.x.div(deep)), f(here.y.div(deep))));
    // Only on the altar's top: not in the air behind it, nor down its front.
    const lies = f(smoothstep(0.22, 0.5, abs(stone.ahead.sub(deep))).oneMinus());
    const there = onTheAltar(maps);
    const light = lightOn(air, { open: there.open, sun: there.sun, jade: f(float(0.02)) });
    const [straight, other] = [greyOf(light.straight), greyOf(light.other)];
    const share = f(varying(straight.div(straight.add(other).max(1e-4))));
    const dark = f(share.mul(free.oneMinus()).add(share.oneMinus().mul(sky.oneMinus())));
    material.colorNode = vec4(0, 0, 0, 1);
    material.opacityNode = f(dark.mul(own.shadow).mul(lies).mul(own.presence));
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    this.mesh = new Mesh(shape, noBloom(material));
    this.mesh.name = 'shadow of the jaguar';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -13;
  }
  /** One limb: its two ends (metres from where it stands), how thick it is, and the light it stands in. */
  set(k: number, a: Vector3, b: Vector3, thick: number, to: Vector3): void {
    const up = Math.max(0.3, to.y);
    this.along[k]!.set(a.x - (to.x / up) * a.y, a.z - (to.z / up) * a.y, b.x - (to.x / up) * b.y, b.z - (to.z / up) * b.y);
    this.down[k]!.set(a.x, a.z, b.x, b.z);
    this.how[k]!.set(thick, 0.012 + 0.09 * Math.max(0, (a.y + b.y) / 2), a.y, b.y);
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
const ay = new Vector3(0, 1, 0);
const [head, nose, a, b, axis] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const [turned, parent, extra] = [new Quaternion(), new Quaternion(), new Quaternion()];
const wrapped = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
const between = (low: number, high: number, v: number): number => Math.min(high, Math.max(low, v));

/** The jaguar itself: its body, its clip, and what it turns to. */
class Jaguar {
  readonly body = new Group();
  readonly rest = new Rest();
  private readonly mixer: AnimationMixer;
  private readonly needles: readonly [AnimationAction, AnimationAction];
  private readonly joints: Object3D[] = [];
  /** The joints the head hangs on, and those of the ears, as the clip has them. */
  private readonly neck: readonly { readonly joint: Object3D; readonly share: number; readonly own: Quaternion }[];
  private readonly ears: readonly { readonly joint: Object3D; readonly own: Quaternion; flicked: number; next: number }[];
  private readonly limbs: readonly { readonly from: Object3D; readonly to: Object3D; readonly thick: number; readonly under: number }[];
  private readonly side = new Eased(1.7);
  private readonly up = new Eased(1.7);
  private readonly cares = new Eased(1.3);
  /** What it looks at of itself, and for how many seconds more. */
  private readonly target = new Vector3();
  private looks = 0;
  private readonly size: number;

  constructor(source: Object3D, clip: AnimationClip, size: number) {
    this.size = size;
    const own = cloneSkinned(source) as Object3D;
    own.traverse((o) => {
      this.joints.push(o);
      if ((o as Mesh).isMesh) (o as Mesh).frustumCulled = false;
    });
    this.body.name = 'jaguar';
    this.body.position.set(EYE[0] + STANDS.x * SCALE, EYE[1] + (STANDS.y - EYE_HIGH) * SCALE, EYE[2] - STANDS.z * SCALE);
    this.body.rotation.y = STANDS.facing * RAD;
    this.body.scale.setScalar(SCALE * size);
    this.body.add(own);
    this.mixer = new AnimationMixer(own);
    // Two needles on the same clip.
    this.needles = [this.mixer.clipAction(clip).play(), this.mixer.clipAction(clip.clone()).play()];
    this.neck = NECK.map(([name, share]) => {
      const joint = this.joint(name);
      return { joint, share, own: joint.quaternion.clone() };
    });
    this.ears = ['Ear1_L', 'Ear4_R'].map((name, k) => {
      const joint = this.joint(name);
      return { joint, own: joint.quaternion.clone(), flicked: 9, next: 2 + 3 * k };
    });
    this.limbs = LIMBS.map(([from, to, thick, under]) => ({ from: this.joint(from), to: this.joint(to), thick, under: under ?? 0 }));
  }
  private joint(name: string): Object3D {
    const joint = this.joints.find((o) => o.name.startsWith(`${name}_`));
    if (!joint) throw new Error(`${MODEL} has no joint "${name}"`);
    return joint;
  }
  /** Looks at a place of the site for so many seconds. */
  lookAt(place: Vector3, seconds: number): void {
    this.target.copy(place);
    this.looks = seconds;
  }
  /** An ear twitches: 0 its left one, 1 its right one. */
  flick(ear: number): void {
    const one = this.ears[ear];
    if (one && one.flicked > 0.5) one.flicked = 0;
  }
  /** Turns a joint about an axis of the world. */
  private turn(joint: Object3D, round: Vector3, angle: number): void {
    joint.parent!.getWorldQuaternion(parent);
    extra.setFromAxisAngle(round, angle);
    joint.quaternion.premultiply(turned.copy(parent).invert().multiply(extra).multiply(parent));
  }
  /** `watched`: something that moves, if it is worth a look (`strong`, 0..1). */
  update(dt: number, watched: { readonly at: Vector3; readonly strong: number } | null, shadow: Shadow, to: Vector3): void {
    // The mixer only writes what the clip has changed: first everything back that was turned by hand.
    for (const one of this.neck) one.joint.quaternion.copy(one.own);
    for (const one of this.ears) one.joint.quaternion.copy(one.own);
    this.rest.update(dt);
    const [lead, last] = this.needles;
    lead.time = between(0, WASH[1] - 1e-3, this.rest.lead);
    last.time = between(0, WASH[1] - 1e-3, this.rest.last);
    const share = this.rest.share * this.rest.share * (3 - 2 * this.rest.share);
    lead.setEffectiveWeight(share);
    last.setEffectiveWeight(1 - share);
    this.mixer.update(0);
    for (const one of this.neck) one.own.copy(one.joint.quaternion);
    for (const one of this.ears) one.own.copy(one.joint.quaternion);
    this.body.updateMatrixWorld(true);

    // Its head: first where the clip has it, then on to what it looks at. Not while it stretches or washes.
    this.looks -= dt;
    const own = this.looks > 0 ? this.target : watched && watched.strong > 0.05 ? watched.at : null;
    const care = this.cares.update(own && this.rest.doing === 'calm' ? 1 : 0, dt);
    const [middle, tip] = [this.neck[2]!.joint, this.nose];
    head.setFromMatrixPosition(middle.matrixWorld);
    nose.setFromMatrixPosition(tip.matrixWorld).sub(head);
    const [now, slope] = [Math.atan2(nose.x, nose.z), Math.asin(between(-1, 1, nose.y / Math.max(1e-6, nose.length()))) + GAZE];
    let [side, up] = [this.side.now, this.up.now];
    if (own) {
      a.set(EYE[0] + own.x * SCALE, EYE[1] + (own.y - EYE_HIGH) * SCALE, EYE[2] - own.z * SCALE).sub(head);
      const body = STANDS.facing * RAD;
      const wanted = body + between(-TURNS.side, TURNS.side, wrapped(Math.atan2(a.x, a.z) - body));
      side = wrapped(wanted - now);
      up = between(-TURNS.down, TURNS.up, Math.asin(between(-1, 1, a.y / Math.max(1e-6, a.length()))) - slope);
    }
    side = this.side.update(side, dt) * care;
    up = this.up.update(up, dt) * care;
    if (Math.abs(side) + Math.abs(up) > 1e-3) {
      axis.copy(ay).cross(nose).normalize();
      for (const { joint, share: part } of this.neck) {
        this.turn(joint, axis, -up * part);
        joint.updateMatrixWorld(true);
        this.turn(joint, ay, side * part);
        joint.updateMatrixWorld(true);
      }
    }
    // Its ears twitch now and then.
    for (const [k, one] of this.ears.entries()) {
      one.flicked += dt;
      if ((one.next -= dt) < 0) {
        this.flick(k);
        one.next = 2.5 + 7 * Math.random();
      }
      if (one.flicked < 0.7) {
        this.turn(one.joint, axis.copy(nose).setY(0).normalize(), (k ? -1 : 1) * Math.exp(-6 * one.flicked) * Math.sin(one.flicked * 26) * 0.6);
        one.joint.updateMatrixWorld(true);
      }
    }
    // What its limbs hide of the light.
    const from = this.body.position;
    for (const [k, limb] of this.limbs.entries()) {
      a.setFromMatrixPosition(limb.from.matrixWorld).sub(from).divideScalar(SCALE);
      b.setFromMatrixPosition(limb.to.matrixWorld).sub(from).divideScalar(SCALE);
      a.y = Math.max(0, a.y - limb.under * this.size);
      b.y = Math.max(0, b.y - limb.under * this.size);
      shadow.set(k, a, b, limb.thick * this.size, to);
    }
  }
  private get nose(): Object3D {
    return this.limbs[2]!.to;
  }
  dispose(): void {
    this.mixer.stopAllAction();
  }
}

/** The jaguar on the altar of Copán's kings: it breathes, looks after what moves, stretches and washes its paw. */
export const jaguarLayer: ComponentFactory<Params> = {
  type: 'kingdomJaguar',
  version: 1,
  description: 'A jaguar on the old altar: it breathes, stretches and washes its paw, turns its head to the board when a line is cleared, to the gate when its rooms light up and after whatever flies by, and its eyes shine at night.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const [file, open, sun, place] = await Promise.all([
      ctx.assets.loadGLTF(MODEL),
      sharedPicture(ctx, air, 'near-open'),
      sharedPicture(ctx, air, 'near-sun'),
      sharedPicture(ctx, air, 'near-place', { plain: true }),
    ]);
    const maps: Maps = { open, sun, place };
    const turnedBy = { brightness: floatUniform(p.brightness), presence: floatUniform(1), shadow: floatUniform(p.shadow), eyes: uniform(p.eyes) };
    const own: Own = { brightness: f(turnedBy.brightness), presence: f(turnedBy.presence), shadow: f(turnedBy.shadow), eyes: f(turnedBy.eyes) };
    const source = file.scene as unknown as Object3D;
    source.updateMatrixWorld(true);
    const dots = ctx.quality.objects !== 'solid';
    const clip = (file.animations as AnimationClip[])[0];
    if (!clip) throw new Error(`${MODEL} has no clip`);
    if (dots) source.traverse((o) => {
      if ((o as Mesh).isMesh) restOf(o as Mesh, source);
    });
    const jaguar = new Jaguar(source, clip, p.size);
    const made = new Map<string, MeshBasicNodeMaterial>();
    jaguar.body.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const stuff = mesh.material as MeshStandardMaterial;
      const material = made.get(stuff.name) ?? bodyMaterial(air, own, maps, stuff, dots);
      made.set(stuff.name, material);
      mesh.material = material;
      mesh.renderOrder = -12;
    });
    const shadow = new Shadow(air, own, maps);
    const group = new Group();
    group.name = 'jaguar';
    group.add(shadow.mesh, jaguar.body);
    const to = new Vector3();
    const calm = ctx.quality.reducedMotion;
    /** Where the light comes from that throws its shadow. */
    const light = (): Vector3 => {
      const { u } = air;
      to.set(0, 1e-3, 0).addScaledVector(LIGHTS.moon, u.color.moon.value.length()).addScaledVector(LIGHTS.morning, u.morning.value * 3).addScaledVector(LIGHTS.late, u.late.value * 3);
      return to.normalize();
    };
    return {
      object: group,
      reactive: { brightness: turnedBy.brightness, eyes: turnedBy.eyes },
      update(frame) {
        jaguar.update(Math.min(0.1, Math.max(0, frame.dt)), calm ? null : air.watched, shadow, light());
      },
      onGameEvent(event) {
        if (event.kind === 'hardDrop' && event.rows > 5) jaguar.flick(0);
        if (calm) return;
        if (event.kind === 'levelUp') jaguar.lookAt(GATEWAY, 3);
        else if (event.kind === 'clear') {
          if (event.lines >= 4 || event.perfectClear) jaguar.lookAt(GATEWAY, 2.2);
          else jaguar.lookAt(BOARD, 1.6 + 0.5 * event.lines);
        }
      },
      onCall(call) {
        if (call.action !== 'clip') return;
        const what = String(call.params.what ?? 'wash') as Doing;
        if (what === 'wash' || what === 'stretch') jaguar.rest.ask(what);
      },
      setPresence(v) {
        turnedBy.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        jaguar.dispose();
        shadow.dispose();
        for (const material of made.values()) material.dispose();
        ctx.assets.release(MODEL);
        releaseAir(ctx, air);
      },
    };
  },
};
