import {
  BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Material,
  type Node,
  type Object3D,
  type Points,
} from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, cross, dot, exp, float, floor, length, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, disposeKinds, floatUniform, modelCopies, modelKinds, noBloom, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { f, gardenLit, gardenOf, inGarden, lampOnPetals, releaseGarden, running, seenAt, sideOf, sunDir, sunOver, tick, v3, windAt, type F, type Garden, type V3 } from './air';
import { EYE, POND, SCALE, TREE, TURN, fromTree, worldOf } from './place';
import { hang } from './strand';

const schema = z.object({
  /** Share of the scan's strands of blossom that are drawn (at the high setting). */
  blossom: z.number().min(0).max(1).default(1),
  /** Share of its light the tree keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.42),
});
type Params = z.infer<typeof schema>;

export const FILE = '/content/shared/creatures/miharu-cherry.glb';
/** As in scripts/build-cherry.ts: what the strands' numbers are shares of (metres), how wide a strand's picture is and how many there are side by side. */
const BEND = 2;
const LONG = 6;
const PICTURE = { wide: 0.25, kinds: 6 } as const;

/** The heart of the crown (metres, as `metres` counts them) and how far it reaches. */
export const HEART = (() => {
  const at = fromTree(-1.2, 0.8);
  return { x: at.x, y: TREE.foot + 5.6, z: -at.ahead } as const;
})();

/** Strands as the scan has them: where each leaves its branch, the way it sets out, and the light that reaches it. */
export interface Hanging {
  readonly count: number;
  /** x, y, z in metres, and its length. */
  readonly foot: Float32Array;
  /** The way it sets out, and over how many metres it bends down. */
  readonly way: Float32Array;
  /** Sky at its first and its last flower, light from the ground before it, a number of its own. */
  readonly lit: Float32Array;
}

/** Reads the strands out of the tree's file and stands them in the garden. */
export function strandsOf(root: Object3D, share = 1): Hanging {
  const points = root.getObjectByName('blossom') as Points | undefined;
  if (!points) throw new Error('the cherry has no blossom');
  points.updateWorldMatrix(true, false);
  const g = points.geometry;
  const [place, way, light] = [g.getAttribute('position'), g.getAttribute('_way'), g.getAttribute('_light')];
  const count = Math.round(place.count * share);
  const out: Hanging = { count, foot: new Float32Array(count * 4), way: new Float32Array(count * 4), lit: new Float32Array(count * 4) };
  const [cosT, sinT] = [Math.cos(TURN), Math.sin(TURN)];
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(place, i).applyMatrix4(points.matrixWorld);
    const at = fromTree(v.x, v.z);
    out.foot.set([at.x, TREE.foot + v.y, -at.ahead, light.getX(i) * LONG], i * 4);
    const [dx, dz] = [way.getX(i), way.getZ(i)];
    out.way.set([dx * cosT + dz * sinT, way.getY(i), dz * cosT - dx * sinT, Math.max(0.05, way.getW(i) * BEND)], i * 4);
    out.lit.set([light.getY(i), light.getZ(i), light.getW(i), (i * 0.754877666) % 1], i * 4);
  }
  return out;
}

/** Where a strand hangs in still air, a share of its length from its branch (metres: right, over the water, towards the viewer). */
export function hangAt(strands: Hanging, i: number, t: number): [number, number, number] {
  const [x, y, z1, long] = strands.foot.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
  const [dx, dy, dz, bend] = strands.way.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
  return hang({ x, y, z: z1, dx, dy, dz, bend }, t * long);
}

/** A ribbon of so many pieces, a unit long: x across it (-1..1), y along it (0..1). */
function ribbon(pieces: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  const position = new Float32Array((pieces + 1) * 6);
  const index: number[] = [];
  for (let i = 0; i <= pieces; i++) {
    // Closer together where the strand bends.
    const t = (i / pieces) ** 1.25;
    position.set([-1, t, 0, 1, t, 0], i * 6);
    if (i < pieces) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

const toWorld = (m: V3): V3 => v3(m.mul(SCALE).add(vec3(EYE.x, POND, EYE.z)));

/**
 * The old cherry of Miharu, more than a thousand years old: the scan of the real tree with the posts
 * that carry its branches, hung with blossom. Every strand hangs from where the scan has a branch,
 * swings in the wind, and streams in the storm of a QUAD.
 */
export const cherryLayer: ComponentFactory<Params> = {
  type: 'oldCherry',
  version: 1,
  description: 'A weeping cherry a thousand years old, scanned from the real one, in full blossom over the pond.',
  schema,
  async create(ctx, p) {
    const g = gardenOf(ctx);
    const group = new Group();
    group.name = 'cherry';
    const brightness = floatUniform(1);
    /** Light from within the crown, which the bass breathes. */
    const glow = floatUniform(0);
    const breeze = floatUniform(1);
    const presence = floatUniform(1);
    const url = ctx.assets.url('textures/blossom-strands.webp');
    const [gltf, map] = await Promise.all([ctx.assets.loadGLTF(FILE), url ? new TextureLoader().loadAsync(url) : Promise.resolve(null)]);
    if (!map) throw new Error('blossom-strands.webp is missing');
    map.colorSpace = SRGBColorSpace;
    map.wrapT = RepeatWrapping;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 4;

    const shown = (color: V3, dir: V3): V3 => asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));

    // ---- The wood
    const [wood] = modelKinds(gltf.scene as never, { include: '^wood$', unit: 'metre', origin: 'keep' });
    const [x, y, z1] = worldOf(TREE.x, TREE.ahead, TREE.foot);
    const trunk = modelCopies([{ kind: wood!, places: [{ x, y, z: z1, yaw: TURN, scale: SCALE }] }], {
      name: 'wood',
      twoSided: true,
      light: (s) => {
        const seen = seenAt(s.at);
        const grey = f(dot(s.albedo, vec3(0.3, 0.6, 0.1)));
        // It was scanned in January: the snow on its limbs, and the sky between its twigs, become blossom that lies there.
        const snow = f(smoothstep(0.2, 0.42, grey).mul(smoothstep(-0.1, 0.35, s.normal.y).mul(0.6).add(0.4)));
        const bark = v3(mix(vec3(grey), s.albedo, 1.25).mul(vec3(1.0, 0.86, 0.74)).mul(0.78));
        const lying = v3(vec3(0.5, 0.2, 0.27).mul(grey.mul(0.6).add(0.55)));
        // High in the crown little light comes in, and what does has gone through the blossom.
        const deep = f(smoothstep(4, 9, seen.at.y.sub(TREE.foot)));
        return shown(gardenLit(g, { albedo: v3(mix(bark, lying, snow)), normal: s.normal, at: s.at, soft: f(snow.mul(0.4)), open: f(mix(float(0.7), 0.34, deep)), sunny: f(mix(float(0.62), 0.24, deep)), lamps: 0.85 }), seen.dir) as never;
      },
    });
    trunk.object.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });
    group.add(trunk.object);

    // ---- The blossom
    const low = ctx.quality.detail === 'low';
    const share = p.blossom * (low ? 0.4 : ctx.quality.detail === 'medium' ? 0.7 : 1);
    const strands = strandsOf(gltf.scene as never, share);
    const shape = ribbon(low ? 5 : 9);
    shape.setAttribute('strandFoot', new InstancedBufferAttribute(strands.foot, 4));
    shape.setAttribute('strandWay', new InstancedBufferAttribute(strands.way, 4));
    shape.setAttribute('strandLit', new InstancedBufferAttribute(strands.lit, 4));
    shape.instanceCount = strands.count;
    const flowers = blossomMaterial(g, { map, presence: f(presence), thick: 1 / Math.sqrt(share), glow: f(glow), shown });
    const mesh = new Mesh(shape, flowers);
    mesh.name = 'blossom';
    mesh.frustumCulled = false;
    group.add(mesh);

    return {
      object: group,
      reactive: { brightness, glow, breeze },
      update(frame) {
        g.breezeGain = breeze.value;
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) g.quadAge = 0;
      },
      setPresence(v) {
        presence.value = v;
        trunk.setPresence(v);
      },
      dispose() {
        trunk.dispose();
        disposeKinds([wood!]);
        shape.dispose();
        flowers.dispose();
        map.dispose();
        ctx.assets.release(FILE);
        releaseGarden(ctx);
      },
    };
  },
};

