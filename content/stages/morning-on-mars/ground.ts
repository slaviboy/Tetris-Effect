import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, RingGeometry, type BufferGeometry, type Texture } from 'three/webgpu';
import { atan, float, floor, hash, length, mix, normalize, positionWorld, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, underWell, z, type ComponentFactory } from '@game/sdk';
import { COPTER_STANDS, FACTS, ROVER_STANDS, calm, f, marsOf, nearAir, nearLight, releaseMars, ringLight, seenAt, tick, v2, v3, v4, type F, type Mars, type Stand, type V2, type V3 } from './air';
import { picture } from './pictures';
import { EYE, METRE, NEAR, UP, WIND } from './place';

const schema = z.object({
  /** Share of its light the ground keeps straight before the viewer, under the board. */
  calm: z.number().min(0).max(1).default(0.55),
  /** How brightly the grains flash that a landing touches. */
  glitter: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

/** The rover's photographs show the ground as a camera on earth would: under the dusty sky of Mars it is redder. */
const RUST = [1.06, 0.79, 0.57] as const;
/** Metres to every side that the pictures of the shade under rover and helicopter reach. */
const SHADES = { rover: 3.2, copter: 1 } as const;

/** What of the sky's light is left on the ground beside something that stands there (metres; its picture was worked out by `build-mars.ts`). */
function under(map: Texture, half: number, stand: Stand, at: V3): F {
  const [c, s] = [Math.cos(stand.turn), Math.sin(stand.turn)];
  const [x, y] = [f(at.x.sub(stand.at.x)), f(at.z.sub(stand.at.z))];
  const spot = v2(vec2(x.mul(c).sub(y.mul(s)), x.mul(s).add(y.mul(c))).div(2 * half).add(0.5));
  return f(v4(texture(map, spot)).x);
}

/** Grains of sand that turn a face to the eye as the light of a landing comes by: 0..1. */
function grains(g: Mars, uv: V2): F {
  const cell = v2(floor(uv.mul(vec2(NEAR.width / 2.4, NEAR.height / 1.7))));
  const own = f(hash(cell.x.add(cell.y.mul(2137))));
  const when = f(hash(cell.x.mul(1.7).add(cell.y.mul(911)).add(13)));
  const turns = f(sin(g.time.mul(when.mul(5).add(4)).add(when.mul(60))).mul(0.5).add(0.5));
  return f(smoothstep(0.966, 0.998, own).mul(turns.mul(turns)));
}

/** Sand that the wind drags along the ground in long low streams: 0..1. Metres. */
export function streams(g: Mars, at: V3): F {
  const along = f(at.x.mul(WIND[0]).add(at.z.mul(WIND[1])));
  const across = f(at.x.mul(WIND[1]).sub(at.z.mul(WIND[0])));
  const bend = f(bakedNoise(v3(vec3(along.div(7).sub(g.carried.mul(0.03)), across.div(5), 1.7))));
  const n = (wide: number, long: number, pace: number, seed: number): F => f(bakedNoise(v3(vec3(along.sub(g.carried.mul(pace)).div(long), across.add(bend.mul(1.1)).div(wide), seed))));
  const body = f(n(0.5, 3.4, 1, 2.2).mul(0.7).add(n(0.17, 1.5, 1.25, 5.6).mul(0.45)).add(n(2.6, 9, 0.8, 8.1).mul(0.6)));
  const come = f(smoothstep(7, -7, along.sub(g.front)));
  // Under the rotors it flies off to all sides.
  const off = v2(at.xz.sub(g.wash.xy));
  const d = f(length(off).max(0.05));
  const rays = f(bakedNoise(v3(vec3(off.x.div(d).mul(1.9), off.y.div(d).mul(1.9), d.mul(0.55).sub(g.time.mul(2.3))))).add(0.25).max(0));
  const wash = f(rays.mul(smoothstep(3.4, 0.7, d)).mul(smoothstep(0.12, 0.5, d)).mul(g.wash.z).mul(1.6));
  return f(smoothstep(0.12, 0.85, body).mul(g.blow).mul(come.mul(0.75).add(0.25)).add(wash).min(1));
}

/**
 * The ground at the viewer's feet: a floor of Mars put together from scans that the team of Perseverance's
 * cameras has made from the rover's own photographs. The picture of it is painted for one eye, so it is as
 * sharp as those photographs wherever one looks; its light and its shadows are worked out live.
 */
export const groundLayer: ComponentFactory<Params> = {
  type: 'marsGround',
  version: 1,
  description: 'Sand, stones and wheel tracks before a layered cliff; light runs through the sand from every landing, and the wind drags sand over it.',
  schema,
  async create(ctx, p) {
    const g = marsOf(ctx);
    const group = new Group();
    group.name = 'ground';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const glitter = floatUniform(p.glitter);
    const [file, colour, lean, light, underRover, underCopter] = await Promise.all([
      ctx.assets.loadGLTF('models/ground.glb'),
      picture(ctx, 'ground-color', { color: true, fine: 4 }),
      picture(ctx, 'ground-lean', { fine: 2 }),
      picture(ctx, 'ground-light', { plain: true }),
      picture(ctx, 'rover-shade', { plain: true }),
      picture(ctx, 'copter-shade', { plain: true }),
    ]);
    let shape: BufferGeometry | undefined;
    file.scene.traverse((o) => {
      if ((o as Mesh).isMesh) shape = (o as Mesh).geometry;
    });
    if (!shape) throw new Error('models/ground.glb has no surface');

    const m = new MeshBasicNodeMaterial();
    m.name = 'mars-ground';
    const seen = seenAt(v3(positionWorld));
    const level = f(length(seen.from.xz).max(0.05));
    const uv = v2(vec2(atan(seen.from.x, seen.from.z.negate()).div((NEAR.side * Math.PI) / 180).mul(0.5).add(0.5), float(NEAR.to).sub(seen.from.y.div(level)).div(NEAR.to - NEAR.from)));
    const paint = v4(texture(colour, uv));
    const normal = v3(normalize(v4(texture(lean, uv)).xyz.mul(2).sub(1)));
    const lit = v4(texture(light, uv));
    const degrees = (v: F): F => f(v.mul(FACTS.stands[1]! - FACTS.stands[0]!).add(FACTS.stands[0]!));
    const shade = f(under(underRover, SHADES.rover, ROVER_STANDS, seen.at).mul(mix(under(underCopter, SHADES.copter, COPTER_STANDS, seen.at), 1, smoothstep(0, 0.9, g.copterUp))));
    const open = f(lit.z.mul(shade));
    const albedo = v3(paint.rgb.mul(vec3(...RUST)));
    let shown = nearLight(g, { albedo, normal, seen, beforeSun: degrees(f(lit.x)), beforeNight: degrees(f(lit.y)), open, low: f(normal.y.mul(-0.5).add(0.5).mul(shade)) });

    // The wind's sand lies over it like a thin veil, in the light it gets itself.
    const drag = f(streams(g, seen.at).mul(smoothstep(0.35, 0.8, normal.y)).mul(smoothstep(2, 5, seen.far)).mul(smoothstep(48, 26, seen.far)));
    const veil = nearLight(g, { albedo: v3(vec3(0.62, 0.36, 0.19)), normal: v3(vec3(0, 1, 0)), seen, beforeSun: degrees(f(lit.x)), open });
    shown = v3(mix(shown, veil.mul(1.12), drag.mul(0.55)));

    // What a landing sends through the sand: a soft light, and grains that flash in it. At night they spark blue, as dry sand on Mars may well do.
    const ring = f(ringLight(g, v2(seen.at.xz)).mul(glitter));
    const spark = v3(mix(vec3(0.38, 0.66, 1.6), vec3(1.7, 1.12, 0.55), smoothstep(0.32, 0.6, g.day)));
    shown = v3(shown.add(spark.mul(ring).mul(paint.g.mul(0.42).add(grains(g, uv).mul(1.25)))));

    const air = nearAir(g, shown, seen);
    m.colorNode = vec4(asShown(v3(air.mul(brightness).mul(calm(seen.dir, p.calm))), 1.08).mul(presence), smoothstep(0.02, 0.98, paint.a));
    m.transparent = true;
    m.depthWrite = true;
    m.alphaTest = 0.02;
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    noBloom(m);
    const near = new Mesh(shape, m);
    near.name = 'ground';
    near.frustumCulled = false;
    // Over the canyon, and under everything that shines.
    near.renderOrder = -9;
    // The sand rises a little over the floor of the well.
    const foot = underWell(near, EYE);
    group.add(near);

    // ---- Beyond what a screen shows (a headset looks round): plain sand.
    const wide = new MeshBasicNodeMaterial();
    const there = seenAt(v3(positionWorld));
    const bumps = f(bakedNoise(v3(there.at.div(3.1))).mul(0.5).add(bakedNoise(v3(there.at.div(0.7))).mul(0.3)));
    const up = v3(normalize(vec3(bumps.mul(0.2), 1, bumps.mul(-0.15))));
    wide.colorNode = vec4(asShown(v3(nearAir(g, nearLight(g, { albedo: v3(vec3(0.38, 0.24, 0.145).mul(bumps.mul(0.16).add(1))), normal: up, seen: there }), there).mul(brightness)), 1.08).mul(presence), 1);
    wide.fog = false;
    wide.userData.ownNight = true;
    noBloom(wide);
    const round = new Mesh(new RingGeometry(0.4 * METRE, 86 * METRE, 64, 10), wide);
    round.name = 'ground:round';
    round.rotation.x = -Math.PI / 2;
    round.position.set(EYE[0], EYE[1] - (UP + 0.35) * METRE, EYE[2]);
    round.renderOrder = -9.5;
    wide.transparent = true;
    wide.depthWrite = false;
    group.add(round);

    ctx.ground.provide(() => EYE[1] - UP * METRE);

    return {
      object: group,
      reactive: { brightness, glitter },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          if (g.reduced && e.kind === 'lock') return;
          const column = 'column' in e && e.column !== undefined ? e.column : 5;
          // Under the board, where the piece came down.
          g.rings.send((column - 5) / METRE, -EYE[2] / METRE, (e.kind === 'hardDrop' ? 1 : 0.62) * events);
        }
      },
      onCall(call) {
        if (call.action !== 'pass' && call.action !== 'reveal') return;
        const column = typeof call.params.column === 'number' ? call.params.column : 5;
        g.rings.send((column - 5) / METRE, -EYE[2] / METRE, 0.45 * call.strength * ctx.uniforms.worldEvents.value);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        ctx.ground.provide(null);
        foot.dispose();
        m.dispose();
        wide.dispose();
        round.geometry.dispose();
        for (const t of [colour, lean, light, underRover, underCopter]) t.dispose();
        ctx.assets.release('models/ground.glb');
        releaseMars(ctx);
      },
    };
  },
};
