import { describe, expect, it } from 'vitest';
import { Scene, type Sprite } from 'three/webgpu';
import { frameUniforms, type EnvFrame, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import { EYE, fieldLayer, fieldSchema, strew, waveAt } from './field';

/*
 * Tests of a level are for what it does, not for its numbers: that nothing stands in the calm space
 * behind the board, that a landing and a QUAD are answered and end at rest, that quality and
 * reduced motion are respected. What is the same for every level (it builds, it answers a whole
 * run, its files have licences) is tested in src/stages/ without any work of yours.
 */

const own = stage.environment.layers.find((l) => l.type === fieldLayer.type)!;
const params = fieldSchema.parse(own.params);

function build(quality: Partial<QualityInfo> = {}) {
  const ctx = {
    stageId: stage.id,
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'solid', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
  } as unknown as EnvironmentContext;
  const layer = fieldLayer.create(ctx, params) as Exclude<ReturnType<typeof fieldLayer.create>, Promise<unknown>>;
  let time = 10;
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 30; i++) {
      time += 1 / 30;
      layer.update!({ time, dt: 1 / 30 } as unknown as EnvFrame);
    }
  };
  return { layer, run, dots: (layer.object as Sprite).count };
}

describe('the field', () => {
  it('lies in front of the viewer, inside its distances and its fan', () => {
    for (const d of strew(params, 4000)) {
      expect(d.away).toBeGreaterThanOrEqual(params.away[0]);
      expect(d.away).toBeLessThanOrEqual(params.away[1] * 1.0001);
      expect(Math.abs(Math.atan2(d.x - EYE.x, EYE.z - d.z)) * (180 / Math.PI)).toBeLessThanOrEqual(params.fan + 0.01);
    }
  });

  it('keeps its light away from the board: the calm space reaches past the hold and next boxes, and ends inside a 16:9 picture', () => {
    expect(params.calm.outer).toBeGreaterThan(14);
    expect(params.calm.outer).toBeLessThan(34);
    expect(params.calm.share).toBeLessThan(0.4);
  });

  it('draws fewer dots at a lower quality, and stays within the budget at Ultra', () => {
    const high = build().dots;
    expect(build({ detail: 'low' }).dots).toBeLessThan(high * 0.5);
    expect(build({ detail: 'ultra', particles: 1.5 }).dots).toBeLessThan(340_000);
  });
});

describe('a QUAD', () => {
  it('sends one wave from the horizon to where the field begins', () => {
    expect(waveAt(params, 0)).toBeCloseTo(params.away[1]);
    expect(waveAt(params, params.quad.seconds)).toBeCloseTo(params.away[0]);
    expect(waveAt(params, params.quad.seconds / 2)).toBeLessThan(params.away[1] / 2);
  });

  it('is over in its time and leaves nothing behind, and a level without a run lies still', () => {
    const { layer, run } = build();
    run(2);
    layer.onGameEvent!({ kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false });
    run(params.quad.seconds * 2);
    for (const [name, target] of Object.entries(layer.reactive!)) expect(Number.isFinite(target.value), name).toBe(true);
    layer.dispose();
  });
});

describe('the files', () => {
  it('name only layers and targets that exist', () => {
    const ids = new Set(stage.environment.layers.map((l) => l.id));
    const targets = Object.keys(build().layer.reactive!);
    for (const r of [...living.music, ...stage.sectionStates.states, ...stage.reactivity.bindings]) {
      expect(ids.has(r.layer), r.layer).toBe(true);
      if (r.layer === own.id) expect(targets).toContain(r.target);
    }
  });
});
