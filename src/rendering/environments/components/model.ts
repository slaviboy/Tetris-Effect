import { AnimationClip, AnimationMixer, Box3, Color, CustomBlending, DoubleSide, Group, LoopOnce, Mesh, MeshBasicNodeMaterial, OneMinusSrcAlphaFactor, PropertyBinding, Quaternion, SkinnedMesh, SrcAlphaFactor, Vector3, type AnimationAction, type Bone, type Material, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { cameraPosition, diffuseColor, float, length, mix, mrt, normalView, normalWorld, output, positionView, positionViewDirection, positionWorld, smoothstep, texture, uniform, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { z } from 'zod';
import type { CallInfo, ComponentFactory } from '../../../sdk/types';
import { alongBody } from '../../particles/bodyAxis';
import { PosedPoints, candidatePoints, createBodyTrail, pickEmitters, swingOf, type BodyPoint, type TrailBody } from '../../particles/bodyTrail';
import { OPAQUE, cutoutMap, lightParts, sampleModel, texelReader, type SurfaceSampleSet } from '../../particles/meshSampler';
import { createSurfaceParticles, type GlowOptions, type SurfaceParticleOptions, type SurfaceParticles } from '../../particles/surfaceParticles';
import { environmentUniforms } from '../../shaders/environmentUniforms';
import { clearFront } from '../../shaders/clearFront';
import { createGroundShadows } from './groundShadow';
import { createRemapper, materialRuleSchema } from './materialRemap';
import { colorUniform, floatUniform, hazeColor, seeded, zColor, zHaze, zVec3 } from './common';
import { waveCaustics } from './waveCaustics';
import { RevealTracker, buildPath, feetSpeed, holdBones, inPlaceClip, lateralWaypoints, orderedStops, passWaypoints, pathState, stopWeight, strollTime, aheadOf, herdRounds, type HerdRound, type PathPlan, type PathShape } from './modelMotion';

const zStop = z.object({
  /** Share of the path (0..1) where the walker halts. */
  at: z.number().gt(0).lt(1),
  /** Seconds it stays. */
  for: z.number().positive(),
  /** Clip it plays while it stands (crossfaded in as it slows down); default: the walk pose holds. */
  clip: z.string().optional(),
});

const zGround = z.object({ color: zColor, height: z.number().positive().default(1) });
const zWaterLight = z.object({ strength: z.number().min(0).default(0.4), scale: z.number().positive().default(0.12), speed: z.number().default(0.35), color: zColor.default('#9ff6ff') });
const zLight = z.object({
  /** Light from all around, on the model's own colours. */
  fill: z.object({ color: zColor.default('#ffffff'), strength: z.number().min(0).default(0) }).prefault({}),
  /** The bright edge of a body with a light behind and above it; `width` is how far it reaches in from the edge. */
  rim: z.object({ color: zColor.default('#cfe6ff'), strength: z.number().min(0).default(0), width: z.number().min(0.05).max(1).default(0.35) }).prefault({}),
  /** How much of both there is by day and at night (the host's night takes most of a surface's light away). */
  day: z.number().min(0).default(1),
  night: z.number().min(0).default(1),
});
const zShadow = z.object({ strength: z.number().min(0).max(1).default(0.5), size: z.number().positive().default(1) });

const schema = z.object({
  src: z.string(),
  /** Regex on top-level node names to keep (others are dropped). */
  include: z.string().optional(),
  /** Move the kept nodes so their footprint centre is the origin and their base sits at y = 0. */
  recenter: z.boolean().default(true),
  instances: z
    .array(
      z.object({
        position: zVec3,
        /** Heading in degrees. */
        yaw: z.number().default(0),
        scale: z.number().positive().default(1),
        /** Sit on the terrain (position y becomes an offset from the ground). */
        snapToGround: z.boolean().default(true),
        /** Slow tumble around a random axis, degrees per second (floating rocks, debris). */
        spin: z.number().default(0),
        /**
         * Kept out of sight until a `pass` call-in sends it past the camera (since SDK 1.5); its
         * position only sets where it rests unseen, and `walk` is ignored.
         */
        pass: z.boolean().default(false),
        /**
         * Walks from `position` through `via` to `to` at `speed` units per second and loops,
         * assembling from its particles at the start and dispersing at the end (`fade`: share of the
         * path; 0 = never). It faces the way it walks; `yaw` is then the model's own heading offset.
         */
        walk: z
          .object({
            to: zVec3,
            /** Waypoints between `position` and `to`. */
            via: z.array(zVec3).max(32).default([]),
            /** Back from `to` to `position` (an endless loop: no assembling or dispersing). */
            closed: z.boolean().default(false),
            /** A smooth curve through the points instead of straight legs. */
            smooth: z.boolean().default(false),
            speed: z.number().positive().default(1.2),
            phase: z.number().min(0).max(1).default(0),
            fade: z.number().min(0).max(0.45).default(0.12),
            /** Pauses along the path, each easing in and out, optionally with its own clip (grazing, howling). */
            stops: z.array(zStop).max(8).default([]),
            /** Seconds to slow into a stop and to get going again. */
            ease: z.number().min(0).default(1.2),
            /** Pitch with the ground slope (snapped) or the path's climb (free). */
            tilt: z.boolean().default(true),
            /** Roll into turns, degrees at the tightest turn (flyers, swimmers). */
            bank: z.number().min(0).max(80).default(0),
            /**
             * How much its pace wanders along the way (since SDK 1.10), as a share of `speed`: it
             * hurries a little and dawdles a little, each walker on its own time, so that a herd
             * does not march in step. Its feet follow, whatever the pace.
             */
            stroll: z.number().min(0).max(0.6).default(0),
          })
          .optional(),
      }),
    )
    .min(1),
  /** Optional material rules; unmatched materials keep the model's own PBR textures. */
  materials: z.array(materialRuleSchema).default([]),
  /** Scales the materials' own colour (night scenes dim real assets without dimming the board). */
  exposure: z.number().min(0).default(1),
  /** Multiplies the materials' colour (sRGB hex), e.g. a cool moonlight cast. */
  tint: zColor.optional(),
  /**
   * The world's own distance haze on the solid model (since SDK 1.8), in place of the scene fog:
   * give it the terrain's `haze` values and what stands on the ground fades with the ground.
   */
  haze: zHaze.optional(),
  /**
   * The solid model's foot fades into the ground it stands on (since SDK 1.8): over `height` world
   * units up from the ground, into `color` (the ground's colour as it looks there, lit), so there
   * is no hard line where a rock or a coral meets sand.
   */
  ground: zGround.optional(),
  /**
   * The light a rippling water surface throws on the solid model (since SDK 1.8): the terrain's
   * `waves` caustics on its upward faces. Give it the terrain's `scale` and `speed`.
   */
  caustics: zWaterLight.optional(),
  castShadow: z.boolean().default(false),
  /**
   * Light on the solid model that the scene's lamps do not give (since SDK 1.11): a whale in the
   * deep, where no lamp reaches, or a moonlit back. It follows the layer's `brightness`; the rim
   * also follows its `glow`, and brightens as the clear wave passes (`particles.clearWave`).
   */
  light: zLight.optional(),
  /** A soft dark patch on the ground under every instance that stands on it (since SDK 1.11): what makes a body stand and not float. */
  shadow: zShadow.optional(),
  /**
   * How a layer written for dots (`render: "particles"` or `"surface"`) looks when the player has
   * animals and things drawn as solid 3D models, which is the default (since SDK 1.11,
   * `quality.objects`). What is given here takes the place of the layer's own value.
   */
  solid: z
    .object({
      exposure: z.number().min(0).optional(),
      tint: zColor.optional(),
      materials: z.array(materialRuleSchema).optional(),
      haze: zHaze.optional(),
      ground: zGround.optional(),
      caustics: zWaterLight.optional(),
      castShadow: z.boolean().optional(),
      light: zLight.optional(),
      shadow: zShadow.optional(),
      /**
       * What walks on the ground turns round where its way would end in view, and walks home beside it,
       * where a creature made of dots scatters. Off: it fades away there.
       */
      turn: z.boolean().default(true),
      /** Drawn in dots all the same: what is made of light by nature. */
      keep: z.boolean().default(false),
    })
    .prefault({}),
  /**
   * Skeletal animation: a clip by name (default the first), with per-instance speed and phase
   * variation. `inPlace` removes the clip's own forward motion (root motion) so a walker can follow
   * its path; `stride` is the clip's ground speed in model units per second (measured from the
   * removed root motion when not given), or `"feet"` to measure it from the clip's own feet: how
   * fast they travel backwards while they are on the ground (for clips authored on the spot, or
   * whose root bone does not carry the walk). With a stride, a walker's legs follow the distance it
   * covers, so its feet never slide (speed and vary are then unused for it).
   */
  animation: z
    .object({
      clip: z.string().optional(),
      speed: z.number().default(1),
      vary: z.number().min(0).max(0.5).default(0.12),
      inPlace: z.boolean().default(false),
      /**
       * Bones (a pattern of their names) that keep the place and turn of the clip's first frame
       * (since SDK 1.10): a swimmer whose clip loops the loop goes on beating its wings and holds
       * its course.
       */
      hold: z.string().optional(),
      stride: z.union([z.number().positive(), z.literal('feet')]).optional(),
    })
    .optional(),
  /**
   * Procedural bone swing on top of any clip: bones whose names match `match` turn about `axis`
   * (in the bone's own space) by `degrees` · sin(2π(t / period + phase)) plus `offset`. Each
   * instance gets its own phase. For models whose rig has no usable clip (a turtle's flippers).
   */
  flex: z
    .array(
      z.object({
        match: z.string(),
        axis: zVec3.default([1, 0, 0]),
        degrees: z.number(),
        period: z.number().positive(),
        phase: z.number().default(0),
        offset: z.number().default(0),
      }),
    )
    .max(24)
    .default([]),
  /**
   * Arrival with the run: the creatures assemble from their particles as game progress (0..1)
   * goes from `from` to `to` (hidden before; in menus progress is 0). Once progress reaches
   * `unlock`, a QUAD or a perfect clear also calls them in for `hold` seconds. Unset: always there.
   */
  reveal: z
    .object({
      from: z.number().min(0).max(1).default(0),
      to: z.number().min(0).max(1).default(0.1),
      unlock: z.number().min(0).max(2).default(2),
      hold: z.number().positive().default(24),
    })
    .optional(),
  /**
   * solid: the model alone. surface: the model with particles on its surface. particles: only
   * particles sampled from the model. dissolve: the model breaks into its particles and reforms.
   */
  render: z.enum(['solid', 'surface', 'particles', 'dissolve']).default('solid'),
  particles: z
    .object({
      /** Particles per instance. */
      count: z.number().int().min(0).max(60000).default(4000),
      /**
       * Dots as close together on a small body as on a large one (since SDK 1.10): `count` is then the
       * largest instance's, and a calf beside its mother gets its share of it.
       */
      even: z.boolean().default(false),
      /** Regex on mesh or material names that get no particles (hair cards, shadow planes, props). */
      exclude: z.string().optional(),
      /**
       * Parts (a regex as in `exclude`) that get only this share of the dots their surface asks for
       * (since SDK 1.10). Hair is many cards one on the other: a tail's tuft or a mane has several
       * times the surface it shows, and its dots run together into a patch of light.
       */
      thin: z.object({ parts: z.string(), share: z.number().gt(0).max(1) }).optional(),
      /**
       * Dots only where the model's own colours are light (since SDK 1.10): a zebra is then drawn by its
       * white stripes, and the dark body of `occlude` is its black ones. Parts darker than `from`
       * (linear luminance) get `dark` of the dots their surface asks for, parts lighter than `to` all.
       */
      pattern: z.object({ from: z.number().min(0).max(1).default(0.08), to: z.number().min(0).max(1).default(0.3), dark: z.number().min(0).max(1).default(0.05) }).optional(),
      size: z.number().positive().default(0.25),
      brightness: z.number().min(0).default(1),
      tint: zColor.default('#ffffff'),
      /** 0 = the model's own surface colours, 1 = the tint. */
      colorMix: z.number().min(0).max(1).default(0),
      blend: z.enum(['additive', 'normal']).default('additive'),
      jitter: z.number().min(0).default(0.02),
      spread: z.number().min(0).default(6),
      wind: zVec3.default([3, 1, 0]),
      bloom: z.number().min(0).default(0.3),
      /** 0 = flat colour; up to 1 = lit through the surface normal from `light` (reads as a rounded body). */
      shading: z.number().min(0).max(1).default(0),
      /** World direction towards that light. */
      light: zVec3.optional(),
      /** Painted dots (`blend: "normal"`): 0 = soft puffs, 1 = crisp touches of a brush, which a bright world needs. Since SDK 1.10. */
      crisp: z.number().min(0).max(1).default(0),
      /** Pixels at which the model's texture is read for the dots' colours: raise it for a fine pattern (stripes, spots). Since SDK 1.10. */
      texels: z.number().int().min(16).max(2048).default(256),
      /** Saturation of the model's own colours (1 as sampled, 0 grey), e.g. to mute painted-in mouth colours. */
      saturation: z.number().min(0).max(1).default(1),
      /**
       * surface: plain dots coloured by the model. glow: luminous moving points (additive; dark
       * worlds). glowEdges: the plain dots plus a lighter overlay of glowing edges and shed sparkles
       * (bright worlds, where pure glow would wash out).
       */
      style: z.enum(['surface', 'glow', 'glowEdges']).default('surface'),
      /** The glowing points (styles glow and glowEdges); distances are world units. */
      glow: z
        .object({
          color: zColor.default('#5ad8ff'),
          /** 0 = the glow colour only, 1 = the model's own colours lifted to glow. */
          textureMix: z.number().min(0).max(1).default(0.2),
          /** Face-on body brightness relative to the edges: lower = stronger outlines. */
          core: z.number().min(0).max(1).default(0.35),
          edge: z.number().min(0).max(2).default(1),
          twinkle: z.number().min(0).max(1).default(0.5),
          /** Share of points that now and then flash. */
          sparkle: z.number().min(0).max(1).default(0.1),
          /** Orbit of each point around its surface point. */
          drift: z.number().min(0).default(0.04),
          /** Length and rate of the slow stream of points along the body. */
          flow: z.number().min(0).default(0.25),
          flowRate: z.number().min(0).default(0.12),
          /** Share of points shed into a fading wake behind the moving creature, their life and wander. */
          shed: z.number().min(0).max(1).default(0.12),
          shedLife: z.number().positive().default(2.5),
          shedSpread: z.number().min(0).default(1.2),
          /** Bass slowly breathes the glow; treble adds sparkle (both 0..1, never on the beat). */
          breathe: z.number().min(0).max(1).default(0.3),
          shimmer: z.number().min(0).max(1).default(0.4),
          /** glowEdges: share of `count` drawn as the glowing overlay. */
          overlay: z.number().min(0).max(1).default(0.35),
          /** Size of the glowing points relative to `size`. */
          size: z.number().positive().default(1),
          /** Brightness of the glowing points relative to `brightness` (glow), or absolute for the glowEdges overlay. */
          brightness: z.number().min(0).default(1),
          /**
           * Light left hanging where the body has just been (since SDK 1.10): the points that swing
           * the most (wing tips, tail, hooves) shed dots that stay where they were shed, drift and
           * fade, so that wings draw ribbons and a tail draws its wave (see bodyTrail).
           */
          trail: z
            .object({
              /** Dots of the trails, as a share of `count` (in addition to it). */
              share: z.number().min(0).max(2).default(0.35),
              /** Seconds a dot hangs. */
              seconds: z.number().min(0.1).max(8).default(0.8),
              /** How far it has strayed and drifted by then, and how far it has risen (negative sinks). */
              spread: z.number().min(0).default(0.3),
              rise: z.number().default(0),
              /** How many points of the body draw a thread each. */
              threads: z.number().int().min(4).max(600).default(140),
              /** Speeds of such a point (world units per second) between which it begins to leave light. */
              speed: z.tuple([z.number().min(0), z.number().positive()]).default([0.4, 2.5]),
              /** Default: the glow colour. */
              color: zColor.optional(),
              /** Relative to the glowing points. */
              size: z.number().positive().default(0.8),
              brightness: z.number().min(0).default(0.9),
            })
            .optional(),
          /** Bands of light that run through the body from the head to the tail (since SDK 1.10). */
          pulse: z
            .object({
              /** Light a band adds, relative to the body's. */
              strength: z.number().min(0).default(0.8),
              /** Bands on the body at once. */
              count: z.number().positive().default(1),
              /** Bands that start each second. */
              speed: z.number().min(0).default(0.35),
              /** Bands that start with every cycle of the creature's own clip instead (a beat of its wings or tail). */
              stroke: z.number().int().min(0).default(0),
              /** Share of the body's length a band covers. */
              width: z.number().min(0.01).max(0.5).default(0.12),
              color: zColor.default('#ffffff'),
            })
            .optional(),
        })
        .prefault({}),
      /**
       * The body hides its own far side and whatever is behind it (since SDK 1.10; with `render:
       * "particles"`), so that a dotted animal reads as solid against a bright landscape. `fill` lays
       * its silhouette under the dots in `color`, that much of it (0 none, 1 opaque). Painted dots then
       * take the layer's `haze` and `ground` as well.
       */
      occlude: z.union([z.boolean(), z.object({ fill: z.number().min(0).max(1).default(0), color: zColor.default('#000000') })]).default(false),
      /** Shimmer as the world clear wave passes the creatures (x their light; 0 = off). Since SDK 1.5. */
      clearWave: z.number().min(0).default(0),
      seed: z.number().default(1),
    })
    .prefault({}),
  /**
   * Near-field passes (since SDK 1.5): a `pass` call-in sends an instance marked `pass` along a path
   * close in front of the camera, on one side of the board and never across its screen rectangle
   * (widened by `margin`, in NDC): from `distance[1]` units away in to `distance[0]` (`in`), or out
   * the other way, over `duration` seconds, at NDC height `height`. `ground` keeps it on the terrain
   * (walkers) instead of flying; `y` keeps it at that world height instead (a swimmer at the water
   * line), and `arc` with `leaps` lifts it into that many leaps of `arc` units along the way, nose
   * following the arc. A call's params may override any of these, plus `instance` (index) and `side`
   * (`left`, `right`).
   */
  pass: z
    .object({
      duration: z.number().positive().default(7),
      distance: z.tuple([z.number().positive(), z.number().positive()]).default([18, 140]),
      height: z.number().min(-0.9).max(0.9).default(-0.15),
      margin: z.number().min(0).max(0.8).default(0.18),
      direction: z.enum(['in', 'out', 'alternate']).default('in'),
      side: z.enum(['left', 'right', 'alternate']).default('alternate'),
      ground: z.boolean().optional(),
      y: z.number().optional(),
      arc: z.number().min(0).default(0),
      leaps: z.number().int().min(1).max(12).default(1),
      scale: z.number().positive().default(1),
      /**
       * Since SDK 1.7: `axial` (default) sweeps from the distance past the camera; `lateral` crosses
       * the frame side-on at about `distance[1]` units (a caravan, a whale, a rider in the distance).
       */
      path: z.enum(['axial', 'lateral']).default('axial'),
      /**
       * Since SDK 1.10: a way of its own through the world, for a heavy animal that must not walk
       * through others: points in world units, `y` above the ground where it keeps to it. `path`,
       * `side`, `distance`, `height` and `margin` are not read then, and nothing keeps the way off
       * the board but the world that lays it.
       */
      way: z.array(zVec3).min(2).max(32).optional(),
    })
    .prefault({}),
  dissolve: z
    .object({
      /** Seconds per cycle (solid, break apart, hold, reform). */
      period: z.number().positive().default(30),
      /** Also break apart on QUADs and perfect clears. */
      onBigClears: z.boolean().default(true),
    })
    .prefault({}),
});

type Params = z.infer<typeof schema>;

/**
 * A layer written for dots, as a solid 3D model: the same places, walks, clips and call-ins, with
 * the look its `solid` block gives it. What stands on the ground gets a shadow unless it says otherwise.
 */
export function asSolid(p: Params): Params {
  const { keep, turn: _turn, ...look } = p.solid;
  if (keep) return p;
  const given = Object.fromEntries(Object.entries(look).filter(([, v]) => v !== undefined));
  return { ...p, shadow: { strength: 0.5, size: 1 }, ...given, render: 'solid' };
}

/** Dissolve curve over one cycle: solid, 3 s apart, 2.5 s scattered, 4 s back together. */
function cycleDissolve(t: number, period: number): number {
  const apart = 3;
  const hold = 2.5;
  const back = 4;
  const solid = Math.max(0, period - apart - hold - back);
  const x = ((t % period) + period) % period;
  if (x < solid) return 0;
  if (x < solid + apart) return (x - solid) / apart;
  if (x < solid + apart + hold) return 1;
  return Math.max(0, 1 - (x - solid - apart - hold) / back);
}

const smooth = (x: number): number => x * x * (3 - 2 * x);

/** Share of a layer's `reveal` at which its solid bodies come in, and the seconds that takes. */
const ARRIVES = 0.3;
const ARRIVAL_SECONDS = 2.5;

/**
 * What a solid model takes from the world around it, written into its material's output (after
 * its own lighting, before the host's night grade): the light no lamp of the scene gives it, the
 * water's light on its upward faces, its foot fading into the ground at `groundY` (a uniform for a
 * creature that moves over uneven ground), and the world's own haze in place of the scene fog.
 * Works on the classic materials a loaded model keeps: the renderer copies `outputNode` across.
 */
function dress(material: Material, p: Pick<Params, 'haze' | 'ground' | 'caustics' | 'light'>, time: Node<'float'>, groundY: number | ReturnType<typeof floatUniform>, shine?: Shine): void {
  const light = shine && p.light && (p.light.fill.strength > 0 || p.light.rim.strength > 0) ? p.light : null;
  if (!p.haze && !p.ground && !p.caustics && !shine) return;
  let rgb = output.rgb as unknown as Node<'vec3'>;
  if (shine) rgb = rgb.mul(shine.exposure) as unknown as Node<'vec3'>;
  if (light && shine) {
    // From above more than from below, as light falls in air and in water.
    const above = normalWorld.y.mul(0.5).add(0.5);
    const hour = mix(float(light.night), float(light.day), environmentUniforms.daylight).mul(shine.level);
    if (light.fill.strength > 0) rgb = rgb.add(diffuseColor.rgb.mul(colorUniform(light.fill.color)).mul(above.mul(0.7).add(0.3)).mul(hour).mul(light.fill.strength)) as unknown as Node<'vec3'>;
    if (light.rim.strength > 0) {
      const edge = smoothstep(1 - light.rim.width, 1, normalView.dot(positionViewDirection).abs().oneMinus());
      const wave = shine.wave > 0 ? float(1).add(clearFront().mul(shine.wave)) : float(1);
      rgb = rgb.add(colorUniform(light.rim.color).mul(edge.mul(edge)).mul(above).mul(hour).mul(shine.glow).mul(wave).mul(light.rim.strength)) as unknown as Node<'vec3'>;
    }
  }
  if (p.caustics) {
    const lines = waveCaustics(positionWorld as unknown as Node<'vec3'>, time, p.caustics.scale, p.caustics.speed);
    // Light from above: none on faces that look down, and it thins out with distance as on the ground.
    const lit = normalWorld.y.clamp(0, 1).mul(smoothstep(260, 40, length(positionWorld.sub(cameraPosition))));
    rgb = rgb.add(colorUniform(p.caustics.color).mul(lines.mul(lit).mul(p.caustics.strength)).max(0)) as unknown as Node<'vec3'>;
  }
  if (p.ground) {
    const above = typeof groundY === 'number' ? smoothstep(groundY, groundY + p.ground.height, positionWorld.y) : smoothstep(0, p.ground.height, positionWorld.y.sub(groundY));
    rgb = mix(uniform(new Color(p.ground.color)), rgb, above) as unknown as Node<'vec3'>;
  }
  const m = material as Material & { outputNode?: Node | null; fog?: boolean };
  if (p.haze) {
    const depth = positionView.z.negate().mul(p.haze.density);
    rgb = mix(rgb, hazeColor(p.haze), depth.mul(depth).negate().exp().oneMinus()) as unknown as Node<'vec3'>;
    m.fog = false;
  }
  m.outputNode = vec4(rgb, output.a);
}
/** What turns a solid model's own light (`light`) up and down: the layer's brightness, its glow, and the clear wave. */
interface Shine {
  /** All of the light on it (bindable `exposure`): a world with a time of day of its own dims its animals with it. */
  readonly exposure: ReturnType<typeof floatUniform>;
  readonly level: ReturnType<typeof floatUniform>;
  readonly glow: ReturnType<typeof floatUniform>;
  readonly wave: number;
}
const mod = (x: number, m: number): number => ((x % m) + m) % m;
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const AHEAD = new Vector3(0, 0, 1);
const AHEAD_OF = new Vector3();

/** Bounds of a model in its current pose: with its bones moved, and its shape changed by its morph targets. */
function poseBox(scene: Object3D): Box3 {
  scene.updateMatrixWorld(true);
  let morphs = false;
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh) {
      o.skeleton.update();
      o.computeBoundingBox();
    } else if (o instanceof Mesh && o.morphTargetInfluences?.length) morphs = true;
  });
  // A geometry's own box holds every shape it can take: a seal that lifts its head would lie on air.
  return new Box3().setFromObject(scene, morphs);
}

