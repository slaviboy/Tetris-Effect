import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type Object3D } from 'three/webgpu';
import { attribute, cos, dot, float, floor, fract, mix, normalGeometry, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, revealMask, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, leaning, releaseWood, seenAt, tick, v2, v3, v4, woodLit, woodOf, type F, type V2, type V3, type V4 } from './air';
import { PLANTS } from './ferns';
import { picture } from './pictures';
import { free } from './planted';
import { EYE, FLOOR, OVER, SCALE, groundAt, seen } from './place';
import { shapeOf } from './shapes';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.6),
  /** Leaves in the air while nothing happens. */
  falling: z.number().int().min(0).max(60).default(16),
  /** And those a gust shakes off the trees. */
  shaken: z.number().int().min(0).max(120).default(34),
});
type Params = z.infer<typeof schema>;

/** Rows of the leaves' picture, from green to brown. */
const ROWS = 6;
/** How long the oak's branch is (metres): it grows along its own `z`. */
const BRANCH = 2.7;

/** A bough that hangs into the picture: where it comes from and where it points (degrees to the right and up as the viewer sees it, metres away), how it is turned about itself, how large it is, how far its leaves have turned. */
interface Bough {
  readonly from: readonly [at: number, up: number, away: number];
  readonly to: readonly [at: number, up: number, away: number];
  readonly roll: number;
  readonly size: number;
  readonly gold: number;
}
/** They frame the picture above, at both sides: over the board and what is written beside it hangs nothing. */
export const BOUGHS: readonly Bough[] = [
  { from: [-54, 25, 3.5], to: [-30, 17.5, 4.1], roll: 0.1, size: 0.9, gold: 0.12 },
  { from: [-46, 34, 5], to: [-27, 21.5, 5.6], roll: -0.3, size: 1.05, gold: 0.3 },
  { from: [56, 23, 3.4], to: [31, 17, 4], roll: -0.12, size: 0.9, gold: 0.42 },
  { from: [48, 34, 5], to: [27, 21.5, 5.7], roll: 0.25, size: 1.1, gold: 0.2 },
  { from: [58, 11, 4.4], to: [40, 8.5, 4.8], roll: 0.2, size: 0.85, gold: 0.62 },
];

const DEG = Math.PI / 180;
/** A place as the viewer sees it, in metres (x right, y over the ground, z towards the viewer). */
const sees = ([at, up, away]: readonly [number, number, number]): Vector3 => new Vector3(Math.sin(at * DEG) * Math.cos(up * DEG) * away, OVER + Math.sin(up * DEG) * away, -Math.cos(at * DEG) * Math.cos(up * DEG) * away);
/** How a bough stands: the branch's own metres to those of the wood. */
export function boughAt(b: Bough): Matrix4 {
  const [from, to] = [sees(b.from), sees(b.to)];
  const along = to.clone().sub(from).normalize();
  const side = new Vector3(0, 1, 0).cross(along).normalize();
  const up = along.clone().cross(side);
  return new Matrix4()
    .makeBasis(side, up, along)
    .setPosition(from)
    .multiply(new Matrix4().makeRotationZ(b.roll))
    .multiply(new Matrix4().makeScale(b.size, b.size, b.size));
}

