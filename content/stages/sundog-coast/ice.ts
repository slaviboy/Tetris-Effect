import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  normalize,
  positionWorld,
  pow,
  select,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { floatUniform, noBloom, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { CARVED_FROM, CARVED_TO, ICE_DEFAULTS, IceField, LEADS, RIDGES, zLead, zRidge } from './iceField';
import { Landings, turningOf } from './motion';
import { DEG, EYE } from './optics';
import { altitudeNode, azimuthFromNode, bell, cast, type F, type V2, type V3 } from './opticsNodes';
import { hashNode } from './glints';
import { frontLight, nightUndone, quietNode, release, skyNode, softNode, strike, strikeNode, sundog, tick, veilNode } from './shared';

const D = ICE_DEFAULTS;
const schema = z.object({
  /** World height of the ice and of the water in it. */
  base: z.number().default(D.base),
  seed: z.number().int().default(D.seed),
  /** Long low swells of the snow. */
  swell: z.object({ height: z.number().min(0).default(D.swell.height), length: z.number().positive().default(D.swell.length) }).prefault({}),
  /** Tongues of snow the wind has carved: height, length along the wind, width across it (world units). */
  sastrugi: z.object({ height: z.number().min(0).default(D.sastrugi.height), length: z.number().positive().default(D.sastrugi.length), width: z.number().positive().default(D.sastrugi.width) }).prefault({}),
  /** The plain is cracked into floes: their size and the widest crack (world units), how dark the cracks are, how bright their raised rims, and how much one floe differs from the next. */
  floes: z
    .object({
      size: z.number().positive().default(30),
      crack: z.number().min(0).default(0.5),
      dark: z.number().min(0).max(1).default(0.8),
      rim: z.number().min(0).default(0.26),
      tone: z.number().min(0).max(1).default(0.26),
    })
    .prefault({}),
  leads: z.array(zLead).default([...LEADS]),
  ridges: z.array(zRidge).default([...RIDGES]),
  /** Altitude (degrees) of the light that casts the ridges' long shadows. */
  shadowSun: z.number().min(1).max(40).default(D.shadowSun),
  /**
   * How the light models the snow: the altitude (degrees) it grazes it at, a little higher than it
   * stands so that the carving shows; how far ahead it seems to stand (world units: the nearer, the
   * more both sides of the plain lean towards it); how much of it flat snow catches; the strength
   * of the finest carving; and of the pressure ridges, which are heaps of broken blocks: the size of
   * a block (world units) and how differently they lie.
   */
  relief: z
    .object({
      sun: z.number().min(1).max(40).default(8),
      focus: z.number().positive().default(120),
      flat: z.number().min(0).max(1).default(0.12),
      fine: z.number().min(0).default(1),
      block: z.number().positive().default(1.5),
      rubble: z.number().min(0).default(1.1),
    })
    .prefault({}),
  /**
   * Open water: how much of the sky it mirrors even where one looks steeply into it, and how much
   * of the display (`keep`), how much a breath of wind ripples it, grey skins of new ice on it, and
   * the display in it: its soft light, its glints, and how large a glint is (degrees).
   */
  water: z
    .object({
      mirror: z.number().min(0).max(1).default(0.04),
      keep: z.number().min(0).max(1).default(0.42),
      ripple: z.number().min(0).default(0.8),
      skin: z.number().min(0).max(1).default(0.3),
      arcs: z.number().min(0).default(0.8),
      glitter: z.number().min(0).default(4.5),
      glint: z.number().positive().default(0.17),
    })
    .prefault({}),
  /** The broken edge of the ice above the water: its height (world units), the colour that shines through it and its brightness. */
  edge: z.object({ height: z.number().min(0).default(0.4), color: zColor.default('#6fb8ea'), light: z.number().min(0).default(0.4) }).prefault({}),
  /** The display's light in the air in front of the snow, and the distance over which that air gathers. */
  air: z.object({ light: z.number().min(0).default(0.6), depth: z.number().positive().default(80) }).prefault({}),
  /** Distance haze, into the colour of the horizon. */
  haze: z.number().min(0).max(0.02).default(0.0024),
  /**
   * The light a clear and a landing send through the ice (`frontLight`, `strikeNode` in shared.ts).
   * It comes out where the ice is broken: in the cracks, some way (`spread`, world units) into the
   * snow beside them, along the water and in the joints of the ridges; and more or less of it comes
   * up through the snow, for no two floes are equally thick. `landing` is a landing's light beside a
   * clear's, `gentle` that of a piece only set down beside a hard drop's.
   */
  glow: z
    .object({
      light: z.number().min(0).default(1),
      spread: z.number().positive().default(1.2),
      snow: z.number().min(0).max(1).default(0.3),
      ridge: z.number().min(0).max(1).default(0.45),
      water: z.number().min(0).default(0.35),
      landing: z.number().min(0).default(0.8),
      gentle: z.number().min(0).max(1).default(0.5),
      color: zColor.default('#2894ff'),
      core: zColor.default('#9cdcff'),
    })
    .prefault({}),
  /** How far the ice reaches. */
  far: z.number().positive().default(1150),
});
type Params = z.infer<typeof schema>;

export interface IceMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Distance to the water's edge; the same a little nearer to the viewer (to see the edge's face); shadow; `IceField.made`. */
  readonly ice: Float32Array;
  readonly index: Uint32Array;
}

