import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';

export interface CameraSettings {
  zoom: number;
  distance: number;
  fov: number;
  /** Hard drops and clears shake the camera; off by default. */
  shake: boolean;
  /** Special events do (explosions, earthquakes): rare, and on by default. */
  eventShake: boolean;
  shakeIntensity: number;
  movementIntensity: number;
  reducedMotion: boolean;
}

/** What has to fit into the picture, in units of the board's space. */
export interface CameraFrame {
  readonly width: number;
  readonly height: number;
  /** How far its middle is above the middle of the well. */
  readonly centre: number;
  /** Air round it: 1 is none. */
  readonly margin: number;
}

/** Shares of the picture (0 to 1) that are kept free at its edges, for what lies over it there. */
export interface CameraInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Stage-authored framing; angles are bounded so the playfield always stays readable. */
export interface CameraPreset {
  /** Degrees of downward/upward tilt (positive = camera above, looking down). */
  pitch: number;
  /** Degrees of horizontal orbit. */
  yaw: number;
  /** Slow idle sway amplitude in degrees. */
  sway: number;
  /** Vertical offset of the look target, in cells. */
  targetY: number;
}

export const DEFAULT_CAMERA_PRESET: CameraPreset = { pitch: 4, yaw: 0, sway: 0.6, targetY: 0 };

const MAX_PITCH = 12;
const MAX_YAW = 14;

/**
 * Frames the board (plus hold/next pods) for any aspect ratio. User zoom is clamped so the
 * whole playfield remains visible. Adds beat emphasis, event push-ins and trauma shake.
 */
export class CameraRig {
  readonly camera: PerspectiveCamera;
  settings: CameraSettings = { zoom: 1, distance: 0, fov: 42, shake: false, eventShake: true, shakeIntensity: 0.6, movementIntensity: 0, reducedMotion: false };
  preset: CameraPreset = DEFAULT_CAMERA_PRESET;
  private presetFrom: CameraPreset = DEFAULT_CAMERA_PRESET;
  private presetBlend = 1;
  private trauma = 0;
  private push = 0;
  private aspect = 16 / 9;
  private readonly target = new Vector3();
  private readonly frame: { -readonly [K in keyof CameraFrame]: CameraFrame[K] };
  /** Room at the edges of the picture that the board leaves free. */
  insets: CameraInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(frame: CameraFrame) {
    this.frame = { ...frame };
    this.camera = new PerspectiveCamera(42, 16 / 9, 0.1, 2000);
  }

  /** What has to fit into the picture: wider wells and those that go round need more room. The camera moves there over a moment (an endless `dt` puts it there at once). */
  setFrame(to: CameraFrame, dt: number): void {
    const { frame } = this;
    const k = 1 - Math.exp(-dt / 0.25);
    for (const key of ['width', 'height', 'centre'] as const) frame[key] = Math.abs(to[key] - frame[key]) < 0.01 ? to[key] : frame[key] + (to[key] - frame[key]) * k;
    frame.margin = to.margin;
  }

  setAspect(aspect: number): void {
    this.aspect = Math.max(0.3, aspect);
    this.camera.aspect = this.aspect;
  }

  /** Smoothly blends to a new stage preset over ~1.5 s. */
  transitionTo(preset: CameraPreset): void {
    this.presetFrom = this.currentPreset();
    this.preset = preset;
    this.presetBlend = 0;
  }

  private currentPreset(): CameraPreset {
    const t = MathUtils.smootherstep(this.presetBlend, 0, 1);
    const a = this.presetFrom;
    const b = this.preset;
    return {
      pitch: MathUtils.lerp(a.pitch, b.pitch, t),
      yaw: MathUtils.lerp(a.yaw, b.yaw, t),
      sway: MathUtils.lerp(a.sway, b.sway, t),
      targetY: MathUtils.lerp(a.targetY, b.targetY, t),
    };
  }

  /** Adds screen shake (0..1); scaled by settings, ignored under reduced motion. */
  addTrauma(amount: number): void {
    if (!this.settings.shake || this.settings.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount * this.settings.shakeIntensity);
  }

  /** The jolt of a special event (0..1), which has a switch of its own. */
  addEventTrauma(amount: number): void {
    if (!this.settings.eventShake || this.settings.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** A short dolly-in for big moments (QUAD, perfect clear). */
  addPush(amount: number): void {
    if (this.settings.reducedMotion) return;
    this.push = Math.min(1, this.push + amount * this.settings.movementIntensity);
  }

  /** Distance at which the full frame (board + pods) fits with the given margin. */
  fitDistance(fovDeg: number, margin: number): number {
    const tanHalf = Math.tan(MathUtils.degToRad(fovDeg) / 2);
    const { insets, frame } = this;
    const dh = ((frame.height / 2) * margin) / (tanHalf * (1 - insets.top - insets.bottom));
    const dw = ((frame.width / 2) * margin) / (tanHalf * this.aspect * (1 - insets.left - insets.right));
    return Math.max(dh, dw);
  }

  update(dt: number, time: number, beatPulse: number): void {
    const s = this.settings;
    this.presetBlend = Math.min(1, this.presetBlend + dt / 1.5);
    const preset = this.currentPreset();
    const fov = MathUtils.clamp(s.fov, 30, 70);
    this.camera.fov = fov;
    // Fit with comfortable margin, then apply zoom; never closer than the tight fit.
    const comfortable = this.fitDistance(fov, this.frame.margin);
    const tight = this.fitDistance(fov, 1.0);
    let dist = Math.max(tight, comfortable / MathUtils.clamp(s.zoom, 0.8, 1.25)) + s.distance;
    const motion = s.reducedMotion ? 0 : s.movementIntensity;
    dist *= 1 - beatPulse * 0.006 * motion - this.push * 0.035;

    const pitch = MathUtils.clamp(preset.pitch, -MAX_PITCH, MAX_PITCH);
    const swayYaw = Math.sin(time * 0.13) * preset.sway * motion;
    const swayPitch = Math.sin(time * 0.09 + 1.3) * preset.sway * 0.5 * motion;
    const yaw = MathUtils.clamp(preset.yaw + swayYaw, -MAX_YAW, MAX_YAW);
    const pr = MathUtils.degToRad(pitch + swayPitch);
    const yr = MathUtils.degToRad(yaw);
    // The frame stands in the middle of the room that is left, which need not be the middle of the picture.
    const { insets } = this;
    const high = 2 * dist * Math.tan(MathUtils.degToRad(fov) / 2);
    const x = ((insets.right - insets.left) / 2) * high * this.aspect;
    const y = preset.targetY + this.frame.centre + ((insets.top - insets.bottom) / 2) * high;
    this.target.set(x, y, 0);
    this.camera.position.set(x + Math.sin(yr) * Math.cos(pr) * dist, y + Math.sin(pr) * dist, Math.cos(yr) * Math.cos(pr) * dist);

    // Trauma shake (squared for a natural falloff), applied as small offsets.
    if (this.trauma > 0) {
      const k = this.trauma * this.trauma;
      const n = (f: number, o: number) => Math.sin(time * f + o) * Math.sin(time * f * 0.61 + o * 2.3);
      this.camera.position.x += n(47, 0.1) * 0.12 * k;
      this.camera.position.y += n(53, 1.7) * 0.12 * k;
      this.target.x += n(41, 2.9) * 0.05 * k;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
    this.push = Math.max(0, this.push - dt * 2.2);
    this.camera.lookAt(this.target);
    this.camera.near = Math.max(0.1, dist * 0.05);
    this.camera.far = dist * 60 + 500;
    this.camera.updateProjectionMatrix();
  }
}
