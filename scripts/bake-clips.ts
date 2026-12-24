/**
 * Gives an animal the clips its author left out: a walk for one that only stands, and for one that only
 * walks something to do when it halts. The model, its skeleton and its own clips stay as they were made;
 * a sculpt that has no skeleton is given one first (`skeleton.ts`).
 *
 *   node scripts/bake-clips.ts triceratops|maiasaura|argentinosaurus|sauropelta|water-buffalo|white-ibis|stork
 *
 * Run it after `fetch-sketchfab.ts` has written the model anew; clips of the same names are replaced.
 *
 * How a walk is made: the four feet are placed first, each on the ground for `duty` of the stride and
 * carried back exactly as fast as the animal goes, so that nothing slides under a walker that moves at
 * `stride` units a stride. They follow each other as in every heavy animal: left hind, left fore, right
 * hind, right fore, a quarter of a stride apart. The body rides on them: hips and shoulders rise over
 * the leg that carries them, sway to its side and roll with it, a quarter of a stride apart as well.
 * Two-bone legs reach from there to the feet, the shoulder blades glide, the head keeps still and nods,
 * the tail swings.
 *
 * How a halt is made: the animal stands in a pose with all its feet down (at rest, or a moment of its
 * own walk). Its neck bends along its whole length, down to the ferns or up to the sky, and comes back
 * to where it began, so that the clip fits a halt of the same length; a grazing head tugs. The tail
 * swings, and the belly rises and falls with its breath.
 *
 * A clip that walks about by itself and does not quite come back to where it began can be closed: the
 * bird takes the step that is missing.
 */
import { join, resolve } from 'node:path';
import { NodeIO, type Accessor, type Node as GltfNode } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import sharp from 'sharp';
import { giveSkeleton, type SkeletonPlan } from './skeleton.ts';

// ---- What is made for whom ----
interface LegRig {
  /** When in the stride the foot comes down (0..1). */
  readonly phase: number;
  /** The bone from the spine to the joint of the leg (hip, shoulder blade), the two of the leg, the foot. */
  readonly link: string;
  readonly upper: string;
  readonly lower: string;
  readonly foot: string;
  /** A flat foot: where along the body its toes end (z); it rolls over them. */
  readonly toes?: number;
  /** A foot that stands on its toes, with the heel in the air: the bone of the toes. They stay flat while the foot tips over them. */
  readonly toe?: string;
  readonly fore: boolean;
}
/** The bones of the neck and the head, from the body out; those of the tail likewise. */
interface Ends {
  readonly neck: readonly string[];
  readonly tail: readonly string[];
  /** A tail that hangs down swings to the sides like a rope; the others sweep over the ground behind them. */
  readonly tailHangs?: boolean;
}
interface Walk extends Ends {
  readonly clip: string;
  /** Ground covered in a stride (units of the model), and the share of it a foot stays down. */
  readonly stride: number;
  readonly duty: number;
  /** The same for the fore feet, when their legs are too short to stay down as long. */
  readonly dutyFore?: number;
  /** Seconds a stride takes at the clip's own pace. */
  readonly seconds: number;
  readonly hips: string;
  /** The bone of the back that carries the shoulders. */
  readonly chest: string;
  readonly legs: readonly LegRig[];
  /** How deep it sinks into its walk, how far it rises and sways in it (units); how high the feet are lifted. */
  readonly sink: number;
  readonly rise: number;
  readonly sway: number;
  readonly lift: { readonly hind: number; readonly fore: number };
  /** How far the neck is bent while it walks (degrees; negative: up), for a sculpt that stands with its head on the ground. */
  readonly carry?: number;
}
/** A value over a clip: (share of the clip, value). */
type Course = readonly (readonly [number, number])[];
interface Halt extends Ends {
  readonly clip: string;
  readonly seconds: number;
  /** The moment of one of its own clips (seconds) in whose pose it stands; the pose at rest, if not said. */
  readonly pose?: { readonly clip: string; readonly at: number };
  /** How far the neck is bent down in all (degrees; negative: up), and to the left. */
  readonly bend: Course;
  readonly turn: Course;
  /** How much further than its neck the head itself is bent (share). */
  readonly head: number;
  /** Small pulls at what it eats, while the neck is down: degrees, and seconds between two. */
  readonly tug?: { readonly degrees: number; readonly every: number };
  /** Degrees the end of the tail swings to either side, and seconds a swing takes. */
  readonly swing: { readonly degrees: number; readonly seconds: number };
  /** The bone of the belly, how far it sinks with a breath (units), and seconds between two. */
  readonly breath: { readonly bone: string; readonly by: number; readonly every: number };
  /** Ears that flick forward against the flies, one after the other: degrees, and the moments (share of the clip). */
  readonly ears?: { readonly bones: readonly string[]; readonly degrees: number; readonly at: readonly number[] };
}

/** The last seconds a clip lacks: from its last moment back to its first. */
interface Closing {
  readonly clip: string;
  readonly seconds: number;
}

/** A new coat: what was painted in one colour gets another, and the shades between two of them lie between the new ones. */
type Palette = readonly (readonly [from: string, to: string])[];

const by = (degrees: number, course: Course): Course => course.map(([at, v]) => [at, v * degrees]);
/** Down to eat, up once to look, down again, and up before it goes on. */
const EAT: { readonly bend: Course; readonly turn: Course } = {
  bend: [[0, 0], [0.2, 1], [0.44, 0.92], [0.53, 0.5], [0.62, 0.62], [0.72, 1], [0.84, 0.96], [1, 0]],
  turn: [[0, 0], [0.22, 0.35], [0.4, -0.5], [0.56, 1], [0.72, -0.2], [0.86, 0.2], [1, 0]],
};
/** The head goes up, and stays there a while. */
const SKY: { readonly bend: Course; readonly turn: Course } = {
  bend: [[0, 0], [0.2, -1], [0.72, -0.9], [1, 0]],
  turn: [[0, 0], [0.25, 0.4], [0.6, 1], [1, 0]],
};

