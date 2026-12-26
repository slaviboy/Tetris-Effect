import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, RepeatWrapping, Vector3, Vector4, type Material, type Object3D } from 'three/webgpu';
import { attribute, cross, dot, exp, float, frontFacing, length, max, mix, mrt, normalize, positionLocal, smoothstep, texture, uniform, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, disposeKinds, floatUniform, modelCopies, modelKinds, z, zColor, type ComponentFactory, type StageGameEvent } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type F, type V2, type V3, type V4 } from './air';
import { GOLD } from './city';
import { clamp01, colorOf } from './hours';
import { burstLight, calmNode, clearAir, distant } from './nodes';
import { picture } from './pictures';
import { BEARING, EYE } from './place';
import list from './summit.json';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** The statue's floodlamps: the colour they burn in, and how bright each group of them is: before it, beside it, behind it. */
  floods: z.object({ color: zColor.default('#fff0d6'), front: z.number().min(0).default(1), side: z.number().min(0).default(1), back: z.number().min(0).default(1) }).prefault({}),
  /** The colours the floodlamps take, one after the other, while clears follow each other; and how far they go into them (0..1). */
  feast: z.object({ colors: z.array(zColor).min(1).default(['#ffd23c', '#2cf08a', '#4aa2ff', '#ff6a8e']), share: z.number().min(0).max(1).default(0.58), hold: z.number().positive().default(3.4) }).prefault({}),
  /** The lamps along the terrace. */
  posts: z.number().min(0).default(1),
  /** How much of the light of sun and sky statue and terrace give back: a white statue in the sun is easily too white. */
  sunny: z.object({ statue: z.number().min(0).default(0.42), stone: z.number().min(0).default(0.8) }).prefault({}),
  /** How much of the statue's light runs over into a soft shine (bloom). */
  shine: z.number().min(0).default(0.1),
});
type Params = z.infer<typeof schema>;

/** The heights of the sun whose shadows are kept in the model, and how much light a full byte stands for (`scripts/build-corcovado.ts`). */
const SUNS = [1.2, 6.5, 13, 21] as const;
const FULL = 2.5;

/** How much each of the kept shadows counts when the sun stands at a height; nothing below the sea. */
export function sunShares(height: number, out = new Vector4()): Vector4 {
  const w = [0, 0, 0, 0];
  if (height <= SUNS[0]) w[0] = Math.min(1, Math.max(0, (height + 0.6) / (SUNS[0] + 0.6)));
  else {
    let i = 0;
    while (i < 2 && height > SUNS[i + 1]!) i++;
    const t = Math.min(1, (height - SUNS[i]!) / (SUNS[i + 1]! - SUNS[i]!));
    w[i] = 1 - t;
    w[i + 1] = t;
  }
  return out.set(w[0]!, w[1]!, w[2]!, w[3]!);
}

/** The colour of the statue's floodlamps: white, until clears follow each other. Each further one turns it to the next colour of the feast, softly; it goes back by itself. */
export class Feast {
  readonly tint = new Vector3(1, 1, 1);
  private readonly to = new Vector3(1, 1, 1);
  private left = 0;
  private next = 0;
  private readonly colors: readonly Vector3[];
  private readonly hold: number;

  constructor(colors: readonly string[], share: number, hold: number) {
    this.hold = hold;
    this.colors = colors.map((c) => {
      const v = colorOf(c);
      // As bright as the white was, or nearly.
      v.multiplyScalar(Math.min(1.7, 0.62 / Math.max(0.05, 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z)));
      return new Vector3(1, 1, 1).lerp(v, share);
    });
  }
  /** The next colour, for `hold` seconds and a little more when it is a great one. */
  turn(more = 0): void {
    this.to.copy(this.colors[this.next]!);
    this.next = (this.next + 1) % this.colors.length;
    this.left = this.hold + more;
  }
  update(dt: number): void {
    this.left -= dt;
    if (this.left <= 0) this.to.set(1, 1, 1);
    // Six tenths of a second into a colour, slower out of it.
    this.tint.lerp(this.to, 1 - Math.exp(-dt * (this.left > 0 ? 5 : 1.1)));
  }
}

