import { describe, expect, it } from 'vitest';
import { Vector3, Vector4 } from 'three/webgpu';
import type { EnvFrame, EnvironmentContext } from '@prismfall/sdk';
import { DEG } from './basin';
import { joinSprings, leaveSprings, RIPPLES, springsSchema } from './shared';

const world = (reducedMotion = false): EnvironmentContext => ({ ground: {}, quality: { reducedMotion } }) as unknown as EnvironmentContext;
const frame = (time: number, game: { progress?: number; daylight?: number } = {}, dt = 1 / 60): EnvFrame => ({ time, dt, game: { progress: 0, daylight: 0, ...game } }) as unknown as EnvFrame;

describe('the state the layers share', () => {
  it('is one for a world: opened by the first layer, let go by the last', () => {
    const ctx = world();
    const first = joinSprings(ctx);
    let gone = 0;
    first.noise.addEventListener('dispose', () => gone++);
    expect(joinSprings(ctx)).toBe(first);
    leaveSprings(ctx);
    expect(gone).toBe(0);
    leaveSprings(ctx);
    expect(gone).toBe(1);
    const again = joinSprings(ctx);
    expect(again).not.toBe(first);
    leaveSprings(ctx);
    // One leave too many does no harm.
    leaveSprings(ctx);
  });

  it('takes the numbers of the layer that opens it', () => {
    const ctx = world();
    const s = joinSprings(ctx, springsSchema.parse({ wind: { speed: 5 }, basin: { floor: -40 } }));
    const w = s.windAt(-60, -80);
    expect(Math.hypot(w.x, w.z)).toBeCloseTo(5, 6);
    expect(s.basin.height(-60, -80)).toBeLessThan(-38);
    leaveSprings(ctx);
  });

  it('has a wind that parts round the board', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    expect(Math.abs(s.windAt(0, -60).x)).toBeLessThan(1e-9);
    expect(s.windAt(0, -60).z).toBeLessThan(0);
    for (const x of [20, 60, 120]) {
      expect(s.windAt(x, -90).x).toBeGreaterThan(0);
      expect(s.windAt(-x, -90).x).toBeCloseTo(-s.windAt(x, -90).x, 9);
      // It never blows towards the viewer.
      expect(s.windAt(x, -90).z).toBeLessThan(0);
    }
    leaveSprings(ctx);
  });

  it('follows the run from night to day without a jump: light, colours and arrivals', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    const tone = s.colour(springsSchema.parse({}).haze);
    let time = 0;
    // The menus' daylight gives way to the night a run begins in.
    for (let i = 0; i < 900; i++) s.tick(frame((time += 1 / 60)));
    expect(s.u.day.value).toBe(0);
    expect(s.u.arrival.value).toBeLessThan(0.01);
    const [moonBow, moonPale] = [s.u.bow.value, s.u.pale.value];
    const light = new Vector3().copy(s.u.toLight.value);
    let turned = 0;
    let step = 0;
    let colourStep = 0;
    let before = tone.value.clone();
    for (let i = 1; i <= 1000; i++) {
      s.tick(frame((time += 1 / 60), { progress: i / 1000, daylight: i / 1000 }));
      const angle = light.angleTo(s.u.toLight.value) / DEG;
      turned += angle;
      step = Math.max(step, angle);
      light.copy(s.u.toLight.value);
      expect(light.length()).toBeCloseTo(1, 6);
      expect(light.dot(s.u.opposite.value)).toBeCloseTo(-1, 6);
      colourStep = Math.max(colourStep, Math.abs(tone.value.r - before.r), Math.abs(tone.value.b - before.b));
      before = tone.value.clone();
    }
    // The moon hands over to the sun, a few degrees away.
    expect(turned).toBeGreaterThan(5);
    expect(step).toBeLessThan(0.2);
    expect(colourStep).toBeLessThan(0.01);
    expect(s.u.day.value).toBe(1);
    // A moonbow is weaker and paler than a rainbow.
    expect(s.u.bow.value).toBeGreaterThan(moonBow);
    expect(s.u.pale.value).toBeLessThan(moonPale);
    leaveSprings(ctx);
  });

  it('lets arrivals come in over seconds, however suddenly the progress changes', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    let time = 0;
    for (let i = 0; i < 900; i++) s.tick(frame((time += 1 / 60)));
    let before = s.u.arrival.value;
    let most = 0;
    for (let i = 0; i < 1200; i++) {
      s.tick(frame((time += 1 / 60), { progress: 0.8, daylight: 0.5 }));
      most = Math.max(most, s.u.arrival.value - before);
      before = s.u.arrival.value;
    }
    expect(most).toBeLessThan(0.01);
    expect(before).toBeCloseTo(0.8, 2);
    leaveSprings(ctx);
  });

  it('moves on once a frame, whichever layer asks first', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    s.tick(frame(10));
    const arrival = s.u.arrival.value;
    s.tick(frame(10));
    s.tick(frame(10));
    expect(s.u.arrival.value).toBe(arrival);
    expect(s.now).toBe(10);
    leaveSprings(ctx);
  });

  it('keeps the last rings on the water, each with its own time', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    for (let i = 0; i < RIPPLES + 2; i++) {
      s.tick(frame(100 + i));
      s.splash(-50 - i, -70, 0.8);
    }
    const rings = (s.u.ripples as unknown as { array: Vector4[] }).array;
    expect(rings.length).toBe(RIPPLES);
    expect(rings.every((r) => r instanceof Vector4)).toBe(true);
    // The two oldest have given their places to the newest.
    expect(rings.map((r) => r.z).sort((a, b) => a - b)).toEqual(Array.from({ length: RIPPLES }, (_, i) => 102 + i));
    leaveSprings(ctx);
  });

  it('throws each geyser’s water as high as the geyser is tall', () => {
    const ctx = world();
    const s = joinSprings(ctx);
    expect(s.jets.length).toBe(s.basin.vents.length);
    const order = s.basin.vents.map((v, i) => ({ height: v.height, ...s.jets[i]! })).sort((a, b) => a.height - b.height);
    for (let i = 1; i < order.length; i++) {
      expect(order[i]!.speed).toBeGreaterThan(order[i - 1]!.speed);
      expect(order[i]!.air).toBeGreaterThan(order[i - 1]!.air);
    }
    leaveSprings(ctx);
  });
});
