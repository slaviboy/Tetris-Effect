import { AddEquation, CustomBlending, Group, OneFactor, OneMinusSrcAlphaFactor, type SpriteNodeMaterial } from 'three/webgpu';
import { abs, atan, cos, float, floor, fract, int, length, max, min, mix, mrt, sin, smoothstep, sqrt, step, uv, varying, vec3, vec4 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory, type DotCloud } from '@prismfall/sdk';
import { GRAVITY, HEIGHT, NOTES, RATE, f, fire, releaseVolcano, tick, v3, v4, volcanoOf, type F, type V3, type V4, type Volcano } from './air';
import { VENTS, inWorld } from './place';

const schema = z.object({
  /** Blobs of lava in the air over the three vents, and over the open fissure after a QUAD (at the high setting). */
  count: z.number().int().min(0).max(20_000).default(11_000),
  curtain: z.number().int().min(0).max(20_000).default(7000),
});
type Params = z.infer<typeof schema>;

/** Seconds of light in one picture: how long the streaks are that flying lava draws. */
const SHUTTER = 0.1;
/** How steep the cone falls off round a vent: what comes down lands on it. */
const SLOPE = 0.55;

/** How high the fountains stood at a time of the volcano's own clock: metres for each vent, and how far the fissure was open. */
function stood(g: Volcano, when: F): V4 {
  const k = f(when.mul(RATE).add(NOTES * 1000));
  const i = f(floor(k));
  const at = (n: F): V4 => v4(g.note.element(int(n.sub(floor(n.div(NOTES)).mul(NOTES)).add(0.5))));
  return v4(mix(at(i), at(f(i.add(1))), fract(k)));
}

interface Blob {
  /** Its age in seconds, and which share of its life is over. */
  readonly age: F;
  readonly over: F;
  /** Where it is, and metres a second. */
  readonly at: V3;
  readonly way: V3;
  /** How strong the fountain was that threw it: 1 as usual. */
  readonly power: F;
  readonly lies: F;
}

