import { z } from 'zod';
import { ABILITY_IDS, ABILITY_SLOTS, DEFAULT_LOADOUT } from '../game/mods/abilities';
import { MOD_IDS, type ModId } from '../game/mods/config';
import { cleanRecipe, PLAIN_RECIPE, RECIPE_LIMITS } from '../game/modes/recipe';
import { MODE_IDS } from '../game/modes/types';

/**
 * Persistent settings. Every field has a default so partial or older data parses
 * into a complete object; `migrateSettings` handles structural changes between versions.
 */
export const SETTINGS_VERSION = 11;

export const INPUT_ACTIONS = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
  'pause',
  'mute',
  'practiceUndo',
  'practiceReset',
  'ability1',
  'ability2',
  'ability3',
  'confirm',
  'back',
] as const;
export type InputAction = (typeof INPUT_ACTIONS)[number];

export const MENU_DIRECTIONS = ['up', 'down', 'left', 'right', 'tabPrev', 'tabNext'] as const;
export type MenuDirection = (typeof MENU_DIRECTIONS)[number];

const n = (min: number, max: number, def: number) => z.number().min(min).max(max).catch(def).default(def);
const b = (def: boolean) => z.boolean().catch(def).default(def);
const e = <T extends readonly [string, ...string[]]>(values: T, def: T[number]) => z.enum(values).catch(def).default(def);

const bindingList = (def: string[]) => z.array(z.string()).max(2).catch(def).default(def);

export const DEFAULT_KEYBOARD: Record<InputAction, string[]> = {
  moveLeft: ['ArrowLeft'],
  moveRight: ['ArrowRight'],
  softDrop: ['ArrowDown'],
  hardDrop: ['Space'],
  rotateCW: ['ArrowUp', 'KeyX'],
  rotateCCW: ['KeyZ', 'ControlLeft'],
  rotate180: ['KeyA'],
  hold: ['KeyC', 'ShiftLeft'],
  pause: ['Escape', 'KeyP'],
  mute: ['KeyM'],
  practiceUndo: ['Backspace'],
  practiceReset: ['KeyR'],
  ability1: ['Digit1', 'KeyQ'],
  ability2: ['Digit2', 'KeyW'],
  ability3: ['Digit3', 'KeyE'],
  confirm: ['Enter', 'NumpadEnter'],
  back: ['Escape', 'Backspace'],
};

/** Gamepad bindings use "button:<index>" or "axis:<index>:<+|->" on the standard mapping. */
export const DEFAULT_GAMEPAD: Record<InputAction, string[]> = {
  moveLeft: ['button:14', 'axis:0:-'],
  moveRight: ['button:15', 'axis:0:+'],
  softDrop: ['button:13', 'axis:1:+'],
  hardDrop: ['button:12'],
  rotateCW: ['button:0'],
  rotateCCW: ['button:1', 'button:2'],
  rotate180: ['button:3'],
  hold: ['button:4', 'button:5'],
  pause: ['button:9'],
  // The touchpad of a PlayStation pad, Share on an Xbox one.
  mute: ['button:17'],
  practiceUndo: ['button:8'],
  practiceReset: [],
  ability1: ['button:6'],
  ability2: ['button:7'],
  ability3: ['button:11', 'button:10'],
  confirm: ['button:0'],
  back: ['button:1'],
};

/**
 * VR controller bindings: "xr:<left|right>:<control>" with controls trigger, squeeze, a, b (right),
 * x, y (left), stick-press and stick-left/right/up/down (thumbstick or touchpad).
 */