/**
 * A real 3D model (Blender export or a licensed scan) placed in the world, keeping its own PBR
 * materials, optionally animated by its skeleton, and optionally represented or enhanced by
 * particles sampled from its actual surface (see meshSampler / surfaceParticles). The solid model
 * fades with a dithered alpha so crossfades and dissolves stay sortable. Instances can walk paths
 * with stops (each with its own clip), feet matched to the clip's stride.
 */
export const modelComponent: ComponentFactory<Params> = {
  type: 'model',
  version: 1,
  description: 'Places a GLB model with its own materials, skeletal animation and surface particles (solid, surface, particles, dissolve); instances can walk paths.',
  schema,
  async create(ctx, authored) {
    const dotted = authored.render === 'particles' || authored.render === 'surface';
    const p = dotted && ctx.quality.objects === 'solid' ? asSolid(authored) : authored;
    const gltf = await ctx.assets.loadGLTF(p.src);
    const group = new Group();
    const presence = floatUniform(1);
    const lit = floatUniform(1);
    const remapper = createRemapper(p.materials, { time: ctx.uniforms.time, presence, music: floatUniform(0), emissive: lit }, false);
    const fading: Material[] = [];
    /** A solid body that comes and goes is blended with what is behind it while it does; a dithered one would be a cloud of dots. */
    const blends = p.render === 'solid' && (dotted || !!p.reveal || p.instances.some((i) => i.pass || (i.walk && !i.walk.closed && i.walk.fade > 0)));
    /** Cut-out materials (leaves, feathers): the share of the card's own alpha that is there, to fade with the rest. */
    const edges = new Map<Material, number>();
    interface Walker {
      root: Group;
      path: PathShape;
      plan: PathPlan;
      stops: { at: number; for: number; clip?: string }[];
      /** For one of a herd that walks by one clock: how far ahead of it, and how much later it does what the others do (see `HerdRound`). */
      ahead: number;
      late: number;
      fade: number;
      heading: number;
      lift: number;
      footing: ReturnType<typeof floatUniform> | null;
      snap: boolean;
      tilt: boolean;
      bank: number;
      scale: number;
      /** Half the body length along the walking direction (world units), for slope tilt. */
      reach: number;
      particles: SurfaceParticles | null;
      /** The glowing overlay of style glowEdges. */
      overlay: SurfaceParticles | null;
      /** World velocity along the path (for the glow wake). */
      velocity: Vector3;
      materials: Material[];
      walkAction: AnimationAction | null;
      /** Walk clip time base rate for walkers without a stride (seconds of clip per second). */
      walkRate: number;
      clipOffset: number;
      stopActions: Map<string, AnimationAction>;
      /** 0 = whole, 1 = dispersed (at the path ends). */
      apart: number;
      /** How its pace wanders, and where in that it is (radians). */
      stroll: number;
      mood: number;
      /** Seconds it has been held up by call-ins with `halt`, and how much it is held now (0..1). */
      held: number;
      halt: number;
    }
    interface Flexed {
      bone: Bone;
      rest: Quaternion;
      axis: Vector3;
      amp: number;
      offset: number;
      period: number;
      phase: number;
    }
    const walkers: Walker[] = [];
    /** Per instance: what call-ins and the bindable `visible` share act on. */
    interface Inst {
      root: Group;
      scene: Object3D;
      mixer: AnimationMixer | null;
      /** The looping clip it normally plays (walk or idle). */
      base: AnimationAction | null;
      walker: Walker | null;
      sets: SurfaceParticles[];
      materials: Material[];
      scale: number;
      heading: number;
      snap: boolean;
      lift: number;
      /** What it covers of the ground (world units), for its shadow. */
      print: { width: number; length: number };
      /** How far it is off the ground (a leap). */
      above: number;
      /** The height of the ground under it, for what fades its feet into it (null when it stands still). */
      footing: ReturnType<typeof floatUniform> | null;
      /** Shown share 0..1 (it fades towards its target at `fadeRate` per second). */
      fade: number;
      /** How much of it is there after everything that hides it (0..1), as `apply` last set it. */
      shown: number;
      fadeRate: number;
      /** A show or hide call's override of the bindable visible share, until `overrideUntil`. */
      override: number | null;
      overrideUntil: number;
      passer: boolean;
      /** Copies of the clips it plays by itself, for calls that ask for one of them (by name). */
      copies: Map<string, AnimationClip>;
      oneShot: { action: AnimationAction; start: number; duration: number; fade: number; halt: boolean } | null;
      run: { path: PathShape; start: number; duration: number; ground: boolean; arc: number; leaps: number } | null;
    }
    const insts: Inst[] = [];
    const mixers: AnimationMixer[] = [];
    const flexed: Flexed[] = [];
    const spinners: { obj: Object3D; axis: Vector3; speed: number }[] = [];
    const particleSets: SurfaceParticles[] = [];
    /** Brightness of a set relative to the layer's (bindable) particle brightness. */
    const brightnessOf = new Map<SurfaceParticles, number>();
    /** The light alone (the points laid over a painted body, and the trails), apart from the body's own dots. */
    const glowLevel = floatUniform(1);
    /** A solid model's own light: its layer's brightness relative to what the world asked for, and a call-in's flare. */
    const shine: Shine = { exposure: floatUniform(1), level: floatUniform(1), glow: glowLevel, wave: p.particles.clearWave };
    const shines = p.render === 'solid' && (dotted || !!p.light);
    const overlays = new Set<SurfaceParticles>();
    const rand = seeded(p.particles.seed * 6151);
    // Its own stream for what came later (trails, pulses, strolls): everything older keeps its numbers.
    const chance = seeded(p.particles.seed * 6151 + 104_729);
    const named = (name: string | undefined): AnimationClip | undefined => (name ? gltf.animations.find((a) => a.name === name) : undefined);
    const baseClip: AnimationClip | undefined = p.animation ? (named(p.animation.clip) ?? gltf.animations[0]) : undefined;
    // Nodes `include` keeps: clip tracks aimed at dropped ones are pruned (no unbound tracks).
    let kept: Set<string> | null = null;
    if (p.include) {
      const re = new RegExp(p.include, 'i');
      const names = new Set<string>();
      for (const child of gltf.scene.children) if (re.test(child.name)) child.traverse((o) => (names.add(o.name), names.add(o.uuid)));
      kept = names;
    }
    // Root motion removal works on the untouched source scene (rest pose), once per clip.
    const prepared = new Map<AnimationClip, { clip: AnimationClip; speed: number; forward: Vector3 | null }>();
    const prepare = (clip: AnimationClip): { clip: AnimationClip; speed: number; forward: Vector3 | null } => {
      let entry = prepared.get(clip);
      if (!entry) {
        const names = kept;
        const own = names ? new AnimationClip(clip.name, clip.duration, clip.tracks.filter((t) => names.has(PropertyBinding.parseTrackName(t.name).nodeName)), clip.blendMode) : clip;
        const bound = p.animation?.hold ? holdBones(own, new RegExp(p.animation.hold)) : own;
        entry = p.animation?.inPlace ? inPlaceClip(bound, gltf.scene) : { clip: bound, speed: 0, forward: null };
        prepared.set(clip, entry);
      }
      return entry;
    };
    const walkClip = baseClip ? prepare(baseClip) : undefined;
    // The clip's ground speed: given, measured from its feet, or the root motion that was removed.
    // Root motion only counts when it really carries the walk: a clip that merely drifts a little
    // (less than a third of the model's height over its whole length) plays on the spot.
    const strideParam = p.animation?.stride;
    const measureFeet = (): ReturnType<typeof feetSpeed> | null => (walkClip ? feetSpeed(walkClip.clip, gltf.scene) : null);
    let rootSpeed = walkClip?.speed ?? 0;
    let rootForward = walkClip?.forward ?? null;
    if (walkClip && rootSpeed > 0) {
      const probe = new AnimationMixer(gltf.scene);
      probe.clipAction(walkClip.clip).play();
      probe.setTime(0);
      const tall = poseBox(gltf.scene).getSize(new Vector3()).y;
      probe.stopAllAction();
      probe.uncacheRoot(gltf.scene);
      gltf.scene.updateMatrixWorld(true);
      if (rootSpeed * walkClip.clip.duration < tall * 0.3) {
        rootSpeed = 0;
        rootForward = null;
      }
    }
    let stride = typeof strideParam === 'number' ? strideParam : rootSpeed;
    let strideSource: 'given' | 'feet' | 'root' | 'none' = typeof strideParam === 'number' ? 'given' : stride > 0 ? 'root' : 'none';
    let feetInfo: ReturnType<typeof feetSpeed> | null = null;
    if (strideParam === 'feet' && walkClip) {
      feetInfo = measureFeet();
      if (feetInfo && feetInfo.speed > 0) {
        stride = feetInfo.speed;
        strideSource = 'feet';
      }
    }
    // The model's own forward axis, when the clip tells it (the way its root motion or its feet
    // travel): walkers and passers whose `yaw` is left at 0 are turned to face the way they go.
    const clipForward = feetInfo?.forward ?? rootForward;
    let autoHeading = 0;
    if (clipForward) {
      const a = Math.atan2(-clipForward.x, clipForward.z);
      const quarter = Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
      autoHeading = Math.abs(a - quarter) < 0.35 ? quarter : a;
    }
    const headingOf = (inst: Params['instances'][number]): number => (inst.yaw === 0 && (inst.walk || inst.pass) ? autoHeading : (inst.yaw * Math.PI) / 180);
    const tint = new Color(p.particles.tint).convertSRGBToLinear();
    const detail = ctx.quality.detail === 'low' ? 0.35 : ctx.quality.detail === 'medium' ? 0.65 : ctx.quality.detail === 'high' ? 1 : 1.3;
    const perInstance = Math.round(p.particles.count * detail * Math.min(1.5, Math.max(0.25, ctx.quality.particles)));
    const flexRules = p.flex.map((f) => ({ ...f, re: new RegExp(f.match, 'i'), axisV: new Vector3(...f.axis).normalize() }));
    // The glowing style; reduced motion keeps the glow but calms the drift and sheds much less.
    const g = p.particles.glow;
    const calm = ctx.quality.reducedMotion ? 0.3 : 1;
    const glowColor = new Color(g.color).convertSRGBToLinear();
    const glowOptions: GlowOptions = {
      color: [glowColor.r, glowColor.g, glowColor.b],
      textureMix: g.textureMix,
      core: g.core,
      edge: g.edge,
      twinkle: g.twinkle,
      sparkle: g.sparkle,
      drift: g.drift * (0.5 + calm * 0.5),
      flow: g.flow * calm,
      flowRate: g.flowRate,
      shed: g.shed * calm,
      shedLife: g.shedLife,
      shedSpread: g.shedSpread,
      breathe: g.breathe,
      shimmer: g.shimmer,
    };
    if (g.pulse) {
      const c = new Color(g.pulse.color).convertSRGBToLinear();
      (glowOptions as { pulse?: GlowOptions['pulse'] }).pulse = { strength: g.pulse.strength, count: g.pulse.count, width: g.pulse.width, color: [c.r, c.g, c.b] };
    }
    const glows = p.render !== 'solid' && p.particles.style !== 'surface';
    const trailSpec = glows ? g.trail : undefined;
    /** The points that leave a trail (the same ones on every instance), and the instances that do. */
    let emitters: BodyPoint[] = [];
    let bodySize = 0;
    const trailed: { inst: number; body: TrailBody }[] = [];
    const occlude = p.render !== 'particles' || p.particles.occlude === false ? null : p.particles.occlude === true ? { fill: 0, color: '#000000' } : p.particles.occlude;
    /** The bodies under the dots, by instance. */
    const bodies: { meshes: Mesh[]; materials: MeshBasicNodeMaterial[]; opacity: { value: number } }[] = [];
    // Every instance reuses the first one's samples (same points, its own meshes and skeleton).
    let template: { sets: SurfaceSampleSet[]; meshes: Mesh[] } | null = null;
    /** The first `share` of the samples, cut once and reused: instances that draw as many dots share their quads. */
    const cuts = new WeakMap<Float32Array, Map<number, SurfaceSampleSet[]>>();
    const firstOf = (sets: SurfaceSampleSet[], share: number): SurfaceSampleSet[] => {
      const key = sets[0]?.position;
      if (share >= 1 || !key) return sets;
      const known = cuts.get(key) ?? new Map<number, SurfaceSampleSet[]>();
      cuts.set(key, known);
      const cut = known.get(share) ?? subsetSets(sets, share);
      known.set(share, cut);
      return cut.map((set, i) => ({ ...set, mesh: sets[i]!.mesh }));
    };
    const largest = Math.max(...p.instances.map((i) => i.scale));
    const skip = p.particles.exclude ? new RegExp(p.particles.exclude, 'i') : null;
    const sparse = p.particles.thin ? { re: new RegExp(p.particles.thin.parts, 'i'), share: p.particles.thin.share } : null;
    const called = (m: Mesh, re: RegExp): boolean => re.test(m.name) || (Array.isArray(m.material) ? m.material : [m.material]).some((x) => re.test(x.name));
    const sampled = (m: Mesh): boolean => !skip || !called(m, skip);
    /** Dots a mesh gets, as a share of what its surface asks for. */
    const weight = (m: Mesh): number => (sampled(m) ? (sparse && called(m, sparse.re) ? sparse.share : 1) : 0);
    const meshesOf = (root: Object3D): Mesh[] => {
      const out: Mesh[] = [];
      root.traverse((o) => o instanceof Mesh && o.visible && sampled(o) && out.push(o));
      return out;
    };

    // Solid walkers whose way ends in view turn round there, the whole herd together (see `herdRounds`).
    const rounds = new Map<Params['instances'][number], HerdRound>();
    const homeward = dotted && p.render === 'solid' && p.solid.turn ? p.instances.filter((i) => i.walk && !i.pass && !i.walk.closed && i.walk.fade > 0 && i.snapToGround) : [];
    const wayOf = (i: Params['instances'][number]): Vector3[] => [new Vector3(...i.position), ...i.walk!.via.map((v) => new Vector3(...v)), new Vector3(...i.walk!.to)];
    const layRounds = (length: number): void => {
      if (homeward.length === 0 || rounds.size > 0) return;
      const laid = herdRounds(homeward.map((i) => ({ ...i.walk!, points: wayOf(i) })), length, (x, z) => ctx.ground.surface(x, z) - ctx.ground.height(x, z));
      homeward.forEach((inst, i) => rounds.set(inst, laid[i]!));
    };
    /** Where they halt, and what they do there: a herd on rounds halts together, as the one with the most halts was laid. */
    const herdStops = homeward.reduce((most, i) => (i.walk!.stops.length > most.length ? i.walk!.stops : most), [] as NonNullable<Params['instances'][number]['walk']>['stops']);

    for (const inst of p.instances) {
      const scene = cloneSkinned(gltf.scene) as Object3D;
      if (p.include) {
        const re = new RegExp(p.include, 'i');
        for (const child of [...scene.children]) if (!re.test(child.name)) child.removeFromParent();
      }
      let box = poseBox(scene);
      // Some rigs rest somewhere else than their clips play (a rest pose left displaced by the
      // export): the footprint is then taken from the first frame of the clip the model plays.
      if (walkClip && walkClip.clip.duration > 0) {
        const probe = new AnimationMixer(scene);
        probe.clipAction(walkClip.clip).play();
        probe.setTime(0);
        const posed = poseBox(scene);
        probe.stopAllAction();
        probe.uncacheRoot(scene);
        const reach = Math.max(box.getSize(new Vector3()).length(), posed.getSize(new Vector3()).length());
        if (posed.getCenter(new Vector3()).distanceTo(box.getCenter(new Vector3())) > reach * 0.35) box = posed;
        else scene.updateMatrixWorld(true);
      }
      if (p.recenter) {
        const c = box.getCenter(new Vector3());
        scene.position.set(-c.x, -box.min.y, -c.z);
      }
      const size = box.getSize(new Vector3());
      const root = new Group();
      root.add(scene);
      const [x, y, zPos] = inst.position;
      root.position.set(x, inst.snapToGround ? ctx.ground.height(x, zPos) + y : y, zPos);
      // The ground its feet fade into: under a walker it changes with every step.
      const groundLevel = root.position.y - (inst.snapToGround ? y : 0);
      const footing = p.ground && (inst.walk || inst.pass) ? floatUniform(groundLevel) : null;
      const print = { width: size.x * inst.scale, length: size.z * inst.scale };
      root.rotation.y = (inst.yaw * Math.PI) / 180;
      root.scale.setScalar(inst.scale);
      if (inst.spin !== 0) {
        root.rotation.set(rand() * Math.PI * 2, root.rotation.y, rand() * Math.PI * 2);
        spinners.push({ obj: root, axis: new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), speed: (inst.spin * Math.PI) / 180 });
      }
      const instanceMaterials: Material[] = [];
      /** What cuts a surface out of its card, by the copy that stands for its material: the copy's own alpha is there to fade it. */
      const cutouts = new Map<Material, Texture | null>();
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const convert = (m: Material): Material => {
          // A per-instance copy that can fade (dithered alpha keeps depth sorting intact).
          const out = remapper.remap(m, false).clone();
          if (blends && !m.transparent) {
            out.blending = CustomBlending;
            out.blendSrc = SrcAlphaFactor;
            out.blendDst = OneMinusSrcAlphaFactor;
            if (m.alphaTest > 0) edges.set(out, m.alphaTest);
            // After everything else that is solid: it may be seen through it.
            o.renderOrder = 1;
          } else out.alphaHash = true;
          const c = (out as Material & { color?: Color }).color;
          if (c instanceof Color) {
            c.multiplyScalar(p.exposure);
            if (p.tint) c.multiply(new Color(p.tint));
          }
          dress(out, p, ctx.uniforms.time as unknown as Node<'float'>, footing ?? groundLevel, shines ? shine : undefined);
          fading.push(out);
          instanceMaterials.push(out);
          cutouts.set(out, cutoutMap(m));
          return out;
        };
        o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
        o.castShadow = p.castShadow;
        o.receiveShadow = false;
        o.frustumCulled = false;
      });
      group.add(root);
      let walkAction: AnimationAction | null = null;
      const stopActions = new Map<string, AnimationAction>();
      let mixer: AnimationMixer | null = null;
      if (walkClip) {
        mixer = new AnimationMixer(scene);
        walkAction = mixer.clipAction(walkClip.clip);
        walkAction.timeScale = p.animation!.speed * (1 + (rand() * 2 - 1) * p.animation!.vary);
        walkAction.time = rand() * walkClip.clip.duration;
        walkAction.play();
        mixers.push(mixer);
      }
      const laidStops = inst.walk ? orderedStops(homeward.includes(inst) ? herdStops : inst.walk.stops) : [];
      for (const stop of laidStops) {
        const clip = named(stop.clip);
        if (!clip || stopActions.has(clip.name)) continue;
        mixer ??= new AnimationMixer(scene);
        if (!mixers.includes(mixer)) mixers.push(mixer);
        const action = mixer.clipAction(prepare(clip).clip);
        action.timeScale = 0;
        action.setEffectiveWeight(0);
        action.play();
        stopActions.set(clip.name, action);
      }
      if (flexRules.length > 0) {
        const phase = rand();
        scene.traverse((o) => {
          const rule = flexRules.find((r) => r.re.test(o.name));
          if (!rule || !(o as Bone).isBone) return;
          flexed.push({ bone: o as Bone, rest: o.quaternion.clone(), axis: rule.axisV, amp: (rule.degrees * Math.PI) / 180, offset: (rule.offset * Math.PI) / 180, period: rule.period, phase: rule.phase + phase });
        });
      }
      let instanceParticles: SurfaceParticles | null = null;
      let instanceOverlay: SurfaceParticles | null = null;
      if (p.render !== 'solid' && perInstance > 0) {
        const meshes = meshesOf(scene);
        let sets: SurfaceSampleSet[];
        if (template && template.meshes.length === meshes.length) {
          const from = template;
          sets = from.sets.map((set) => ({ ...set, mesh: meshes[from.meshes.indexOf(set.mesh)]! }));
        } else {
          const { pattern } = p.particles;
          sets = sampleModel(scene, perInstance, rand, texelReader(p.particles.texels), weight, pattern && lightParts(pattern.from, pattern.to, pattern.dark));
          if (glows && g.pulse) {
            // The way the model faces: where its heading turns it to, or where its clip carries it.
            const h = headingOf(inst);
            const ahead = inst.walk || inst.pass ? new Vector3(-Math.sin(h), 0, Math.cos(h)) : clipForward;
            const along = alongBody(scene, sets, ahead);
            sets = sets.map((set, i) => ({ ...set, along: along[i]! }));
          }
          template = { sets, meshes };
          if (trailSpec && trailSpec.share > 0) {
            // Which points of the body swing the most, over a cycle of its clip or of its bone swings.
            const candidates = candidatePoints(sets, 1600);
            const probe = walkClip && walkClip.clip.duration > 0 ? new AnimationMixer(scene) : null;
            if (probe && walkClip) probe.clipAction(walkClip.clip).play();
            const own = flexed.filter((f) => scene.getObjectById(f.bone.id) === f.bone);
            const longest = Math.max(0.1, ...own.map((f) => f.period));
            const swing = swingOf(new PosedPoints(sets, candidates), (cycle) => {
              for (const f of own) f.bone.quaternion.copy(f.rest);
              if (probe && walkClip) probe.setTime(cycle * walkClip.clip.duration);
              for (const f of own) f.bone.quaternion.multiply(new Quaternion().setFromAxisAngle(f.axis, f.offset + f.amp * Math.sin(Math.PI * 2 * ((cycle * longest) / f.period + f.phase))));
              scene.updateMatrixWorld(true);
            });
            probe?.stopAllAction();
            probe?.uncacheRoot(scene);
            for (const f of own) f.bone.quaternion.copy(f.rest);
            scene.updateMatrixWorld(true);
            const dots = perInstance * trailSpec.share * (ctx.quality.reducedMotion ? 0.4 : 1);
            const threads = Math.min(trailSpec.threads, Math.ceil(dots / 3), Math.floor(4096 / p.instances.length));
            emitters = pickEmitters(swing, threads, chance).map((i) => candidates[i]!);
          }
        }
        if (emitters.length > 0) {
          trailed.push({ inst: insts.length, body: { sets, level: 0 } });
          bodySize = Math.max(bodySize, size.x * inst.scale, size.y * inst.scale, size.z * inst.scale);
        }
        // Sizes and distances are world units: the particle shader measures them in world space
        // whatever the instance and node scales.
        const options: SurfaceParticleOptions = {
          size: p.particles.size,
          brightness: p.particles.brightness,
          tint: [tint.r, tint.g, tint.b],
          colorMix: p.particles.colorMix,
          blend: p.particles.blend,
          jitter: p.particles.jitter,
          spread: p.particles.spread,
          wind: p.particles.wind,
          bloom: p.particles.bloom,
          shading: p.particles.shading,
          light: p.particles.light,
          saturation: p.particles.saturation,
          clearWave: p.particles.clearWave,
          ...(occlude ? { standOff: 1.1 } : {}),
          ...(p.particles.crisp > 0 ? { crisp: p.particles.crisp } : {}),
        };
        const glowing = { ...options, size: p.particles.size * p.particles.glow.size, glow: glowOptions };
        // The trail keeps the full samples: its threads start from points anywhere among them.
        const part = p.particles.even ? Math.max(1, Math.round((inst.scale / largest) ** 2 * 16)) / 16 : 1;
        instanceParticles = createSurfaceParticles(firstOf(sets, part), p.particles.style === 'glow' ? glowing : options, ctx.uniforms.time);
        particleSets.push(instanceParticles);
        // Dots on a body stand in the same air, and in the same grass, as the body under them.
        if (occlude && p.particles.style !== 'glow' && p.particles.blend === 'normal')
          for (const m of new Set(instanceParticles.objects.map((o) => o.material as Material))) dress(m, p, ctx.uniforms.time as unknown as Node<'float'>, footing ?? groundLevel);
        if (p.particles.style === 'glow') brightnessOf.set(instanceParticles, p.particles.glow.brightness);
        if (p.particles.style === 'glowEdges' && p.particles.glow.overlay > 0) {
          instanceOverlay = createSurfaceParticles(firstOf(sets, part * p.particles.glow.overlay), glowing, ctx.uniforms.time);
          particleSets.push(instanceOverlay);
          brightnessOf.set(instanceOverlay, p.particles.glow.brightness / Math.max(1e-3, p.particles.brightness));
          overlays.add(instanceOverlay);
          // Transparent objects draw back to front by their geometry's centre. The overlay's own centre
          // sits a little off its dots', so from some sides it drew first and the dots covered it. With
          // the dots' centre the depths tie and creation order keeps it on top from every side.
          for (const o of instanceOverlay.objects) {
            const dots = instanceParticles.objects.find((b) => b.parent === o.parent);
            if (!dots) continue;
            if (!dots.geometry.boundingSphere) dots.geometry.computeBoundingSphere();
            if (dots.geometry.boundingSphere) o.geometry.boundingSphere = dots.geometry.boundingSphere.clone();
          }
        }
      }
      if (inst.walk && !inst.pass) {
        const wk = inst.walk;
        layRounds(Math.max(size.x, size.z) * largest);
        const round = rounds.get(inst);
        const path = round ? round.path : buildPath(wayOf(inst), wk.closed, wk.smooth);
        const heading = headingOf(inst);
        // The model's own forward axis in its space, and its extent along it.
        const fx = Math.abs(Math.sin(-heading));
        const fz = Math.abs(Math.cos(-heading));
        walkers.push({
          root,
          path,
          plan: round ? round.plan : { length: path.length, speed: wk.speed, phase: wk.phase, stops: laidStops, ease: wk.ease },
          stops: laidStops,
          ahead: round?.ahead ?? 0,
          late: round?.late ?? 0,
          fade: wk.closed || round ? 0 : wk.fade,
          heading,
          lift: y,
          footing,
          snap: inst.snapToGround,
          tilt: wk.tilt,
          bank: (wk.bank * Math.PI) / 180,
          scale: inst.scale,
          reach: 0.5 * (fx * size.x + fz * size.z) * inst.scale * 0.7,
          particles: instanceParticles,
          overlay: instanceOverlay,
          velocity: new Vector3(),
          materials: instanceMaterials,
          walkAction,
          walkRate: walkAction?.timeScale ?? 1,
          clipOffset: rand() * (walkClip?.clip.duration ?? 1),
          stopActions,
          apart: 0,
          stroll: wk.stroll,
          mood: chance() * Math.PI * 2,
          held: 0,
          halt: 0,
        });
        if (walkAction && stride > 0) walkAction.timeScale = 0;
      }
      if (p.render === 'particles') {
        const covered = occlude ? new Set(meshesOf(scene).filter((o) => !o.name.endsWith(':particles'))) : null;
        scene.traverse((o) => o instanceof Mesh && !o.name.endsWith(':particles') && !covered?.has(o) && (o.material = hiddenMaterial(o.material)));
        if (covered && occlude) {
          for (const m of instanceMaterials) m.visible = false;
          const opacity = uniform(occlude.fill);
          // One material for the solid parts, and one for each texture that cuts leaves or feathers out of cards.
          const cuts = new Map<Texture | null, MeshBasicNodeMaterial>();
          for (const o of covered) {
            const cut = cutouts.get(Array.isArray(o.material) ? o.material[0]! : o.material) ?? null;
            let material = cuts.get(cut);
            if (!material) {
              material = bodyMaterial(occlude.color, opacity, cut);
              dress(material, p, ctx.uniforms.time as unknown as Node<'float'>, footing ?? groundLevel);
              cuts.set(cut, material);
            }
            o.material = material;
            // After everything solid, before any dots: they are then hidden by whatever body is nearer.
            o.renderOrder = 1;
          }
          bodies[insts.length] = { meshes: [...covered], materials: [...cuts.values()], opacity };
        }
      }
      const walker = inst.walk && !inst.pass ? (walkers[walkers.length - 1] ?? null) : null;
      insts.push({
        root,
        scene,
        mixer,
        base: walkAction,
        walker,
        sets: [instanceParticles, instanceOverlay].filter((x): x is SurfaceParticles => x !== null),
        materials: instanceMaterials,
        scale: inst.scale,
        heading: headingOf(inst),
        snap: inst.snapToGround,
        lift: y,
        print,
        above: 0,
        footing,
        fade: inst.pass ? 0 : 1,
        shown: inst.pass ? 0 : 1,
        fadeRate: 1,
        override: null,
        overrideUntil: 0,
        passer: inst.pass,
        copies: new Map(),
        oneShot: null,
        run: null,
      });
    }

    // What stands on the ground takes light from it: a soft shadow under each, in one draw call.
    const standing = p.render === 'solid' && p.shadow && p.shadow.strength > 0 ? insts.filter((i) => i.snap) : [];
    const shadows = standing.length > 0 ? createGroundShadows(ctx.ground, standing.map((i) => i.print), { strength: p.shadow!.strength, size: p.shadow!.size, haze: p.haze?.density ?? 0 }) : null;
    if (shadows) group.add(shadows.object);
    const layShadows = (): void => {
      standing.forEach((it, i) => {
        const { x, y, z } = it.root.position;
        const turned = AHEAD_OF.copy(AHEAD).applyQuaternion(it.root.quaternion);
        shadows!.place(i, x, y - it.lift - it.above, z, Math.atan2(turned.x, turned.z), it.shown, it.above + Math.max(0, it.lift));
      });
    };

    // Trails of all instances in one cloud (see bodyTrail).
    const trailColor = new Color(trailSpec?.color ?? g.color).convertSRGBToLinear();
    const trail =
      trailSpec && trailed.length > 0
        ? createBodyTrail(
            trailed.map((t) => t.body),
            emitters,
            {
              count: Math.round(perInstance * trailSpec.share * (ctx.quality.reducedMotion ? 0.4 : 1)),
              seconds: trailSpec.seconds * (ctx.quality.reducedMotion ? 0.5 : 1),
              spread: trailSpec.spread,
              rise: trailSpec.rise,
              speeds: [trailSpec.speed[0], Math.max(trailSpec.speed[0] + 0.01, trailSpec.speed[1])],
              size: p.particles.size * g.size * trailSpec.size,
              color: [trailColor.r, trailColor.g, trailColor.b],
              bloom: p.particles.bloom,
              twinkle: g.twinkle,
              bodySize,
              seed: p.particles.seed,
            },
            ctx.uniforms.time as unknown as Node<'float'>,
          )
        : null;
    if (trail) group.add(trail.object);
    /** Pulses: how many bands have started on each instance (they start apart). */
    const pulseStart = insts.map(() => chance());
    const pulseLevel = floatUniform(1);
    let pulseClock = 0;

    let burst = 0;
    /** A `burst` call on a model that does not dissolve: the particles flare and fade back. */
    let shimmer = 0;
    let presenceValue = 1;
    // Bindable: pace scales walking and clips; visible is the share of instances shown.
    const pace = floatUniform(1);
    const visibleShare = floatUniform(1);
    /** Walk and clip clock: frame time advanced at `pace` (equal to it while pace stays 1). */
    let clock = Number.NaN;
    let lastTime = 0;
    let passCount = 0;
    // Bindable particle brightness (dims particle creatures at night, for instance).
    const particleBrightness = floatUniform(p.particles.brightness);
    // Arrival with the run (reveal): 0 = not here yet (scattered and dark), 1 = whole.
    const reveal = new RevealTracker(p.reveal);
    let revealLevel = reveal.level;
    let breath = 0;
    let sparkle = 0;
    /** A solid body does not gather out of dots: once the run has called it in, it fades in within a few seconds. */
    let come = revealLevel > ARRIVES ? 1 : 0;
    const apply = (shared: number): void => {
      const dissolve = Math.max(shared, 1 - revealLevel);
      const arrived = presenceValue * smooth(Math.min(1, revealLevel * 4));
      const lift = 1 + shimmer;
      shine.level.value = (particleBrightness.value / Math.max(1e-3, p.particles.brightness)) * lift;
      for (const it of insts) {
        // Hidden instances (show/hide, the visible share, passes) break into their particles and fade.
        const f = it.fade;
        const away = 1 - f;
        // Walkers assemble and disperse at their path ends on top of any shared dissolve.
        const d = Math.max(dissolve, it.walker?.apart ?? 0, away);
        const shown = arrived * smooth(Math.min(1, f * 1.6));
        for (const s of it.sets) {
          s.uniforms.dissolve.value = d;
          s.uniforms.presence.value = shown;
          // Not yet arrived (or hidden): skip drawing (and skinning) them at all.
          if (p.reveal || it.passer || f < 1) for (const o of s.objects) o.visible = shown > 1e-3;
          s.uniforms.brightness.value = particleBrightness.value * (brightnessOf.get(s) ?? 1) * lift * (overlays.has(s) ? glowLevel.value : 1);
        }
        const own = p.render === 'solid' ? come * (1 - smooth(Math.min(1, Math.max(it.walker?.apart ?? 0, away) * 1.4))) : 1 - smooth(Math.min(1, d * 1.4));
        for (const m of it.materials) {
          m.opacity = own * presenceValue;
          const edge = edges.get(m);
          if (edge !== undefined) m.alphaTest = edge * Math.max(0.02, m.opacity);
        }
        it.shown = own * presenceValue;
        it.root.visible = f > 1e-3 && (p.render !== 'solid' || own > 1e-3);
      }
      // The bodies under the dots go before their dots scatter: a hole in the air would hide them.
      if (occlude)
        insts.forEach((it, i) => {
          const b = bodies[i];
          if (!b) return;
          const d = Math.max(dissolve, it.walker?.apart ?? 0, 1 - it.fade);
          const there = (1 - smooth(Math.min(1, d * 3.5))) * arrived;
          b.opacity.value = occlude.fill * there;
          // Not `visible`: the dots hang under the mesh and would vanish with it.
          for (const o of b.meshes) o.layers.mask = there > 0.5 ? 1 : 0;
        });
      if (trail && trailSpec) {
        for (const t of trailed) {
          const it = insts[t.inst]!;
          t.body.level = arrived * smooth(Math.min(1, it.fade * 1.6)) * (1 - Math.min(1, Math.max(dissolve, it.walker?.apart ?? 0, 1 - it.fade) * 1.5));
        }
        trail.brightness.value = particleBrightness.value * (p.particles.style === 'glow' ? g.brightness : g.brightness / Math.max(1e-3, p.particles.brightness)) * trailSpec.brightness * lift * (p.particles.style === 'glowEdges' ? glowLevel.value : 1);
      }
    };
    const point = new Vector3();
    const tangent = new Vector3();
    const qYaw = new Quaternion();
    const qPitch = new Quaternion();
    const qRoll = new Quaternion();
    const qHead = new Quaternion();
    const walk = (time: number, dt: number): void => {
      for (const w of walkers) {
        // Held up by a call-in (it slows to a stand and starts again), and on its own wandering pace.
        w.held += dt * w.halt;
        const own = strollTime(time - w.held - w.late, w.stroll, w.mood);
        const go = (1 - w.halt) * own.pace;
        const st = aheadOf(pathState(own.time, w.plan), w.ahead, w.plan.length);
        w.path.sample(st.distance, point, tangent);
        const ground = w.snap ? ctx.ground.height(point.x, point.z) + w.lift : point.y;
        w.root.position.set(point.x, ground, point.z);
        if (w.footing) w.footing.value = w.snap ? ground - w.lift : ground;
        const yaw = Math.atan2(tangent.x, tangent.z);
        let pitch = 0;
        if (w.tilt) {
          if (w.snap) {
            const fx = Math.sin(yaw) * w.reach;
            const fz = Math.cos(yaw) * w.reach;
            pitch = Math.atan2(ctx.ground.height(point.x + fx, point.z + fz) - ctx.ground.height(point.x - fx, point.z - fz), 2 * w.reach);
          } else pitch = Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z));
        }
        const roll = w.bank > 0 && w.path.maxTurn > 0 ? (-w.bank * w.path.turn(st.distance)) / w.path.maxTurn : 0;
        qYaw.setFromAxisAngle(UP, yaw);
        qPitch.setFromAxisAngle(SIDE, -pitch);
        qRoll.setFromAxisAngle(AHEAD, roll);
        qHead.setFromAxisAngle(UP, w.heading);
        w.root.quaternion.copy(qYaw).multiply(qPitch).multiply(qRoll).multiply(qHead);
        w.apart = w.fade > 0 ? 1 - smooth(Math.min(1, st.t / w.fade, (1 - st.t) / w.fade)) : 0;
        w.velocity.copy(tangent).multiplyScalar(w.plan.speed * st.pace * go);
        if (w.particles) w.particles.uniforms.velocity.value.copy(w.velocity);
        if (w.overlay) w.overlay.uniforms.velocity.value.copy(w.velocity);
        // Clips: the walk follows the distance covered (or slows with the pace); a stop's own clip
        // fades in as the walker slows and plays from its start while it stands.
        const stop = st.stop >= 0 ? w.stops[st.stop] : undefined;
        const stopAction = stop?.clip ? w.stopActions.get(stop.clip) : undefined;
        const weight = stopAction ? stopWeight(st) : 0;
        for (const a of w.stopActions.values()) if (a !== stopAction) a.setEffectiveWeight(0);
        if (stopAction && stop) {
          stopAction.setEffectiveWeight(weight);
          stopAction.time = mod(Math.min(stop.for, Math.max(0, st.stopTime)), stopAction.getClip().duration);
        }
        if (w.walkAction) {
          w.walkAction.setEffectiveWeight(1 - weight);
          // The laps count as well: the legs must not leap where a round begins anew.
          if (stride > 0) w.walkAction.time = mod((st.laps * w.plan.length + st.distance) / (stride * w.scale) + w.clipOffset, w.walkAction.getClip().duration);
          else w.walkAction.timeScale = w.walkRate * st.pace * go;
        }
      }
    };
    const flexAt = (time: number): void => {
      for (const f of flexed) f.bone.quaternion.multiply(qYaw.setFromAxisAngle(f.axis, f.offset + f.amp * Math.sin(Math.PI * 2 * (time / f.period + f.phase))));
    };
    // ---- call-ins (since SDK 1.5): clips, near-field passes, show and hide ----
    const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const pick = (v: unknown, fallback: Inst[]): Inst[] => {
      if (Array.isArray(v)) return v.map((i) => insts[Math.round(num(i, -1))]).filter((x): x is Inst => x !== undefined);
      if (v === 'random') {
        const pool = fallback.filter((i) => i.fade > 0.5);
        const one = pool[Math.floor(rand() * pool.length)];
        return one ? [one] : [];
      }
      return fallback;
    };
    const regular = insts.filter((i) => !i.passer);
    /** Plays a clip once on an instance, crossfaded in and out over the base clip. */
    const playClip = (it: Inst, name: string, speed: number, fade: number, delay: number, halt: boolean): boolean => {
      const clip = named(name);
      if (!clip) return false;
      if (!it.mixer) {
        it.mixer = new AnimationMixer(it.scene);
        mixers.push(it.mixer);
      }
      it.oneShot?.action.stop();
      // A clip that it already plays (its walk or idle, or at a stop) gets an action of its own: the
      // two would fight over one, and the end of the call would stop the loop with it.
      const playing = it.base?.getClip().name === clip.name || it.walker?.stopActions.has(clip.name);
      const once = playing ? (it.copies.get(clip.name) ?? prepare(clip).clip.clone()) : prepare(clip).clip;
      if (playing) it.copies.set(clip.name, once);
      const action = it.mixer.clipAction(once);
      action.reset();
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = false;
      action.timeScale = speed;
      action.setEffectiveWeight(0);
      action.play();
      action.paused = delay > 0;
      it.oneShot = { action, start: clock + delay, duration: clip.duration / Math.max(0.05, speed), fade, halt };
      return true;
    };
    const tickClips = (time: number, dt: number): void => {
      for (const it of insts) {
        const o = it.oneShot;
        // A walker called to a clip with `halt` slows to a stand for it, and goes on as it ends.
        if (it.walker && (o?.halt || it.walker.halt > 0)) {
          const w = it.walker;
          const stand = o?.halt && time >= o.start && time < o.start + o.duration - o.fade ? 1 : 0;
          w.halt += (stand - w.halt) * (1 - Math.exp(-dt / 0.32));
          if (stand === 0 && w.halt < 2e-3) w.halt = 0;
        }
        if (!o) continue;
        const t = time - o.start;
        if (t >= o.duration) {
          o.action.stop();
          it.oneShot = null;
          if (it.base && !it.walker) it.base.setEffectiveWeight(1);
          continue;
        }
        if (t < 0) continue;
        o.action.paused = false;
        const w = smooth(Math.max(0, Math.min(1, t / o.fade, (o.duration - t) / o.fade)));
        o.action.setEffectiveWeight(w);
        // The walk weight was just set by walk(); idle clips sit at 1.
        if (it.base) it.base.setEffectiveWeight((it.walker ? it.base.getEffectiveWeight() : 1) * (1 - w));
        // Called while it stands at a stop of its own: that clip gives way too.
        if (it.walker) for (const a of it.walker.stopActions.values()) if (a !== o.action) a.setEffectiveWeight(a.getEffectiveWeight() * (1 - w));
      }
    };
    let passSide = 1;
    let passDir = 1;
    /** Sends a `pass` instance close past the camera, clear of the board on screen. */
    const startPass = (call: CallInfo): void => {
      const view = ctx.view;
      if (!view) return;
      const q = call.params;
      const cfg = p.pass;
      const idle = insts.filter((i) => i.passer && !i.run);
      const it = typeof q.instance === 'number' ? insts[Math.round(q.instance)] : idle[passCount % Math.max(1, idle.length)];
      if (!it || it.run) return;
      passCount++;
      const sideParam = typeof q.side === 'string' ? q.side : cfg.side;
      const side: 1 | -1 = sideParam === 'left' ? -1 : sideParam === 'right' ? 1 : (passSide = -passSide) > 0 ? 1 : -1;
      const dirParam = typeof q.direction === 'string' ? q.direction : cfg.direction;
      const direction = dirParam === 'out' ? 'out' : dirParam === 'in' ? 'in' : (passDir = -passDir) > 0 ? 'in' : 'out';
      const dist = Array.isArray(q.distance) ? [num(q.distance[0], cfg.distance[0]), num(q.distance[1], cfg.distance[1])] : cfg.distance;
      const seen = (): Vector3[] => {
        const lateral = (typeof q.path === 'string' ? q.path : cfg.path) === 'lateral';
        const pts = lateral
          ? lateralWaypoints(view.boardRect(), side, direction, num(q.height, cfg.height), dist[1] as number, num(q.margin, cfg.margin))
          : passWaypoints(view.boardRect(), side, direction, num(q.height, cfg.height), dist[0] as number, dist[1] as number, num(q.margin, cfg.margin));
        return pts.map((w) => view.toWorld(w.x, w.y, w.distance, new Vector3()));
      };
      const laid = cfg.way?.map((w) => new Vector3(...w));
      const fixedY = typeof q.y === 'number' ? q.y : cfg.y;
      const ground = fixedY === undefined && (typeof q.ground === 'boolean' ? q.ground : (cfg.ground ?? it.snap));
      const world = laid ? (direction === 'in' ? laid : laid.reverse()) : seen();
      if (ground) for (const w of world) w.y = ctx.ground.height(w.x, w.z) + it.lift + (laid ? w.y : 0);
      else if (fixedY !== undefined) for (const w of world) w.y = fixedY;
      it.run = { path: buildPath(world, false, true), start: clock, duration: Math.max(1, num(q.duration, cfg.duration)), ground, arc: Math.max(0, num(q.arc, cfg.arc)), leaps: Math.max(1, Math.round(num(q.leaps, cfg.leaps))) };
      it.root.scale.setScalar(it.scale * num(q.scale, cfg.scale));
    };
    const passVelocity = new Vector3();
    const runPasses = (time: number): void => {
      for (const it of insts) {
        const r = it.run;
        if (!r) continue;
        const t = (time - r.start) / r.duration;
        if (t >= 1) {
          it.run = null;
          it.fade = 0;
          continue;
        }
        const distance = r.path.length * t;
        r.path.sample(distance, point, tangent);
        // Leaps: ballistic-looking arcs that touch down between them; the nose follows the arc.
        const leap = (u: number): number => r.arc * Math.pow(Math.abs(Math.sin(Math.PI * r.leaps * u)), 0.85);
        const rise = r.arc > 0 ? (leap(Math.min(1, t + 0.002)) - leap(Math.max(0, t - 0.002))) / (0.004 * r.path.length) : 0;
        const under = r.ground ? ctx.ground.height(point.x, point.z) : point.y;
        it.root.position.set(point.x, under + (r.ground ? it.lift : 0) + leap(t), point.z);
        it.above = leap(t);
        if (it.footing) it.footing.value = under;
        const yaw = Math.atan2(tangent.x, tangent.z);
        const pitch = r.ground ? 0 : Math.atan2(tangent.y + rise, Math.hypot(tangent.x, tangent.z));
        qYaw.setFromAxisAngle(UP, yaw);
        qPitch.setFromAxisAngle(SIDE, -pitch);
        qHead.setFromAxisAngle(UP, it.heading);
        it.root.quaternion.copy(qYaw).multiply(qPitch).multiply(qHead);
        // Assembles out of the distance, and is gone by the time it leaves the frame close by.
        it.fade = smooth(Math.max(0, Math.min(1, t / 0.12, (1 - t) / 0.1)));
        passVelocity.copy(tangent).multiplyScalar(r.path.length / r.duration);
        for (const set of it.sets) set.uniforms.velocity.value.copy(passVelocity);
        if (it.base && stride > 0) it.base.time = mod(distance / (stride * it.root.scale.x), it.base.getClip().duration);
      }
    };
    /** Visibility targets: the bindable share of the regular instances, show/hide overrides on top. */
    const fadeTowards = (time: number, dt: number): void => {
      const share = Math.max(0, Math.min(1, visibleShare.value)) * regular.length;
      regular.forEach((it, k) => {
        if (it.override !== null && time > it.overrideUntil) it.override = null;
        const target = it.override ?? Math.max(0, Math.min(1, share - k));
        it.fade += (target - it.fade) * (1 - Math.exp(-dt * it.fadeRate * 2.2));
        if (Math.abs(target - it.fade) < 1e-3) it.fade = target;
      });
      for (const it of insts) if (it.passer && !it.run) it.fade = 0;
    };
    const onCall = (call: CallInfo): void => {
      const q = call.params;
      // Before the first frame the walk clock has not started: it will start at the call's time.
      if (Number.isNaN(clock)) clock = lastTime = call.time;
      switch (call.action) {
        case 'clip': {
          if (typeof q.clip !== 'string') return;
          const targets = pick(q.instances, regular.filter((i) => i.fade > 0.5));
          const stagger = num(q.stagger, 0.15);
          targets.forEach((it, i) => playClip(it, q.clip as string, num(q.speed, 1), Math.max(0.05, num(q.fade, 0.35)), i * stagger + rand() * stagger * 0.5, q.halt === true));
          return;
        }
        case 'pass':
          startPass(call);
          return;
        case 'show':
        case 'hide': {
          const seconds = Math.max(0.1, num(q.seconds, 1.5));
          const hold = num(q.hold, 0);
          for (const it of pick(q.instances, regular)) {
            it.override = call.action === 'show' ? 1 : 0;
            it.overrideUntil = hold > 0 ? clock + hold : Number.POSITIVE_INFINITY;
            it.fadeRate = 1 / seconds;
          }
          return;
        }
        case 'reveal':
          reveal.callIn(num(q.hold, p.reveal?.hold ?? 0));
          return;
        case 'burst':
          if (p.render === 'dissolve') burst = 1;
          else shimmer = Math.min(1.5, shimmer + num(q.strength, 0.8) * Math.min(1, call.strength));
          return;
        default:
          return;
      }
    };

    walk(0, 0);
    for (const m of mixers) m.update(0);
    flexAt(0);
    apply(0);
    if (shadows) layShadows();
    // Read-only handle for review tools: how the walk clip is paced against the ground.
    group.userData.model = {
      src: p.src,
      clip: walkClip?.clip.name ?? null,
      duration: walkClip?.clip.duration ?? 0,
      stride,
      strideSource,
      rootSpeed,
      rootForward: rootForward ? rootForward.toArray() : null,
      autoHeading,
      feet: feetInfo,
      measureFeet,
      walkers: () => walkers.map((w) => ({ speed: w.plan.speed, scale: w.scale, rate: stride > 0 ? w.plan.speed / (stride * w.scale) : (w.walkRate ?? 1) })),
    };
    return {
      object: group,
      reactive: {
        brightness: particleBrightness,
        // Since SDK 1.11: the light on a solid body (nothing to see on dots).
        ...(dotted || p.light ? { exposure: shine.exposure } : {}),
        pace,
        visible: visibleShare,
        // Since SDK 1.10: the light of a painted body (`glowEdges`) and of its bands, on their own.
        // A solid body answers to the same names, with its rim of light, so that a world's bindings hold either way.
        ...(overlays.size > 0 || (dotted && p.render === 'solid') || (p.light?.rim.strength ?? 0) > 0 ? { glow: glowLevel } : {}),
        ...(g.pulse && p.particles.style !== 'surface' && (glows || dotted) ? { pulse: pulseLevel } : {}),
        // And the light of what `materials` makes shine: a lamp behind a window, lit at night only.
        ...(p.materials.length > 0 ? { emissive: lit } : {}),
      },
      onCall,
      update(frame) {
        // Walks, clips and bone swings run on their own clock at the bindable pace.
        // It follows the frame clock exactly at pace 1, so walks keep their place in time.
        const rate = Math.max(0, pace.value);
        clock = Number.isNaN(clock) ? frame.time : clock + (frame.time - lastTime) * rate;
        lastTime = frame.time;
        const dtp = frame.dt * rate;
        // Flexed bones start from rest each frame; any clip then poses them, and the swing goes on top.
        for (const f of flexed) f.bone.quaternion.copy(f.rest);
        walk(clock, dtp);
        runPasses(clock);
        fadeTowards(clock, frame.dt);
        tickClips(clock, dtp);
        for (const m of mixers) m.update(dtp);
        flexAt(clock);
        shimmer *= Math.exp(-frame.dt / 1.2);
        // Music: the bass slowly breathes the glow, the treble adds sparkle (slow envelopes: never on the beat).
        breath += ((frame.audio.bass ?? 0) - breath) * (1 - Math.exp(-frame.dt / 1.6));
        sparkle += ((frame.audio.treble ?? 0) - sparkle) * (1 - Math.exp(-frame.dt / 0.5));
        for (const s of particleSets) {
          s.update();
          s.uniforms.breath.value = breath;
          s.uniforms.sparkle.value = sparkle;
        }
        if (glows && g.pulse) {
          pulseClock += dtp * g.pulse.speed;
          insts.forEach((it, i) => {
            // With the stroke: as many bands as cycles of its clip have begun (whole numbers, so the loop's seam does not show).
            const clip = g.pulse!.stroke > 0 ? it.base : null;
            const begun = clip ? (g.pulse!.stroke * clip.time) / Math.max(1e-3, clip.getClip().duration) : pulseClock + pulseStart[i]!;
            for (const s of it.sets) {
              s.uniforms.pulse.value = begun % 1;
              s.uniforms.pulseLevel.value = pulseLevel.value;
            }
          });
        }
        revealLevel = reveal.update(frame.time, frame.game?.progress ?? 0, frame.dt);
        come = Math.min(1, Math.max(0, come + (revealLevel > ARRIVES ? frame.dt : -frame.dt) / ARRIVAL_SECONDS));
        for (const s of spinners) s.obj.rotateOnAxis(s.axis, s.speed * frame.dt);
        burst = Math.max(0, burst - frame.dt / 6);
        let dissolve = 0;
        if (p.render === 'dissolve') dissolve = Math.max(cycleDissolve(frame.time, p.dissolve.period), burst > 0 ? Math.min(1, burst * 3) : 0);
        apply(dissolve);
        if (shadows) layShadows();
        trail?.update(frame.time);
      },
      onGameEvent(e) {
        // Built-in call-ins: `reveal.hold` and `dissolve.onBigClears` are shorthands for
        // `events: [{ "on": "clear>=4", "action": "reveal" | "burst" }]` (no quantise, no cooldown).
        const big = e.kind === 'clear' && (e.lines >= 4 || e.perfectClear);
        if (p.render === 'dissolve' && p.dissolve.onBigClears && big) burst = 1;
        if (big) reveal.bigClear();
      },
      setPresence(v) {
        presenceValue = v;
        presence.value = v;
        trail?.setPresence(v);
        apply(0);
      },
      dispose() {
        trail?.dispose();
        shadows?.dispose();
        for (const b of bodies) for (const m of b?.materials ?? []) m.dispose();
        for (const s of particleSets) s.dispose();
        for (const m of fading) m.dispose();
        for (const mixer of mixers) mixer.stopAllAction();
        remapper.dispose();
        // The clones share the cached GLB's geometry and textures: release it (ref-counted).
        ctx.assets.release(p.src);
      },
    };
  },
};

