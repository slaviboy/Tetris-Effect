import { Group, Mesh, Quaternion, Vector3, type Material } from 'three/webgpu';
import { abs, dot, float, fract, max, min, mix, normalize, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, linear, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { eveOf, f, inAir, moonOut, nearLit, releaseEve, seenFrom, sideOf, tick, v3, type Eve, type F, type V3 } from './air';
import { FLOOR, FLOOR_HIGH, COTTAGE, fromCottage } from './place';
import { dressed, meshesOf } from './models';

const schema = z.object({
  /** How bright the windows are. */
  windows: z.number().min(0).max(6).default(1),
  smoke: z.number().int().min(0).max(200).default(46),
});
type Params = z.infer<typeof schema>;

export const FILE = '/content/shared/creatures/winter-cottage.glb';

/** A window: which side it looks to, from where to where it reaches along the wall and up (metres of the scan), where the wall is, and how bright it is behind it. */
interface Window {
  readonly side: 'yard' | 'gable';
  readonly from: number;
  readonly to: number;
  readonly low: number;
  readonly high: number;
  readonly wall: number;
  readonly light: number;
}
export const WINDOWS: readonly Window[] = [
  { side: 'yard', from: -1.3, to: -0.25, low: 4.25, high: 5.5, wall: 7.3, light: 1 },
  { side: 'yard', from: 0.4, to: 1.5, low: 4.25, high: 5.5, wall: 7.3, light: 1.05 },
  { side: 'yard', from: 4.7, to: 5.8, low: 4.35, high: 5.6, wall: 4.75, light: 0.85 },
  { side: 'yard', from: 7.6, to: 8.65, low: 4.2, high: 5.55, wall: 4.75, light: 0.95 },
  { side: 'yard', from: 8.25, to: 9.2, low: 2.2, high: 3.1, wall: 7.6, light: 0.45 },
  { side: 'gable', from: 1.8, to: 2.85, low: 4.05, high: 5.5, wall: 10.5, light: 1 },
  { side: 'gable', from: -1.25, to: -0.2, low: 4.05, high: 5.5, wall: 10.5, light: 0.95 },
  { side: 'gable', from: 1.25, to: 2.2, low: 7.7, high: 8.95, wall: 10.5, light: 0.55 },
];

const [COS, SIN] = [Math.cos(COTTAGE.yaw), Math.sin(COTTAGE.yaw)];
/** A place and a direction of the world in the house's own space. */
const inHouse = (at: V3): V3 => {
  const q = at.sub(vec3(COTTAGE.x, COTTAGE.foot, COTTAGE.z)).div(COTTAGE.size);
  return v3(vec3(q.x.mul(COS).sub(q.z.mul(SIN)), q.y, q.x.mul(SIN).add(q.z.mul(COS))));
};
const facing = (n: V3): V3 => v3(vec3(n.x.mul(COS).sub(n.z.mul(SIN)), n.y, n.x.mul(SIN).add(n.z.mul(COS))));

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

/** The light behind the panes at a point of the wall: x how much of a pane there is, and its colour. */
function behindPanes(g: Eve, h: V3, n: V3): { readonly pane: F; readonly light: V3; readonly hole: F } {
  let pane: F = float(0);
  let hole: F = float(0);
  let light: V3 = v3(vec3(0));
  WINDOWS.forEach((w, i) => {
    const along = w.side === 'yard' ? h.x : h.z;
    const [off, turn] = w.side === 'yard' ? [h.z, n.z] : [h.x, n.x];
    const u = f(along.sub(w.from).div(w.to - w.from));
    const v = f(h.y.sub(w.low).div(w.high - w.low));
    const near = f(smoothstep(1.1, 0.75, abs(off.sub(w.wall))).mul(smoothstep(0.2, 0.5, turn)));
    const inside = f(smoothstep(0.02, 0.07, u).mul(smoothstep(0.98, 0.93, u)).mul(smoothstep(0.02, 0.06, v)).mul(smoothstep(0.98, 0.94, v)).mul(near));
    // Two casements, each with three panes.
    const post = f(smoothstep(0.035, 0.06, abs(u.sub(0.5))));
    const bar = f(smoothstep(0.035, 0.06, abs(fract(v.mul(3).add(0.5)).sub(0.5))).max(smoothstep(0.17, 0.1, v)).max(smoothstep(0.83, 0.9, v)));
    const here = f(inside.mul(post).mul(bar));
    // A lamp on the table, curtains at the sides, darker under the ceiling.
    const table = f(vec3(u.sub(0.5).mul(1.15), v.sub(0.36), 0).length());
    const curtain = f(smoothstep(0.2, 0.32, u.min(u.oneMinus())));
    const folds = f(sin(u.mul(95)).mul(0.1).add(0.5));
    const glow = f(smoothstep(0.95, 0.05, table).mul(0.95).add(0.38).mul(mix(folds, 1, curtain)));
    const flicker = f(sin(g.time.mul(1.7 + i * 0.31).add(i * 2.1)).mul(0.03).add(1));
    light = v3(light.add(mix(paint('#ffa040'), paint('#ffd890'), glow).mul(glow).mul(here).mul(w.light).mul(flicker)));
    pane = f(pane.add(here));
    hole = f(hole.add(inside));
  });
  return { pane: f(pane.min(1)), light, hole: f(hole.min(1)) };
}

/** The cottage in the snow: a real house in the mountains of Bohemia, scanned in winter with its firewood and its icicles. Somebody is at home. */
export const cottageLayer: ComponentFactory<Params> = {
  type: 'christmasCottage',
  version: 1,
  description: 'A snowed-in cottage, scanned from a real one: warm light behind its windows, smoke over its chimney.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(1);
    /** The light in the windows: the music breathes in it. */
    const warmth = floatUniform(1);
    const presence = floatUniform(1);
    const group = new Group();
    group.name = 'cottage';
    const gltf = await ctx.assets.loadGLTF(FILE);
    const [source] = meshesOf(gltf.scene as never);
    if (!source) throw new Error('winter-cottage.glb has no mesh');
    const material = dressed(source, f(presence), (s) => {
      const h = inHouse(s.at);
      const n = facing(s.normal);
      const grey = f(dot(s.albedo, vec3(0.3, 0.6, 0.1)));
      // What is white in the picture and looks up is snow; walls, wood and stone have been photographed on a dull day.
      // At the edge of the piece of yard that came with the house new snow has fallen over everything.
      const [ex, ez] = [f(abs(h.x.sub(0.2)).sub(8.8)), f(abs(h.z.sub(1.1)).sub(5.5))];
      const edge = f(vec2(max(ex, 0), max(ez, 0)).length().add(min(max(ex, ez), 0)).sub(4));
      const fresh = f(smoothstep(-2.4, -0.5, edge).mul(smoothstep(4.2, 3.2, h.y)));
      const snow = f(max(smoothstep(0.24, 0.5, grey).mul(smoothstep(0.05, 0.35, n.y)), fresh));
      const wood = v3(s.albedo.mul(vec3(1.12, 1, 0.9)).mul(0.92));
      const albedo = v3(mix(wood, v3(mix(s.albedo, vec3(0.86, 0.9, 0.97), max(fresh, 0.6))), snow));
      const w = behindPanes(g, h, n);
      // Under the eaves the sky is hidden; the strip of yard is as open as the snow round it.
      const eaves = f(smoothstep(-0.3, 0.5, n.y).mul(0.55).add(0.45));
      const lamps = f(mix(float(1), 0.6, w.hole));
      const glow = v3(w.light.mul(f(g.lamps.windows)).mul(warmth).mul(2.1 * p.windows));
      const at = seenFrom(s.at);
      const calm = f(mix(float(0.7), 1, sideOf(at.dir)));
      const lit = nearLit(g, { albedo: v3(albedo.mul(w.pane.mul(-0.9).add(1))), normal: v3(normalize(mix(s.normal, vec3(0, 1, 0), fresh.mul(0.85)))), at: s.at, soft: f(snow.mul(0.3)), open: f(mix(eaves, 0.75, fresh)), moonlit: f(smoothstep(3.4, 5.2, h.y).mul(0.92).add(0.08)), lamps, glow });
      // Seen through the falling snow the windows glow a little.
      const seen = f(g.snowing.mul(-0.3).add(1));
      return { color: v3(lit.mul(brightness).mul(calm)), bloom: v3(glow.mul(0.16).mul(seen).mul(calm)) };
    });
    const mesh = new Mesh(source.geometry, material);
    mesh.matrixAutoUpdate = false;
    // The file keeps its corners packed: its own matrix unpacks them.
    mesh.matrix.compose(new Vector3(COTTAGE.x, COTTAGE.foot, COTTAGE.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), COTTAGE.yaw), new Vector3().setScalar(COTTAGE.size)).multiply(source.matrixWorld);
    mesh.name = 'cottage';
    mesh.frustumCulled = false;
    group.add(mesh);

    // ---- Smoke: it stands up in the cold and bends over where the wind begins
    const count = scaledCount(p.smoke, ctx.quality.detail, ctx.quality.particles);
    const rnd = seeded(5);
    const top = fromCottage(-1.1, 12.7, 0.2);
    const positions = new Float32Array(count * 3);
    const extra = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      positions.set(top, i * 3);
      extra.set([(i + rnd() * 0.7) / count, rnd() * 2 - 1, rnd() * 2 - 1, rnd()], i * 4);
    }
    const age = (d: { readonly extra: { readonly x: F } }): F => f(fract(d.extra.x.add(g.time.div(17))));
    const smoke = dotCloud({
      positions,
      sizes: 1,
      extra,
      seed: 3,
      blend: 'normal',
      renderOrder: 6,
      name: 'smoke:particles',
      maxPixels: 160,
      position: (d) => {
        const t = age(d as never);
        const up = f(t.mul(11.5).sub(t.mul(t).mul(3.4)));
        const curl = f(bakedNoise(v3(vec3(t.mul(2.4).add(d.extra.w.mul(3)), g.time.mul(0.06), d.extra.y))));
        const out = f(t.mul(0.9).add(0.12));
        return d.home.add(vec3(t.mul(t).mul(8.5).add(d.extra.y.mul(out)).add(curl.mul(t).mul(1.6)), up, d.extra.z.mul(out).sub(t.mul(t).mul(4)))) as never;
      },
      scale: (d) => {
        const t = age(d as never);
        return f(t.mul(4.4).add(0.75)) as never;
      },
      opacity: (d) => {
        const t = age(d as never);
        return f(smoothstep(0, 0.06, t).mul(t.oneMinus().max(0).pow(1.7)).mul(0.24).mul(presence)) as never;
      },
      light: (d, at) => {
        const t = age(d as never);
        const here = v3(at);
        const from = seenFrom(here);
        // Against the moon it shines; over the chimney it is warm from below.
        const color = v3(c.cloud.mul(1.25).add(c.sky.mul(0.42)).add(c.moon.mul(moonOut(g)).mul(0.42)).add(vec3(1, 0.5, 0.2).mul(smoothstep(0.12, 0, t)).mul(0.12).mul(f(g.lamps.windows))));
        return asShown(inAir(g, color, { seen: f(float(1)), far: from.far, high: f(here.y.sub(FLOOR).add(FLOOR_HIGH)), at: from.from }, from.dir)) as never;
      },
    });
    // It knows the hour already: without this the game's own night would be laid over it once more.
    (smoke.object.material as Material).userData.ownNight = true;
    group.add(smoke.object);

    return {
      object: group,
      reactive: { brightness, warmth },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        material.dispose();
        smoke.dispose();
        ctx.assets.release(FILE);
        releaseEve(ctx);
      },
    };
  },
};
