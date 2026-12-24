/**
 * Prismfall Content SDK — the only module stage content (content/**) may import, besides three.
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
export { currents, currentsAt, CURRENTS_MAX } from '../rendering/shaders/currents';
export { pixelSize } from '../rendering/shaders/pixels';
export { bakedNoise, noiseAt } from '../rendering/shaders/bakedNoise';
export { Noise2 } from '../rendering/environments/terrain/heightfield';
export { mirrorWorldOnly } from '../rendering/environments/components/mirror';
export { colorUniform, floatUniform, linear, seeded, scaledCount, zColor, zVec3 } from '../rendering/environments/components/common';
export { runRecipe, makeRecipeEffect, BASE_RECIPE, type ClearRecipe } from '../rendering/fx/lineClearEffects';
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
