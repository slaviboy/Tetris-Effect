import { AddEquation, BufferAttribute, CustomBlending, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3, Vector4 } from 'three/webgpu';
import { Fn, abs, attribute, cos, cross, exp, float, int, length, max, min, mix, mrt, normalize, positionGeometry, pow, screenSize, sin, smoothstep, step, uniform, uniformArray, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, scaledCount, seeded, z, type ComponentFactory, type StageGameEvent } from '@game/sdk';
import { BURSTS, airOf, f, releaseAir, v2, v3, v4, type F, type V3, type V4 } from './air';
import { clamp01, ease } from './hours';
import { calmNode } from './nodes';
import { EYE } from './place';
import { COLORS, KINDS, arms, ball, clearShow, glowAt, greatShow, musicShow, smallOne, type Color, type Order, type Shell } from './shells';

const schema = z.object({
  /** Stars of one shell at High detail. */
  stars: z.number().int().min(20).max(400).default(170),
  /** How bright the stars burn, and how much light a shell throws on city, water and statue. */
  light: z.number().min(0).default(1),
  glow: z.number().min(0).default(1),
  /** Seconds between two of the small ones that people fire all over the city, from midnight until it gets light. */
  small: z.tuple([z.number(), z.number()]).default([2.4, 6]),
  /** Smoke that hangs where a shell has burst. */
  smoke: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

/** Shells that can be in the air at once. */
const SLOTS = 20;
/** Everything of the show is drawn this far away at most (units): before the picture of the city, in the right direction and size. */
const DEPTH = 1380;
/** Pieces of a star's trail. */
const PIECES = 6;
/** Seconds that the smoke of a shell hangs in the air. */
const SMOKE = 7.5;

/** The shells that are up: when each has burst, and what it is. */
export class Show {
  /** Seconds of the show's own clock. */
  now = 0;
  readonly up: ({ readonly shell: Shell; readonly born: number; readonly strength: number } | null)[] = Array.from({ length: SLOTS }, () => null);
  private readonly waiting: { readonly at: number; readonly shell: Shell; readonly strength: number }[] = [];

  /** Orders a show: every shell sets out when its wait is over. */
  order(list: readonly Order[], strength = 1): void {
    for (const o of list) this.waiting.push({ at: this.now + o.wait, shell: o.shell, strength });
    this.waiting.sort((a, b) => a.at - b.at);
  }
  get waits(): number {
    return this.waiting.length;
  }
  /** Goes on by `dt` seconds; `put` is told of every shell that sets out, and of its place, `burst` of every one that bursts. */
  update(dt: number, put: (slot: number, shell: Shell, born: number, strength: number) => void, burst?: (shell: Shell, strength: number) => void): void {
    const before = this.now;
    this.now += dt;
    while (this.waiting.length > 0 && this.waiting[0]!.at <= this.now) {
      const next = this.waiting.shift()!;
      // A free place, or that of the shell that has burst longest ago.
      let slot = this.up.findIndex((s) => !s || this.now - s.born > SMOKE);
      if (slot < 0) slot = this.up.reduce((best, s, i) => (s!.born < this.up[best]!.born ? i : best), 0);
      const born = next.at + next.shell.rise;
      this.up[slot] = { shell: next.shell, born, strength: next.strength };
      put(slot, next.shell, born, next.strength);
    }
    if (burst) for (const s of this.up) if (s && s.born > before && s.born <= this.now) burst(s.shell, s.strength);
  }
  /** Whether anything of it can still be seen. */
  get alight(): boolean {
    return this.up.some((s) => s !== null && this.now - s.born < SMOKE);
  }
  /** The light of the brightest bursts now, at most as many as the shaders walk through. */
  lights(out: { at: readonly number[]; radius: number; color: readonly number[]; glow: number }[]): void {
    out.length = 0;
    for (const s of this.up) {
      if (!s) continue;
      const glow = glowAt(KINDS[s.shell.kind], this.now - s.born) * s.strength * (s.shell.radius / 150) ** 1.7;
      if (glow > 1e-3) out.push({ at: s.shell.at, radius: s.shell.radius, color: COLORS[s.shell.color], glow });
    }
    out.sort((a, b) => b.glow - a.glow);
    if (out.length > BURSTS) out.length = BURSTS;
  }
}

/** The New Year's fireworks: a shell or more for every clear, the great show along Ipanema for a QUAD, and small ones all over the city. */
export const fireworksLayer: ComponentFactory<Params> = {
  type: 'rioFireworks',
  version: 1,
  description: 'Fireworks over the lagoon and along the beach that light city, water and statue; coloured smoke once the sun is up.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { light: floatUniform(p.light), glow: floatUniform(p.glow), smoke: floatUniform(p.smoke), presence: floatUniform(1), clock: floatUniform(0), day: floatUniform(0) };
    /** The light of everything that burns now, together: it colours the smoke. */
    const round = uniform(new Vector3());
    const show = new Show();
    const dice = seeded(20_270_101);
    const group = new Group();
    group.name = 'fireworks';

    // What the shaders know of every shell: where and when it bursts, where it comes from, its colours and its ways.
    const rows = ['burst', 'from', 'color', 'heart', 'ways', 'look'] as const;
    const values = Object.fromEntries(rows.map((k) => [k, Array.from({ length: SLOTS }, () => (k === 'burst' ? new Vector4(0, 0, -3000, -1e4) : new Vector4(0, 0, -3000, 1)))])) as Record<(typeof rows)[number], Vector4[]>;
    const known = Object.fromEntries(rows.map((k) => [k, uniformArray(values[k], 'vec4')])) as unknown as Record<(typeof rows)[number], { element(i: unknown): unknown }>;
    const put = (slot: number, s: Shell, born: number, strength: number): void => {
      const k = KINDS[s.kind];
      const [color, heart]: [Color, Color] = [COLORS[s.color], COLORS[s.heart]];
      values.burst[slot]!.set(...s.at, born);
      values.from[slot]!.set(...s.from, s.rise);
      values.color[slot]!.set(...color, s.radius);
      values.heart[slot]!.set(...heart, k.life);
      values.ways[slot]!.set(k.drag, k.fall, k.trail, k.glitter);
      values.look[slot]!.set(k.thick, s.kind === 'palm' ? 1 : 0, strength, dice() * 6.28);
    };

    const clock = f(own.clock);
    const day = f(own.day);
    const pixel = f(float(2 * Math.tan((21 * Math.PI) / 180)).div(screenSize.y));
    /** From metres round the viewer's eye into the world of the game: nearer and smaller, but in the same place of the picture. */
    const inWorld = (at: V3): V3 => v3(at.mul(min(float(DEPTH).div(length(at)), 1)).add(vec3(...EYE)));

    // ---- the stars and their trails
    const many = scaledCount(p.stars, ctx.quality.detail, Math.max(0.6, Math.min(1.2, ctx.quality.particles)));
    const tails = 5;
    const each = many + tails;
    const strip = new InstancedBufferGeometry();
    const [corner, order]: [number[], number[]] = [[], []];
    for (let i = 0; i <= PIECES; i++) corner.push(-1, i / PIECES, 0, 1, i / PIECES, 0);
    for (let i = 0; i < PIECES; i++) order.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    strip.setAttribute('position', new BufferAttribute(Float32Array.from(corner), 3));
    strip.setIndex(order);
    const [rounds, palms, mine] = [new Float32Array(SLOTS * each * 4), new Float32Array(SLOTS * each * 4), new Float32Array(SLOTS * each * 4)];
    const [patterns, bunches] = [[ball(many, 3), ball(many, 8), ball(many, 21)], [arms(many, 5), arms(many, 13, 15)]];
    const rnd = seeded(77);
    for (let s = 0; s < SLOTS; s++)
      for (let i = 0; i < each; i++) {
        const k = (s * each + i) * 4;
        mine.set([s, rnd(), rnd(), i < many ? 0 : 1], k);
        if (i >= many) continue;
        rounds.set(patterns[s % 3]!.subarray(i * 4, i * 4 + 4), k);
        palms.set(bunches[s % 2]!.subarray(i * 4, i * 4 + 4), k);
      }
    strip.setAttribute('starBall', new InstancedBufferAttribute(rounds, 4));
    strip.setAttribute('starArms', new InstancedBufferAttribute(palms, 4));
    strip.setAttribute('starOwn', new InstancedBufferAttribute(mine, 4));
    strip.instanceCount = SLOTS * each;

    const [vLight, vSmoke, vPlace] = [varying(vec3(0, 0, 0), 'fwLight'), varying(vec4(0, 0, 0, 0), 'fwSmoke'), varying(vec4(0, 0, 0, 0), 'fwPlace')];
    const stars = new MeshBasicNodeMaterial();
    stars.name = 'stars of the fireworks';
    stars.positionNode = Fn(() => {
      const me = v4(attribute<'vec4'>('starOwn', 'vec4'));
      const id = int(me.x.add(0.5));
      const [burst, from, color, heart, ways, look] = rows.map((k) => v4(known[k].element(id))) as [V4, V4, V4, V4, V4, V4];
      const way4 = v4(mix(attribute<'vec4'>('starBall', 'vec4'), attribute<'vec4'>('starArms', 'vec4'), look.y));
      const [co, si] = [cos(look.w), sin(look.w)];
      const way = v3(vec3(way4.x.mul(co).sub(way4.z.mul(si)), way4.y, way4.x.mul(si).add(way4.z.mul(co))));
      const isTail = f(step(0.5, me.w));
      const [side, back] = [f(positionGeometry.x), f(positionGeometry.y)];
      const age = f(clock.sub(burst.w));
      // By day it is smoke that draws the picture: it stays longer.
      const life = f(heart.w.mul(me.y.mul(0.26).add(0.74)).mul(mix(float(1), 1.5, day)));
      const t = f(age.clamp(0, life));

      // A star after its burst: fast at first, stopped by the air, sinking.
      const flown = (when: F): V3 => {
        const gone = f(exp(when.mul(ways.x).negate()).oneMinus());
        const sunk = f(ways.y.div(ways.x).mul(when.sub(gone.div(ways.x))));
        return v3(burst.xyz.add(way.mul(way4.w.mul(color.w).mul(gone))).add(vec3(when.mul(4), sunk.negate(), 0)));
      };
      const trail = f(ways.z.mul(mix(float(1), 1.7, day)));
      const then = f(max(t.sub(back.mul(trail)), 0));
      // The shell on its way up, slower and slower.
      const climbed = (when: F): V3 => {
        const s = f(when.clamp(0, 1));
        const on = v3(mix(from.xyz, burst.xyz, s.oneMinus().mul(s.oneMinus()).oneMinus()));
        const wobble = v3(vec3(sin(s.mul(23).add(me.y.mul(20))), 0, cos(s.mul(19).add(me.z.mul(20)))).mul(back.mul(me.y.mul(7).add(2))));
        return v3(on.add(wobble));
      };
      const up = f(age.add(from.w).div(from.w));
      const rising = f(up.sub(back.mul(0.42)));
      const at = v3(mix(flown(then), climbed(rising), isTail));
      const next = v3(mix(flown(f(then.add(0.02))), climbed(f(rising.add(0.02))), isTail));
      const move = v3(next.sub(at).add(vec3(0, 1e-3, 0)));
      const along = v3(normalize(move));
      const eye = v3(normalize(at));
      const across = v3(normalize(cross(along, eye)));
      const far = f(length(at));

      // How it burns: white-hot for a moment, then in its colour, then it goes out.
      const over = f(t.div(life));
      const swells = f(smoothstep(0, 0.13, age));
      const dies = f(smoothstep(1, me.z.mul(0.25).add(0.55), over));
      const inner = f(step(way4.w, 0.6));
      const its = v3(mix(color.rgb, heart.rgb, inner.mul(look.y.oneMinus())));
      const hot = v3(mix(its, vec3(1, 0.95, 0.86), exp(age.mul(-6)).mul(0.62)));
      const twinkle = f(mix(float(1), sin(clock.mul(me.y.mul(17).add(23)).add(me.z.mul(60)).add(back.mul(31))).mul(0.5).add(0.5).mul(1.7), f(ways.w.mul(back.mul(0.7).add(0.3)).mul(smoothstep(0.05, 0.5, over)))));
      const fades = f(pow(back.oneMinus(), 1.35));
      const burns = f(swells.mul(dies).mul(fades).mul(twinkle).mul(step(0, age)).mul(1.9));
      const climbs = f(step(0, up).mul(smoothstep(0.16, 0, age)).mul(pow(back.oneMinus(), 1.6)).mul(sin(clock.mul(61).add(back.mul(40)).add(me.y.mul(9))).mul(0.3).add(0.7)).mul(0.62));
      const strength = f(look.z.mul(own.light).mul(own.presence).mul(mix(float(1), 0.42, day)));
      vLight.assign(v3(mix(hot.mul(burns), vec3(1, 0.62, 0.26).mul(climbs), isTail)).mul(strength).mul(calmNode(air, eye)));

      // By day: threads of coloured smoke, wider and thinner with every second.
      const shown = f(day.mul(swells).mul(smoothstep(1, 0.35, over)).mul(back.oneMinus().mul(0.75).add(0.25)).mul(isTail.oneMinus()).mul(look.z).mul(own.presence).mul(0.5));
      vSmoke.assign(vec4(mix(its, vec3(1, 1, 1), 0.16), shown));
      const wide = f(max(pixel.mul(far).mul(1.25), look.x.mul(1.5)).mul(mix(float(1), t.mul(0.8).add(0.85), day.mul(isTail.oneMinus()))).mul(back.mul(-0.55).add(1)));
      const reach = f(wide.mul(2.3));
      const lit = f(step(1e-4, f(burns.add(climbs.mul(isTail)).add(shown))).mul(step(0, up)));
      vPlace.assign(vec4(side, back, 0, 0));
      const end = f(step(back, 0.001).sub(step(0.999, back)));
      return inWorld(v3(at.add(across.mul(side.mul(reach).mul(lit))).add(along.mul(end.mul(reach).mul(lit)))));
    })();
    const x = f(v4(vPlace).x);
    const core = f(exp(x.mul(x).mul(-9)).add(exp(abs(x).mul(-3.4)).mul(0.2)).mul(smoothstep(1, 0.7, abs(x))));
    const cap = f(smoothstep(0, 0.05, v4(vPlace).y).mul(0.6).add(0.4));
    const light = v3(v3(vLight).mul(core).mul(cap));
    const smokes = v4(vSmoke);
    const thick = f(smokes.w.mul(exp(x.mul(x).mul(-3.2))).mul(smoothstep(1, 0.6, abs(x))));
    const sunlit = v3(smokes.rgb.mul(v3(u.color.key).mul(0.16).add(v3(u.color.fill).mul(0.5))));
    stars.colorNode = vec4(light.add(asShown(sunlit, 1.1).mul(thick)), thick);
    stars.mrtNode = mrt({ emissive: vec4(light.mul(0.3).mul(ctx.uniforms.flashLimit), thick) });

    // ---- the glow in the air round a burst, and its smoke
    const puff = new InstancedBufferGeometry();
    puff.setAttribute('position', new BufferAttribute(Float32Array.from([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    puff.setIndex([0, 1, 2, 0, 2, 3]);
    puff.setAttribute('puffOwn', new InstancedBufferAttribute(Float32Array.from({ length: SLOTS * 2 }, (_, i) => (i % 2 === 0 ? i / 2 : ((i * 0.618) % 1))), 2));
    puff.instanceCount = SLOTS;
    const [vGlow, vCloud, vSpot] = [varying(vec3(0, 0, 0), 'fwGlow'), varying(vec4(0, 0, 0, 0), 'fwCloud'), varying(vec4(0, 0, 0, 0), 'fwSpot')];
    const clouds = new MeshBasicNodeMaterial();
    clouds.name = 'smoke of the fireworks';
    clouds.positionNode = Fn(() => {
      const me = v2(attribute<'vec2'>('puffOwn', 'vec2'));
      const id = int(me.x.add(0.5));
      const [burst, color, heart, look] = [v4(known.burst.element(id)), v4(known.color.element(id)), v4(known.heart.element(id)), v4(known.look.element(id))];
      const age = f(clock.sub(burst.w));
      const swell = f(smoothstep(0, 0.2, age));
      // The same light as `glowAt` in shells.ts.
      const glow = f(swell.mul(exp(max(age.sub(0.2), 0).mul(-2.1).div(heart.w))).mul(smoothstep(heart.w, heart.w.mul(0.75), age)).mul(step(0, age)));
      const at = v3(burst.xyz.add(vec3(age.max(0).mul(5), age.max(0).mul(-3.5), 0)));
      const eye = v3(normalize(at));
      const right = v3(normalize(cross(eye, vec3(0, 1, 0))));
      const over = v3(cross(right, eye));
      const size = f(color.w.mul(1.55).mul(smoothstep(-0.1, 1.4, age).mul(0.35).add(0.75)));
      const there = f(step(0, age).mul(step(age, SMOKE)));
      const calm = calmNode(air, eye);
      vGlow.assign(v3(color.rgb.mul(glow.mul(look.z).mul(0.17).mul(day.mul(-0.7).add(1)))).mul(calm).mul(own.presence).mul(own.light));
      // Lit by whatever burns round it, a little by the city; by day in the shell's colour.
      const nightly = v3(vec3(0.05, 0.043, 0.045).mul(u.amount.lamps).add(v3(u.color.fill).mul(0.3)).add(v3(round).mul(0.2)).add(mix(color.rgb, vec3(1, 0.9, 0.8), 0.4).mul(glow.mul(0.3))));
      const daily = v3(color.rgb.mul(0.7).add(0.22).mul(v3(u.color.key).mul(0.13).add(v3(u.color.fill).mul(0.5))));
      const lit = v3(mix(nightly, daily, day.mul(0.8)));
      const hangs = f(smoothstep(0.1, 0.9, age).mul(smoothstep(SMOKE, SMOKE * 0.35, age)).mul(look.z.min(1)).mul(mix(float(0.17), 0.14, day)).mul(own.smoke).mul(own.presence));
      vCloud.assign(vec4(asShown(v3(lit.mul(calm)), 1.05), hangs));
      vSpot.assign(vec4(positionGeometry.x, positionGeometry.y, me.y.mul(37), age));
      return inWorld(v3(at.add(right.mul(positionGeometry.x.mul(size).mul(there))).add(over.mul(positionGeometry.y.mul(size).mul(there)))));
    })();
    const spot = v4(vSpot);
    const r = f(length(spot.xy));
    const billow = f(bakedNoise(v3(vec3(spot.x.mul(1.7).add(spot.z), spot.y.mul(1.7), spot.w.mul(0.11).add(spot.z)))).mul(0.6).add(bakedNoise(v3(vec3(spot.x.mul(4.6), spot.y.mul(4.6).add(spot.z), spot.w.mul(0.17)))).mul(0.4)));
    const covers = f(v4(vCloud).w.mul(smoothstep(0.92, 0.16, r.sub(billow.mul(0.42)))).mul(smoothstep(-0.5, 0.45, billow)));
    const halo = v3(v3(vGlow).mul(exp(r.mul(r).mul(-3.4))).mul(smoothstep(1, 0.6, r)));
    clouds.colorNode = vec4(halo.add(v4(vCloud).rgb.mul(covers)), covers);
    clouds.mrtNode = mrt({ emissive: vec4(halo.mul(0.12).mul(ctx.uniforms.flashLimit), covers) });

    for (const [material, geometry, name, turn] of [
      [clouds, puff, 'fireworks smoke', -19],
      [stars, strip, 'fireworks', -18],
    ] as const) {
      material.transparent = true;
      material.depthWrite = false;
      material.side = DoubleSide;
      material.fog = false;
      // Light adds itself to what lies behind, smoke covers it: both in one.
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = OneFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      material.userData.ownNight = true;
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = turn;
      group.add(mesh);
    }

    // Every burst is heard as well, a moment after it is seen: soft and low, as the air between lets it through.
    const sounds: { readonly when: number; readonly id: 'firework' | 'crackle'; readonly at: readonly number[]; readonly gain: number }[] = [];
    const heard = (s: Shell, strength: number): void => {
      const far = Math.hypot(...s.at);
      const gain = Math.min(1, (s.radius / 260) ** 1.3 * (2400 / far) ** 0.8) * strength * ctx.uniforms.worldEvents.value;
      const at = s.at.map((v, i) => EYE[i]! + (v / far) * 60);
      sounds.push({ when: show.now + 0.1, id: 'firework', at, gain });
      if (KINDS[s.kind].glitter > 0.4 && s.radius > 140) sounds.push({ when: show.now + 1.1, id: 'crackle', at, gain: gain * 0.8 });
    };

    const bright: { at: readonly number[]; radius: number; color: readonly number[]; glow: number }[] = [];
    let next = 1.2;
    const few = ctx.quality.reducedMotion ? 0.5 : 1;
    const shine = (): void => {
      show.lights(bright);
      // The sun outshines them.
      const night = 1 - 0.93 * own.day.value;
      round.value.set(0, 0, 0);
      for (let i = 0; i < BURSTS; i++) {
        const b = bright[i];
        const [place, glow] = [air.burstValues[i]!, air.glowValues[i]!];
        if (!b) {
          glow.set(0, 0, 0, 0);
          continue;
        }
        const strong = b.glow * 2.3 * own.glow.value * night * own.presence.value * ctx.uniforms.worldEvents.value;
        place.set(b.at[0]!, b.at[1]!, b.at[2]!, b.radius);
        glow.set(b.color[0]! * strong, b.color[1]! * strong, b.color[2]! * strong, 0);
        round.value.x += b.color[0]! * b.glow;
        round.value.y += b.color[1]! * b.glow;
        round.value.z += b.color[2]! * b.glow;
      }
      u.burning.value = Math.min(BURSTS, bright.length);
      round.value.multiplyScalar(1 / Math.max(1, round.value.length() / 2.2));
    };

    return {
      object: group,
      reactive: { light: own.light, glow: own.glow, smoke: own.smoke },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        const hour = u.hour.value;
        own.day.value = ease(0.6, 0.8, hour);
        show.update(dt, put, heard);
        own.clock.value = show.now;
        for (let i = sounds.length - 1; i >= 0; i--) {
          const s = sounds[i]!;
          if (s.when > show.now) continue;
          ctx.sounds.emit(s.id, s.at[0]!, s.at[1]!, s.at[2]!, s.gain);
          sounds.splice(i, 1);
        }
        // The city's own small fireworks, fewer and fewer until it gets light. Not behind a menu's still picture.
        next -= dt;
        if (next <= 0) {
          const late = clamp01(hour / 0.5);
          next = (p.small[0] + (p.small[1] - p.small[0]) * dice()) * (1 + late * 1.6) / few;
          if (hour < 0.52) show.order([smallOne(dice)], 0.85);
        }
        const alight = show.alight || show.waits > 0;
        for (const mesh of group.children) mesh.visible = alight && own.presence.value > 1e-3;
        shine();
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind !== 'clear') return;
        if (event.lines >= 4 || event.perfectClear) show.order(greatShow(dice, event.perfectClear));
        else show.order(clearShow({ lines: event.lines, combo: event.combo, spin: event.spin }, dice));
      },
      onCall(call) {
        // The music's own shells are for the night; once the sun is up only the player fires.
        if (call.action === 'burst' && own.day.value < 0.5) show.order(musicShow(dice, Math.min(4, Math.max(1, Math.round(Number(call.params?.['count'] ?? 1))))), 0.85);
        else if (call.action === 'show') show.order(greatShow(dice));
      },
      setPresence(v) {
        own.presence.value = v;
      },
      dispose() {
        u.burning.value = 0;
        strip.dispose();
        puff.dispose();
        stars.dispose();
        clouds.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