/** The fountains of lava: every blob flies its own arc from the vent that has thrown it, grows dull as it cools, and lies glowing where it lands. */
export const fountainsLayer: ComponentFactory<Params> = {
  type: 'eruptionFountains',
  version: 1,
  description: 'Fountains of lava over the vents of a new volcano; a QUAD tears the whole fissure open.',
  schema,
  create(ctx, p) {
    const g = volcanoOf(ctx);
    const group = new Group();
    group.name = 'fountains';
    /** Times the height of the fountains, and how many blobs are in them: the music plays with both. */
    const height = floatUniform(1);
    const amount = floatUniform(1);
    const here = floatUniform(1);
    const rnd = seeded(83);
    const feet = VENTS.map((v) => inWorld(v.x, v.y, v.z));

    /** The flight of a blob: from where, thrown how high (metres), with its own four numbers. */
    const flight = (foot: V3, thrown: (when: F) => F, usual: F, own: V4, life: F): Blob => {
      // Each is thrown again when its time is over; what it does then hangs on how strong the fountain is at that moment.
      const turn = f(g.time.div(life).add(own.x));
      const round = f(floor(turn));
      const age = f(fract(turn).mul(life));
      const tall = f(thrown(f(g.time.sub(age))));
      const chance = f(fract(round.mul(0.618).add(own.y)));
      const v0 = f(sqrt(tall.max(0.01).mul(2 * GRAVITY)).mul(mix(float(0.42), 1.04, sqrt(own.w))));
      const turned = f(own.z.mul(Math.PI * 2).add(round.mul(2.4)));
      const wide = f(v0.mul(chance.mul(chance).mul(chance).mul(0.34).add(0.03)));
      const v = v3(vec3(cos(turned).mul(wide).sub(0.5), v0, sin(turned).mul(wide)));
      const reach = f(length(v.xz));
      // Down on the slope it stays: when it gets there, for a cone that falls off to all sides.
      const lands = f(v0.add(reach.mul(SLOPE)).mul(2 / GRAVITY));
      const t = f(min(age, lands));
      const lies = f(step(lands, age));
      const at = v3(foot.add(v.mul(t)).add(vec3(0, t.mul(t).mul(-GRAVITY / 2), 0)));
      const way = v3(vec3(v.x, v.y.sub(t.mul(GRAVITY)), v.z).mul(lies.oneMinus()));
      return { age, over: f(age.div(life)), at, way, power: f(tall.div(usual)), lies };
    };
    /** How hot a blob still is: white-gold as it leaves the vent, orange at the top of its way, dark red where it lies. */
    const heatOf = (b: Blob, more: V4): F => f(mix(float(0.93), 0.66, smoothstep(0.1, 1.5, b.age.mul(more.x.mul(0.7).add(0.65)))).sub(smoothstep(1.4, 4.6, b.age).mul(0.24)).sub(b.lies.mul(0.12)));
    const cloudOf = (count: number, name: string, blob: (own: V4, more: V4, home: V3) => Blob, homes: Float32Array, there: (b: Blob, own: V4, more: V4) => F) => {
      const own = new Float32Array(count * 4);
      const more = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        own.set([rnd(), rnd(), rnd(), rnd()], i * 4);
        more.set([rnd(), rnd(), rnd(), rnd()], i * 4);
      }
      const of = (d: unknown): Blob => {
        const dot = d as { readonly extra: V4; readonly extraB: V4; readonly home: V3 };
        return blob(v4(dot.extra), v4(dot.extraB), v3(dot.home));
      };
      // How far a blob has gone out: known where its light is worked out, and needed for its body.
      let dead: F = float(0);
      let mark: F = float(0);
      const made: DotCloud = dotCloud({
        positions: homes,
        sizes: 1,
        extra: own,
        extraB: more,
        seed: 7,
        bloom: 0.4,
        minPixels: 1.5,
        // Glowing rock is as bright from afar, only smaller: held at the smallest size it keeps its colour.
        dimAtFloor: false,
        maxPixels: 90,
        renderOrder: 7,
        name: `${name}:particles`,
        position: (d) => of(d).at as never,
        stretch: (d) => of(d).way.mul(SHUTTER) as never,
        scale: (d) => {
          const b = of(d);
          const [o, m] = [v4(d.extra), v4(d.extraB)];
          // Many small ones, a few as large as a table. They leave the vent in clots, which the way up tears to pieces.
          const clot = f(mix(float(2.3), 1, smoothstep(0, 0.7, b.age)));
          const size = f(m.y.pow(6).mul(1.15).add(m.y.mul(0.24)).add(0.2).mul(clot).mul(b.power.clamp(0.7, 3).pow(0.35)));
          return size.mul(there(b, o, m)).mul(smoothstep(0, 0.03, b.over)).mul(smoothstep(1, 0.86, b.over)) as never;
        },
        light: (d) => {
          const b = of(d);
          const m = v4(d.extraB);
          const wobble = f(bakedNoise(v3(vec3(b.age.mul(2.2), m.z.mul(17), m.w.mul(11)))).mul(0.06));
          const heat = f(heatOf(b, m).add(wobble).sub(smoothstep(0.5, 0, g.day).mul(0.07)));
          // Where it has come down it lies in fresh lava, and is lava again.
          dead = f(varying(smoothstep(0.66, 0.5, heat).mul(b.lies.oneMinus())));
          mark = f(varying(m.z.mul(6.3)));
          return fire(g, heat).mul(mix(float(0.95), 1.5, smoothstep(0.5, 0, g.day))) as never;
        },
      });
      // By night the blobs add their light to what is behind them; by day they are rock one cannot see through.
      const m = made.object.material as SpriteNodeMaterial;
      const c = v4(m.colorNode);
      const strong = f(c.r.clamp(0, 1));
      // The soft edge of a drop is no dim yellow but red, as an ember is that dies.
      const hot = v3(vec3(c.r, c.g.mul(strong.pow(0.9)), c.b.mul(strong)));
      // In daylight one that has gone out is a ragged clot of dark rock.
      const seen = f(smoothstep(0.3, 0.85, g.day));
      const q = uv().sub(0.5).mul(2);
      const round = f(atan(q.y, q.x));
      const rag = f(sin(round.mul(2).add(mark)).mul(0.17).add(sin(round.mul(3).add(mark.mul(3.1))).mul(0.13)).add(sin(round.mul(5).add(mark.mul(5.7))).mul(0.09)));
      const body = f(smoothstep(0.92, 0.66, length(q).add(rag.add(0.12))).mul(dead).mul(here).mul(seen));
      const left = v3(hot.mul(dead.mul(seen).mul(0.86).oneMinus()));
      const hides = f(max(strong.mul(seen).mul(dead.oneMinus()), body));
      m.colorNode = vec4(left.add(vec3(0.026, 0.019, 0.017).mul(body)), hides);
      m.mrtNode = mrt({ emissive: vec4(left.mul(0.4), hides) });
      m.blending = CustomBlending;
      m.blendEquation = AddEquation;
      m.blendSrc = OneFactor;
      m.blendDst = OneMinusSrcAlphaFactor;
      return made;
    };

    // ---- The three vents
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const homes = new Float32Array(count * 3);
    const share = [0.27, 0.23, 0.5];
    const usual = HEIGHT;
    for (let i = 0; i < count; i++) {
      const r = rnd();
      const k = r < share[0]! ? 0 : r < share[0]! + share[1]! ? 1 : 2;
      const [x, y, z1] = feet[k]!;
      homes.set([x + (rnd() - 0.5) * 3.4, y, z1 + (rnd() - 0.5) * 3.4], i * 3);
    }
    // Which vent a blob belongs to is told by where it starts: they stand far enough apart.
    const nearTo = (home: V3, k: number): F => f(step(abs(home.x.sub(feet[k]![0])).add(abs(home.z.sub(feet[k]![2]))), float(6)));
    const vents = cloudOf(
      count,
      'fountains',
      (own, more, home) => {
        const mine = [0, 1, 2].map((k) => nearTo(home, k));
        const pick = (v: { readonly x: F; readonly y: F; readonly z: F }): F => f(v.x.mul(mine[0]!).add(v.y.mul(mine[1]!)).add(v.z.mul(mine[2]!)));
        const rest = f(mine[0]!.mul(usual[0]!).add(mine[1]!.mul(usual[1]!)).add(mine[2]!.mul(usual[2]!)));
        // Most are back in the vent soon; one in four has the time a high throw takes.
        const life = f(mix(more.z.mul(1.6).add(2.1), more.z.mul(2.4).add(5.8), step(0.74, own.y)));
        return flight(home, (when) => f(pick(stood(g, when) as never).mul(height)), rest, own, life);
      },
      homes,
      (_b, _o, more) => f(step(more.w, amount.mul(0.82))),
    );
    group.add(vents.object);

    // ---- The open fissure: a curtain of fire from the first vent to the last
    const many = scaledCount(p.curtain, ctx.quality.detail, ctx.quality.particles);
    const line = new Float32Array(many * 3);
    for (let i = 0; i < many; i++) {
      const s = rnd() * 1.12 - 0.06;
      const k = s < 0.4 ? 0 : 1;
      const [a, b, t] = k === 0 ? [feet[0]!, feet[1]!, s / 0.4] : [feet[1]!, feet[2]!, (s - 0.4) / 0.6];
      line.set([a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 1.6, a[1] + (b[1] - a[1]) * t - 0.6, a[2] + (b[2] - a[2]) * t + (rnd() - 0.5) * 1.6], i * 3);
    }
    const curtain = cloudOf(
      many,
      'curtain',
      (own, more, home) => {
        // It stands in tongues, higher here and lower there, which wander along the crack.
        const tongue = (when: F): F => f(bakedNoise(v3(vec3(home.z.div(13), when.mul(0.8), home.x.div(13)))).mul(0.75).add(0.72).max(0.15));
        return flight(home, (when) => f(stood(g, when).w.mul(tongue(when)).mul(30)), f(float(16)), own, f(more.z.mul(1.7).add(3.6)));
      },
      line,
      (b) => f(smoothstep(0.02, 0.12, b.power)),
    );
    group.add(curtain.object);

    return {
      object: group,
      reactive: { height, amount, brightness: vents.reactive.brightness },
      update(frame) {
        g.fountainGain = Math.max(0.2, height.value);
        tick(ctx, g, frame);
        curtain.object.visible = g.openAge < 14;
      },
      setPresence(v) {
        here.value = v;
        vents.setPresence(v);
        curtain.setPresence(v);
      },
      dispose() {
        vents.dispose();
        curtain.dispose();
        releaseVolcano(ctx);
      },
    };
  },
};
