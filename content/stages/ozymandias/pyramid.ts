import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial, type Texture } from 'three/webgpu';
import { abs, exp, float, floor, fract, fwidth, max, mix, mrt, normalGeometry, normalize, positionGeometry, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { PAST_SUN, calm, chance, drawn, f, firstLight, goldLit, inAir, lightOn, releaseSands, remember, sandsOf, seenFrom, sendGust, softened, tick, v2, v3, v4, type F, type Sands, type V2, type V3 } from './air';
import { picture, shapeOf } from './pictures';
import { EYE, FAR_PYRAMID, HIGH, PYRAMID, type Standing } from './place';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light it keeps behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const RAD = Math.PI / 180;
/** The two walls that are seen: which way they face in the model, and which way is right for who looks at them. */
const WALLS = {
  left: { out: [0, -1], right: [-1, 0] },
  right: { out: [-1, 0], right: [0, 1] },
} as const;
type WallName = keyof typeof WALLS;
/** Courses of the casing are so high (metres), its stones so wide, and one comes up to so many metres later than its neighbour. */
const COURSE = { high: 1.12, least: 1.5, more: 1.1, late: 3.4 } as const;
/** So much of the top was covered with gold (metres). */
export const GOLDEN = 7.6;

/** A wall of the casing as it was built: a triangle in small pieces, with how far to the right and how high (metres) each corner is. */
export function casing(name: WallName): BufferGeometry {
  const { out, right } = WALLS[name];
  const [across, up] = [28, 28];
  const [position, normal, spot, index] = [[] as number[], [] as number[], [] as number[], [] as number[]];
  const [c, s] = [Math.cos(PYRAMID.steep * RAD), Math.sin(PYRAMID.steep * RAD)];
  for (let j = 0; j <= up; j++)
    for (let i = 0; i <= across; i++) {
      const [t, a] = [j / up, (i / across) * 2 - 1];
      const reach = PYRAMID.cased * (1 - t);
      position.push(out[0] * reach + right[0] * a * reach, HIGH * t, out[1] * reach + right[1] * a * reach);
      normal.push(out[0] * s, c, out[1] * s);
      spot.push(a * reach, HIGH * t);
      if (i < across && j < up) {
        const o = j * (across + 1) + i;
        index.push(o, o + 1, o + across + 1, o + 1, o + across + 2, o + across + 1);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  g.setIndex(index);
  return g;
}

/** From a pyramid's own metres to those of the place, and which way something faces there. */
function put(o: Standing, p: V3): V3 {
  const [c, s] = [Math.cos(o.turn * RAD) * o.size, Math.sin(o.turn * RAD) * o.size];
  return v3(vec3(p.x.mul(c).add(p.z.mul(s)).add(o.at[0]), p.y.mul(o.size).add(o.foot), p.z.mul(c).sub(p.x.mul(s)).add(o.at[1])));
}
function faces(o: Standing, n: V3): V3 {
  const [c, s] = [Math.cos(o.turn * RAD), Math.sin(o.turn * RAD)];
  return v3(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
}

/** The casing at a place of a wall (`at`: metres to the right of its middle, and up; `size`: how many times larger than built): which stone, and how near its edge. */
function stone(at: V2, size: number): { readonly base: F; readonly own: F; readonly tone: F; readonly seam: F } {
  const y = f(at.y.mul(size).add(sin(at.y.mul(size * 1.9)).mul(0.16)));
  const row = f(floor(y.div(COURSE.high)));
  const wide = f(chance(v2(vec2(row, 5))).mul(COURSE.more).add(COURSE.least));
  const x = f(at.x.mul(size).add(chance(v2(vec2(row, 17))).mul(40)).add(200));
  const column = f(floor(x.div(wide)));
  const own = chance(v2(vec2(column, row)), 1);
  const tone = chance(v2(vec2(column, row)), 2);
  // The seams are finer than a point of the picture: what shows of them is their share of it.
  const seam = (v: F, period: F | number): F => {
    const edge = f(float(0.5).sub(abs(fract(v.div(period)).sub(0.5))).mul(period));
    const point = f(fwidth(v).max(0.01));
    return f(smoothstep(point.mul(0.9).add(0.03), 0, edge).mul(float(0.05).div(point.mul(0.5).add(0.05))));
  };
  return { base: f(row.mul(COURSE.high).div(size)), own, tone, seam: f(max(seam(y, COURSE.high), seam(x, wide).mul(0.7))) };
}

/** What stands today: the core of the pyramid, photographed stone by stone. */
function core(g: Sands, o: Standing, name: WallName, map: Texture, brightness: F, presence: F, least: number): MeshBasicNodeMaterial {
  const wall = WALLS[name];
  const m = new MeshBasicNodeMaterial();
  m.name = `pyramid-${name}`;
  const p = v3(positionGeometry);
  // The rubble at its foot is what fell from the casing: where that stands again, or shines through, it is gone.
  const away = f(p.x.mul(wall.out[0]).add(p.z.mul(wall.out[1])).sub(PYRAMID.half));
  const [c, s] = [Math.cos(PYRAMID.steep * RAD), Math.sin(PYRAMID.steep * RAD)];
  const over = f(max(p.y.mul(c).add(away.mul(s)).sub(0.7), 0).mul(max(smoothstep(g.cased.add(1), g.cased.sub(3), p.y), smoothstep(g.pastTop.add(1), g.pastTop.sub(3), p.y).mul(smoothstep(0, 0.6, g.past)))));
  const own = v3(p.sub(vec3(wall.out[0] * s, c, wall.out[1] * s).mul(over)));
  const place = put(o, own);
  m.positionNode = drawn(place);
  const seen = seenFrom(v3(varying(place)));
  // The scan's own faces, evened: what is rough about the stones lies in the picture already.
  const normal = v3(normalize(varying(faces(o, v3(normalGeometry.add(vec3(wall.out[0] * s, c, wall.out[1] * s).mul(0.7)))))));
  const albedo = v3(v4(texture(map, uv())).rgb.mul(1.12));
  const high = f(varying(own.y));
  const shown = v3(albedo.mul(lightOn(g, { normal, seen, high, open: f(normal.y.mul(0.2).add(0.7)) })));
  m.colorNode = vec4(asShown(v3(inAir(g, shown, seen).mul(brightness).mul(calm(seen.dir, least))), 1.06).mul(presence), 1);
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  return m;
}

/** The casing of white limestone, with its golden tip: what has come back of it, and what shines through for a moment. */
function white(g: Sands, o: Standing, brightness: F, presence: F, least: number): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'casing';
  const place = put(o, v3(positionGeometry));
  // Far away a metre is less than the depth of the picture can tell: the casing is drawn a little nearer, which nobody sees.
  m.positionNode = v3(drawn(place).sub(vec3(...EYE)).mul(0.994).add(vec3(...EYE)));
  const seen = seenFrom(v3(varying(place)));
  const at = v2(uv());
  const plain = v3(normalize(varying(faces(o, v3(normalGeometry)))));
  const { base, own, tone, seam } = stone(at, o.size);
  const golden = f(smoothstep(HIGH - GOLDEN - 0.15, HIGH - GOLDEN + 0.15, at.y));
  // A stone is set when the work has come up to it; they do not come in a row. The tip comes last, in one piece.
  const due = f(mix(base.add(own.mul(COURSE.late)), HIGH + 2.2, golden));
  const set = f(smoothstep(0, 0.7, g.cased.sub(due)));
  const fresh = f(smoothstep(5, 0.4, g.cased.sub(due)).mul(set).mul(g.builds));
  const past = f(smoothstep(0, 2.4, g.pastTop.sub(mix(base.add(own.mul(COURSE.late * 0.8)), HIGH - 5, golden))).mul(g.past));

  // Every stone was polished by hand: they do not mirror the light quite alike.
  const lean = v3(vec3(own.sub(0.5), tone.sub(0.5), fract(own.mul(7.7)).sub(0.5)).mul(0.04));
  const normal = v3(normalize(plain.add(lean)));
  const high = f(at.y);
  const light = lightOn(g, { normal, seen, high, open: f(float(0.86)) });
  const pale = v3(vec3(0.88, 0.835, 0.75).mul(tone.mul(0.09).add(0.95)).mul(seam.mul(0.5).oneMinus()));
  const bounced = v3(normalize(seen.dir.sub(normal.mul(normal.dot(seen.dir).mul(2)))));
  const gloss = f(max(bounced.dot(g.sunward), 0).pow(9).mul(firstLight(g, high)).mul(0.32));
  const moonlit = f(max(bounced.dot(g.moonward), 0).pow(9).mul(0.4));
  let shown = softened(v3(pale.mul(light).mul(0.92).add(g.light.color.sun.mul(gloss)).add(g.light.color.moon.mul(moonlit))), 0.42);
  // White stone in a warm light still looks white.
  shown = v3(mix(shown, vec3(shown.dot(vec3(0.3, 0.55, 0.15))), 0.34));
  const gold = goldLit(g, { normal: v3(normalize(plain.add(lean.mul(1.6)))), seen, high });
  shown = v3(mix(shown, gold.mul(seam.mul(0.4).oneMinus()), golden));

  // What shines through stands in the sun of its own day.
  const old = v3(mix(pale, vec3(1, 0.62, 0.2), golden).mul(vec3(...PAST_SUN)).mul(tone.mul(0.3).add(0.62)));
  // By day it is as bright as what stands there already, and a little warmer.
  const then = v3(mix(old, shown.mul(vec3(1.12, 1.04, 0.92)).add(vec3(0.1, 0.06, 0.02)), smoothstep(0.3, 0.5, g.day)));
  const ghost = f(past.mul(set.oneMinus()).mul(0.8));
  // A course of light runs up, over old stones and new ones.
  const course = f(exp(high.sub(g.wave).div(3.4).pow(2).negate()).mul(g.waveLight));
  const gleam = f(golden.mul(g.tip));
  const cover = f(max(set, ghost).add(course.mul(0.75)).min(1));
  shown = v3(mix(then, shown, set.div(max(set.add(ghost), 0.001)).clamp(0, 1)));
  shown = v3(shown.add(vec3(...PAST_SUN).mul(course.mul(0.85).add(fresh.mul(0.5)))).add(vec3(1, 0.72, 0.32).mul(gleam.mul(1.1))));

  const color = v3(asShown(v3(inAir(g, shown, seen).mul(brightness).mul(calm(seen.dir, least))), 1.06).mul(presence));
  m.colorNode = vec4(color, cover);
  const shines = v3(vec3(1, 0.7, 0.34).mul(gleam.mul(0.8).add(course.mul(0.16)).add(golden.mul(set).mul(firstLight(g, high)).mul(0.1))).mul(presence).mul(cover));
  m.mrtNode = mrt({ emissive: vec4(shines, cover) });
  m.transparent = true;
  m.depthWrite = false;
  m.fog = false;
  m.userData.ownNight = true;
  return m;
}

/** The pyramid of Menkaure, and the one of Khafre behind it: stripped of their casing tonight. Time runs back, and it comes home, course by course. */
export const pyramidLayer: ComponentFactory<Params> = {
  type: 'gizaPyramid',
  version: 1,
  description: 'Two pyramids. Their white casing returns course by course as a run goes on; a clear lets it shine through for a moment, a QUAD up to the golden tip.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
    const [presence, brightness] = [floatUniform(1), floatUniform(p.brightness)];
    const [file, map] = await Promise.all([ctx.assets.loadGLTF('models/pyramid.glb'), picture(ctx, 'pyramid', { color: true, fine: 4 })]);
    const shapes = new Map<string, BufferGeometry>();
    file.scene.traverse((o) => {
      if ((o as Mesh).isMesh) shapes.set(o.name, shapeOf(o as Mesh));
    });
    const group = new Group();
    group.name = 'pyramid';
    const cases = { left: casing('left'), right: casing('right') } as const;
    const materials: MeshBasicNodeMaterial[] = [];
    const add = (shape: BufferGeometry | undefined, m: MeshBasicNodeMaterial, name: string, order: number): void => {
      if (!shape) throw new Error(`models/pyramid.glb has no "${name}"`);
      const mesh = new Mesh(shape, m);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      materials.push(m);
      group.add(mesh);
    };
    // Of the far one only the wall is seen that faces east.
    for (const [o, walls, order] of [[FAR_PYRAMID, ['right'], -12], [PYRAMID, ['left', 'right'], -10]] as const)
      for (const name of walls) {
        add(shapes.get(name), core(g, o, name, map, brightness, presence, p.calm), name, order);
        add(cases[name], white(g, o, brightness, presence, p.calm), `casing-${name}`, order + 1);
      }

    return {
      object: group,
      reactive: {
        brightness,
        tip: {
          get value() {
            return g.tipGain;
          },
          set value(v: number) {
            g.tipGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const share = e.perfectClear ? 1 : Math.min(1, (e.lines + (e.spin ? 1 : 0)) / 4);
        remember(g, share);
        sendGust(g, 0.35 + share * 0.85);
      },
      onCall(call) {
        // The music may let a little of it shine through (`share`: 1 is as much as after a QUAD).
        if (call.action === 'burst') remember(g, typeof call.params.share === 'number' ? Math.min(1, Math.max(0, call.params.share)) : 0.2);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const m of materials) m.dispose();
        for (const s of shapes.values()) s.dispose();
        cases.left.dispose();
        cases.right.dispose();
        map.dispose();
        ctx.assets.release('models/pyramid.glb');
        releaseSands(ctx);
      },
    };
  },
};
