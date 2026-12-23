import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { answering, clearPulse, EchoRing, landingFrom, PULSE_SLOTS, pulseLife, pulseLight, PULSES, wallOf, type EchoShape, type Pulse } from './echo';
import { Cave } from './field';
import { rockParams } from './rock';
import { surveyNow } from './scan';
import stage from './stage.json';

/** The echoes: when they arrive, how they fade, and what happens when there are more than fit. */
const layer = stage.environment.layers.find((l) => l.id === 'cave')!;
const p = rockParams(layer.params as unknown as Parameters<typeof rockParams>[0]);
const shape: EchoShape = p.echo;
const pulse = (more: Partial<Pulse> = {}): Pulse => ({ x: 0, y: 0, z: 0, age: 0, strength: 1, reach: 440, linger: 6, back: 0, ...more });
const lightOf = (q: Pulse, distance: number, age: number): number => pulseLight({ ...q, age }, distance, shape);
/** When a place is brightest, and how bright. */
function crest(q: Pulse, distance: number, from = 0, to = 24): { time: number; light: number } {
  let best = { time: 0, light: -1 };
  for (let t = from; t <= to; t += 0.01) {
    const light = lightOf(q, distance, t);
    if (light > best.light) best = { time: t, light };
  }
  return best;
}

describe('a pulse', () => {
  it('reaches near rock first and the far galleries last, at one speed', () => {
    let last = -1;
    for (const distance of [8, 20, 45, 90, 150, 210]) {
      const { time } = crest(pulse(), distance);
      expect(time).toBeCloseTo(distance / shape.speed, 1);
      expect(time).toBeGreaterThan(last);
      last = time;
    }
  });

  it('is dark before it arrives, rises softly, and only fades afterwards', () => {
    const [distance, arrives] = [108, 108 / shape.speed];
    expect(lightOf(pulse(), distance, arrives - 0.5)).toBeLessThan(0.001);
    // From a tenth of its light to nine tenths: a swell, never a flash.
    const top = crest(pulse(), distance).light;
    let [t10, t90] = [0, 0];
    for (let t = arrives - 1; t < arrives + 0.01; t += 0.001) {
      if (!t10 && lightOf(pulse(), distance, t) > 0.1 * top) t10 = t;
      if (!t90 && lightOf(pulse(), distance, t) > 0.9 * top) t90 = t;
    }
    expect(t90 - t10).toBeGreaterThan(0.08);
    let before = Number.POSITIVE_INFINITY;
    for (let t = arrives; t < arrives + 14; t += 0.05) {
      const light = lightOf(pulse(), distance, t);
      expect(light).toBeLessThanOrEqual(before + 1e-9);
      before = light;
    }
    // The afterglow is seen for seconds, much weaker than the crest.
    const later = lightOf(pulse(), distance, arrives + 3);
    expect(later).toBeGreaterThan(0.1 * top);
    expect(later).toBeLessThan(0.5 * top);
  });

  it('comes back from the far walls: later, weaker, and to the player last', () => {
    const q = pulse({ back: p.back });
    const wall = wallOf(q, shape);
    let last = Number.POSITIVE_INFINITY;
    for (const distance of [60, 120, 200]) {
      const out = crest(q, distance);
      const time = (2 * wall - distance) / shape.speed;
      // It lifts the light above what the pulse alone would have left there.
      const extra = lightOf(q, distance, time) - lightOf(pulse(), distance, time);
      expect(extra).toBeCloseTo(p.back, 1);
      expect(extra).toBeLessThan(0.3 * out.light);
      expect(time).toBeGreaterThan(out.time + 2);
      expect(time).toBeLessThan(last);
      last = time;
    }
  });

  it('is not heard beyond its reach, and leaves nothing after its life', () => {
    const q = pulse({ reach: 40, linger: 2 });
    expect(lightOf(q, 41, 41 / shape.speed)).toBe(0);
    for (const r of [pulse(), pulse({ back: 0.3 }), q]) {
      const life = pulseLife(r, shape);
      for (const distance of [5, 30, 120, 300]) expect(lightOf(r, distance, life)).toBeLessThan(0.03);
    }
  });
});