export const DEFAULT_XR: Record<InputAction, string[]> = {
  moveLeft: ['xr:left:stick-left', 'xr:right:stick-left'],
  moveRight: ['xr:left:stick-right', 'xr:right:stick-right'],
  softDrop: ['xr:left:stick-down', 'xr:right:stick-down'],
  hardDrop: ['xr:right:a', 'xr:right:stick-up'],
  rotateCW: ['xr:right:trigger'],
  rotateCCW: ['xr:left:trigger'],
  rotate180: [],
  hold: ['xr:right:squeeze', 'xr:left:squeeze'],
  // Stick press (or a touchpad centre press) pauses on controllers without face buttons.
  pause: ['xr:left:y', 'xr:left:stick-press'],
  mute: [],
  practiceUndo: ['xr:left:x'],
  practiceReset: [],
  ability1: ['xr:right:b'],
  ability2: ['xr:right:stick-press'],
  ability3: ['xr:left:stick-up'],
  confirm: ['xr:right:trigger', 'xr:right:a'],
  back: ['xr:right:b', 'xr:left:y'],
};

const bindingsSchema = (defaults: Record<InputAction, string[]>) =>
  z
    .object(Object.fromEntries(INPUT_ACTIONS.map((a) => [a, bindingList(defaults[a])])) as Record<InputAction, ReturnType<typeof bindingList>>)
    .prefault({});

/** Remapping for a specific non-standard pad: logical standard id -> raw control on that pad. */
const padProfileSchema = z.object({
  name: z.string().catch('Controller'),
  /** Button-name style; 'auto' follows the detected controller. */
  family: e(['auto', 'playstation', 'xbox', 'generic'] as const, 'auto'),
  rawMap: z.record(z.string(), z.string()).catch({}).default({}),
});

/** One player-made level. Unknown worlds, tracks or designs fall back to the world's own at play time. */
export const customLevelSchema = z.object({
  id: z.string().catch(''),
  name: z.string().max(40).catch('My level').default('My level'),
  stageId: z.string().catch(''),
  /** 'stage' = the world's music, or a music catalogue id ("stage:<world>:<track>", "user:<id>"). */
  music: z.string().catch('stage').default('stage'),
  /** 'stage' = the world's blocks, or a BLOCK_DESIGNS id. */
  blocks: z.string().catch('stage').default('stage'),
  created: z.number().catch(0).default(0),
});
export type CustomLevel = z.infer<typeof customLevelSchema>;

/** Keeps the entries of a list that can be read and leaves out the others. */
const list = <T>(read: (item: unknown) => T | null) =>
  z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((items) => items.flatMap((item) => {
      const one = read(item);
      return one === null ? [] : [one];
    }));

const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const;
const within = ({ min, max }: { readonly min: number; readonly max: number }, def: number) => n(min, max, def);

/** The choices a mode of the player's own is made of; what does not fit together is put right (`cleanRecipe`). */
const recipeSchema = z
  .object({
    mods: list((item) => {
      const parsed = z.object({ id: z.enum(MOD_IDS as unknown as readonly [ModId, ...ModId[]]), strength: z.number().catch(0) }).safeParse(item);
      return parsed.success ? parsed.data : null;
    }),
    atOnce: n(0, 30, PLAIN_RECIPE.atOnce),
    controls: e(['screen', 'board'] as const, PLAIN_RECIPE.controls),
    goal: e(['none', 'lines', 'time', 'clock'] as const, PLAIN_RECIPE.goal),
    lines: within(RECIPE_LIMITS.lines, PLAIN_RECIPE.lines),
    minutes: within(RECIPE_LIMITS.minutes, PLAIN_RECIPE.minutes),
    seconds: within(RECIPE_LIMITS.seconds, PLAIN_RECIPE.seconds),
    safe: b(PLAIN_RECIPE.safe),
    width: within(RECIPE_LIMITS.width, PLAIN_RECIPE.width),
    height: within(RECIPE_LIMITS.height, PLAIN_RECIPE.height),
    level: within(RECIPE_LIMITS.level, PLAIN_RECIPE.level),
    rise: e(['never', 'slow', 'normal', 'fast'] as const, PLAIN_RECIPE.rise),
    fall: e(['level', 'still', 'instant'] as const, PLAIN_RECIPE.fall),
    settle: e(['short', 'normal', 'long'] as const, PLAIN_RECIPE.settle),
    hold: b(PLAIN_RECIPE.hold),
    pieces: z.array(z.enum(PIECES)).catch([...PIECES]).default([...PIECES]),
    order: e(['fair', 'chance'] as const, PLAIN_RECIPE.order),
    abilities: z.array(z.enum(ABILITY_IDS)).catch([]).default([]),
  })
  .prefault({})
  .transform(cleanRecipe);

