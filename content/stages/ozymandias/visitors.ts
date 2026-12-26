import { AnimationMixer, Group, MeshBasicNodeMaterial, Quaternion, SRGBColorSpace, SkinnedMesh, Vector3, type AnimationAction, type AnimationClip, type Material, type Mesh, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { dot, max, normalWorld, normalize, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, floatUniform, noBloom, restOf, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { CASTERS, byNight, calm, f, inAir, lightOn, releaseSands, sandsOf, seenFrom, smooth, tick, v3, v4, type Sands, type U1 } from './air';
import { EYE, METRE, UP, WIND } from './place';
import { falconAt, PACES, ROUND_LONG, sandAt, Visit, WALKS } from './visits';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  calm: z.number().min(0).max(1).default(0.7),
});
type Params = z.infer<typeof schema>;

const JACKAL = '/content/shared/creatures/golden-jackal.glb';
const FALCON = '/content/shared/creatures/kestrel-flying.glb';
/** The jackal is as large as the wolves of the Nile were; the falcon, a kestrel by its model, as the lanners that Horus had his head from. */
const SIZE = { jackal: 1.35, falcon: 0.27 } as const;
/** Seconds one howl takes. */
const HOWL = 4;

const _p = new Quaternion();
const _q = new Quaternion();
const _v = new Vector3();
const _w = new Vector3();
const UPWARDS = new Vector3(0, 1, 0);

/** From the place (metres) into the world: animals only come where nothing is drawn nearer than it is. */
const toWorld = (x: number, y: number, zed: number, out: Vector3): Vector3 => out.set(EYE[0] + x * METRE, EYE[1] + (y - UP) * METRE, EYE[2] + zed * METRE);

/** Turns a joint about an axis of the world, whichever way its parents are turned. */
function turnJoint(joint: Object3D, axis: Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-5) return;
  joint.parent!.getWorldQuaternion(_p);
  _q.setFromAxisAngle(axis, angle);
  joint.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p));
  joint.updateWorldMatrix(false, true);
}

/** An animal of its own, in the light of the place, that throws a shadow. */
function dressed(ctx: EnvironmentContext, g: Sands, source: Object3D, o: { readonly name: string; readonly eyes: RegExp | null; readonly presence: U1; readonly brightness: U1; readonly glint: U1; readonly calm: number }): { readonly body: Object3D; readonly materials: readonly Material[] } {
  const body = cloneSkinned(source) as Object3D;
  body.updateMatrixWorld(true);
  const dots = ctx.quality.objects === 'solid' ? 0 : 44;
  const materials: Material[] = [];
  const known = new Map<string, Material>();
  const plain = new MeshBasicNodeMaterial();
  materials.push(plain);
  const meshes: Mesh[] = [];
  body.traverse((n) => {
    if ((n as Mesh).isMesh) meshes.push(n as Mesh);
  });
  for (const mesh of meshes) {
    const from = mesh.material as Material & { map?: Texture | null };
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    if (dots) restOf(mesh, body);
    if (!known.has(from.name)) {
      if (from.map) from.map.colorSpace = SRGBColorSpace;
      const picture = from.map ? v3(v4(texture(from.map, uv())).rgb) : v3(vec3(0.03));
      const m = new MeshBasicNodeMaterial();
      m.name = `${o.name}:${from.name}`;
      const place = v3(v3(positionWorld).sub(vec3(...EYE)).div(METRE).add(vec3(0, UP, 0)));
      const seen = seenFrom(place);
      const eye = o.eyes?.test(from.name) ?? false;
      const own = v3(normalize(varying(v3(normalWorld))));
      const light = lightOn(g, { normal: own, seen, open: f(own.y.mul(0.25).add(0.75)), shade: g.shade, high: f(place.y) });
      const turned = f(dot(seen.dir, own).abs().oneMinus().clamp(0, 1));
      const rim = v3(g.light.color.moon.add(g.light.color.sun.mul(0.4)).mul(turned.pow(3)).mul(max(dot(own, g.moonward), 0).mul(0.6).add(0.05)));
      let shown = byNight(g, v3(picture.mul(0.86).mul(light.add(rim))));
      // At night its eyes throw the light back.
      if (eye) shown = v3(shown.mul(0.4).add(vec3(0.75, 1, 0.5).mul(o.glint).mul(smoothstep(0.55, 0.95, dot(seen.dir.negate(), own)))));
      m.colorNode = vec4(asShown(v3(inAir(g, shown, seen).mul(o.brightness).mul(calm(seen.dir, o.calm))), 1.06), 1);
      m.opacityNode = dots && !eye ? f(o.presence.mul(bodyDots(dots))) : f(o.presence.mul(1));
      m.alphaTest = 0.5;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      known.set(from.name, m);
      materials.push(m);
    }
    mesh.material = known.get(from.name)!;
    const skinned = mesh as SkinnedMesh;
    if (!skinned.isSkinnedMesh) continue;
    const caster = new SkinnedMesh(mesh.geometry, plain);
    caster.name = `${o.name}:shadow`;
    caster.bind(skinned.skeleton, skinned.bindMatrix);
    caster.castShadow = true;
    caster.frustumCulled = false;
    caster.layers.set(CASTERS);
    mesh.parent!.add(caster);
    caster.position.copy(mesh.position);
    caster.quaternion.copy(mesh.quaternion);
    caster.scale.copy(mesh.scale);
  }
  return { body, materials };
}

