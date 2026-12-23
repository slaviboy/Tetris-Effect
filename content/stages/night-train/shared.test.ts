import { describe, expect, it } from 'vitest';
import { DAYLIGHT } from '@prismfall/sdk';
import { HOURS, Palette } from './hours';
import { TIMETABLE, morningOf, storyOf } from './journey';
import { luminanceAsMeant, shownFrom } from './shared';

/** What the host's night leaves of a surface (`daylight.ts` of the engine), as light. */
function graded(l: number, day: number): number {
  const night = l * (DAYLIGHT.floor + (DAYLIGHT.darkShare - DAYLIGHT.floor) * Math.exp(-l / DAYLIGHT.darkScale));
  return night + (l - night) * day;
}
/** What the picture shows of a channel: contrast about middle grey, then the neutral tone curve's toe for a colour whose least channel is `least`. */
function pictured(x: number, least: number, contrast: number): number {
  const c = (v: number): number => (v - 0.18) * contrast + 0.18;
  const [y, low] = [c(x), c(least)];
  return y - (low < 0.08 ? low - 6.25 * low * low : 0.04);
}

describe('a colour as it is written', () => {
  it('comes back out of the host’s night at every hour', () => {
    for (let day = 0; day <= 1; day += 0.1) {
      for (const wanted of [0.002, 0.01, 0.03, 0.08, 0.15, 0.28]) {
        const asked = luminanceAsMeant(wanted, day);
        expect(asked).toBeGreaterThanOrEqual(wanted);
        expect(graded(asked, day) / wanted).toBeCloseTo(1, 1);
      }
    }
  });

  it('never needs a surface so bright that the host would take it for a lamp', () => {
    // The hour of a run and the light it has earned go together; only bright colours by night would be more than the host's night can show.
    const palette = new Palette(HOURS);
    for (let progress = 0; progress <= 1; progress += 0.01) {
      const day = Math.min(1, progress / DAYLIGHT.fullAt);
      palette.set(morningOf(storyOf(progress, TIMETABLE.arrivals)));
      for (const name of ['land', 'haze', 'water', 'middle', 'horizon'] as const) {
        const c = palette.now[name];
        const l = c.x * 0.2126 + c.y * 0.7152 + c.z * 0.0722;
        const asked = (luminanceAsMeant(l, day) / l) * Math.max(c.x, c.y, c.z);
        expect(asked, `${name} at ${progress.toFixed(2)}`).toBeLessThan(DAYLIGHT.lamp[0]);
      }
    }
  });

  it('comes back out of the picture’s grade and tone curve', () => {
    // Dark colours of the night: navy, the land, the tunnel's stone.
    for (const [r, g, b] of [[0.0012, 0.0024, 0.0086], [0.0018, 0.0033, 0.0123], [0.0033, 0.003, 0.0052], [0.01, 0.03, 0.12], [0.03, 0.05, 0.2]] as const) {
      const least = Math.min(r, g, b);
      const asked = [r, g, b].map((v) => shownFrom(v, least, 1.05));
      const low = Math.min(...asked);
      asked.forEach((v, i) => expect(Math.abs(pictured(v, low, 1.05) - [r, g, b][i]!)).toBeLessThan(0.0012));
    }
  });
});
