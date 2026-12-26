import { Group, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, dot, float, mix, normalWorld, normalize, positionWorld, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, floatUniform, noBloom, restOf, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { beam, dawned, f, lightDir, meadowLit, meadowOf, pluck, releaseMeadow, shaking, sideOf, smooth, tick, toEye, v3 } from './air';
import { LEGS, Walker, legShape } from './gait';
import { CM, HUB, OUT, RIGHT, UP, worldOf } from './place';
import { meshOf, tint } from './plants';
import { WEB } from './silk';
import { PLUCK, swingAt } from './swing';

const schema = z.object({
  /** Times as large as she is. */
  size: z.number().positive().default(1.25),
  calm: z.number().min(0).max(1).default(0.5),
  /** How loud her steps are. */
  steps: z.number().min(0).max(2).default(0.7),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/spider.glb';
/** The middle of her body lies here in the file (metres; head towards -x, back up), and the web so far under it. */
const MIDDLE = -0.0045;
const HANGS = 0.0034;
/** Head down: so a wasp spider sits in her web. */
const DOWN = -Math.PI / 2;

interface LegBones {
  readonly bones: readonly Object3D[];
  readonly hip: Vector3;
  readonly lengths: readonly number[];
  /** For every piece: from the way it lies in the file to one that lies along x with its bend about z. */
  readonly rest: readonly Matrix4[];
}

const [_m, _n] = [new Matrix4(), new Matrix4()];
const [_x, _y, _z, _p, _q, _r] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const BACK = new Vector3(0, 1, 0);

/** Three ways at right angles: `along`, one towards `up`, and the third. */
function basis(along: Vector3, up: Vector3, out: Matrix4): Matrix4 {
  _x.copy(along).normalize();
  _z.crossVectors(_x, up).normalize();
  _y.crossVectors(_z, _x);
  return out.makeBasis(_x, _y, _z);
}

function legOf(root: Object3D, name: string): LegBones {
  const parts = ['thigh', 'shin', 'foot', 'toe', 'tip'].map((part) => {
    const found = root.getObjectByName(`${name}-${part}`);
    if (!found) throw new Error(`the spider has no ${name}-${part}`);
    return found;
  });
  // In the file no bone is turned: where a joint is, is the sum of the ways to it.
  const at = parts.map((o) => {
    const p = new Vector3();
    for (let b: Object3D | null = o; b && b !== root; b = b.parent) p.add(b.position);
    return p;
  });
  const across = at[4]!.clone().sub(at[0]!);
  const side = new Vector3().crossVectors(across, BACK).normalize();
  const rest = [0, 1, 2, 3].map((i) => {
    const along = at[i + 1]!.clone().sub(at[i]!);
    return basis(along, new Vector3().crossVectors(side, along), new Matrix4()).clone().transpose();
  });
  return { bones: parts.slice(0, 4), hip: at[0]!, lengths: [0, 1, 2, 3].map((i) => at[i + 1]!.distanceTo(at[i]!)), rest };
}

/** The one who built it: a wasp spider, scanned from a real one and given joints. She feels every landing, walks to where the stack grows, and shakes her web after a QUAD. */
export const spiderLayer: ComponentFactory<Params> = {
  type: 'webSpider',
  version: 1,
  description: 'A wasp spider in the middle of her web. She feels every landing through the threads, comes nearer when the stack grows, and shakes the whole web after a QUAD.',
  schema,
  async create(ctx, p) {
    const g = meadowOf(ctx);
    const group = new Group();
    group.name = 'spider';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const rim = floatUniform(1);
    const file = await ctx.assets.loadGLTF(FILE);
    const source = file.scene as never as Object3D;
    source.updateWorldMatrix(true, true);
    const own = cloneSkinned(source) as Object3D;
    const mesh = meshOf(own);
    restOf(mesh, own);
    /** Dots to a metre of her, for who wants her in dots; there is less of her then, so they shine more. */
    const dots = ctx.quality.objects === 'solid' ? null : 1650;

    const material = new MeshBasicNodeMaterial();
    const at = v3(positionWorld);
    const dir = v3(normalize(toEye(at)).negate());
    const normal = v3(normalWorld);
    const color = tint();
    const rest = v3(varying(v3(attribute<'vec3'>('rest', 'vec3'))));
    // Fine short hair, silver on her head: it catches the light at her edges.
    const hair = f(bakedNoise(v3(rest.mul(2600))).mul(0.16).add(bakedNoise(v3(rest.mul(900))).mul(0.12)));
    const pale = f(smoothstep(0.25, 0.7, dot(color, vec3(0.3, 0.6, 0.1))));
    const lit = meadowLit(g, { albedo: v3(color.mul(hair.add(1.06))), normal, at, through: 0.3, soft: 0.06, front: 0.12, round: 0.85, gloss: f(mix(float(0.8), 0.3, pale)) });
    const edge = f(dot(dir, normal).abs().oneMinus().clamp(0, 1).pow(3));
    const into = f(dot(normal, lightDir(g)).mul(0.5).add(0.5).pow(2));
    const fringe = v3(beam(g).mul(edge.mul(into).mul(0.62).mul(rim)).mul(color.mul(0.6).add(0.32)));
    const more = dots ? f(mix(float(2.6), 1.35, dawned(g))) : f(float(1));
    material.colorNode = vec4(asShown(v3(lit.add(fringe).mul(more).mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.06), 1);
    let there = f(revealMask(presence, 1400));
    if (dots) there = f(there.mul(bodyDots(dots)));
    material.opacityNode = there;
    material.alphaTest = 0.5;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    mesh.material = material;
    mesh.frustumCulled = false;

    const unit = CM * 100 * p.size;
    const stand = new Group();
    stand.matrixAutoUpdate = false;
    stand.add(own);
    group.add(stand);
    const legs = LEGS.map((leg) => legOf(own, leg.name));
    const belly = own.getObjectByName('abdomen')!;
    const mm = unit / 1000;
    const walker = new Walker(WEB, mm, 0, 0, DOWN);
    const right = new Vector3(...RIGHT);
    const up = new Vector3(...UP);
    const out = new Vector3(...OUT);

    /** How she holds herself: drawn in after a fright, 0..1; and when she next goes somewhere. */
    let tense = 0;
    let alert = 0;
    let feltAt = -999;
    let leave = 0;
    let heard = 0;

    /** The matrix from her own metres to the world, `low` metres nearer to the web than she sits at rest. */
    const pose = (low: number, pitch: number, roll: number): void => {
      const [a, b, n] = swingAt(g, walker.u, walker.v);
      const head = _p.copy(right).multiplyScalar(Math.cos(walker.turn)).addScaledVector(up, Math.sin(walker.turn));
      // The web leans her with it.
      const [d1, d2] = [swingAt(g, walker.u + 2, walker.v)[2] - n, swingAt(g, walker.u, walker.v + 2)[2] - n];
      const back = _q.copy(out).addScaledVector(right, -d1 / 2).addScaledVector(up, -d2 / 2).normalize();
      const left = _r.crossVectors(back, head).normalize();
      back.addScaledVector(head, pitch).addScaledVector(left, roll).normalize();
      head.crossVectors(left, back).normalize();
      _x.copy(head).negate().multiplyScalar(unit);
      _y.copy(back).multiplyScalar(unit);
      _z.crossVectors(_x, _y).multiplyScalar(1 / unit);
      _m.makeBasis(_x, _y, _z);
      const from = new Vector3(...worldOf(walker.u + a, walker.v + b, n)).addScaledVector(_y, HANGS - low).addScaledVector(_x, -MIDDLE);
      _m.setPosition(from);
      stand.matrix.copy(_m);
      stand.matrixWorldNeedsUpdate = true;
    };

    const turns = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
    const placeLegs = (reach: number): void => {
      _n.copy(stand.matrix).invert();
      legs.forEach((leg, i) => {
        const [u, v, high] = walker.footAt(i);
        const [a, b, n] = swingAt(g, u, v);
        const foot = new Vector3(...worldOf(u + a, v + b, n + high * mm)).applyMatrix4(_n);
        const line = foot.sub(leg.hip);
        // Drawn in, she pulls her feet towards her and the threads with them.
        line.multiplyScalar(1 - 0.05 * reach);
        const whole = leg.lengths.reduce((s, l) => s + l, 0);
        const angles = legShape(leg.lengths, Math.min(line.length(), whole * 0.995));
        const flat = basis(line, BACK, new Matrix4());
        angles.forEach((angle, k) => {
          // The piece lies in the plane of the way to the foot and her back, `angle` over that way.
          const piece = new Matrix4().makeRotationZ(angle).premultiply(flat).multiply(leg.rest[k]!);
          turns[k]!.setFromRotationMatrix(piece);
        });
        leg.bones.forEach((bone, k) => {
          bone.quaternion.copy(turns[k]!);
          if (k > 0) bone.quaternion.premultiply(turns[k - 1]!.clone().invert());
        });
      });
    };

    return {
      object: group,
      reactive: { brightness, rim },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        const events = ctx.uniforms.worldEvents.value;
        const t = g.time;
        // A touch comes to her along the threads: then she knows it.
        const far = Math.hypot(g.felt.u - walker.u, g.felt.v - walker.v);
        if (g.felt.at !== feltAt && t - g.felt.at > far / PLUCK.speed) {
          feltAt = g.felt.at;
          if (events > 0) {
            tense = Math.min(1, Math.max(tense, g.felt.power * (g.reduced ? 0.4 : 1)));
            alert = Math.min(1, alert + 0.5 * g.felt.power);
          }
        }
        tense *= Math.exp(-dt / 0.38);
        alert *= Math.exp(-dt / 5);
        // When the stack stands high she comes to see what has caught itself in her web.
        const near = smooth(0.42, 0.85, g.stack) * events;
        leave -= dt;
        if (events > 0 && leave <= 0) {
          leave = 1.2;
          const back = near < 0.05;
          walker.go(back ? 0 : -4.6 * near, back ? 0 : 1.2 * near, back ? DOWN : DOWN - 0.55 * near);
        }
        const shake = shaking(g.shakeAge) * events;
        const down = walker.step(dt * (g.reduced ? 0.6 : 1), 15 + 14 * alert);
        if (down > 0 && walker.walks) {
          heard -= down;
          pluck(g, walker.u, walker.v, 0.05);
          if (heard <= 0 && p.steps > 0) {
            heard = 6;
            ctx.sounds.emit('skitter', HUB[0], HUB[1], HUB[2], 0.35 * p.steps);
          }
        }
        // She breathes; frightened, she presses herself to the web; shaking it, she throws herself up and down.
        const breath = Math.sin(t * 1.15) * 0.00022;
        const swing = Math.sin(g.shakeAge * 2 * Math.PI * 3.3 + 0.5);
        pose(breath + tense * 0.0017 + shake * 0.0026 * swing, 0.04 * Math.sin(t * 0.37) - 0.1 * tense + shake * 0.12 * swing, 0.03 * Math.sin(t * 0.29 + 1));
        placeLegs(tense);
        belly.rotation.set(0.02 * Math.sin(t * 0.61), 0.035 * Math.sin(t * 0.47 + 0.8), -0.06 + 0.03 * Math.sin(t * 1.15 + 0.4) + 0.12 * tense + shake * 0.1 * swing);
        stand.updateMatrixWorld(true);
      },
      onCall(call) {
        // The music lets her touch a thread, as one plays a harp.
        if (call.action !== 'show') return;
        const power = Number(call.params.power ?? 1) * Math.min(1, call.strength);
        tense = Math.max(tense, 0.25 * power);
        const [u, v] = walker.footAt(Math.floor(Math.random() * LEGS.length));
        pluck(g, u, v, 0.45 * power);
      },
      setPresence(v) {
        presence.value = v;
        stand.visible = v > 1e-3;
      },
      dispose() {
        material.dispose();
        ctx.assets.release(FILE);
        releaseMeadow(ctx);
      },
    };
  },
};