/** All face +z; the left is +x. */
const TRICERATOPS_SKELETON: SkeletonPlan = {
  turn: 180,
  // Three units tall at the back, eight long.
  scale: 0.032,
  joints: [
    { name: 'hips', at: [0, 66, -32], flesh: [[[0, 62, -44], [0, 66, -18], 28]] },
    { name: 'spine', parent: 'hips', at: [0, 68, -10], flesh: [[[0, 64, -14], [0, 64, 16], 30]] },
    { name: 'belly', parent: 'spine', at: [0, 45, 0], flesh: [[[0, 38, -14], [0, 38, 16], 18]] },
    { name: 'chest', parent: 'spine', at: [0, 62, 20], flesh: [[[0, 62, 22], [0, 56, 40], 26]] },
    { name: 'neck1', parent: 'chest', at: [0, 55, 45], flesh: [[[0, 55, 46], [0, 54, 54], 22]] },
    { name: 'neck2', parent: 'neck1', at: [0, 54, 56], flesh: [[[0, 54, 56], [0, 53, 64], 19]] },
    {
      name: 'head',
      parent: 'neck2',
      at: [0, 54, 67],
      flesh: [
        [[0, 52, 72], [0, 42, 100], 13],
        [[0, 38, 76], [0, 29, 98], 7],
        [[12, 50, 72], [19, 45, 70], 6],
        // The frill, a fan over the neck.
        [[0, 68, 70], [0, 93, 66], 8],
        [[12, 66, 69], [20, 87, 63], 8],
        [[16, 60, 68], [28, 66, 59], 8],
      ],
    },
    // Carries nothing: it says where the mouth is.
    { name: 'muzzle', parent: 'head', at: [0, 33, 104], flesh: [] },
    { name: 'tail1', parent: 'hips', at: [0, 58, -48], flesh: [[[0, 58, -49], [0, 52, -62], 18]] },
    { name: 'tail2', parent: 'tail1', at: [0, 52, -63], flesh: [[[0, 52, -64], [0, 44, -78], 14]] },
    { name: 'tail3', parent: 'tail2', at: [0, 44, -79], flesh: [[[0, 44, -80], [0, 37, -94], 10]] },
    { name: 'tail4', parent: 'tail3', at: [0, 37, -95], flesh: [[[0, 37, -96], [0, 32, -109], 7]] },
    { name: 'tail5', parent: 'tail4', at: [0, 32, -110], flesh: [[[0, 32, -111], [0, 35, -130], 5]] },
    { name: 'thighL', parent: 'hips', at: [24, 58, -34], flesh: [[[24, 58, -34], [30, 33, -27], 13]] },
    { name: 'shinL', parent: 'thighL', at: [30, 33, -27], flesh: [[[30, 33, -27], [31, 11, -36], 9]] },
    { name: 'footL', parent: 'shinL', at: [31, 9, -36], flesh: [[[31, 4, -38], [31, 3, -22], 8]] },
    // It turns about the spine, and carries the shoulder forward and back.
    { name: 'bladeL', parent: 'chest', at: [4, 72, 38], flesh: [[[16, 72, 22], [24, 50, 38], 12]] },
    { name: 'armL', parent: 'bladeL', at: [25, 47, 40], flesh: [[[25, 47, 40], [27, 28, 31], 11]] },
    { name: 'forearmL', parent: 'armL', at: [27, 28, 31], flesh: [[[27, 28, 31], [27, 10, 40], 8]] },
    { name: 'handL', parent: 'forearmL', at: [27, 8, 41], flesh: [[[27, 4, 39], [27, 3, 51], 8]] },
  ],
};
const TRICERATOPS = {
  neck: ['neck1', 'neck2', 'head'],
  tail: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'],
  breath: { bone: 'belly', by: 0.05, every: 4 },
};
const MAIASAURA = {
  neck: ['spine.006_018', 'neck.001_019', 'neck.002_020', 'neck.003_021', 'neck.004_022', 'head_023'],
  tail: ['tail.001_02', 'tail.002_03', 'tail.003_04', 'tail.004_05', 'tail.005_06', 'tail.006_07', 'tail.007_08', 'tail.008_09', 'tail.009_010', 'tail.010_011', 'tail.011_012', 'tail.012_013'],
  breath: { bone: 'abdomen_052', by: 0.03, every: 4 },
};
const ARGENTINOSAURUS = {
  pose: { clip: 'Armature|ArmatureAction', at: 1.8 },
  neck: ['Bone.002_03', 'Bone.003_04', 'Bone.004_05', 'Bone.005_06', 'Bone.006_07', 'Bone.007_08', 'Bone.008_09', 'Bone.009_010', 'Bone.010_011', 'Bone.011_012'],
  tail: ['Bone.014_030', 'Bone.015_031', 'Bone.016_032', 'Bone.017_033', 'Bone.018_034', 'Bone.019_035', 'Bone.020_036', 'Bone.021_037'],
  swing: { degrees: 13, seconds: 7 },
  breath: { bone: 'Bone.023_022', by: 0.06, every: 7 },
};
const SAUROPELTA = {
  pose: { clip: 'Armature|ArmatureAction', at: 0 },
  neck: ['Bone.004_05', 'Bone.005_06', 'Bone.006_07'],
  tail: ['Bone.008_024', 'Bone.009_025', 'Bone.010_026', 'Bone.011_027', 'Bone.012_028', 'Bone.013_029', 'Bone.014_00'],
  swing: { degrees: 12, seconds: 6 },
  breath: { bone: 'Bone.015_021', by: 0.05, every: 4 },
};
/** A sculpt that grazes. In its own units (metres, more or less) once it stands on the ground. */
const BUFFALO_SKELETON: SkeletonPlan = {
  turn: 0,
  scale: 1,
  joints: [
    { name: 'hips', at: [0, 1.06, -0.62], flesh: [[[0, 1.0, -0.82], [0, 0.98, -0.52], 0.28]] },
    { name: 'spine', parent: 'hips', at: [0, 1.06, -0.36], flesh: [[[0, 0.9, -0.38], [0, 0.9, 0.02], 0.36]] },
    { name: 'belly', parent: 'spine', at: [0, 0.72, -0.18], flesh: [[[0, 0.62, -0.36], [0, 0.62, 0.0], 0.18]] },
    { name: 'chest', parent: 'spine', at: [0, 1.02, 0.1], flesh: [[[0, 0.96, 0.1], [0, 0.9, 0.34], 0.32]] },
    { name: 'neck1', parent: 'chest', at: [0, 0.94, 0.4], flesh: [[[0, 0.86, 0.45], [0, 0.82, 0.52], 0.27]] },
    { name: 'neck2', parent: 'neck1', at: [0, 0.83, 0.54], flesh: [[[0, 0.77, 0.56], [0, 0.72, 0.62], 0.22]] },
    { name: 'neck3', parent: 'neck2', at: [0, 0.71, 0.66], flesh: [[[0, 0.66, 0.67], [0, 0.59, 0.74], 0.18]] },
    {
      name: 'head',
      parent: 'neck3',
      at: [0, 0.55, 0.8],
      flesh: [
        [[0, 0.46, 0.85], [0, 0.1, 0.9], 0.13],
        // The horns, out and up.
        [[0.16, 0.52, 0.89], [0.44, 0.51, 0.91], 0.06],
        [[0.46, 0.53, 0.92], [0.46, 0.68, 0.96], 0.05],
        [[0.45, 0.69, 0.96], [0.35, 0.7, 0.98], 0.03],
      ],
    },
    { name: 'earL', parent: 'head', at: [0.17, 0.45, 0.81], flesh: [[[0.21, 0.43, 0.79], [0.33, 0.42, 0.77], 0.05]] },
    // Carries nothing: it says where the mouth is.
    { name: 'muzzle', parent: 'head', at: [0, 0.03, 0.92], flesh: [] },
    { name: 'tail1', parent: 'hips', at: [0, 1.2, -0.9], flesh: [[[0, 1.19, -0.915], [0, 1.08, -0.955], 0.03]] },
    { name: 'tail2', parent: 'tail1', at: [0, 1.06, -0.958], flesh: [[[0, 1.05, -0.958], [0, 0.88, -0.962], 0.025]] },
    { name: 'tail3', parent: 'tail2', at: [0, 0.87, -0.962], flesh: [[[0, 0.86, -0.962], [0, 0.7, -0.962], 0.025]] },
    { name: 'tail4', parent: 'tail3', at: [0, 0.69, -0.962], flesh: [[[0, 0.68, -0.965], [0, 0.44, -0.97], 0.03]] },
    { name: 'thighL', parent: 'hips', at: [0.13, 1.05, -0.72], flesh: [[[0.17, 1.02, -0.74], [0.21, 0.76, -0.6], 0.17]] },
    { name: 'shinL', parent: 'thighL', at: [0.21, 0.73, -0.57], flesh: [[[0.21, 0.7, -0.62], [0.18, 0.5, -0.79], 0.1]] },
    { name: 'footL', parent: 'shinL', at: [0.18, 0.46, -0.82], flesh: [[[0.18, 0.42, -0.8], [0.19, 0.15, -0.75], 0.07]] },
    { name: 'toeL', parent: 'footL', at: [0.195, 0.11, -0.745], flesh: [[[0.2, 0.08, -0.72], [0.2, 0.03, -0.66], 0.07]] },
    // It turns about the spine, and carries the shoulder forward and back.
    { name: 'bladeL', parent: 'chest', at: [0.04, 1.18, 0.22], flesh: [[[0.17, 1.02, 0.2], [0.2, 0.82, 0.34], 0.12]] },
    { name: 'armL', parent: 'bladeL', at: [0.2, 0.78, 0.37], flesh: [[[0.2, 0.76, 0.34], [0.21, 0.62, 0.26], 0.12]] },
    { name: 'forearmL', parent: 'armL', at: [0.21, 0.57, 0.24], flesh: [[[0.2, 0.52, 0.27], [0.18, 0.34, 0.3], 0.08]] },
    { name: 'handL', parent: 'forearmL', at: [0.18, 0.3, 0.3], flesh: [[[0.18, 0.28, 0.3], [0.18, 0.13, 0.295], 0.065]] },
    { name: 'fingerL', parent: 'handL', at: [0.18, 0.1, 0.295], flesh: [[[0.18, 0.07, 0.31], [0.18, 0.03, 0.35], 0.07]] },
  ],
};
const BUFFALO = {
  neck: ['neck1', 'neck2', 'neck3', 'head'],
  tail: ['tail1', 'tail2', 'tail3', 'tail4'],
  tailHangs: true,
  breath: { bone: 'belly', by: 0.03, every: 4 },
};
/** How it carries its head when it does not eat. */
const BUFFALO_CARRY = -58;
const MODELS: Readonly<Record<string, { readonly skeleton?: SkeletonPlan; readonly coat?: Palette; readonly walk?: Walk; readonly halts: readonly Halt[]; readonly close?: Closing }>> = {
  triceratops: {
    skeleton: TRICERATOPS_SKELETON,
    walk: {
      ...TRICERATOPS,
      clip: 'Walk',
      stride: 2.1,
      duty: 0.68,
      seconds: 1.7,
      hips: 'hips',
      chest: 'chest',
      legs: [
        { phase: 0, link: 'hips', upper: 'thighL', lower: 'shinL', foot: 'footL', toes: -0.58, fore: false },
        { phase: 0.25, link: 'bladeL', upper: 'armL', lower: 'forearmL', foot: 'handL', toes: 1.76, fore: true },
        { phase: 0.5, link: 'hips', upper: 'thighR', lower: 'shinR', foot: 'footR', toes: -0.58, fore: false },
        { phase: 0.75, link: 'bladeR', upper: 'armR', lower: 'forearmR', foot: 'handR', toes: 1.76, fore: true },
      ],
      sink: 0.1,
      rise: 0.03,
      sway: 0.05,
      lift: { hind: 0.26, fore: 0.3 },
    },
    halts: [
      { ...TRICERATOPS, clip: 'Graze', seconds: 12, bend: by(34, EAT.bend), turn: by(11, EAT.turn), head: 0.25, tug: { degrees: 3, every: 1.5 }, swing: { degrees: 10, seconds: 4 } },
      { ...TRICERATOPS, clip: 'LookUp', seconds: 8, bend: by(11, SKY.bend), turn: by(9, SKY.turn), head: 0.3, swing: { degrees: 7, seconds: 4 } },
    ],
  },
  maiasaura: {
    // Its author painted it cyan. Here it is the gold of dry grass, with dark bars over the back and a pale belly.
    coat: [
      ['#5cdbe0', '#b98e4e'],
      ['#49b0b5', '#4a331c'],
      ['#c26a35', '#efd8ab'],
      ['#fcea9c', '#7d6743'],
      ['#dbc29e', '#dbc29e'],
      ['#54181e', '#54181e'],
      ['#000000', '#000000'],
      ['#ffffff', '#ffffff'],
    ],
    walk: {
      ...MAIASAURA,
      clip: 'Walk',
      stride: 1.45,
      duty: 0.63,
      dutyFore: 0.55,
      seconds: 1.15,
      hips: 'spine.001_01',
      chest: 'spine.005_017',
      legs: [
        { phase: 0, link: 'pelvis.L_053', upper: 'thigh.L_054', lower: 'lower_leg.L_055', foot: 'hind_foot.L_056', toe: 'r_toe.L_057', fore: false },
        { phase: 0.25, link: 'shoulder.L_036', upper: 'upper_arm.L_037', lower: 'forearm.L_00', foot: 'forefoot.L_038', toe: 'f_toe.L_039', fore: true },
        { phase: 0.5, link: 'pelvis.R_059', upper: 'thigh.R_060', lower: 'lower_leg.R_061', foot: 'hind_foot.R_062', toe: 'r_toe.R_063', fore: false },
        { phase: 0.75, link: 'shoulder.R_043', upper: 'upper_arm.R_044', lower: 'forearm.R_045', foot: 'forefoot.R_046', toe: 'f_toe.R_047', fore: true },
      ],
      sink: 0.05,
      rise: 0.018,
      sway: 0.025,
      lift: { hind: 0.15, fore: 0.16 },
    },
    halts: [
      { ...MAIASAURA, clip: 'Graze', seconds: 13, bend: by(125, EAT.bend), turn: by(30, EAT.turn), head: -0.35, tug: { degrees: 4, every: 1.4 }, swing: { degrees: 7, seconds: 5 } },
      { ...MAIASAURA, clip: 'LookUp', seconds: 8, bend: by(17, SKY.bend), turn: by(18, SKY.turn), head: 0.3, swing: { degrees: 5, seconds: 5 } },
    ],
  },
  argentinosaurus: {
    halts: [
      { ...ARGENTINOSAURUS, clip: 'Graze', seconds: 14, bend: by(38, EAT.bend), turn: by(34, EAT.turn), head: 0.2, tug: { degrees: 2.5, every: 2.1 } },
      { ...ARGENTINOSAURUS, clip: 'LookUp', seconds: 8, bend: by(14, SKY.bend), turn: by(16, SKY.turn), head: 0.5 },
    ],
  },
  sauropelta: {
    halts: [
      { ...SAUROPELTA, clip: 'Graze', seconds: 12, bend: by(30, EAT.bend), turn: by(16, EAT.turn), head: 0.3, tug: { degrees: 3.5, every: 1.3 } },
      { ...SAUROPELTA, clip: 'LookUp', seconds: 8, bend: by(17, SKY.bend), turn: by(12, SKY.turn), head: 0.4 },
    ],
  },
  'water-buffalo': {
    skeleton: BUFFALO_SKELETON,
    // Slow and heavy, as through a flooded field.
    walk: {
      ...BUFFALO,
      clip: 'Walk',
      stride: 1,
      duty: 0.7,
      seconds: 2.2,
      hips: 'hips',
      chest: 'chest',
      legs: [
        { phase: 0, link: 'hips', upper: 'thighL', lower: 'shinL', foot: 'footL', toe: 'toeL', fore: false },
        { phase: 0.25, link: 'bladeL', upper: 'armL', lower: 'forearmL', foot: 'handL', toe: 'fingerL', fore: true },
        { phase: 0.5, link: 'hips', upper: 'thighR', lower: 'shinR', foot: 'footR', toe: 'toeR', fore: false },
        { phase: 0.75, link: 'bladeR', upper: 'armR', lower: 'forearmR', foot: 'handR', toe: 'fingerR', fore: true },
      ],
      sink: 0.03,
      rise: 0.012,
      sway: 0.018,
      lift: { hind: 0.12, fore: 0.14 },
      carry: BUFFALO_CARRY,
    },
    halts: [
      {
        ...BUFFALO,
        clip: 'Graze',
        seconds: 13,
        bend: [[0, BUFFALO_CARRY], [0.2, -10], [0.44, -14], [0.53, -34], [0.62, -30], [0.72, -10], [0.84, -13], [1, BUFFALO_CARRY]],
        turn: by(16, EAT.turn),
        head: 0,
        tug: { degrees: 4, every: 1.3 },
        swing: { degrees: 24, seconds: 3.25 },
        ears: { bones: ['earL', 'earR'], degrees: 38, at: [0.12, 0.31, 0.34, 0.6, 0.79] },
      },
      {
        ...BUFFALO,
        clip: 'LookUp',
        seconds: 8,
        bend: [[0, BUFFALO_CARRY], [0.2, -80], [0.72, -77], [1, BUFFALO_CARRY]],
        turn: by(24, SKY.turn),
        head: 0,
        swing: { degrees: 18, seconds: 4 },
        ears: { bones: ['earL', 'earR'], degrees: 38, at: [0.3, 0.37, 0.66] },
      },
    ],
  },
  // It stands, takes some steps, looks about, turns and walks back; the last step was never drawn.
  'white-ibis': { halts: [], close: { clip: 'Take 001', seconds: 0.8 } },
  // One beat of its wings, up and down; the clip ends a little below where it begins.
  stork: { halts: [], close: { clip: 'Take 001', seconds: 0.9 } },
};
/** Strides in a walk: head and tail take two of them for their slower swing, so that no two steps look the same. */
const STRIDES = 2;
/** Moments that are written down: of a stride, and of a second of a halt. */
const KEYS = 28;
const PER_SECOND = 8;

