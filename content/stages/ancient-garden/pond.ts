import { bakedNoise, clearFrontMotion, floatUniform, stillLake, z, type ComponentFactory } from '@prismfall/sdk';
import { cos, exp, float, length, mix, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { f, gardenOf, inGarden, lampOnPetals, metres, releaseGarden, seenAt, sideOf, sunDir, sunOver, tick, v2, v3, type F, type Garden, type V2 } from './air';
import { petalTile, petalsAt } from './petalTile';
import { EYE, POND, SCALE, fromTree } from './place';

const schema = z.object({
  /** How the water is stirred when nothing happens (the slope of its ripples). */
  stirred: z.number().min(0).max(0.1).default(0.005),
  resolution: z.number().min(0.2).max(1).default(0.66),
  /** Share of its light the pond keeps under the board. */
  calm: z.number().min(0).max(1).default(0.6),
  /** How many petals float on it (0 = none). */
  petals: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

/** Where a landing touches the pond: under the board, so many metres ahead, and how many metres over a column reaches. */
export const TOUCH = { ahead: 9.6, wide: 0.72 } as const;

/** What a ring has left of the petals where it has passed (0..1), and how far it has carried them, at a place of the world. */
function swept(g: Garden, at: V2): { readonly left: F; readonly push: V2 } {
  let left: F = float(1);
  let push: V2 = v2(vec2(0, 0));
  g.rings.values.forEach((_, i) => {
    const ring = g.rings.node.element(i) as unknown as Node<'vec4'>;
    const age = f(g.rings.time.sub(ring.z).max(0));
    const way = v2(at.sub(ring.xy));
    const r = f(length(way).max(0.05));
    const front = f(age.mul(8.5));
    const fade = f(exp(age.mul(-0.62)).mul(ring.w));
    // Behind the front lies open water, which the petals slowly close again.
    const open = f(smoothstep(0, 5, front.sub(r)).mul(smoothstep(21, 7, r)).mul(fade));
    left = f(left.mul(open.mul(-0.92).add(1)));
    const off = f(r.sub(front));
    push = v2(push.add(way.div(r).mul(exp(off.mul(off).mul(-0.11)).mul(fade).mul(1.4))));
  });
  return { left, push };
}

/** The pond: black glass at night, with the tree in it a second time. Rafts of petals drift on it; a landing sends a ring through them. */
export const pondLayer: ComponentFactory<Params> = {
  type: 'gardenPond',
  version: 1,
  description: 'A still pond that mirrors the garden, with rafts of petals that part where a block has landed.',
  schema,
  create(ctx, p) {
    const g = gardenOf(ctx);
    const c = g.light.color;
    const stirred = floatUniform(p.stirred);
    const brightness = floatUniform(1);
    const petals = floatUniform(p.petals);
    const sparkle = floatUniform(0);
    const tile = petalTile(11);
    const foot = fromTree(-1.5, 11.5);
    const pond = stillLake(ctx, {
      y: POND,
      radius: 420,
      middle: [0, EYE.z - 30 * SCALE],
      resolution: p.resolution,
      lift: 2.5,
      stirred: (at) => {
        // A breath of wind goes over it in patches; between them it lies like glass.
        const m = metres(at);
        const patch = smoothstep(-0.05, 0.5, bakedNoise(v3(vec3(m.x.sub(g.time.mul(0.25)).div(11), g.time.mul(0.03), m.z.div(5)))));
        return f(stirred.mul(patch.mul(2.2).add(0.4)).add(clearFrontMotion(at).mul(0.02)).add(g.storm.mul(0.02)));
      },
      below: () => v3(c.water),
      over: (color, q) => {
        const seen = seenAt(q.at);
        const m = v2(seen.at.xz);
        const ring = swept(g, v2(q.at.xz));
        // Slow water carries the petals to the left and winds them into bands.
        const drift = v2(vec2(g.time.mul(0.035), g.time.mul(-0.012)));
        const flow = v2(m.add(drift).sub(ring.push.div(SCALE)));
        const w1 = f(bakedNoise(v3(vec3(flow.x.div(7), 1.7, flow.y.div(7)))));
        const w2 = f(bakedNoise(v3(vec3(flow.x.div(7).add(5.2), 4.1, flow.y.div(7).add(1.3)))));
        const bent = v2(flow.add(vec2(w1, w2).mul(2.6)));
        const band = f(bakedNoise(v3(vec3(bent.x.div(6.5), 8.8, bent.y.div(2.1)))).mul(0.8).add(bakedNoise(v3(vec3(bent.x.div(1.9), 2.4, bent.y.div(0.8)))).mul(0.34)));
        // Most of them lie under the tree and along its shore.
        const near = f(exp(length(m.sub(vec2(foot.x, -foot.ahead))).div(13).pow(2).negate()));
        const raft = f(smoothstep(0.14, 0.62, band.add(near.mul(0.3))).mul(0.9).add(near.mul(0.1)).add(0.012));
        const share = f(raft.mul(petals).mul(ring.left).clamp(0, 0.95));
        // They turn a little with the water that carries them.
        const turn = f(w1.mul(0.25));
        const spot = v2(vec2(bent.x.mul(cos(turn)).sub(bent.y.mul(sin(turn))), bent.x.mul(sin(turn)).add(bent.y.mul(cos(turn)))));
        const lying = petalsAt(tile, spot, share, seen.far);
        const sun = v3(c.sun.mul(sunOver(g)).mul(f(sunDir(g).y.max(0.05)).mul(0.8).add(0.15)));
        const light = v3(c.sky.mul(0.95).add(sun).add(lampOnPetals(g, seen.at, 1.1).mul(0.6)).add(c.moon.mul(0.6)));
        const petal = v3(vec3(0.76, 0.36, 0.48).mul(lying.y).mul(light));
        // Rings catch the light on their slopes.
        const glint = f(q.slope.y.abs().add(q.slope.x.abs()).mul(sparkle.mul(2).add(0.6)));
        const water = v3(color.mul(glint.add(1)));
        const air = inGarden(g, v3(mix(water, petal, lying.x.mul(0.96))), seen);
        return v3(air.mul(brightness).mul(mix(float(p.calm), 1, sideOf(q.dir))));
      },
    });
    return {
      object: pond.object,
      reactive: { stirred, brightness, petals, sparkle },
      update(frame) {
        tick(ctx, g, frame);
        pond.update(Math.min(frame.dt, 0.1));
      },
      onGameEvent(e) {
        if (e.kind !== 'lock' && e.kind !== 'hardDrop') return;
        if (e.kind === 'lock' && g.reduced) return;
        const x = ((e.column ?? 4.5) - 4.5) * TOUCH.wide * SCALE;
        const strength = e.kind === 'hardDrop' ? 1 : 0.55;
        for (const rings of [pond.rings, g.rings]) rings.send(x, EYE.z - TOUCH.ahead * SCALE, strength);
      },
      setPresence: pond.setPresence,
      dispose() {
        pond.dispose();
        tile.dispose();
        releaseGarden(ctx);
      },
    };
  },
};
