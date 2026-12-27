import { ClampToEdgeWrapping, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NodeMaterial, QuadMesh, RenderTarget, RendererUtils, Vector4, type Renderer, type Texture } from 'three/webgpu';
import { Fn, Loop, abs, cos, exp, float, floor, fract, int, length, mix, rtt, select, sin, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise } from '@game/sdk';
import { f, v2, v3, v4, type Air, type F, type V2, type V4 } from './air';
import told from './fall.json';
import { POOL } from './place';
import { TOUCHES } from './swell';

/**
 * The waves of the pool, worked out: a picture in which every point is a hand's breadth of water that knows how high it stands and
 * how fast it rises, and is pulled by its neighbours. The fall stirs it without end, everything that lands sends a ring over it,
 * rocks and shores throw the rings back. Foam drifts on it. A second picture tells the surface which way the water leans.
 */

/** How fast a ring runs outwards (metres a second), how much the water rubs on itself, and how soon the pool forgets a ring (a second's share). */
export const SPEED = 1.35;
export const RUBS = 0.0034;
const FORGETS = 0.2;
/** Seconds of one step at the most: a longer one, and the waves would grow by themselves. */
export const STEP = 1 / 60;
/** The size of a cell (metres), and the greatest step with which a wave stays a wave: tested, or a finer pool would blow up. */
export const CELL = [POOL.wide / POOL.across, POOL.long / POOL.along] as const;
export const LONGEST_STEP = 1 / (SPEED * Math.hypot(1 / CELL[0], 1 / CELL[1]));

/** Where the fall reaches the water. */
const FOOT = { x: told.foot.x, z: told.foot.z - 0.75, wide: Math.max(1, told.foot.wide * 0.95) } as const;

/** Where a place of the site (metres right, metres ahead) lies in the two pictures. */
export const inPool = (p: V2): V2 => v2(p.sub(vec2(POOL.x, POOL.z)).div(vec2(POOL.wide, POOL.long)));

export interface Waves {
  /** At a place of the pictures: how the water leans to the right and away from the viewer, how hollow it is (one over metres), foam. */
  at(spot: V2): V4;
  /** The same without the edges of its cells, for water close by. */
  smooth(spot: V2): V4;
  /** Goes on by so many seconds. */
  update(dt: number): void;
  dispose(): void;
}

type Sampled = { sample(uv: unknown): { level(l: unknown): unknown }; value: Texture };
type Rendered = { textureNeedsUpdate: boolean; updateBefore(frame: { renderer: Renderer }): unknown; sample(uv: unknown): V4 & { level(l: unknown): V4 }; dispose(): void; name: string };