/** The numbers of a mesh as they are meant, moved to where it stands. */
function unpacked(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const own = new BufferGeometry();
  for (const [key, a] of Object.entries(mesh.geometry.attributes)) {
    if (key.startsWith('_')) {
      own.setAttribute(key, a);
      continue;
    }
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    own.setAttribute(key, new BufferAttribute(out, a.itemSize));
  }
  own.setIndex(mesh.geometry.getIndex());
  (own.getAttribute('position') as BufferAttribute).applyMatrix4(mesh.matrixWorld);
  return own;
}

/** What the sun, the sky, the city below and the fireworks throw on a place of the summit (metres from the eye); `o.sunny` is the share of sun and sky it gives back. */
export function summitLight(air: Air, o: { at: V3; n: V3; reached: F; open: F; lamps: V3; sunny: number }): V3 {
  const { u } = air;
  const c = u.color;
  const direct = f(max(dot(o.n, u.sun), 0).mul(o.reached));
  const above = f(o.n.y.mul(0.4).add(0.6).mul(o.open));
  // The lamps of a whole city burn down there: at night their light comes from below.
  const below = f(o.n.y.mul(-0.5).add(0.5).mul(o.open));
  const city = v3(vec3(...GOLD).mul(below.mul(u.amount.lamps).mul(0.045)));
  const ground = v3(v3(c.key).mul(f(u.sun.y.max(0)).mul(0.22)).mul(below));
  const day = v3(v3(c.key).mul(direct).add(v3(c.fill).mul(above)).add(ground).mul(o.sunny));
  return v3(day.add(city).add(o.lamps).add(burstLight(air, o.at, o.n)));
}

type Kind = 'statue' | 'walls' | 'floor' | 'coping' | 'ground';
const KIND = /(statue|walls|floor|coping|ground)$/;
/** Metres one repeat of the wall's and of the paving's picture covers, and the size of the picture of the floors. */
const [WALL, PAVING] = [2.9, 2.3] as const;
const FLOORS = [70, 32] as const;
/** East and north, as the viewer sees them. */
const [EAST, NORTH] = [
  [Math.cos((BEARING * Math.PI) / 180), 0, -Math.sin((BEARING * Math.PI) / 180)],
  [-Math.sin((BEARING * Math.PI) / 180), 0, -Math.cos((BEARING * Math.PI) / 180)],
] as const;