/** All boughs as one shape, in metres of the wood. `leafy`: with every leaf's stalk and its own number; `bough`: how far its leaves have turned, and how far out on its bough a corner is (0..1). */
function grown(shape: BufferGeometry, leafy: boolean): BufferGeometry {
  const n = shape.getAttribute('position').count;
  const all = n * BOUGHS.length;
  const [position, normal, spot, leaf, bough] = [new Float32Array(all * 3), new Float32Array(all * 3), new Float32Array(all * 2), new Float32Array(all * 4), new Float32Array(all * 2)];
  const [p, d, s, l] = [shape.getAttribute('position'), shape.getAttribute('normal'), shape.getAttribute('uv'), leafy ? shape.getAttribute('_leaf') : null];
  const v = new Vector3();
  BOUGHS.forEach((b, k) => {
    const stand = boughAt(b);
    for (let i = 0; i < n; i++) {
      const to = k * n + i;
      const out = Math.min(1, Math.max(0, p.getZ(i) / BRANCH));
      v.fromBufferAttribute(p as BufferAttribute, i).applyMatrix4(stand).toArray(position, to * 3);
      v.fromBufferAttribute(d as BufferAttribute, i).transformDirection(stand).toArray(normal, to * 3);
      spot.set([s.getX(i), s.getY(i)], to * 2);
      bough.set([b.gold, out], to * 2);
      if (!l) continue;
      v.set(l.getX(i), l.getY(i), l.getZ(i)).applyMatrix4(stand);
      leaf.set([v.x, v.y, v.z, (l.getW(i) + k * 0.37) % 1], to * 4);
    }
  });
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  out.setAttribute('uv', new BufferAttribute(spot, 2));
  out.setAttribute('bough', new BufferAttribute(bough, 2));
  if (leafy) out.setAttribute('leaf', new BufferAttribute(leaf, 4));
  const from = shape.index!;
  const index = new Uint32Array(from.count * BOUGHS.length);
  for (let k = 0; k < BOUGHS.length; k++) for (let i = 0; i < from.count; i++) index[k * from.count + i] = from.getX(i) + k * n;
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

/** The parts of a thing of the file that have a material of this name. */
function partOf(root: Object3D, name: string, material: RegExp): Object3D {
  const group = new Group();
  group.name = name;
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (o.name !== name && o.parent?.name !== name) || !material.test((mesh.material as { name: string }).name)) return;
    const own = new Mesh(mesh.geometry, mesh.material);
    own.name = name;
    own.applyMatrix4(mesh.matrixWorld);
    group.add(own);
  });
  return group;
}

/** One of the fallen leaves, lying level round its middle. */
function oneLeaf(litter: BufferGeometry): BufferGeometry {
  const [p, l] = [litter.getAttribute('position'), litter.getAttribute('_leaf')];
  const index = litter.index!;
  // The one that is best curled: with the most height for its width.
  const kinds = new Map<number, number[]>();
  for (let i = 0; i < index.count; i += 3) {
    const own = Math.round(l.getW(index.getX(i)) * 1e4);
    const all = kinds.get(own) ?? [];
    all.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    kinds.set(own, all);
  }
  let [best, most] = [[...kinds.values()][0]!, -1];
  for (const all of kinds.values()) {
    const ys = all.map((i) => p.getY(i));
    const tall = Math.max(...ys) - Math.min(...ys);
    if (tall > most) [best, most] = [all, tall];
  }
  const known = [...new Set(best)];
  const mid = new Vector3();
  for (const i of known) mid.add(new Vector3().fromBufferAttribute(p as BufferAttribute, i));
  mid.divideScalar(known.length);
  const out = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const a = litter.getAttribute(name);
    const array = new Float32Array(known.length * a.itemSize);
    known.forEach((i, k) => {
      for (let c = 0; c < a.itemSize; c++) array[k * a.itemSize + c] = a.getComponent(i, c) - (name === 'position' ? mid.getComponent(c) : 0);
    });
    out.setAttribute(name, new BufferAttribute(array, a.itemSize));
  }
  out.setIndex(best.map((i) => known.indexOf(i)));
  return out;
}

/** How many times the leaves of the strongest gust there are, for gusts that come quickly one after the other; and how long one lies on the ground before it is gone (seconds). */
const STOCK = 3;
const LIE = 9;

