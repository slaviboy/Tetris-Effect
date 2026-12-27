import { describe, expect, it } from 'vitest';
import { stereoStats } from './testing';
import { renderBlast, renderFlip, renderFrost, renderGrind, renderRumble, renderSlide, renderSquish, renderWobble } from './modeSynth';
import type { StereoSamples } from './impactSynth';

const SR = 48000;

const SOUNDS: Record<string, (seed: number) => StereoSamples> = {
  'light squish': (s) => renderSquish(0, s, SR),
  'heavy squish': (s) => renderSquish(1, s, SR),
  wobble: (s) => renderWobble(s, SR),
  'small blast': (s) => renderBlast(0, s, SR),
  'big blast': (s) => renderBlast(1, s, SR),
  flip: (s) => renderFlip(s, SR),
  rumble: (s) => renderRumble(s, SR),
  grind: (s) => renderGrind(s, SR),
  slide: (s) => renderSlide(s, SR),
  frost: (s) => renderFrost(s, SR),
};

describe('sounds of the special modes', () => {
  it('are clean: no gaps, no clipping, no constant offset, and over in a few seconds', () => {
    for (const [name, render] of Object.entries(SOUNDS)) {
      const out = render(3);
      const s = stereoStats(out);
      expect(s.nan, name).toBe(false);
      expect(s.peak, name).toBeGreaterThan(0.01);
      expect(s.peak, name).toBeLessThanOrEqual(1);
      expect(Math.abs(s.dc), name).toBeLessThan(0.004);
      expect(out.left.length / SR, name).toBeLessThan(4);
    }
  });

  it('begin and end in silence: they do not click', () => {
    for (const [name, render] of Object.entries(SOUNDS)) {
      const { left, right } = render(5);
      const n = left.length;
      const top = stereoStats({ left, right }).peak;
      for (const d of [left, right]) {
        expect(Math.abs(d[0]!), name).toBeLessThan(top * 0.12);
        expect(Math.abs(d[n - 1]!), name).toBeLessThan(top * 0.05);
      }
    }
  });

  it('are the same for a seed and differ between seeds', () => {
    for (const [name, render] of Object.entries(SOUNDS)) {
      const [a, b, c] = [render(1), render(1), render(2)];
      expect(a.left, name).toEqual(b.left);
      expect(c.left, name).not.toEqual(a.left);
    }
  });

  it('a heavy piece sinks into jelly longer than a light one, and a big bomb rolls on longer than a small one', () => {
    expect(renderSquish(1, 1, SR).left.length).toBeGreaterThan(renderSquish(0, 1, SR).left.length);
    expect(renderBlast(1, 1, SR).left.length).toBeGreaterThan(renderBlast(0, 1, SR).left.length);
  });
});
