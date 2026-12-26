import { Color, FogExp2, MathUtils, Vector3 } from 'three/webgpu';
import type { AudioFeatures, BeatEvent } from '../../audio/analysis/features';
import type { EnvironmentContext, GameSignals, QualityInfo, StageAssets, StageGameEvent, ViewInfo } from '../../sdk/types';
import type { StageManifest } from '../../stages/schema';
import { resolveBlockPreset, type BlockMaterialPreset } from '../materials/blockPresets';
import { frameUniforms } from '../shaders/uniforms';
import type { RenderSystem } from '../renderer/RenderSystem';
import { reducedMotion } from '../../settings/store';
import { emitStormSound, emitWeather, emitWorldSound, setWorldDrone, setWorldRoar } from '../../audio/worldSounds';
import { environmentUniforms } from '../shaders/environmentUniforms';
import { createGround } from './ground';
import { NEUTRAL_LEVELS, type BackgroundLevels } from './living/intensity';
import { EnvironmentMusicDirector, MUSIC_DRIVES, createMusicDrive } from './living/musicDirector';
import { PLAY_KICK, decayKick, kickOf, kickScale, liftDrive } from './living/playKick';
import { daylightShown, daylightTarget, easeDaylight, installDaylight } from './daylight';
import { sameQuality } from './quality';
import { StageEnvironment, type BuildPause } from './StageEnvironment';
import type { ReactivitySettings } from './reactivity';

interface Active {
  readonly env: StageEnvironment;
  /** -1 fading out, +1 fading in, 0 steady. */
  direction: number;
}

const DEFAULT_FOG = { color: '#05040f', density: 0.002 };

/**
 * Owns stage environments in the scene: preparation (build + shader warm-up), activation with
 * a crossfade of world, lighting, camera, grade and fog, per-frame updates and disposal.
 */
export class EnvironmentHost {
  private readonly active: Active[] = [];
  private readonly prepared = new Map<string, StageEnvironment>();
  /** Worlds on screen whose place in the cache a newer build has taken: disposed when they have faded out. */
  private readonly replaced = new Set<StageEnvironment>();
  private transitionSeconds = 2.5;
  current: StageEnvironment | null = null;
  reactivity: ReactivitySettings = {
    enabled: true,
    preset: 'cinematic',
    strength: 1,
    bassSensitivity: 1,
    trebleSensitivity: 1,
    beatSensitivity: 1,
    particleResponse: 1,
    environmentResponse: 1,
    lightingResponse: 1,
  };
  private fog = new FogExp2(DEFAULT_FOG.color, DEFAULT_FOG.density);
  private fogFrom = { color: new Color(DEFAULT_FOG.color), density: DEFAULT_FOG.density };
  private fogTo = { color: new Color(DEFAULT_FOG.color), density: DEFAULT_FOG.density };
  private fogBlend = 1;
  /** Maximum number of built environments kept (current + preloaded). */
  cacheLimit = 2;
  /** World tremors requested by stage components (ctx.shakeWorld), in frame-clock seconds. */
  private readonly shakes: { start: number; strength: number; seconds: number; phase: number }[] = [];
  private clock = 0;
  /** The Environment Music Director: one interpretation of the music shared by every world (SDK 1.7). */
  readonly music = new EnvironmentMusicDirector();
  /** Background intensity levels (Settings → World), set with setBackground. */
  levels: BackgroundLevels = NEUTRAL_LEVELS;
  /** Comfort settings the music director follows. */
  private comfort = { flashReduction: false, reducedMotion: false };
  /** The player's kick on the world (see living/playKick.ts) and the music drives lifted by it. */
  private playKick = 0;
  private readonly lifted = createMusicDrive();
  /** A game is being played (set each frame by the renderer): without one the worlds show in full light. */
  playing = false;
  /** Lines cleared in the game being played, and the seconds it has run (set each frame by the renderer). */
  runLines = 0;
  runSeconds = 0;
  /** The light the run has earned so far (0 night .. 1 day), eased; see daylight.ts. */
  private daylight = 1;
  /** The game signals with the run's daylight added, reused every frame. */
  private readonly signals = {} as { -readonly [K in keyof GameSignals]: GameSignals[K] };
  private daylightCheck = 0;