/** Rings of the ground from the viewer outward: closer together where the picture shows them. */
function rings(far: number, share: number): number[] {
  const out = [0.5, 5, 10, 15, 19, 23, 26, 28];
  const steps = Math.round(228 * share);
  for (let i = 0; i <= steps; i++) out.push(30 * 14 ** (i / steps));
  const outer = Math.max(6, Math.round(28 * share));
  for (let i = 1; i <= outer; i++) out.push(420 * (Math.max(430, far) / 420) ** (i / outer));
  return out;
}
/** Spokes: dense across the picture, few behind the viewer. */
function spokes(share: number): number[] {
  const out: number[] = [];
  const front = Math.round(300 * share);
  for (let i = 0; i <= front; i++) out.push(-60 + (120 * i) / front);
  const rest = Math.round(40 * Math.max(0.6, share));
  for (let i = 1; i < rest; i++) out.push(60 + (240 * i) / rest);
  return out;
}

/** Builds the ground in slices: it yields so that the world can be made without holding up a frame. */
export function* buildIce(field: IceField, o: { readonly far: number; readonly edge: number; readonly share: number }): Generator<void, IceMesh> {
  const rs = rings(o.far, o.share);
  const as = spokes(o.share);
  const nr = rs.length;
  const na = as.length;
  const positions = new Float32Array(nr * na * 3);
  const normals = new Float32Array(nr * na * 3);
  const ice = new Float32Array(nr * na * 4);
  const eye = EYE[1] - field.o.base;
  for (let j = 0; j < nr; j++) {
    const r = rs[j]!;
    for (let i = 0; i < na; i++) {
      const a = as[i]! * DEG;
      const sx = Math.sin(a);
      const cz = -Math.cos(a);
      const x = EYE[0] + sx * r;
      const zz = EYE[2] + cz * r;
      const k = j * na + i;
      const lead = field.lead(x, zz);
      positions[k * 3] = x;
      positions[k * 3 + 1] = field.height(x, zz, lead);
      positions[k * 3 + 2] = zz;
      // The face of the ice's edge covers the ground behind it by this much, seen from the eye.
      const back = Math.min(r * 0.5, (o.edge * r) / eye);
      ice[k * 4] = lead;
      ice[k * 4 + 1] = lead < 12 + back ? field.lead(x - sx * back, zz - cz * back) : lead;
      ice[k * 4 + 2] = field.shadow(x, zz);
      ice[k * 4 + 3] = field.made(x, zz, lead);
    }
    if (j % 24 === 23) yield;
  }
  for (let j = 0; j < nr; j++) {
    const j0 = Math.max(0, j - 1) * na;
    const j1 = Math.min(nr - 1, j + 1) * na;
    for (let i = 0; i < na; i++) {
      const l = j * na + ((i + na - 1) % na);
      const m = j * na + ((i + 1) % na);
      // Across (to the right) x outward (away): the normal, turned up.
      const ux = positions[m * 3]! - positions[l * 3]!;
      const uy = positions[m * 3 + 1]! - positions[l * 3 + 1]!;
      const uz = positions[m * 3 + 2]! - positions[l * 3 + 2]!;
      const vx = positions[(j1 + i) * 3]! - positions[(j0 + i) * 3]!;
      const vy = positions[(j1 + i) * 3 + 1]! - positions[(j0 + i) * 3 + 1]!;
      const vz = positions[(j1 + i) * 3 + 2]! - positions[(j0 + i) * 3 + 2]!;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const s = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
      nx *= s;
      ny *= s;
      nz *= s;
      const k = (j * na + i) * 3;
      normals[k] = nx;
      normals[k + 1] = ny;
      normals[k + 2] = nz;
    }
  }
  yield;
  const index = new Uint32Array((nr - 1) * na * 6);
  let at = 0;
  for (let j = 0; j < nr - 1; j++) {
    for (let i = 0; i < na; i++) {
      const n = (i + 1) % na;
      const a = j * na + i;
      const b = j * na + n;
      const c = a + na;
      const d = b + na;
      index[at++] = a;
      index[at++] = b;
      index[at++] = c;
      index[at++] = b;
      index[at++] = d;
      index[at++] = c;
    }
  }
  return { positions, normals, ice, index };
}

