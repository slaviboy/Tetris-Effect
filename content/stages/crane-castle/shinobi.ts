import { AnimationMixer, BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4, type AnimationAction, type AnimationClip, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, cameraPosition, cross, dot, exp, float, length, max, normalWorld, normalize, positionGeometry, positionWorld, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, floatUniform, noBloom, restOf, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type F } from './air';
import { FIRELIGHT, calmNode, distant, fromEye, held, toWorld } from './nodes';
import { picture } from './pictures';
import { EYE, SCALE } from './place';
import { CLIPS, HIDDEN, WAYS, beginsAt, clipAt, comeFor, raid, smokeOf, type ClipName, type Run } from './raid';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** How thick the smoke is they come and go in. */
  smoke: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

const MODEL = 'models/shinobi.glb';
/** Men there can be at once, clouds of smoke, and puffs in one of them. */
const [MEN, CLOUDS, PUFFS] = [10, 14, 18];
/** Seconds a cloud lasts. */
const LASTS = 2.1;
/** Dots to a metre of him, for who wants him in dots; on the wall he is too small for them. */
const DOTS = 25;

/** He in the light of the hour: before the moon he is a shadow with a bright edge. */
function manMaterial(air: Air, map: Texture, own: { readonly brightness: F; readonly presence: F }, there: F): MeshBasicNodeMaterial {
  const c = air.u.color;
  const n = v3(normalize(varying(v3(normalWorld))));
  const at = fromEye(v3(positionWorld));
  const look = v3(normalize(positionWorld.sub(cameraPosition)));
  const cloth = v3(v4(texture(map, uv())).rgb);
  // The sky lights him from above, what lies behind the viewer from the front.
  const sky = v3(v3(c.fill).mul(n.y.mul(0.35).add(0.75)));
  const dawn = v3(v3(c.dawn).mul(n.z.mul(0.45).add(0.5).max(0.1)));
  const moon = v3(v3(c.moon).mul(max(dot(n, air.u.moonward), 0)));
  const sun = v3(v3(c.key).mul(max(dot(n, air.u.sun), 0).mul(air.u.low.add(air.u.high))));
  // Seen against the light, the edge of his clothes shines.
  const edge = f(dot(look, n).abs().oneMinus().clamp(0, 1).pow(3));
  const rim = v3(v3(c.moon).mul(edge).mul(max(dot(n, air.u.moonward).add(0.25), 0)).mul(0.5).mul(smoothstep(0, 0.2, air.u.amount.halo)));
  const lit = v3(cloth.mul(sky.add(dawn).add(moon).add(sun)).add(rim.mul(cloth.add(0.12))));
  const m = new MeshBasicNodeMaterial();
  m.name = 'ninja';
  m.colorNode = vec4(asShown(v3(distant(air, held(lit), look, f(length(at))).mul(own.brightness).mul(calmNode(air, look))), 1.06).mul(own.presence), 1);
  m.opacityNode = there;
  m.alphaTest = 0.5;
  m.fog = false;
  m.userData.ownNight = true;
  return noBloom(m);
}

/** One of them, who waits to be called. */
class Man {
  readonly body = new Group();
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private readonly meshes: Mesh[] = [];
  /** What he does now, the second at which he was called, and whether the smoke is there in which he goes. */
  run: Run | null = null;
  called = 0;
  smoked = false;

  constructor(source: Object3D, clips: readonly AnimationClip[]) {
    const own = cloneSkinned(source) as Object3D;
    own.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      (o as Mesh).frustumCulled = false;
      this.meshes.push(o as Mesh);
    });
    // The clips walk along z: here that is to the right.
    this.body.rotation.y = Math.PI / 2;
    this.body.scale.setScalar(SCALE);
    this.body.visible = false;
    this.body.add(own);
    this.mixer = new AnimationMixer(own);
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) throw new Error(`${MODEL} has no clip "${name}"`);
      const action = this.mixer.clipAction(clip).play();
      action.setEffectiveWeight(0);
      this.actions.set(name, action);
    }
  }
  wear(material: MeshBasicNodeMaterial): void {
    for (const mesh of this.meshes) mesh.material = material;
  }
  begin(run: Run, called: number): void {
    this.run = run;
    this.called = called;
    this.smoked = false;
    const way = WAYS[run.way];
    this.body.position.set(EYE[0] + beginsAt(run) * SCALE, EYE[1] + way.y * SCALE, EYE[2] - way.away * SCALE);
    for (const [name, action] of this.actions) action.setEffectiveWeight(name === run.clip ? 1 : 0);
  }
  /** Shows him as he is at `now`; true at the moment at which he throws the smoke he goes in. */
  show(now: number): boolean {
    const { run } = this;
    if (!run) return false;
    const t = now - this.called;
    const goes = !this.smoked && t >= run.ends;
    if (goes) this.smoked = true;
    if (t > run.ends + HIDDEN) {
      this.run = null;
      this.body.visible = false;
      return goes;
    }
    this.body.visible = t > run.begins + HIDDEN;
    this.actions.get(run.clip)!.time = Math.min(CLIPS[run.clip].seconds - 1e-3, Math.max(0, clipAt(run, t)));
    this.mixer.update(0);
    return goes;
  }
  dispose(): void {
    this.mixer.stopAllAction();
  }
}

