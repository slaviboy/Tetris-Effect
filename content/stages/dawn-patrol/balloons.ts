import { AdditiveBlending, BufferAttribute, Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Vector3, Vector4, type BufferGeometry, type Object3D } from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraWorldMatrix, dot, exp, faceDirection, float, floor, fract, fwidth, int, length, max, mix, mod, mrt, normalize, pow, smoothstep, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, clearFrontMotion, floatUniform, frameUniforms, z, zColor, type ComponentFactory, type StageGameEvent } from '@prismfall/sdk';
import { EYE, LAMPS, airOf, as, releaseAir, type Air, type F, type V2, type V3, type V4 } from './air';
import { Fleet, fleetSchema, type Balloon } from './fleet';
import { clamp01 } from './hours';
import { GORES, LIVERIES, ROWS, STRIDE, liverySchema, meanColor, packLiveries } from './liveries';
import { calmNode, clearAir, distant, mistLight, mistTop, skyLight } from './nodes';

/** Heights on the balloon (its whole height is 1), as scripts/build-balloon.ts prints them. */
export const SHAPE = { mouth: 0.2232, widest: 0.6924, radius: 0.3478, burner: 0.1273, flame: [0.128, 0.255], light: 0.2 } as const;
/** Light that the model stores as 1 (LIGHT_FULL in the script). */
const LIGHT_FULL = 16;

export const balloonSchema = z.object({
  src: z.string().default('/content/shared/creatures/hot-air-balloon.glb'),
  fleet: fleetSchema.prefault({}),
  liveries: z.array(liverySchema).min(1).max(12).default([...LIVERIES]),
  /** Up to which distance a balloon is drawn in full, and with a middling number of triangles. */
  detail: z.tuple([z.number(), z.number()]).default([125, 330]),
  /** The burner's light through the fabric: its colour, how bright, how much of it comes straight from the flame, the soft bright place where the flame stands behind the cloth, and what is left of it all to the eye by day. */
  burner: z.object({ color: zColor.default('#ffc98c'), light: z.number().min(0).default(1.25), straight: z.number().min(0).default(0.62), heart: z.number().min(0).default(0.5), day: z.number().min(0).default(0.45) }).prefault({}),
  /** The flame itself, its light and size, and the pilot light that is always on. */
  flame: z.object({ light: z.number().min(0).default(3.6), size: z.number().positive().default(1), pilot: z.number().min(0).default(0.05) }).prefault({}),
  /** The sky and the coming sun on the fabric from outside, and the sun through both walls of it. */
  day: z.object({ sky: z.number().min(0).default(0.42), sun: z.number().min(0).default(0.5), through: z.number().min(0).default(0.95), sheen: z.number().min(0).default(0.16) }).prefault({}),
  /** What a balloon alight throws on the mist: how strong, and how far (as a share of its height). */
  pool: z.object({ light: z.number().min(0).default(1.7), reach: z.number().positive().default(0.66) }).prefault({}),
  /** The glow of the damp air round one that is alight. */
  air: z.number().min(0).default(0.1),
  /** The roar of the burners: how loud, and at which distance it has fallen to half (units). */
  roar: z.object({ level: z.number().min(0).max(1).default(0.5), half: z.number().positive().default(85) }).prefault({}),
});
export type BalloonParams = z.infer<typeof balloonSchema>;

/** One level of detail as plain numbers: place and kind of part; way out and light straight from the flame; pattern place and light from the walls, or a hard part's own colour. */
interface Shape {
  readonly shape: Float32Array;
  readonly facing: Float32Array;
  readonly skin: Float32Array;
  readonly index: Uint32Array;
}

