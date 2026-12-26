import { BufferAttribute, DoubleSide, Group, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu';
import { dot, float, mix, normalGeometry, normalize, positionGeometry, positionWorld, smoothstep, sqrt, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, leaning, metres, releaseWood, seenAt, tick, v2, v3, v4, woodLit, woodOf, type F, type V3 } from './air';
import { fernsOf, type Fern } from './planted';
import { picture } from './pictures';
import { EYE, SCALE } from './place';
import { footOf, ownOf, shapeOf, standing, turnedBy } from './shapes';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

export const PLANTS = 'models/plants.glb';
/** The pictures of whole ferns (`scripts/build-wilderness.ts tufts`): cells side by side, points a metre, metres of it under the ground. */
const TUFT = { cells: 4, wide: 384, high: 256, scale: 300, below: 0.13 } as const;

/** The ferns of the wood: male ferns with every leaflet close by, lighter ones behind them, and pictures of the same ferns further off. */
export const fernsLayer: ComponentFactory<Params> = {
  type: 'wildFerns',
  version: 1,
  description: 'Ferns under the oaks, green ones and some that have turned gold; a gust runs through them after a clear.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'ferns';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const [file, fronds, tufts, tuftsFacing] = await Promise.all([
      ctx.assets.loadGLTF(PLANTS),
      picture(ctx, 'fronds', { color: true, turned: true }),
      picture(ctx, 'tufts', { color: true, turned: true }),
      picture(ctx, 'tufts-facing', { turned: true }),
    ]);
    const share = ctx.quality.detail === 'low' ? 0.42 : ctx.quality.detail === 'medium' ? 0.7 : 1;
    const all = fernsOf().filter((q, i) => i < 11 || q.chance < share);
    const shapes: InstancedBufferGeometry[] = [];

    /** No two ferns are of quite the same green; some have turned. */
    const hue = (rgb: V3, chance: F, gold: F): V3 => {
      const l = f(dot(rgb, vec3(0.3, 0.6, 0.1)));
      const green = v3(rgb.mul(mix(vec3(0.95, 1.1, 0.62), vec3(1.35, 1.32, 0.66), chance)));
      return v3(mix(green, vec3(1.75, 1.02, 0.26).mul(l.mul(1.25)), gold));
    };
    /** How much of the sky a leaf sees: little down among the stalks. */
    const depth = (high: F): F => f(smoothstep(0, 0.5, high).mul(0.75).add(0.25));

    // ---- Models
    const place = footOf();
    const own = ownOf();
    const leafy = new MeshBasicNodeMaterial();
    leafy.name = 'wild-ferns';
    const local = v3(positionGeometry.mul(own.x));
    const stands = v3(turnedBy(local, f(place.w)));
    const foot = metres(v3(place.xyz));
    const lean = leaning(g, foot);
    // Every frond answers for itself: its tip moves, its foot stays.
    const reach = f(local.y.max(0).mul(local.y.max(0)).mul(1.6).add(local.xz.length().mul(0.35).mul(local.y.max(0))));
    leafy.positionNode = place.xyz.add(vec3(stands.x.add(lean.x.mul(reach)), stands.y.sub(lean.length().mul(reach).mul(0.35)), stands.z.add(lean.y.mul(reach))).mul(SCALE));
    const px = v4(texture(fronds, uv()));
    const at = v3(positionWorld);
    const seen = seenAt(at);
    const facing = v3(normalize(varying(turnedBy(v3(normalGeometry), f(place.w)))));
    // A leaf has two sides, and one looks at the one that is turned to the eye.
    const side = f(dot(facing, seen.dir).negate().sign());
    const normal = v3(normalize(facing.mul(side).add(vec3(0, 0.35, 0))));
    const high = f(varying(f(local.y)));
    const kind = varying(v2(own.yz));
    const lit = woodLit(g, { albedo: hue(v3(px.rgb), f(kind.x), f(kind.y)), normal, at, soft: 0.3, open: depth(high), thin: 1.05, off: 0.05 });
    leafy.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(calm(seen.dir, p.calm))), 1.08), 1);
    leafy.opacityNode = f(px.a.mul(revealMask(presence, 1400)));
    leafy.alphaTest = 0.45;
    leafy.alphaToCoverage = true;
    leafy.side = DoubleSide;
    leafy.fog = false;
    leafy.userData.ownNight = true;
    noBloom(leafy);
    const root = file.scene as unknown as Object3D;
    for (const fine of [0, 1, 2] as const) {
      const some = all.filter((q) => q.fine === fine);
      if (some.length === 0) continue;
      const shape = standing(shapeOf(root, `fern-${fine}`), some);
      shapes.push(shape);
      const mesh = new Mesh(shape, leafy);
      mesh.name = `ferns:${fine}`;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    // ---- Pictures
    const far: Fern[] = all.filter((q) => q.fine === 3);
    const card = new InstancedBufferGeometry();
    card.setAttribute('position', new BufferAttribute(Float32Array.of(-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), 3));
    card.setIndex([0, 1, 2, 0, 2, 3]);
    const stand = standing(card, far);
    shapes.push(stand);
    const flat = new MeshBasicNodeMaterial();
    flat.name = 'wild-tufts';
    const to = v3(vec3(EYE.x, 0, EYE.z).sub(vec3(place.x, 0, place.z)));
    const across = v3(normalize(vec3(to.z, 0, to.x.negate())));
    const mirrored = f(own.y.mul(17).fract().sub(0.5).sign());
    const up = f(positionGeometry.y.mul(TUFT.high / TUFT.scale).sub(TUFT.below).mul(own.x));
    const swing = f(leaning(g, foot).x.mul(up.max(0).mul(up.max(0)).mul(1.5)));
    flat.positionNode = place.xyz.add(across.mul(positionGeometry.x.mul((TUFT.wide / TUFT.scale)).mul(own.x).mul(mirrored).add(swing)).mul(SCALE)).add(vec3(0, up.mul(SCALE), 0));
    const cell = f(own.y.mul(TUFT.cells).floor());
    const spot = varying(v2(vec2(cell.add(positionGeometry.x.mul(0.99).add(0.5)).div(TUFT.cells), positionGeometry.y.oneMinus())));
    const paint = v4(texture(tufts, spot));
    const face = v3(v4(texture(tuftsFacing, spot)).xyz);
    const nx = f(face.x.mul(2).sub(1).mul(mirrored));
    const ny = f(face.y.mul(2).sub(1));
    const nz = f(sqrt(nx.mul(nx).add(ny.mul(ny)).oneMinus().max(0.02)));
    const outward = varying(v3(normalize(to)));
    const flatNormal = v3(normalize(varying(across).mul(nx).add(vec3(0, ny.add(0.35), 0)).add(outward.mul(nz))));
    const upSeen = f(varying(up));
    const flatSeen = seenAt(at);
    const flatLit = woodLit(g, { albedo: hue(v3(paint.rgb), f(kind.x), f(kind.y)), normal: flatNormal, at, soft: 0.3, open: depth(upSeen), thin: 1.05, off: 0.1, fox: 0.4 });
    flat.colorNode = vec4(asShown(v3(flatLit.mul(brightness).mul(calm(flatSeen.dir, p.calm))), 1.08), 1);
    flat.opacityNode = f(paint.a.mul(mix(float(1), 1.5, smoothstep(12, 40, flatSeen.far))).mul(revealMask(presence, 1400)));
    flat.alphaTest = 0.45;
    flat.alphaToCoverage = true;
    flat.side = DoubleSide;
    flat.fog = false;
    flat.userData.ownNight = true;
    noBloom(flat);
    const cards = new Mesh(stand, flat);
    cards.name = 'ferns:far';
    cards.frustumCulled = false;
    group.add(cards);

    return {
      object: group,
      reactive: { brightness, stir: g.stir },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const s of shapes) s.dispose();
        leafy.dispose();
        flat.dispose();
        for (const t of [fronds, tufts, tuftsFacing]) t.dispose();
        ctx.assets.release(PLANTS);
        releaseWood(ctx);
      },
    };
  },
};
