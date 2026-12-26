import { AdditiveBlending, BackSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { attribute, cameraPosition, dot, exp, float, length, max, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { backdrop, dawned, f, inPicture, lightDir, meadowOf, releaseMeadow, sideOf, tick, toEye, v2, v3, v4, type V3 } from './air';
import { EYE, LIGHT_AT, spread } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.5),
  /** Fireflies one sees now and then, and those that only a QUAD startles; drops in the grass that glitter. */
  fireflies: z.number().int().min(0).max(200).default(30),
  hidden: z.number().int().min(0).max(300).default(84),
  drops: z.number().int().min(0).max(1500).default(260),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const DEG = Math.PI / 180;

/** What lies behind the meadow, out of focus: a sky from violet to blue, the moon and later the sun as the soft disc a lens makes of them, fireflies, and drops that glitter in the grass. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'webSky',
  version: 1,
  description: 'The blurred depth of a meadow: a violet night with a soft moon and fireflies, then a red dawn and the sun among glittering drops.',
  schema,
  async create(ctx, p) {
    const g = meadowOf(ctx);
    const c = g.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const sparks = floatUniform(1);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    // Grass far off is no more than darker and lighter strokes; over it the air has soft patches.
    const strokes = f(bakedNoise(v3(vec3(dir.x.mul(13), dir.y.mul(2.6), 3.1))).mul(0.6).add(bakedNoise(v3(vec3(dir.x.mul(27), dir.y.mul(4), 7.7))).mul(0.3)));
    const patches = f(bakedNoise(v3(vec3(dir.x.mul(4.2), dir.y.mul(5), 1.4))));
    const grass = f(smoothstep(0.13, -0.12, dir.y.add(patches.mul(0.05))));
    const behind = v3(backdrop(g, dir).mul(strokes.mul(grass).mul(0.62).add(patches.mul(0.16)).add(1)));
    // The light itself, as wide as the lens makes it: an even disc with a soft edge.
    const into = f(dot(dir, lightDir(g)));
    const off = f(length(inPicture(dir).sub(inPicture(lightDir(g)))));
    const wide = Math.tan(LIGHT_AT.wide * DEG);
    const disc = f(smoothstep(wide * 1.07, wide * 0.93, off).mul(smoothstep(0, 0.3, into)));
    const near = f(smoothstep(Math.cos(15 * DEG), 1, into).pow(3));
    const up = f(smoothstep(-6, 2, g.sunUp).max(dawned(g).oneMinus()));
    const lit = v3(mix(behind, c.heart.mul(mix(float(0.92), 1.5, dawned(g))), disc.mul(up)).add(c.halo.mul(near.mul(0.3).mul(up))));
    const shown = v3(lit.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown, 1.08).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(c.heart.mul(disc.mul(up).mul(0.12)).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    // ---- Lights the lens is not focused on: even discs, the larger the further off they are
    const rnd = seeded(72);
    const usual = Math.round(p.fireflies);
    const flies = usual + scaledCount(p.hidden, ctx.quality.detail, ctx.quality.particles);
    const drops = scaledCount(p.drops, ctx.quality.detail, ctx.quality.particles);
    const count = flies + drops;
    const [place, own] = [new Float32Array(count * 4), new Float32Array(count * 4)];
    for (let i = 0; i < count; i++) {
      const fly = i < flies;
      const side = rnd() < 0.5 ? -1 : 1;
      // The drops glitter where the light comes through the grass.
      const at = fly ? side * (13 + 31 * rnd()) : rnd() < 0.62 ? LIGHT_AT.at + 30 * (rnd() + rnd() - 1) : -46 + 92 * rnd();
      const high = fly ? -9 + 21 * rnd() : -17 + 20 * rnd() ** 1.4;
      // Some fireflies fly close to where the lens is sharp: small bright points; the others are wide and faint.
      const away = fly ? 40.5 + 105 * rnd() ** 1.7 : 62 + 110 * rnd();
      const [a, b] = [at * DEG, high * DEG];
      place.set([EYE.x + Math.sin(a) * Math.cos(b) * away, EYE.y + Math.sin(b) * away, EYE.z - Math.cos(a) * Math.cos(b) * away, (spread(away) / 2 + (fly ? 0.045 : 0)) * (0.85 + 0.3 * rnd())], i * 4);
      own.set([fly ? 1 : 0, rnd() * 6.28, 0.5 + rnd(), i < usual ? 0 : 0.15 + 0.85 * rnd()], i * 4);
    }
    const quads = new InstancedBufferGeometry();
    quads.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
    quads.setIndex([0, 1, 2, 0, 2, 3]);
    quads.setAttribute('lightAt', new InstancedBufferAttribute(place, 4));
    quads.setAttribute('lightOwn', new InstancedBufferAttribute(own, 4));
    quads.instanceCount = count;
    const at = v4(attribute<'vec4'>('lightAt', 'vec4'));
    const mine = v4(attribute<'vec4'>('lightOwn', 'vec4'));
    const t = f(g.clock);
    const q = v3(vec3(at.x.div(40), mine.y, t.mul(0.045)));
    const stray = v3(vec3(bakedNoise(q), bakedNoise(v3(q.add(vec3(4.1, 0.8, 0)))).mul(0.6), bakedNoise(v3(q.add(vec3(1.7, 3.9, 0))))).mul(mine.x.mul(length(toEye(v3(at.xyz)))).mul(0.17)));
    const home = v3(at.xyz.add(stray));
    const way = v3(normalize(toEye(home).negate()));
    const lights = new MeshBasicNodeMaterial();
    lights.name = 'web-lights';
    // Round a firefly lies a glow, so its square is wider than its disc.
    const room = f(mine.x.mul(at.w.reciprocal().mul(0.55).add(1.6)).add(1));
    lights.positionNode = home.add(vec3(positionGeometry.xy.mul(at.w.mul(room)), 0));
    const r = f(length(v2(varying(v2(positionGeometry.xy.mul(room))))));
    const ends = f(varying(room));
    const glowing = f(varying(mine.x));
    const halo = f(exp(r.div(ends).mul(r.div(ends)).mul(-4.5)).sub(0.011).max(0).mul(0.15).mul(glowing));
    const flat = f(smoothstep(1, mix(float(0.84), 0.66, glowing), r).mul(r.mul(r).mul(0.22).add(0.8)).add(halo));
    // A firefly lights up for two seconds and rests for three; a drop trembles.
    const blink = f(smoothstep(0.1, 0.85, sin(t.mul(mine.z.mul(0.55).add(0.5)).add(mine.y))));
    const tremble = f(sin(t.mul(mine.z.mul(1.9)).add(mine.y.mul(3))).mul(0.32).add(0.68));
    const toLight = f(dot(way, lightDir(g)).max(0).pow(10));
    // Those that hide light up when the web shakes, one after the other, and all others with them.
    const woken = f(smoothstep(mine.w.mul(0.72), mine.w.mul(0.72).add(0.22), g.startled));
    const alight = f(max(blink.mul(mine.w.lessThan(0.01).select(float(1), float(0))), woken.mul(sin(t.mul(mine.z.mul(5).add(6)).add(mine.y)).mul(0.2).add(0.85))));
    // The same light over a wider disc is fainter.
    const fly = v3(c.spark.mul(alight).mul(f(float(0.5).div(at.w.add(0.22))).clamp(0.3, 1.5)).mul(0.62));
    const glow = v3(mix(c.halo, c.heart, 0.4).mul(tremble).mul(toLight.mul(0.95).add(0.05)).mul(mix(float(0.16), 0.62, dawned(g))).mul(g.glitter).mul(g.dew));
    const color: V3 = v3(varying(v3(mix(glow, fly, mine.x).mul(mix(float(0.25), 1, sideOf(way))))));
    lights.colorNode = vec4(color.mul(flat).mul(sparks).mul(presence).mul(exposure), 1);
    lights.mrtNode = mrt({ emissive: vec4(color.mul(flat).mul(presence).mul(0.25), 1) });
    lights.transparent = true;
    lights.depthWrite = false;
    lights.blending = AdditiveBlending;
    lights.fog = false;
    lights.userData.ownNight = true;
    const discs = new Mesh(quads, lights);
    discs.name = 'lights:particles';
    discs.renderOrder = -46;
    discs.frustumCulled = false;
    group.add(discs);

    return {
      object: group,
      reactive: { exposure, sparks },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        quads.dispose();
        lights.dispose();
        releaseMeadow(ctx);
      },
    };
  },
};