/** Reads a level of detail out of the file. */
function shapeOf(root: Object3D, name: string): Shape {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`the balloon has no level of detail "${name}"`);
  let mesh: Mesh | null = null;
  node.traverse((o) => {
    if (!mesh && (o as Mesh).isMesh) mesh = o as Mesh;
  });
  if (!mesh) throw new Error(`"${name}" of the balloon has no mesh`);
  const m = mesh as Mesh;
  m.updateWorldMatrix(true, false);
  const g = m.geometry;
  const part = (key: string): BufferAttribute => g.getAttribute(key) as BufferAttribute;
  const [position, normal, place, light, color] = [part('position'), part('normal'), part('uv'), part('uv1'), part('color')];
  const n = position.count;
  const shape = new Float32Array(n * 4);
  const facing = new Float32Array(n * 4);
  const skin = new Float32Array(n * 4);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld);
    const kind = color.getW(i);
    shape.set([v.x, v.y, v.z, kind], i * 4);
    v.fromBufferAttribute(normal, i).normalize();
    facing.set([v.x, v.y, v.z, light.getX(i)], i * 4);
    if (kind > 0.75) skin.set([place.getX(i) * GORES, place.getY(i), light.getY(i), 0], i * 4);
    else skin.set([color.getX(i), color.getY(i), color.getZ(i), 0], i * 4);
  }
  const index = g.index ? Uint32Array.from({ length: g.index.count }, (_, i) => g.index!.getX(i)) : Uint32Array.from({ length: n }, (_, i) => i);
  return { shape, facing, skin, index };
}

/** The balloons drawn at one level of detail: what the shader has to know of each, written every frame. */
class Squadron {
  readonly station: InstancedBufferAttribute;
  readonly state: InstancedBufferAttribute;
  readonly pose: InstancedBufferAttribute;

  constructor(readonly crew: readonly Balloon[]) {
    const n = Math.max(1, crew.length);
    const own = (): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.station = own();
    this.state = own();
    this.pose = own();
  }

  /** Hangs the numbers of each balloon on a geometry. */
  dress(geometry: InstancedBufferGeometry): InstancedBufferGeometry {
    geometry.setAttribute('station', this.station);
    geometry.setAttribute('state', this.state);
    geometry.setAttribute('pose', this.pose);
    geometry.instanceCount = this.crew.length;
    return geometry;
  }

  write(liveries: number): void {
    this.crew.forEach((b, i) => {
      this.station.setXYZW(i, b.x, b.y, b.z, b.risen > 0.001 ? b.place.tall : 0);
      this.state.setXYZW(i, b.burn, b.flame, b.place.livery % liveries, b.own);
      this.pose.setXYZW(i, Math.cos(b.yaw), Math.sin(b.yaw), b.tiltX, b.tiltZ);
    });
    for (const a of [this.station, this.state, this.pose]) a.needsUpdate = true;
  }
}

const four = (name: string): V4 => as<V4>(attribute<'vec4'>(name, 'vec4'));

/** Where a point of the balloon is in the world. */
function placed(local: V3): V3 {
  const station = four('station');
  const pose = four('pose');
  const turned = vec3(local.x.mul(pose.x).add(local.z.mul(pose.y)), local.y, local.z.mul(pose.x).sub(local.x.mul(pose.y)));
  // It hangs from the middle of the envelope: a push swings the basket out.
  const hung = turned.y.sub(0.62);
  const rock = clearFrontMotion(as<V3>(station.xyz)).mul(0.05);
  return as<V3>(station.xyz.add(turned.add(vec3(pose.z.sub(rock.mul(0.5)).mul(hung), 0, pose.w.add(rock).mul(hung))).mul(station.w)));
}

/** Zigzag between 0 and 1, once a unit. */
const zigzag = (v: F): F => as<F>(float(1).sub(abs(fract(v).mul(2).sub(1))));
/** A step up at every whole number, with an edge as soft as a pixel is wide there. */
const stepped = (v: F, wide: F): F => as<F>(floor(v).add(smoothstep(float(1).sub(wide.min(0.98)), 1, fract(v))));
/** Where the balloon is drawn in dots: their rows from mouth to crown on one that is near, from how many of its own heights away they halve, and the fewest there are. */
const DOTS = { rows: 72, from: 3.6, least: 18 } as const;
/** 1 on a line at every whole number, `half` wide to each side, never thinner than the picture can show. */
const lineAt = (v: F, half: number, wide: F): F => {
  const off = as<F>(float(0.5).sub(abs(fract(v).sub(0.5))));
  return as<F>(smoothstep(as<F>(wide.mul(0.9).add(half)), as<F>(float(half).sub(wide.mul(0.2)).max(0)), off).mul(float(half * 2).div(wide.max(1e-5)).min(1)));
};

