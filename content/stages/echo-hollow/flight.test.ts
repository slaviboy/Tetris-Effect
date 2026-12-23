import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { batShape, trailed } from './bats';
import { Cave } from './field';
import { huntAt, huntingWay, laneOf, LANES, LEFT, MOUTHS, RIGHT, roomAlong, seen, STREAM, StreamClock, streamAt, type P3 } from './flight';

/** The ways of the bats: through open air, past the board and never before it. */
const cave = Cave.now({ seed: 11, lake: -12.5 });
const air = (x: number, y: number, z: number): number => cave.air(x, y, z);
/** A lane in small steps, with how far along it each lies. */
const steps = (lane: number, n = 400): { at: P3; flown: number }[] => Array.from({ length: n + 1 }, (_, i) => ({ at: streamAt(lane, i / n, { x: 0, y: 0, z: 0 }), flown: (STREAM[lane]!.length * i) / n }));
const every = STREAM.map((_, i) => i);
const name = (lane: number): string => `lane ${lane % LANES} of the ${lane < LANES ? 'left' : 'right'} gallery`;

describe('the stream', () => {
  it('has as many lanes from one gallery as from the other', () => {
    expect(STREAM.length).toBe(2 * LANES);
    expect(MOUTHS[LEFT]!.x).toBeLessThan(-50);
    expect(MOUTHS[RIGHT]!.x).toBeGreaterThan(50);
    for (const lane of every) {
      const mouth = MOUTHS[lane < LANES ? LEFT : RIGHT]!;
      const nearest = Math.min(...steps(lane).map(({ at }) => Math.hypot(at.x - mouth.x, at.y - mouth.y, at.z - mouth.z)));
      // The gallery is some twenty units wide there.
      expect(nearest, name(lane)).toBeLessThan(4);
      // It comes out of the dark, well before it is anywhere near the player.
      expect(STREAM[lane]!.mouth, name(lane)).toBeGreaterThan(80);
      expect(STREAM[lane]!.mouth, name(lane)).toBeLessThan(STREAM[lane]!.length * 0.6);
    }
  });

  it('flies through open air, clear of every column and curtain', () => {
    for (const lane of every) {
      let least = Number.POSITIVE_INFINITY;
      for (const { at, flown } of steps(lane)) if (flown > STREAM[lane]!.mouth && at.z < 26) least = Math.min(least, air(at.x, at.y, at.z));
      expect(least, name(lane)).toBeGreaterThan(2);
    }
  });

  it('goes by beside the board, one side a lane, and never before it', () => {
    for (const lane of every) {
      const sides = new Set<number>();
      for (const { at } of steps(lane)) {
        const { across, depth } = seen(at);
        if (depth < 4 || depth > 80) continue;
        expect(Math.abs(across), name(lane)).toBeGreaterThan(0.345);
        sides.add(Math.sign(across));
      }
      expect(sides.size, name(lane)).toBe(1);
    }
  });

  it('passes the player on both sides, from whichever gallery it comes', () => {
    for (const gallery of [LEFT, RIGHT]) {
      const share = [0, 0];
      for (let b = 0; b < 240; b++) {
        const { at } = steps(gallery * LANES + laneOf(b), 40).filter((s) => s.at.z < 0).pop()!;
        share[at.x < 0 ? 0 : 1]! += 1 / 240;
      }
      expect(Math.min(...share), gallery ? 'right' : 'left').toBeGreaterThan(0.4);
    }
  });

  it('keeps an even speed, whatever the way', () => {
    for (const lane of every) {
      const all = steps(lane, 200);
      const mean = STREAM[lane]!.length / 200;
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1]!.at, all[i]!.at];
        const went = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        expect(went / mean, `${name(lane)} at ${i}`).toBeGreaterThan(0.8);
        expect(went / mean, `${name(lane)} at ${i}`).toBeLessThan(1.2);
      }
    }
  });

  it('spreads any few bats that follow each other over all its lanes', () => {
    const count = Array.from({ length: LANES }, () => 0);
    for (let b = 0; b < 1000; b++) count[laneOf(b)]!++;
    // Four fifths of them pass near by, a few take the long ways round.
    expect((count[0]! + count[1]! + count[2]! + count[3]!) / 1000).toBeGreaterThan(0.88);
    expect(Math.min(...count)).toBeGreaterThan(25);
    for (let b = 0; b < 200; b += 12) expect(new Set(Array.from({ length: 12 }, (_, i) => laneOf(b + i))).size, `from bat ${b}`).toBeGreaterThanOrEqual(4);
  });
});

describe('the clock of the stream', () => {
  const run = (clock: StreamClock, seconds: number, each: () => void = () => undefined): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      clock.update(1 / 60);
      each();
    }
  };

  it('waits for the light to reach the gallery, flies, and is over', () => {
    const clock = new StreamClock(8);
    expect(clock.flying).toBe(false);
    clock.call(1.5, 1);
    expect(clock.waves).toBe(1);
    expect(clock.flying).toBe(false);
    run(clock, 1.4);
    expect(clock.flying).toBe(false);
    run(clock, 0.2);
    expect(clock.flying).toBe(true);
    run(clock, 7.7);
    expect(clock.flying).toBe(true);
    run(clock, 0.4);
    expect(clock.flying).toBe(false);
  });

  it('lets a second call follow on: nothing in the air jumps back to the gallery', () => {
    const clock = new StreamClock(8);
    clock.call(0, 0.7);
    run(clock, 3);
    clock.call(2, 1);
    clock.call(2, 0.4);
    expect(clock.age).toBeGreaterThan(2.9);
    expect(clock.strength).toBe(0.7);
    expect(clock.waves).toBe(1);
    let restarts = 0;
    let last = clock.age;
    run(clock, 6, () => {
      if (clock.age < last) restarts++;
      last = clock.age;
    });
    expect(restarts).toBe(1);
    // One more wave, not two, and as strong as the strongest that asked.
    expect(clock.waves).toBe(2);
    expect(clock.strength).toBe(1);
    run(clock, 12);
    expect(clock.flying).toBe(false);
    clock.call(0, 1);
    expect(clock.waves).toBe(3);
  });
});

