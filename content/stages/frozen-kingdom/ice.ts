import { LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, TextureLoader, type Texture } from 'three/webgpu';
import { abs, dot, exp, float, floor, fract, length, mix, normalize, sin, smoothstep, sqrt, step, texture, vec2, vec3 } from 'three/tsl';
import { bakedNoise, clearFrontMotion, floatUniform, stillLake, z, type ComponentFactory, type EnvironmentContext, type LakePoint } from '@prismfall/sdk';
import { EYE, FACTS, ICE, NEAR_SUN, auroraLight, f, gorgeOf, inAir, nearLight, releaseGorge, ringLight, running, sideOf, tick, v2, v3, type F, type V2, type V3 } from './air';
import { BERG, bergAt, groundAt } from './land';

const schema = z.object({
  resolution: z.number().min(0.2).max(1).default(0.62),
  /** How rough the ice is: the slope of its surface (0.003 is polished). */
  rough: z.number().min(0).max(0.1).default(0.006),
  /** Share of its light the lake keeps under the board. */
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

/** Where a landing touches the ice: under the board, this far before it (world z), and how far over a column reaches. */
const TOUCH = { z: -24, wide: 3.6 } as const;

async function loadMap(ctx: EnvironmentContext, src: string): Promise<Texture> {
  const url = ctx.assets.url(src);
  if (!url) throw new Error(`${src} is missing: node scripts/build-lake-ice.ts`);
  const t = await new TextureLoader().loadAsync(url);
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = ctx.quality.detail === 'low' ? 2 : 8;
  return t;
}

const hash = (p: V2): F => f(fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));
const turnedBy = (p: V2, degrees: number): V2 => {
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return v2(vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))));
};

/**
 * The frozen lake: black ice one looks into, with its cracks going down like curtains, plates that are
 * milky with air, and snow the wind has carved lying over it in drifts. The walls and the aurora stand
 * in it a second time. A landing sends light through the cracks, a clear drives snow over it.
 */