const which = process.argv[2] ?? '';
const wanted = MODELS[which];
if (!wanted) {
  console.error(`usage: node scripts/bake-clips.ts <${Object.keys(MODELS).join('|')}>`);
  process.exit(2);
}
const file = join(resolve(import.meta.dirname, '..'), 'content/shared/creatures', `${which}.glb`);

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file);
const root = doc.getRoot();
if (wanted.skeleton && root.listSkins().length === 0) giveSkeleton(doc, wanted.skeleton);
if (wanted.coat) await repaint(wanted.coat);

async function repaint(palette: Palette): Promise<void> {
  const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const colours = palette.map(([from, to]) => ({ from: rgb(from), to: rgb(to) }));
  for (const texture of new Set(root.listMaterials().map((m) => m.getBaseColorTexture()))) {
    // Once is enough: a second coat would start from the first one's colours.
    if (!texture || texture.getExtras().painted) continue;
    const { data, info } = await sharp(texture.getImage()!).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += info.channels) {
      const out = [0, 0, 0];
      let total = 0;
      for (const { from, to } of colours) {
        const off = from.reduce((sum, c, k) => sum + (c - (data[i + k] as number)) ** 2, 0);
        const near = 1 / (off + 16) ** 2;
        to.forEach((c, k) => (out[k] = (out[k] as number) + c * near));
        total += near;
      }
      out.forEach((c, k) => (data[i + k] = Math.round(c / total)));
    }
    texture.setImage(await sharp(data, { raw: info }).webp({ quality: 90, effort: 6 }).toBuffer()).setMimeType('image/webp').setExtras({ painted: true });
    console.log(`${which}: a new coat in ${palette.length} colours`);
  }
}