/** The balloon in dots, for who has asked for them: rows of them along the gores, and on basket and burner a grid. 1 inside a dot. */
function inDots(shape: V4, facing: V4, skin: V4, station: V4): F {
  const local = as<V3>(varying(shape.xyz));
  const gore = as<F>(length(local.xz).mul((2 * Math.PI) / GORES));
  // The dots keep their size in the picture: twice as far away there are half as many.
  const level = as<F>(length(station.xyz.sub(cameraPosition)).div(station.w).div(DOTS.from).max(1).log2().min(Math.log2(DOTS.rows / DOTS.least)));
  const rows = as<F>(float(DOTS.rows).div(pow(2, floor(level))));
  // While they change over the old ones shrink and the new ones grow.
  const fresh = smoothstep(0.7, 1, fract(level));
  const cloth = (many: F, share: F): F => {
    // The gore is as wide as so many rows are high; a step along it is 1.1 of the balloon's height, mouth to crown.
    const wide = as<F>(gore.mul(many).div(1.1));
    const across = as<F>(floor(wide.add(0.5)).max(1));
    const cell = fract(vec2(skin.x.mul(across), skin.y.mul(many))).sub(0.5).mul(vec2(wide.div(across).min(1.4), 1));
    const half = share.max(0).sqrt().mul(0.44).sub(0.04);
    return as<F>(smoothstep(half.add(0.04), half.sub(0.04), length(cell)));
  };
  const n = as<V3>(varying(facing.xyz).abs());
  const g = local.mul(rows.mul(1.6));
  const seen = fract(vec2(mix(g.x, g.z, smoothstep(0.49, 0.51, n.x)), mix(g.y, g.z, smoothstep(0.7, 0.72, n.y)))).sub(0.5);
  const hard = smoothstep(0.44, 0.36, length(seen));
  const dot_ = mix(hard, max(cloth(rows, as<F>(fresh.oneMinus())), cloth(as<F>(rows.mul(0.5)), fresh)), smoothstep(0.72, 0.78, varying(shape.w)));
  // Where a dot is hardly larger than a point of the picture, it is a balloon again.
  return as<F>(mix(dot_, 1, smoothstep(0.36, 0.5, fwidth(skin.y.mul(rows)))));
}

/** The colour of the fabric at a place of the envelope (`colorAt` in liveries.ts, with soft edges). */
function fabric(liveries: ReturnType<typeof uniformArray>, which: F, across: F, up: F): V3 {
  const base = int(which.add(0.5)).mul(STRIDE);
  const read = (k: number): V4 => as<V4>(liveries.element(base.add(k)));
  const [form, zz, trimming] = [read(0), read(1), read(2)];
  const wg = as<F>(fwidth(across));
  const rows = as<F>(up.mul(ROWS));
  const wh = as<F>(fwidth(rows));
  const g = mix(across, stepped(across, wg), form.x);
  const h = mix(rows, stepped(rows, wh), form.x);
  const number = as<F>(g.mul(form.y).add(h.mul(form.z)).add(zigzag(as<F>(g.div(zz.y))).mul(zz.x)).add(zigzag(as<F>(h.div(zz.w))).mul(zz.z)).add(form.w).add(1e-4));
  // Cut panel by panel its soft edges are already in it; smooth ones get theirs here.
  const soft = mix(stepped(number, as<F>(fwidth(number))), number, form.x);
  const n = trimming.x;
  const colorOf = (k: F): V3 => as<V3>(as<V4>(liveries.element(base.add(3).add(int(mod(k, n).add(0.5))))).xyz);
  const low = as<F>(floor(soft));
  const cloth = mix(colorOf(low), colorOf(as<F>(low.add(1))), fract(soft));
  const wu = as<F>(fwidth(up).mul(0.6).add(1e-5));
  const trim = vec3(read(4).w, read(5).w, read(6).w);
  const skirt = read(3).w;
  const band = max(max(smoothstep(skirt.add(wu), skirt.sub(wu), up), smoothstep(trimming.w.sub(wu), trimming.w.add(wu), up)), smoothstep(trimming.y.sub(wu), trimming.y.add(wu), up).mul(smoothstep(trimming.z.add(wu), trimming.z.sub(wu), up)));
  return as<V3>(mix(cloth, trim, band));
}