export const iceLayer: ComponentFactory<Params> = {
  type: 'lakeIce',
  version: 1,
  description: 'A frozen lake: clear ice with cracks that reach down into it, drifts of snow, and light that runs through the cracks.',
  schema,
  async create(ctx, p) {
    const g = gorgeOf(ctx);
    const c = g.light.color;
    ctx.ground.provide(groundAt);
    const [clear, milky, snow] = await Promise.all([loadMap(ctx, 'textures/ice-clear.webp'), loadMap(ctx, 'textures/ice-milky.webp'), loadMap(ctx, 'textures/snow-lie.webp')]);
    const brightness = floatUniform(1);
    const glow = floatUniform(0);
    const sparkle = floatUniform(1);
    const drift = floatUniform(0.3);

    /** Where a line of sight has come to at a depth in the ice (metres): it bends as it goes in. */
    const inward = (dir: V3): V2 => {
      const across = f(length(dir.xz).div(1.31));
      const down = f(sqrt(float(1).sub(across.mul(across)).max(0.05)));
      return v2(dir.xz.div(length(dir.xz).max(1e-3)).mul(across.div(down)));
    };
    const deeps = ctx.quality.detail === 'low' ? [0] : [0, 0.7, 1.7, 3.2];

    const below = (q: Omit<LakePoint, 'mirrored'>): V3 => {
      const at = v2(q.at.xz);
      const into = inward(q.dir);
      // The cracks at the surface, and what they are further down: sheets that hang into the dark.
      let cracks: F = float(0);
      deeps.forEach((d, i) => {
        const v = f(texture(clear, turnedBy(v2(at.add(into.mul(d))), 17).div(47)).x.pow(1.35));
        cracks = f(cracks.add(v.mul([0.72, 0.26, 0.16, 0.1][i]!)));
      });
      const plates = f(texture(milky, turnedBy(v2(at.add(into.mul(0.9))), -34).div(150)).x);
      const cloudy = f(smoothstep(0.42, 1, plates).mul(smoothstep(-0.05, 0.4, bakedNoise(v3(vec3(at.x.div(120), 5.5, at.y.div(80)))))));
      const milk = f(cracks.mul(0.85).add(cloudy.mul(0.26)).min(1.2));
      const risen = f(smoothstep(NEAR_SUN - 0.6, NEAR_SUN + 1.4, g.sunUp));
      const falls = v3(c.sky.mul(0.85).add(c.moon.mul(0.35)).add(c.sun.mul(risen.mul(0.3))).add(auroraLight(g).mul(1.3)));
      const ring = ringLight(g, at);
      const own = v3(c.through.mul(cracks.mul(1.6).add(0.1)).mul(ring.mul(1.5).add(running(g, f(at.x)).mul(0.5)).add(glow.mul(0.6))));
      return v3(c.deep.mul(cracks.mul(0.5).add(0.75)).add(falls.mul(milk).mul(vec3(0.8, 0.96, 1))).add(own));
    };

    const over = (color: V3, q: LakePoint): V3 => {
      const at = v2(q.at.xz);
      // The wind that comes down through the gap has swept the ice bare in the middle, far out to the front; to the sides the snow closes over it, and round the iceberg it lies in a drift.
      const aside = f(smoothstep(0.22, 0.85, abs(at.x).div(at.y.negate().add(EYE.z + 26))));
      const berg = bergAt();
      const round = f(length(at.sub(vec2(berg.x, berg.z)).div(vec2(BERG.half * 1.25, BERG.half * 0.95))));
      const heap = f(smoothstep(1.5, 0.95, round.add(bakedNoise(v3(vec3(at.x.div(13), 8.8, at.y.div(13)))).mul(0.3))));
      const fine = texture(snow, turnedBy(at, 28).div(34)).xyz;
      const large = texture(snow, turnedBy(at, 41).div(190)).xyz;
      const lie = v3(mix(fine, large, smoothstep(90, 420, q.far).mul(0.7).add(0.15)));
      const wide = f(bakedNoise(v3(vec3(at.x.div(74), 2.2, at.y.div(31)))).mul(0.62).add(bakedNoise(v3(vec3(at.x.div(23), 7.1, at.y.div(9.5)))).mul(0.3)));
      const bias = f(smoothstep(120, 460, q.far).mul(0.3).add(aside.mul(0.62)).add(smoothstep(430, 640, q.far).mul(0.5)).add(heap.mul(0.8)).sub(0.42));
      const deep = f(wide.add(lie.z.sub(0.58).mul(0.7)).add(bias));
      const cover = f(smoothstep(-0.05, 0.13, deep));
      const lean = turnedBy(v2(lie.xy.mul(2).sub(1)), -28);
      const flat = f(exp(q.far.div(-260)));
      // Towards its edge a drift slopes down to the ice.
      const n = v3(normalize(vec3(lean.x.mul(flat.mul(0.7).add(0.8)), 1, lean.y.negate().mul(flat.mul(0.7).add(0.8)))));
      const lit = nearLight(g, { albedo: v3(vec3(0.78, 0.84, 0.92).mul(large.z.mul(0.3).add(0.78))), normal: n, at: q.at, soft: 0.22, open: f(lie.z.mul(0.7).add(0.45).min(1)) });
      // Crystals that catch the light one by one, others from every place.
      const cell = v2(at.mul(5));
      const own = hash(v2(floor(cell)));
      const spot = f(smoothstep(0.42, 0.1, length(fract(cell).sub(0.5))));
      const turn = f(sin(own.mul(620).add(q.dir.x.mul(170)).add(q.dir.y.mul(130)).add(g.time.mul(0.35))).max(0).pow(26));
      const glint = f(step(0.72, own).mul(spot).mul(turn).mul(exp(q.far.div(-70))).mul(sparkle).mul(5));
      const shine = v3(c.moon.mul(0.8).add(c.sun.mul(smoothstep(NEAR_SUN - 0.6, NEAR_SUN + 1.4, g.sunUp))).add(auroraLight(g).mul(2)).add(c.sky.mul(0.3)));
      let out = v3(mix(color, lit.add(shine.mul(glint)), cover));
      // Snow that runs over the ground in the wind, in long threads; a clear drives a gust of it before itself.
      const gust = f(clearFrontMotion(q.at).mul(1.5));
      const run = f(at.x.sub(g.wind.x.mul(1.9)));
      const wave = f(bakedNoise(v3(vec3(run.div(95), 3.3, at.y.div(60)))).mul(7));
      const threads = f(bakedNoise(v3(vec3(run.div(34), g.time.mul(0.12), at.y.add(wave).div(3.4)))).mul(0.65).add(bakedNoise(v3(vec3(run.div(11), g.time.mul(0.3).add(4), at.y.add(wave).div(1.3)))).mul(0.4)));
      const blown = f(smoothstep(0.12, 0.75, threads.add(gust.mul(0.35))).mul(drift.add(gust)).mul(smoothstep(700, 160, q.far)).min(0.85));
      out = v3(mix(out, lit.mul(1.08).add(shine.mul(0.05)), blown));
      const point = { seen: f(float(1)), far: q.far, high: f(float(FACTS.water!)), at: v3(q.at.sub(vec3(EYE.x, EYE.y, EYE.z))) };
      return v3(inAir(g, out, point, q.dir).mul(brightness).mul(mix(float(p.calm), 1, sideOf(q.dir, 12, 32))));
    };

    const lake = stillLake(ctx, {
      y: ICE,
      radius: 2300,
      resolution: p.resolution,
      frozen: true,
      lift: 1.25,
      stirred: (at) => f(float(p.rough).mul(bakedNoise(v3(vec3(at.x.div(60), 1.1, at.z.div(40)))).mul(0.8).add(1))),
      below,
      over,
    });
    return {
      object: lake.object,
      reactive: { brightness, glow, sparkle, drift },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const column = e.column ?? 4.5;
          if (e.kind === 'hardDrop' || !g.reduced) g.rings.send((column - 4.5) * TOUCH.wide, TOUCH.z, e.kind === 'hardDrop' ? 1 : 0.65);
        }
      },
      setPresence: lake.setPresence,
      dispose() {
        ctx.ground.provide(null);
        lake.dispose();
        for (const t of [clear, milky, snow]) t.dispose();
        releaseGorge(ctx);
      },
    };
  },
};