/** The clouds they come and go in: a burst that soon stands still, swells, and drifts off with the wind. */
function clouds(air: Air, own: { readonly smoke: F; readonly presence: F; readonly now: F }, puffs: number): { readonly mesh: Mesh; readonly at: Vector4[]; readonly how: Vector4[] } {
  const { u } = air;
  const c = u.color;
  const at = Array.from({ length: CLOUDS }, () => new Vector4(0, 0, -20, -1e3));
  const how = Array.from({ length: CLOUDS }, () => new Vector4(1, 0, 0, 0));
  const [placed, shaped] = [uniformArray(at, 'vec4'), uniformArray(how, 'vec4')];
  const sheet = new InstancedBufferGeometry();
  sheet.setAttribute('position', new BufferAttribute(Float32Array.from([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  sheet.setIndex([0, 1, 2, 2, 1, 3]);
  const rand = seeded(31);
  const lots = new Float32Array(CLOUDS * puffs * 4);
  const which = new Float32Array(CLOUDS * puffs * 2);
  for (let i = 0; i < CLOUDS * puffs; i++) {
    // Out to all sides, more to the sides than up and down.
    const [turn, up] = [rand() * Math.PI * 2, rand() * 2 - 1];
    const flat = Math.sqrt(1 - up * up);
    lots.set([Math.cos(turn) * flat, up * 0.8, Math.sin(turn) * flat, rand()], i * 4);
    which.set([Math.floor(i / puffs), rand()], i * 2);
  }
  sheet.setAttribute('puffLot', new InstancedBufferAttribute(lots, 4));
  sheet.setAttribute('puffOf', new InstancedBufferAttribute(which, 2));
  sheet.instanceCount = CLOUDS * puffs;
  const lot = v4(attribute<'vec4'>('puffLot', 'vec4'));
  const of = v2(attribute<'vec2'>('puffOf', 'vec2'));
  const cloud = v4(placed.element(of.x.toInt()));
  const kind = v4(shaped.element(of.x.toInt()));
  const age = f(own.now.sub(cloud.w).clamp(0, LASTS + 1));
  const size = f(kind.x);
  const burst = f(exp(age.mul(-7)).oneMinus());
  const reach = f(burst.mul(lot.w.mul(0.75).add(0.3)).add(age.mul(0.1)).mul(size).mul(0.8));
  const here = v3(cloud.xyz.add(lot.xyz.mul(reach)).add(vec3(age.mul(f(u.wind).mul(-0.5).sub(0.05)), age.mul(of.y.mul(0.28).add(0.12)), 0)));
  const half = f(burst.mul(0.42).add(0.16).add(age.mul(0.16)).mul(of.y.mul(0.5).add(0.75)).mul(size));
  const middle = toWorld(here);
  const back = v3(normalize(v3(cameraPosition).sub(middle)));
  const side = v3(normalize(cross(vec3(0, 1, 0), back)));
  const m = new MeshBasicNodeMaterial();
  m.name = 'smoke of the ninja';
  m.positionNode = middle.add(side.mul(positionGeometry.x.mul(half).mul(SCALE))).add(v3(cross(back, side)).mul(positionGeometry.y.mul(half).mul(SCALE)));
  const q = v2(varying(vec2(positionGeometry.xy)));
  const [vAge, vLot, vFires] = [f(varying(age)), f(varying(f(of.y.mul(37).add(of.x.mul(5.3))))), f(varying(f(kind.y)))];
  const wisps = f(bakedNoise(v3(vec3(q.x.mul(0.9).add(vLot), q.y.mul(0.9).sub(vAge.mul(0.35)), vLot.mul(1.7)))).add(bakedNoise(v3(vec3(q.x.mul(2.3).add(vLot), q.y.mul(2.3).sub(vAge.mul(0.5)), vLot.mul(3.1)))).mul(0.55)).add(bakedNoise(v3(vec3(q.x.mul(5.1).add(vLot), q.y.mul(5.1), vLot.mul(2.1)))).mul(0.28)));
  const thick = f(smoothstep(0.02, 1, f(length(q)).add(wisps.mul(0.62))).oneMinus().mul(smoothstep(0.5, 0.97, length(q)).oneMinus()));
  const there = f(thick.mul(smoothstep(0, 0.06, vAge)).mul(smoothstep(0.3, LASTS, vAge).oneMinus().pow(1.3)).mul(own.smoke).mul(0.8));
  // Thin smoke is blue in the light of the night; the moon shines through it from behind, the fires by the keep colour it a little.
  const look = v3(normalize(positionWorld.sub(cameraPosition)));
  const through = f(max(dot(look, u.moonward), 0).pow(24));
  const round = f(q.y.mul(0.2).add(0.8).add(wisps.mul(0.16)));
  const light = v3(v3(c.fill).mul(0.9).add(v3(c.moon).mul(vec3(0.8, 0.95, 1.3)).mul(through.mul(0.4).add(0.32))).add(v3(c.dawn).mul(0.6)).add(v3(c.key).mul(q.x.mul(0.15).add(0.5)).mul(u.low.add(u.high))).add(vec3(...FIRELIGHT).mul(f(u.amount.castle).mul(0.05).mul(vFires))));
  m.colorNode = vec4(asShown(v3(vec3(0.54, 0.62, 0.78).mul(light).mul(round).mul(calmNode(air, look))), 1.05).mul(own.presence), there.mul(own.presence).min(0.94));
  m.transparent = true;
  m.depthWrite = false;
  m.blending = NormalBlending;
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  const mesh = new Mesh(sheet, m);
  mesh.name = 'smoke:particles';
  mesh.frustumCulled = false;
  mesh.renderOrder = -9;
  return { mesh, at, how };
}

/** The ninja: one for every line cleared, over the roof, before the moon, and along the wall into the castle. */
export const shinobiLayer: ComponentFactory<Params> = {
  type: 'craneShinobi',
  version: 1,
  description: 'Ninja on the roofs: every cleared line sends one of them running over the tiles, he leaps before the moon, is gone in a cloud of smoke and gets into the castle over its wall; four come for a QUAD.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const now = uniform(0);
    const own = { brightness: floatUniform(p.brightness), smoke: floatUniform(p.smoke), presence: floatUniform(1), now: f(now) };
    const [file, map] = await Promise.all([ctx.assets.loadGLTF(MODEL), picture(ctx, 'shinobi', { color: true })]);
    const source = file.scene as unknown as Object3D;
    source.updateMatrixWorld(true);
    const inDots = ctx.quality.objects !== 'solid';
    if (inDots) source.traverse((o) => {
      if ((o as Mesh).isMesh) restOf(o as Mesh, source);
    });
    const shown = { brightness: f(own.brightness), presence: f(own.presence) };
    const near = manMaterial(air, map, shown, inDots ? f(bodyDots(DOTS)) : f(float(1)));
    // On the wall before the keep he is too small to be made of dots.
    const far = inDots ? manMaterial(air, map, shown, f(float(1))) : near;
    const group = new Group();
    group.name = 'ninja';
    const men = Array.from({ length: MEN }, () => new Man(source, file.animations as AnimationClip[]));
    for (const man of men) {
      man.wear(near);
      group.add(man.body);
    }
    const puffs = ctx.quality.detail === 'low' ? Math.round(PUFFS / 2) : PUFFS;
    const smoke = clouds(air, { smoke: f(own.smoke), presence: f(own.presence), now: f(now) }, puffs);
    smoke.mesh.visible = false;
    group.add(smoke.mesh);

    /** Who is still to come: his run, and the second at which he was called. */
    const waiting: { readonly run: Run; readonly called: number }[] = [];
    let seconds = 0;
    let nextCloud = 0;
    let lastCloud = -1e3;
    const puff = (at: readonly [number, number, number], run: Run): void => {
      smoke.at[nextCloud]!.set(at[0], at[1], at[2], seconds);
      // By the keep a larger cloud, and one that the fires reach.
      const byTheKeep = run.way === 'wall';
      smoke.how[nextCloud]!.set(byTheKeep ? 1.15 : 1, byTheKeep ? 1 : 0, 0, 0);
      nextCloud = (nextCloud + 1) % CLOUDS;
      lastCloud = seconds;
    };
    const call = (count: number, whole = false): void => {
      const events = ctx.uniforms.worldEvents.value;
      if (events < 0.02 || count < 1) return;
      const many = ctx.quality.reducedMotion || events < 0.6 ? 1 : count;
      for (const run of raid(many, whole)) waiting.push({ run, called: seconds });
    };

    return {
      object: group,
      reactive: { brightness: own.brightness, smoke: own.smoke },
      update(frame) {
        seconds += Math.min(0.1, Math.max(0, frame.dt));
        now.value = seconds;
        for (let i = waiting.length - 1; i >= 0; i--) {
          const { run, called } = waiting[i]!;
          if (seconds - called < run.begins) continue;
          waiting.splice(i, 1);
          const man = men.find((m) => !m.run);
          if (!man) continue;
          man.begin(run, called);
          man.wear(run.way === 'roof' ? near : far);
          puff(smokeOf(run).from, run);
        }
        for (const man of men) {
          const { run } = man;
          if (run && man.show(seconds)) puff(smokeOf(run).to, run);
        }
        smoke.mesh.visible = seconds - lastCloud < LASTS + 0.1;
      },
      onGameEvent(event) {
        if (event.kind === 'clear') call(comeFor(event.lines, event.perfectClear));
      },
      onCall(request) {
        // The music sends one over the whole roof.
        if (request.action === 'pass') call(1, true);
      },
      setPresence(v) {
        own.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const man of men) man.dispose();
        near.dispose();
        if (far !== near) far.dispose();
        smoke.mesh.geometry.dispose();
        (smoke.mesh.material as MeshBasicNodeMaterial).dispose();
        map.dispose();
        ctx.assets.release(MODEL);
        releaseAir(ctx, air);
      },
    };
  },
};