/** A number the shaders follow. */
type Dial = ReturnType<typeof floatUniform>;

/** The burners' light and the balloons in it: what the shaders need of the manifest. */
interface Look {
  readonly p: BalloonParams;
  readonly patterns: ReturnType<typeof uniformArray>;
  readonly means: ReturnType<typeof uniformArray>;
  readonly own: { readonly glow: Dial; readonly light: Dial; readonly presence: Dial };
  /** In points of light, as the player may have asked for. */
  readonly dots: boolean;
}

/** The material of a balloon: fabric with light behind it, and the hard things that hang below. */
function balloonMaterial(air: Air, look: Look): MeshBasicNodeMaterial {
  const { p, own } = look;
  const { u } = air;
  const c = u.color;
  const shape = four('shape');
  const facing = four('facing');
  const pose = four('pose');
  const skin = as<V4>(varying(four('skin')));
  const state = as<V4>(varying(four('state')));
  const station = as<V4>(varying(four('station')));
  const kind = as<F>(varying(shape.w));
  const straight0 = as<F>(varying(facing.w));
  const at = as<V3>(varying(placed(as<V3>(shape.xyz))));
  const out = as<V3>(varying(vec3(facing.x.mul(pose.x).add(facing.z.mul(pose.y)), facing.y, facing.z.mul(pose.x).sub(facing.x.mul(pose.y)))));

  const material = new MeshBasicNodeMaterial();
  material.name = 'dawn balloons';
  material.side = DoubleSide;
  material.fog = false;
  material.positionNode = placed(as<V3>(shape.xyz));

  const outward = as<V3>(normalize(out));
  const front = as<F>(smoothstep(-0.5, 0.5, faceDirection));
  const n = as<V3>(outward.mul(faceDirection));
  const toEye = as<V3>(normalize(cameraPosition.sub(at)));
  const burn = as<F>(state.x);
  const which = as<F>(state.z);
  const time = as<F>(frameUniforms.time);
  const flicker = as<F>(bakedNoise(vec3(time.mul(3.1), state.w.mul(61), 3)).mul(0.13).add(1));
  const flame = as<V3>(vec3(...new Color(p.burner.color).toArray()).mul(as<F>(own.glow).mul(p.burner.light).mul(burn).mul(flicker).mul(mix(float(1), float(p.burner.day), as<F>(u.hour)))));
  const mean = as<V3>(as<V4>(look.means.element(int(which.add(0.5)))).xyz);

  // ---- fabric
  const across = as<F>(skin.x);
  const up = as<F>(skin.y);
  const cloth = fabric(look.patterns, which, across, up);
  // Straight light is strongest at the mouth by far; the eye does not see it so, nor does a camera.
  const direct = as<F>(pow(straight0.mul(straight0).mul(LIGHT_FULL).max(0), 0.62));
  const walls = as<F>(skin.z.mul(skin.z).mul(LIGHT_FULL));
  const flameAt = as<V3>(station.xyz.add(vec3(0, station.w.mul(SHAPE.light), 0)));
  const ray = as<V3>(normalize(at.sub(flameAt)));
  // Thin cloth is not a perfect screen: where the flame stands behind it, it shows as a soft bright place.
  const heart = pow(max(dot(ray, toEye), 0), 5).mul(direct).mul(p.burner.heart);
  const inside = as<V3>(flame.mul(direct.mul(p.burner.straight).add(heart)).add(flame.mul(mean).mul(walls.mul(0.8))));

  // Load tapes along the gores, seams between the rows, and the folds they pull.
  const tape = lineAt(across, 0.011, as<F>(fwidth(across)));
  const seam = lineAt(as<F>(up.mul(ROWS)), 0.02, as<F>(fwidth(up.mul(ROWS))));
  const middle = as<F>(fract(across).sub(0.5).mul(2));
  const folds = bakedNoise(vec3(across.mul(2.3), up.mul(7), state.w.mul(19))).mul(0.5).add(bakedNoise(vec3(across.mul(7.1), up.mul(9), state.w.mul(37))).mul(0.4));
  const drawn = as<F>(folds.mul(0.16).mul(middle.mul(middle).mul(0.8).add(0.3)).mul(smoothstep(0.75, 0.1, up).mul(0.7).add(0.5)).add(1));
  const sewn = as<F>(float(1).sub(tape.mul(0.6)).mul(float(1).sub(seam.mul(0.22))).mul(drawn));

  const sun = as<V3>(u.sun);
  const key = as<V3>(c.key);
  const side = as<F>(dot(outward, sun));
  const skyUp = as<V3>(mix(mix(c.shade, c.crest, 0.5), mix(c.middle, c.zenith, 0.4), outward.y.mul(0.5).add(0.5)));
  const risen = as<F>(u.risen.mul(0.75).add(smoothstep(0.25, 0.8, u.hour).mul(0.25)));
  // The sun on this side; the sun that has come through the far wall and lights this one from behind.
  const lit = as<V3>(key.mul(risen).mul(max(side, 0).mul(p.day.sun)));
  const through = as<V3>(key.mul(risen).mul(mean.mul(0.7).add(0.3)).mul(pow(max(side.negate().mul(0.8).add(0.2), 0), 1.2).mul(p.day.through)));
  const soft = as<V3>(skyUp.mul(p.day.sky).add(mean.mul(skyUp).mul(p.day.sky * 0.5)));
  const sheen = as<V3>(skyLight(air, as<V3>(vec3(outward.x, abs(outward.y), outward.z))).mul(pow(float(1).sub(abs(dot(n, toEye))), 3.5).mul(p.day.sheen)));
  const outer = as<V3>(cloth.mul(inside.add(lit).add(through).add(soft)).mul(sewn).add(sheen.mul(front)));
  // Looked at from below, through the mouth: the lit inside of the far wall.
  // Between dots it is seen everywhere, and must not be as bright as what lies before it.
  const inner = as<V3>(cloth.mul(look.dots ? 0.4 : 1).mul(mean.mul(0.5).add(0.5)).mul(flame.mul(direct.mul(0.9).add(walls.mul(0.9))).add(through.mul(0.7)).add(soft.mul(0.6))).mul(sewn));
  const envelope = as<V3>(mix(inner, outer, front));

  // ---- basket, burner, wires, scoop
  const albedo = as<V3>(skin.xyz);
  const weave = bakedNoise(vec3(at.x.mul(6.1), at.y.mul(9.7), at.z.mul(6.1))).mul(0.22).add(1);
  const skyOn = as<V3>(mix(c.shade, c.middle, n.y.mul(0.5).add(0.5)).mul(0.75));
  const hard = as<V3>(albedo.mul(weave).mul(skyOn.add(key.mul(risen).mul(max(dot(n, sun), 0))).add(flame.mul(direct).mul(0.35))));
  const trim = vec3(as<V4>(look.patterns.element(int(which.add(0.5)).mul(STRIDE).add(4))).w, as<V4>(look.patterns.element(int(which.add(0.5)).mul(STRIDE).add(5))).w, as<V4>(look.patterns.element(int(which.add(0.5)).mul(STRIDE).add(6))).w);
  const scoop = as<V3>(trim.mul(flame.mul(direct).mul(0.9).add(skyOn).add(key.mul(risen).mul(0.5))));
  const isCloth = smoothstep(0.72, 0.78, kind);
  const isScoop = smoothstep(0.22, 0.28, kind).mul(isCloth.oneMinus());
  let color = as<V3>(mix(mix(hard, scoop, isScoop), envelope, isCloth));
  const shining = as<V3>(cloth.mul(inside).mul(isCloth).mul(front));

  // ---- the mist it stands in, and the air before it
  const top = mistTop(air, as<V2>(at.xz), false);
  const wisps = bakedNoise(vec3(at.x.mul(0.11), at.y.mul(0.16).sub(time.mul(0.05)), at.z.mul(0.11))).mul(3.4);
  const sunk = as<F>(smoothstep(top.y.add(5.2), top.y.sub(2.6), at.y.add(wisps)));
  const ahead = as<V3>(toEye.negate());
  const veil = as<V3>(mistLight(air, as<V3>(vec3(at.x, top.y, at.z)), ahead, top).add(shining.mul(0.3)));
  color = as<V3>(mix(color, veil, sunk));
  const away = as<F>(at.sub(cameraPosition).length());
  color = distant(air, color, at);
  const level = as<V3>(normalize(vec3(ahead.x, 0, ahead.z).add(vec3(0, 0, -1e-3))));
  const shown = as<V3>(color.mul(own.light).mul(calmNode(air, level)));
  material.colorNode = vec4(shown.mul(own.presence), 1);
  material.mrtNode = mrt({ emissive: vec4(shining.mul(sunk.oneMinus().mul(clearAir(air, away)).mul(0.16)).mul(own.presence), 1) });
  if (look.dots) {
    material.opacityNode = inDots(shape, facing, skin, station);
    material.alphaTest = 0.5;
  }
  return material;
}

