import { Vector3, Vector4 } from 'three/webgpu';
import { cameraPosition, clamp, exp, float, int, max, mix, normalize, pow, sin, smoothstep, sqrt, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { BREAK_UP, FALL_BOUNDS, FALL_POWER, glowLight, planBreakUp, type BreakUp } from './breakup';
import { cometFrame } from './comet';
import { WAVE_OVER, cast, fullLight, fullness, giants, put3, put4, tint, vec, type F, type V3, type V4 } from './shared';
import { DEG, direction, smooth } from './valley';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

const schema = z.object({
  /** Where the comet stands (as in the comet's layer): pieces come away from its head. */
  comet: z.object({ azimuth: z.number().default(26.5), elevation: z.number().default(10.5), tilt: z.number().default(64) }).prefault({}),
  /** Pieces that fall after a QUAD (three to six; with calm world events fewer). */
  pieces: z.number().int().min(0).max(6).default(5),
  /** The part of the sky they keep to, either side of the board: bearings, the heights they come into view at and go out at (degrees). */
  bounds: z.object({ azimuth: pair(...FALL_BOUNDS.azimuth), top: pair(...FALL_BOUNDS.top), bottom: pair(...FALL_BOUNDS.bottom) }).prefault({}),
  /**
   * The order of events, seconds: the first piece after the clear, the time between two, how long
   * each falls; when the horizon lights up after they are down, how long it rises and fades; when the
   * wave through the ground leaves the horizon and how long it takes to the player; how long the
   * trails stay.
   */
  timing: z
    .object({
      first: z.number().min(0).default(BREAK_UP.first),
      gap: pair(...BREAK_UP.gap),
      fall: pair(...BREAK_UP.fall),
      glowAfter: z.number().min(0).default(BREAK_UP.glowAfter),
      glowRise: z.number().positive().default(BREAK_UP.glowRise),
      glowFall: z.number().positive().default(BREAK_UP.glowFall),
      waveAfter: z.number().min(0).default(BREAK_UP.waveAfter),
      waveTravel: z.number().positive().default(BREAK_UP.waveTravel),
      trail: z.number().positive().default(BREAK_UP.trail),
    })
    .prefault({}),
  /** Dots of a trail; how far the high wind carries it to the left before it is gone, and how wide it spreads (degrees). */
  trail: z.object({ dots: z.number().int().min(20).max(1200).default(340), carried: z.number().default(3.4), spread: z.number().min(0).default(0.6), brightness: z.number().min(0).default(1.75) }).prefault({}),
  /** The heads' light, and their colours: the head, the trail while it is hot, the trail when it has cooled at night and in the light of the morning; and all their light by full day, times that at night, for they stand against a bright sky then. */
  head: z.number().min(0).default(3.2),
  day: z.number().min(0).default(2),
  colors: z.object({ head: zColor.default('#fff4dc'), hot: zColor.default('#ffb978'), cold: zColor.default('#9a86b8'), lit: zColor.default('#ffe6c4') }).prefault({}),
  /** What comes away from the comet's head besides: a few crumbs with a thread of dust behind each, and sparks; dots in all, how far they get (degrees), their light, seconds until they are gone. */
  parting: z.object({ dots: z.number().int().min(0).max(1000).default(230), pieces: z.number().int().min(0).max(12).default(3), reach: z.number().min(0).default(3.4), light: z.number().min(0).default(1.4), seconds: z.number().positive().default(5.5) }).prefault({}),
  /** Light behind the mountains where they went down (its colours are the sky layer's `fire` and `smoulder`), at night and, times that, by full day; its height and half width (degrees): it has to reach over the volcanoes, or it is not seen. */
  glow: z.object({ light: z.number().min(0).default(0.8), day: z.number().min(0).default(1.8), height: z.number().positive().default(6), width: z.number().positive().default(12) }).prefault({}),
  /** The wave through the ground, 0..1, and how much the view trembles as it arrives. */
  wave: z.object({ strength: z.number().min(0).max(1.5).default(1), shake: z.number().min(0).max(1).default(0.16) }).prefault({}),
  /** Loudness of the far rumble that comes with it. */
  rumble: z.number().min(0).max(1).default(0.3),
  seed: z.number().int().default(53),
});
type Params = z.infer<typeof schema>;

/** Two break-ups may overlap; two more places are for single shooting stars. */
const BANKS = 2;
const PIECES = 6;
const LONE = 2;
const SLOTS = BANKS * PIECES + LONE;
const FAR = 1480;
/** Dots of the thread that a piece draws behind it as it leaves the comet's head. */
const THREAD = 30;

/**
 * What a QUAD does to the comet: sparks leave its head, a few pieces come down far away on both
 * sides of the valley, those on its own side straight from it, their trails are blown apart by the high wind, the horizon lights up softly
 * where they went, and seconds later a wave comes in through the ground. `breakup.ts` plans it. A
 * `burst` call, and a clear of three, is one small shooting star.
 */
export const fragments: ComponentFactory<Params> = {
  type: 'giantsFragments',
  version: 1,
  description: 'After a QUAD pieces of the comet fall far off on both sides, their trails drift apart in the high wind, the horizon glows, and a slow wave rolls in through the ground; smaller moments send a single shooting star.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const time = cast<F>(ctx.uniforms.time);
    const rand = seeded(p.seed * 6007);
    const u = { brightness: floatUniform(1), sparks: uniform(new Vector4(-1000, 0, -1000, 0)) };
    /** Start (s), seconds of the fall, size, seconds the trail stays; where from and a random number; where to and how much it crumbles. */
    const a = Array.from({ length: SLOTS }, () => new Vector4(-1000, 1, 0, 1));
    const b = Array.from({ length: SLOTS }, () => new Vector4(0, 1, 0, 0));
    const c = Array.from({ length: SLOTS }, () => new Vector4(0, 1, 0, 0));
    type Array4 = { element(i: unknown): V4 };
    const uA = cast<Array4>(uniformArray(a, 'vec4'));
    const uB = cast<Array4>(uniformArray(b, 'vec4'));
    const uC = cast<Array4>(uniformArray(c, 'vec4'));

    // ---- The dots: for every place a head, crumbs that fall behind it, and a trail; then the sparks. ----
    const HEAD = 9;
    const CRUMBS = 26;
    const trail = Math.max(24, scaledCount(p.trail.dots, ctx.quality.detail, ctx.quality.particles));
    const larger = fullness(trail / p.trail.dots);
    const sparks = p.parting.dots > 0 ? scaledCount(p.parting.dots, ctx.quality.detail, ctx.quality.particles) : 0;
    const each = HEAD + CRUMBS + trail;
    const n = SLOTS * each + BANKS * sparks;
    const home = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const gauss = (): number => (rand() + rand() + rand() + rand() - 2) * 0.87;
    let k = 0;
    for (let s = 0; s < SLOTS; s++) {
      for (let j = 0; j < each; j++, k++) {
        const kind = j < HEAD ? 0 : j < HEAD + CRUMBS ? 1 : 2;
        put3(home, k, s, kind, 0);
        size[k] = kind === 0 ? 8.4 - 0.62 * j : kind === 1 ? 2.8 + 1.7 * rand() : (2.4 + 2.3 * rand() * rand()) * larger;
        // Share of the way at which a trail's dot was left behind; how far a crumb lags.
        put4(extra, k, kind === 2 ? (j - HEAD - CRUMBS + rand()) / trail : rand(), gauss(), gauss(), rand());
        put4(extraB, k, 0.5 + 0.7 * rand(), rand() * 6.28, 0.6 + 0.8 * rand(), 0);
      }
    }
    for (let s = 0; s < BANKS; s++) {
      const ways = Array.from({ length: p.parting.pieces }, (_, i) => ({ angle: (-25 + (135 * (i + 0.25 + 0.5 * rand())) / p.parting.pieces) * DEG, far: 0.75 + 0.45 * rand(), late: 0.5 * rand() }));
      for (let j = 0; j < sparks; j++, k++) {
        put3(home, k, s, 3, 0);
        const way = ways[Math.floor(j / THREAD)];
        if (way) {
          // A piece on its way outward (never towards the board) and the thread behind it.
          const q = (j % THREAD) / THREAD;
          size[k] = 4.8 - 3 * Math.sqrt(q);
          put4(extra, k, Math.cos(way.angle) + 0.07 * gauss(), Math.sin(way.angle) + 0.07 * gauss(), way.far * (1 - 0.62 * q), way.late);
          put4(extraB, k, 1.25 * Math.pow(1 - q, 1.4) + 0.1, rand() * 6.28, 0, 0);
          continue;
        }
        const angle = rand() * Math.PI * 2;
        size[k] = 1.7 + 1.6 * rand() * rand();
        put4(extra, k, Math.cos(angle), Math.sin(angle), 0.2 + 0.5 * rand(), 0.25 * rand());
        put4(extraB, k, 0.35 + 0.5 * rand(), rand() * 6.28, 0, 0);
      }
    }

    const frame = cometFrame(p.comet.azimuth, p.comet.elevation, p.comet.tilt);
    const nucleus = vec(frame.nucleus);
    const across = vec(frame.away);
    const along = vec(frame.back);
    const fallen = (x: F): F => cast<F>(float(1).sub(pow(float(1).sub(clamp(x, 0, 1)), FALL_POWER)));
    const passedAt = (share: F): F => cast<F>(float(1).sub(pow(float(1).sub(clamp(share, 0, 1)), 1 / FALL_POWER)));
    const PER_DEGREE = Math.tan(DEG);

    /** Seconds since a dot came to be: a trail's since the head passed, the others' since the fall began. */
    const ages = (dot: { home: V3; extra: V4 }): { fall: F; since: F; share: F; one: V4 } => {
      const one = uA.element(int(dot.home.x));
      const fall = cast<F>(time.sub(one.x).div(one.y));
      const lag = dot.extra.x.mul(0.16).mul(step(0.5, dot.home.y));
      const moving = fallen(cast<F>(fall.mul(float(1).sub(lag))));
      const isTrail = step(1.5, dot.home.y);
      return { fall, since: cast<F>(time.sub(one.x).sub(passedAt(cast<F>(dot.extra.x)).mul(one.y))), share: cast<F>(mix(moving, dot.extra.x, isTrail)), one };
    };

    const cloud = dotCloud({
      positions: home,
      sizes: size,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.2,
      minPixels: 1.2,
      haze: { color: '#000000', density: 1e-5 },
      position: (dot) => {
        const { since, share, one } = ages(dot);
        const from = uB.element(int(dot.home.x));
        const to = uC.element(int(dot.home.x));
        const isTrail = step(1.5, dot.home.y);
        const isCrumb = step(0.5, dot.home.y).mul(float(1).sub(isTrail));
        // The trail: carried off by the high wind, more the higher it hangs, and spreading as smoke does.
        const old = max(since, 0).div(one.w);
        const shear = sin(share.mul(7.3).add(from.w.mul(6.28))).mul(0.34).add(float(1).sub(share).mul(0.7)).add(0.35);
        const wide = sqrt(old.add(0.0004)).mul(p.trail.spread).mul(one.z.mul(0.5).add(0.5));
        const curl = sin(share.mul(23).add(dot.extraB.y.mul(0.25)).add(old.mul(2.4)).add(from.w.mul(9))).mul(old).mul(0.5);
        const left = old.mul(old.mul(0.35).add(0.65)).mul(shear).mul(p.trail.carried);
        const x = dot.extra.y.mul(wide).sub(left).mul(isTrail).add(dot.extra.y.mul(isCrumb).mul(0.09));
        const y = dot.extra.z.mul(wide).mul(0.7).add(curl).mul(isTrail).add(dot.extra.z.mul(isCrumb).mul(0.09));
        const d = normalize(mix(from.xyz, to.xyz, share));
        const right = normalize(vec3(d.z.negate(), 0, d.x));
        const falling = d.add(right.mul(x.mul(PER_DEGREE))).add(vec3(0, y.mul(PER_DEGREE), 0));
        // Sparks from the comet's head: out on all sides, slower and slower.
        const start = mix(u.sparks.x, u.sparks.z, step(0.5, dot.home.x));
        const t = max(time.sub(start).sub(dot.extra.w), 0);
        const out = float(1).sub(exp(t.div(-1.7))).mul(dot.extra.z).mul(p.parting.reach).mul(PER_DEGREE);
        const spark = nucleus.add(across.mul(dot.extra.x.mul(out).add(t.mul(0.004)))).add(along.mul(dot.extra.y.mul(out)));
        return cast<V3>(cast<V3>(cameraPosition).add(normalize(mix(falling, spark, step(2.5, dot.home.y))).mul(FAR)));
      },
      light: (dot) => {
        const { fall, since, one } = ages(dot);
        const isTrail = step(1.5, dot.home.y);
        const isCrumb = step(0.5, dot.home.y).mul(float(1).sub(isTrail));
        const size = one.z;
        // It comes into view and goes out softly: nothing here appears from one frame to the next.
        const moving = smoothstep(0, 0.16, fall).mul(smoothstep(1, 0.86, fall));
        const flicker = sin(time.mul(dot.extraB.z.mul(13)).add(dot.extraB.y)).mul(0.16).add(0.9);
        const head = tint(p.colors.head).mul(moving.mul(flicker).mul(size.mul(0.7).add(0.3)).mul(mix(float(p.head), float(0.8), isCrumb)));
        const old = max(since, 0).div(one.w);
        const cooled = smoothstep(0, 0.34, old);
        const left = smoothstep(0, 0.02, old).mul(pow(float(1).sub(clamp(old, 0, 1)), 1.5));
        const smoke = mix(tint(p.colors.hot).mul(1.5), mix(tint(p.colors.cold), tint(p.colors.lit), fullLight(g)), cooled).mul(left.mul(dot.extraB.x).mul(size.mul(0.65).add(0.35)).mul(p.trail.brightness));
        const start = mix(u.sparks.x, u.sparks.z, step(0.5, dot.home.x));
        const strength = mix(u.sparks.y, u.sparks.w, step(0.5, dot.home.x));
        const t = time.sub(start).sub(dot.extra.w).div(p.parting.seconds);
        const spark = tint(p.colors.head).mul(smoothstep(0, 0.07, t).mul(pow(float(1).sub(clamp(t, 0, 1)), 1.4)).mul(dot.extraB.x).mul(strength).mul(p.parting.light));
        const all = mix(mix(head, smoke, isTrail), spark, step(2.5, dot.home.y));
        return cast<V3>(all.mul(mix(float(1), float(p.day), fullLight(g))).mul(u.brightness).mul(frameUniforms.flashLimit.mul(0.5).add(0.5)));
      },
      scale: (dot) => {
        const { fall, since, one } = ages(dot);
        const isTrail = step(1.5, dot.home.y);
        const falling = mix(step(0, fall).mul(step(fall, 1)), step(0, since).mul(step(since, one.w)), isTrail).mul(step(0.01, one.z)).mul(one.z.mul(0.4).add(0.6)).mul(mix(float(1), max(since, 0).div(one.w).mul(0.9).add(0.8), isTrail));
        const start = mix(u.sparks.x, u.sparks.z, step(0.5, dot.home.x));
        const t = time.sub(start).sub(dot.extra.w);
        return cast<F>(mix(falling, step(0, t).mul(step(t, p.parting.seconds)), step(2.5, dot.home.y)));
      },
      renderOrder: -14,
      name: 'fragments:particles',
    });

    const place = (slot: number, start: number, seconds: number, size: number, stay: number, from: readonly [number, number], to: readonly [number, number]): void => {
      (a[slot] as Vector4).set(start, seconds, size, stay);
      const f = direction(...from);
      const t = direction(...to);
      (b[slot] as Vector4).set(f[0], f[1], f[2], rand());
      (c[slot] as Vector4).set(t[0], t[1], t[2], 0);
    };

    let now = 0;
    const banks: { start: number; plan: BreakUp | null; shaken: boolean; heard: boolean }[] = Array.from({ length: BANKS }, () => ({ start: -1000, plan: null, shaken: true, heard: true }));
    let lone = 0;
    const slow = ctx.quality.reducedMotion ? 1.35 : 1;
    const breakUp = (strength: number): void => {
      const events = frameUniforms.worldEvents.value;
      const count = Math.round(p.pieces * Math.min(1, 0.45 + 0.55 * events) * (events > 0 ? 1 : 0));
      if (count <= 0) return;
      // The place whose last break-up is over, or else is oldest.
      const bank = banks.reduce((best, x, i) => (x.start < (banks[best] as (typeof banks)[number]).start ? i : best), 0);
      const slot = banks[bank] as (typeof banks)[number];
      const plan = planBreakUp(count, strength * (0.5 + 0.5 * events), rand, p.timing, { ...p.bounds, head: [p.comet.azimuth, p.comet.elevation] }, slow);
      slot.start = now;
      slot.plan = plan;
      slot.shaken = false;
      slot.heard = false;
      for (let i = 0; i < PIECES; i++) {
        const piece = plan.pieces[i];
        if (piece) place(bank * PIECES + i, now + piece.at, piece.seconds, piece.size, p.timing.trail * slow, piece.from, piece.to);
        else (a[bank * PIECES + i] as Vector4).z = 0;
      }
      if (bank === 0) u.sparks.value.set(now + 0.12, 1, u.sparks.value.z, u.sparks.value.w);
      else u.sparks.value.set(u.sparks.value.x, u.sparks.value.y, now + 0.12, 1);
      next = { at: now + plan.wave.at, strength: plan.wave.strength * p.wave.strength, seconds: plan.wave.arrives - plan.wave.at };
      send();
    };
    /** The wave that is still to come: one that is under way runs to its end before the next one leaves. */
    let next: { at: number; strength: number; seconds: number } | null = null;
    const send = (): void => {
      if (!next) return;
      const wave = g.u.wave.value;
      const under = now > wave.x && now < wave.x + WAVE_OVER * wave.z;
      if (under) return;
      wave.set(Math.max(next.at, now), next.strength, next.seconds, 0);
      next = null;
    };
    const shootingStar = (): void => {
      if (frameUniforms.worldEvents.value <= 0) return;
      const slot = BANKS * PIECES + lone;
      lone = (lone + 1) % LONE;
      const side = rand() < 0.62 ? -1 : 1;
      const from = 22 + 12 * rand();
      const top = 16.5 + 3 * rand();
      place(slot, now + 0.05, (0.85 + 0.35 * rand()) * slow, 0.36, 1.5 * slow, [side * from, top], [side * Math.min(41, from + 4 + 5 * rand()), top - 4.5 - 3 * rand()]);
    };
    const scratch = new Vector3();

    return {
      object: cloud.object,
      reactive: { brightness: u.brightness },
      update(f) {
        now = f.time;
        send();
        // The light on the horizon, left and right, from whatever is under way: of two the stronger,
        // somewhere between their places, nearer to the brighter one.
        for (let s = 0; s < 2; s++) {
          let light = 0;
          let bearing = 0;
          let sum = 0;
          for (let i = 0; i < banks.length; i++) {
            const bank = banks[i] as (typeof banks)[number];
            if (!bank.plan) continue;
            for (let j = 0; j < bank.plan.glows.length; j++) {
              const glow = bank.plan.glows[j] as BreakUp['glows'][number];
              if (glow.side !== (s === 0 ? -1 : 1)) continue;
              const v = glowLight(now - bank.start - glow.at, glow.rise, glow.fall) * glow.strength;
              light = Math.max(light, v);
              bearing += v * glow.azimuth;
              sum += v;
            }
          }
          const at = g.glowValues[s] as Vector4;
          if (sum > 0) at.x = (bearing / sum) * DEG;
          at.y = light * p.glow.light * (1 + (p.glow.day - 1) * (f.game.daylight ?? 1)) * (0.5 + 0.5 * frameUniforms.flashLimit.value);
          at.z = p.glow.width * DEG;
          at.w = p.glow.height;
        }
        for (let i = 0; i < banks.length; i++) {
          const bank = banks[i] as (typeof banks)[number];
          if (!bank.plan) continue;
          const t = now - bank.start;
          const { wave } = bank.plan;
          if (!bank.heard && t > wave.at) {
            bank.heard = true;
            const from = bank.plan.glows[0];
            if (from && p.rumble > 0) {
              scratch.set(...direction(from.azimuth, 1)).multiplyScalar(500);
              // Slow and soft: a door closing somewhere behind the mountains.
              ctx.sounds.storm?.({ kind: 'thunder', x: scratch.x, y: scratch.y, z: scratch.z, distance: 9000, energy: p.rumble, delay: 0.4, channel: 'cloud' });
            }
          }
          if (!bank.shaken && t > wave.at + (wave.arrives - wave.at) * 0.82) {
            bank.shaken = true;
            const strength = p.wave.shake * wave.strength * frameUniforms.worldEvents.value;
            if (strength > 0.02) ctx.shakeWorld?.(strength, 2.2);
          }
          if (t > bank.plan.end) bank.plan = null;
        }
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        if (e.lines >= 4 || e.perfectClear) breakUp(smooth(0.75 + 0.25 * Math.min(1, e.intensity)));
        else if (e.lines === 3) shootingStar();
      },
      onCall(call) {
        if (call.action === 'burst') shootingStar();
      },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