/** Its clips, each as much seen as it is wanted. The way a clip goes over the ground is taken out: here it is led. */
class Motion {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  constructor(body: Object3D, clips: readonly AnimationClip[], names: readonly string[]) {
    this.mixer = new AnimationMixer(body);
    for (const name of names) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) throw new Error(`The model has no clip "${name}"`);
      const action = this.mixer.clipAction(clip).play();
      action.setEffectiveWeight(0);
      this.actions.set(name, action);
    }
  }
  weigh(name: string, share: number, rate = 1): void {
    const a = this.actions.get(name)!;
    a.setEffectiveWeight(share);
    a.setEffectiveTimeScale(rate);
  }
  begin(name: string): void {
    this.actions.get(name)!.time = 0;
  }
  step(dt: number): void {
    this.mixer.update(dt);
  }
  dispose(): void {
    this.mixer.stopAllAction();
  }
}

/** The jackal of Anubis: at night it comes over the dune now and then, halts before the king, looks about, howls, and trots on. */
export const jackalLayer: ComponentFactory<Params> = {
  type: 'gizaJackal',
  version: 1,
  description: 'At night a jackal trots over the dune, halts before the king and looks about; it turns its head to what shines through after a clear, and howls at a QUAD.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
    const [presence, brightness, glint] = [floatUniform(1), floatUniform(p.brightness), floatUniform(0)];
    const file = await ctx.assets.loadGLTF(JACKAL);
    const { body, materials } = dressed(ctx, g, file.scene as unknown as Object3D, { name: 'jackal', eyes: /eye/i, presence, brightness, glint, calm: p.calm });
    const group = new Group();
    group.name = 'jackal';
    const stand = new Group();
    stand.scale.setScalar(SIZE.jackal * METRE);
    stand.add(body);
    group.add(stand);
    const motion = new Motion(body, file.animations as AnimationClip[], ['Trot', '1_Walk', 'Idle', 'Alert', 'Howl']);
    const neck = ['Neck1_15', 'Neck2_14', 'Head_13'].map((name) => {
      const joint = body.getObjectByName(name);
      if (!joint) throw new Error(`${JACKAL} has no joint ${name}`);
      return joint;
    });
    const held = neck.map((joint) => joint.quaternion.clone());
    const visit = new Visit(SIZE.jackal);
    let [turn, heed, looks, watches, howling] = [0, 0, 0, 0, 0];

    const come = (which: number): void => {
      if (g.day.value > 0.42 || ctx.uniforms.worldEvents.value <= 0) return;
      if (visit.come(WALKS[which % WALKS.length]!, g.reduced ? 9 : 6.5)) turn++;
    };

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        visit.step(dt * (g.reduced ? 0.7 : 1));
        // The day is not its time: it is gone when the sun comes.
        if (visit.here && g.day.value > 0.62) visit.gone = -1;
        group.visible = visit.here && presence.value > 0.5;
        if (!group.visible) return;
        const { way } = visit.walk;
        const [x, zed] = way.at(visit.gone);
        const [dx, dz] = way.ahead(visit.gone);
        const [front, back] = [0.3, -0.3].map((d) => sandAt(x + dx * d, zed + dz * d, g.heaped.value)) as [number, number];
        toWorld(x, (front + back) / 2 - 0.012, zed, stand.position);
        const yaw = Math.atan2(dx, dz);
        stand.rotation.set(Math.atan2(back - front, 0.6) * 0.85, yaw, 0, 'YXZ');

        const [trots, walks, stands] = visit.shares();
        howling += ((visit.howls < HOWL - 0.45 ? 1 : 0) - howling) * (1 - Math.exp(-dt / 0.22));
        heed = Math.max(0, heed - dt);
        watches += ((heed > 0 ? 1 : 0) - watches) * (1 - Math.exp(-dt / 0.3));
        motion.weigh('Trot', trots, visit.speed / (PACES.trot * SIZE.jackal) || 1);
        motion.weigh('1_Walk', walks, Math.max(0.5, visit.speed / (PACES.walk * SIZE.jackal)));
        motion.weigh('Howl', stands * howling);
        motion.weigh('Alert', stands * (1 - howling) * watches);
        motion.weigh('Idle', stands * (1 - howling) * (1 - watches));
        // A clip only writes what has changed: without this its turning would add up from frame to frame.
        neck.forEach((joint, i) => joint.quaternion.copy(held[i]!));
        motion.step(dt * (g.reduced ? 0.7 : 1));
        neck.forEach((joint, i) => held[i]!.copy(joint.quaternion));

        // It looks at whoever looks at it, and to the pyramid when the past shines there.
        const past = Math.min(1, g.past.value * 1.6);
        const wants = stands * (1 - howling) * (past > 0.1 || visit.stays < 4.6 ? 1 : 0);
        looks += (wants - looks) * (1 - Math.exp(-dt / 0.4));
        if (looks > 0.01) {
          stand.updateWorldMatrix(true, true);
          neck[2]!.getWorldPosition(_v);
          _w.set(EYE[0], EYE[1], EYE[2]).lerp(toWorld(40, 14, -110, new Vector3()), past);
          let side = Math.atan2(_w.x - _v.x, _w.z - _v.z) - yaw;
          side = Math.atan2(Math.sin(side), Math.cos(side));
          const much = Math.max(-1.3, Math.min(1.3, side)) * smooth(0, 1, looks);
          neck.forEach((joint, i) => turnJoint(joint, UPWARDS, much * [0.25, 0.3, 0.45][i]!));
        }
        glint.value = 1.5 * smooth(0.4, 0.05, g.day.value);
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') heed = 1.2;
        if (e.kind !== 'clear') return;
        heed = 2.5;
        if ((e.lines >= 4 || e.perfectClear) && visit.howl(HOWL)) motion.begin('Howl');
      },
      onCall(call) {
        if (call.action === 'pass') come(typeof call.params.way === 'number' ? call.params.way : turn);
        if (call.action === 'reveal' && visit.howl(HOWL)) motion.begin('Howl');
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        motion.dispose();
        for (const m of materials) m.dispose();
        ctx.assets.release(JACKAL);
        releaseSands(ctx);
      },
    };
  },
};

