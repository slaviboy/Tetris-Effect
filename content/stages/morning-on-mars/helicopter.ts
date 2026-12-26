import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, RingGeometry, Vector3 } from 'three/webgpu';
import { abs, atan, cos, float, length, mrt, positionGeometry, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { COPTER_STANDS, EDGE, calm, f, lampOn, marsOf, releaseMars, seenAt, smooth, sunOver, tick, v3 } from './air';
import { craftOf } from './craft';
import { Flight } from './flight';
import { inWorld, overCliff } from './place';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light it keeps near the board. */
  calm: z.number().min(0).max(1).default(0.85),
});
type Params = z.infer<typeof schema>;

/** Where it goes, metres from where it stands: a hop, and further and higher the more a clear was worth. All of it lies left of the board, and in the picture. */
export const HOPS = {
  low: [new Vector3(-0.3, 1.9, 0.1)],
  mid: [new Vector3(-0.5, 2.5, 0), new Vector3(-1.7, 2.9, -0.7)],
  wide: [new Vector3(-0.4, 3.2, -0.6), new Vector3(-2.5, 4, -2.2), new Vector3(-1.2, 3.4, -1.6)],
  /** At a QUAD it flies up over the cliff, halts there for a moment, and then out into the canyon and home again. */
  far: [new Vector3(-0.6, 3, -0.8), new Vector3(-3, 5.5, -6), new Vector3(-7, 6.6, -15.5), new Vector3(-4.6, 6.2, -8), new Vector3(-2, 3.2, -1.5)],
} as const;
/** How high it must be over a place (metres from where it stands) to clear the cliff. */
export const clear = (_x: number, z: number): number => overCliff(COPTER_STANDS.at.z + z);
/** No two flights are the same: the places of the nth one. */
export function varied(way: readonly Vector3[], n: number): readonly Vector3[] {
  const [side, high] = [0.75 + 0.5 * Math.abs(Math.sin(n * 2.4)), 0.95 + 0.1 * Math.abs(Math.cos(n * 1.7))];
  return way.map((q) => new Vector3(q.x * side, q.y * high, q.z));
}
/** The rotors turn so many times a second in flight, as far as an eye can tell: in truth forty-two, which is a disc. */
const TURNS = 7.3;
/** What Perseverance's microphone heard of its flights was a hum of this pitch (Hz): two blades that come by, forty-two times a second. */
export const HUM = 84;

