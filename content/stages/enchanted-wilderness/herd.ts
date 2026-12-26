import { AnimationMixer, Group, MeshBasicNodeMaterial, Quaternion, SRGBColorSpace, Vector3, type AnimationAction, type AnimationClip, type BufferGeometry, type Material, type Mesh, type Node, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, dot, max, mix, normalWorld, normalize, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, floatUniform, noBloom, restOf, revealMask, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { calm, f, heard, lightAt, lightDir, releaseWood, seenAt, smooth, tick, v3, woodLit, woodOf, type Wood } from './air';
import { Beast, callAt, type Nature } from './beasts';
import { Breath } from './breath';
import { bearCoat, deerCoat, hairOf, layered, type Coat } from './fur';
import { BACK, BED, EYE, FLOOR, ROUND, SCALE, groundAt, longOf } from './place';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.6),
  /** How loud their steps are. */
  steps: z.number().min(0).max(2).default(0.35),
});
type Params = z.infer<typeof schema>;

const STAG = '/content/shared/creatures/elk.glb';
const HIND = '/content/shared/creatures/doe.glb';
const BEAR = '/content/shared/creatures/bear.glb';

/** What is particular to a kind of animal. */
interface Kind {
  readonly file: string;
  readonly coat: Coat;
  /** Materials of its skin, its eyes and its horn. */
  readonly skin: RegExp;
  readonly eyes: RegExp;
  readonly neck: readonly string[];
  readonly ears: readonly string[];
  readonly jaw?: string;
  readonly feet: readonly string[];
  /** Metres a second of its slow walk. */
  readonly pace: number;
  /** What its picture's colours are multiplied with. */
  readonly tint: readonly [number, number, number];
}
const DEER = {
  neck: ['RigNeck1_019', 'RigNeck2_020', 'RigNeck3_021', 'RigHead_00'],
  ears: ['RigLEar1_026', 'RigREar1_028'],
  jaw: 'RigJaw1_022',
  feet: ['RigLBLegAnkle_06', 'RigRBLegAnkle_010', 'RigLFLegAnkle_018', 'RigRFLegAnkle_034'],
  pace: 1.5675 / 1.3333,
} as const;
const KINDS: Readonly<Record<'stag' | 'hind' | 'bear', Kind>> = {
  stag: { ...DEER, file: STAG, coat: deerCoat(true), skin: /^(head|body)$/i, eyes: /^material$/i, tint: [1.12, 0.94, 0.76] },
  hind: { ...DEER, file: HIND, coat: deerCoat(false), skin: /^material(_005)?$/i, eyes: /^material_006$/i, tint: [1.18, 0.92, 0.7] },
  bear: {
    file: BEAR,
    coat: bearCoat,
    skin: /^material_00[13]$/i,
    eyes: /^material_002$/i,
    neck: ['RigNeck1_019', 'RigNeck2_020', 'RigHead_021'],
    ears: ['RigRigLEar1_027', 'RigRigREar1_028'],
    feet: ['RigLBLegAnkle_05', 'RigRBLegAnkle_09', 'RigLFLegAnkle_017', 'RigRFLegAnkle_032'],
    pace: 1.19313 / 2.6667,
    tint: [0.95, 0.82, 0.7],
  },
};

/** The clips' own way over the ground is taken out of them: here their round carries them. */
function onTheSpot(clip: AnimationClip): AnimationClip {
  const out = clip.clone();
  out.tracks = out.tracks.filter((t) => !/RigRoot\S*\.position$/.test(t.name));
  return out;
}

const _q = new Quaternion();
const _p = new Quaternion();
const _v = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Turns a joint about an axis of the world, whichever way its parents are turned. */
function turnJoint(joint: Object3D, axis: Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-5) return;
  joint.parent!.getWorldQuaternion(_p);
  _q.setFromAxisAngle(axis, angle);
  joint.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p));
  joint.updateWorldMatrix(false, true);
}

/** One of the animals: its body, its clips, the joints it turns by itself. */
class Animal {
  readonly body = new Group();
  private readonly own: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly neck: Object3D[];
  private readonly ears: Object3D[];
  private readonly jaw: Object3D | null;
  private readonly feet: Object3D[];
  private readonly held: Quaternion[];
  private readonly turned: Object3D[];
  private readonly up: boolean[];
  private readonly side = new Vector3();
  private flick = 0;
  private nextFlick: number;
  readonly muzzle = new Vector3();
  readonly ahead = new Vector3();

