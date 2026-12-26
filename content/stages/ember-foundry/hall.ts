import { Group, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, TextureLoader, type Texture } from 'three/webgpu';
import { abs, float, length, max, mix, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { bakedNoise, floatUniform, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { f, flareUp, forgeOf, hit, inSmoke, lit, releaseForge, stepsOf, strike, tick, v2, v3, v4, type F, type V3 } from './air';
import { FILE, dressed, partOf, type Skin } from './models';
import { EYE, GRAIN, POSTS, SHEET } from './place';

const schema = z.object({
  /** Times the light on the walls. */
  exposure: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

async function grainOf(ctx: EnvironmentContext): Promise<Texture> {
  const url = ctx.assets.url('textures/close.webp');
  if (!url) throw new Error('close.webp is missing');
  const map = await new TextureLoader().loadAsync(url);
  map.colorSpace = NoColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = 8;
  return map;
}

/** The grain of the trodden ground and of the two posts next to the viewer, where the scan's own picture is soft: times its colour. */
function grain(map: Texture, s: Skin): F {
  const near = f(smoothstep(11, 5, length(s.at.sub(vec3(...EYE)))));
  const ground = f(v4(texture(map, v2(s.at.xz.div(2.2)))).r);
  let post: F = float(0);
  for (const p of POSTS) post = f(post.add(step(abs(s.at.x.sub(p.x)), p.wide + 0.09).mul(step(abs(s.at.z.sub(p.z)), p.deep + 0.09))));
  post = f(post.mul(smoothstep(0.86, 0.96, s.at.y)));
  const across = f(mix(s.at.x, s.at.z, step(0.6, abs(s.flat.x))));
  const timber = f(v4(texture(map, v2(vec2(across, s.at.y).div(1.15)))).g);
  const floor = f(smoothstep(0.7, 0.9, s.flat.y).mul(smoothstep(0.5, 0.2, s.at.y)));
  const on = f(mix(mix(float(1), ground.mul(GRAIN), floor), timber.mul(GRAIN), post));
  return f(mix(float(1), on, near.mul(0.85)));
}

/** The colour of the trodden earth where the scan's picture is not of it (linear): the mean of what lies beside. */
const EARTH = [0.185, 0.17, 0.15] as const;
/** The hall's own colour, with the earth again where the sheet lay. */
function bare(s: Skin): V3 {
  const [low, high] = SHEET;
  const soft = 0.45;
  const within = (v: F, a: number, b: number): F => f(smoothstep(a, a + soft, v).mul(smoothstep(b, b - soft, v)));
  const there = f(within(s.at.x, low[0], high[0]).mul(within(s.at.z, low[2], high[2])).mul(smoothstep(0.6, 0.85, s.flat.y)).mul(smoothstep(0.34, 0.2, s.at.y)));
  const patches = f(bakedNoise(v3(s.at.mul(1.3))).mul(0.24).add(bakedNoise(v3(s.at.mul(4.7).add(2))).mul(0.16)).add(1));
  return v3(mix(s.albedo, v3(vec3(...EARTH).mul(patches)), there.mul(0.94)));
}

/** The hall: a timber barn, scanned from a real one, in no other light than its fires' and what comes in by the door. */
export const hallLayer: ComponentFactory<Params> = {
  type: 'forgeHall',
  version: 1,
  description: 'A great timber hall with a floor of trodden earth, scanned from a real barn, lit by the fires that burn in it.',
  schema,
  async create(ctx, p) {
    const g = forgeOf(ctx);
    const brightness = floatUniform(p.exposure);
    /** The furnace's fires, and how thick the smoke hangs: the music breathes in them. */
    const fires = floatUniform(1);
    const smoke = floatUniform(1);
    const presence = floatUniform(1);
    const group = new Group();
    group.name = 'hall';
    const [gltf, map, close] = await Promise.all([ctx.assets.loadGLTF(FILE), g.shadow, grainOf(ctx)]);
    const part = partOf(gltf.scene as never, 'hall');
    const steps = stepsOf(ctx.quality.detail);
    const mesh = dressed(part, f(presence), (skin) => {
      const s = { ...skin, albedo: v3(bare(skin).mul(grain(close, skin))) };
      // Trodden earth has a dull shine, wet where people walk; wood and brick have none.
      const floor = f(smoothstep(0.75, 0.95, s.flat.y).mul(smoothstep(0.4, 0.1, s.at.y)));
      const wet = f(floor.mul(smoothstep(0.5, 0.12, max(s.albedo.x, s.albedo.z))).mul(0.05));
      const light = lit(g, map, { albedo: s.albedo, at: s.at, flat: s.flat, full: part.full, gloss: 22, mirror: f(wet.add(float(0.004))) });
      return { color: inSmoke(g, map, v3(light.mul(brightness)), s.at, steps) };
    });
    group.add(mesh);
    return {
      object: group,
      reactive: { brightness, fires, smoke },
      update(frame) {
        g.fireGain = fires.value;
        g.smokeGain = smoke.value;
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') strike(g, 1);
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        flareUp(g, four ? 1.7 : 0.45 + 0.22 * e.lines + (e.spin ? 0.3 : 0), four ? 1.9 : 0.85);
        strike(g, four ? 1.6 : 1.1 + 0.1 * e.lines, four ? 4 : e.lines);
      },
      // Somebody has thrown wood on it: at a drop of the music, and now and then.
      onCall(call) {
        if (call.action !== 'burst') return;
        flareUp(g, Number(call.params.power ?? 0.6) * call.strength, Number(call.params.long ?? 1));
        // A drop begins with a harder blow: the call comes on the first beat of its bar, when the ram is down.
        const blow = Number(call.params.blow ?? 0) * call.strength * ctx.uniforms.worldEvents.value;
        if (blow > 0) hit(g, blow, g.time.value);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.material.dispose();
        close.dispose();
        ctx.assets.release(FILE);
        releaseForge(ctx);
      },
    };
  },
};