/** To the right of the camera and above it, in the world: for what always faces the viewer. */
const ofCamera = (right: number, up: number): V3 => as<V3>(as<V4>(cameraWorldMatrix.mul(vec4(right, up, 0, 0))).xyz);

/** The flame: a tongue of light between the burner and the inside of the envelope, always turned to the viewer. */
function flameMaterial(air: Air, look: Look): MeshBasicNodeMaterial {
  const { p, own } = look;
  const station = four('station');
  const state = four('state');
  const burning = as<F>(state.y);
  const long = SHAPE.flame[1] - SHAPE.flame[0];
  const foot = placed(as<V3>(vec3(0, SHAPE.flame[0] - 0.004, 0)));
  const q = as<V2>(uv());
  const right = as<V3>(normalize(ofCamera(1, 0).mul(vec3(1, 0, 1))));
  const size = station.w.mul(p.flame.size);
  const high = as<F>(size.mul(long).mul(burning.mul(0.92).add(0.08)));
  const material = new MeshBasicNodeMaterial();
  material.name = 'dawn flames';
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.fog = false;
  material.side = DoubleSide;
  material.positionNode = foot.add(right.mul(q.x.sub(0.5).mul(size.mul(0.062)))).add(vec3(0, q.y.mul(high), 0));
  const time = as<F>(frameUniforms.time);
  const own_ = as<F>(varying(state.w));
  const lit = as<F>(varying(burning));
  const lick = bakedNoise(vec3(q.x.mul(2.4), q.y.mul(2.6).sub(time.mul(5.2)), own_.mul(43).add(time.mul(1.1))));
  const x = as<F>(q.x.sub(0.5).mul(2).add(lick.mul(q.y).mul(0.55)));
  const wide = pow(q.y.mul(1.02).add(0.015), 0.42).mul(pow(q.y.oneMinus().max(0), 0.72)).mul(1.15).add(0.02);
  const body = smoothstep(1, 0.1, abs(x).div(wide)).mul(smoothstep(0, 0.03, q.y));
  const core = smoothstep(0.62, 0, abs(x).div(wide));
  const color = mix(mix(vec3(0.16, 0.36, 1), vec3(1, 0.42, 0.1), smoothstep(0.02, 0.24, q.y)), vec3(1, 0.82, 0.5), core.mul(smoothstep(0.08, 0.34, q.y)));
  const light = as<V3>(color.mul(body).mul(lit.mul(p.flame.light).add(p.flame.pilot)).mul(own.glow));
  const away = as<F>(varying(station.xyz.sub(cameraPosition).length()));
  const seen = as<V3>(light.mul(clearAir(air, away)).mul(own.presence));
  material.colorNode = vec4(seen, 1);
  material.mrtNode = mrt({ emissive: vec4(seen.mul(0.4), 1) });
  return material;
}