  constructor(source: Object3D, clips: readonly AnimationClip[], readonly kind: Kind, readonly size: number, names: readonly string[], offset: number) {
    this.own = cloneSkinned(source) as Object3D;
    this.own.traverse((o) => {
      if ((o as Mesh).isMesh) o.frustumCulled = false;
    });
    this.body.scale.setScalar(size * SCALE);
    this.body.add(this.own);
    this.mixer = new AnimationMixer(this.own);
    for (const name of names) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) throw new Error(`${kind.file} has no clip ${name}`);
      const action = this.mixer.clipAction(onTheSpot(clip)).play();
      action.time = (offset * clip.duration) % clip.duration;
      this.actions.set(name, action);
    }
    const joint = (name: string): Object3D => {
      const found = this.own.getObjectByName(name);
      if (!found) throw new Error(`${kind.file} has no joint ${name}`);
      return found;
    };
    this.neck = kind.neck.map(joint);
    this.ears = kind.ears.map(joint);
    this.jaw = kind.jaw ? joint(kind.jaw) : null;
    this.feet = kind.feet.map(joint);
    this.up = this.feet.map(() => false);
    this.turned = [...this.neck, ...this.ears, ...(this.jaw ? [this.jaw] : [])];
    this.held = this.turned.map((bone) => bone.quaternion.clone());
    this.nextFlick = 1 + offset * 4;
  }

  weigh(name: string, share: number, rate = 1): void {
    const action = this.actions.get(name)!;
    action.setEffectiveWeight(share);
    action.setEffectiveTimeScale(rate);
  }

  stand(x: number, ahead: number, yaw: number, high: number, pitch = 0): void {
    this.body.position.set(EYE.x + x * SCALE, FLOOR + high * SCALE, EYE.z - ahead * SCALE);
    this.body.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  /** Moves it on. `look`: how far it has turned its head to the viewer; `raised`, `open`: its head thrown back and its mouth open. */
  step(dt: number, look: number, raised: number, open: number, still: boolean): void {
    // A clip only writes what has changed: without this its turning would add up from frame to frame.
    this.turned.forEach((bone, i) => bone.quaternion.copy(this.held[i]!));
    this.mixer.update(dt);
    this.turned.forEach((bone, i) => this.held[i]!.copy(bone.quaternion));
    this.body.updateWorldMatrix(true, true);
    const yaw = this.body.rotation.y;
    const head = this.neck[this.neck.length - 1]!;
    if (look > 0.001) {
      head.getWorldPosition(_v);
      let angle = Math.atan2(EYE.x - _v.x, EYE.z - _v.z) - yaw;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      const much = Math.max(-1.25, Math.min(1.25, angle)) * smooth(0, 1, look);
      const share = this.neck.length === 4 ? [0.16, 0.22, 0.27, 0.35] : [0.25, 0.3, 0.45];
      this.neck.forEach((bone, i) => turnJoint(bone, UP, much * share[i]!));
    }
    // Across the animal: about this it lifts its head and opens its mouth.
    this.side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    if (raised > 0.001) this.neck.forEach((bone, i) => turnJoint(bone, this.side, -raised * (this.neck.length === 4 ? [0.1, 0.16, 0.24, 0.5] : [0.1, 0.2, 0.4])[i]!));
    if (this.jaw && open > 0.001) turnJoint(this.jaw, this.side, open * 0.34);
    // Ears are never quite still.
    if (!still) {
      this.nextFlick -= dt;
      if (this.nextFlick < 0) {
        this.nextFlick = 1.4 + ((this.muzzle.x * 7.3 + this.nextFlick * 91) % 3 + 3) % 3;
        this.flick = 1;
      }
      this.flick = Math.max(0, this.flick - dt / 0.5);
      const wag = Math.sin(this.flick * Math.PI * 4) * this.flick;
      this.ears.forEach((ear, i) => turnJoint(ear, this.side, (i === 0 ? wag : wag * 0.4) * 0.5 - look * 0.12));
    }
    head.getWorldPosition(this.muzzle);
    this.ahead.set(0, 0, 1).applyQuaternion(this.body.quaternion);
    this.muzzle.addScaledVector(this.ahead, 0.36 * this.size * SCALE).addScaledVector(UP, -0.1 * this.size * SCALE);
  }

  /** Where a hoof has just come down, if one has. */
  landed(): Vector3 | null {
    let down: Vector3 | null = null;
    this.feet.forEach((foot, i) => {
      foot.getWorldPosition(_v);
      const high = (_v.y - this.body.position.y) / (this.size * SCALE);
      if (this.up[i] && high < 0.165) {
        this.up[i] = false;
        down = _v.clone();
      } else if (high > 0.21) this.up[i] = true;
    });
    return down;
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}

/** What an animal of the wood looks like: its picture as a coat of hair, with the light coming through it from behind. */
function coats(ctx: EnvironmentContext, g: Wood, kind: Kind, source: Object3D, layers: number, u: { presence: ReturnType<typeof floatUniform>; brightness: ReturnType<typeof floatUniform>; rim: ReturnType<typeof floatUniform>; calm: number }): { materials: Material[]; shapes: BufferGeometry[] } {
  const c = g.light.color;
  const materials: Material[] = [];
  const shapes: BufferGeometry[] = [];
  const dots = ctx.quality.objects === 'solid' ? null : 40;
  source.updateMatrixWorld(true);
  const known = new Map<string, Material>();
  source.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const from = mesh.material as Material & { map?: Texture | null };
    const furry = kind.skin.test(from.name) && !dots;
    const eye = kind.eyes.test(from.name);
    const horn = !kind.skin.test(from.name) && !eye;
    // The mesh stands in the file in units of its own.
    const unit = 1 / new Vector3().setFromMatrixColumn(mesh.matrixWorld, 0).length();
    if (furry) {
      mesh.geometry = layered(mesh, source, layers);
      shapes.push(mesh.geometry);
    } else restOf(mesh, source);
    if (!known.has(from.name)) {
      if (from.map) from.map.colorSpace = SRGBColorSpace;
      const picture = from.map ? v3((texture(from.map, uv()) as unknown as Node<'vec4'>).rgb) : v3(vec3(0.02));
      const m = new MeshBasicNodeMaterial();
      m.name = `${kind.file.replace(/.*\/|\.glb/g, '')}:${from.name}`;
      const at = v3(positionWorld);
      const normal = v3(normalize(varying(v3(normalWorld))));
      const seen = seenAt(at);
      const hair = furry ? hairOf(kind.coat, unit) : null;
      if (hair) m.positionNode = hair.position;
      const rest = hair ? hair.rest : v3(varying(v3(attribute<'vec3'>('rest', 'vec3'))));
      const [r, gr, b] = kind.tint;
      let albedo = v3(picture.mul(vec3(r, gr, b)));
      if (eye) albedo = v3(picture.mul(0.05));
      if (horn) albedo = v3(picture.mul(vec3(1, 0.86, 0.68)).mul(bakedNoise(v3(rest.mul(vec3(60, 14, 60)))).mul(0.5).add(1)));
      if (hair) albedo = v3(albedo.mul(hair.shade).mul(mix(0.5, 1.2, hair.out)));
      // Against the light: where the body turns away, the light shines through the hairs that stand out from it.
      const to = lightDir(g);
      const into = f(dot(seen.dir, to).max(0));
      const turned = f(dot(seen.dir, normal).abs().oneMinus().clamp(0, 1));
      const lamp = v3(mix(c.moon, c.sun, g.sunny));
      const lit = f(lightAt(g, seen.at, 0.1).mul(0.82).add(0.18));
      const edge = f(turned.pow(horn ? 3 : 2.6).mul(into.pow(3).mul(1.3).add(0.12)).mul(smoothstep(-0.55, 0.25, dot(normal, to))).mul(lit).mul(hair ? hair.out.mul(0.75).add(0.35) : 0.5));
      // Eyes are dark and wet: in them one sees the bright mist over the glade, as a small point.
      const mirrored = v3(seen.dir.sub(normal.mul(dot(seen.dir, normal).mul(2))));
      const spark = f(max(dot(mirrored, normalize(vec3(to.x.mul(0.6), 0.75, 0.35))), 0).pow(46));
      const glow = eye ? v3(c.halo.mul(spark.mul(0.8))) : v3(lamp.mul(mix(vec3(1), albedo.mul(3.2), 0.55)).mul(edge).mul(u.rim).mul(0.62));
      const shine = woodLit(g, { albedo, normal, at, soft: horn ? 0.1 : 0.3, open: f(normal.y.mul(0.3).add(0.72)), off: 0.1, glow });
      m.colorNode = vec4(asShown(v3(shine.mul(u.brightness).mul(calm(seen.dir, u.calm))), 1.08), 1);
      let there = f(revealMask(u.presence, 1400));
      if (hair) there = f(there.mul(hair.there));
      if (dots && !horn && !eye) there = f(there.mul(bodyDots(dots)));
      m.opacityNode = there;
      m.alphaTest = 0.5;
      m.alphaToCoverage = furry;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      materials.push(m);
      known.set(from.name, m);
    }
    mesh.material = known.get(from.name)!;
  });
  return { materials, shapes };
}

