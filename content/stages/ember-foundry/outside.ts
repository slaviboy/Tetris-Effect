import { BackSide, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry, type Material } from 'three/webgpu';
import { cameraPosition, exp, float, length, max, mix, normalize, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, revealMask, seeded, treeKinds, wood, z, type ComponentFactory, type CopySurface, type TreePlace } from '@prismfall/sdk';
import { f, forgeOf, inHall, inSmoke, releaseForge, stepsOf, tick, v3, type F, type V3 } from './air';
import { CAMERA, DOOR, EYE, HEADING, METRE, toWorld } from './place';

const schema = z.object({
  /** Firs before the door (at the high setting). */
  trees: z.number().int().min(0).max(400).default(120),
});
type Params = z.infer<typeof schema>;

const KINDS = ['fir-tall', 'fir-full', 'spruce', 'fir-broken'] as const;

/** A tree before the door: where it stands in the hall's own space, how tall it is (metres) and which kind. */
export interface Fir {
  readonly x: number;
  readonly z: number;
  readonly tall: number;
  readonly kind: number;
  readonly chance: number;
}

/** The wood behind the yard: only what can be seen through the door. */
export function firs(count: number): Fir[] {
  const rnd = seeded(11);
  const out: Fir[] = [];
  // The door as it is seen from the viewer's place, a little wider: the camera sways.
  const [a, b] = [DOOR.z0 - 1.2, DOOR.z1 + 1.2].map((z1) => Math.atan2(EYE[2] - z1, EYE[0] - DOOR.x)) as [number, number];
  const add = (at: number, far: number, tall: number): void => {
    out.push({ x: EYE[0] - Math.cos(at) * far, z: EYE[2] - Math.sin(at) * far, tall, kind: Math.floor(rnd() * KINDS.length), chance: 0.02 + rnd() * 0.96 });
  };
  // Three that stand alone in the yard, and behind them the edge of the wood, over which one sees the sky.
  for (const [side, far, tall] of [[0.3, 34, 10.5], [0.45, 41, 13], [0.93, 37, 11]] as const) add(b + (a - b) * side, far, tall);
  while (out.length < count) {
    const far = 52 + 60 * (out.length / count);
    add(b + (a - b) * rnd(), far, 5 + rnd() * 5 + (far - 52) * 0.06);
  }
  return out;
}

