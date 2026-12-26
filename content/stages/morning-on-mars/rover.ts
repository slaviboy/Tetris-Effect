import { Vector3 } from 'three/webgpu';
import { floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { COPTER_STANDS, ROVER_STANDS, marsOf, releaseMars, smooth, sunward, tick, type Stand } from './air';
import { craftOf } from './craft';
import { EYE, METRE, UP } from './place';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light the rover keeps near the board. */
  calm: z.number().min(0).max(1).default(0.8),
});
type Params = z.infer<typeof schema>;

/** The joint of its head, in its own metres, and how far it can turn and nod (radians). */
export const HEAD = { at: [-0.557, 1.922, 0.713], turns: 2.9, nods: [-0.75, 0.55] } as const;
/** Where its lamp sits on the arm, and the place on the ground the lamp looks at. */
export const LAMP = { at: [0.27, 1.78, 2.15], to: [0.2, 0, 3.05] } as const;

/** From a machine's own metres to those of the place (the small lean of the ground left out). */
export function onSite(stand: Stand, own: readonly [number, number, number], out = new Vector3()): Vector3 {
  const [c, s] = [Math.cos(stand.turn), Math.sin(stand.turn)];
  return out.set(stand.at.x + own[0] * c + own[2] * s, stand.at.y + own[1], stand.at.z + own[2] * c - own[0] * s);
}

/** How the head must turn (to its left) and nod (down) to look at a place. Radians. */
export function lookAt(stand: Stand, place: Vector3): readonly [turn: number, nod: number] {
  const [c, s] = [Math.cos(stand.turn), Math.sin(stand.turn)];
  const [dx, dy, dz] = [place.x - stand.at.x, place.y - stand.at.y, place.z - stand.at.z];
  const [x, y, z1] = [dx * c - dz * s - HEAD.at[0], dy - HEAD.at[1], dx * s + dz * c - HEAD.at[2]];
  const turn = Math.atan2(x, z1);
  return [Math.max(-HEAD.turns, Math.min(HEAD.turns, turn)), Math.max(HEAD.nods[0], Math.min(HEAD.nods[1], -Math.atan2(y, Math.hypot(x, z1))))];
}

/** An angle that follows where it is wanted without a jerk: it speeds up, and slows down before it is there. */
export class Joint {
  now: number;
  private speed = 0;

  constructor(
    at = 0,
    /** Radians a second at most, and how quickly it answers. */
    readonly most: number = 1.1,
    readonly quick: number = 2.6,
  ) {
    this.now = at;
  }

  step(to: number, dt: number): number {
    const want = Math.max(-this.most, Math.min(this.most, (to - this.now) * this.quick));
    this.speed += (want - this.speed) * Math.min(1, dt * this.quick * 2.4);
    this.now += this.speed * dt;
    return this.now;
  }
}

/** Where it looks when nothing happens: the sunrise, the cliff, the canyon, the ground before it, whoever plays. Metres. */
const IDLE = [new Vector3(-40, 12, -120), new Vector3(-9, 3, -15), new Vector3(60, 10, -140), new Vector3(1.2, 0, -6), new Vector3(0, 1.8, 0)] as const;

/** Perseverance: NASA's own model, standing beside its tracks. It turns its head to whatever happens. */
export const roverLayer: ComponentFactory<Params> = {
  type: 'marsRover',
  version: 1,
  description: "NASA's rover Perseverance: it looks at every landing, at its helicopter, and at the whirlwind of a QUAD; its lamp lights the ground at night.",
  schema,
  async create(ctx, p) {
    const g = marsOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const dust = floatUniform(1);
    const lamp = floatUniform(1);
    const craft = await craftOf(ctx, g, 'models/rover.glb', ROVER_STANDS, 26, { dust, brightness, presence, calm: p.calm });
    const [mast, head, dish, turret] = [craft.part('mast'), craft.part('head'), craft.part('dish'), craft.part('turret')];
    onSite(ROVER_STANDS, LAMP.at, g.lampAt.value);
    onSite(ROVER_STANDS, LAMP.to, g.lampTo.value);

    const first = lookAt(ROVER_STANDS, IDLE[4]);
    const [turns, nods, dishTurns, tool] = [new Joint(first[0]), new Joint(first[1], 0.7), new Joint(0, 0.16, 1), new Joint(0, 0.35, 1.2)];
    const target = new Vector3().copy(IDLE[4]);
    /** Seconds until it looks at something else of its own accord. */
    let wait = 6;
    let next = 0;
    let toolTo = 0;
    let toolWait = 11;
    let time = 0;
    const lookTo = (place: Vector3, long: number): void => {
      target.copy(place);
      wait = long;
    };
    craft.root.name = 'rover';

    return {
      object: craft.root,
      reactive: { brightness, lamp },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        time += dt;
        g.lampGain = Math.max(0, lamp.value);
        wait -= dt;
        // While the pillar of dust walks by, it follows it.
        if (g.devil.value > 0.15) {
          target.set(g.devilAt.value.x, 26, g.devilAt.value.z);
          wait = 2.5;
        } else if (wait <= 0) {
          next = (next + 1 + Math.floor(Math.abs(Math.sin(time * 7.3)) * 3)) % IDLE.length;
          lookTo(next === 0 ? sunward(8).multiplyScalar(200) : IDLE[next]!, 6 + Math.abs(Math.sin(time * 3.1)) * 7);
        }
        const [turn, nod] = lookAt(ROVER_STANDS, target);
        mast.rotation.y = turns.step(turn, dt);
        head.rotation.x = nods.step(nod, dt);
        // The dish follows the earth, slower than one can see; now and then it finds it again.
        dish.rotation.y = dishTurns.step(0.5 + 0.35 * Math.sin(time * 0.05), dt);
        toolWait -= dt;
        if (toolWait < 0) {
          toolWait = 13 + Math.abs(Math.sin(time)) * 9;
          toolTo = ((Math.floor(time / 9) % 5) - 2) * 0.42;
        }
        turret.rotation.y = tool.step(toolTo, dt);
        // A gust takes the dust off the deck; new dust comes slowly.
        const gone = smooth(0.25, 0.9, g.blow.value) * 0.9;
        dust.value += ((g.gustAge < 3 ? 1 - gone * 0.75 : 1) - dust.value) * Math.min(1, dt * (g.gustAge < 3 ? 2.2 : 0.035));
      },
      onGameEvent(e) {
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const column = 'column' in e && e.column !== undefined ? e.column : 5;
          if (g.devil.value < 0.15 && (e.kind === 'hardDrop' || wait < 3)) lookTo(new Vector3((column - 5) / METRE, (-9 - EYE[1]) / METRE + UP, -EYE[2] / METRE), 2.6);
        } else if (e.kind === 'clear') {
          // A clear sends a gust, and the helicopter flies: it looks after it.
          if (e.lines < 4) lookTo(new Vector3(COPTER_STANDS.at.x, 3.4, COPTER_STANDS.at.z), 5);
        } else if (e.kind === 'gameOver') lookTo(IDLE[4], 12);
      },
      setPresence(v) {
        presence.value = v;
        craft.root.visible = v > 1e-3;
      },
      dispose() {
        craft.dispose();
        releaseMars(ctx);
      },
    };
  },
};
