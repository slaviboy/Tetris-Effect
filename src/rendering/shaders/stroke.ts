import type { Node } from 'three/webgpu';

/** A line beside the camera would be thrown across the whole picture: past this slope from the middle of the view (tangent) it is seen as there. Wider than any screen's edge. */
export const WIDEST = 1.6;
/** Nearer than this in front of the camera (world units) counts as this near. */
const NEAREST = 0.05;

/**
 * How a short line in space looks to the camera (since SDK 1.10): across and up, measured in the
 * plane that faces the camera at the line's own distance, which is where a sprite is drawn.
 *
 * What points across the view keeps its length. What points into the picture is seen shortened and
 * running to or from the middle of the view, as rails do; without that part a line that lies on the
 * ground or flies towards the eye would come out too short and level.
 *
 * `at` and `along` are in view space (the camera looks down its negative z). Only methods of the
 * nodes are used, so that the test can run this very formula on numbers.
 */
export function seenAlong(at: Node<'vec3'>, along: Node<'vec3'>): Node<'vec2'> {
  const slope = at.xy.div(at.z.min(-NEAREST)).clamp(-WIDEST, WIDEST);
  return along.xy.sub(slope.mul(along.z)) as unknown as Node<'vec2'>;
}
