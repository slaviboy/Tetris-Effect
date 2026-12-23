import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, clamp, exp, float, int, max, mix, positionWorld, sin, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, noBloom, scaledCount, seeded, z, type ComponentFactory, type DotCloud, type DotNodes } from '@prismfall/sdk';
import { cleftNode, fallCloud, gapsOf, zFall } from './fall';
import { atEase, groupsOf, landAt, paintFolds, pileFolds, zFold, type Fold, type Marks } from './folds';
import { inked, lakeNodes, moonSide, sheetTones, turningNode } from './paper';
import { as, asSeen, closeSheet, fieldAt, GLOW, grainAt, GROUPS, lagNode, lakeDepth, mistNode, openMistNode, openSheet, PIXEL, pointAt, tickSheet, turnNodes, valleyNode, viewOf, WATER, washNode, wetNode, type F, type Sheet, type V2, type V3, type V4 } from './sheet';

/**
 * Ink and Water: the mountains, in level dots of ink (see folds.ts for how they are laid).
 *
 * Every fold is a sheet standing in the lake: a black body that hides what is behind it, the light
 * of the paper on it (a wash of ink that runs out from the crest, and mist, which is the paper left
 * empty), and its marks in front. The same marks are pale by night and ink by day; each turns when
 * the wet front reaches it, swells with the water and dries (sheet.ts). A second cloud is their
 * reflection, broken into level streaks by the water. All folds share one mesh and one cloud.
 */

const schema = z.object({
  folds: z.array(zFold).min(1),
  /** Marks at High detail, and how many of them are repeated in the lake. */
  count: z.number().int().min(1).max(200_000).default(84_000),
  reflected: z.number().int().min(0).max(80_000).default(13_000),
  /** Stars, by night only: how many, their light, and the elevations they fill. */
  stars: z.object({ count: z.number().int().min(0).max(5000).default(620), light: z.number().min(0).default(0.7), el: z.tuple([z.number(), z.number()]).default([1, 24]) }).prefault({}),
  /** Light of the marks at night, and what is left of it behind the board. */
  glow: z.number().min(0).default(1),
  valleyGlow: z.number().min(0).max(1).default(0.3),
  /** Ink of the marks by day (times each fold's tone), and size at night against day. */
  ink: z.number().min(0).max(2).default(1),
  nightSize: z.number().min(0.2).max(2).default(0.86),
  /** How much a mark swells as the wet front, or the brush of a clear, passes over it. */
  swell: z.number().min(0).max(4).default(0.9),
  rewet: z.number().min(0).max(3).default(0.55),
  /** How far marks drift with the air (pixels of a 1080-line picture), and how much further where they stand in mist. */
  drift: z.number().min(0).max(40).default(1.6),
  loosen: z.number().min(0).max(20).default(3.2),
  /** Moonlight rubbed onto the sides that face it, at night. */
  bodyLight: z.number().min(0).default(0.09),
  /** Light of the mist at the feet of the mountains at night, and what is left of it in the valley by day. */
  mistLight: z.number().min(0).default(0.2),
  valleyMist: z.number().min(0).default(0.035),
  /** The reflection: its strength at the shore, and how fast it fades towards the viewer (degrees). */
  mirror: z.object({ strength: z.number().min(0).max(1).default(0.85), fade: z.number().positive().default(6.5), stretch: z.number().min(1).max(8).default(2.1), sway: z.number().min(0).default(2.4) }).prefault({}),
  falls: z.array(zFall).max(4).default([]),
  /** Falling dots at High detail, for all falls together. */
  fallDots: z.number().int().min(0).max(40_000).default(5200),
  seed: z.number().int().default(5),
});
type Params = z.infer<typeof schema>;

/** Degrees over which a fold's foot is lost in the lake: a high mountain's more than an islet's. */
export const footOf = (f: Fold): number => Math.min(1.15, Math.max(0.2, f.height * 0.2));