const LONG = longOf(ROUND);
/** The stag before all others: he stands with his side to the viewer when a run begins. */
export const NATURES: Readonly<Record<'stag' | 'hind' | 'bear', Nature>> = {
  stag: { loop: ROUND, start: LONG * 0.28, seed: 5, speed: DEER.pace, grazes: [9, 20], stands: [7, 16], goes: [1.6, 4.2], apart: 3.5 },
  hind: { loop: ROUND, start: LONG * 0.7, seed: 23, speed: DEER.pace, grazes: [12, 26], stands: [5, 11], goes: [1.2, 3.4], apart: 3.5 },
  bear: { loop: BACK, start: longOf(BACK) * 0.27, seed: 11, speed: KINDS.bear.pace, grazes: [8, 16], stands: [4, 9], goes: [3, 8], apart: 3 },
};
const SIZE = { stag: 1, hind: 0.86, bear: 0.92 } as const;

/** The deer of the glade: a stag, a hind that grazes on the same round, another one that lies in the moss; and further back, in the mist, a bear. */
export const herdLayer: ComponentFactory<Params> = {
  type: 'wildHerd',
  version: 1,
  description: 'A stag and his hinds in the glade and a bear in the mist: they graze, listen and go on; they look up when lines are cleared, and the stag answers a QUAD.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'herd';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const rim = floatUniform(1);
    const files = await Promise.all([STAG, HIND, BEAR].map((file) => ctx.assets.loadGLTF(file)));
    const { detail } = ctx.quality;
    const layers = detail === 'low' ? 4 : detail === 'medium' ? 7 : 11;
    const u = { presence, brightness, rim, calm: p.calm };
    // The files are shared with other worlds: what is changed is a copy.
    const sources = files.map((file) => cloneSkinned(file.scene as unknown as Object3D) as Object3D);
    const dressed = [coats(ctx, g, KINDS.stag, sources[0]!, layers, u), coats(ctx, g, KINDS.hind, sources[1]!, layers, u), coats(ctx, g, KINDS.bear, sources[2]!, Math.min(6, layers), u)];
    const clips = files.map((file) => file.animations as AnimationClip[]);
    const WALKS = ['Stand_Breathing_01', 'Stand_Eating_01', 'WalkSlow'] as const;
    const stag = new Animal(sources[0]!, clips[0]!, KINDS.stag, SIZE.stag, WALKS, 0.1);
    const hind = new Animal(sources[1]!, clips[1]!, KINDS.hind, SIZE.hind, WALKS, 0.45);
    const lying = new Animal(sources[1]!, clips[1]!, KINDS.hind, SIZE.hind * 0.97, ['Lying_Breathing_01'], 0.7);
    const bear = new Animal(sources[2]!, clips[2]!, KINDS.bear, SIZE.bear, WALKS, 0.3);
    const animals = [stag, hind, lying, bear];
    for (const a of animals) group.add(a.body);
    const natures = [new Beast(NATURES.stag), new Beast(NATURES.hind), new Beast(NATURES.bear)] as const;
    const walkers = [[stag, natures[0]], [hind, natures[1]], [bear, natures[2]]] as const;
    lying.stand(BED.x, BED.ahead, BED.yaw, groundAt(BED.x, BED.ahead) - 0.02);
    lying.weigh('Lying_Breathing_01', 1);
    let resting = 0;
    let wake = 0;
    const breath = new Breath(g, presence);
    group.add(breath.object);
    let puff = 2;

    return {
      object: group,
      reactive: { brightness, rim },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1) * (g.reduced ? 0.6 : 1);
        const events = ctx.uniforms.worldEvents.value;
        walkers.forEach(([animal, nature], i) => {
          // "World events: off": they stand and breathe.
          if (events > 0) nature.step(dt, natures);
          const at = nature.at;
          const [front, back] = [0.55, -0.6].map((d) => groundAt(at.x + at.dx * d, at.ahead + at.dAhead * d)) as [number, number];
          // It looks the way it goes: `z` is towards the viewer, and the file looks along it.
          animal.stand(at.x, at.ahead, Math.atan2(at.dx, -at.dAhead), (front + back) / 2 - 0.015, Math.atan2(back - front, 1.15) * 0.7);
          const [s, e, w] = nature.shares();
          animal.weigh('Stand_Breathing_01', s);
          animal.weigh('Stand_Eating_01', e);
          animal.weigh('WalkSlow', w, Math.max(0.2, nature.speed / (nature.nature.speed * animal.size)));
          const call = i === 0 ? callAt(nature.callAge) : { raised: 0, open: 0, breath: 0 };
          animal.step(dt, nature.looking * (1 - call.raised), call.raised, call.open, g.reduced);
          const body = g.bodies[i]!;
          body.set(at.x, -at.ahead, Math.atan2(at.dx, -at.dAhead), animal.size);
          const hoof = animal.landed();
          if (hoof && nature.speed > 0.1 && p.steps > 0) ctx.sounds.emit('footstep', hoof.x, hoof.y, hoof.z, p.steps * (i === 2 ? 0.5 : 0.7));
          if (call.breath > 0.2) breath.blow(animal.muzzle, _v.copy(animal.ahead).multiplyScalar(0.75).addScaledVector(UP, 0.55), call.breath, dt);
        });
        wake = Math.max(0, wake - dt);
        resting += ((wake > 0 ? 1 : 0) - resting) * Math.min(1, dt * 1.8);
        lying.step(dt, resting, 0, 0, g.reduced);
        g.bodies[3]!.set(BED.x, -BED.ahead, BED.yaw, 0.95);
        // Cold air: at night one sees them breathe.
        puff -= dt;
        if (puff < 0 && g.day.value < 0.62) {
          puff = 2.7;
          for (const [animal, nature] of walkers.slice(0, 2)) if (nature.eating < 0.3) breath.puff(animal.muzzle, animal.ahead, 0.4);
        }
        breath.update(dt);
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') heard(g, 0.42);
        else if (e.kind === 'lock') heard(g, 0.3);
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          for (const nature of natures) nature.hear(g.alarm);
          return;
        }
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        const loud = four ? 1 : 0.55 + 0.12 * e.lines;
        heard(g, loud);
        for (const nature of natures) nature.hear(loud);
        wake = Math.max(wake, 1.5 + 3 * loud);
        if (four) natures[0].called();
      },
      onCall(call) {
        // The music sends one of them on: whoever has the most room before it.
        if (call.action === 'pass') {
          const deer = [natures[0], natures[1]].sort((a, b) => b.gapTo(natures) - a.gapTo(natures));
          if (!deer[0]!.go(natures)) deer[1]!.go(natures);
          natures[2].go(natures);
        }
        // At the height of a piece of music the stag calls, as he does at a QUAD.
        if (call.action === 'reveal') natures[0].called();
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const a of animals) a.dispose();
        for (const d of dressed) {
          for (const m of d.materials) m.dispose();
          for (const s of d.shapes) s.dispose();
        }
        breath.dispose();
        for (const file of [STAG, HIND, BEAR]) ctx.assets.release(file);
        releaseWood(ctx);
      },
    };
  },
};