/**
 * What a dotted animal is made of between its dots: nothing to see but its silhouette (`opacity`
 * of `color`), and everything behind it hidden. Drawn after the landscape and before all dots.
 */
function bodyMaterial(color: string, opacity: { value: number }, cut: Texture | null): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const alpha = opacity as unknown as Node<'float'>;
  material.colorNode = uniform(new Color(color)) as unknown as Node<'vec3'>;
  material.opacityNode = alpha;
  // Only where the dots can be: the rest of the card a leaf is cut out of is not there.
  if (cut) material.maskNode = texture(cut).a.greaterThanEqual(OPAQUE);
  // It covers the glow of what is behind it as well.
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
  material.transparent = true;
  material.depthWrite = true;
  // A mirrored mesh (negative scale) flips its winding.
  material.side = DoubleSide;
  material.polygonOffset = true;
  material.polygonOffsetFactor = 1;
  material.polygonOffsetUnits = 2;
  return material;
}

/** Particles-only mode keeps the meshes (their skeletons drive the particles) but draws nothing. */
function hiddenMaterial(m: Material | Material[]): Material | Material[] {
  const hide = (x: Material): Material => {
    x.visible = false;
    return x;
  };
  return Array.isArray(m) ? m.map(hide) : hide(m);
}

/** The first `share` of every sample set (samples are random, so any prefix is an even subset). */
function subsetSets(sets: readonly SurfaceSampleSet[], share: number): SurfaceSampleSet[] {
  return sets.map((set) => {
    const n = Math.min(set.count, Math.max(1, Math.round(set.count * share)));
    const morph = set.morph ? { targets: set.morph.targets, deltas: new Float32Array(set.morph.targets * n * 3) } : null;
    if (morph && set.morph) for (let t = 0; t < morph.targets; t++) morph.deltas.set(set.morph.deltas.subarray(t * set.count * 3, (t * set.count + n) * 3), t * n * 3);
    return {
      mesh: set.mesh,
      count: n,
      position: set.position.slice(0, n * 3),
      normal: set.normal.slice(0, n * 3),
      color: set.color.slice(0, n * 3),
      seed: set.seed.slice(0, n),
      ...(set.along ? { along: set.along.slice(0, n) } : {}),
      skinIndex: set.skinIndex ? set.skinIndex.slice(0, n * 4) : null,
      skinWeight: set.skinWeight ? set.skinWeight.slice(0, n * 4) : null,
      morph,
    };
  });
}