/** The damp air round a balloon alight: a soft glow that belongs to the mist, not to the balloon. */
function glowMaterial(air: Air, look: Look): MeshBasicNodeMaterial {
  const { p, own } = look;
  const station = four('station');
  const state = four('state');
  const q = as<V2>(uv().sub(0.5).mul(2));
  const middle = as<V3>(station.xyz.add(vec3(0, station.w.mul(0.5), 0)));
  const right = ofCamera(1, 0);
  const over = ofCamera(0, 1);
  const wide = station.w.mul(1.05);
  // A little behind the balloon, so that it is seen round it and not on it.
  const behind = normalize(middle.sub(cameraPosition)).mul(station.w.mul(0.3));
  const material = new MeshBasicNodeMaterial();
  material.name = 'dawn glow';
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.fog = false;
  material.positionNode = middle.add(behind).add(right.mul(q.x.mul(wide))).add(over.mul(q.y.mul(wide)));
  const rr = dot(q, q);
  const soft = exp(rr.mul(-3.4)).sub(Math.exp(-3.4)).max(0);
  const mean = as<V3>(varying(as<V4>(look.means.element(int(state.z.add(0.5)))).xyz));
  const top = mistTop(air, as<V2>(station.xz), false);
  const damp = as<F>(varying(smoothstep(60, -4, station.y.sub(top.y)).mul(0.75).add(0.25).mul(state.x).mul(clearAir(air, as<F>(middle.sub(cameraPosition).length())))));
  const light = as<V3>(mean.mul(vec3(1, 0.8, 0.6)).mul(soft.mul(damp).mul(p.air)).mul(own.glow).mul(as<F>(air.u.hour).mul(0.75).oneMinus()).mul(own.presence));
  material.colorNode = vec4(light, 1);
  material.mrtNode = mrt({ emissive: vec4(float(0), 0, 0, 1) });
  return material;
}

