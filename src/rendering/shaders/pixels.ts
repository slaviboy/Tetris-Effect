import type { Node } from 'three/webgpu';
import { cameraProjectionMatrix, screenSize } from 'three/tsl';

/**
 * How much of the world one pixel covers at `distance` units from the camera (since SDK 1.10): what
 * a point must at least measure not to flicker. Correct for any resolution, field of view and
 * headset.
 */
export function pixelSize(distance: Node<'float'>): Node<'float'> {
  const p11 = (cameraProjectionMatrix as unknown as { element(i: number): Node<'vec4'> }).element(1).y;
  return distance.mul(2).div(p11.mul(screenSize.y)) as unknown as Node<'float'>;
}
