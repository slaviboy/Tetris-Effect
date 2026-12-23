import { AdditiveBlending, BackSide, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MeshBasicNodeMaterial, RedFormat, SphereGeometry } from 'three/webgpu';
import { asin, atan, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, float, mix, modelWorldMatrix, mx_cell_noise_float, mx_fractal_noise_float, mx_noise_float, normalize, positionLocal, positionWorld, screenCoordinate, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, frameUniforms, noBloom, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { VIEW_AXIS } from './celestial';
import { Galaxy, galaxyFrame } from './galaxy';
import { againstNight, asSeen, cast, light, skyOf, v3, type F, type V3 } from './shared';

const zDegrees = z.tuple([z.number(), z.number()]);

/** Where the Milky Way lies; the dome (its glow) and the field (its dust) are given the same. */
export const galaxySchema = z
  .object({
    /** Its bright middle, and a second place it runs through: degrees right of the view axis, and up. */
    centre: zDegrees.default([25, 1]),
    through: zDegrees.default([-38, 24]),
    seed: z.number().int().default(5),
  })
  .prefault({});

export const vaultSchema = z.object({
  /** The night as it looks on the screen: overhead, at mid height, above the horizon, and the last of the dusk along it. */
  night: z.object({ top: zColor.default('#050814'), middle: zColor.default('#080e1f'), low: zColor.default('#0f1a31'), dusk: zColor.default('#24344e') }).prefault({}),
  /**
   * The sheet of the finished atlas, as it looks: a wash of Prussian blue, thinner towards the
   * horizon, where it runs out by way of verdigris into the bare paper. (Straight from blue to the
   * yellow of paper it would pass through grey.)
   */
  day: z.object({ top: zColor.default('#082340'), middle: zColor.default('#0c355a'), low: zColor.default('#1a5470'), verdigris: zColor.default('#557a68'), paper: zColor.default('#8c6b3c') }).prefault({}),
  /** Height of the lowest band, degrees; the washes above it lie at multiples of this. */
  edge: z.number().positive().default(4.2),
  /** Behind the board: the share of the light that is left, the darkest it goes to (as it looks), and how wide that shade is (degrees off the middle: full to none). */
  behindBoard: z.object({ share: z.number().min(0).max(1).default(0.42), shade: zColor.default('#020409'), degrees: zDegrees.default([9, 30]) }).prefault({}),
  /** The paper by day: pools in the wash, the sweeps of the brush, the pigment in the tooth of the sheet, and a slow breath of light over it. */
  paper: z
    .object({ pools: z.number().min(0).default(0.3), brush: z.number().min(0).default(0.16), tooth: z.number().min(0).default(0.13), sheen: z.number().min(0).default(0.24), sheenSeconds: z.number().positive().default(47) })
    .prefault({}),
  /** The unresolved light of the Milky Way behind its dust: by night cool at its edges and warm at its heart; by day the blue lies thinner there. */
  galaxy: galaxySchema,
  milk: z
    .object({ cool: zColor.default('#8fa3c9'), warm: zColor.default('#cfc0ad'), night: z.number().min(0).default(0.2), thin: zColor.default('#4fa0a8'), day: z.number().min(0).default(0.07) })
    .prefault({}),
  /** The contrast of the picture (the manifest's `grade.contrast`): the colours above are worked back through it. */
  contrast: z.number().positive().default(1.1),
  /** The sky swings to and fro about the celestial pole: degrees to either side, seconds of a whole swing. */
  turning: z.object({ pole: zDegrees.default([6, 58]), range: z.number().min(0).max(6).default(1.2), period: z.number().positive().default(260) }).prefault({}),
  /** Against banding in the dark gradient (scene light). */
  dither: z.number().min(0).default(0.0009),
});

/** Size of the picture of the Milky Way's glow, and the degrees of sky it covers to either side of its middle line and its bright middle. */
const PICTURE = { wide: 192, high: 48, l: 96, b: 24 } as const;

/**
 * The vault: what the stars are drawn on. At night it is the air itself, blue-black and a little
 * lighter towards the horizon; by day it is a sheet of paper washed with Prussian blue. The board's
 * back is always the darkest part of it. It also sets the pace of the sky's turning.
 *
 * It is light added to an empty picture, not a painted surface: the host dims surfaces at night by a
 * share that depends on their brightness and tints them blue, light it only turns down a little.
 */
export const starAtlasVault: ComponentFactory<z.infer<typeof vaultSchema>> = {
  type: 'starAtlasVault',
  version: 1,
  description: 'The sky behind everything: blue-black air at night, a sheet of Prussian-blue paper by day, the glow of the Milky Way; turns the sky.',
  schema: vaultSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    sky.setTurning({ pole: p.turning.pole, range: ctx.quality.reducedMotion ? p.turning.range / 3 : p.turning.range, period: p.turning.period });
    const brightness = floatUniform(1);
    const milk = floatUniform(1);

    // The glow of the band, painted small: its dust lanes are the field's business, here only their shadow.
    const galaxy = new Galaxy(p.galaxy.seed);
    const frame = galaxyFrame(p.galaxy);
    const data = new Uint16Array(PICTURE.wide * PICTURE.high);
    for (let y = 0; y < PICTURE.high; y++) {
      for (let x = 0; x < PICTURE.wide; x++) {
        const l = ((x + 0.5) / PICTURE.wide - 0.5) * 2 * PICTURE.l;
        const b = ((y + 0.5) / PICTURE.high - 0.5) * 2 * PICTURE.b;
        data[y * PICTURE.wide + x] = DataUtils.toHalfFloat(galaxy.glow(l, b) * (1 - 0.72 * galaxy.dust(l, b)));
      }
    }
    const picture = new DataTexture(data, PICTURE.wide, PICTURE.high, RedFormat, HalfFloatType);
    picture.minFilter = LinearFilter;
    picture.magFilter = LinearFilter;
    picture.wrapS = ClampToEdgeWrapping;
    picture.wrapT = ClampToEdgeWrapping;
    picture.needsUpdate = true;

    const looks = (hex: string): V3 => v3(asSeen(hex, p.contrast));
    const d = cast<V3>(normalize(positionWorld.sub(cameraPosition)));
    const own = sky.unturned(d);
    /** Height above the horizon, in edges. */
    const height = cast<F>(asin(clamp(d.y, -1, 1)).mul(180 / Math.PI).max(0).div(p.edge));
    /** From the horizon up: each wash gives way to the next between two heights. */
    const washes = (at: F, first: V3, ...next: [colour: V3, from: number, to: number][]): V3 => next.reduce<V3>((c, [colour, from, to]) => cast<V3>(mix(c, colour, smoothstep(from, to, at))), first);

    const night = washes(height, looks(p.night.dusk), [looks(p.night.low), 0, 2.1], [looks(p.night.middle), 1.5, 4.6], [looks(p.night.top), 4.2, 8]);
    // The wash was laid on with a broad brush, pooled and dried unevenly; its lower edge is not a ruled
    // line, it dried in tongues. All of this is on the sheet, so it turns with the sky.
    const tongues = mx_noise_float(own.mul(vec3(9, 3, 9))).mul(0.55).add(1).max(0.35);
    const paper = washes(cast<F>(height.div(tongues)), looks(p.day.paper), [looks(p.day.verdigris), 0.1, 1.35], [looks(p.day.low), 1, 2.6], [looks(p.day.middle), 2.2, 4.8], [looks(p.day.top), 4.4, 8]);
    const pools = mx_fractal_noise_float(own.mul(vec3(3.1, 5.3, 3.1)).add(4.7), 3);
    const brush = mx_noise_float(own.mul(vec3(2.3, 21, 2.3)).add(9.1)).mul(p.paper.brush);
    const tooth = mx_noise_float(own.mul(310)).mul(p.paper.tooth);
    const time = frameUniforms.time.mul((Math.PI * 2) / p.paper.sheenSeconds);
    const sheen = mx_noise_float(vec3(own.x.mul(1.7).add(time.sin().mul(0.6)), own.y.mul(2.1), time.cos().mul(0.6))).mul(p.paper.sheen);
    const uneven = mix(pools.mul(0.12), pools.mul(p.paper.pools).add(brush).add(tooth).add(sheen), sky.day).add(1).max(0.2);

    // The band: longitude and latitude in its own axes pick a place in the small picture.
    const l = atan(dot(own, v3(frame.along)), dot(own, v3(frame.centre))).mul(180 / Math.PI);
    const b = asin(clamp(dot(own, v3(frame.north)), -1, 1)).mul(180 / Math.PI);
    const band = cast<F>(texture(picture, vec2(l.div(PICTURE.l * 2).add(0.5), b.div(PICTURE.b * 2).add(0.5))).r).mul(milk);
    const starlight = mix(light(p.milk.cool, p.milk.night), light(p.milk.warm, p.milk.night), smoothstep(0.4, 0.95, band));
    const milky = mix(starlight, light(p.milk.thin, p.milk.day), sky.day).mul(band);

    const behind = smoothstep(Math.cos((p.behindBoard.degrees[1] * Math.PI) / 180), Math.cos((p.behindBoard.degrees[0] * Math.PI) / 180), dot(d, vec3(...VIEW_AXIS)));
    const kept = mix(float(1), float(p.behindBoard.share), behind).mul(brightness);
    const shade = looks(p.behindBoard.shade);
    const px = screenCoordinate.xy;
    const grain = mx_cell_noise_float(vec3(px, 1)).add(mx_cell_noise_float(vec3(px, 2))).sub(1).mul(p.dither);
    const air = mix(night, paper, sky.day).sub(shade).mul(uneven).add(milky).mul(kept).add(shade);

    const material = new MeshBasicNodeMaterial();
    const presence = uniform(1);
    material.colorNode = vec4(air.add(grain).max(0).mul(againstNight(sky.day)), 1);
    material.opacityNode = presence;
    material.transparent = true;
    material.blending = AdditiveBlending;
    material.depthWrite = false;
    material.fog = false;
    material.side = BackSide;
    // Always at the far plane, whatever its radius.
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionLocal, 1))));
    material.vertexNode = vec4(clip.x, clip.y, clip.w, clip.w);
    noBloom(material);
    const dome = new Mesh(new SphereGeometry(900, 64, 32), material);
    dome.name = 'starAtlasVault';
    dome.frustumCulled = false;
    dome.renderOrder = -20;
    return {
      object: dome,
      reactive: { brightness, milk },
      update(f) {
        sky.step(f);
      },
      setPresence(value) {
        presence.value = value;
        dome.visible = value > 1e-3;
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        picture.dispose();
      },
    };
  },
};