describe('the pulses in the air', () => {
  const tick = 1 / 60;
  const send = (ring: EchoRing, kind: 'great' | 'small' | 'own', x: number, more: Partial<Pulse> = {}): number => ring.send(kind, { x, y: 0, z: 0, strength: 0.6, reach: 60, linger: 2.4, ...more });

  it('are never more than the shader has places for', () => {
    const ring = new EchoRing(shape);
    const rand = seeded(1);
    for (let i = 0; i < 4000; i++) {
      if (rand() < 0.3) send(ring, (['great', 'small', 'own'] as const)[Math.floor(rand() * 3)]!, rand() * 50);
      ring.update(tick);
      expect(ring.alive).toBeLessThanOrEqual(PULSES);
    }
    expect(ring.pulses.length).toBe(PULSES);
  });

  it('give up the oldest of their kind first', () => {
    const ring = new EchoRing(shape);
    for (let i = 0; i < PULSE_SLOTS.great; i++) {
      send(ring, 'great', i + 1, { linger: 20 });
      for (let k = 0; k < 40; k++) ring.update(tick);
    }
    const there = ring.pulses.filter((q) => q.strength > 0).map((q) => q.x).sort();
    expect(there).toEqual([2, 3, 4]);
  });

  it('keep the echo of a QUAD whatever a fast player or the bats send after it', () => {
    const ring = new EchoRing(shape);
    const quad = clearPulse(p.answers, { lines: 4, spin: false, perfectClear: false, combo: -1, backToBack: false });
    ring.send('great', { x: 0, y: 0, z: 0, ...quad });
    for (let i = 0; i < 60 * 4; i++) {
      if (i % 5 === 0) send(ring, 'small', 10);
      if (i % 7 === 0) send(ring, 'own', -30);
      ring.update(tick);
    }
    const q = ring.pulses.find((x) => x.reach === quad.reach)!;
    expect(q.age).toBeCloseTo(4, 1);
    expect(q.strength).toBeCloseTo(quad.strength);
  });

  it('neither flicker nor pile up under a burst of landings', () => {
    const places = [[14, -12, -20], [18, -8, -30], [-15, -11, -18], [30, 0, -26]] as const;
    // Four a second for eight seconds, as the fastest play; and ten, more than anybody plays. One landing alone gives the nearest of these places 2.1.
    for (const [every, most] of [[15, 5], [6, 8]] as const) {
      const ring = new EchoRing(shape);
      const before = places.map(() => 0);
      let brightest = 0;
      for (let i = 0; i < 60 * 12; i++) {
        if (i < 480 && i % every === 0) {
          const n = i / every;
          const from = landingFrom((n * 7) % 10, p.lake, n);
          ring.send('small', { ...from, strength: p.answers.lock.strength, reach: p.answers.lock.reach, linger: p.answers.lock.linger });
        }
        ring.update(tick);
        places.forEach(([x, y, z], k) => {
          const light = ring.lightAt(x, y, z);
          brightest = Math.max(brightest, light);
          // No light is ever cut off: a frame takes away no more than a passing crest does.
          expect(before[k]! - light, `every ${every} frames, frame ${i}, place ${k}`).toBeLessThan(0.1 * Math.max(0.5, before[k]!));
          before[k] = light;
        });
      }
      expect(brightest, `every ${every} frames`).toBeLessThan(most);
      expect(brightest).toBeGreaterThan(0.5);
    }
  });

  it('go out when the world is left', () => {
    const ring = new EchoRing(shape);
    send(ring, 'great', 0);
    ring.clear();
    expect(ring.alive).toBe(0);
    expect(ring.lightAt(1, 1, 1)).toBe(0);
    expect(ring.send('great', { x: 0, y: 0, z: 0, strength: 0, reach: 10, linger: 1 })).toBe(-1);
  });
});

