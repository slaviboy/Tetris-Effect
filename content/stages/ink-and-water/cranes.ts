import { Group, Vector3, Vector4, type Object3D } from 'three/webgpu';
import { abs, cameraPosition, clamp, cos, cross, dot, float, int, mix, normalize, sin, smoothstep, step, uniformArray, varying, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, sampleModelDots, scaledCount, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { bodyDot, bodyLight, bodyNodes, bodyOpacity, drawingOrder, surfaceNodes } from './body';
import { brushFigures, layCrane, type BrushDot, type BrushPart } from './brush';
import { layOut, shareOut, SHOULDER, WING, wingAt, type CraneDots } from './crane';
import { behindOf, birdAt, SetPiece, type Vec } from './flight';
import { as, closeSheet, GROUPS, openSheet, tickSheet, type F, type V3, type V4 } from './sheet';

/**
 * Ink and Water: cranes, and what a QUAD does to the picture.
 *
 * A flight of cranes comes up one side of the board, over the top of the picture and down the
 * other side, never across it; a broad dry stroke of mist is drawn after them over the ridges, and
 * where it has passed a new peak is left standing (flight.ts plans it, cards.ts holds the peaks).
 * Now and then a few cranes also cross far away, by themselves.
 *
 * One crane model gives the birds, their surface laid on with a brush (or its dots, as the player has
 * objects drawn); crane.ts lays it straight, and the shader beats its wings: the shoulder leads, the
 * tip follows, the wing is drawn in on the way up. By day a crane is shell white with black flight
 * feathers, by night silver (body.ts).
 */

const FLOCK = 6;
const FAR = 4;
const BIRDS = FLOCK * 2 + FAR;

const schema = z.object({
  src: z.string().default('/content/shared/creatures/whooping-crane.glb'),
  /** Dots of one crane at High detail. */
  count: z.number().int().min(20).max(6000).default(2300),
  /** World units to a unit of the model (about 1.3 across the open wings), near and far. */
  scale: z.tuple([z.number().positive(), z.number().positive()]).default([7.6, 8.4]),
  /** Diameter of a dot against the crane's size. */
  dot: z.number().positive().default(0.0145),
  /** Ink of the flight feathers, thickness of the white, light at night, and how far a crane hides what is behind it. */
  ink: z.number().min(0).max(1).default(0.95),
  wash: z.number().min(0).max(1).default(0.9),
  glow: z.number().min(0).default(0.7),
  solid: z.number().min(0).max(1).default(0.96),
  /** Wing beats a second. */
  beat: z.number().positive().default(1.3),
  /** The flight a QUAD calls: seconds of the whole way, of the stroke behind it, and between them. */
  flight: z.number().positive().default(10.5),
  strokeAfter: z.number().min(0).default(1.2),
  stroke: z.number().positive().default(6.2),
  peakAfter: z.number().min(0).default(4.2),
  cooldown: z.number().min(0).default(12),
  /** The stroke: elevation of its middle, half its width (degrees), and how much of it there is. */
  strokeEl: z.number().default(5.4),
  strokeHalf: z.number().positive().default(6),
  strokeBody: z.number().min(0).max(1).default(1),
  /** Seconds a far flight takes. */
  away: z.number().positive().default(19),
});
type Params = z.infer<typeof schema>;

/** The stroke runs from outside the picture on one side to outside it on the other. */
const STROKE_FROM = 56;

export const inkCranes: ComponentFactory<Params> = {
  type: 'inkCranes',
  version: 1,
  description: 'Cranes in ink dots that fly round the board on a QUAD, the dry stroke of mist drawn behind them and the peak it leaves; a few far away now and then.',
  schema,
  async create(ctx, p) {
    const s = openSheet(ctx);
    const reduced = ctx.quality.reducedMotion;
    const each = Math.max(16, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    let body: CraneDots | null = null;
    let parts: BrushPart[] = [];
    let warning = '';
    try {
      const gltf = await ctx.assets.loadGLTF(p.src);
      // Painted birds keep the file open: their feathers are its picture.
      if (ctx.quality.objects === 'solid') parts = layCrane(gltf.scene as Object3D);
      else {
        body = shareOut(layOut(sampleModelDots(gltf.scene as Object3D, each * 3, 5)), each);
        ctx.assets.release(p.src);
      }
    } catch (err) {
      warning = String(err);
    }
    if (warning !== '') console.warn('[ink-and-water] the cranes stay away:', warning);
    const n = (body?.count ?? 0) * BIRDS;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const { order, blank } = drawingOrder(body?.count ?? 0, p.solid);
    for (let i = 0; body && i < n; i++) {
      const k = i % body.count;
      const from = order[k]!;
      positions.set(body.place.subarray(from * 3, from * 3 + 3), i * 3);
      normals.set(body.normal.subarray(from * 3, from * 3 + 3), i * 3);
      extra.set([Math.floor(i / body.count), body.wing[from]!, body.white[from]!, ((from * 0.7549) % 1) * 0.6 + 0.7], i * 4);
      extraB[i * 4] = k < blank ? 1 : 0;
    }
    const place = Array.from({ length: BIRDS }, () => new Vector4(0, -500, 0, 1));
    const face = Array.from({ length: BIRDS }, () => new Vector4(0, 0, -1, 0));
    const pose = Array.from({ length: BIRDS }, () => new Vector4(0, 0, 0, 0));
    const uPlace = uniformArray(place, 'vec4');
    const uFace = uniformArray(face, 'vec4');
    const uPose = uniformArray(pose, 'vec4');
    const glow = floatUniform(1);

    /** A place on a bird: on its body or its wing laid flat, whose it is, which wing (0: the body). */
    interface Spot {
      readonly home: V3;
      readonly normal: V3;
      readonly bird: F;
      readonly side: F;
    }
    const flown = (d: Spot, carry: (v: V3) => V3) => {
      const bird = int(d.bird.add(0.5));
      const a = as<V4>(uPlace.element(bird));
      const f = as<V4>(uFace.element(bird));
      const w = as<V4>(uPose.element(bird));
      const side = d.side;
      const onWing = abs(side);
      // The wing's own bend: the turn grows evenly along it, so each place is the end of an arc.
      const out = d.home.z.mul(w.z.mul(-0.24).mul(d.home.z.div(WING)).add(1));
      const share = clamp(d.home.z.div(WING), 0, 1.2);
      const here = w.x.add(w.y.mul(share));
      const half = w.y.mul(share).mul(0.5);
      const chord = out.mul(float(1).sub(half.mul(half).div(6)));
      const mid = w.x.add(half);
      const lift = chord.mul(sin(mid)).add(d.home.y.mul(cos(here)));
      const across = chord.mul(cos(mid)).sub(d.home.y.mul(sin(here))).add(SHOULDER);
      const back = d.home.x.add(w.z.mul(0.1).mul(share));
      const local = mix(d.home, vec3(back, lift, across.mul(side)), onWing);
      const nWing = vec3(d.normal.x, d.normal.y.mul(cos(here)).add(d.normal.z.mul(sin(here))), d.normal.z.mul(cos(here)).sub(d.normal.y.mul(sin(here))).mul(side));
      const nLocal = mix(d.normal, nWing, onWing);
      // The bird's axes: the way it flies, its back, its left wing; banked into the turn.
      const forward = f.xyz;
      const left0 = normalize(cross(vec3(0, 1, 0), forward));
      const up0 = cross(forward, left0);
      const cb = cos(f.w);
      const sb = sin(f.w);
      const up = up0.mul(cb).add(left0.mul(sb));
      const left = left0.mul(cb).sub(up0.mul(sb));
      const turn = (v: V3): V3 => as<V3>(forward.mul(v.x.negate()).add(up.mul(v.y)).add(left.mul(v.z)));
      const position = as<V3>(a.xyz.add(turn(as<V3>(local)).mul(a.w)));
      const at = carry(position);
      const normal = normalize(carry(turn(as<V3>(nLocal))).add(vec3(0, 1e-5, 0)));
      const facing = abs(dot(normal, normalize(cameraPosition.sub(at))));
      return { position, at, size: as<F>(a.w), shown: as<F>(w.w), rim: as<F>(smoothstep(0.5, 0.08, facing)), lit: as<F>(normal.y) };
    };
    const nodes = (d: DotNodes) => flown({ home: d.home, normal: d.color, bird: as<F>(d.extra.x), side: as<F>(d.extra.y) }, (v) => v);
    let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
    const of = (d: DotNodes) => {
      if (last?.d !== d) last = { d, n: nodes(d) };
      return last.n;
    };
    const layers = (d: DotNodes) => {
      const m = of(d);
      return bodyNodes(s, m.at, { white: as<F>(d.extra.z), rim: m.rim, lit: m.lit }, as<F>(d.extraB.x), m.shown, p, as<F>(glow));
    };
    let laid: { d: DotNodes; n: ReturnType<typeof layers> } | null = null;
    const layersOf = (d: DotNodes) => {
      if (laid?.d !== d) laid = { d, n: layers(d) };
      return laid.n;
    };
    const cloud = dotCloud({
      positions,
      sizes: 1,
      colors: normals,
      extra,
      extraB,
      seed: 41,
      blend: 'normal',
      minPixels: 1.1,
      haze: { color: '#000000', density: 1e-6 },
      name: 'ink:cranes',
      renderOrder: -10,
      position: (d) => of(d).at,
      scale: (d) => {
        const m = of(d);
        return as<F>(m.size.mul(p.dot).mul(d.extra.w).mul(bodyDot(as<F>(d.extraB.x), m.rim)).mul(step(1e-3, m.shown)));
      },
      light: (d) => bodyLight(s, layersOf(d)),
      opacity: (d) => bodyOpacity(layersOf(d)),
    });
    cloud.object.visible = false;
    const painted = (d: BrushDot) => {
      const m = flown({ home: d.home, normal: d.normal, bird: as<F>(d.who.x), side: d.along }, (v) => as<V3>(varying(v)));
      const { cover, color } = surfaceNodes(s, m.at, { white: d.white, rim: m.rim, lit: m.lit }, m.shown, p, as<F>(glow));
      return { position: m.position, cover, color };
    };
    const brushed = brushFigures(s, parts, BIRDS, false, { levels: [0.06, 0.34], red: 0 }, painted, -10);
    for (const m of brushed.meshes) m.visible = false;
    const object = new Group();
    object.name = 'ink:cranes';
    object.add(cloud.object, ...brushed.meshes);

    const slow = reduced ? 1.7 : 1;
    const plan = new SetPiece({ flight: p.flight * slow, strokeAfter: p.strokeAfter, stroke: p.stroke * slow, peakAfter: p.peakAfter, cooldown: p.cooldown });
    const far = { start: -1e9, side: 1 };
    const here: Vec = { x: 0, y: 0, z: 0 };
    const ahead: Vec = { x: 0, y: 0, z: 0 };
    const way = new Vector3();
    let now = 0;
    let presence = 1;
    let brightest = 0;
    let furthest = 0;

    /** Puts one bird where it is; returns whether it is on stage. */
    const setBird = (b: number, kind: 'round' | 'away', side: number, index: number, age: number, seconds: number, size: number, wanted: number): boolean => {
      const shown = wanted <= 0 ? 0 : birdAt(kind, side, index, age, seconds, size / 7, here);
      const fresh = pose[b]!.w <= 0;
      pose[b]!.w = shown * wanted;
      if (shown <= 0) return false;
      const step1 = 0.06;
      birdAt(kind, side, index, Math.min(age + step1, behindOf(kind, index) + seconds * 0.999), seconds, size / 7, ahead);
      way.set(ahead.x - here.x, ahead.y - here.y, ahead.z - here.z);
      if (way.lengthSq() < 1e-8) way.set(0, 0, -1);
      way.normalize();
      const f = face[b]!;
      // Banked into the turn: by how fast its heading swings, eased.
      const swing = Math.atan2(f.x * way.z - f.z * way.x, f.x * way.x + f.z * way.z);
      const bank = Math.max(-0.65, Math.min(0.65, swing * 14));
      f.set(way.x, way.y, way.z, fresh ? 0 : f.w + (bank - f.w) * 0.05);
      // Beats in bursts, glides between them; the flight's rhythm passes from bird to bird.
      const own = age - index * 0.23;
      const cycle = (own / 6.4 + index * 0.07) % 1;
      const power = 0.12 + 0.88 * (cycle < 0.7 ? Math.min(1, Math.min(cycle / 0.08, (0.7 - cycle) / 0.1)) : 0);
      const wing = wingAt(own * Math.PI * 2 * p.beat * (reduced ? 0.6 : 1) + index * 0.9, Math.max(0.12, power));
      pose[b]!.set(wing.lift, wing.bend, wing.fold, shown * wanted);
      // The body rides on its wings: down as they go up.
      place[b]!.set(here.x, here.y - wing.lift * size * 0.05, here.z, size);
      return true;
    };

    const quad = (strength: number): void => {
      if (frameUniforms.worldEvents.value <= 0) {
        // No sudden events: the picture still gains its peak, quietly.
        const next = s.wanted.findIndex((v, g) => g > GROUPS - 5 && v < 1);
        if (next > 0) s.wanted[next] = 1;
        return;
      }
      if (!plan.quad(now, strength)) return;
      // A peak that already stands is wiped away by the mist first, and painted again.
      for (const pass of plan.passes) if (!pass.begun && s.wanted[GROUPS - 5 + pass.peak] === 1) s.wanted[GROUPS - 5 + pass.peak] = 0;
    };

    return {
      object,
      reactive: { glow, density: cloud.reactive.density, dotSize: cloud.reactive.size },
      update(frame) {
        tickSheet(s, ctx, frame);
        now = frame.time;
        presence = frame.presence;
        // A new run starts on an unpainted sheet.
        const light = frame.game.daylight ?? 1;
        if (light < brightest - 0.35 || frame.game.progress < furthest - 0.2) {
          for (let k = 1; k <= 4; k++) s.wanted[GROUPS - 5 + k] = 0;
          plan.clear();
          brightest = light;
          furthest = frame.game.progress;
        }
        brightest = Math.max(brightest, light);
        furthest = Math.max(furthest, frame.game.progress);

        const events = frameUniforms.worldEvents.value;
        const birds = events < 0.75 ? Math.ceil(FLOCK / 2) : FLOCK;
        let any = false;
        const { stroke, strokeWay } = s.u;
        let body = 0;
        plan.passes.forEach((pass, k) => {
          const age = now - pass.start;
          for (let i = 0; i < FLOCK; i++) any = setBird(k * FLOCK + i, 'round', pass.side, i, age, plan.options.flight, p.scale[0] * (0.92 + ((i * 3) % 4) * 0.05), i < birds && age > 0 && now < plan.over(pass) ? 1 : 0) || any;
          if (plan.peakDue(pass, now)) {
            pass.begun = true;
            s.wanted[GROUPS - 5 + pass.peak] = 1;
          }
          const drawn = plan.strokeAt(pass, now);
          if (!drawn || drawn.body <= body) return;
          body = drawn.body;
          stroke.value.set(pass.side * STROKE_FROM * (1 - 2 * drawn.across), p.strokeEl, p.strokeHalf, body * p.strokeBody * (events < 0.75 ? 0.6 : 1));
          strokeWay.value.set(-pass.side, STROKE_FROM * 2 * drawn.across);
        });
        if (body === 0) stroke.value.w = 0;
        const age = now - far.start;
        for (let i = 0; i < FAR; i++) any = setBird(FLOCK * 2 + i, 'away', far.side, i, age, p.away * slow, p.scale[1], age > 0 && age < p.away * slow + behindOf('away', FAR - 1) ? 1 : 0) || any;
        cloud.object.visible = n > 0 && any && presence > 1e-3;
        for (const m of brushed.meshes) m.visible = any && presence > 1e-3;
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) quad(Math.min(1, 0.8 + e.intensity * 0.2));
      },
      onCall(call) {
        // `pass`: a few cranes far away; with `params.near` the flight round the board.
        if (call.action !== 'pass' || frameUniforms.worldEvents.value <= 0) return;
        if (call.params.near === true) return quad(0.8);
        if (now < far.start + p.away * slow + behindOf('away', FAR - 1) + 1) return;
        far.start = now;
        far.side = -far.side;
      },
      setPresence(v) {
        presence = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        brushed.dispose();
        if (parts.length > 0) ctx.assets.release(p.src);
        closeSheet(ctx, s);
      },
    };
  },
};