/** The summit: the statue in its floodlight, the terrace with its lamps, the rock. */
export const summitLayer: ComponentFactory<Params> = {
  type: 'rioSummit',
  version: 1,
  description: 'The statue of Christ on its terrace over the city, in the light of its floodlamps, of the fireworks and of the first sun.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { exposure: floatUniform(p.exposure), front: floatUniform(p.floods.front), side: floatUniform(p.floods.side), back: floatUniform(p.floods.back), posts: floatUniform(p.posts), shine: floatUniform(p.shine), presence: floatUniform(1) };
    const feast = new Feast(p.feast.colors, p.feast.share, p.feast.hold);
    const white = uniform(colorOf(p.floods.color));
    const tint = uniform(feast.tint);
    const shares = uniform(new Vector4());
    const [gltf, lampFile, wall, paving, floors] = await Promise.all([ctx.assets.loadGLTF('models/summit.glb'), ctx.assets.loadGLTF('models/lamp.glb'), picture(ctx, 'wall', { fine: 8 }), picture(ctx, 'paving', { fine: 8 }), picture(ctx, 'terrace', { color: true, fine: 8 })]);
    for (const map of [wall, paving]) map.wrapS = map.wrapT = RepeatWrapping;

    const material = (kind: Kind): MeshBasicNodeMaterial => {
      const m = new MeshBasicNodeMaterial();
      m.name = kind;
      const at = v3(varying(v3(positionLocal)));
      const facing = v3(normalize(varying(v3(attribute<'vec3'>('normal', 'vec3')))));
      let n = v3(frontFacing.select(facing, facing.negate()));
      const kept = v4(varying(v4(attribute<'vec4'>('_light', 'vec4'))));
      const suns = v4(varying(v4(attribute<'vec4'>('_suns', 'vec4'))));
      const paint = v4(varying(v4(attribute<'vec4'>('_paint', 'vec4'))));
      const light = v4(kept.mul(kept).mul(FULL)) as unknown as V4;
      const reached = f(dot(suns, shares as unknown as V4));
      let albedo = v3(paint.rgb.mul(paint.rgb));
      let relief = f(float(1));
      const stains = (scale: number): F => f(bakedNoise(v3(vec3(at.x.mul(1.9 * scale), at.y.mul(0.16 * scale), at.z.mul(1.9 * scale)))));
      if (kind === 'statue') {
        // Soapstone, laid in small pieces, washed by ninety years of rain: patches, and streaks that run down.
        const patches = f(bakedNoise(v3(at.mul(0.42))).mul(0.6).add(bakedNoise(v3(at.mul(1.3).add(5))).mul(0.4)));
        const streaks = f(stains(1).mul(0.7).add(stains(2.4).mul(0.3)));
        const grain = f(bakedNoise(v3(at.mul(6.1))));
        albedo = v3(albedo.mul(patches.mul(0.1).add(streaks.mul(0.12)).add(grain.mul(0.05)).add(1)).mul(mix(vec3(0.66, 0.67, 0.66), vec3(1.04, 1.03, 1), smoothstep(0.2, 0.85, paint.a))));
      } else if (kind === 'walls' || kind === 'floor') {
        const q = v2(varying(v2(attribute<'vec2'>('uv', 'vec2'))));
        const metres = v2(kind === 'walls' ? q : q.mul(v2(uniform(new Vector3(...FLOORS, 0)).xy)));
        const px = v3(v4(texture(kind === 'walls' ? wall : paving, metres.div(kind === 'walls' ? WALL : PAVING) as V2)).xyz);
        const lean = v2(px.yz.mul(2).sub(1));
        const [along, up] = kind === 'walls' ? [v3(normalize(cross(vec3(0, 1, 0), n))), v3(vec3(0, 1, 0))] : [v3(vec3(...EAST)), v3(vec3(...NORTH))];
        const bent = v3(normalize(n.add(along.mul(lean.x)).add(up.mul(lean.y))));
        // The lamps stand above: their light finds the upper edges of the stones.
        const from = v3(normalize(n.mul(0.7).add(vec3(0, 0.75, 0))));
        relief = f(max(dot(bent, from), 0.1).div(max(dot(n, from), 0.2)).min(1.7));
        n = bent;
        if (kind === 'floor') albedo = v3(v4(texture(floors, q)).rgb);
        const big = f(bakedNoise(v3(at.mul(0.21))).mul(0.6).add(stains(0.45).mul(0.7)));
        albedo = v3(albedo.mul(px.x.mul(2).mul(0.85).add(0.15)).mul(big.mul(0.34).add(1)));
      } else {
        const rough = f(bakedNoise(v3(at.mul(0.8))).mul(0.5).add(bakedNoise(v3(at.mul(3.1))).mul(0.3)).add(bakedNoise(v3(at.mul(9))).mul(0.2)));
        albedo = v3(albedo.mul(rough.mul(0.3).add(1)));
      }
      const floods = v3(v3(white).mul(tint).mul(light.x.mul(own.front).add(light.y.mul(own.side)).add(light.z.mul(own.back))).mul(u.amount.floods));
      const posts = v3(vec3(...GOLD).mul(light.w.mul(own.posts)).mul(u.amount.lamps));
      const lit = summitLight(air, { at, n, reached, open: f(paint.a), lamps: v3(floods.add(posts).mul(relief)), sunny: kind === 'statue' ? p.sunny.statue : p.sunny.stone });
      const dir = v3(normalize(at));
      const color = distant(air, v3(albedo.mul(lit)), dir, clearAir(air, f(length(at)), f(float(700))));
      m.colorNode = vec4(asShown(v3(color.mul(own.exposure).mul(calmNode(air, dir))), 1.05).mul(own.presence), 1);
      m.mrtNode = mrt({ emissive: vec4(v3(albedo.mul(floods).mul(kind === 'statue' ? own.shine : float(0)).mul(own.presence)), 1) });
      m.side = DoubleSide;
      m.fog = false;
      m.userData.ownNight = true;
      return m;
    };
    const materials = Object.fromEntries((['statue', 'walls', 'floor', 'coping', 'ground'] as const).map((k) => [k, material(k)])) as Record<Kind, MeshBasicNodeMaterial>;
    const group = new Group();
    group.name = 'summit';
    const model = new Group();
    model.position.set(...EYE);
    group.add(model);
    const shapes: BufferGeometry[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const shape = unpacked(mesh);
      shapes.push(shape);
      const name = KIND.exec(o.name || '')?.[1] ?? KIND.exec(o.parent?.name ?? '')?.[1] ?? 'ground';
      const shown = new Mesh(shape, materials[name as Kind]);
      shown.name = o.name;
      shown.frustumCulled = false;
      model.add(shown);
    });

    // The lamps: black iron, and panes that glow.
    const places = Array.from({ length: Math.floor(list.lamps.length / 3) }, (_, i) => ({ x: list.lamps[i * 3]! + EYE[0], y: list.lamps[i * 3 + 1]! + EYE[1], z: list.lamps[i * 3 + 2]! + EYE[2], yaw: i * 1.3 }));
    const [iron, panes] = ['^iron$', '^(glass|bulb)$'].map((include) => modelKinds(lampFile.scene as never, { include, unit: 'metre', origin: 'keep' }));
    const burn = f(u.amount.lamps.mul(own.posts));
    const lamps = [
      modelCopies([{ kind: iron![0]!, places }], {
        name: 'lamp-iron',
        light: (s) => {
          const at = v3(s.at.sub(vec3(...EYE)));
          const near = v3(vec3(...GOLD).mul(exp(f(s.home.y.sub(s.foot.y).sub(3.3)).abs().mul(-3))).mul(burn).mul(1.6));
          const lit = summitLight(air, { at, n: s.normal, reached: f(float(0.9)), open: f(float(0.8)), lamps: near, sunny: p.sunny.stone });
          const dir = v3(normalize(at));
          return asShown(v3(distant(air, v3(lit.mul(vec3(0.05, 0.052, 0.054))), dir, clearAir(air, f(length(at)), f(float(700)))).mul(calmNode(air, dir))), 1.05);
        },
      }),
      modelCopies(panes!.map((kind) => ({ kind, places })), {
        name: 'lamp-panes',
        twoSided: true,
        light: (s) => {
          const at = v3(s.at.sub(vec3(...EYE)));
          const from = f(s.home.y.sub(s.foot.y).sub(3.27).abs());
          const glow = v3(mix(vec3(...GOLD), vec3(1, 0.86, 0.62), exp(from.mul(-9))).mul(exp(from.mul(-2.4)).mul(1.5)).mul(burn));
          const lit = summitLight(air, { at, n: s.normal, reached: f(float(0.5)), open: f(float(0.8)), lamps: v3(vec3(0, 0, 0)), sunny: p.sunny.stone });
          return asShown(v3(lit.mul(0.3).add(glow).mul(calmNode(air, v3(normalize(at))))), 1);
        },
      }),
    ];
    for (const [i, l] of lamps.entries()) {
      l.object.traverse((o) => {
        const m = (o as Mesh).material as (Material & { mrtNode?: unknown }) | undefined;
        if (!m) return;
        m.userData.ownNight = true;
        if (i === 1) m.mrtNode = mrt({ emissive: vec4(v3(vec3(...GOLD).mul(burn).mul(0.5).mul(own.presence)), 1) });
      });
      group.add(l.object);
    }

    return {
      object: group,
      reactive: { exposure: own.exposure, front: own.front, side: own.side, back: own.back, posts: own.posts, shine: own.shine },
      update(frame) {
        sunShares(u.amount.sun.value, shares.value);
        feast.update(clamp01(frame.dt));
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind !== 'clear') return;
        if (event.lines >= 4 || event.perfectClear) feast.turn(2.6);
        else if (event.combo >= 2) feast.turn();
      },
      onCall(call) {
        if (call.action === 'show') feast.turn();
      },
      setPresence(v) {
        own.presence.value = v;
        group.visible = v > 1e-3;
        for (const l of lamps) l.setPresence(v);
      },
      dispose() {
        for (const s of shapes) s.dispose();
        for (const m of Object.values(materials)) m.dispose();
        for (const l of lamps) l.dispose();
        disposeKinds([...iron!, ...panes!]);
        for (const map of [wall, paving, floors]) map.dispose();
        ctx.assets.release('models/summit.glb');
        ctx.assets.release('models/lamp.glb');
        releaseAir(ctx, air);
      },
    };
  },
};
