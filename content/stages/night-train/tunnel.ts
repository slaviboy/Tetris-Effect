import { Group, Mesh, MeshBasicNodeMaterial, NormalBlending, PlaneGeometry } from 'three/webgpu';
import { abs, cameraPosition, cos, exp, float, max, mix, positionWorld, sin, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { clearFront, dotCloud, environmentUniforms, frameUniforms, noBloom, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { EDGE, MARGIN, PERIOD } from './country';
import { masonry } from './masonry';
import { as, asMeant, asShown, changeCountry, highest, lineOf, paint, releaseLine, tick, type F, type V3 } from './shared';
import { REACH, TunnelRun, lampSpacing } from './tunnelRun';

const schema = z.object({
  /** Seconds the mouth takes across the picture, the wall stays, and the far mouth takes. */
  close: z.number().positive().default(2.1),
  inside: z.number().positive().default(3.8),
  open: z.number().positive().default(2.3),
  /** Seconds a second QUAD adds while inside, and the longest the wall may stay. */
  extend: z.number().min(0).default(3.4),
  longest: z.number().positive().default(12),
  /** Seconds before another QUAD opens another tunnel; until then it sends a long train. */
  rest: z.number().min(0).default(26),
  coaches: z.number().int().min(1).max(14).default(12),
  /** The short passage in which a new run begins its journey: seconds of closing, dark and opening. */
  quick: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).default([1.1, 0.9, 1.6]),
  /** How soft the mouth's edge is, as a share of half the picture's height. */
  soft: z.number().positive().default(0.06),
  /** Distance of the wall from the eye: nearer is faster. */
  wall: z.number().min(34).max(120).default(46),
  /** Wanted distance between two lamps, and the most lamps that may pass in a second at any speed. */
  spacing: z.number().positive().default(27),
  mostPerSecond: z.number().positive().max(2).default(1),
  lamp: zColor.default('#ffb566'),
  lampY: z.number().default(8.4),
  lampLight: z.number().min(0).default(1.1),
  /** How far a lamp's light reaches along the wall, in units. */
  reach: z.number().positive().default(5.5),
  /** The wall itself: its colour in the dark, and the light of our own windows on its stones. */
  stone: zColor.default('#0b0a10'),
  windowLight: z.number().min(0).default(0.42),
  windowGap: z.number().positive().default(9.2),
  /** Dots of the masonry for each lamp's stretch of wall, their light. */
  dots: z.number().int().min(0).max(6000).default(2050),
  brightness: z.number().min(0).default(2.1),
  /** What is left of the light straight behind the board. */
  calm: z.number().min(0).max(1).default(0.16),
});
type Params = z.infer<typeof schema>;

/** Stretches of wall drawn, each with one lamp: together longer than the picture is wide there. */
export const wallStretches = (gap: number, wall: number): number => Math.ceil((2 * (EDGE * wall + MARGIN)) / gap) + 1;

/** The lamps' distance as a whole share of the period, so that the wall comes round without a seam: never less than asked. */
export function lampGap(p: { spacing: number; mostPerSecond: number }, topSpeed: number, stretches: (gap: number) => number): { gap: number; count: number } {
  const wanted = lampSpacing(p.spacing, topSpeed, p.mostPerSecond);
  const count = stretches(wanted);
  // `count` lamps make one round of the wall, and the period is a whole number of rounds.
  const rounds = Math.max(1, Math.floor(PERIOD / (count * wanted)));
  return { gap: PERIOD / (rounds * count), count };
}

const STONE = 0;
const LAMP = 1;
const HALO = 2;
const CABLE = 3;
const MOUTH = 4;

/** The plane the wall is drawn on, just behind the board: the masonry is seen at its own distance but lies in front of all the land. */
const SCREEN_Z = -0.7;
const COURSE = 1.05;
/** Rings of the lining from one lamp to the next: they stand in the dark between two lamps and give it its speed. */
const RINGS = 3;

/**
 * The set piece: the train runs into a tunnel. Its mouth sweeps across the picture from the side
 * we are heading for, masonry goes by as rows of points in the light of evenly spaced lamps, and
 * behind the far mouth lies the next region under a clearing sky. The same darkness hides the
 * beginning of the journey when a new run starts.
 */
export const tunnelLayer: ComponentFactory<Params> = {
  type: 'nightTrainTunnel',
  version: 1,
  description: 'A tunnel for a QUAD: the land is swallowed from the front, wall lamps pass in an even rhythm, and a new region opens under a clearing sky.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const run = new TunnelRun(p);
    line.tunnel = run;
    const group = new Group();
    const presence = uniform(1);
    /** Where the two mouths stand, and how bright the lamps may be. */
    const entrance = uniform(REACH);
    const exit = uniform(REACH);
    const lampLevel = uniform(1);
    const lampColor = paint(p.lamp);
    const stone = paint(p.stone);
    const { gap, count } = lampGap(p, highest(line), (g) => wallStretches(g, p.wall));
    // Real stone and real lamps for whoever has things drawn as 3D models: then the dots are only the lamps' halos and the snow at the mouths.
    const solid = ctx.quality.objects === 'solid';
    /** How soft the mouth's edge is. */
    const soft = solid ? 0.012 : p.soft;

    /** The wall's share at a place of the picture (the twin of `wallAt` in tunnelRun.ts); the mouth is an arch, so its edge bends back above and below. */
    const wallAt = (px: F, py: F): F => {
      const bent = px.sub(py.mul(py).mul(0.42));
      return as<F>(smoothstep(entrance.sub(soft), entrance.add(soft), bent).mul(float(1).sub(smoothstep(exit.sub(soft), exit.add(soft), bent))));
    };
    /** The light of our own windows, a row of soft panes low on the wall: it stays with us while the stones run through it. */
    const panes = (wx: F, wy: F): F => as<F>(smoothstep(0.22, 0.72, cos(wx.mul((Math.PI * 2) / p.windowGap)).mul(0.5).add(0.5)).mul(smoothstep(-13.5, -10.5, wy)).mul(smoothstep(-0.5, -4.5, wy)));
    /** The lamps' light along the wall: a smooth wave with one crest a lamp. */
    const spread = (gap / (Math.PI * 2 * p.reach)) ** 2;
    const lampsAt = (along: F, wy: F): F => {
      const wave = exp(cos(along.div(gap).mul(Math.PI * 2)).sub(1).mul(spread));
      const up = wy.sub(p.lampY).div(p.reach * 1.25);
      return as<F>(wave.mul(exp(up.mul(up).mul(-0.5))));
    };
    /** Quieter straight behind the board. */
    const quietAt = (px: F, inside: number): F => as<F>(mix(float(inside), float(1), smoothstep(0.2, 0.36, abs(px))));

    // ---- The dark itself, with the lamps' light on the stone
    const depth = cameraPosition.z.sub(positionWorld.z);
    const px = as<F>(positionWorld.x.sub(cameraPosition.x).div(depth));
    const py = as<F>(positionWorld.y.sub(cameraPosition.y).div(depth));
    const wx = as<F>(px.mul(p.wall));
    const wy = as<F>(py.mul(p.wall));
    // Lamps stand at whole steps of the wall, or halfway between them when their number is even.
    const glow = lampColor.mul(lampsAt(as<F>(wx.add(u.along).sub(count % 2 === 0 ? gap / 2 : 0)), wy).mul(0.04).mul(lampLevel).mul(p.lampLight));
    const real = solid
      ? await masonry(ctx, line, { gap, count, wall: p.wall, lampY: p.lampY, lamp: lampColor, lampLight: p.lampLight, windowLight: p.windowLight, offset: count % 2 === 0 ? gap / 2 : 0, level: as<F>(lampLevel), panes, wallAt })
      : null;
    let surface = as<V3>(stone.add(glow));
    if (real) {
      // The stones round a mouth stand in the light of the night outside.
      const bent = px.sub(py.mul(py).mul(0.42));
      const [ahead, behind] = [bent.sub(entrance).max(0), exit.sub(bent).max(0)];
      const outside = (edge: F): F => as<F>(smoothstep(0.075, 0.06, edge).mul(smoothstep(0.008, 0.022, edge)).mul(1.5).add(exp(edge.div(-0.1)).mul(0.5)));
      surface = as<V3>(real.color(px, py, as<V3>(u.color.snow.mul(outside(as<F>(ahead)).add(outside(as<F>(behind)))))));
      group.add(real.group);
    }
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asMeant(asShown(line, as<V3>(surface.mul(quietAt(px, 0.45))))), 1);
    material.opacityNode = wallAt(px, py).mul(presence);
    material.transparent = true;
    material.blending = NormalBlending;
    material.depthWrite = false;
    material.fog = false;
    noBloom(material);
    const veil = new Mesh(new PlaneGeometry(130, 54), material);
    veil.position.z = SCREEN_Z;
    veil.frustumCulled = false;
    veil.renderOrder = -3;
    veil.name = 'night-train:tunnel';
    group.add(veil);

    // ---- The masonry, the lamps, their cable, and the snowed rim of the mouths
    const thin = Math.min(1.2, Math.max(0.4, ctx.quality.particles)) * (ctx.quality.detail === 'low' ? 0.55 : ctx.quality.detail === 'medium' ? 0.8 : 1);
    const perLamp = solid ? 0 : Math.round(p.dots * thin);
    const cable = solid ? 0 : Math.round(150 * thin);
    const rim = Math.round(420 * thin);
    const n = count * (perLamp + 2 + cable) + rim * 2;
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const rnd = seeded(991);
    let at = 0;
    const put = (role: number, x: number, y: number, which: number, size: number): void => {
      positions.set([x, y, which], at * 3);
      sizes[at] = size;
      extra.set([role, rnd(), rnd(), rnd()], at * 4);
      at++;
    };
    for (let l = 0; l < count; l++) {
      for (let i = 0; i < perLamp; i++) {
        // Courses of stone: most dots lie in the joints between them, the rest in the upright joints and loose on the faces.
        const low = -20;
        let y = low + rnd() * 40;
        let x = (rnd() - 0.5) * gap;
        if (rnd() < 0.18) {
          // One edge of a ring is a sharp line, the other wears away into the stone.
          x = (Math.floor(rnd() * RINGS) / RINGS - 0.5) * gap + Math.pow(rnd(), 3) * 1.1;
          put(STONE, x, y, l, 0.13 + 0.13 * rnd());
          continue;
        }
        // More of them where the lamp shines.
        if (rnd() < 0.4) y = p.lampY + (rnd() + rnd() + rnd() - 1.5) * p.reach * 1.8;
        if (rnd() < 0.4) x = (rnd() + rnd() + rnd() - 1.5) * p.reach * 1.6;
        x = Math.max(-gap / 2, Math.min(gap / 2, x));
        const course = Math.round(y / COURSE);
        const kind = rnd();
        if (kind < 0.7) y = course * COURSE + (rnd() - 0.5) * 0.16;
        else if (kind < 0.88) x = (Math.round(x / 2.1 - (course % 2) * 0.5) + (course % 2) * 0.5) * 2.1 + (rnd() - 0.5) * 0.16;
        put(STONE, x, y, l, 0.11 + 0.15 * Math.pow(rnd(), 2));
      }
      put(LAMP, 0, p.lampY, l, solid ? 0.01 : 0.62);
      put(HALO, 0, p.lampY, l, 7.5);
      for (let i = 0; i < cable; i++) {
        // Two cables hang from bracket to bracket, one bracket under each lamp and one between.
        const t = rnd() * 2 - 1;
        const h = Math.abs(t) * 2 - 1;
        put(CABLE, t * gap * 0.5, p.lampY - 2.3 - (i % 2) * 0.55 - (1 - h * h) * 0.95, l, 0.085);
      }
    }
    for (let i = 0; i < rim * 2; i++) put(MOUTH, (rnd() - 0.42) * 0.1 * (0.4 + rnd()), (rnd() * 2 - 1) * 0.46, i % 2, 0.08 + rnd() * 0.1);

    const time = as<F>(frameUniforms.time);
    const stretch = 1 / (gap * count);
    let found = { color: vec3(0, 0, 0) as unknown as V3, near: float(1) as unknown as F };
    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      seed: 991,
      minPixels: 1.1,
      haze: { color: '#000000', density: 1e-7 },
      bloom: 0.3,
      renderOrder: -2,
      name: 'night-train:tunnel:particles',
      position: (dt) => {
        const role = as<F>(dt.extra.x);
        const is = (k: number): F => as<F>(float(1).sub(role.sub(k).abs().min(1)));
        const mouth = is(MOUTH);
        const which = as<F>(dt.home.z);
        // A lamp's stretch of wall comes round as one piece.
        const middle = which.add(0.5).div(count).sub(u.along.mul(stretch)).fract().sub(0.5).div(stretch);
        const x = as<F>(middle.add(dt.home.x));
        const y = as<F>(dt.home.y);
        const lit = lampsAt(as<F>(dt.home.x), y).mul(lampLevel).mul(p.lampLight);
        const face = dt.extra.y.mul(0.8).add(0.35);
        const ours = panes(x, y).mul(p.windowLight).mul(environmentUniforms.music.body.mul(0.3).add(0.9));
        const stoneLight = lampColor.mul(lit.mul(0.62).add(ours)).add(vec3(0.05, 0.06, 0.1)).mul(face);
        const breathing = sin(time.mul(1.3).add(which.mul(2.4))).mul(0.03).add(0.97);
        const wallX = as<F>(x.div(p.wall));
        const wallY = as<F>(y.div(p.wall));
        // The snowed rim runs with the edge of each mouth and is lit by the night outside.
        const edge = mix(entrance, exit, which);
        const rimY = as<F>(dt.home.y);
        const rimX = as<F>(edge.add(dt.home.x).add(rimY.mul(rimY).mul(0.42)));
        const color = stoneLight
          .mul(is(STONE))
          .add(lampColor.mul(is(LAMP)).mul(1.5).mul(lampLevel).mul(breathing))
          .add(lampColor.mul(is(HALO)).mul(0.085).mul(lampLevel))
          .add(lampColor.mul(lit.mul(0.5).add(ours.mul(0.7)).add(0.02)).mul(is(CABLE)))
          .mul(wallAt(wallX, wallY))
          .mul(quietAt(wallX, p.calm))
          .add(u.color.snow.mul(mouth).mul(face).mul(0.62).mul(quietAt(rimX, p.calm)));
        const from = as<V3>(vec3(mix(wallX, rimX, mouth), mix(wallY, rimY, mouth), -1));
        // Drawn on the plane behind the board, exactly where the wall at its own distance is seen.
        const to = cameraPosition.z.sub(SCREEN_Z);
        found = { color: as<V3>(color), near: as<F>(to.div(mix(float(p.wall), to, mouth))) };
        return as<V3>(cameraPosition.add(from.mul(to)));
      },
      light: (_dt, where) => as<V3>(found.color.mul(clearFront(where).mul(0.3).add(1)).mul(p.brightness).mul(u.gain)),
      scale: () => found.near,
      stretch: (dt) => as<V3>(vec3(u.speed.mul(found.near).mul(1 / 70).mul(max(float(1).sub(dt.extra.x), 0)), 0, 0)),
    });
    group.add(cloud.object);

    let shown = 1;
    const visible = (): void => {
      group.visible = run.running && shown > 1e-3;
    };
    visible();

    const quad = (): void => {
      const events = frameUniforms.worldEvents.value;
      if (events <= 0) return;
      if (run.call() === 'refused' && !run.running) {
        // Another QUAD so soon: a long train under a sky that clears again.
        line.traffic?.send(p.coaches);
        line.cleared = Math.min(line.cleared, line.weather.clearFor * 0.2);
      }
    };

    return {
      object: group,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        const { journey } = line;
        const waiting = journey.pending !== null;
        if (waiting && !run.running) run.call(true);
        if (run.step(frame.dt)) {
          changeCountry(line, !waiting);
          // The sky clears while nobody can see it, except when a run begins again: that night starts as it was.
          if (!waiting) line.cleared = 0;
        }
        entrance.value = run.entrance;
        exit.value = run.exit;
        const limit = frameUniforms.flashLimit.value;
        lampLevel.value = (0.4 + 0.6 * limit) * (0.6 + 0.4 * Math.min(1, frameUniforms.worldEvents.value + 0.2));
        // The other layers have been asked already in this frame: they come back well before the far mouth reaches the picture.
        line.hidden = run.dark && shown > 0.999;
        visible();
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) quad();
      },
      onCall(call) {
        if (call.action !== 'show' && call.action !== 'burst') return;
        if (frameUniforms.worldEvents.value <= 0 || run.running) return;
        // The music's own tunnel stays as long as its passage lasts; one that comes too soon after another is let go.
        const inside = call.params.inside;
        run.call(false, typeof inside === 'number' ? inside : undefined);
      },
      setPresence(v) {
        shown = v;
        presence.value = v;
        cloud.setPresence(v);
        real?.setPresence(v);
        visible();
      },
      dispose() {
        line.tunnel = null;
        line.hidden = false;
        veil.geometry.dispose();
        material.dispose();
        real?.dispose();
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