/** Ingenuity, the little helicopter that came to Mars under the rover's belly: every clear sends it up. */
export const helicopterLayer: ComponentFactory<Params> = {
  type: 'marsHelicopter',
  version: 1,
  description: "NASA's helicopter Ingenuity: a clear sends it up, a QUAD over the cliff; then it comes home and sets down where it stood.",
  schema,
  async create(ctx, p) {
    const g = marsOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const dust = floatUniform(0.75);
    const craft = await craftOf(ctx, g, 'models/copter.glb', COPTER_STANDS, 90, { dust, brightness, presence, calm: p.calm });
    craft.root.name = 'helicopter';
    const flight = new Flight(clear);
    const blades = [craft.part('upper'), craft.part('lower')] as const;

    // A turning rotor is a disc one can see through, with a darker shadow of its blades in it.
    const [phase, blur] = [floatUniform(0), floatUniform(0)];
    const disc = new MeshBasicNodeMaterial();
    const from = v3(positionGeometry);
    const r = f(length(from.xy).div(0.605));
    const turn = f(atan(from.y, from.x));
    const smear = f(abs(cos(turn.sub(phase))).pow(7));
    const seen = seenAt(v3(positionWorld));
    // Whoever looks along the disc looks through more of it.
    const along = f(float(1).div(abs(seen.dir.y).max(0.16)).min(4));
    const share = f(smoothstep(1, 0.96, r).mul(smoothstep(0.04, 0.12, r)).mul(float(0.09).add(smear.mul(0.24))).mul(along).min(0.72));
    const lit = v3(vec3(0.86, 0.82, 0.78).mul(c.sky.mul(0.42).add(c.bounce.mul(0.12)).add(c.night.mul(0.12)).add(c.sun.mul(sunOver(g, f(float(EDGE))).mul(0.14)))).add(lampOn(g, seen.at, v3(vec3(0, 1, 0))).mul(0.05)));
    // Dust charges the blades that beat it, and in the dusk the thin air round them may glow, most of all at
    // their tips: so W. M. Farrell and others have worked it out (Planetary Science Journal, 2021).
    const corona = f(smoothstep(0.5, 0.94, r).mul(smoothstep(1, 0.95, r)).mul(0.62).add(smear.mul(r).mul(0.34)).mul(along.min(2.2)).mul(smoothstep(0.42, 0.12, g.day)));
    const cover = f(share.add(corona).min(0.9));
    const violet = v3(vec3(0.34, 0.4, 1.12).mul(corona));
    disc.colorNode = vec4(asShown(v3(lit.mul(share).add(violet).div(cover.max(0.001)).mul(brightness).mul(calm(seen.dir, p.calm))), 1.08).mul(presence), cover.mul(blur).mul(presence));
    disc.transparent = true;
    disc.depthWrite = false;
    disc.side = DoubleSide;
    disc.fog = false;
    disc.userData.ownNight = true;
    disc.mrtNode = mrt({ emissive: vec4(violet.mul(blur).mul(0.3).mul(presence), cover.mul(blur).mul(presence)) });
    const ring = new RingGeometry(0.02, 0.605, 48, 4);
    const discs = blades.map((b, i) => {
      const m = new Mesh(ring, disc);
      m.name = 'helicopter:rotor';
      m.rotation.x = -Math.PI / 2;
      m.position.y = b.position.y;
      m.renderOrder = 3 + i;
      m.frustumCulled = false;
      const turning = new Group();
      turning.add(m);
      b.parent!.add(turning);
      return m;
    });

    let [time, turned, sent] = [0, 0, 0];
    let heading = 0;
    /** What the music adds: it leans a little further into its way. */
    const sway = floatUniform(0);
    const send = (way: readonly Vector3[], stays: number): void => {
      if (ctx.uniforms.worldEvents.value < 0.05) return;
      flight.send(varied(way, ++sent), stays);
    };

    return {
      object: craft.root,
      reactive: { brightness, sway },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        time += dt;
        // Long steps would throw it past its places.
        for (let left = dt; left > 0; left -= 0.02) flight.step(Math.min(left, 0.02));
        const { at, lean } = flight;
        const up = smooth(0.02, 0.5, at.y);
        g.copterUp.value = at.y;
        g.wash.value.set(COPTER_STANDS.at.x + at.x, COPTER_STANDS.at.z + at.z, flight.spin ** 2 * smooth(2.6, 0.2, at.y) * (g.reduced ? 0.4 : 1));
        // In the air it hangs a little unquietly.
        const shake = up * (0.6 + sway.value * 0.8);
        const [x, y, zz] = [at.x + Math.sin(time * 1.13) * 0.05 * shake, at.y + Math.sin(time * 1.71 + 1) * 0.045 * shake, at.z + Math.cos(time * 0.97) * 0.05 * shake];
        craft.root.position.set(...inWorld(COPTER_STANDS.at.x + x, COPTER_STANDS.at.y + y, COPTER_STANDS.at.z + zz));
        craft.root.rotation.set(COPTER_STANDS.lean[0] * (1 - up) - lean.y + Math.sin(time * 1.9) * 0.012 * shake, heading, COPTER_STANDS.lean[1] * (1 - up) - lean.x + Math.cos(time * 1.6) * 0.012 * shake, 'YXZ');
        // It turns its cameras slowly to where it goes, and stands again as it stood.
        const goal = flight.flying && up > 0.5 ? Math.atan2(flight.speed.x, flight.speed.z + 1.6) * 0.8 : 0;
        heading += (goal - heading) * Math.min(1, dt * 0.9);
        turned += dt * TURNS * 2 * Math.PI * flight.spin ** 1.6;
        blades[0].rotation.y = turned;
        blades[1].rotation.y = -turned * 0.97 + 1.2;
        phase.value = turned * 0.31;
        const fast = smooth(0.45, 0.85, flight.spin);
        blur.value = fast;
        for (const b of blades) b.visible = fast < 0.6;
        for (const d of discs) d.visible = fast > 0.01;
        dust.value = 0.75 - 0.35 * smooth(0, 1, flight.spin);
        if (flight.spin > 0.05) {
          const [px, pz] = [COPTER_STANDS.at.x + at.x, COPTER_STANDS.at.z + at.z];
          ctx.sounds.drone?.('mars-helicopter', 0.34 * flight.spin ** 2 * Math.min(1, 9 / Math.hypot(px, pz, at.y)) * frame.presence, HUM * flight.spin * (1 + 0.012 * flight.speed.y), 0.1, Math.sin(Math.atan2(px, -pz)) * 1.2);
        }
      },
      onGameEvent(e) {
        if (e.kind === 'clear') {
          if (e.lines >= 4 || e.perfectClear) send(HOPS.far, 0.9);
          else send(e.lines === 3 ? HOPS.wide : e.lines === 2 || e.combo > 2 ? HOPS.mid : HOPS.low, e.lines === 1 ? 2.4 : 1.6);
        } else if (e.kind === 'gameOver') flight.call();
      },
      onCall(call) {
        if (call.action === 'pass' || call.action === 'reveal') {
          if (!flight.flying) send(call.action === 'reveal' ? HOPS.wide : HOPS.mid, 2);
        }
      },
      setPresence(v) {
        presence.value = v;
        craft.root.visible = v > 1e-3;
      },
      dispose() {
        disc.dispose();
        ring.dispose();
        craft.dispose();
        releaseMars(ctx);
      },
    };
  },
};
