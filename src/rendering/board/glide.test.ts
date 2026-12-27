import { describe, expect, it } from 'vitest';
import { Engine } from '../../game/core/engine';
import { buildModeRules } from '../../game/modes/modes';
import { Glide } from './glide';

const floating = (): Engine => {
  const engine = new Engine({ rules: buildModeRules('floating', 'drift'), seed: 3 });
  engine.start();
  engine.step();
  return engine;
};
const drawnAt = (engine: Engine, offset: number): number => (engine.active?.y ?? 0) + offset;

describe('the way down of a floating piece', () => {
  it('is drawn without a jump, also where the engine moves the piece to the next row', () => {
    const engine = floating();
    const glide = new Glide();
    let last = drawnAt(engine, glide.update(engine, true, 0));
    const first = engine.active?.y ?? 0;
    for (let frame = 0; frame < 60 * 8; frame++) {
      for (let ms = 0; ms < 16; ms++) engine.step();
      const now = drawnAt(engine, glide.update(engine, true, 0.016));
      expect(now).toBeLessThanOrEqual(last);
      expect(last - now).toBeLessThan(0.02);
      last = now;
    }
    expect(first - (engine.active?.y ?? 0), 'it went down some rows meanwhile').toBeGreaterThan(1);
  });

  it('ends exactly on the ground', () => {
    const engine = floating();
    const glide = new Glide();
    for (let ms = 0; ms < 90_000 && !engine.isGrounded; ms++) engine.step();
    expect(engine.isGrounded).toBe(true);
    let offset = glide.update(engine, true, 0.016);
    for (let i = 0; i < 40; i++) offset = glide.update(engine, true, 0.016);
    expect(offset).toBeCloseTo(0, 3);
  });

  it('comes back up gently when the piece is steered over something', () => {
    const glide = new Glide();
    const active = { type: 'O', rotation: 0, x: 4, y: 10, size: 'normal' } as unknown as Engine['active'];
    const at = (fallProgress: number): Pick<Engine, 'active' | 'companion' | 'fallProgress'> => ({ active, companion: null, fallProgress });
    expect(glide.update(at(0.8), true, 0.016)).toBeCloseTo(-0.8);
    const next = glide.update(at(0), true, 0.016);
    expect(next).toBeGreaterThan(-0.8);
    expect(next).toBeLessThan(-0.5);
    let offset = next;
    for (let i = 0; i < 60; i++) offset = glide.update(at(0), true, 0.016);
    expect(offset).toBeCloseTo(0, 2);
  });

  it('is for floating pieces only', () => {
    const engine = floating();
    for (let ms = 0; ms < 1500; ms++) engine.step();
    expect(engine.fallProgress).toBeGreaterThan(0.3);
    expect(new Glide().update(engine, false, 0.016)).toBe(0);
  });
});
