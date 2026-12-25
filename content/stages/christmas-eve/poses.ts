import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';

/** Santa's arms: how the two joints of each are turned, worked out from where his upper arm and his forearm shall point. */

/** Where the joints of his left arm are in his own space (metres; the right one mirrored): as in scripts/christmas-shape.ts. */
export const SHOULDER = [0.244, 1.415, 0] as const;
export const ELBOW = [0.432, 1.221, 0.01] as const;

export type Way = readonly [number, number, number];
/** Where an arm points: from the shoulder to the elbow and from there to the hand (x outwards, y up, z ahead). */
export interface Arm {
  readonly upper: Way;
  readonly fore: Way;
}
export const REINS: Arm = { upper: [0.24, -0.78, 0.58], fore: [-0.34, 0.08, 0.94] };
/** Waving: the hand goes to and fro with `swing` (-1..1). */
export const waving = (swing: number): Arm => ({ upper: [0.8, 0.42, 0.42], fore: [0.12 + swing * 0.5, 1, 0.22] });
export const between = (a: Arm, b: Arm, t: number): Arm => {
  const mix = (p: Way, q: Way): Way => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  return { upper: mix(a.upper, b.upper), fore: mix(a.fore, b.fore) };
};

const [from, to, turn, turnFore] = [new Vector3(), new Vector3(), new Quaternion(), new Quaternion()];
const [shift, back] = [new Matrix4(), new Matrix4()];

/**
 * The two matrices that bring an arm from how the figure holds it to `pose`. `side`: 1 his left, -1
 * his right. `hand`: where that hand is in the file. Gives where the hand has come to.
 */
export function turnArm(pose: Arm, side: 1 | -1, hand: Way, upper: Matrix4, fore: Matrix4): Vector3 {
  const joint = (p: Way): Vector3 => new Vector3(p[0] * side, p[1], p[2]);
  const [shoulder, elbow, palm] = [joint(SHOULDER), joint(ELBOW), joint(hand)];
  turn.setFromUnitVectors(from.copy(elbow).sub(shoulder).normalize(), to.set(pose.upper[0] * side, pose.upper[1], pose.upper[2]).normalize());
  upper.makeRotationFromQuaternion(turn).premultiply(shift.makeTranslation(shoulder)).multiply(back.makeTranslation(shoulder.clone().negate()));
  const bent = elbow.clone().applyMatrix4(upper);
  turnFore.setFromUnitVectors(from.copy(palm).sub(elbow).normalize(), to.set(pose.fore[0] * side, pose.fore[1], pose.fore[2]).normalize());
  fore.makeRotationFromQuaternion(turnFore).premultiply(shift.makeTranslation(bent)).multiply(back.makeTranslation(elbow.clone().negate()));
  return palm.applyMatrix4(fore);
}