/**
 * The plain cracked into plates (a Voronoi net bent by noise): how much further the second nearest
 * plate is than the nearest, which is 0 on a crack, and a number of the plate's own. In plates.
 */
function floeNode(p: V2): { gap: F; own: F } {
  const bent = p.add(vec2(mx_noise_float(p.mul(0.9)), mx_noise_float(p.mul(0.9).add(19.7))).mul(0.32)).toVar();
  const cell = floor(bent).toVar();
  const at = bent.sub(cell).toVar();
  const first = float(9).toVar();
  const second = float(9).toVar();
  const own = float(0).toVar();
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = hashNode(cast<F>(cell.x.add(i)), cast<F>(cell.y.add(j))).toVar();
      const d = length(h.mul(0.84).add(vec2(i + 0.08, j + 0.08)).sub(at)).toVar();
      second.assign(min(second, max(first, d)));
      own.assign(select(d.lessThan(first), h.x, own));
      first.assign(min(first, d));
    }
  }
  return { gap: cast<F>(second.sub(first)), own: cast<F>(own) };
}

/**
 * The pack ice: a plain of floes under wind-carved snow, blue in the shade with the light along the
 * backs of its tongues, broken by pressure ridges that throw long shadows towards the viewer, and by
 * leads of black water that mirror the sky and the display. The display also shows in the frosty air
 * in front of the snow, which closes its lower half over the ground.
 */