// ---- Little helpers ----
const TAU = Math.PI * 2;
const deg = Math.PI / 180;
const frac = (x: number): number => x - Math.floor(x);
const smooth = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** A course's value, flat at each of its points. */
const along = (x: number, course: Course): number => {
  for (let i = 1; i < course.length; i++) {
    const [x0, y0] = course[i - 1] as readonly [number, number];
    const [x1, y1] = course[i] as readonly [number, number];
    if (x <= x1) return y0 + (y1 - y0) * smooth((x - x0) / (x1 - x0));
  }
  return (course[course.length - 1] as readonly [number, number])[1];
};
/** A turn about the model's own axes: nose down, to the left, left side down. */
const turned = (pitch: number, yaw: number, roll: number): Quaternion => new Quaternion().setFromEuler(new Euler(pitch, yaw, -roll, 'YXZ'));
/** A frame from the way a bone runs and the plane its leg bends in, and the turn that takes one to another. */
const frame = (run: Vector3, normal: Vector3): Matrix4 => {
  const y = run.clone().normalize();
  const x = normal.clone().addScaledVector(y, -normal.dot(y)).normalize();
  return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y));
};
const between = (from: Matrix4, to: Matrix4): Quaternion => new Quaternion().setFromRotationMatrix(to.clone().multiply(from.clone().transpose()));

