import { describe, expect, it } from 'vitest';
import { NO_EDGES, padHeight, screenLayout, type Screen } from './screenLayout';

const screen = (width: number, height: number, more: Partial<Screen> = {}): Screen => ({ width, height, safe: NO_EDGES, hud: 1, buttons: null, power: false, panel: 0, replay: false, ...more });

describe('the layout of a screen', () => {
  it('is the usual one, at full size, in every window of a computer', () => {
    for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1080], [1024, 768], [3840, 2160], [1280, 1024]] as const) {
      for (const more of [{}, { power: true, panel: 2 }] as const) {
        expect(screenLayout(screen(w, h, more)), `${w}x${h}`).toEqual({ tall: false, low: false, insets: NO_EDGES, scale: 1, pad: null });
      }
      // The controls of a replay do not lie over the lowest rows.
      const { insets, ...rest } = screenLayout(screen(w, h, { replay: true }));
      expect(rest, `${w}x${h}`).toEqual({ tall: false, low: false, scale: 1, pad: null });
      expect(insets, `${w}x${h}`).toEqual({ ...NO_EDGES, bottom: expect.any(Number) as number });
      const floor = (h - insets.bottom) * (0.5 + 10 / (21.2 * 1.1));
      expect(floor, `${w}x${h}`).toBeLessThan(h - 24 - 64);
    }
  });

  it('puts the pieces above the well where the screen is higher than wide', () => {
    for (const [w, h] of [[390, 844], [390, 664], [360, 640], [820, 1180], [1080, 1920], [768, 1024]] as const) expect(screenLayout(screen(w, h)).tall, `${w}x${h}`).toBe(true);
    for (const [w, h] of [[844, 390], [900, 900], [1024, 768]] as const) expect(screenLayout(screen(w, h)).tall, `${w}x${h}`).toBe(false);
  });

  it('writes smaller on a phone, but never too small to read, and as large as the player likes', () => {
    for (const [w, h] of [[844, 390], [667, 375], [568, 320], [390, 844], [320, 568]] as const) {
      const { scale, low, tall } = screenLayout(screen(w, h));
      expect(scale, `${w}x${h}`).toBeGreaterThanOrEqual(0.72);
      expect(scale, `${w}x${h}`).toBeLessThan(1);
      expect(low).toBe(!tall);
      expect(screenLayout(screen(w, h, { hud: 1.5 })).scale).toBeCloseTo(scale * 1.5);
    }
    expect(screenLayout(screen(820, 1180)).scale).toBeGreaterThan(1);
  });

  it('leaves room for the numbers, the notch, the mode, power-ups and buttons', () => {
    const plain = screenLayout(screen(390, 844));
    const notch = screenLayout(screen(390, 844, { safe: { top: 47, right: 0, bottom: 34, left: 0 } }));
    expect(notch.insets.top).toBeCloseTo(plain.insets.top + 47);
    expect(notch.insets.bottom).toBeCloseTo(34);
    expect(screenLayout(screen(390, 844, { panel: 1 })).insets.top).toBeGreaterThan(plain.insets.top + 20);
    expect(screenLayout(screen(390, 844, { panel: 2 })).insets.top).toBeGreaterThan(plain.insets.top + 45);
    // On a narrow phone the writing is small; the buttons at both ends of the numbers are not.
    expect(screenLayout(screen(340, 700)).insets.top).toBeGreaterThanOrEqual(48);
    const power = screenLayout(screen(390, 844, { power: true }));
    expect(power.insets.bottom).toBeGreaterThan(80);
    const both = screenLayout(screen(390, 844, { power: true, buttons: 1 }));
    expect(both.insets.bottom).toBeCloseTo(power.insets.bottom + padHeight(both.pad?.height ?? 0));
    // With everything at once half of the height is still the well's.
    const all = screenLayout(screen(390, 844, { power: true, panel: 2, buttons: 1 }));
    expect(all.insets.top + all.insets.bottom).toBeLessThan(844 * 0.5);
    expect(screenLayout(screen(844, 390, { replay: true })).insets.bottom).toBeGreaterThan(0);
  });

  it('has buttons a thumb can hit, that fit beside each other', () => {
    for (const [w, h] of [[390, 844], [360, 640], [320, 568], [844, 390], [667, 375], [820, 1180], [1180, 820]] as const) {
      for (const buttons of [0.8, 1, 1.4]) {
        const { tall, pad } = screenLayout(screen(w, h, { buttons }));
        expect(pad?.width, `${w}x${h}`).toBeGreaterThanOrEqual(44);
        expect(pad?.height, `${w}x${h}`).toBeGreaterThanOrEqual(44);
        expect((pad?.width ?? 0) * 4, `${w}x${h}`).toBeLessThanOrEqual(tall ? w - 40 : w * 0.7);
      }
    }
  });
});