/** A mode the player put together. */
export const ownModeSchema = z.object({
  id: z.string().regex(/^[\w-]+$/),
  /** '' = named after what is in it. */
  name: z.string().max(40).catch('').default(''),
  created: z.number().catch(0).default(0),
  recipe: recipeSchema,
  /** The world it is played in; '' = the one chosen for play in general. */
  stageId: z.string().catch('').default(''),
  /** 'stage' = the world's blocks, or a BLOCK_DESIGNS id. */
  blocks: z.string().catch('stage').default('stage'),
  /** Each piece keeps its own colour, whatever the world's blocks are. */
  pieceColors: b(false),
});
export type OwnMode = z.infer<typeof ownModeSchema>;

export const settingsSchema = z.object({
  version: z.number().catch(SETTINGS_VERSION).default(SETTINGS_VERSION),
  gameplay: z
    .object({
      showNext: b(true),
      nextCount: n(1, 6, 1),
      showHold: b(true),
      ghost: b(true),
      ghostOpacity: n(0.1, 1, 0.5),
      grid: b(true),
      dasMs: n(0, 500, 167),
      arrMs: n(0, 200, 33),
      /** 41 = instant (sonic) soft drop. */
      softDropFactor: n(1, 41, 20),
      dasCutMs: n(0, 250, 0),
      rotation180: b(false),
      bufferInitialActions: b(true),
      bufferHardDrop: b(true),
      /** Where a hard drop goes through blocks into an empty space the piece fits into: with hexagons and triangles, in every game, or never. */
      dropThrough: e(['shapes', 'always', 'never'] as const, 'shapes'),
      effectsIntensity: n(0, 1.5, 1),
      resumeCountdown: b(true),
      lockIndicator: b(true),
      mouseControl: b(false),
    })
    .prefault({}),
  keyboard: bindingsSchema(DEFAULT_KEYBOARD),
  gamepad: bindingsSchema(DEFAULT_GAMEPAD),
  xr: bindingsSchema(DEFAULT_XR),
  vr: z
    .object({
      /** Seated: the board comes to you (local space). Standing: floor-relative layout. */
      layout: e(['seated', 'standing'] as const, 'seated'),
      /** Metres from your eyes to the playfield. */
      boardDistance: n(0.5, 3, 1.1),
      /** Metres above (+) or below (−) eye level for the playfield centre. */
      boardHeight: n(-0.6, 0.6, -0.08),
      /** 1 = the playfield is one metre tall. */
      boardScale: n(0.5, 2, 1),
      /** Degrees the playfield leans back. */
      boardTilt: n(-30, 30, 6),
      /** Score panel distance in front of the playfield (metres) and size. */
      hudOffset: n(-0.3, 0.5, 0.04),
      hudScale: n(0.5, 2, 1),
      graphics: e(['performance', 'balanced', 'quality'] as const, 'balanced'),
      haptics: b(true),
      hapticStrength: n(0, 1, 0.6),
      /** Darkens the world around the playfield for focus (0 = off). */
      dimWorld: n(0, 0.8, 0),
      showRays: b(true),
      /** Stick push and trigger pull needed to register (lower = more sensitive). */
      stickThreshold: n(0.2, 0.9, 0.55),
      triggerThreshold: n(0.1, 0.9, 0.55),
    })
    .prefault({}),
  touch: z
    .object({
      /** How pieces are moved on a touch screen: with gestures anywhere, with buttons on the screen, or either. */
      controls: e(['gestures', 'buttons', 'both'] as const, 'gestures'),
      /** Columns a piece moves for each column the finger does. */
      sensitivity: n(0.5, 2, 1),
      /** A tap on the left of the well turns the piece the other way. */
      tapSides: b(true),
      buttonSize: n(0.8, 1.4, 1),
      /** The phone hums when pieces drop and rows clear, where it can. */
      vibration: b(true),
    })
    .prefault({}),
  controller: z
    .object({
      activePadId: z.string().nullable().catch(null).default(null),
      ignoredPadIds: z.array(z.string()).catch([]).default([]),
      deadzoneInner: n(0, 0.6, 0.22),
      deadzoneOuter: n(0.7, 1, 0.95),
      stickThreshold: n(0.2, 0.95, 0.55),
      triggerThreshold: n(0.05, 0.95, 0.35),
      rumble: b(true),
      rumbleStrength: n(0, 1, 0.7),
      swapConfirmBack: b(false),
      highRatePolling: b(true),
      profiles: z.record(z.string(), padProfileSchema).catch({}).default({}),
    })
    .prefault({}),
  graphics: z
    .object({
      preset: e(['low', 'medium', 'high', 'ultra', 'custom'] as const, 'high'),
      backend: e(['auto', 'webgpu', 'webgl2'] as const, 'auto'),
      renderScale: n(0.5, 2, 1),
      dynamicResolution: b(false),
      dynamicTargetFps: n(30, 240, 60),
      fpsCap: e(['display', 'half', 'third', '30', '60', '120', '144'] as const, 'display'),
      antialias: e(['none', 'fxaa', 'smaa', 'msaa'] as const, 'msaa'),
      bloom: n(0, 2, 1),
      blockGlow: n(0, 1.5, 0.6),
      /** 'stage' = each world's block theme; 'classic' = traditional colours and glass blocks everywhere. */
      blockStyle: e(['stage', 'classic'] as const, 'stage'),
      /** A design from BLOCK_DESIGNS used in every world; '' = each world's own design. */
      blockDesign: z.string().catch('').default(''),
      shadows: e(['off', 'low', 'medium', 'high'] as const, 'medium'),
      particleDensity: n(0, 2, 1),
      environmentDetail: e(['low', 'medium', 'high', 'ultra'] as const, 'high'),
      reflections: e(['off', 'low', 'high', 'ultra'] as const, 'low'),
      /** What the worlds' animals and things are: solid 3D models, or thousands of dots on the same models. */
      objects: e(['solid', 'dots'] as const, 'solid'),
      ambientOcclusion: b(false),
      postProcessing: b(true),
      motionBlur: n(0, 1, 0),
      depthOfField: b(false),
      screenSpaceEffects: b(true),
      upscaler: e(['bilinear', 'fsr1'] as const, 'fsr1'),
      showPerfOverlay: b(false),
    })
    .prefault({}),
  camera: z
    .object({
      zoom: n(0.8, 1.25, 1),
      zoomSensitivity: n(0.1, 2, 1),
      distance: n(-4, 6, 0),
      fov: n(30, 70, 42),
      shake: b(false),
      shakeIntensity: n(0, 1, 0.6),
      /** Explosions and earthquakes of the special modes move the picture: rare events, unlike the shake above. */
      eventShake: b(true),
      movementIntensity: n(0, 1, 0),
    })
    .prefault({}),
  audio: z
    .object({
      enabled: b(true),
      muted: b(false),
      master: n(0, 1, 0.8),
      music: n(0, 1, 0.8),
      sfx: n(0, 1, 0.75),
      ambience: n(0, 1, 0.6),
      /** Hard drops, landings and locks (within gameplay effects). */
      hardDrop: n(0, 1, 0.8),
      /** World-specific effects: signature clears, creature sounds. */
      stageFx: n(0, 1, 0.7),
      menu: n(0, 1, 0.7),
      /** Scales how strongly the music builds with gameplay (0.5 calm .. 1.5 intense). */
      musicIntensity: n(0.5, 1.5, 1),
      /** Music layers follow the game; off = a steady arrangement. */
      adaptiveMusic: b(true),
      /** HRTF positioning for creature and environment sounds (headphones). */
      spatialAudio: b(true),
      /** Pitch and level spread between repeated sounds (0 = identical repeats). */
      sfxVariation: n(0, 1, 0.5),
      latencyOffsetMs: n(-250, 250, 0),
      pauseBehavior: e(['duck', 'stop'] as const, 'duck'),
      musicPreview: b(true),
      sfxAccentLayer: b(true),
      /** Play-along: moves, turns and drops play notes of the music's chord on its grid (0 = off). */
      playAlong: n(0, 1, 0.7),
    })
    .prefault({}),
  /**
   * Weather worlds (Dark Storm and any world that uses the SDK's weather and storm sounds): how
   * intense the storm is (environment only, never gameplay) and the levels of its sound buses.
   */
  weather: z
    .object({
      intensity: e(['subtle', 'normal', 'heavy', 'extreme'] as const, 'normal'),
      rain: n(0, 1, 0.8),
      wind: n(0, 1, 0.7),
      thunderDistant: n(0, 1, 0.85),
      thunderNear: n(0, 1, 0.85),
      lightningCrack: n(0, 1, 0.75),
    })
    .prefault({}),
  reactivity: z
    .object({
      enabled: b(true),
      preset: e(['cinematic', 'subtle', 'energetic', 'ambient', 'hypnotic', 'intense', 'custom'] as const, 'cinematic'),
      strength: n(0, 2, 1),
      bassSensitivity: n(0, 2, 1),
      trebleSensitivity: n(0, 2, 1),
      beatSensitivity: n(0, 2, 1),
      particleResponse: n(0, 2, 1),
      environmentResponse: n(0, 2, 1),
      lightingResponse: n(0, 2, 1),
      analysisPath: e(['auto', 'worklet', 'analyser'] as const, 'auto'),
      fftSize: z.union([z.literal(2048), z.literal(4096)]).catch(4096).default(4096),
    })
    .prefault({}),
  /**
   * Background intensity (Settings → World): how much the world around the board does. A preset,
   * or custom levels (1 = as authored) for ambient animation, music reactivity, particles,
   * lighting, event frequency, creature activity and atmospheric density. Never the board.
   */
  background: z
    .object({
      preset: e(['subtle', 'balanced', 'immersive', 'cinematic', 'custom'] as const, 'balanced'),
      animation: n(0, 2, 1),
      music: n(0, 2, 1),
      particles: n(0, 2, 1),
      lighting: n(0, 2, 1),
      events: n(0, 2, 1),
      creatures: n(0, 2, 1),
      atmosphere: n(0, 2, 1),
    })
    .prefault({}),
  interface: z
    .object({
      hudScale: n(0.75, 1.5, 1),
      hudOpacity: n(0.3, 1, 1),
      showScore: b(true),
      showLevel: b(true),
      showLines: b(true),
      showTime: b(true),
      showCombo: b(true),
      showPracticeStats: b(true),
      showCallouts: b(true),
      mirrored: b(false),
      menuAnimations: b(true),
      /** The menus as plain lists, as they have always been, or the ones made with the game modes: a card for each, playing itself. */
      menuStyle: e(['classic', 'new'] as const, 'classic'),
      /** How the player chooses a world: picture cards by theme beside a large view of the one in focus, or a list. */
      worldChooser: e(['cards', 'list'] as const, 'cards'),
      /** The menus show worlds live (heavy) instead of their pictures. */
      liveWorldPreviews: b(false),
      /** The colours of the menus and the display: a COLOR_SETS id. */
      colors: z.string().catch('night').default('night'),
      /** Opens the block designs and colours that are earned otherwise (src/progress/extras.ts). */
      allExtras: b(false),
    })
    .prefault({}),
  accessibility: z
    .object({
      reducedMotion: e(['system', 'on', 'off'] as const, 'system'),
      flashReduction: b(false),
      screenEffects: n(0, 1, 1),
      highContrast: b(false),
      pieceGlyphs: b(false),
      backgroundDim: n(0, 0.9, 0.25),
      visualAudioCues: b(false),
      /** Creature appearances and sudden world events (shadows, fog surges) in worlds that have them. */
      worldEvents: e(['full', 'calm', 'off'] as const, 'full'),
    })
    .prefault({}),
  practice: z
    .object({
      gravityMode: e(['level', 'custom', 'none'] as const, 'level'),
      level: n(1, 20, 1),
      msPerRow: n(1, 5000, 1000),
      lockMode: e(['move', 'step', 'infinite'] as const, 'move'),
      lockDelayMs: n(100, 5000, 500),
      areMs: n(0, 1000, 0),
      lineClearDelayMs: n(0, 1000, 0),
      previewCount: n(0, 6, 5),
      holdMode: e(['normal', 'infinite', 'off'] as const, 'normal'),
      randomizer: e(['bag7', 'random', 'drill'] as const, 'bag7'),
      drillPieces: z.array(z.enum(['I', 'O', 'T', 'S', 'Z', 'J', 'L'])).catch(['T']).default(['T']),
      allSpin: b(false),
    })
    .prefault({}),
  setup: z
    .object({
      lastMode: e(MODE_IDS, 'marathon'),
      /** What each mode is set to, as a variant id ("soft+length.short"). */
      variants: z.record(z.string(), z.string()).catch({}).default({}),
      /** Worlds picked for single modes; the others are played in their own world, or in `stageId`. */
      worlds: z.record(z.string(), z.string()).catch({}).default({}),
      /** The power-ups that go along. */
      loadout: z
        .array(z.enum(ABILITY_IDS))
        .transform((ids) => [...new Set(ids)].slice(0, ABILITY_SLOTS))
        .catch([...DEFAULT_LOADOUT])
        .default([...DEFAULT_LOADOUT]),
      /** How hard the random challenges are to be that are dealt: 1 to 5, or 0 for any. */
      dealHard: e(['0', '1', '2', '3', '4', '5'] as const, '0'),
      stageId: z.string().catch('luminous-tide').default('luminous-tide'),
      /** 'stage' = stage default, 'shuffle', or a track id. */
      music: z.string().catch('stage').default('stage'),
      /** The player's level chosen for play (an id from creator.levels); '' = the world itself. */
      levelId: z.string().catch('').default(''),
    })
    .prefault({}),
  /** What the player made: levels (a world, its music and its blocks, under a name) and modes. */
  creator: z
    .object({
      levels: list((item) => {
        const parsed = customLevelSchema.safeParse(item);
        return parsed.success && parsed.data.id && parsed.data.stageId ? parsed.data : null;
      }),
      modes: list((item) => {
        const parsed = ownModeSchema.safeParse(item);
        return parsed.success ? parsed.data : null;
      }),
    })
    .prefault({}),
  developer: z
    .object({
      enabled: b(false),
      audioDashboard: b(false),
    })
    .prefault({}),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsSection = Exclude<keyof Settings, 'version'>;

export function defaultSettings(): Settings {
  return settingsSchema.parse({});
}

/** Brings any stored object (possibly older/corrupt) to the current schema. */
const ABILITY_ACTIONS = ['ability1', 'ability2', 'ability3'] as const;

/** Gives actions that are new their usual keys. One that the player already uses for something else stays theirs. */
function withKeysFor(actions: readonly InputAction[], bindings: unknown, defaults: Record<InputAction, string[]>): unknown {
  if (!bindings || typeof bindings !== 'object') return bindings;
  // Keys of the menus do not count: they mean something else there.
  const taken = new Set(Object.entries(bindings).flatMap(([action, keys]) => (action !== 'confirm' && action !== 'back' && Array.isArray(keys) ? (keys as unknown[]) : [])));
  return { ...bindings, ...Object.fromEntries(actions.map((a) => [a, defaults[a].filter((k) => !taken.has(k))])) };
}

export function migrateSettings(raw: unknown): { settings: Settings; migrated: boolean; valid: boolean } {
  if (raw === null || typeof raw !== 'object') return { settings: defaultSettings(), migrated: false, valid: raw === undefined || raw === null };
  const data = { ...(raw as Record<string, unknown>) };
  const from = typeof data.version === 'number' ? data.version : 0;
  // v2: the playfield stays still by default; camera shake and movement become opt-in.
  if (from < 2 && data.camera && typeof data.camera === 'object') data.camera = { ...(data.camera as Record<string, unknown>), shake: false, movementIntensity: 0 };
  // v3: background depth of field is off (it blurred the photographic horizons); it stays opt-in.
  if (from < 3 && data.graphics && typeof data.graphics === 'object') data.graphics = { ...(data.graphics as Record<string, unknown>), depthOfField: false };
  // v4: free play goes back to each world's own music (a track picked once in the Music Room
  // silently replaced every world's music).
  if (from < 4 && data.setup && typeof data.setup === 'object') data.setup = { ...(data.setup as Record<string, unknown>), music: 'stage' };
  // v5 turned on an "unlock every world" switch; since v7 nothing is locked at all and the switch
  // is gone (old saves still carry `setup.unlockAll`, which is dropped on parsing).
  // v6: one next piece is shown by default; saves still on the old default of five follow it.
  if (from < 6 && data.gameplay && typeof data.gameplay === 'object' && (data.gameplay as Record<string, unknown>).nextCount === 5) data.gameplay = { ...(data.gameplay as Record<string, unknown>), nextCount: 1 };
  const devices = [['keyboard', DEFAULT_KEYBOARD], ['gamepad', DEFAULT_GAMEPAD], ['xr', DEFAULT_XR]] as const;
  // v8: keys for the three power-ups.
  if (from < 8) for (const [device, defaults] of devices) data[device] = withKeysFor(ABILITY_ACTIONS, data[device], defaults);
  // v9: a key that mutes the game.
  if (from < 9) for (const [device, defaults] of devices) data[device] = withKeysFor(['mute'], data[device], defaults);
  // v10: Triangles got easier pieces. A save that knew only the first ones follows, with the length and speed chosen then.
  if (from < 10 && data.setup && typeof data.setup === 'object') {
    const setup = data.setup as { variants?: Record<string, unknown> };
    const chosen = setup.variants?.triangles;
    if (typeof chosen === 'string') data.setup = { ...setup, variants: { ...setup.variants, triangles: chosen.replace(/^standard/, 'strips') } };
  }
  if (from < 11) {
    // v11: where hard drops go through blocks is a choice, and with hexagons and triangles they do by themselves. Who had switched it on keeps it everywhere.
    const play = data.gameplay as Record<string, unknown> | undefined;
    if (play && typeof play === 'object') data.gameplay = { ...play, dropThrough: play.dropThrough === true ? 'always' : 'shapes' };
    // The rows of Triangles are half as high: its two sets of pieces go on under other ids, as it is another game.
    const setup = data.setup as { variants?: Record<string, unknown> } | undefined;
    const chosen = setup?.variants?.triangles;
    if (typeof chosen === 'string') data.setup = { ...setup, variants: { ...setup?.variants, triangles: chosen.replace(/^strips/, 'short').replace(/^standard/, 'long') } };
  }
  data.version = SETTINGS_VERSION;
  const parsed = settingsSchema.safeParse(data);
  if (!parsed.success) return { settings: defaultSettings(), migrated: false, valid: false };
  return { settings: parsed.data, migrated: from !== SETTINGS_VERSION, valid: true };
}