// ---- The skeleton ----
interface Bone {
  readonly node: GltfNode;
  readonly parent: Bone | null;
  /** What one of its units is in the model's. */
  readonly size: number;
  /** In its parent's space, as it stands. */
  readonly offset: Vector3;
  readonly own: Quaternion;
  /** The same in the model's. */
  readonly place: Vector3;
  readonly turn: Quaternion;
  /** In the moment that is being worked out. */
  readonly nowPlace: Vector3;
  readonly nowTurn: Quaternion;
}
const bones = new Map<string, Bone>();
const order: Bone[] = [];
const gather = (node: GltfNode, parent: Bone | null): void => {
  const [x, y, z] = node.getScale();
  if (Math.abs(x - y) + Math.abs(x - z) > 1e-3 * x) throw new Error(`"${node.getName()}" is stretched`);
  const b: Bone = { node, parent, size: x * (parent?.size ?? 1), offset: new Vector3(), own: new Quaternion(), place: new Vector3(), turn: new Quaternion(), nowPlace: new Vector3(), nowTurn: new Quaternion() };
  bones.set(node.getName(), b);
  order.push(b);
  for (const child of node.listChildren()) gather(child, b);
};
for (const scene of root.listScenes()) for (const node of scene.listChildren()) gather(node, null);
const bone = (name: string): Bone => {
  const b = bones.get(name);
  if (!b) throw new Error(`${which} has no bone "${name}"`);
  return b;
};

/** Turns and places set by hand for this moment, in the model's space; every other bone stays as it is beside its parent. */
const setTurn = new Map<Bone, Quaternion>();
const setPlace = new Map<Bone, Vector3>();
/** Works out where every bone is now: parents come before their children. */
const settle = (): void => {
  for (const b of order) {
    if (b.parent) {
      b.nowTurn.copy(b.parent.nowTurn).multiply(b.own);
      b.nowPlace.copy(b.offset).multiplyScalar(b.parent.size).applyQuaternion(b.parent.nowTurn).add(b.parent.nowPlace);
    } else {
      b.nowTurn.copy(b.own);
      b.nowPlace.copy(b.offset);
    }
    const t = setTurn.get(b);
    if (t) b.nowTurn.copy(t);
    const p = setPlace.get(b);
    if (p) b.nowPlace.copy(p);
  }
};
/** Turns a bone by `turn` (model's axes) away from how it stands. */
const turnBy = (b: Bone, turn: Quaternion): void => void setTurn.set(b, turn.clone().multiply(b.turn));

