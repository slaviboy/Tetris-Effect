import { Group, Mesh, Vector4, type Material } from 'three/webgpu';
import { abs, exp, float, floor, fract, instanceIndex, int, max, mix, normalGeometry, positionGeometry, pow, sin, smoothstep, sqrt, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, frameUniforms, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { behind, bodyMaterial, bodyMesh, coachBody } from './bodies';
import { CARRIAGE, carriages, windowLight, windowsAlong } from './carriage';
import { FAR_TRACK, VIEW, farTrack, shares } from './country';
import { smooth } from './maths';
import { as, calm, inSight, lineOf, mirrored, node, paint, real, regionNode, releaseLine, tick, type F, type V3, type V4 } from './shared';
import { Traffic, coachesFor } from './traffic';

const schema = z.object({
  /** Coaches for a clear of one, two, three and four lines, and the most a train can have. */
  coaches: z.array(z.number().int().min(0)).length(4).default([3, 5, 8, 12]),
  longest: z.number().int().min(1).max(14).default(14),
  /** Room for the engine in front of the first coach, in units, and how far behind its nose the cab is. */
  engine: z.number().positive().default(24),
  cab: z.number().min(0).default(13.85),
  /** Light of the coaches' own dark sides, which hide what is behind them; 0 leaves only their windows. */
  solid: z.number().min(0).max(4).default(1),
  /** Steam: its light, and where the chimney is (behind the nose, over the rails). It leaves in puffs, one to a beat of the engine, and lies over the coaches. */
  steam: z.number().min(0).default(0.8),
  chimney: z.tuple([z.number(), z.number()]).default([2.4, 4.7]),
  /** Speed of the other train over the ground, units a second (ours comes on top). */
  speed: z.number().positive().default(23),
  /** Its lit windows, and the small lamps on the tables of its dining car. */
  windows: zColor.default('#ffc06a'),
  tables: zColor.default('#ff3650'),
  brightness: z.number().min(0).default(1.15),
  size: z.number().positive().default(1),
  /** Light on the snow beside it, the snow it throws up, and the beam of its lamps. */
  pools: z.number().min(0).default(0.035),
  plume: z.number().min(0).default(0.5),
  beam: z.number().min(0).default(0.55),
  /** What ice and water give back of it. */
  reflections: z.number().min(0).default(0.6),
  /** What is left of its light straight behind the board. */
  calm: z.number().min(0).max(1).default(0.06),
});
type Params = z.infer<typeof schema>;

/** Length of a coach with its gap, and of the coach alone. */
export const COACH = 25;
export const COACH_BODY = 23.2;
export const WINDOWS = 9;

const PANE = 0;
const DOOR = 1;
const ROOF = 2;
const POOL = 3;
const WAKE = 4;
const MIRROR = 5;
const LAMP = 6;
const BEAM = 7;
const PLUME = 8;
const STEAM = 9;

/** Dots of one train: for every coach it could have, and for the engine. */
export const COACH_DOTS = { pane: WINDOWS * 6, door: 2, roof: 26, pool: 8, wake: 34, mirror: WINDOWS * 6 } as const;
export const ENGINE_DOTS = { lamp: 5, beam: 240, plume: 460, steam: 900 } as const;
/** The wall of a coach the windows are in, from the middle of the line. */
const WALL = 1.5;
/** Seconds a puff of steam lives, and how many of them hang in the air at once. */
const STEAM_LIFE = 4.6;
const PUFFS = 14;

/**
 * Another train on the far track, answering a clear: a band of lit windows with gaps between the
 * coaches, as long as the clear was big, its front running through the snow behind a beam of
 * light. Only its light is drawn, and the snow it stirs.
 */
export const expressLayer: ComponentFactory<Params> = {
  type: 'nightTrainExpress',
  version: 1,
  description: 'Trains that pass on the far track after a clear, longer for more lines: lit windows, a beam in the snow, a plume and their reflection.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    // Real carriages for whoever has things drawn as 3D models: then the dots are only their light, the steam and the snow they stir.
    const solid = ctx.quality.objects === 'solid';
    const pitch = solid ? CARRIAGE.pitch : COACH;
    const traffic = new Traffic({ coach: pitch, engine: p.engine, speed: p.speed * (ctx.quality.reducedMotion ? 0.3 : 1), coaches: p.coaches, longest: p.longest });
    line.traffic = traffic;
    const thin = Math.min(1, Math.max(0.4, ctx.quality.particles)) * (ctx.quality.detail === 'low' ? 0.6 : 1);
    const beamDots = Math.round(ENGINE_DOTS.beam * thin);
    const plumeDots = Math.round(ENGINE_DOTS.plume * thin);
    const steamDots = p.steam > 0 ? Math.round(ENGINE_DOTS.steam * thin) : 0;
    const windows = solid ? windowsAlong() : Array.from({ length: WINDOWS }, (_, w) => ((w + 0.8) * COACH_BODY) / (WINDOWS + 0.6));
    const perCoach = solid ? windows.length * 6 + COACH_DOTS.pool + COACH_DOTS.wake : Object.values(COACH_DOTS).reduce((a, b) => a + b, 0);
    const n = 2 * (p.longest * perCoach + ENGINE_DOTS.lamp + beamDots + plumeDots + steamDots);
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const rnd = seeded(877);
    let at = 0;
    /** `x` along the coach or engine, `y` over the rails, `z` towards us; `i` the window or lamp it belongs to. */
    const put = (train: number, role: number, coach: number, i: number, x: number, y: number, zz: number, size: number): void => {
      positions.set([x, y, zz], at * 3);
      sizes[at] = size;
      extra.set([train, role, coach, i], at * 4);
      extraB.set([rnd(), rnd(), rnd(), rnd()], at * 4);
      at++;
    };
    for (let train = 0; train < 2; train++) {
      for (let c = 0; c < p.longest; c++) {
        for (let w = 0; w < windows.length; w++) {
          for (let k = 0; k < 6; k++) {
            // Two across and three high, close enough to run together into one pane.
            const x = windows[w]! + ((k % 2) - 0.5) * 0.5;
            const y = 2.2 + Math.floor(k / 2) * 0.36;
            if (!solid) put(train, PANE, c, w, x, y, WALL, 0.6);
            put(train, MIRROR, c, w, x, y, 0, 0.5);
          }
        }
        if (!solid) {
          put(train, DOOR, c, 0, 0.35, 2.7, WALL, 0.36);
          put(train, DOOR, c, 1, COACH_BODY - 0.35, 2.7, WALL, 0.36);
        }
        for (let i = 0; i < (solid ? 0 : COACH_DOTS.roof); i++) {
          const t = (i + rnd()) / COACH_DOTS.roof;
          put(train, ROOF, c, i, t * COACH_BODY, 4.25 - 0.5 * Math.pow(Math.abs(t * 2 - 1), 12), 0, 0.12 + rnd() * 0.08);
        }
        for (let i = 0; i < COACH_DOTS.pool; i++) put(train, POOL, c, i, ((i + 0.5) / COACH_DOTS.pool) * COACH_BODY, 0.3, 2.6, 2.6);
        for (let i = 0; i < COACH_DOTS.wake; i++) put(train, WAKE, c, i, rnd() * COACH, Math.pow(rnd(), 2) * 2.4 + 0.1, 1 + rnd() * 2.6, 0.16 + rnd() * 0.22);
      }
      // The engine: two lamps low and one high, a lit cab, and what its front does to the snow.
      put(train, LAMP, 0, 0, 0, 1.5, 0.7, 0.62);
      put(train, LAMP, 0, 1, 0, 1.5, -0.7, 0.62);
      put(train, LAMP, 0, 2, 0.8, 4.1, 0, 0.5);
      put(train, LAMP, 0, 3, p.cab - 0.4, 3.2, WALL + 0.1, 0.5);
      put(train, LAMP, 0, 4, p.cab + 0.4, 3.2, WALL + 0.1, 0.62);
      for (let i = 0; i < beamDots; i++) put(train, BEAM, 0, i, rnd(), rnd() + rnd() - 1, rnd() + rnd() - 1, 0.12 + rnd() * 0.14);
      for (let i = 0; i < plumeDots; i++) put(train, PLUME, 0, i, rnd(), Math.pow(rnd(), 0.8), rnd() + rnd() - 1, 0.13 + rnd() * 0.2);
      // A puff is a ball that opens as it rises: soft wide dots that run together into a cloud, and fine ones that shine in it.
      for (let i = 0; i < steamDots; i++) {
        const [turn, up, r] = [rnd() * Math.PI * 2, rnd() * 2 - 1, Math.cbrt(rnd())];
        const flat = Math.sqrt(1 - up * up) * r;
        const soft = i % 3 !== 0;
        put(train, STEAM, 0, (i % PUFFS) + (soft ? PUFFS : 0), Math.cos(turn) * flat, up * r, Math.sin(turn) * flat, soft ? 1.1 + rnd() * 1.1 : 0.12 + rnd() * 0.14);
      }
    }

    const time = as<F>(frameUniforms.time);
    /** For each train: x of its front, its coaches, its number, and its share of light (it fades in and out with world events). */
    const runs = [new Vector4(-1e5, 0, 0, 0), new Vector4(-1e5, 0, 0, 0)];
    const runNode = uniformArray(runs, 'vec4');
    const passing = uniform(1);
    const glass = paint(p.windows);
    const tables = paint(p.tables);
    const is = (v: F, k: number): F => as<F>(float(1).sub(v.sub(k).abs().min(1)));
    let found = { color: vec3(0, 0, 0) as unknown as V3, size: float(1) as unknown as F, stretch: vec3(0, 0, 0) as unknown as V3 };

    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      extraB,
      seed: 877,
      minPixels: 1.1,
      haze: { color: '#000000', density: 0.0012 },
      bloom: 0.36,
      renderOrder: -8,
      name: 'night-train:express:particles',
      position: (dt) => {
        const R = as<V4>(runNode.element(int(dt.extra.x)));
        const role = as<F>(dt.extra.y);
        const coach = as<F>(dt.extra.z);
        const item = as<F>(dt.extra.w);
        const pane = is(role, PANE);
        const door = is(role, DOOR);
        const roof = is(role, ROOF);
        const pool = is(role, POOL);
        const wake = is(role, WAKE);
        const mirror = is(role, MIRROR);
        const lamp = is(role, LAMP);
        const beam = is(role, BEAM);
        const plume = is(role, PLUME);
        const steam = is(role, STEAM);
        const inCoach = as<F>(pane.add(door).add(roof).add(pool).add(wake).add(mirror));

        // Snow in the beam comes at the lamps as fast as the train runs; the plume stays behind where it was thrown up.
        const own = u.speed;
        const over = float(traffic.options.speed);
        const ahead = fract(dt.home.x.sub(time.mul(over).div(52))).mul(52);
        const age = fract(dt.home.x.add(time.mul(dt.extraB.x.mul(0.2).add(0.34))));
        const seconds = age.mul(2.7);
        const thrown = float(1).sub(exp(seconds.mul(-2.4)));
        // A puff stays where it was breathed out while the train runs on; the air slowly carries it and opens it.
        const old = as<F>(fract(item.div(PUFFS).add(time.div(STEAM_LIFE))));
        const gone = old.mul(STEAM_LIFE);
        const open = sqrt(old).mul(3.4).add(0.5).mul(dt.extraB.w.mul(0.3).add(0.85));
        const x = as<F>(
          R.x
            .add(coach.mul(pitch).add(p.engine).add(dt.home.x).mul(inCoach))
            .add(dt.home.x.mul(lamp))
            .sub(ahead.mul(beam))
            .add(seconds.mul(over).sub(thrown.mul(dt.extraB.y).mul(7)).mul(plume))
            .add(gone.mul(over).add(p.chimney[0]).add(dt.home.x.mul(open).mul(1.7)).mul(steam)),
        );
        // Every part of it is on the track, wherever that runs.
        const region = regionNode(line, x, as<F>(float(FAR_TRACK.away[0] + VIEW)));
        const track = farTrack(real(region));
        const bed = node(track.bed);
        const away = node(track.away);
        const sway = sin(time.mul(2.1).add(coach.mul(1.7))).mul(0.035);
        const wide = ahead.mul(0.13).add(0.25);
        const y = as<F>(
          bed
            .add(dt.home.y.mul(inCoach.add(lamp)))
            .add(sway.mul(pane.add(door).add(roof)))
            .add(wake.mul(sin(time.mul(dt.extraB.x.mul(2).add(2)).add(dt.extraB.y.mul(20))).mul(0.4)))
            .add(max(float(2).add(dt.home.y.mul(wide)), 0.15).mul(beam))
            .add(thrown.mul(dt.home.y).mul(5.4).add(0.2).sub(seconds.mul(seconds).mul(0.22)).max(0.1).mul(plume))
            .add(float(p.chimney[1]).add(float(1).sub(exp(gone.mul(-1.1))).mul(4.4)).add(dt.home.y.mul(open)).mul(steam)),
        );
        const side = dt.home.z
          .mul(inCoach.add(lamp))
          .add(dt.home.z.mul(wide).mul(beam))
          .add(dt.home.z.mul(seconds.mul(1.7).add(0.8)).mul(plume))
          .add(dt.home.z.mul(open).mul(steam));
        const body = as<V3>(vec3(x, y, away.sub(side).negate()));
        const w = shares(real(region)).map((r) => node(r));
        const smear = as<F>(dt.extraB.x.sub(0.5).mul(dt.extraB.y.add(0.3)).mul(mix(float(0.16), float(0.4), w[5]!)));
        const { at: below, wet, near: closer } = mirrored(line, body, smear, w[5]!);
        const at = as<V3>(mix(body, below, mirror));

        const { light, dining } = windowLight(as<F>(R.z), coach, item);
        const lower = step(dt.home.y, 2.3);
        const table = dining.mul(lower).mul(step(abs(fract(item.mul(0.5)).sub(0.5)), 0.26));
        const paneColor = as<V3>(mix(glass, tables.mul(1.15), table));
        const coupled = step(coach.add(0.5), R.y);
        const glassLight = light.mul(pane.add(mirror.mul(wet).mul(p.reflections).mul(exp(smear.abs().mul(-7))).mul(sin(time.mul(dt.extraB.w.mul(2).add(1)).add(dt.extraB.z.mul(30))).mul(0.3).add(0.7))));
        const near = exp(ahead.mul(-0.062)).mul(smoothstep(0, 1.5, ahead));
        const cloudLife = pow(float(1).sub(age), 1.5).mul(smoothstep(0, 0.06, age));
        // Steam: white under the moon, warm from the fire below while it is young; its upper side catches the light.
        const steamLife = pow(float(1).sub(old), 1.6).mul(smoothstep(0, 0.03, old)).mul(dt.home.y.mul(0.35).add(0.75)).mul(mix(float(1), float(0.085), step(PUFFS - 0.5, item)));
        found = {
          color: as<V3>(
            paneColor
              .mul(glassLight)
              .add(glass.mul(door.mul(0.7).add(pool.mul(p.pools))))
              .add(u.color.snow.mul(roof.mul(0.5).add(wake.mul(p.plume).mul(0.42))))
              .add(glass.mul(wake).mul(p.plume).mul(0.3))
              .mul(coupled)
              .mul(inCoach)
              .add(vec3(1, 0.93, 0.8).mul(lamp.mul(step(item, 2.5)).mul(1.9).add(beam.mul(near).mul(p.beam).mul(1.2)))).add(glass.mul(lamp.mul(step(2.5, item))).mul(sin(time.mul(7.3)).mul(sin(time.mul(4.1))).mul(0.18).add(0.9)))
              .add(mix(u.color.snow, glass, exp(seconds.mul(-1.1)).mul(0.55)).mul(plume.mul(cloudLife).mul(p.plume)))
              .add(mix(mix(u.color.snow, vec3(1, 1, 1).mul(u.color.snow.y), 0.4), glass, exp(gone.mul(-3)).mul(0.6)).mul(steam.mul(steamLife).mul(solid ? p.steam * 1.9 : p.steam)))
              .mul(R.w),
          ),
          size: as<F>(float(1).add(age.mul(plume).mul(2.2)).add(old.mul(steam).mul(1.5)).mul(mix(float(1), closer, mirror))),
          stretch: as<V3>(vec3(own.add(over).mul(1 / 72).mul(pane.add(door.mul(0.5)).add(roof.mul(2)).add(wake)).add(pool.mul(6)), mirror.mul(1.3), 0)),
        };
        return at;
      },
      light: (_dt, at) => as<V3>(found.color.mul(clearFront(at).mul(0.4).add(1)).mul(calm(at, p.calm, 0.2, 0.33)).mul(mix(float(1), float(0.5), smoothstep(0.6, 1, u.hour))).mul(passing).mul(u.gain)),
      scale: () => as<F>(found.size.mul(step(1e-5, found.color.x.add(found.color.y).add(found.color.z)))),
      stretch: () => found.stretch,
    });
    cloud.reactive.brightness.value = p.brightness;
    cloud.reactive.size.value = p.size;
    // The coaches themselves: the dark between the lit windows.
    const group = new Group();
    const presence = floatUniform(1);
    const real3d = solid && p.solid > 0 ? await carriages(ctx, line, { runs: runNode, trains: runs.length, longest: p.longest, engine: p.engine, windows: glass, tables, calm: p.calm, passing: as<F>(passing), presence: as<F>(presence) }) : null;
    if (real3d) group.add(real3d.group);
    const body = p.solid > 0 && !solid ? coachBody(COACH_BODY) : null;
    if (body) {
      const place = as<F>(float(instanceIndex));
      const train = floor(place.div(p.longest));
      const coach = as<F>(place.sub(train.mul(p.longest)));
      const R = as<V4>(runNode.element(int(train)));
      const there = step(coach.add(0.5), R.y).mul(step(0.001, R.w)).mul(step(1e-3, passing));
      const g = positionGeometry as unknown as V3;
      const x = as<F>(R.x.add(coach.mul(COACH)).add(p.engine).add(g.x.mul(there)));
      const track = farTrack(real(regionNode(line, x, as<F>(float(FAR_TRACK.away[0] + VIEW)))));
      const sway = sin(time.mul(2.1).add(coach.mul(1.7))).mul(0.035);
      const material = bodyMaterial(line, {
        at: behind(as<V3>(vec3(x, node(track.bed).add(g.y.mul(there)).add(sway), node(track.away).negate().add(g.z.mul(there)))), 0.1),
        normal: normalGeometry as unknown as V3,
        own: paint('#2b3a34'),
        share: 0.55,
        solid: p.solid,
        edge: 1,
        calm: p.calm,
        presence: as<F>(presence),
      });
      group.add(bodyMesh(body, material, 2 * p.longest, 'coaches'));
    }
    group.add(cloud.object);
    const sight = inSight(line, group, () => traffic.busy);
    return {
      object: group,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        // They set out and are put away just beyond the picture's edge, however wide it is.
        traffic.edge = (line.side + 0.04) * (FAR_TRACK.away[line.here]! + VIEW) + 3;
        traffic.step(frame.dt, line.journey.speed);
        traffic.trains.forEach((t, i) => {
          const r = runs[i]!;
          // The light of its lamps runs ahead into the picture: it comes up gently.
          r.set(t.head, t.coaches, t.number % 97, t.active ? smooth(0, 0.7, t.age) : 0);
        });
        const events = frameUniforms.worldEvents.value;
        passing.value = events > 0 ? 0.55 + 0.45 * events : 0;
        sight.look();
      },
      onGameEvent(e) {
        if (e.kind !== 'clear' || frameUniforms.worldEvents.value <= 0) return;
        // Four lines, or an empty board, belong to the tunnel; it sends a long train itself when it has only just been one.
        const big = e.lines >= 4 || e.perfectClear;
        if (big && line.tunnel) return;
        traffic.send(coachesFor(e.lines, p) + (e.spin ? 2 : 0));
      },
      onCall(call) {
        if (frameUniforms.worldEvents.value <= 0) return;
        const coaches = typeof call.params.coaches === 'number' ? call.params.coaches : 6;
        if (call.action === 'show' || call.action === 'burst' || call.action === 'pass') traffic.send(coaches);
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        line.traffic = null;
        real3d?.dispose();
        for (const m of group.children) {
          if (!(m instanceof Mesh)) continue;
          m.geometry.dispose();
          (m.material as Material).dispose();
        }
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