const quad = (): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

/** Flames that are heard at once (the audio system plays no more). */
const VOICES = 4;

/** Gives the voices to the loudest flames. One keeps its voice until it is out, so that none jumps from place to place. */
export class Roars {
  readonly voices: (Balloon | null)[] = Array.from({ length: VOICES }, () => null);
  constructor(private readonly half: number) {}

  /** How loud a balloon's flame is here, 0..1. */
  loudness(b: Balloon): number {
    return b.y < -900 ? 0 : (b.flame * clamp01(b.risen * 3)) / (1 + (b.place.away / this.half) ** 1.7);
  }

  step(balloons: readonly Balloon[]): void {
    const { voices } = this;
    voices.forEach((b, i) => {
      if (b && this.loudness(b) < 0.004) voices[i] = null;
    });
    if (!voices.includes(null)) return;
    const waiting = balloons.filter((b) => !voices.includes(b) && this.loudness(b) > 0.012).sort((a, b) => this.loudness(b) - this.loudness(a));
    for (const b of waiting) {
      const free = voices.indexOf(null);
      if (free < 0) return;
      voices[free] = b;
    }
  }
}

/** The balloons: three levels of detail, their flames and the glow of the air round them. Five draw calls. */
export const balloonLayer: ComponentFactory<BalloonParams> = {
  type: 'dawnBalloons',
  version: 1,
  description: 'Hot-air balloons over the mist: lanterns when their burners fire, coloured glass when the sun stands behind them.',
  schema: balloonSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const gltf = await ctx.assets.loadGLTF(p.src);
    const shapes = (['near', 'middle', 'far'] as const).map((name) => shapeOf(gltf.scene, name));
    ctx.assets.release(p.src);
    const fleet = new Fleet(p.fleet, p.liveries.length);
    fleet.still = ctx.quality.reducedMotion ? 0.3 : 1;
    const own = { glow: floatUniform(1), light: floatUniform(1), presence: floatUniform(1) };
    const means = p.liveries.map(meanColor);
    const look: Look = { p, own, dots: ctx.quality.objects !== 'solid', patterns: uniformArray(packLiveries(p.liveries), 'vec4'), means: uniformArray(means.map((m) => new Vector4(...m, 0)), 'vec4') };
    const [near, middling] = p.detail;
    const levels = [fleet.balloons.filter((b) => b.place.away <= near), fleet.balloons.filter((b) => b.place.away > near && b.place.away <= middling), fleet.balloons.filter((b) => b.place.away > middling)];
    const group = new Group();
    const squadrons: Squadron[] = [];
    const parts: Mesh[] = [];
    const add = (geometry: BufferGeometry, material: MeshBasicNodeMaterial, order: number, name: string): void => {
      material.userData.ownNight = true;
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
      parts.push(mesh);
    };
    levels.forEach((crew, i) => {
      if (crew.length === 0) return;
      const squadron = new Squadron(crew);
      squadrons.push(squadron);
      const s = shapes[i]!;
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array((s.shape.length / 4) * 3), 3));
      g.setAttribute('shape', new BufferAttribute(s.shape, 4));
      g.setAttribute('facing', new BufferAttribute(s.facing, 4));
      g.setAttribute('skin', new BufferAttribute(s.skin, 4));
      g.setIndex(new BufferAttribute(s.index, 1));
      add(squadron.dress(g), balloonMaterial(air, look), -10 + i, `balloons:${['near', 'middle', 'far'][i]}`);
    });
    const all = new Squadron(fleet.balloons);
    squadrons.push(all);
    add(all.dress(quad()), glowMaterial(air, look), 1, 'balloons:glow');
    add(all.dress(quad()), flameMaterial(air, look), 2, 'balloons:flames');

    const roars = new Roars(p.roar.half);
    const frontAt = (away: number): number => {
      const s = frameUniforms.waveShape.value;
      return (Math.log(Math.max(away, s.x) / s.x) * s.y) / Math.max(1e-3, s.z);
    };
    return {
      object: group,
      reactive: { glow: own.glow, light: own.light },
      update(frame) {
        fleet.events = frameUniforms.worldEvents.value;
        fleet.step({ time: frame.time, dt: frame.dt, progress: frame.game.daylight === undefined ? 1 : frame.game.progress, intensity: frame.music.intensity, heat: frame.game.heat, danger: frame.game.danger, level: air.u.level.value });
        for (const s of squadrons) s.write(p.liveries.length);
        roars.step(fleet.balloons);
        roars.voices.forEach((b, i) => {
          if (!b) return;
          const loud = roars.loudness(b);
          ctx.sounds.roar?.(`burner ${i}`, loud * p.roar.level * own.presence.value, Math.min(1, 0.25 + loud), ((b.x - EYE.x) / Math.hypot(b.x - EYE.x, b.z - EYE.z)) * 0.9);
        });
        // The nearest ones light the mist below them.
        for (let i = 0; i < LAMPS; i++) {
          const b = fleet.balloons[i];
          const lamp = air.lampValues[i]!;
          if (!b) {
            lamp.w = 0;
            continue;
          }
          const tall = b.place.tall;
          lamp.set(b.x, b.y + tall * 0.52, b.z, b.burn * clamp01(b.risen * 3) * p.pool.light * own.glow.value * (b.y > -900 ? 1 : 0));
          const m = means[b.place.livery % means.length]!;
          air.glowValues[i]!.set(m[0] * 0.8 + 0.2, (m[1] * 0.8 + 0.2) * 0.72, (m[2] * 0.8 + 0.2) * 0.46, tall * p.pool.reach);
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'clear') {
          if (event.lines >= 4 || event.perfectClear) fleet.quad(frontAt);
          else fleet.answer(event.lines, frontAt);
        } else if (event.kind === 'hardDrop') fleet.nudge(event.column ?? 5, 0.5 + 0.5 * Math.min(1, event.rows / 14));
        else if (event.kind === 'lock') fleet.nudge(event.column ?? 5, 0.3);
      },
      onCall(call) {
        const count = typeof call.params.count === 'number' ? call.params.count : 3;
        const hold = typeof call.params.hold === 'number' ? call.params.hold : 4;
        fleet.burst(count, hold, Math.min(1, 0.6 + 0.4 * call.strength));
      },
      setPresence(value) {
        own.presence.value = value;
      },
      dispose() {
        for (const m of parts) {
          m.geometry.dispose();
          (m.material as MeshBasicNodeMaterial).dispose();
        }
        releaseAir(ctx, air);
      },
    };
  },
};