export const ice: ComponentFactory<Params> = {
  type: 'sundogIce',
  version: 1,
  description: 'Sundog Coast: sea ice with sastrugi, pressure ridges and open leads whose black water mirrors the halo display. Provides the ground.',
  schema,
  async create(ctx, p) {
    const s = sundog(ctx);
    const { u } = s;
    const field = new IceField({ ...p, spread: s.o.wind.spread });
    s.field = field;
    ctx.ground.provide((x, zz) => field.height(x, zz));
    const detail = ctx.quality.detail;
    const builder = buildIce(field, { far: p.far, edge: p.edge.height, share: detail === 'low' ? 0.68 : detail === 'medium' ? 0.82 : 1 });
    let slice = builder.next();
    while (!slice.done) {
      await new Promise<void>((r) => setTimeout(r, 0));
      slice = builder.next();
    }
    const mesh = slice.value;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
    geometry.setAttribute('ice', new BufferAttribute(mesh.ice, 4));
    geometry.setIndex(new BufferAttribute(mesh.index, 1));

    const own = { presence: floatUniform(1), light: floatUniform(1), water: floatUniform(1), air: floatUniform(1) };
    const clock = floatUniform(0);
    const time = cast<F>(ctx.uniforms.time);
    const colour = (hex: string): Node<'vec3'> => {
      const c = new Color(hex);
      return vec3(c.r, c.g, c.b);
    };
    const aside = Math.sin(s.o.wind.spread * DEG);
    const ahead = Math.cos(s.o.wind.spread * DEG);
    const low = [Math.cos(p.relief.sun * DEG), Math.sin(p.relief.sun * DEG)] as const;

    const color = Fn(() => {
      const at = positionWorld;
      const to = at.sub(cameraPosition);
      const dist = length(to).toVar();
      const v = cast<V3>(to.div(dist).toVar());
      const a = attribute<'vec4'>('ice', 'vec4');
      const carved = max(a.w, 0).toVar();
      const quiet = quietNode(v, s).toVar();

      // ---- Snow. The finest carving lies along the wind as well, and only where a pixel can hold it.
      const side = at.x.sign().toVar();
      const q = vec2(at.x.mul(side).mul(aside).add(at.z.mul(ahead)), at.x.mul(ahead).sub(at.z.mul(side).mul(aside)))
        .add(side.mul(31.7))
        .toVar();
      const slope = float(0).toVar();
      If(dist.lessThan(420), () => {
        const wave = (long: number, across: number): F => cast<F>(mx_noise_float(vec2(q.x.div(long), q.y.div(across).add(0.1))).sub(mx_noise_float(vec2(q.x.div(long), q.y.div(across).sub(0.1)))));
        // Far out the mesh is too coarse for the tongues themselves. They lie in fields, with smooth plains between.
        const bend = mx_noise_float(vec2(q.x.div(41), q.y.div(17))).mul(6);
        const tongues = mx_noise_float(vec2(q.x.div(26), q.y.add(bend).div(3.4).add(0.12))).sub(mx_noise_float(vec2(q.x.div(26), q.y.add(bend).div(3.4).sub(0.12))));
        const fields = smoothstep(-0.18, 0.32, mx_noise_float(vec2(q.x.div(88).add(7), q.y.div(31))));
        slope.assign(
          tongues
            .mul(fields.mul(smoothstep(CARVED_TO[0], CARVED_TO[1], dist)).mul(exp(dist.div(-170))))
            .mul(0.9)
            .add(
              wave(11, 1.25)
                .mul(exp(dist.div(-80)).mul(0.42))
                .add(wave(3.6, 0.42).mul(exp(dist.div(-32))).mul(0.16))
                .mul(carved.mul(0.7).add(0.3)),
            )
            .mul(smoothstep(CARVED_FROM[0], CARVED_FROM[1], at.x.abs()))
            .mul(p.relief.fine),
        );
      });
      const bumped = attribute<'vec3'>('normal', 'vec3').add(vec3(-ahead, 0, side.mul(aside)).mul(slope)).toVar();
      // A pressure ridge is a heap of blocks, and each of them lies its own way.
      const heap = clamp(a.w.negate(), 0, 1).mul(smoothstep(520, 260, dist)).toVar();
      const joint = float(0).toVar();
      If(heap.greaterThan(0.01), () => {
        const warp = mx_noise_float(at.mul(0.55 / p.relief.block)).mul(0.7);
        const b = vec3(at.x.mul(0.82).add(at.z.mul(0.57)), at.y.mul(1.9).add(at.x.mul(0.34)).add(warp), at.z.mul(0.82).sub(at.x.mul(0.57)).add(warp)).div(p.relief.block).toVar();
        const id = floor(b).toVar();
        const h = hashNode(cast<F>(id.x.add(id.y.mul(17.3))), cast<F>(id.z.add(id.y.mul(7.1)))).toVar();
        const f = fract(b);
        const gap = min(min(f.x, float(1).sub(f.x)), min(min(f.y, float(1).sub(f.y)), min(f.z, float(1).sub(f.z)))).toVar();
        // Snow has filled the corners: a block's own tilt fades towards its edges.
        bumped.addAssign(vec3(h.x.sub(0.5), h.x.add(h.y).sub(1).mul(0.35), h.y.sub(0.5)).mul(heap.mul(p.relief.rubble)).mul(smoothstep(0, 0.24, gap)));
        // Dark joints, while a pixel can still show them.
        joint.assign(float(1).sub(smoothstep(0.02, 0.13, gap)).mul(heap).mul(exp(dist.div(-90))));
      });
      const normal = normalize(bumped);
      // Both sides of the plain lean to a light that stands in the middle. Flat snow catches a little
      // of it, the back of a tongue that leans to it nearly all.
      const over = at.x.div(-p.relief.focus);
      const flat = sqrt(over.mul(over).add(1));
      const graze = vec3(over.div(flat).mul(low[0]), low[1], float(-low[0]).div(flat));
      const caught = dot(normal, graze).sub(low[1]).div(low[1] * 2.2);

      // ---- Floes: plates with dark cracks between them, their rims pushed up.
      const { gap, own: plate } = floeNode(cast<V2>(at.xz.div(p.floes.size)));
      // Near by their edges are torn, not drawn with a ruler.
      const torn = mx_noise_float(at.xz.mul(0.85)).mul(0.34).add(mx_noise_float(at.xz.mul(2.9)).mul(0.13)).mul(exp(dist.div(-70)));
      const apart = max(gap.mul(p.floes.size * 0.5).add(torn), 0).toVar();
      const pixel = fwidth(apart).toVar();
      const wide = clamp(mx_noise_float(at.xz.mul(0.021).add(3.3)).mul(1.5).add(0.36), 0, 1).mul(p.floes.crack).toVar();
      // They run between the ridges, not over them.
      const level = float(1).sub(smoothstep(0.02, 0.4, heap)).toVar();
      const parted = smoothstep(0.04, 0.2, wide).toVar();
      const there = parted.mul(clamp(wide.add(0.2).div(max(pixel, 0.05)), 0, 1)).mul(level).toVar();
      const crack = float(1).sub(smoothstep(wide.mul(0.5), wide.mul(0.5).add(max(pixel, 0.16)), apart)).mul(there);
      const rim = smoothstep(wide.mul(0.5), wide.add(0.5), apart).mul(float(1).sub(smoothstep(wide.add(0.6), wide.add(2.8), apart))).mul(there);

      const lit = clamp(caught.add(p.relief.flat).add(rim.mul(p.floes.rim)), 0, 1).mul(float(1).sub(a.z.mul(0.92)));
      // No two floes are the same white, but where they have frozen together one passes into the other.
      const tone = plate.sub(0.5).mul(p.floes.tone).mul(smoothstep(0, 0.34, gap)).add(1).add(mx_noise_float(at.xz.mul(0.017)).mul(0.22));
      const hollow = carved.mul(0.3).add(0.82).mul(float(1).sub(a.z.mul(0.3))).mul(tone);
      const snow = mix(cast<V3>(u.shade).mul(hollow), cast<V3>(u.lit), lit).mul(float(1).sub(crack.mul(p.floes.dark))).mul(float(1).sub(joint.mul(0.5))).mul(own.light).toVar();

      // ---- The broken edge: snow lit along its lip, the blue face of the ice above the water where one looks across it.
      const grain = mx_noise_float(at.xz.mul(1.3)).mul(0.16).mul(exp(dist.div(-90)));
      const lead = a.x.add(grain).toVar();
      const soft = max(fwidth(lead), 0.1);
      const open = float(1).sub(smoothstep(soft.negate(), soft, lead)).toVar();
      const face = float(1).sub(smoothstep(soft.negate(), soft, a.y.add(grain))).mul(float(1).sub(open));
      // Clear blue here, snowed over there.
      const bare = clamp(mx_noise_float(at.xz.mul(0.14).add(41)).mul(1.5).add(0.55), 0.12, 1.2);
      const wet = dot(cast<V3>(u.lit).add(cast<V3>(u.shade)), vec3(0.3, 0.4, 0.3)).mul(bare.mul(p.edge.light));
      const blue = colour(p.edge.color).mul(wet);
      const lip = float(1).sub(smoothstep(0.2, 1.5, a.y.add(grain))).mul(float(1).sub(face));
      snow.assign(mix(snow, cast<V3>(u.lit), lip.mul(0.34)));
      snow.assign(mix(snow, blue.mul(0.55).add(cast<V3>(u.shade).mul(0.3)), face));

      // ---- The light of a clear or a landing, running through the ice: it comes out where the ice is broken.
      const inside = frontLight(at, time).add(strikeNode(s, at, time).mul(p.glow.landing)).mul(p.glow.light).toVar();
      If(inside.greaterThan(0.004), () => {
        const beside = exp(max(apart.sub(wide.mul(0.5)), 0).div(max(pixel, p.glow.spread).negate()));
        const seam = parted.mul(0.72).add(0.28).mul(clamp(float(p.glow.spread * 2.2).div(max(pixel, 0.05)), 0.2, 1)).mul(level);
        // A thin floe lets a good part of it up through the snow, a thick one hardly any; the tongues of snow lie dark on it.
        const drifts = mx_noise_float(at.xz.div(9)).mul(0.7).add(mx_noise_float(at.xz.div(2.7)).mul(0.4)).add(1);
        const thin = plate.mul(plate).mul(1.5).add(0.35).mul(smoothstep(0, 0.3, gap).mul(0.5).add(0.5)).mul(float(1).sub(carved.mul(0.55))).mul(drifts);
        const out = max(max(beside.mul(seam), thin.mul(p.glow.snow)), max(joint.add(heap.mul(0.4)).mul(p.glow.ridge), face.mul(1.1).add(lip.mul(0.45))));
        const hot = mix(colour(p.glow.color), colour(p.glow.core), clamp(crack.mul(inside), 0, 1).mul(0.6));
        snow.assign(mix(snow, hot, clamp(out.mul(inside), 0, 0.94)));
      });
      const ground = snow.mul(quiet).toVar();

      // ---- Water: black, and a mirror. It shows the sky and the display upside down.
      If(open.greaterThan(0.002), () => {
        const breeze = p.water.ripple;
        const rx = mx_noise_float(vec3(at.x.mul(0.33), at.z.mul(0.9), time.mul(0.35))).mul(0.01 * breeze);
        const ry = mx_noise_float(vec3(at.x.mul(0.21).add(7), at.z.mul(0.62), time.mul(0.28))).mul(0.013 * breeze);
        const r = cast<V3>(normalize(vec3(v.x.add(rx), max(v.y.negate().add(ry), 0.004), v.z)).toVar());
        const fresnel = pow(float(1).sub(clamp(r.y, 0, 1)), 5).mul(0.98).add(0.02).toVar();
        const arcs = softNode(r, s).mul(veilNode(r, s)).toVar();
        // The glints the still water throws back: one a small cell of the mirrored sky.
        const cell = vec2(azimuthFromNode(r, s.nodes.dir), altitudeNode(r)).div(p.water.glint).toVar();
        const id = floor(cell).toVar();
        const h = hashNode(cast<F>(id.x.mul(0.0137)), cast<F>(id.y.mod(251))).toVar();
        const h2 = hashNode(cast<F>(h.x), cast<F>(id.x.mod(83)));
        const off = length(fract(cell).sub(vec2(h.x, h.y).mul(0.5).add(0.25)));
        const turn = fract(clock.div(h2.x.mul(4).add(2.6)).add(h2.y)).sub(0.5);
        // Only where an arc stands in the water: anywhere else they would be specks of foam.
        const within = smoothstep(0.03, 0.16, dot(arcs, vec3(1 / 3, 1 / 3, 1 / 3)));
        const spark = float(1).sub(smoothstep(0.05, 0.27, off)).mul(bell(cast<F>(turn.div(0.11)))).mul(within);
        // Skins of new ice dull it in patches.
        const skin = smoothstep(0.05, 0.5, mx_noise_float(vec2(at.x.mul(0.07), at.z.mul(0.11)))).mul(p.water.skin).toVar();
        const seen = skyNode(r, s)
          .mul(mix(fresnel, float(1), p.water.mirror))
          .add(arcs.mul(spark.mul(p.water.glitter).add(p.water.arcs)).mul(mix(fresnel, float(1), p.water.keep)))
          .mul(own.water);
        // The ice goes on under water a little way; what runs through it lights the water there.
        const shelf = blue.mul(exp(min(lead, 0).div(0.7))).mul(0.2).add(colour(p.glow.color).mul(exp(min(lead, 0).div(1.7)).mul(inside).mul(p.glow.water)));
        const sea = cast<V3>(u.water)
          .add(shelf)
          .add(cast<V3>(u.shade).mul(skin.mul(0.3)))
          .mul(quiet)
          .add(seen.mul(float(1).sub(skin.mul(0.55))));
        ground.assign(mix(ground, sea, open));
      });

      // ---- The display in the frosty air in front of the ground.
      const depth = float(1).sub(exp(dist.div(-p.air.depth)));
      ground.addAssign(softNode(v, s).mul(veilNode(v, s)).mul(depth.mul(p.air.light).mul(own.air)));
      // ---- Haze, into the frost smoke on the horizon.
      const clear = bell(cast<F>(dist.mul(p.haze)));
      const yonder = cast<V3>(normalize(vec3(v.x, 0.01, v.z)));
      return mix(mix(skyNode(yonder, s), cast<V3>(u.bank).mul(quiet), 0.75), ground, clear);
    })() as unknown as V3;

    // Drawn twice: black, in the solid world, so that it hides what lies behind it; then as light,
    // whose night this world decides itself (see `nightUndone`).
    const black = new MeshBasicNodeMaterial();
    black.colorNode = vec4(0, 0, 0, 1);
    black.fog = false;
    black.polygonOffset = true;
    black.polygonOffsetFactor = 1;
    black.polygonOffsetUnits = 2;
    noBloom(black);
    const solid = new Mesh(geometry, black);
    solid.renderOrder = -9;
    solid.frustumCulled = false;
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(color.mul(nightUndone()).mul(own.presence), 1);
    material.transparent = true;
    material.blending = AdditiveBlending;
    material.depthWrite = false;
    material.fog = false;
    noBloom(material);
    const lightMesh = new Mesh(geometry, material);
    lightMesh.renderOrder = -21;
    lightMesh.frustumCulled = false;
    lightMesh.name = 'sundog:ice';
    const group = new Group();
    group.add(solid, lightMesh);
    const landings = new Landings(p.glow.gentle);

    return {
      object: group,
      reactive: { light: own.light, water: own.water, air: own.air },
      update(frame) {
        tick(s, ctx, frame);
        clock.value += Math.min(0.1, frame.dt) * turningOf(ctx.quality.reducedMotion);
      },
      onGameEvent(e) {
        const strength = landings.of(e, ctx.uniforms.time.value);
        if (strength > 0 && 'column' in e && e.column !== undefined) strike(s, ctx, e.column, strength);
      },
      setPresence(k) {
        own.presence.value = k;
        solid.visible = k > 0.5;
      },
      dispose() {
        ctx.ground.provide(null);
        geometry.dispose();
        black.dispose();
        material.dispose();
        release(ctx, s);
      },
    };
  },
};