/** Where leaves come down: `first` numbers are where one lies (metres), how high it falls from and how it is turned; `second`: its own number, how long it takes, how long it waits, and whether it falls by itself (1) or when a gust shakes it off (0). */
export function fallsOf(falling: number, shaken: number): { readonly first: Float32Array; readonly second: Float32Array; readonly count: number } {
  const rnd = seeded(63);
  const count = falling + shaken * STOCK;
  const [first, second] = [new Float32Array(count * 4), new Float32Array(count * 4)];
  for (let i = 0; i < count; i++) {
    const alone = i < falling;
    let p = seen(30, 6);
    for (let tries = 0; tries < 40; tries++) {
      const away = 3.3 + 10 * rnd() ** 1.3;
      // Close by they keep well clear of the board and of what is written beside it.
      const least = away < 5.4 ? 21 : 14;
      p = seen((rnd() < 0.5 ? -1 : 1) * (least + (44 - least) * rnd()), away);
      if (free(p) > 0.08) break;
    }
    const high = 3.6 + 0.24 * p.ahead + 0.8 * rnd();
    first.set([p.x, p.ahead, high, rnd() * 6.283], i * 4);
    second.set([rnd(), high / (0.62 + 0.3 * rnd()), alone ? 5 + 16 * rnd() : 1.7 * rnd(), alone ? 1 : 0], i * 4);
  }
  return { first, second, count };
}

/** The leaves that gusts shake off, and when each of them let go. One that is still in the air or on the ground is never taken for the next gust: nothing vanishes before it has come down. */
export class Shower {
  /** Seconds of the wood's time at which it lets go. */
  readonly starts: Float32Array;
  private next: number;

  constructor(private readonly second: Float32Array, private readonly falling: number, private readonly count: number) {
    this.starts = new Float32Array(count).fill(-1e4);
    this.next = falling;
  }

  /** So many are to come down now; says how many there were left on the trees. */
  shake(now: number, many: number): number {
    let took = 0;
    for (let k = this.falling; k < this.count && took < many; k++) {
      const i = this.next;
      this.next = i + 1 < this.count ? i + 1 : this.falling;
      if (now - this.starts[i]! < this.second[i * 4 + 1]! + LIE) continue;
      this.starts[i] = now + this.second[i * 4 + 2]!;
      took++;
    }
    return took;
  }
}