/** `finer`: 1 as `place.ts` says, 2 with cells twice as wide, for a graphics card with little time. `first`: what else is to be drawn before the water. */
export function makeWaves(air: Air, map: Texture, finer: 1 | 2, first?: (renderer: Renderer) => void): Waves {
  const [across, along] = [POOL.across / finer, POOL.along / finer];
  const [cx, cz] = [POOL.wide / across, POOL.long / along];
  const target = (name: string): RenderTarget => {
    const made = new RenderTarget(across, along, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: false, depthBuffer: false });
    made.texture.name = name;
    return made;
  };
  // Two pictures that take turns: one is read while the other is written.
  let [now, next] = [target('waves a'), target('waves b')];
  const state = texture(now.texture) as unknown as Sampled;
  const u = { dt: uniform(STEP), fresh: uniform(1), touched: uniform(0) };
  const touchAt = Array.from({ length: TOUCHES }, () => new Vector4());
  const touchLong = Array.from({ length: TOUCHES }, () => new Vector4(0, 1, 0, 0));
  const [touches, longs] = [uniformArray(touchAt, 'vec4'), uniformArray(touchLong, 'vec4')];

  const read = (at: V2): V4 => v4(state.sample(at).level(float(0)));
  const [right, away] = [vec2(1 / across, 0), vec2(0, 1 / along)];
  /** What a neighbour says; at the shore and at a rock the water meets itself. */
  const beside = (at: V2, own: V4): V4 => {
    const there = read(at);
    return v4(mix(own, there, there.w));
  };

  const step = Fn(() => {
    const at = v2(uv());
    const here = v4(read(at).toVar());
    const p = v2(at.mul(vec2(POOL.wide, POOL.long)).add(vec2(POOL.x, POOL.z)));
    const dt = f(u.dt);
    const [l, r, d, h] = [beside(v2(at.sub(right)), here), beside(v2(at.add(right)), here), beside(v2(at.sub(away)), here), beside(v2(at.add(away)), here)];
    const bent = f(l.x.add(r.x).sub(here.x.mul(2)).div(cx * cx).add(d.x.add(h.x).sub(here.x.mul(2)).div(cz * cz)));
    // The finest ripples are the first to die.
    const smoothed = f(l.y.add(r.y).sub(here.y.mul(2)).div(cx * cx).add(d.y.add(h.y).sub(here.y.mul(2)).div(cz * cz)));
    const speed = f(here.y.add(bent.mul(SPEED * SPEED).mul(dt)).add(smoothed.mul(RUBS).mul(dt)).toVar());

    // Under the fall the water is never still.
    const from = v2(p.sub(vec2(FOOT.x, FOOT.z)));
    const strikes = f(exp(from.div(vec2(FOOT.wide * 1.25, 0.62)).length().pow(2).negate()));
    const along_ = f(smoothstep(0.3, 1.5, p.y.sub(FOOT.z).abs()).oneMinus().mul(smoothstep(4.5, 6, p.x)).mul(0.06));
    const t = f(air.u.time);
    const stir = f(bakedNoise(v3(vec3(p.x.mul(2.3), p.y.mul(2.3), t.mul(2.6)))).add(bakedNoise(v3(vec3(p.x.mul(4.9).add(5), p.y.mul(4.9), t.mul(4.1)))).mul(0.7)));
    speed.addAssign(stir.mul(strikes.add(along_)).mul(air.u.pour).mul(8.5).mul(dt));

    // Whatever has touched it is there at once as a ring: a crest between two hollows, and with it the speed that carries all of it
    // outwards. A push in the middle would spend itself on the spot.
    const crest = f(float(0).toVar());
    Loop({ start: int(0), end: int(TOUCHES) }, ({ i }) => {
      const touch = v4((touches as unknown as { element(i: unknown): unknown }).element(i));
      const long = v4((longs as unknown as { element(i: unknown): unknown }).element(i));
      const s = f(length(vec2(abs(p.x.sub(touch.x)).sub(long.x).max(0), p.y.sub(touch.y))).sub(touch.z).div(long.y));
      const hill = f(exp(s.mul(s).mul(-0.6)).mul(touch.w).mul(u.touched));
      crest.addAssign(hill.mul(cos(s.mul(2))));
      speed.addAssign(hill.mul(sin(s.mul(2)).mul(2).add(s.mul(1.2).mul(cos(s.mul(2))))).mul(SPEED).div(long.y));
    });

    // It forgets; sooner where it is shallow, and before the edge of the picture, which is no shore.
    const deep = f(v4(texture(map, at).level(float(0))).x);
    const edge = f(smoothstep(0, 0.075, at.y).oneMinus());
    speed.mulAssign(exp(f(float(FORGETS).add(edge.mul(edge).mul(9)).add(smoothstep(0, 0.12, deep).oneMinus().mul(0.8))).mul(dt).negate()));
    const high = f(here.x.add(crest).add(speed.mul(dt)).mul(exp(dt.mul(-0.12))));

    // Foam is carried away from the fall, spreads and goes out.
    const long = f(length(from).max(0.05));
    const drift = v2(from.div(long).mul(exp(long.div(-3.6)).mul(0.95).mul(air.u.pour)).add(vec2(-0.09, -0.13)));
    const carried = f(read(v2(at.sub(drift.mul(dt).div(vec2(POOL.wide, POOL.long))))).z);
    const born = f(strikes.mul(2.6).add(along_.mul(1.2)).mul(air.u.pour).add(speed.abs().sub(0.9).max(0).mul(1.4)));
    const foam = f(carried.mul(exp(dt.mul(-0.25))).add(born.mul(dt).mul(carried.oneMinus().max(0))).min(1));

    const open = f(here.w);
    const going = vec4(high.mul(open), speed.mul(open), foam.mul(open), open);
    // The very first step only learns where the water is.
    return select(u.fresh.greaterThan(0.5), vec4(0, 0, 0, v4(texture(map, at).level(float(0))).y), going);
  })();
  const material = new NodeMaterial();
  material.name = 'waves';
  material.fragmentNode = step;
  const quad = new QuadMesh(material);
  quad.name = 'waves';

  const lean = Fn(() => {
    const at = v2(uv());
    const here = v4(read(at).toVar());
    const [l, r, d, h] = [beside(v2(at.sub(right)), here), beside(v2(at.add(right)), here), beside(v2(at.sub(away)), here), beside(v2(at.add(away)), here)];
    const bent = f(l.x.add(r.x).sub(here.x.mul(2)).div(cx * cx).add(d.x.add(h.x).sub(here.x.mul(2)).div(cz * cz)));
    return vec4(r.x.sub(l.x).div(2 * cx), h.x.sub(d.x).div(2 * cz), bent, here.z);
  })();
  const look = rtt(lean, across, along, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, anisotropy: 8, depthBuffer: false, autoUpdate: false } as object) as unknown as Rendered;
  look.name = 'the lean of the water';

  let wait = 0;
  let last: Renderer | null = null;
  let kept: ReturnType<typeof RendererUtils.saveRendererState> | undefined;
  const draw = look.updateBefore.bind(look);
  look.updateBefore = (frame) => {
    const { renderer } = frame;
    // Another renderer (a headset's) has pictures of its own, and they are empty.
    const fresh = renderer !== last;
    last = renderer;
    if (!fresh && wait <= 0) return undefined;
    // After a pause the pool does not catch up.
    const seconds = Math.min(wait, 3 * STEP);
    wait = 0;
    kept = RendererUtils.resetRendererState(renderer, kept as never);
    first?.(renderer);
    const once = (dt: number, first: boolean): void => {
      u.dt.value = dt;
      u.fresh.value = first ? 1 : 0;
      state.value = now.texture;
      renderer.setRenderTarget(next);
      quad.render(renderer);
      [now, next] = [next, now];
    };
    if (fresh) once(STEP, true);
    const steps = Math.ceil(seconds / STEP - 1e-6);
    for (let k = 0; k < steps; k++) {
      const taken = k === 0 ? air.touches.take() : [];
      u.touched.value = taken.length ? 1 : 0;
      taken.forEach((touch, i) => {
        touchAt[i]!.set(touch.x, touch.z, touch.from, touch.high);
        touchLong[i]!.set(touch.long, touch.crest, 0, 0);
      });
      for (let i = taken.length; i < TOUCHES; i++) {
        touchAt[i]!.set(0, 0, 1, 0);
        touchLong[i]!.set(0, 1, 0, 0);
      }
      once(seconds / steps, false);
    }
    state.value = now.texture;
    RendererUtils.restoreRendererState(renderer, kept);
    look.textureNeedsUpdate = true;
    return draw(frame);
  };

  return {
    at: (spot) => v4(look.sample(spot)),
    smooth: (spot) => {
      // Sixteen points weighed by a soft hill, out of four looks between them.
      const size = vec2(across, along);
      const q = v2(spot.mul(size).sub(0.5));
      const g = v2(fract(q));
      const [g2, g3] = [v2(g.mul(g)), v2(g.mul(g).mul(g))];
      const w0 = v2(g.oneMinus().pow(vec2(3, 3)).div(6));
      const w1 = v2(g3.mul(3).sub(g2.mul(6)).add(4).div(6));
      const w3 = v2(g3.div(6));
      const w2 = v2(vec2(1, 1).sub(w0).sub(w1).sub(w3));
      const [s0, s1] = [v2(w0.add(w1)), v2(w2.add(w3))];
      const corner = v2(floor(q).add(0.5));
      const [a, b] = [v2(corner.sub(1).add(w1.div(s0)).div(size)), v2(corner.add(1).add(w3.div(s1)).div(size))];
      const taken = (x: F, y: F): V4 => v4(look.sample(vec2(x, y)).level(float(0)));
      return v4(
        taken(f(a.x), f(a.y)).mul(s0.x.mul(s0.y))
          .add(taken(f(b.x), f(a.y)).mul(s1.x.mul(s0.y)))
          .add(taken(f(a.x), f(b.y)).mul(s0.x.mul(s1.y)))
          .add(taken(f(b.x), f(b.y)).mul(s1.x.mul(s1.y))),
      );
    },
    update(dt) {
      wait += Math.max(0, dt);
    },
    dispose() {
      look.dispose();
      now.dispose();
      next.dispose();
      material.dispose();
    },
  };
}