/** The value of a clip's channel at a moment. */
function sample(times: ArrayLike<number>, values: Accessor, at: number): number[] {
  let k = 0;
  while (k < times.length - 1 && (times[k + 1] as number) <= at) k++;
  const a = values.getElement(k, [] as number[]);
  if (k === times.length - 1) return a;
  const share = Math.min(1, Math.max(0, (at - (times[k] as number)) / ((times[k + 1] as number) - (times[k] as number))));
  const b = values.getElement(k + 1, [] as number[]);
  if (a.length === 4) return new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b), share).toArray();
  return a.map((v, i) => v + ((b[i] as number) - v) * share);
}
/** Puts the whole skeleton as it stands at rest, or in a moment of a clip. */
function standAs(pose?: Halt['pose']): void {
  for (const b of order) {
    b.offset.fromArray(b.node.getTranslation());
    b.own.fromArray(b.node.getRotation());
  }
  if (pose) {
    const clip = root.listAnimations().find((a) => a.getName() === pose.clip);
    if (!clip) throw new Error(`${which} has no clip "${pose.clip}"`);
    for (const c of clip.listChannels()) {
      const b = bones.get(c.getTargetNode()?.getName() ?? '');
      const input = c.getSampler()?.getInput();
      const output = c.getSampler()?.getOutput();
      const path = c.getTargetPath();
      if (!b || !input || !output || (path !== 'rotation' && path !== 'translation')) continue;
      const v = sample(Array.from({ length: input.getCount() }, (_, i) => input.getScalar(i)), output, pose.at);
      if (path === 'rotation') b.own.fromArray(v).normalize();
      else b.offset.fromArray(v);
    }
  }
  setTurn.clear();
  setPlace.clear();
  settle();
  for (const b of order) {
    b.place.copy(b.nowPlace);
    b.turn.copy(b.nowTurn);
  }
}

// ---- One moment of a walk ----
interface FootState {
  /** Where it is along the body, away from where it stands; how high; how far the heel is tipped up over the toes, and the toes over their tips (radians). */
  readonly ahead: number;
  readonly up: number;
  readonly tip: number;
  readonly toes: number;
}
/** A foot `u` (0..1) of a stride after it came down. */
function footAt(w: Walk, u: number, leg: LegRig): FootState {
  const { stride, lift } = w;
  const { fore } = leg;
  const duty = fore ? (w.dutyFore ?? w.duty) : w.duty;
  const reach = (stride * duty) / 2;
  // A foot on its toes comes down leaning back and tips over them all the while; a flat one only at the end.
  const rolling: Course = !leg.toe ? [[0, 0], [0.62, 0], [1.12, fore ? 30 : 34]] : fore ? [[0, -4], [0.4, 0], [1.12, 36]] : [[0, -9], [0.32, 0], [0.62, 9], [1.12, 46]];
  const first = (rolling[0] as readonly [number, number])[1];
  if (u < duty) return { ahead: reach - stride * u, up: 0, tip: along(u / duty, rolling) * deg, toes: along(u / duty, [[0, -4], [0.12, 0], [0.86, 0], [1.1, 16]]) * deg };
  const s = (u - duty) / (1 - duty);
  // It leaves and meets the ground at the ground's own pace.
  const pull = -stride * (1 - duty);
  const ahead = (2 * s ** 3 - 3 * s ** 2 + 1) * -reach + (s ** 3 - 2 * s ** 2 + s) * pull + (-2 * s ** 3 + 3 * s ** 2) * reach + (s ** 3 - s ** 2) * pull;
  const up = (fore ? lift.fore : lift.hind) * Math.sin(Math.PI * s ** 0.82) ** 1.35;
  const tip = along(s, [[0, along(1, rolling)], [0.3, fore ? 52 : leg.toe ? 58 : 40], [0.86, first - 7], [1, first]]) * deg;
  return { ahead, up, tip, toes: along(s, [[0, 10], [0.3, 48], [0.84, -8], [1, -4]]) * deg };
}
/** The farthest any foot was out of its leg's reach (units). */
let stretched = 0;