/** What is seen through the great door: the wood behind the yard, the mist in it, and the sky that grows light. */
export const outsideLayer: ComponentFactory<Params> = {
  type: 'forgeOutside',
  version: 1,
  description: 'The yard, the misty wood and the sky, as they are seen through the great door.',
  schema,
  async create(ctx, p) {
    const g = forgeOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(1);
    const presence = floatUniform(1);
    const group = new Group();
    group.name = 'outside';
    const [trees, map] = await Promise.all([treeKinds(ctx, KINDS), g.shadow]);
    const steps = stepsOf(ctx.quality.detail);
    /** The smoke of the hall lies before all of it: as if it were painted on the door. */
    const throughDoor = (color: V3): V3 => {
      const eye = v3(inHall(v3(cameraPosition)));
      const at = v3(inHall(v3(positionWorld)));
      const way = v3(at.sub(eye));
      const s = f(float(DOOR.x).sub(eye.x).div(way.x.min(-1e-3)).clamp(0, 1));
      return inSmoke(g, map, color, v3(eye.add(way.mul(s))), steps);
    };
    /** Metres of misty air before a place outside, and what they leave of it. */
    const misty = (color: V3, at: V3, dir: V3): V3 => {
      const far = f(length(at.sub(vec3(...EYE))).sub(9).max(0));
      const low = f(exp(max(at.y, 0).div(-7)).mul(0.85).add(0.15));
      const billow = f(bakedNoise(v3(at.mul(0.09).add(vec3(g.time.mul(0.03), 0, g.time.mul(0.012))))).mul(0.5).add(1));
      const clear = f(exp(far.mul(low).mul(billow).mul(-0.028)));
      const mist = v3(mix(c.mist, c.low, smoothstep(0.02, 0.3, dir.y)));
      return v3(mix(mist, color, clear));
    };

    const material = new MeshBasicNodeMaterial();
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(0, 1));
    const cloud = f(bakedNoise(v3(vec3(dir.x.mul(5).add(g.time.mul(0.004)), dir.y.mul(17), dir.z.mul(5)))).mul(0.5).add(bakedNoise(v3(vec3(dir.x.mul(13), dir.y.mul(38), dir.z.mul(13)))).mul(0.25)));
    const sky = v3(mix(c.low, c.upper, smoothstep(0.02, 0.32, up.add(cloud.mul(0.07)))).mul(cloud.mul(0.22).add(1)));
    material.colorNode = vec4(asShown(v3(throughDoor(v3(mix(c.mist, sky, smoothstep(-0.01, 0.11, dir.y)))).mul(brightness)), 1.08).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    // All round: it also shines in through the holes in the roof and the cracks in the walls.
    const dome = new Mesh(new SphereGeometry(1900, 48, 24), material);
    dome.position.set(...CAMERA);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    // The yard and the meadow before the wood: only where the scanned yard ends.
    const meadow = new MeshBasicNodeMaterial();
    const place = v3(inHall(v3(positionWorld)));
    const tufts = f(bakedNoise(v3(place.mul(1.3))).mul(0.3).add(bakedNoise(v3(place.mul(0.31))).mul(0.3)).add(1));
    const grass = v3(c.wood.mul(0.8).add(c.sky.mul(vec3(0.1, 0.12, 0.07))).mul(tufts));
    meadow.colorNode = vec4(asShown(v3(throughDoor(misty(grass, place, dir)).mul(brightness)), 1.08), 1);
    meadow.opacityNode = revealMask(f(presence) as never, 900);
    meadow.alphaTest = 0.5;
    meadow.side = DoubleSide;
    meadow.fog = false;
    meadow.userData.ownNight = true;
    noBloom(meadow);
    const ground = new Mesh(new PlaneGeometry(130 * METRE, 150 * METRE).rotateX(-Math.PI / 2), meadow);
    ground.position.set(...toWorld([DOOR.x - 68, -0.3, -30]));
    ground.rotation.y = HEADING;
    ground.renderOrder = 4;
    ground.frustumCulled = false;
    ground.name = 'meadow';
    group.add(ground);

    const low = ctx.quality.detail === 'low' ? 0.4 : ctx.quality.detail === 'medium' ? 0.7 : 1;
    const places: TreePlace[] = firs(Math.round(p.trees * low)).map((t) => {
      const [a, b, d] = toWorld([t.x, -0.4, t.z]);
      return { x: a, y: b, z: d, scale: t.tall * METRE, yaw: t.chance * 6.28, chance: t.chance, kind: t.kind };
    });
    const forest = wood(trees, places, {
      name: 'wood',
      near: 0,
      mid: 40 * METRE,
      from: [0, 31],
      fuller: [120, 600],
      light: (s: CopySurface) => {
        const at = v3(inHall(v3(s.at)));
        const look = v3(normalize(v3(s.at).sub(cameraPosition)));
        const needles = v3(c.wood.mul(f(s.rise as F).mul(0.8).add(0.5)).add(v3(s.albedo).mul(c.sky).mul(0.4)));
        return asShown(v3(throughDoor(misty(needles, at, look)).mul(brightness)), 1.08) as never;
      },
    });
    forest.object.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });
    group.add(forest.object);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        forest.setPresence(v);
      },
      dispose() {
        forest.dispose();
        trees.dispose();
        dome.geometry.dispose();
        material.dispose();
        ground.geometry.dispose();
        meadow.dispose();
        releaseForge(ctx);
      },
    };
  },
};
