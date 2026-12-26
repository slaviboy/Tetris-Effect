import { Vector2, Vector3 } from 'three/webgpu';

/** How it flies: metres and seconds. The air of Mars is as thin as ours thirty kilometres up, so it lifts gently and leans far. */
const FLIES = { spinUp: 0.9, spinDown: 2.6, most: 2.6, climbs: 1.5, sinks: 0.6, quick: 1.5, answers: 2.1, leans: 0.085, over: 1.05 } as const;

/**
 * A flight of the little helicopter: its rotors come up to speed, it lifts, visits one place after
 * another, comes home and sets down where it stood. New places while it is in the air only change its way.
 */
export class Flight {
  /** Metres from where it stands (right, up, towards the viewer), and metres a second. */
  readonly at = new Vector3();
  readonly speed = new Vector3();
  /** 0 the rotors stand .. 1 they turn as fast as in flight. */
  spin = 0;
  /** Radians it leans: to its right, and forwards (away from the viewer). */
  readonly lean = new Vector2();
  private way: readonly Vector3[] = [];
  private stays = 1;
  private left = 0;
  private readonly want = new Vector3();
  private readonly push = new Vector3();

  constructor(
    /** How high it must be over a place (metres from where it stands) to clear what is there. */
    private readonly least: (x: number, z: number) => number = () => 0,
  ) {}

  get flying(): boolean {
    return this.way.length > 0 || this.at.y > 0;
  }

  /** Off to these places, some seconds at each. */
  send(way: readonly Vector3[], stays: number): void {
    this.way = way;
    this.stays = stays;
    this.left = stays;
  }

  /** Back home from wherever it is. */
  call(): void {
    this.way = [];
  }

  step(dt: number): void {
    this.spin = this.flying ? Math.min(1, this.spin + dt / FLIES.spinUp) : Math.max(0, this.spin - dt / FLIES.spinDown);
    if (!this.flying || (this.at.y === 0 && this.spin < 0.9)) {
      this.lean.multiplyScalar(Math.max(0, 1 - dt * 4));
      return;
    }
    const { at, speed, want } = this;
    let down: number = FLIES.climbs;
    const next = this.way[0];
    if (next) {
      want.copy(next);
      if (at.distanceTo(next) < 0.45) {
        this.left -= dt;
        if (this.left < 0) {
          this.way = this.way.slice(1);
          this.left = this.stays;
        }
      }
    } else {
      // First over the place, then straight down on it.
      const off = Math.hypot(at.x, at.z);
      want.set(0, off < 0.1 ? -0.4 : Math.max(FLIES.over, Math.min(at.y, FLIES.over + off * 0.5)), 0);
      if (off < 0.1) down = FLIES.sinks;
    }
    // Over a cliff it stays high; and before it, it climbs first.
    const least = this.least(at.x, at.z);
    want.y = Math.max(want.y, least);
    want.sub(at).multiplyScalar(FLIES.quick);
    if (at.y < least - 0.1) want.x = want.z = 0;
    const level = Math.hypot(want.x, want.z);
    if (level > FLIES.most) {
      want.x *= FLIES.most / level;
      want.z *= FLIES.most / level;
    }
    want.y = Math.max(-down, Math.min(FLIES.climbs, want.y));
    // Close to the ground it stays over its place: the legs must not drag.
    if (at.y < 0.35 && next) {
      want.x *= at.y / 0.35;
      want.z *= at.y / 0.35;
    }
    this.push.copy(want).sub(speed).multiplyScalar(FLIES.answers);
    speed.addScaledVector(this.push, dt);
    at.addScaledVector(speed, dt);
    if (at.y <= 0) {
      at.y = 0;
      speed.set(0, 0, 0);
      if (!this.way.length) at.set(0, 0, 0);
    }
    const t = Math.min(1, dt * 5);
    this.lean.x += ((this.push.x + speed.x * 0.5) * FLIES.leans - this.lean.x) * t;
    this.lean.y += ((-this.push.z - speed.z * 0.5) * FLIES.leans - this.lean.y) * t;
  }
}