/** The falcon of Horus: by day it comes to stand on the wind before the pyramid, stoops low over the sand, and is gone. */
export const falconLayer: ComponentFactory<Params> = {
  type: 'gizaFalcon',
  version: 1,
  description: 'By day a falcon hangs on the wind before the pyramid, stoops low over the sand and leaves; its shadow runs over the ripples.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
    const [presence, brightness, glint] = [floatUniform(1), floatUniform(p.brightness), floatUniform(0)];
    const file = await ctx.assets.loadGLTF(FALCON);
    const { body, materials } = dressed(ctx, g, file.scene as unknown as Object3D, { name: 'falcon', eyes: null, presence, brightness, glint, calm: p.calm });
    const group = new Group();
    group.name = 'falcon';
    const stand = new Group();
    stand.scale.setScalar(SIZE.falcon * METRE);
    // It turns about its breast, not about its feet.
    body.position.y -= 0.35;
    stand.add(body);
    group.add(stand);
    const motion = new Motion(body, file.animations as AnimationClip[], ['wingFlap']);
    let [age, beats] = [1e4, 1];

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1) * (g.reduced ? 0.6 : 1);
        age += dt;
        group.visible = age < ROUND_LONG && presence.value > 0.5;
        if (!group.visible) return;
        const { at, ahead, beats: wants, banks, up } = falconAt(age, WIND);
        toWorld(at[0], at[1] + Math.sin(frame.time * 3.1) * 0.06 * up, at[2], stand.position);
        stand.rotation.set(-Math.asin(Math.max(-0.95, Math.min(0.95, ahead[1]))) - up, Math.atan2(ahead[0], ahead[2]), banks, 'YXZ');
        beats += (wants - beats) * (1 - Math.exp(-dt / 0.14));
        // Without its beat it holds its wings spread: so it glides.
        motion.weigh('wingFlap', beats * (up > 0.25 ? 0.62 : 0.8), up > 0.25 ? 5.4 : 4.1);
        motion.step(dt);
      },
      onCall(call) {
        if (call.action !== 'pass' || g.day.value < 0.58 || ctx.uniforms.worldEvents.value <= 0) return;
        if (age > ROUND_LONG) age = 0;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        motion.dispose();
        for (const m of materials) m.dispose();
        ctx.assets.release(FALCON);
        releaseSands(ctx);
      },
    };
  },
};