function walking(w: Walk, t: number): void {
  const { duty, rise, sway, sink } = w;
  setTurn.clear();
  setPlace.clear();
  const hips = bone(w.hips);
  const run = bone((w.legs.find((l) => l.fore) as LegRig).link).place.z - hips.place.z;
  const wave = (at: number, times: number): number => Math.cos(TAU * times * (t - at));
  /** The middle of the time the left leg of each pair carries. */
  const hindCarries = duty / 2;
  const foreCarries = 0.25 + (w.dutyFore ?? duty) / 2;

  // Hips and shoulders, each over its own pair of legs.
  const hipY = rise * wave(hindCarries, 2) - sink;
  const chestY = rise * wave(foreCarries, 2) - sink * 0.9;
  const hipX = sway * wave(hindCarries, 1);
  const chestX = sway * wave(foreCarries, 1);
  const pitch = -Math.atan2(chestY - hipY, run);
  const yaw = Math.atan2(chestX - hipX, run);
  // The side whose leg swings sinks a little, and its hip comes forward with the leg.
  const hipRoll = -2.2 * deg * wave(hindCarries, 1);
  const chestRoll = -1.8 * deg * wave(foreCarries, 1);
  const carry = (w.carry ?? 0) * deg;
  const hipYaw = -2.6 * deg * wave(0, 1);
  setPlace.set(hips, hips.place.clone().add(new Vector3(hipX, hipY, 0)));
  turnBy(hips, turned(pitch, yaw + hipYaw, hipRoll));
  turnBy(bone(w.chest), turned(pitch, yaw, chestRoll));

  // The head is carried: it takes little of the body's swing, dips as a fore foot takes the weight, and looks about slowly.
  const nod = 2.6 * deg * wave(foreCarries - 0.17, 2);
  const look = 2.4 * deg * Math.sin((TAU * t) / STRIDES) + 0.8 * deg * wave(foreCarries, 1);
  w.neck.forEach((name, i) => {
    const share = (i + 1) / w.neck.length;
    turnBy(bone(name), turned(pitch * (1 - share) + (carry + nod) * share, yaw * (1 - share) + look * share, chestRoll * (1 - share) * 0.6 + 0.7 * deg * wave(foreCarries + 0.1, 1) * share));
  });
  // The tail swings against the hips, later and wider towards its end.
  w.tail.forEach((name, i) => {
    const far = (i + 1) / w.tail.length;
    const swing = (1.5 + 7.5 * far) * deg * Math.cos(TAU * (t - 0.12 * i) + 0.4) + 3 * far * deg * Math.sin((TAU * t) / STRIDES - 0.5 * i);
    const dip = (0.4 + 1.4 * far) * deg * Math.cos(2 * TAU * (t - hindCarries - 0.07 * i));
    const sweep = w.tailHangs ? 0 : swing;
    turnBy(bone(name), turned(pitch * (1 - far) + dip, hipYaw * (1 - far) + sweep, hipRoll * (1 - far) + swing - sweep));
  });

  // The feet, and the legs that reach them.
  for (const leg of w.legs) {
    const foot = footAt(w, frac(t - leg.phase), leg);
    const [link, upper, lower, end] = [bone(leg.link), bone(leg.upper), bone(leg.lower), bone(leg.foot)];
    const side = Math.sign(end.place.x);
    // The shoulder blade swings with the leg: the joint goes a fifth of the foot's way.
    if (leg.fore) turnBy(link, turned(pitch - Math.asin(Math.max(-0.3, Math.min(0.3, (0.2 * foot.ahead) / (link.place.y - upper.place.y)))), yaw, chestRoll));
    settle();
    const tip = turned(foot.tip, 0, 0);
    const toe = leg.toe ? bone(leg.toe) : null;
    const pivot = toe ? toe.place.clone() : new Vector3(end.place.x, 0, leg.toes ?? end.place.z);
    const pivotNow = pivot.clone().add(new Vector3(side * 0.17 * foot.up, foot.up, foot.ahead));
    const carried = (p: Vector3): Vector3 => p.clone().sub(pivot).applyQuaternion(tip).add(pivotNow);
    const ankle = carried(end.place);
    // The leg as it stands: the way it runs, and the side its knee stands out to.
    const line0 = end.place.clone().sub(upper.place).normalize();
    const out0 = lower.place.clone().sub(upper.place);
    out0.addScaledVector(line0, -out0.dot(line0)).normalize();
    const hip = upper.nowPlace.clone();
    const a = upper.place.distanceTo(lower.place);
    const b = lower.place.distanceTo(end.place);
    const line = ankle.clone().sub(hip);
    const d = Math.min(line.length(), (a + b) * 0.9995);
    line.normalize();
    const out = out0.clone().applyQuaternion(new Quaternion().setFromUnitVectors(line0, line));
    out.addScaledVector(line, -out.dot(line)).normalize();
    const near = (a * a - b * b + d * d) / (2 * d);
    const knee = hip.clone().addScaledVector(line, near).addScaledVector(out, Math.sqrt(Math.max(0, a * a - near * near)));
    const reached = hip.clone().addScaledVector(line, d);
    const normal0 = new Vector3().crossVectors(line0, out0);
    const normal = new Vector3().crossVectors(line, out);
    turnBy(upper, between(frame(lower.place.clone().sub(upper.place), normal0), frame(knee.clone().sub(hip), normal)));
    turnBy(lower, between(frame(end.place.clone().sub(lower.place), normal0), frame(reached.clone().sub(knee), normal)));
    turnBy(end, tip);
    if (toe) turnBy(toe, turned(foot.toes, 0, 0));
    stretched = Math.max(stretched, ankle.distanceTo(reached));
  }
  settle();
}

// ---- One moment of a halt ----
function halting(h: Halt, t: number): void {
  setTurn.clear();
  setPlace.clear();
  const at = t / h.seconds;
  const bend = along(at, h.bend);
  const turn = along(at, h.turn);
  /** From how it holds its neck when it halts to the lowest it bends it. */
  const start = (h.bend[0] as readonly [number, number])[1];
  const deepest = Math.max(...h.bend.map(([, v]) => v)) - start;
  let tug = 0;
  if (h.tug && deepest > 0) {
    // A short pull upwards, and slowly back to the next mouthful.
    const f = frac(t / h.tug.every);
    tug = -h.tug.degrees * smooth(((bend - start) / deepest - 0.75) / 0.2) * (f < 0.2 ? smooth(f / 0.2) : 1 - smooth((f - 0.2) / 0.4));
  }
  h.neck.forEach((name, i) => {
    const share = (i + 1) / h.neck.length;
    const last = i === h.neck.length - 1;
    turnBy(bone(name), turned((bend * (share + (last ? h.head : 0)) + tug * share) * deg, turn * share * deg, 0));
  });
  h.tail.forEach((name, i) => {
    const far = (i + 1) / h.tail.length;
    const swing = h.swing.degrees * far * deg * Math.sin((TAU * t) / h.swing.seconds - 0.45 * i);
    const dip = 0.14 * h.swing.degrees * far * deg * Math.sin((2 * TAU * t) / h.swing.seconds - 0.4 * i);
    turnBy(bone(name), h.tailHangs ? turned(dip, 0, swing) : turned(dip, swing, 0));
  });
  const head = bone(h.neck[h.neck.length - 1] as string);
  h.ears?.bones.forEach((name, i) => {
    // Each moment belongs to one ear: forward and back in a third of a second.
    const flick = h.ears!.at.reduce((sum, moment, k) => (k % h.ears!.bones.length === i ? sum + Math.max(0, 1 - Math.abs(t - moment * h.seconds) / 0.17) : sum), 0);
    const ear = bone(name);
    setTurn.set(ear, (setTurn.get(head) ?? new Quaternion()).clone().multiply(turned(0, -Math.sign(ear.place.x) * h.ears!.degrees * deg * smooth(flick), 0)).multiply(ear.turn));
  });
  const belly = bone(h.breath.bone);
  setPlace.set(belly, belly.place.clone().add(new Vector3(0, -h.breath.by * 0.5 * (1 - Math.cos((TAU * t) / h.breath.every)), 0)));
  settle();
}

