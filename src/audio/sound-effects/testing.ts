import type { StereoSamples } from './impactSynth';

/** Measures of a rendered sound, for tests. */
export function stereoStats(s: Pick<StereoSamples, 'left' | 'right'>): { readonly peak: number; readonly rms: number; readonly dc: number; readonly nan: boolean } {
  let [peak, sum, dc, nan] = [0, 0, 0, false];
  for (const d of [s.left, s.right]) {
    for (const v of d) {
      if (!Number.isFinite(v)) nan = true;
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
      dc += v;
    }
  }
  const n = s.left.length + s.right.length;
  return { peak, rms: Math.sqrt(sum / n), dc: dc / n, nan };
}