/** The sheets of all folds in one geometry: position, and what the shader needs to know of the place. */
export function foldGeometry(folds: readonly Fold[]): BufferGeometry {
  const every = 4;
  const levels = [0, 0.03, 0.08, 0.16, 0.28, 0.45, 0.7, 1];
  let vertices = 0;
  let quads = 0;
  const columns = folds.map((f) => Math.ceil((f.crest.length - 1) / every) + 1);
  for (const c of columns) {
    vertices += c * levels.length;
    quads += (c - 1) * (levels.length - 1);
  }
  const position = new Float32Array(vertices * 3);
  const form = new Float32Array(vertices * 4);
  const place = new Float32Array(vertices * 4);
  const tint = new Float32Array(vertices * 2);
  const index = new Uint32Array(quads * 6);
  let v = 0;
  let q = 0;
  folds.forEach((f, k) => {
    const start = v;
    const n = columns[k]!;
    for (let c = 0; c < n; c++) {
      const i = Math.min(f.crest.length - 1, c * every);
      const az = f.az0 + i * f.step;
      const top = f.crest[i]!;
      const across = c / Math.max(1, n - 1);
      for (const l of levels) {
        const el = top + (f.foot - top) * l;
        const p = pointAt(az, el, f.spec.distance);
        position.set(p, v * 3);
        // Degrees below the crest, height above the foot in depths of its mist, which way it faces, the mist's phase.
        form.set([top - el, (el - f.foot) / f.spec.mist, f.lee[i]!, f.phase], v * 4);
        // Group, when it is painted, how far above its foot it is out of the lake's mist, how far its wash runs.
        place.set([f.group, Math.min(1, 0.06 + 0.5 * ((top - el) / Math.max(0.5, f.height)) + 0.34 * across), (el - f.foot) / footOf(f), f.spec.fall], v * 4);
        // Its wash by day, its light at night.
        tint.set([f.spec.wash, f.spec.light], v * 2);
        v++;
      }
    }
    const rows = levels.length;
    for (let c = 0; c < n - 1; c++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = start + c * rows + r;
        index.set([a, a + 1, a + rows, a + rows, a + 1, a + rows + 1], q);
        q += 6;
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('form', new BufferAttribute(form, 4));
  g.setAttribute('place', new BufferAttribute(place, 4));
  g.setAttribute('tint', new BufferAttribute(tint, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** How much of a mark or a body is painted yet: its group's painting has come as far as its place in the order. */
export function paintedNode(s: Sheet, group: F, order: F): { painted: F; fresh: F } {
  const g = as<V4>(s.u.groups.element(int(group.add(0.5))));
  const come = g.x.mul(1.12);
  const painted = smoothstep(order, order.add(0.12), come);
  // Wet from the brush: most where it has only just been.
  const fresh = g.y.mul(smoothstep(0.5, 0, come.sub(order))).mul(step(0.5, group));
  return { painted: as<F>(painted), fresh: as<F>(fresh.mul(painted)) };
}

/** What a clear's brush, the clear front and the player's warmth do to a mark. */
interface Mood {
  readonly glow: ReturnType<typeof floatUniform>;
  readonly swell: ReturnType<typeof floatUniform>;
  readonly flow: ReturnType<typeof floatUniform>;
  readonly shimmer: ReturnType<typeof floatUniform>;
}

/** Everything the marks' hooks need of a place, worked out once per mark. */
function markNodes(s: Sheet, d: DotNodes, mirrored: boolean) {
  const home = d.home;
  // A reflection turns, clouds over and is painted where the thing itself does.
  const real = mirrored ? as<V3>(vec3(home.x, float(WATER * 2).sub(home.y), home.z)) : home;
  const view = viewOf(home);
  const own = mirrored ? viewOf(real) : view;
  const field = fieldAt(s, view.az, view.el);
  const dark = valleyNode(s, view.az, view.el, lakeDepth(view.az, view.el));
  const grain = grainAt(s, as<F>(view.az.div(5.3)), as<F>(view.el.div(5.3)));
  const distance = d.extraB.z;
  const turn = turnNodes(s, as<F>(field.x.add(grain.y.sub(0.5).mul(0.05)).add(d.seed.sub(0.5).mul(0.05))), lagNode(s, as<F>(distance)));
  const mist = mistNode(s, own.az, own.el, as<F>(d.extra.z), as<F>(d.extra.w));
  const { painted, fresh } = paintedNode(s, as<F>(d.extraB.x), as<F>(d.extraB.y));
  const wet = wetNode(s, as<F>(distance));
  // In the valley it stays night: pale marks on the wash, held back.
  const valley = smoothstep(0.35, 0.8, dark);
  return { view, own, turn, mist: as<F>(mist), painted, fresh, wet, valley: as<F>(valley), shadow: dark, distance: as<F>(distance) };
}

function markCloud(s: Sheet, p: Params, mood: Mood, marks: Marks, mirrored: boolean, reduced: boolean): DotCloud {
  let known: { d: DotNodes; n: ReturnType<typeof markNodes> } | null = null;
  const of = (d: DotNodes) => {
    if (known?.d !== d) known = { d, n: markNodes(s, d, mirrored) };
    return known.n;
  };
  const time = frameUniforms.time;
  const calm = reduced ? 0.3 : 1;
  const hazeTone = (tone: F): V3 => as<V3>(mix(s.tones.near, s.tones.far, clamp(tone, 0, 1)));
  const nightTone = (tone: F): V3 => as<V3>(mix(s.tones.moonlit, s.tones.distant, clamp(tone.mul(1.15), 0, 1)));

  /** Ink over the paper, and light over the dark: both by one mark, at the opacity both need together. */
  const layers = (d: DotNodes) => {
    const n = of(d);
    const kind = d.extraB.w;
    const ink = d.color.z
      .mul(p.ink)
      .mul(n.turn.ink)
      .mul(float(1).sub(n.valley))
      .mul(float(1).sub(n.mist.mul(0.97)))
      .mul(n.wet.mul(p.rewet * 0.8).add(n.fresh.mul(0.5)).add(n.turn.swell.mul(0.35)).add(1))
      .mul(n.painted);
    // Night: a slow shimmer that travels through the marks, a finer one of their own.
    const twinkle = sin(time.mul(0.9).add(d.seed.mul(40))).mul(0.16).mul(mood.shimmer).add(sin(n.view.az.mul(0.42).sub(time.mul(0.55)).add(n.view.el.mul(0.8))).mul(0.12)).add(1);
    const stay = n.turn.night.max(n.valley.mul(0.5));
    const light = d.color.y
      .mul(p.glow)
      .mul(mood.glow)
      .mul(stay)
      .mul(mix(float(1), float(p.valleyGlow), n.shadow))
      .mul(float(1).sub(n.mist.mul(0.86)))
      .mul(n.wet.mul(1.5).add(n.fresh.mul(2)).add(1))
      .mul(clearFront(d.home).mul(float(1).sub(n.shadow)).mul(0.6).add(1))
      .mul(twinkle)
      .mul(n.painted)
      // Stars (kind 3) belong to the night only and never to the mist.
      .mul(mix(float(1), n.turn.night, step(2.5, kind)));
    let cover = ink;
    let shine = light.div(GLOW);
    if (mirrored) {
      const depth = n.own.el.sub(n.view.el).mul(0.5);
      const broken = grainAt(s, as<F>(n.view.az.div(31).add(d.seed.mul(0.02))), as<F>(n.view.el.div(4.4).add(s.u.waterClock.mul(0.03)))).w;
      const kept = exp(depth.max(0).div(-p.mirror.fade)).mul(p.mirror.strength).mul(smoothstep(0.3, 0.68, broken));
      cover = cover.mul(kept);
      shine = shine.mul(kept).mul(0.8);
    }
    return { cover: as<F>(cover.clamp(0, 1)), shine: as<F>(shine.clamp(0, 1)) };
  };
  let laid: { d: DotNodes; n: ReturnType<typeof layers> } | null = null;
  const layersOf = (d: DotNodes) => {
    if (laid?.d !== d) laid = { d, n: layers(d) };
    return laid.n;
  };

  return dotCloud({
    positions: marks.positions,
    sizes: marks.sizes,
    colors: marks.tones.reduce((out, v, i) => {
      if (i % 4 < 3) out[Math.floor(i / 4) * 3 + (i % 4)] = v;
      return out;
    }, new Float32Array(marks.count * 3)),
    extra: marks.shape,
    extraB: marks.place,
    seed: mirrored ? 12 : 11,
    blend: 'normal',
    minPixels: 1.1,
    // Its own distances: the paper has no air in it but the mist.
    haze: { color: '#000000', density: 1e-6 },
    name: mirrored ? 'ink:reflection' : 'ink:marks',
    renderOrder: mirrored ? -22 : -20,
    position: (d) => {
      const n = of(d);
      const pixel = n.distance.mul(PIXEL);
      const loose = float(1).sub(smoothstep(0.1, 1.5, d.extra.z)).mul(p.loosen).add(1);
      const reach = pixel.mul(p.drift * calm).mul(loose).mul(mood.flow).mul(clearFrontMotion(d.home).mul(1.6).add(1));
      let at = d.home.add(currents(as<V3>(d.home.div(n.distance.mul(0.17))), as<F>(s.u.flowClock.mul(0.7).add(d.extra.w.mul(9)))).mul(reach));
      if (mirrored) {
        // The lake moves: level swells push the streaks of the reflection to and fro, more nearer the viewer.
        const deep = n.own.el.sub(n.view.el).mul(0.5);
        const wave = sin(n.view.el.mul(5.2).add(s.u.waterClock.mul(1.15))).add(sin(n.view.el.mul(11.7).sub(s.u.waterClock.mul(1.7)).add(n.view.az.mul(0.21))).mul(0.55));
        at = at.add(vec3(wave.mul(pixel).mul(deep.mul(0.35).add(0.8)).mul(p.mirror.sway * calm), 0, 0));
      }
      return as<V3>(at);
    },
    scale: (d) => {
      const n = of(d);
      const breath = sin(time.mul(0.31).add(n.view.az.mul(0.12)).sub(n.view.el.mul(0.2))).mul(0.045 * calm).add(1);
      const wetness = s.u.wetness.mul(0.12).add(1).mul(mood.swell);
      const front = n.turn.swell.mul(p.swell).add(n.wet.mul(p.rewet)).add(n.fresh.mul(0.8)).add(1);
      return as<F>(mix(float(p.nightSize), float(1), n.turn.ink).mul(breath).mul(wetness).mul(front).mul(step(1e-3, n.painted)));
    },
    stretch: (d) => {
      const n = of(d);
      const grown = n.turn.swell.mul(p.swell * 0.6).add(n.wet.mul(p.rewet * 0.5)).add(1);
      const long = d.extra.x.mul(grown).mul(mirrored ? p.mirror.stretch : 1);
      return as<V3>(vec3(long, mirrored ? float(0) : long.mul(d.extra.y), 0));
    },
    light: (d) => {
      const { cover, shine } = layersOf(d);
      const tone = as<F>(d.color.x);
      return as<V3>(hazeTone(tone).mul(cover).add(nightTone(tone).mul(shine).mul(GLOW)).div(max(cover.add(shine), 1e-4)));
    },
    opacity: (d) => {
      const { cover, shine } = layersOf(d);
      return as<F>(clamp(cover.add(shine), 0, 1));
    },
  });
}

/** The marks a level lake repeats: dark ones first, those near the shore, mirrored below it. */
export function reflect(marks: Marks, count: number, seed: number): Marks {
  const rand = seeded(seed + 77);
  const chosen: number[] = [];
  const weight = (i: number): number => {
    if (marks.place[i * 4 + 3]! > 2.5) return 0;
    const up = (marks.positions[i * 3 + 1]! - WATER) / marks.place[i * 4 + 2]!;
    // Tangent of its height over the water: beyond about 0.3 its reflection is under the picture's edge.
    return up > 0.34 ? 0 : (marks.place[i * 4 + 3] === 0 ? 0.35 : 1) * Math.exp(-up / 0.16);
  };
  let total = 0;
  for (let i = 0; i < marks.count; i++) total += weight(i);
  const share = total > 0 ? count / total : 0;
  for (let i = 0; i < marks.count && chosen.length < count; i++) if (rand() < weight(i) * share) chosen.push(i);
  const pick = (from: Float32Array, width: number): Float32Array => {
    const out = new Float32Array(chosen.length * width);
    chosen.forEach((i, k) => out.set(from.subarray(i * width, i * width + width), k * width));
    return out;
  };
  const positions = pick(marks.positions, 3);
  for (let k = 0; k < chosen.length; k++) positions[k * 3 + 1] = WATER * 2 - positions[k * 3 + 1]!;
  const sizes = pick(marks.sizes, 1);
  // Fewer marks carry the same mountain: each a little larger.
  const larger = Math.min(1.9, Math.sqrt(Math.max(1, (total * 0.6) / Math.max(1, chosen.length))));
  for (let k = 0; k < sizes.length; k++) sizes[k] = sizes[k]! * larger;
  return { count: chosen.length, positions, sizes, tones: pick(marks.tones, 4), shape: pick(marks.shape, 4), place: pick(marks.place, 4) };
}

/** Stars among the marks: far points with no ink in them, thicker towards the top of the picture. */
export function withStars(marks: Marks, count: number, light: number, el: readonly [number, number], seed: number): Marks {
  if (count <= 0) return marks;
  const rand = seeded(seed + 31);
  const far = 1350;
  const n = marks.count + count;
  const out: Marks = { count: n, positions: new Float32Array(n * 3), sizes: new Float32Array(n), tones: new Float32Array(n * 4), shape: new Float32Array(n * 4), place: new Float32Array(n * 4) };
  for (let i = 0; i < count; i++) {
    const az = (rand() - 0.5) * 124;
    const p = pointAt(az, el[0] + (el[1] - el[0]) * Math.pow(rand(), 0.7), far);
    const bright = Math.pow(rand(), 3.2);
    out.positions.set(p, i * 3);
    out.sizes[i] = far * PIXEL * (1.3 + bright * 1.9);
    out.tones.set([0.25 + rand() * 0.75, light * (0.12 + 0.88 * bright), 0, rand()], i * 4);
    out.shape.set([0, 0, 40, rand()], i * 4);
    out.place.set([0, 0, far, 3], i * 4);
  }
  // Farthest first: the stars lie behind everything.
  out.positions.set(marks.positions, count * 3);
  out.sizes.set(marks.sizes, count);
  out.tones.set(marks.tones, count * 4);
  out.shape.set(marks.shape, count * 4);
  out.place.set(marks.place, count * 4);
  return out;
}

/** The black bodies and the paper's light on them. */
function bodies(s: Sheet, p: Params, folds: readonly Fold[]): { meshes: Mesh[]; dispose(): void } {
  const geometry = foldGeometry(folds);
  const form = as<V4>(attribute<'vec4'>('form', 'vec4'));
  const place = as<V4>(attribute<'vec4'>('place', 'vec4'));
  const tint = as<V2>(attribute<'vec2'>('tint', 'vec2'));
  const view = viewOf(as<V3>(positionWorld as unknown as Node<'vec3'>));
  const { az, el } = view;
  const field = fieldAt(s, az, el);
  const tones = sheetTones(s, az, el, as<F>(field.z));
  const grainy = grainAt(s, as<F>(az.div(9).add(form.w)), as<F>(el.div(9)));
  // Which parts of a fold still to come are painted yet; the edge of the paint is ragged.
  const done = paintedNode(s, as<F>(varying(place.x)), as<F>(place.y.add(grainy.y.sub(0.5).mul(0.2)).clamp(0, 1))).painted;
  // A foot has no edge: before it gets there, the mountain has become the lake that lies in front of it.
  const stands = smoothstep(0, 1, place.z.mul(1.7).sub(grainy.x.mul(1.1)));
  const painted = done.mul(step(0.02, stands));

  const black = noBloom(new MeshBasicNodeMaterial());
  black.colorNode = vec4(0, 0, 0, painted);
  black.alphaTest = 0.5;
  black.fog = false;
  black.side = DoubleSide;
  // The light is drawn on the same surface: the body steps back a hair for it.
  black.polygonOffset = true;
  black.polygonOffsetFactor = 1;
  black.polygonOffsetUnits = 4;

  const fine = tones.fine.sub(0.5).mul(0.05);
  const depth = lakeDepth(az, el);
  const shadow = valleyNode(s, az, el, depth);
  const washed = washNode(s, shadow);
  const mist = mistNode(s, az, el, as<F>(form.y), as<F>(form.w));
  const clear = float(1).sub(mist);
  // The wash runs out below the crest, wetter in places, and never quite ends before the mist.
  const run = exp(form.x.div(place.w.mul(1.25)).negate()).mul(0.78).add(0.22);
  const facing = form.z.mul(0.72).add(0.42);
  const wash = tint.x.mul(facing).mul(run).mul(grainy.x.sub(0.5).mul(0.9).add(1)).mul(cleftNode(p.falls, az, el)).mul(clear).mul(wetNode(s, view.distance).mul(0.35).add(1)).clamp(0, 1);
  const farness = smoothstep(90, 360, view.distance);
  const ink = mix(s.tones.near, s.tones.far, farness);
  const day = tones.day
    .mul(mix(vec3(1, 1, 1), ink.div(s.tones.paper), wash))
    .mul(washed)
    .add(s.tones.mist.mul(mist.mul(shadow).mul(p.valleyMist)));
  // Moonlight on the side that faces it, rubbed on: it takes on the stone's high places only.
  const rubbed = smoothstep(0.36, 0.76, grainy.y.mul(0.72).add(tones.grit.mul(0.28)));
  const lit = mix(s.tones.moonlit, s.tones.distant, farness).mul(exp(form.x.div(place.w.mul(0.9)).negate()).mul(float(1).sub(form.z).mul(0.9).add(0.1)).mul(clear).mul(rubbed).mul(tint.y).mul(mix(float(1), float(0.4), farness)).mul(p.bodyLight));
  const night = tones.night
    .mul(clear.mul(0.34).add(0.08))
    .add(lit)
    .add(s.tones.mist.mul(mist.mul(mist).mul(grainy.x.mul(0.5).add(0.75)).mul(moonSide(s, az)).mul(s.u.mistGlow).mul(p.mistLight)))
    .mul(float(1).sub(shadow.mul(0.4)));
  // The lake at the same place, which turns with the paper and not with the mountain.
  const veil = openMistNode(s, az, el);
  const lake = lakeNodes(s, az, el, depth, tones.night, veil);
  const lakeDay = inked(tones.day, lake.density).mul(washed).add(s.tones.mist.mul(veil.mul(shadow).mul(lake.offshore).mul(s.look.valleyMist)));
  const lakeNow = turningNode(as<V3>(lake.night.mul(float(1).sub(shadow.mul(0.4)))), as<V3>(lakeDay), turnNodes(s, as<F>(field.x.add(fine))), shadow);
  const bodyNow = turningNode(as<V3>(night), as<V3>(day), turnNodes(s, as<F>(field.x.add(fine)), lagNode(s, view.distance)), shadow);
  // The empty paper at the foot of what stands nearer than the far shore is the lake's, not the sky's.
  const lying = mist.mul(smoothstep(1.35, 0.45, form.y)).mul(smoothstep(-3.6, -5.6, el));
  const shown = mix(lakeNow, bodyNow, stands.mul(float(1).sub(lying)));
  const light = noBloom(new MeshBasicNodeMaterial());
  light.colorNode = vec4(asSeen(as<V3>(shown.mul(step(0.5, painted)).mul(s.u.presence))), 1);
  light.blending = AdditiveBlending;
  light.transparent = true;
  light.depthWrite = false;
  light.fog = false;
  light.side = DoubleSide;

  const body = new Mesh(geometry, black);
  body.name = 'ink:bodies';
  body.renderOrder = -40;
  const paper = new Mesh(geometry, light);
  paper.name = 'ink:washes';
  paper.renderOrder = -26;
  for (const m of [body, paper]) m.frustumCulled = false;
  return {
    meshes: [body, paper],
    dispose() {
      geometry.dispose();
      black.dispose();
      light.dispose();
    },
  };
}

/**
 * How far the painting has come, 0..1: the run's progress; or, where there is none (menus, Zen, a
 * run without a goal), as far as the light of the run says, which always comes. Full light without
 * progress is a menu: everything is there.
 */
export function paintedBy(progress: number, light: number): number {
  return Math.max(progress, light > 0.995 ? 1 : 0.62 * Math.sqrt(Math.max(0, light)));
}

export const inkMountains: ComponentFactory<Params> = {
  type: 'inkMountains',
  version: 1,
  description: 'Mountains piled up from folds and painted in level dots: pale on black by night, ink on paper by day, with their mist, their reflection in the lake and their waterfalls.',
  schema,
  async create(ctx, p) {
    const s = openSheet(ctx);
    const { detail, particles, reducedMotion } = ctx.quality;
    const folds = pileFolds(p.folds, p.seed);
    const { arrivals } = groupsOf(p.folds);
    const painted = await atEase(paintFolds(folds, scaledCount(p.count, detail, particles), p.seed, gapsOf(p.falls)));
    const marks = withStars(painted, scaledCount(p.stars.count, detail, particles), p.stars.light, p.stars.el, p.seed);
    const mood: Mood = { glow: floatUniform(1), swell: floatUniform(1), flow: floatUniform(1), shimmer: floatUniform(1) };
    const group = new Group();
    group.name = 'ink:mountains';
    const body = bodies(s, p, folds);
    const clouds = [markCloud(s, p, mood, marks, false, reducedMotion), markCloud(s, p, mood, reflect(marks, scaledCount(p.reflected, detail, particles), p.seed), true, reducedMotion)];
    const fall = p.falls.length > 0 && p.fallDots > 0 ? fallCloud(s, p.falls, scaledCount(p.fallDots, detail, particles), p.seed, reducedMotion) : null;
    if (fall) clouds.push(fall.cloud);
    group.add(...body.meshes, ...clouds.map((c) => c.object));
    ctx.ground.provide((x, zz) => landAt(folds, x, zz).y);
    const open = s.mistAt;
    s.mistAt = (x, zz) => {
      const f = landAt(folds, x, zz).fold;
      return f ? { phase: f.phase, foot: f.foot, depth: f.spec.mist } : open(x, zz);
    };
    // The first frame finds the picture as it should be, not in the middle of being painted.
    let first = true;
    let now = 0;
    return {
      object: group,
      reactive: { glow: mood.glow, swell: mood.swell, flow: mood.flow, shimmer: mood.shimmer, ...(fall ? { fallSpeed: fall.speed, fallGlow: fall.glow } : {}) },
      update(frame) {
        tickSheet(s, ctx, frame);
        now = frame.time;
        fall?.update(frame.dt);
        const come = paintedBy(frame.game.progress, frame.game.daylight ?? 1);
        for (let i = 0; i < arrivals.length; i++) {
          const g = i + 1;
          if (g >= GROUPS - 4) break;
          s.wanted[g] = come >= arrivals[i]! ? 1 : 0;
          if (first) s.groupValues[g]!.set(s.wanted[g]!, 0, 0, 0);
        }
        first = false;
      },
      onGameEvent(e) {
        // The brush goes over the mountains again, wetter for more lines.
        if (e.kind === 'clear') s.rewet(Math.min(1.1, 0.42 + e.lines * 0.17), now);
      },
      onCall(call) {
        // `burst`: the same brush, on the music's word.
        if (call.action === 'burst') s.rewet(Math.min(1, typeof call.params.strength === 'number' ? Math.max(0, call.params.strength) : 0.6) * frameUniforms.worldEvents.value, now);
      },
      setPresence(v) {
        for (const c of clouds) c.setPresence(v);
        for (const m of body.meshes) m.visible = v > 0.02;
      },
      dispose() {
        ctx.ground.provide(null);
        body.dispose();
        for (const c of clouds) c.dispose();
        closeSheet(ctx, s);
      },
    };
  },
};