describe('the answers to the player', () => {
  it('a landing is heard low, on its own side of the board, and never from behind it', () => {
    for (let column = 0; column <= 10; column++) {
      const { x, y } = landingFrom(column, p.lake, column);
      expect(Math.abs(x)).toBeGreaterThan(12);
      expect(y).toBeGreaterThan(p.lake);
      expect(y).toBeLessThan(p.lake + 4);
      if (column < 4) expect(x).toBeLessThan(0);
      if (column > 6) expect(x).toBeGreaterThan(0);
    }
    // In the middle they take turns.
    expect(Math.sign(landingFrom(5, p.lake, 0).x)).not.toBe(Math.sign(landingFrom(5, p.lake, 1).x));
  });

  const clear = (lines: number, more: Partial<{ spin: boolean; perfectClear: boolean; combo: number; backToBack: boolean }> = {}): ReturnType<typeof clearPulse> => clearPulse(p.answers, { lines, spin: false, perfectClear: false, combo: -1, backToBack: false, ...more });

  it('a clear is heard further the more lines it has, and a little further for its style', () => {
    let last = { strength: 0, reach: p.answers.lock.reach + p.answers.fall, linger: 0 };
    for (const lines of [1, 2, 3, 4]) {
      const c = clear(lines);
      expect(c.reach).toBeGreaterThan(last.reach);
      expect(c.strength).toBeGreaterThan(last.strength);
      expect(c.linger).toBeGreaterThan(last.linger);
      last = c;
    }
    expect(clear(1, { perfectClear: true })).toEqual(clear(4));
    expect(clear(2, { spin: true }).reach).toBeGreaterThan(clear(2).reach);
    expect(clear(2, { spin: true, backToBack: true, combo: 40 }).reach).toBeLessThan(clear(2).reach * 1.5);
  });

  it('a QUAD lights the whole cavern from near to far, over eight seconds and more, and never at once', () => {
    const cave = Cave.now({ seed: p.seed, lake: p.lake });
    const scan = surveyNow(cave, { count: 4000, seed: 3, side: p.picture.side, down: p.picture.down, up: p.picture.up, calm: p.calm, thin: p.calmShare, deep: p.deepShare, outlines: p.outlines, ridges: p.ridges });
    const quad: Pulse = { ...pulse(), y: -6, ...clear(4), back: p.back };
    const away = Array.from({ length: scan.count }, (_, i) => Math.hypot(scan.place[i * 3]!, cave.real(scan.place[i * 3 + 1]!) + 6, scan.place[i * 3 + 2]!));
    const reached = away.map((d) => d / shape.speed).sort((a, b) => a - b);
    expect(reached[Math.floor(scan.count * 0.02)]).toBeLessThan(1);
    expect(reached[scan.count - 1]).toBeGreaterThan(8);
    // Nearly all of it is within reach.
    expect(away.filter((d) => lightOf(quad, d, d / shape.speed) > 0.5).length / scan.count).toBeGreaterThan(0.95);
    let before = 0;
    let most = 0;
    let steepest = 0;
    for (let t = 0; t < 14; t += 0.1) {
      const crests = away.filter((d) => Math.abs(t - d / shape.speed - 0.08) < 0.17).length;
      expect(crests / scan.count, `share of the rock in the crest at ${t.toFixed(1)} s`).toBeLessThan(0.4);
      const mean = away.reduce((sum, d) => sum + lightOf(quad, d, t), 0) / scan.count;
      steepest = Math.max(steepest, mean - before);
      most = Math.max(most, mean);
      before = mean;
    }
    // The picture as a whole takes its time.
    expect(steepest).toBeLessThan(0.3 * most);
  });

  it('is softened by the comfort settings, and stays enough to see by', () => {
    expect(answering(1, 1)).toBe(1);
    expect(answering(1, 0)).toBeLessThan(0.6);
    expect(answering(0.5, 1)).toBeLessThan(answering(1, 1));
    expect(answering(0, 0)).toBeGreaterThan(0.2);
    expect(answering(9, 9)).toBeLessThanOrEqual(1.2);
  });
});