  constructor(private readonly render: RenderSystem) {
    render.scene.fog = this.fog;
    this.view = this.createView();
  }

  /** The desktop view for components (EnvironmentContext.view). */
  readonly view: ViewInfo;

  private createView(): ViewInfo {
    const v = new Vector3();
    const corners = [[-5, -10], [5, -10], [-5, 10], [5, 10]] as const;
    return {
      boardRect: (margin = 0) => {
        const cam = this.render.cameraRig.camera;
        cam.updateMatrixWorld();
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const [x, y] of corners) {
          v.set(x, y, 0.5).applyMatrix4(this.render.boardRoot.matrixWorld).project(cam);
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
          y0 = Math.min(y0, v.y);
          y1 = Math.max(y1, v.y);
        }
        return { x0: x0 - margin, y0: y0 - margin, x1: x1 + margin, y1: y1 + margin };
      },
      toWorld: (ndcX, ndcY, distance, out) => {
        const cam = this.render.cameraRig.camera;
        cam.updateMatrixWorld();
        out.set(ndcX, ndcY, 0.5).unproject(cam).sub(cam.position).normalize();
        return out.multiplyScalar(distance).add(cam.position);
      },
      cameraPosition: (out) => out.copy(this.render.cameraRig.camera.position),
    };
  }

  /** Applies Background intensity levels and the comfort settings the music director follows. */
  setBackground(levels: BackgroundLevels, comfort: { flashReduction: boolean; reducedMotion: boolean }): void {
    this.levels = levels;
    this.comfort = comfort;
    const u = environmentUniforms.level;
    u.animation.value = levels.animation;
    u.music.value = levels.music;
    u.particles.value = levels.particles;
    u.lighting.value = levels.lighting;
    u.events.value = levels.events;
    u.creatures.value = levels.creatures;
    u.atmosphere.value = levels.atmosphere;
  }

  /**
   * Builds a stage environment off-scene and precompiles its shaders. Cached by stage id, for one
   * set of quality settings. A build the settings changed under is no use to anyone: it comes back
   * disposed, and is to be asked for again. `pause` is awaited between its steps; when that
   * rejects, the build is given up with the same error.
   */
  async prepare(manifest: StageManifest, assets: StageAssets, quality: QualityInfo, onProgress?: (fraction: number) => void, pause?: BuildPause): Promise<StageEnvironment> {
    const cached = this.prepared.get(manifest.id);
    if (cached && sameQuality(cached.ctx.quality, quality)) return cached;
    const ctx: EnvironmentContext = {
      stageId: manifest.id,
      scene: this.render.scene,
      quality,
      uniforms: frameUniforms,
      assets,
      bursts: this.render.bursts,
      palette: manifest.palette,
      ground: createGround(-14),
      sounds: { emit: emitWorldSound, drone: setWorldDrone, roar: setWorldRoar, weather: emitWeather, storm: emitStormSound },
      shakeWorld: (strength, seconds) => {
        if (this.current?.manifest.id === manifest.id) this.shakeWorld(strength, seconds);
      },
      view: this.view,
    };
    const env = await StageEnvironment.build(manifest, ctx, (f) => onProgress?.(f * 0.85), undefined, pause);
    try {
      await pause?.();
    } catch (err) {
      env.dispose();
      throw err;
    }
    // Every material of the world answers the daylight (before its shaders are compiled).
    installDaylight(env.group);
    // The `wave` action: a front from the music, only for the world on screen.
    env.onWave = (strength) => {
      if (this.current === env) this.render.worldSignals.musicFront(strength, this.clock);
    };
    // Compile its shaders in the background before it is ever shown (the group stays at
    // near-zero presence; precompile ignores visibility).
    env.setPresence(0.0001);
    this.render.worldRoot.add(env.group);
    try {
      await this.render.precompile(env.group);
      if (this.render.currentSettings?.graphics.blockStyle !== 'classic') {
        const preset = resolveBlockPreset(manifest.blocks.material, manifest.blocks.overrides as Partial<BlockMaterialPreset>);
        await this.render.board.preparePreset(preset, (root) => this.render.precompile(root));
      }
    } catch (err) {
      console.warn('[env] shader precompile failed (will compile on first use)', err);
    }
    if (!this.active.some((a) => a.env === env)) {
      env.group.removeFromParent();
      env.setPresence(0);
    }
    onProgress?.(1);
    if (!sameQuality(quality, this.render.quality())) {
      env.dispose();
      return env;
    }
    const older = this.prepared.get(manifest.id);
    if (older && this.active.some((a) => a.env === older)) this.replaced.add(older);
    else older?.dispose();
    this.prepared.set(manifest.id, env);
    this.evict(manifest.id);
    return env;
  }

  private evict(keep: string): void {
    while (this.prepared.size > this.cacheLimit) {
      const victim = [...this.prepared.entries()].find(([id, env]) => id !== keep && !this.active.some((a) => a.env === env));
      if (!victim) break;
      victim[1].dispose();
      this.prepared.delete(victim[0]);
    }
  }

  /** Drops cached environments that aren't on screen (quality change, memory). */
  clearCache(): void {
    for (const [id, env] of this.prepared) {
      if (!this.active.some((a) => a.env === env)) {
        env.dispose();
        this.prepared.delete(id);
      }
    }
  }

  get preparedIds(): string[] {
    return [...this.prepared.keys()];
  }

  /** Environments in the scene (on screen or still fading out). */
  get activeCount(): number {
    return this.active.length;
  }

  /** Makes `env` the visible stage. `seconds` = crossfade length (0 = cut). */
  activate(env: StageEnvironment, seconds = 2.5, blockGeometry?: (id: string) => void): void {
    if (this.current === env) return;
    this.transitionSeconds = Math.max(0.0001, seconds);
    for (const a of this.active) if (a.env !== env) a.direction = -1;
    const existing = this.active.find((a) => a.env === env);
    if (existing) existing.direction = 1;
    else {
      this.render.worldRoot.add(env.group);
      this.active.push({ env, direction: 1 });
    }
    if (seconds <= 0.001) {
      env.setPresence(1);
      for (const a of this.active) if (a.env !== env) a.env.setPresence(0);
    }
    this.current = env;
    this.applyLook(env.manifest, seconds > 0.001);
    // How this world's clear fronts travel.
    const w = env.manifest.clearWave;
    const far = Math.max(w.near * 1.5, w.far);
    frameUniforms.waveShape.value.set(w.near, 1 / Math.log(far / w.near), 1 / w.travel);
    this.render.worldSignals.worldStrength = w.strength;
    void blockGeometry;
    if (seconds > 0.6) this.render.feedback.stageTransition(env.manifest.palette, env.manifest.effects.transition, seconds);
  }

  private applyLook(m: StageManifest, smooth: boolean): void {
    const r = this.render;
    r.lights.transitionTo(m.lighting);
    if (!smooth) r.lights.update(10, 0, 0, 0);
    r.cameraRig.transitionTo({ pitch: m.camera.pitch, yaw: m.camera.yaw, sway: m.camera.sway, targetY: m.camera.targetY });
    r.post.setGrade({ exposure: m.grade.exposure, saturation: m.grade.saturation, contrast: m.grade.contrast, tint: m.grade.tint, vignette: m.grade.vignette, bloomThreshold: m.grade.bloomThreshold, bloomRadius: m.grade.bloomRadius });
    r.setToneMapping(m.grade.toneMapping, m.grade.exposure);
    r.scene.environmentIntensity = m.grade.envIntensity;
    const preset: BlockMaterialPreset = resolveBlockPreset(m.blocks.material, m.blocks.overrides as Partial<BlockMaterialPreset>);
    r.setStageBlocks(preset, m.blocks.palette ?? null, m.blocks.geometry);
    const accent = new Color(m.palette.accent).convertSRGBToLinear();
    const plate = new Color(m.palette.plate).convertSRGBToLinear();
    r.board.setAccent([accent.r, accent.g, accent.b], [plate.r, plate.g, plate.b]);
    this.fogFrom = { color: this.fog.color.clone(), density: this.fog.density };
    const target = m.fog ?? { color: m.palette.fog, density: DEFAULT_FOG.density };
    this.fogTo = { color: new Color(target.color), density: target.density };
    this.fogBlend = smooth ? 0 : 1;
    if (!smooth) {
      this.fog.color.copy(this.fogTo.color);
      this.fog.density = this.fogTo.density;
    }
    if (m.backdrop) {
      const t = new Color(m.backdrop.top).convertSRGBToLinear();
      const b = new Color(m.backdrop.bottom).convertSRGBToLinear();
      const g = new Color(m.backdrop.glow).convertSRGBToLinear();
      r.backdrop.setColors([t.r, t.g, t.b], [b.r, b.g, b.b], [g.r, g.g, g.b]);
    }
  }

  /** Returns to the neutral backdrop (no stage). */
  deactivate(seconds = 1): void {
    this.transitionSeconds = Math.max(0.0001, seconds);
    for (const a of this.active) a.direction = -1;
    this.current = null;
  }

  /**
   * One frame of every world on screen. `musicActive`: real music is playing (not the silent
   * metronome stand-in), so the music director interprets it; otherwise the worlds rest calmly.
   */
  update(dt: number, time: number, audio: Readonly<AudioFeatures>, beats: readonly BeatEvent[], game: GameSignals, musicActive = true): void {
    const lead = this.current;
    const cues = this.music.update(dt, time, audio, beats, {
      active: musicActive && this.reactivity.enabled,
      flashReduction: this.comfort.flashReduction,
      reducedMotion: this.comfort.reducedMotion,
      beatsPerBar: lead?.manifest.music.beatsPerBar ?? 4,
      phraseBars: lead?.living.phraseBars ?? lead?.manifest.phraseBars ?? 4,
    });
    // What the player does lifts the music's drives for a moment: the world answers play as well.
    this.playKick = decayKick(this.playKick, dt);
    const kick = this.playKick * kickScale(this.levels, this.comfort);
    const drive = liftDrive(this.music.drive, kick, this.lifted);
    environmentUniforms.play.value = kick;
    // Every run begins at night; the light comes up with its progress, and play lifts it for a moment.
    this.daylight = easeDaylight(this.daylight, daylightTarget(game.progress, this.playing, this.runLines, this.runSeconds), dt);
    environmentUniforms.daylight.value = daylightShown(this.daylight, kick);
    // Layers can bind the same light (`game.daylight`, `game.night`): the eased value, without the kick.
    Object.assign(this.signals, game);
    this.signals.daylight = this.daylight;
    const signals: GameSignals = this.signals;
    // Layers may add objects after they were built (late loads, spawned props): grade those too.
    if (time - this.daylightCheck > 2) {
      this.daylightCheck = time;
      for (const a of this.active) installDaylight(a.env.group);
    }
    const mu = environmentUniforms.music;
    const level = this.levels.music;
    for (const k of MUSIC_DRIVES) (mu[k] as { value: number }).value = k === 'phrase' || k === 'calm' ? drive[k] : drive[k] * level;
    const step = dt / this.transitionSeconds;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i] as Active;
      if (a.direction !== 0) {
        const next = MathUtils.clamp(a.env.presence + step * a.direction, 0, 1);
        a.env.setPresence(MathUtils.smoothstep(next, 0, 1) === next ? next : next);
        if (next >= 1 && a.direction > 0) a.direction = 0;
        if (next <= 0 && a.direction < 0) {
          a.env.group.removeFromParent();
          this.active.splice(i, 1);
          if (this.replaced.delete(a.env)) a.env.dispose();
          continue;
        }
      }
      const frame = { time, dt, audio, game: signals, presence: a.env.presence, music: drive, levels: this.levels };
      for (const c of cues) a.env.onMusicCue(c);
      a.env.update(frame, this.reactivity);
      for (const b of beats) a.env.onBeat({ beat: b.beat, bar: b.bar, beatInBar: b.beatInBar, downbeat: b.downbeat, time: b.time });
    }
    if (this.fogBlend < 1) {
      this.fogBlend = Math.min(1, this.fogBlend + dt / Math.max(0.3, this.transitionSeconds));
      this.fog.color.copy(this.fogFrom.color).lerp(this.fogTo.color, this.fogBlend);
      this.fog.density = MathUtils.lerp(this.fogFrom.density, this.fogTo.density, this.fogBlend);
    }
    frameUniforms.fogDensity.value = this.fog.density;
    this.clock = time;
    this.applyShake(time);
    const stagePresence = this.current?.presence ?? 0;
    this.render.backdrop.group.visible = stagePresence < 0.999;
  }

  onGameEvent(event: StageGameEvent): void {
    this.playKick = Math.min(PLAY_KICK.max, this.playKick + kickOf(event));
    for (const a of this.active) a.env.onGameEvent(event);
  }

  /** Starts a world tremor (see EnvironmentContext.shakeWorld). */
  shakeWorld(strength: number, seconds: number): void {
    if (!(strength > 0) || !(seconds > 0)) return;
    this.shakes.push({ start: this.clock, strength: Math.min(1, strength), seconds: Math.min(10, Math.max(0.3, seconds)), phase: Math.random() * 6.283 });
    if (this.shakes.length > 4) this.shakes.shift();
  }

  /**
   * Tilts and lifts the world root (never the board, lights or camera): a low sway that decays
   * over the tremor and a short high shudder at its onset, at most a few tenths of a degree.
   */
  private applyShake(time: number): void {
    const root = this.render.worldRoot;
    const s = this.render.currentSettings;
    const scale = this.render.presenter || (s && reducedMotion(s)) ? 0 : (s?.accessibility.screenEffects ?? 1);
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let lift = 0;
    for (let i = this.shakes.length - 1; i >= 0; i--) {
      const k = this.shakes[i] as { start: number; strength: number; seconds: number; phase: number };
      const t = time - k.start;
      if (t > k.seconds || t < -1) {
        this.shakes.splice(i, 1);
        continue;
      }
      if (t < 0) continue;
      const onset = Math.min(1, t / 0.06);
      const sway = k.strength * onset * Math.exp((-3.2 * t) / k.seconds) * (1 - MathUtils.smoothstep(t, k.seconds * 0.8, k.seconds));
      const shudder = k.strength * onset * Math.exp(-t / 0.3);
      pitch += 0.0034 * sway * Math.sin(t * 9.4 + k.phase) + 0.0011 * shudder * Math.sin(t * 71 + k.phase * 2);
      roll += 0.0042 * sway * Math.sin(t * 6.9 + k.phase * 1.7) + 0.0009 * shudder * Math.sin(t * 83 + k.phase);
      yaw += 0.0008 * shudder * Math.sin(t * 59 + k.phase * 3);
      lift += 0.04 * shudder * Math.sin(t * 64 + k.phase);
    }
    root.rotation.set(pitch * scale, yaw * scale, roll * scale);
    root.position.y = lift * scale;
  }

  dispose(): void {
    for (const env of this.prepared.values()) env.dispose();
    for (const a of this.active) if (![...this.prepared.values()].includes(a.env)) a.env.dispose();
    this.prepared.clear();
    this.replaced.clear();
    this.active.length = 0;
  }
}
