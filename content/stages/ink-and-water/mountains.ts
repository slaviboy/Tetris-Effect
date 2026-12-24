import { AdditiveBlending, ClampToEdgeWrapping, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, TextureLoader, type Node, type Texture } from 'three/webgpu';
import { attribute, exp, float, max, mix, positionWorld, sin, smoothstep, tan, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, frameUniforms, noBloom, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { cardGeometry, groupsOf, landAt, mistOn, placeCards, zPlace, type Placed } from './cards';
import { mossCloud, zMoss, zStars } from './moss';
import { moonSide, sheetTones, turningNode } from './paper';
import { runsCloud, zRuns } from './runs';
import { as, asSeen, closeSheet, DEG, EYE, fieldAt, grainAt, GROUPS, lagNode, lakeDepth, mistNode, openSheet, paintedBy, paintedNode, ringNodes, tickSheet, turnNodes, valleyNode, viewOf, washNode, wetNode, type F, type Sheet, type V2, type V3, type V4 } from './sheet';

/**
 * Ink and Water: the mountains, painted cards of real cliffs (cards.ts, and the script that paints
 * them), each with its likeness in the lake.
 *
 * The cards are laid from the far ones to the near ones, in lots that do not cover each other, each lot
 * twice. First black, as opaque as the paint will be: it takes away what lies behind. Then their light. By night that is silver strokes on
 * indigo, by day ink on gold silk and, when the ink has dried, the mineral colours: azurite on the
 * heights, malachite on the slopes, ochre at the feet. Each place turns when the wet front reaches
 * it. Mist lies where the land itself is low or far, because the script has measured that.
 *
 * On the cards live dots: moss along the crests (moss.ts), and water that runs down the flutes and
 * pours when a clear's wet brush has passed (runs.ts).
 */

const schema = z.object({
  picture: z.string().default('textures/mountains.avif'),
  cards: z.array(zPlace).min(1),
  /** Night: light of the silver strokes, of the rock under them, and what is left of the strokes behind the board. */
  silver: z.number().min(0).default(1),
  rock: z.number().min(0).default(1),
  valleyGlow: z.number().min(0).max(1).default(0.35),
  /** Day: strength of the ink, and light of the colours. */
  ink: z.number().min(0).max(2).default(0.82),
  paint: z.number().min(0).max(2).default(1),
  /** Light of the mist on the mountains at night, and what is left of it in the valley by day. */
  mistLight: z.number().min(0).default(0.2),
  valleyMist: z.number().min(0).default(0.035),
  /** What the wet brush of a clear does: how much brighter the silver, how much deeper the colours. */
  wet: z.tuple([z.number().min(0), z.number().min(0).max(1)]).default([1.3, 0.35]),
  /** The likeness in the lake: how much of it there is at the shore, over how many degrees it is lost, how far the water moves it. */
  mirror: z.object({ strength: z.number().min(0).max(1).default(0.85), fade: z.number().positive().default(8), sway: z.number().min(0).default(1) }).prefault({}),
  moss: zMoss,
  runs: zRuns,
  stars: zStars,
  seed: z.number().int().default(5),
});
type Params = z.infer<typeof schema>;

/** The painting. One grey point where there is none (tests). The caller disposes it. */
async function painting(ctx: EnvironmentContext, src: string): Promise<Texture> {
  const url = ctx.assets.url(src);
  const t: Texture = url ? await new TextureLoader().loadAsync(url) : new DataTexture(new Uint8Array([90, 90, 180, 255]), 1, 1);
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * What stands farther off than each of these is a lot of its own, laid before the next: the coast, the
 * towers a QUAD leaves, the two great mountains, the islets. Cards have soft sides, and what stands
 * behind them must be all there before they are laid over it.
 */
const LOTS = [500, 250, 140, 0] as const;
const [COAST, TOWERS] = LOTS;

function skin(s: Sheet, p: Params, picture: Texture, glow: F, calm: number): { cover: F; color: V3 } {
  const real = as<V2>(attribute<'vec2'>('real', 'vec2'));
  const form = as<V4>(attribute<'vec4'>('form', 'vec4'));
  const kind = as<V4>(attribute<'vec4'>('kind', 'vec4'));
  const edge = as<V3>(attribute<'vec3'>('edge', 'vec3'));
  const { az, el } = viewOf(as<V3>(positionWorld as unknown as Node<'vec3'>));
  const mirrored = form.w;
  const depth = lakeDepth(az, el);

  // The lake moves what it repeats: level swells, more of them the nearer, and the rings of the drops.
  const under = as<F>(real.y.sub(el).mul(0.5).max(0));
  const swell = sin(el.mul(5.2).add(s.u.waterClock.mul(1.15))).add(sin(el.mul(11.7).sub(s.u.waterClock.mul(1.7)).add(az.mul(0.21))).mul(0.55));
  const rings = ringNodes(s, as<F>(tan(az.mul(DEG)).mul(depth).add(EYE.x)), as<F>(float(EYE.z).sub(depth)));
  const moved = vec2(swell.mul(under.mul(0.03).add(0.035)).add(rings.slope.mul(0.5)), swell.mul(under.mul(0.012)).add(rings.slope.mul(0.4))).mul(p.mirror.sway * calm);
  const t = as<V4>(texture(picture, uv().add(moved.mul(edge.yz).mul(mirrored))));
  const [ink, silver] = [t.x, t.y];
  const light = as<F>(t.z.sub(0.2).div(0.8).clamp(0, 1));
  const spare = t.w.sub(0.25).div(0.75).clamp(0, 1);

  // Painted by a hand: the strokes first, the washes after them; and out of the empty silk towards the board.
  const grainy = grainAt(s, as<F>(az.div(9).add(kind.z)), as<F>(el.div(9)));
  const { painted, fresh } = paintedNode(s, as<F>(varying(form.x)), as<F>(form.y.add(grainy.y.sub(0.5).mul(0.24)).sub(max(ink, silver).mul(0.14)).clamp(0, 1)));
  // Towards the board it parts into level fingers, as clouds of gold leaf end on a screen.
  const fingers = grainAt(s, as<F>(az.div(70).add(kind.z)), as<F>(el.div(9).add(0.37))).x.sub(0.5);
  // (Its heights end sooner than its feet: a ridge goes down into the lake.)
  const ends = edge.x.sub(form.z.mul(0.5).mul(float(1).sub(edge.x)));
  const beside = smoothstep(0.3, 0.7, ends.add(fingers.mul(5.5).mul(edge.x).mul(float(1).sub(edge.x))));
  const broken = smoothstep(0.26, 0.66, grainAt(s, as<F>(az.div(31).add(0.4)), as<F>(el.div(4.4).add(s.u.waterClock.mul(0.021)))).w);
  const likeness = exp(under.div(-p.mirror.fade)).mul(p.mirror.strength).mul(broken.mul(0.62).add(0.38));
  const field = fieldAt(s, az, el);
  const tones = sheetTones(s, az, el, as<F>(field.z));
  const shadow = valleyNode(s, az, el, depth);
  // Its foot is lost in the lake, and its side in the pool of night behind the board (what stands far behind the board is seen in it).
  const foot = smoothstep(0, 0.07, form.z.add(grainy.x.sub(0.5).mul(0.05)));
  const outside = mix(float(1).sub(smoothstep(0.25, 0.75, shadow)), float(1), smoothstep(COAST, COAST + 200, kind.w));
  // Mist has an edge here (thinned over black it would be brown), and what stands near by stands before all of it.
  const mist = smoothstep(0.4, 0.6, mistNode(s, as<F>(real.x), as<F>(real.y), as<F>(spare.mul(1.75).mul(edge.x.mul(0.55).add(0.45)).div(kind.y.max(0.05)).add(form.z.mul(1.5))), as<F>(kind.z))).mul(smoothstep(125, 165, kind.w));
  const clear = float(1).sub(mist).mul(float(1).sub(kind.x));
  // Low down, mist does not lay silk over the rock but takes the rock away: what lies behind is the lake, not the sky. So it does to the far towers, which stand before the coast.
  const lying = mist.mul(smoothstep(0.42, 0.12, form.z).max(smoothstep(TOWERS, TOWERS + 20, kind.w))).mul(0.96);
  // A far tower has no foot at all: it rises out of the mist.
  const tower = smoothstep(TOWERS, TOWERS + 20, kind.w).mul(float(1).sub(smoothstep(COAST, COAST + 200, kind.w)));
  const risen = mix(float(1), smoothstep(0.34, 0.62, form.z.add(grainy.x.sub(0.5).mul(0.3))), tower);
  const cover = smoothstep(0.05, 0.19, t.z).mul(painted).mul(beside).mul(foot).mul(risen).mul(outside).mul(float(1).sub(lying)).mul(mix(float(1), likeness, mirrored));
  const wet = wetNode(s, as<F>(real.x), as<F>(float(1).sub(form.z)));

  // --- by day: ink on the silk, then colours from the crests down, coarse as ground stone is
  const rise = form.z.add(light.sub(0.5).mul(0.16)).add(grainy.y.sub(0.5).mul(0.22));
  const stone = mix(s.tones.ochre, mix(s.tones.malachite, s.tones.azurite, smoothstep(0.42, 0.8, rise)), smoothstep(0.03, 0.26, rise));
  const inkOnly = tones.day.mul(light.mul(0.66).add(0.26));
  const mineral = stone.mul(light.pow(1.3).mul(0.88).add(0.2)).mul(tones.grit.sub(0.5).mul(0.3).add(1)).mul(p.paint);
  const laid = smoothstep(0, 0.3, s.u.colour.mul(1.3).sub(float(1).sub(rise).mul(0.55)).sub(grainy.x.mul(0.45)));
  const deeper = float(1).sub(wet.min(1).mul(p.wet[1]));
  const painting1 = mix(inkOnly, mineral, laid)
    .mul(exp(vec3(3.4, 3.2, 2.8).mul(ink.mul(p.ink).mul(wet.mul(0.35).add(fresh.mul(0.3)).add(1))).negate()))
    // Wet colour is deeper and purer than dry.
    .mul(mix(vec3(1, 1, 1), vec3(0.75, 0.95, 1), float(1).sub(deeper)))
    .mul(deeper);
  const day = mix(tones.day, painting1, clear)
    .mul(washNode(s, shadow))
    .add(s.tones.mist.mul(mist.mul(shadow).mul(p.valleyMist)));

  // --- by night: silver on indigo, most of it under the moon
  const near = smoothstep(420, 130, kind.w);
  const strokes = mix(s.tones.distant, s.tones.moonlit, near.mul(0.75).add(0.2))
    .mul(silver.mul(light.mul(0.75).add(0.25)))
    .mul(moonSide(s, az).mul(0.75).add(0.35))
    .mul(mix(float(1), float(p.valleyGlow), shadow))
    .mul(wet.mul(p.wet[0]).add(fresh.mul(1.6)).add(1))
    .mul(glow)
    .mul(0.62 * p.silver);
  const night = mix(tones.night, tones.night.mul(light.pow(1.6).mul(1.7).add(0.32)).mul(p.rock).add(strokes), clear)
    .add(s.tones.mist.mul(mist.mul(mist).mul(grainy.x.mul(0.5).add(0.75)).mul(moonSide(s, az)).mul(s.u.mistGlow).mul(p.mistLight)))
    .mul(float(1).sub(shadow.mul(0.4)));

  // Water goes down the gullies first, so they turn a little before the ribs.
  const turn = turnNodes(s, as<F>(field.x.add(tones.fine.sub(0.5).mul(0.05)).add(light.sub(0.6).mul(0.06))), lagNode(s, as<F>(kind.w)));
  return { cover: as<F>(cover.mul(s.u.presence)), color: asSeen(as<V3>(turningNode(s, as<V3>(night), as<V3>(day), turn, shadow).mul(cover).mul(s.u.presence))) };
}

/** The cards in their lots, each in two passes: black, then light. A lot nothing of which is painted yet is not drawn. */
function sheets(s: Sheet, p: Params, cards: readonly Placed[], picture: Texture, glow: F, calm: number): { meshes: Mesh[]; show(presence: number): void; dispose(): void } {
  const lots = LOTS.map((from, i) => cards.filter((c) => c.spec.distance > from && c.spec.distance <= (LOTS[i - 1] ?? Infinity))).filter((l) => l.length > 0);
  const geometries = lots.map((l) => cardGeometry(l));
  const { cover, color } = skin(s, p, picture, glow, calm);
  const black = noBloom(new MeshBasicNodeMaterial());
  black.colorNode = vec4(0, 0, 0, cover);
  black.transparent = true;
  black.alphaTest = 0.02;
  // The light is drawn on the same sheets: the black steps back a hair for it.
  black.polygonOffset = true;
  black.polygonOffsetFactor = 1;
  black.polygonOffsetUnits = 4;
  const light = noBloom(new MeshBasicNodeMaterial());
  light.colorNode = vec4(color, 1);
  light.blending = AdditiveBlending;
  light.transparent = true;
  light.depthWrite = false;
  for (const material of [black, light]) {
    material.fog = false;
    material.side = DoubleSide;
  }
  const meshes = geometries.flatMap((geometry, lot) =>
    [black, light].map((material, i) => {
      const mesh = new Mesh(geometry, material);
      mesh.name = i === 0 ? 'ink:behind' : 'ink:mountains';
      mesh.renderOrder = -27 + lot + i * 0.5;
      mesh.frustumCulled = false;
      return mesh;
    }),
  );
  return {
    meshes,
    show(presence) {
      meshes.forEach((m, i) => (m.visible = presence > 1e-3 && lots[i >> 1]!.some((c) => s.groupValues[c.group]!.x > 0)));
    },
    dispose() {
      for (const g of geometries) g.dispose();
      black.dispose();
      light.dispose();
      picture.dispose();
    },
  };
}

export const inkMountains: ComponentFactory<Params> = {
  type: 'inkMountains',
  version: 2,
  description: 'Painted cards of real cliffs: silver on indigo by night, ink and mineral colours on gold silk by day, with mist, their likeness in the lake, moss dots along the crests and water running down the flutes.',
  schema,
  async create(ctx, p) {
    const s = openSheet(ctx);
    const calm = ctx.quality.reducedMotion ? 0.35 : 1;
    const cards = placeCards(p.cards);
    const { arrivals } = groupsOf(p.cards);
    const picture = await painting(ctx, p.picture);
    const glow = floatUniform(1);
    const sheet = sheets(s, p, cards, picture, as<F>(glow), calm);
    const moss = mossCloud(s, cards, p.moss, p.stars, ctx.quality, p.seed);
    const runs = runsCloud(s, cards, p.runs, ctx.quality, p.seed);
    const clouds = [moss.cloud, runs.cloud];
    const group = new Group();
    group.name = 'ink:mountains';
    group.add(...sheet.meshes, ...clouds.map((c) => c.object));
    ctx.ground.provide((x, zz) => landAt(cards, x, zz).y);
    const open = s.mistAt;
    s.mistAt = (x, zz) => {
      const { card } = landAt(cards, x, zz);
      return card ? mistOn(card) : open(x, zz);
    };
    // The first frame finds the picture as it should be, not in the middle of being painted.
    let first = true;
    let now = 0;
    return {
      object: group,
      reactive: { glow, swell: moss.swell, flow: moss.flow, shimmer: moss.shimmer, runSpeed: runs.speed, runGlow: runs.glow },
      update(frame) {
        tickSheet(s, ctx, frame);
        now = frame.time;
        runs.update(frame.dt);
        const come = paintedBy(frame.game.progress, frame.game.daylight ?? 1);
        arrivals.forEach((at, i) => {
          const g = i + 1;
          s.wanted[g] = come >= at ? 1 : 0;
          if (first) s.groupValues[g]!.set(s.wanted[g]!, 0, 0, 0);
        });
        // In the menus the whole picture is there, the peaks a QUAD leaves as well.
        if (first && come >= 1 && frame.game.progress <= 0) for (let g = GROUPS - 4; g < GROUPS; g++) s.groupValues[g]!.set((s.wanted[g] = 1), 0, 0, 0);
        first = false;
        sheet.show(frame.presence);
      },
      onGameEvent(e) {
        // The brush goes over the picture again, wetter for more lines.
        if (e.kind !== 'clear') return;
        s.rewet(Math.min(1.1, 0.42 + e.lines * 0.17), now);
        runs.surge(Math.min(1, e.lines / 4));
      },
      onCall(call) {
        // `burst`: the same brush, on the music's word.
        if (call.action !== 'burst') return;
        const strength = Math.min(1, typeof call.params.strength === 'number' ? Math.max(0, call.params.strength) : 0.6) * frameUniforms.worldEvents.value;
        s.rewet(strength, now);
        runs.surge(strength * 0.6);
      },
      setPresence(v) {
        for (const c of clouds) c.setPresence(v);
        sheet.show(v);
      },
      dispose() {
        ctx.ground.provide(null);
        sheet.dispose();
        for (const c of clouds) c.dispose();
        closeSheet(ctx, s);
      },
    };
  },
};