describe('a bat on its own', () => {
  const rand = seeded(77);
  const ways = Array.from({ length: 60 }, () => huntingWay(rand, air));

  it('hears the rock before it', () => {
    for (const [i, way] of ways.entries()) expect(roomAlong(way, air), `way ${i}`).toBeGreaterThan(2.4);
  });

  it('comes from the side and leaves to the side, and is never near before the board', () => {
    for (const [i, way] of ways.entries()) {
      const at: P3 = { x: 0, y: 0, z: 0 };
      for (const s of [0, 1]) expect(Math.abs(seen(huntAt(way, s, at)).across), `way ${i} at ${s}`).toBeGreaterThan(0.6);
      for (let s = 0; s <= 1; s += 0.01) {
        const { across, depth } = seen(huntAt(way, s, at));
        if (depth < 95) expect(Math.abs(across), `way ${i} at ${s.toFixed(2)}`).toBeGreaterThan(0.32);
        expect(at.y, `way ${i} at ${s.toFixed(2)}`).toBeGreaterThan(cave.lake + 6);
      }
    }
  });

  it('takes ways of both kinds, from both sides', () => {
    const at: P3 = { x: 0, y: 0, z: 0 };
    const from = ways.map((w) => Math.sign(huntAt(w, 0, at).x));
    const to = ways.map((w) => Math.sign(huntAt(w, 1, at).x));
    const across = ways.filter((_, i) => from[i] !== to[i]).length;
    expect(across).toBeGreaterThan(15);
    expect(across).toBeLessThan(50);
    expect(from.filter((s) => s < 0).length).toBeGreaterThan(15);
    expect(from.filter((s) => s > 0).length).toBeGreaterThan(15);
  });
});

describe('the body of a bat', () => {
  /** A cross: wings along x, a body along z with more of it ahead. */
  const cross = (turned: boolean): { count: number; positions: Float32Array; min: [number, number, number]; max: [number, number, number] } => {
    const points: [number, number, number][] = [];
    for (let i = 0; i <= 20; i++) points.push([-5 + i / 2, 1, 0]);
    for (let i = 0; i <= 10; i++) points.push([0, 0.5 + i / 20, -1 + i * 0.3]);
    const all = points.map(([x, y, z]) => (turned ? [z, y, x] : [x, y, z]) as [number, number, number]);
    const span = (k: number, f: (...v: number[]) => number): number => f(...all.map((q) => q[k]!));
    return { count: all.length, positions: Float32Array.from(all.flat()), min: [span(0, Math.min), span(1, Math.min), span(2, Math.min)], max: [span(0, Math.max), span(1, Math.max), span(2, Math.max)] };
  };

  it('is told in half spans: right, up, ahead, whichever way the file lies', () => {
    const plain = batShape(cross(false), { x: 0, y: 0, z: 1 });
    expect(plain[0]).toBeCloseTo(-1, 5);
    expect(plain[20 * 3]).toBeCloseTo(1, 5);
    expect(plain[2]).toBeCloseTo(-0.1, 5);
    const turned = batShape(cross(true), { x: 1, y: 0, z: 0 });
    for (let i = 0; i < plain.length; i++) expect(turned[i]).toBeCloseTo(plain[i]!, 5);
    // A model that looks the other way is turned round.
    const back = batShape(cross(false), { x: 0, y: 0, z: -1 });
    for (let i = 0; i < plain.length / 3; i++) expect(back[i * 3 + 2]).toBeCloseTo(-plain[i * 3 + 2]!, 5);
  });

  it('leaves light where the tips of its wings have been', () => {
    const shape = batShape(cross(false), null);
    const n = shape.length / 3;
    const out = trailed(shape, 0.4, seeded(3));
    const late = Math.round(n * 0.4);
    for (let i = 0; i < n * 3; i++) if (i < (n - late) * 3) expect(out[i]).toBe(shape[i]);
    const sides = [0, 0];
    for (let i = n - late; i < n; i++) {
      const [side, , along] = [out[i * 3]!, out[i * 3 + 1]!, out[i * 3 + 2]!];
      expect(Math.abs(side)).toBeGreaterThan(0.89);
      expect(Math.abs(side)).toBeLessThanOrEqual(1);
      sides[side < 0 ? 0 : 1]!++;
      // How late it is: from the wing (0) to the end of the trail (1).
      expect(along).toBeLessThanOrEqual(-2);
      expect(along).toBeGreaterThanOrEqual(-3);
    }
    expect(Math.abs(sides[0]! - sides[1]!)).toBeLessThanOrEqual(1);
    // None at all is a bat without a trail, and never less than eight points of body.
    expect([...trailed(shape, 0, seeded(3))]).toEqual([...shape]);
    expect(trailed(shape, 0.9, seeded(3)).filter((v, i) => i % 3 === 2 && v > -1.5).length).toBeGreaterThanOrEqual(8);
  });
});
