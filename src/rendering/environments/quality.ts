import type { QualityInfo } from '../../sdk/types';

/**
 * Whether two sets of quality settings ask for the same world. A world's detail (how many layers,
 * points and copies it has) is fixed when it is built, so other settings mean building it again.
 */
export function sameQuality(a: QualityInfo, b: QualityInfo): boolean {
  return a.detail === b.detail && a.particles === b.particles && a.reflections === b.reflections && a.reducedMotion === b.reducedMotion && a.objects === b.objects;
}