/** Oak boughs that hang into the picture from above, and leaves that come down: now and then one, many after a gust. */
export const leavesLayer: ComponentFactory<Params> = {
  type: 'wildLeaves',
  version: 1,
  description: 'Boughs of an oak that frame the picture, and leaves that fall; a clear shakes many more off the trees.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'leaves';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const [file, paint] = await Promise.all([ctx.assets.loadGLTF(PLANTS), picture(ctx, 'oak-leaves', { color: true, turned: true })]);
    const root = file.scene as unknown as Object3D;

    /** The leaf's colour: `gold` 0 green with a few that have turned .. 1 brown. */
    const painted = (spot: V2, chance: F, gold: F): V4 => {
      const row = f(floor(chance.mul(chance).mul(2.9).add(gold.mul(4)).clamp(0, ROWS - 0.01)));
      return v4(texture(paint, vec2(spot.x, spot.y.mul(0.99).add(0.005).add(row).div(ROWS))));
    };
    const finish = (m: MeshBasicNodeMaterial, name: string): void => {
      m.name = name;
      m.side = DoubleSide;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
    };
    const at = v3(positionWorld);
    const seen0 = seenAt(at);
    const world = (q: V3): V3 => v3(q.mul(SCALE).add(vec3(EYE.x, FLOOR, EYE.z)));

    // ---- The boughs
    const bough = v2(attribute<'vec2'>('bough', 'vec2'));
    /** How a bough gives in the wind, more the further out. */
    const gives = (from: V3): V3 => {
      const lean = leaning(g, from);
      return v3(vec3(lean.x.mul(0.5), lean.length().mul(-0.45), lean.y.mul(0.5)).mul(bough.y.mul(bough.y)));
    };
    const leafy = new MeshBasicNodeMaterial();
    const own = v4(attribute<'vec4'>('leaf', 'vec4'));
    const stalk = v3(own.xyz);
    const arm = v3(positionGeometry.sub(stalk));
    // Every leaf hangs on its stalk and turns about it.
    const quick = f(sin(g.time.mul(own.w.mul(2.4).add(2.2)).add(own.w.mul(61))).mul(float(0.09).mul(g.stir).add(g.gusting.mul(0.55))));
    const slow = f(sin(g.time.mul(own.w.mul(0.9).add(0.7)).add(own.w.mul(23))).mul(float(0.12).mul(g.stir).add(g.gusting.mul(0.3))));
    const swung = v3(vec3(arm.x.mul(cos(slow)).add(arm.z.mul(sin(slow))), arm.y.add(arm.z.mul(quick)), arm.z.mul(cos(slow)).sub(arm.x.mul(sin(slow))).sub(arm.y.mul(quick))));
    leafy.positionNode = world(v3(stalk.add(swung).add(gives(stalk))));
    const kind = varying(v2(vec2(own.w, bough.x)));
    const px = painted(v2(uv()), f(kind.x), f(kind.y));
    const facing = v3(normalize(varying(v3(normalGeometry))));
    const side = f(dot(facing, seen0.dir).negate().sign());
    const lit = woodLit(g, { albedo: v3(px.rgb.mul(1.15)), normal: v3(facing.mul(side)), at, soft: 0.3, open: 0.8, thin: 1.15, off: 0.1, fox: 0.6 });
    leafy.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(calm(seen0.dir, p.calm))), 1.08), 1);
    leafy.opacityNode = f(px.a.mul(revealMask(presence, 1400)));
    leafy.alphaTest = 0.45;
    leafy.alphaToCoverage = true;
    finish(leafy, 'wild-leaves');
    const twigs = new MeshBasicNodeMaterial();
    twigs.positionNode = world(v3(positionGeometry.add(gives(v3(positionGeometry)))));
    twigs.colorNode = vec4(asShown(v3(woodLit(g, { albedo: v3(vec3(0.09, 0.075, 0.058)), normal: facing, at, soft: 0.1, open: 0.7, off: 0.1 }).mul(brightness).mul(calm(seen0.dir, p.calm))), 1.08), 1);
    twigs.opacityNode = revealMask(presence, 1400);
    twigs.alphaTest = 0.5;
    finish(twigs, 'wild-twigs');
    const shapes: BufferGeometry[] = [grown(shapeOf(partOf(root, 'branch', /leaf/), 'branch'), true), grown(shapeOf(partOf(root, 'branch', /twig/), 'branch'), false)];
    for (const [shape, material, name] of [[shapes[0]!, leafy, 'leaves:boughs'], [shapes[1]!, twigs, 'leaves:twigs']] as const) {
      const mesh = new Mesh(shape, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    // ---- Those that fall
    const share = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const [falls, shaken] = [Math.round(p.falling * share * (g.reduced ? 0.4 : 1)), g.reduced ? 0 : Math.round(p.shaken * share)];
    const { first, second, count } = fallsOf(falls, shaken);
    const shaking = new Shower(second, falls, count);
    const single = oneLeaf(shapeOf(root, 'litter'));
    const many = new InstancedBufferGeometry();
    for (const [name, a] of Object.entries(single.attributes)) many.setAttribute(name, a as BufferAttribute);
    many.setIndex(single.index);
    many.setAttribute('fallFirst', new InstancedBufferAttribute(first, 4));
    many.setAttribute('fallSecond', new InstancedBufferAttribute(second, 4));
    many.instanceCount = count;
    shapes.push(many);
    // When it let go, and how high the ground lies there.
    const own2 = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) own2.set([shaking.starts[i]!, groundAt(first[i * 4]!, first[i * 4 + 1]!)], i * 2);
    const letGo = new InstancedBufferAttribute(own2, 2);
    letGo.setUsage(DynamicDrawUsage);
    many.setAttribute('fallOwn', letGo);
    const c1 = v2(attribute<'vec2'>('fallOwn', 'vec2'));
    const [a1, b1] = [v4(attribute<'vec4'>('fallFirst', 'vec4')), v4(attribute<'vec4'>('fallSecond', 'vec4'))];
    const alone = f(b1.w);
    const long = f(b1.y);
    // One that falls by itself begins again and again; what a gust brings waits its turn and falls once.
    const round = f(long.add(LIE).add(b1.z));
    const age = f(mix(g.time.sub(c1.x), fract(g.time.div(round).add(b1.x)).mul(round), alone));
    const gone = f(age.div(long).clamp(0, 1));
    const air = f(smoothstep(1, 0.86, gone));
    const turn = f(b1.x.mul(1.3).add(2.1));
    const phase = f(age.mul(turn).add(a1.w));
    // It slides from side to side, tilted the way it goes, and turns about itself.
    const wide = f(b1.x.mul(0.2).add(0.22).mul(air));
    const heading = f(a1.w.add(age.min(long).mul(b1.x.sub(0.5).mul(1.8))));
    const slide = f(sin(phase).mul(wide));
    const outward = f(a1.x.sign());
    const start = f(gone.oneMinus());
    const middle = v3(
      vec3(
        a1.x.add(outward.mul(start.mul(0.9))).add(cos(heading).mul(slide)),
        mix(a1.z, 0.014, gone).add(cos(phase.mul(2)).mul(0.05).mul(air)),
        a1.y.negate().add(sin(heading).mul(slide)).add(start.mul(0.25)),
      ),
    );
    const tilt = f(cos(phase).mul(0.85).mul(air));
    const roll = f(sin(phase.mul(0.63).add(b1.x.mul(9))).mul(0.7).mul(air));
    const turned = (q: V3): V3 => {
      const x1 = v3(vec3(q.x.mul(cos(tilt)).sub(q.y.mul(sin(tilt))), q.x.mul(sin(tilt)).add(q.y.mul(cos(tilt))), q.z));
      const x2 = v3(vec3(x1.x, x1.y.mul(cos(roll)).sub(x1.z.mul(sin(roll))), x1.y.mul(sin(roll)).add(x1.z.mul(cos(roll)))));
      return v3(vec3(x2.x.mul(cos(heading)).sub(x2.z.mul(sin(heading))), x2.y, x2.x.mul(sin(heading)).add(x2.z.mul(cos(heading)))));
    };
    // There while it falls and for a while after.
    const there = f(smoothstep(0, 0.02, age).mul(smoothstep(LIE, LIE - 2.5, age.sub(long))));
    const falling = new MeshBasicNodeMaterial();
    falling.positionNode = world(v3(middle.add(vec3(0, c1.y, 0)).add(turned(v3(positionGeometry.mul(there.mul(1.25)))))));
    const leafKind = varying(v2(vec2(b1.x.mul(7.3).fract(), b1.x.mul(0.62).add(0.3))));
    const fallen = painted(v2(uv()), f(leafKind.x), f(leafKind.y));
    const flat = v3(normalize(varying(turned(v3(normalGeometry)))));
    const over = f(dot(flat, seen0.dir).negate().sign());
    const fallLit = woodLit(g, { albedo: v3(fallen.rgb.mul(1.15)), normal: v3(flat.mul(over)), at, soft: 0.35, open: 0.95, thin: 1.15, off: 0.1 });
    falling.colorNode = vec4(asShown(v3(fallLit.mul(brightness).mul(calm(seen0.dir, p.calm))), 1.08), 1);
    falling.opacityNode = f(fallen.a.mul(revealMask(presence, 1400)));
    falling.alphaTest = 0.45;
    falling.alphaToCoverage = true;
    finish(falling, 'wild-falling');
    const shower = new Mesh(many, falling);
    shower.name = 'leaves:falling';
    shower.frustumCulled = false;
    if (count > 0) group.add(shower);

    let known = 1e4;
    return {
      object: group,
      reactive: {
        brightness,
        /** How far the crowns let the light through. */
        open: {
          get value() {
            return g.openGain;
          },
          set value(v: number) {
            g.openGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        // A gust has come: as many leaves let go as it is strong.
        if (g.blast.age < known - 1e-6 && ctx.uniforms.worldEvents.value > 0 && shaking.shake(g.time.value, Math.round(shaken * Math.min(1, g.blast.power))) > 0) {
          for (let i = falls; i < count; i++) own2[i * 2] = shaking.starts[i]!;
          letGo.needsUpdate = true;
        }
        known = g.blast.age;
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const s of [...shapes, single]) s.dispose();
        for (const m of [leafy, twigs, falling]) m.dispose();
        paint.dispose();
        ctx.assets.release(PLANTS);
        releaseWood(ctx);
      },
    };
  },
};