// ---- Written down as clips ----
const names = [...(wanted.walk ? [wanted.walk.clip] : []), ...wanted.halts.map((h) => h.clip)];
/** Every bone another clip moves is written too: a clip fades into the next only where both say something. */
const moved = new Set<Bone>();
const slid = new Set<Bone>();
for (const clip of root.listAnimations()) {
  if (names.includes(clip.getName())) {
    for (const s of clip.listSamplers()) {
      s.getInput()?.dispose();
      s.getOutput()?.dispose();
      s.dispose();
    }
    for (const c of clip.listChannels()) c.dispose();
    clip.dispose();
    continue;
  }
  for (const c of clip.listChannels()) {
    const b = bones.get(c.getTargetNode()?.getName() ?? '');
    if (b && c.getTargetPath() === 'rotation') moved.add(b);
    if (b && c.getTargetPath() === 'translation') slid.add(b);
  }
}
const buffer = root.listBuffers()[0] ?? doc.createBuffer();
const accessor = (type: 'SCALAR' | 'VEC3' | 'VEC4', values: Float32Array<ArrayBuffer>): Accessor => doc.createAccessor().setType(type).setArray(values).setBuffer(buffer);

/** Writes a clip of `seconds` with `steps` equal steps; `pose` is given the share of the clip. */
function write(name: string, seconds: number, steps: number, pose: (share: number) => void): void {
  for (const share of [0, 0.37]) {
    pose(share);
    for (const b of setTurn.keys()) moved.add(b);
    for (const b of setPlace.keys()) slid.add(b);
  }
  const turns = new Map([...moved].map((b) => [b, new Float32Array((steps + 1) * 4)]));
  const places = new Map([...slid].map((b) => [b, new Float32Array((steps + 1) * 3)]));
  const inverse = new Quaternion();
  const last = new Map<Bone, Quaternion>();
  for (let k = 0; k <= steps; k++) {
    pose(k / steps);
    for (const [b, out] of turns) {
      const own = b.parent ? inverse.copy(b.parent.nowTurn).invert().multiply(b.nowTurn).normalize().clone() : b.nowTurn.clone();
      const before = last.get(b);
      if (before && before.dot(own) < 0) own.set(-own.x, -own.y, -own.z, -own.w);
      last.set(b, own);
      out.set(own.toArray(), k * 4);
    }
    for (const [b, out] of places) {
      const at = b.nowPlace.clone();
      if (b.parent) at.sub(b.parent.nowPlace).applyQuaternion(inverse.copy(b.parent.nowTurn).invert()).divideScalar(b.parent.size);
      out.set(at.toArray(), k * 3);
    }
  }
  const moving = accessor('SCALAR', Float32Array.from({ length: steps + 1 }, (_, k) => (k / steps) * seconds));
  const still = accessor('SCALAR', new Float32Array([0]));
  const clip = doc.createAnimation(name);
  const add = (b: Bone, path: 'rotation' | 'translation', values: Float32Array<ArrayBuffer>, size: 3 | 4): void => {
    const same = values.every((v, i) => Math.abs(v - (values[i % size] as number)) < 1e-6);
    const sampler = doc
      .createAnimationSampler()
      .setInput(same ? still : moving)
      .setOutput(accessor(size === 4 ? 'VEC4' : 'VEC3', same ? values.slice(0, size) : values))
      .setInterpolation('LINEAR');
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(b.node).setTargetPath(path).setSampler(sampler));
  };
  for (const [b, values] of turns) add(b, 'rotation', values, 4);
  for (const [b, values] of places) add(b, 'translation', values, 3);
  console.log(`${which}: clip "${name}", ${seconds.toFixed(1)} s`);
}

const { walk, halts } = wanted;
if (walk) {
  standAs();
  // The last moment is the first again.
  write(walk.clip, STRIDES * walk.seconds, STRIDES * KEYS, (share) => walking(walk, share >= 1 ? 0 : share * STRIDES));
  console.log(`  ${STRIDES} strides of ${walk.stride} units; no foot was more than ${stretched.toFixed(3)} units out of its leg's reach`);
}
for (const h of halts) {
  standAs(h.pose);
  const feet = h.pose ? order.filter((b) => b.place.y < 0.75 && b.node.listChildren().length === 0) : [];
  write(h.clip, h.seconds, Math.round(h.seconds * PER_SECOND), (share) => halting(h, share * h.seconds));
  if (feet.length > 0) console.log(`  stands on ${feet.map((b) => `${b.node.getName()} (${b.place.y.toFixed(2)})`).join(', ')}`);
}
if (wanted.close) {
  const { clip: name, seconds } = wanted.close;
  const clip = root.listAnimations().find((a) => a.getName() === name);
  if (!clip) throw new Error(`${which} has no clip "${name}"`);
  if (clip.getExtras().closed) throw new Error(`"${name}" is closed already: write the model anew with fetch-sketchfab.ts first`);
  const end = Math.max(...clip.listSamplers().map((s) => s.getInput()!.getScalar(s.getInput()!.getCount() - 1)));
  /** Steps between the two: the way back begins and ends gently. */
  const steps = Math.max(2, Math.round(seconds * 12));
  for (const s of clip.listSamplers()) {
    const [input, output] = [s.getInput()!, s.getOutput()!];
    const count = input.getCount();
    if (count < 2) continue;
    if (s.getInterpolation() === 'CUBICSPLINE') throw new Error('a clip of splines cannot be closed');
    const size = output.getElementSize();
    const times = Array.from({ length: count }, (_, i) => input.getScalar(i));
    const values = Array.from({ length: count }, (_, i) => output.getElement(i, [] as number[]));
    const [first, last] = [values[0]!, values[count - 1]!];
    if (times[count - 1]! < end) {
      times.push(end);
      values.push(last);
    }
    for (let k = 1; k <= steps; k++) {
      const share = smooth(k / steps);
      times.push(end + (k / steps) * seconds);
      values.push(size === 4 ? new Quaternion().fromArray(last).slerp(new Quaternion().fromArray(first), share).toArray() : last.map((v, i) => v + ((first[i] as number) - v) * share));
    }
    s.setInput(accessor('SCALAR', Float32Array.from(times))).setOutput(accessor(size === 4 ? 'VEC4' : 'VEC3', Float32Array.from(values.flat())));
  }
  clip.setExtras({ ...clip.getExtras(), closed: true });
  for (const a of root.listAccessors()) if (a.listParents().every((p) => p === root)) a.dispose();
  console.log(`${which}: "${name}" comes back to where it began, ${(end + seconds).toFixed(1)} s`);
}
await io.write(file, doc);
