import { AnimationMixer, Group, MeshBasicNodeMaterial, Quaternion, SRGBColorSpace, Vector3, type AnimationAction, type AnimationClip, type Material, type Mesh, type Node, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, dot, float, mix, normalWorld, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, floatUniform, noBloom, restOf, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { clearAir, dawned, f, lightDir, releaseWood, seenAt, sideOf, smooth, tick, v3, veilLit, wake, woodOf } from './air';
import { Giant, PACE } from './giant';
import { EYE, GIANT, SCALE, WATER, worldOf } from './place';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.6),
  /** How far he stands under water (metres). */
  wades: z.number().min(0).max(8).default(1.9),
  /** How loud his steps are. */
  steps: z.number().min(0).max(2).default(0.8),
});
type Params = z.infer<typeof schema>;

export const STAG_FILE = '/content/shared/creatures/elk.glb';

/** The clips' own way over the ground is taken out of them: here his round carries him. */
function onTheSpot(clip: AnimationClip): AnimationClip {
  const out = clip.clone();
  out.tracks = out.tracks.filter((t) => !/RigRoot\S*\.position$/.test(t.name));
  return out;
}

/** The mesh of his antlers. */
export function antlersOf(root: Object3D): Mesh {
  let found: Mesh | null = null;
  root.traverse((o) => {
    if ((o as Mesh).isMesh && /chifre/i.test(o.name + (o.parent?.name ?? ''))) found = o as Mesh;
  });
  if (!found) throw new Error('elk.glb has no antlers');
  return found;
}

const _q = new Quaternion();
const _p = new Quaternion();
const _v = new Vector3();
const UP = new Vector3(0, 1, 0);
/** From how far one hears his steps (the world's units). */
const HEARD = 58;

/** Turns a joint about the upright, whichever way its parents are turned. */
function turnUpright(joint: Object3D, angle: number): void {
  joint.parent!.getWorldQuaternion(_p);
  _q.setFromAxisAngle(UP, angle);
  joint.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p));
  joint.updateWorldMatrix(false, true);
}

