/**
 * Content SDK — the only module stage content (content/**) may import, besides three.
 *
 * A stage's optional `stage.ts` default-exports `defineStage({ sdkVersion, register(sdk) { … } })`
 * to add its own environment components or line-clear effects. Everything else is data in
 * stage.json. See CONTENT_GUIDE.md.
 */
export { SDK_VERSION } from './version';
export type {
  BeatInfo,
  CallAction,
  CallInfo,
  ClearInfo,
  ComponentFactory,
  EffectContext,
  EnvFrame,
  EnvironmentComponent,
  EnvironmentContext,
  GameSignals,
  LineClearEffect,
  QualityInfo,
  Registry,
  SdkRegistries,
  StageAssets,
  StageGameEvent,
  StageModule,
  StagePalette,
  GroundField,
  SectionInfo,
  ViewInfo,
  WorldSounds,
  WeatherSound,
  StormSound,
  WorldSoundName,
  TransitionContext,
  TransitionEffect,
  MusicCue,
  MusicDrive,
  BackgroundLevels,
} from './types';
export type { AudioFeatures } from '../audio/analysis/features';
export type { BurstParticle, ParticleShape } from '../rendering/particles/BurstSystem';
export { frameUniforms, noBloom, additiveFog } from '../rendering/shaders/uniforms';
export { environmentUniforms } from '../rendering/shaders/environmentUniforms';
export { DAYLIGHT } from '../rendering/environments/daylight';
export { MUSIC_DRIVES, MUSIC_CUES, type MusicDriveName, type MusicCueKind } from '../stages/music';
export { clearFront, clearFrontMotion, clearFrontRaw } from '../rendering/shaders/clearFront';
// Since SDK 1.10: the worlds' dots (see "Dots" in CONTENT_GUIDE.md).
export { dotCloud, type DotCloud, type DotCloudOptions, type DotNodes } from '../rendering/particles/dotCloud';
export { sampleModelDots, type ModelDots } from '../rendering/particles/modelDots';
export { bodyDots, restOf } from '../rendering/particles/bodyDots';
// Since SDK 1.11: a real model standing in great numbers, the solid counterpart of `dotCloud`.
export { modelCopies, modelKinds, disposeKinds, turned, type CopiesOptions, type CopyNodes, type CopyPlace, type CopySet, type CopyStand, type CopySurface, type KindOptions, type ModelCopies, type ModelKind } from '../rendering/environments/components/modelCopies';
export { fishBody, fishPicture, lightOrgans, poseFish, shoalOf, swimWave, type FishBody, type FishLevel, type FishPose } from '../rendering/environments/components/fishBody';
export { createGroundShadows, type GroundShadows, type ShadowGround } from '../rendering/environments/components/groundShadow';
export { treeKinds, wood, TREES, FAR_TREES, type TreeKinds, type TreeName, type TreePlace, type Wood, type WoodOptions } from '../rendering/environments/components/trees';
// Since SDK 1.12: real land out of survey heights, and the lake before it (CONTENT_GUIDE.md, section 9).
export {
  asShown,
  fromShown,
  hourColors,
  landCover,
  landLit,
  landNoise,
  levelCloud,
  loadRelief,
  overTheLand,
  reliefDome,
  throughHaze,
  towards,
  type Covered,
  type HourColors,
  type LandCover,
  type LandLight,
  type LevelCloud,
  type Relief,
  type ReliefDome,
  type ReliefFacts,
  type ReliefPoint,
} from '../rendering/environments/components/relief';
// Since SDK 1.13: stars for a `dotCloud`.
export { starField, type StarFieldOptions } from '../rendering/environments/components/starField';
export { stillLake, LakeRings, type LakeOptions, type LakePoint, type StillLake } from '../rendering/environments/components/stillLake';
// Since SDK 1.20: a view drawn once by a renderer and lit live, and simulated smoke as sheets of pictures.
export { greyOf, heldBack, metresOf, paintedView, unrooted, type PaintedLook, type PaintedPicture, type PaintedPlace, type PaintedPoint, type PaintedView } from '../rendering/environments/components/paintedView';
export { flipAt, flipbook, flipCorner, type Flip, type FlipMoves, type FlipSheet } from '../rendering/shaders/flipbook';
export { currents, currentsAt, CURRENTS_MAX } from '../rendering/shaders/currents';
export { pixelSize } from '../rendering/shaders/pixels';
export { bakedNoise, noiseAt } from '../rendering/shaders/bakedNoise';
export { Noise2 } from '../rendering/environments/terrain/heightfield';
export { mirrorWorldOnly, type MirrorCast } from '../rendering/environments/components/mirror';
export { underWell } from '../rendering/environments/components/underWell';
export { revealMask } from '../rendering/environments/components/reveal';
export { colorUniform, floatUniform, linear, seeded, scaledCount, zColor, zVec3 } from '../rendering/environments/components/common';
export { awayFromMiddle, runRecipe, makeRecipeEffect, BASE_RECIPE, type ClearRecipe } from '../rendering/fx/lineClearEffects';
export { resolveBlockPreset, BLOCK_PRESETS, type BlockMaterialPreset } from '../rendering/materials/blockPresets';
export { z } from 'zod';
export {
  composition,
  hold,
  arp,
  bassline,
  beat,
  melody,
  stab,
  riff,
  euclid,
  strum,
  once,
  type Composition,
  type InstrumentSpec,
  type SectionSpec,
  type PartGenerator,
} from '../audio/sequencer/composition';
export type { FileTrackMeta } from '../audio/music-director/tracks';

import type { StageModule } from './types';

/** Typed helper for stage modules. */
export function defineStage(module: StageModule): StageModule {
  return module;
}