interface BlossomOptions {
  readonly map: Parameters<typeof texture>[0];
  readonly presence: F;
  /** Times the width of a strand, where there are fewer of them. */
  readonly thick: number;
  readonly glow: F;
  readonly shown: (color: V3, dir: V3) => V3;
}

function blossomMaterial(g: Garden, o: BlossomOptions): MeshBasicNodeMaterial {
  const c = g.light.color;
  const foot = attribute<'vec4'>('strandFoot', 'vec4') as unknown as Node<'vec4'>;
  const way = attribute<'vec4'>('strandWay', 'vec4') as unknown as Node<'vec4'>;
  const lit = attribute<'vec4'>('strandLit', 'vec4') as unknown as Node<'vec4'>;
  const chance = f(lit.w);
  const across = f(positionGeometry.x);
  const t = f(positionGeometry.y);

  // How it hangs: out along the way it sets out, then its own weight bends it down.
  const s = f(t.mul(foot.w));
  const bent = f(exp(s.div(way.w).negate()));
  const out = f(way.w.mul(bent.oneMinus()));
  const hang = f(s.sub(out));
  const still = v3(foot.xyz.add(way.xyz.mul(out)));
  const wind = windAt(g, v3(foot.xyz), toWorld(v3(foot.xyz)));
  // The tip gives more than the middle, and a wave runs down to it.
  const give = f(t.mul(0.6).add(0.55));
  const wave = f(sin(g.time.mul(2.3).sub(s.mul(1.7)).add(chance.mul(43))).mul(t).mul(0.05).mul(g.breeze.add(g.storm.mul(2.2))));
  const lean = f(clamp(wind.x.mul(give).add(wave), -0.5, 1.32));
  const side = f(wind.y.mul(give).add(sin(g.time.mul(1.7).add(chance.mul(71))).mul(t).mul(0.035).mul(g.breeze)));
  const place = v3(still.add(vec3(sin(lean).mul(hang).negate(), cos(lean).mul(hang).negate(), sin(side).mul(hang).mul(0.7))));
  const down = v3(normalize(way.xyz.mul(bent).add(vec3(sin(lean).negate(), cos(lean).negate(), side.mul(0.7)).mul(bent.oneMinus().add(0.02)))));
  const centre = toWorld(place);
  const wide = v3(normalize(cross(down, cameraPosition.sub(centre))));
  const flip = f(smoothstep(0.499, 0.501, f(chance.mul(37).fract())).mul(2).sub(1));

  const m = new MeshBasicNodeMaterial();
  m.name = 'blossom';
  m.side = 2;
  m.fog = false;
  m.userData.ownNight = true;
  m.positionNode = centre.add(wide.mul(across.mul((PICTURE.wide / 2) * SCALE * o.thick)));

  // Its picture: one of six metres of twig, begun somewhere else for every strand.
  const kind = f(floor(chance.mul(13).fract().mul(PICTURE.kinds)));
  const at = varying(vec2(kind.add(0.5).add(across.mul(flip).mul(0.5)).div(PICTURE.kinds), s.add(chance.mul(7))));
  const picture = texture(o.map as never, at) as unknown as Node<'vec4'>;
  const seen = seenAt(v3(positionWorld));
  // Far away a flower is smaller than a point of the picture: there the mean of it decides.
  const share = f(mix(float(0.46), 0.24, smoothstep(9, 34, seen.far)));
  const end = varying(t);
  m.opacityNode = smoothstep(share.sub(0.004), share.add(0.004), picture.a.mul(smoothstep(1, 0.985, end))).mul(revealMask(o.presence, 1400));
  m.alphaTest = 0.5;

  const own = f(varying(chance));
  const open = f(varying(mix(lit.x, lit.y, t)));
  const below = f(varying(lit.z));
  const petals = v3(picture.rgb.div(max(picture.a, 0.04)));
  // The scan's flowers are those of another cherry: this one's are pink.
  const rosy = v3(mix(vec3(1.46, 0.9, 1.4), vec3(1.6, 1.24, 1.8), own.mul(29).fract()));
  const albedo = v3(petals.mul(rosy).mul(own.mul(53).fract().mul(0.24).add(0.88)));
  // The crown as one body: which way its outside looks here.
  const heart = v3(seen.at.sub(vec3(HEART.x, HEART.y, HEART.z)).div(vec3(12, 6.4, 12)));
  const round = v3(normalize(heart.add(vec3(0, 0.12, 0.05))));
  const sun = sunDir(g);
  const lightUp = f(smoothstep(0.06, 0.7, open));
  const face = f(max(dot(round, sun).add(0.55).div(1.55), 0).pow(1.25));
  // Petals are thin: with the sun behind them they shine, and redder than they are.
  const through = f(dot(seen.dir, sun).mul(0.5).add(0.5).pow(3));
  const sunlight = v3(c.sun.mul(sunOver(g)).mul(lightUp.mul(0.9).add(0.1)));
  const direct = v3(albedo.mul(sunlight).mul(face).mul(0.66));
  const thin = v3(albedo.mul(vec3(1.2, 0.74, 0.9)).mul(sunlight).mul(through).mul(open.mul(0.8).add(0.3)).mul(0.72));
  const sky = v3(albedo.mul(c.sky).mul(open.mul(0.92).add(0.13)).mul(round.y.mul(0.26).add(0.8)));
  const moon = v3(albedo.mul(c.moon).mul(open).mul(0.9));
  const lamps = v3(albedo.mul(lampOnPetals(g, seen.at, 1.2)).mul(below.mul(0.85).add(0.2)));
  const far = f(length(heart).mul(12));
  const inner = v3(vec3(1, 0.42, 0.56).mul(running(g, far).mul(0.85).add(o.glow.mul(open.mul(-0.6).add(0.75)).mul(0.22))).mul(petals));
  m.colorNode = vec4(o.shown(inGarden(g, v3(direct.add(thin).add(sky).add(moon).add(lamps).add(inner)), seen, 0.5), seen.dir), 1);
  noBloom(m);
  return m;
}