/** The giant of the wood: a stag eleven times as large as one, who has stood in this water longer than its trees. What looks like a dead tree before the moon may be his antlers. */
export const stagLayer: ComponentFactory<Params> = {
  type: 'veilStag',
  version: 1,
  description: 'A stag as tall as the trees who wades through the drowned wood; a QUAD makes him look up, and every light of the wood flies to his antlers.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'giant';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const rim = floatUniform(1);
    const file = await ctx.assets.loadGLTF(STAG_FILE);
    const root = file.scene as never as Object3D;
    root.updateWorldMatrix(true, true);
    const own = cloneSkinned(root) as Object3D;
    const materials: Material[] = [];
    /** Dots to a metre of a stag, for who wants him in dots. His antlers are too fine for them. */
    const dots = ctx.quality.objects === 'solid' ? null : 19;

    const coat = (mesh: Mesh): Material => {
      const source = mesh.material as Material & { map?: Texture | null };
      const horn = /chifre/i.test(source.name);
      const eye = !horn && !/head|body/i.test(source.name);
      if (source.map) source.map.colorSpace = SRGBColorSpace;
      const picture = source.map ? v3((texture(source.map, uv()) as unknown as Node<'vec4'>).rgb) : v3(vec3(0.02));
      const m = new MeshBasicNodeMaterial();
      m.name = source.name;
      const at = v3(positionWorld);
      const normal = v3(normalWorld);
      const seen = seenAt(at);
      const grey = f(dot(picture, vec3(0.3, 0.6, 0.1)));
      // Where it is on him while he stands at rest (metres of a stag).
      const q = v3(varying(v3(attribute<'vec3'>('rest', 'vec3'))));
      // An old one: his coat has gone grey, moss grows where the rain runs down him.
      const patches = f(bakedNoise(v3(q.mul(5))));
      const mossy = f(smoothstep(0.25, 0.8, normal.y.add(patches.mul(0.5))));
      // His hair lies along him; in the horn run grooves.
      const hair = horn ? f(bakedNoise(v3(q.mul(vec3(40, 9, 40)))).mul(0.3)) : f(bakedNoise(v3(q.mul(vec3(46, 17, 13)))).mul(0.34).add(bakedNoise(v3(q.mul(vec3(110, 60, 31)))).mul(0.26)));
      const fur = v3(mix(vec3(grey), picture, 0.6).mul(horn ? 0.95 : 0.9).mul(hair.add(1)));
      const albedo = v3(mix(fur, vec3(0.13, 0.17, 0.07).mul(patches.mul(0.4).add(1)), mossy.mul(horn ? 0.35 : 0.5)));
      // Whoever stands before the light has a bright edge: it shines through his hair.
      const into = f(dot(seen.dir, lightDir(g)).max(0));
      const edge = f(dot(seen.dir, normal).abs().oneMinus().clamp(0, 1).pow(horn ? 4 : 6));
      // Most of it from above: there the light comes round him.
      const over = f(normal.y.mul(0.5).add(0.6).clamp(0.1, 1));
      const back = v3(mix(c.moon, v3(c.sun.mul(0.3)), dawned(g)).mul(edge.mul(over).mul(into.pow(4)).mul(rim)).mul(horn ? 0.35 : 0.5));
      const glow = eye ? v3(c.lamp.mul(0.02)) : back;
      const wet = f(smoothstep(4.6, 1.2, seen.at.y));
      const lit = veilLit(g, { albedo: v3(albedo.mul(wet.mul(-0.55).add(1))), normal, at, soft: horn ? 0.05 : 0.12, open: f(normal.y.mul(0.35).add(0.5)), glow });
      m.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(mix(float(p.calm), 1, sideOf(seen.dir)))), 1.08), 1);
      let there = f(revealMask(presence, 1400));
      if (dots && !horn) there = f(there.mul(bodyDots(dots)));
      m.opacityNode = there;
      m.alphaTest = 0.5;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      materials.push(m);
      return m;
    };
    const coats = new Map<string, Material>();
    own.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as Material).name;
      restOf(mesh, own);
      if (!coats.has(name)) coats.set(name, coat(mesh));
      mesh.material = coats.get(name)!;
      mesh.frustumCulled = false;
    });
    const body = new Group();
    body.scale.setScalar(GIANT * SCALE);
    body.add(own);
    group.add(body);

    // ---- How he moves
    const clip = (name: string): AnimationClip => {
      const found = (file.animations as AnimationClip[]).find((a) => a.name === name);
      if (!found) throw new Error(`elk.glb has no clip ${name}`);
      return onTheSpot(found);
    };
    const mixer = new AnimationMixer(own);
    const [stand, drink, walk] = ['Stand_Breathing_01', 'Stand_Eating_01', 'WalkSlow'].map((name) => mixer.clipAction(clip(name)).play()) as [AnimationAction, AnimationAction, AnimationAction];
    const joint = (name: string): Object3D => {
      const found = own.getObjectByName(name);
      if (!found) throw new Error(`elk.glb has no joint ${name}`);
      return found;
    };
    const neck = ['RigNeck1_019', 'RigNeck2_020', 'RigNeck3_021', 'RigHead_00'].map(joint);
    // How his clips have left the joints of his neck, before he turned his head.
    const held = neck.map((bone) => bone.quaternion.clone());
    const feet = ['RigLBLegAnkle_06', 'RigRBLegAnkle_010', 'RigLFLegAnkle_018', 'RigRFLegAnkle_034'].map(joint);
    const up = feet.map(() => false);
    const antlers = antlersOf(own);
    // Where his antlers are in the file, at rest (metres of a stag): from there to where they are now is one step.
    const rest = antlersOf(root).matrixWorld.clone().premultiply(root.matrixWorld.clone().invert()).invert();
    const giant = new Giant();

    const place = (): void => {
      const at = giant.place;
      const [x, , z1] = worldOf(at.x, at.ahead);
      body.position.set(x, WATER - p.wades * SCALE, z1);
      // He looks the way he goes: `z` is towards the viewer, and the file looks along it.
      body.rotation.y = Math.atan2(at.dx, -at.dAhead);
      const [s, d, w] = giant.shares();
      stand.setEffectiveWeight(s);
      drink.setEffectiveWeight(d);
      walk.setEffectiveWeight(w);
    };

    return {
      object: group,
      reactive: { brightness, rim },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        const events = ctx.uniforms.worldEvents.value;
        // "World events: off": he stands and breathes.
        if (events > 0) giant.step(dt * (g.reduced ? 0.6 : 1));
        place();
        stand.setEffectiveTimeScale(1);
        drink.setEffectiveTimeScale(1);
        walk.setEffectiveTimeScale(Math.max(0.15, giant.walk));
        // A clip only writes what has changed: without this his turning would add up from frame to frame.
        neck.forEach((bone, i) => bone.quaternion.copy(held[i]!));
        mixer.update(dt * PACE * (g.reduced ? 0.6 : 1));
        neck.forEach((bone, i) => held[i]!.copy(bone.quaternion));
        body.updateWorldMatrix(true, true);
        // He turns his head to whoever has called him, as far as a neck goes.
        if (giant.look > 0.001) {
          const heading = body.rotation.y;
          const here = neck[3]!.getWorldPosition(_v);
          let angle = Math.atan2(EYE.x - here.x, EYE.z - here.z) - heading;
          angle = Math.atan2(Math.sin(angle), Math.cos(angle));
          const much = Math.max(-1.3, Math.min(1.3, angle)) * smooth(0, 1, giant.look);
          neck.forEach((bone, i) => turnUpright(bone, much * [0.16, 0.22, 0.27, 0.35][i]!));
        }
        g.head.value.multiplyMatrices(antlers.matrixWorld, rest);
        // Every step sends a ring over the water: it arrives before one has seen him.
        feet.forEach((foot, i) => {
          foot.getWorldPosition(_v);
          const high = (_v.y - WATER) / SCALE;
          if (up[i] && high < 0.35 && giant.walk > 0.05) {
            wake(g, (_v.x - EYE.x) / SCALE, (EYE.z - _v.z) / SCALE, (i < 2 ? 0.8 : 1) * (g.reduced ? 0.4 : 1));
            up[i] = false;
            // Heard from where he walks, but as near as something so large sounds.
            const near = HEARD / Math.hypot(_v.x - EYE.x, _v.z - EYE.z);
            if (p.steps > 0) ctx.sounds.emit('footstep', EYE.x + (_v.x - EYE.x) * near, WATER, EYE.z + (_v.z - EYE.z) * near, Math.min(1, p.steps * (i < 2 ? 0.75 : 1)));
          } else if (high > 0.9) up[i] = true;
        });
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        // The air clears: a tree more for every line.
        clearAir(g, four ? 0.92 : 0.4 + 0.12 * e.lines + (e.spin ? 0.1 : 0), four ? 9 : 4.6 + 0.4 * e.lines);
        if (!four) return;
        giant.called();
        g.crownAge = 0;
      },
      onCall(call) {
        // The music sends him on his way, or opens the mist a little.
        if (call.action === 'pass') giant.go();
        if (call.action === 'reveal') clearAir(g, Number(call.params.power ?? 0.4) * Math.min(1, call.strength), Number(call.params.long ?? 7));
      },
      setPresence(v) {
        presence.value = v;
        body.visible = v > 1e-3;
      },
      dispose() {
        mixer.stopAllAction();
        for (const m of materials) m.dispose();
        ctx.assets.release(STAG_FILE);
        releaseWood(ctx);
      },
    };
  },
};
