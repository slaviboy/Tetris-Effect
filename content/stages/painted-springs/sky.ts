import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { asin, atan, clamp, cameraPosition, dot, exp, float, max, mix, normalize, positionWorld, sin, texture, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, dotCloud, environmentUniforms, floatUniform, noBloom, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { DEG, skyDirection } from './basin';
import { zHours } from './hours';
import { asSeen, calmNode, down, f, up, v3, type V3 } from './nodes';
import { joinSprings, leaveSprings } from './shared';
import { light } from './thermal';

/**
 * The sky over the basin. The sun and the moon stand behind the viewer, so what is seen is the far
 * side of the sky: at dawn the shadow of the earth lies along the plateau with the pink arch over it
 * (the Belt of Venus), and by day it is the deepest blue there is, which the white steam needs.
 */
const schema = z.object({
  /** The sky overhead and along the plateau, as it looks at night, dawn and day. */
  zenith: zHours('#0a1030', '#2b2750', '#2a5c9f'),
  horizon: zHours('#232f5f', '#6d6391', '#9cbfdd'),
  /** Along the horizon on the light's side of the picture (right). */
  warm: zHours('#2a335f', '#b98f94', '#cfdadb'),
  /** Elevation in degrees over which the horizon gives way to the sky overhead. */
  rise: z.number().positive().default(8.5),
  /** How much brighter the sky is by day on the side of the sun. */
  sunward: z.number().min(0).default(0.3),
  /** The earth's shadow and the arch above it, at dawn: colours, the elevation of each edge, strength. */
  shadow: zColor.default('#3d4470'),
  arch: zColor.default('#b97f9f'),
  archAt: z.tuple([z.number(), z.number()]).default([4.5, 11]),
  archStrength: z.number().min(0).max(1).default(0.75),
  /** High thin cloud: its colour through the hours, and how much of it there is. */
  cloud: zHours('#0f1632', '#c190a8', '#dfe9f2'),
  cloudCover: z.number().min(0).max(1).default(0.42),
  cloudDrift: z.number().default(0.0016),
  /** Share of its light the sky keeps straight ahead, behind the board. */
  shade: z.number().min(0).max(1).default(0.6),
  stars: z
    .object({
      /** Stars at High; a good half of them are the small ones of the Milky Way. */
      count: z.number().int().min(0).max(20_000).default(4800),
      brightness: z.number().min(0).default(1.5),
      twinkle: z.number().min(0).max(1).default(0.45),
      /** Apparent diameter of a bright star, in pixels of a 1080-line picture. */
      size: z.number().positive().default(3),
      /** Where the Milky Way crosses the picture: azimuth and elevation of its middle, its slope (degrees), half width, its share of the stars and the light of those too small to tell apart. */
      band: z
        .object({ azimuth: z.number().default(-31), elevation: z.number().default(9), slope: z.number().default(36), width: z.number().positive().default(4.4), share: z.number().min(0).max(1).default(0.66), glow: zColor.default('#434c7c') })
        .prefault({}),
    })
    .prefault({}),
});
type Params = z.infer<typeof schema>;

const DOME = 1750;

export const springsSky: ComponentFactory<Params> = {
  type: 'springsSky',
  version: 1,
  description: 'Night, violet dawn and clear morning over the basin: the far side of the sky from the sun, with stars drawn as dots.',
  schema,
  create(ctx, p) {
    const springs = joinSprings(ctx);
    const { u } = springs;
    const time = f(ctx.uniforms.time);
    const presence = floatUniform(1);
    const glow = floatUniform(1);
    const stars = floatUniform(p.stars.brightness);

    // ---- The dome.
    const d = v3(normalize(positionWorld.sub(cameraPosition)));
    const elevation = f(asin(clamp(d.y, -1, 1)).mul(1 / DEG));
    const above = max(elevation, 0);
    const flat = normalize(vec2(d.x, d.z));
    const lightFlat = normalize(vec2(u.toLight.x, u.toLight.z));
    /** −1 opposite the light, 1 on its side. */
    const side = f(dot(flat, lightFlat));
    const zenith = springs.colour(p.zenith) as unknown as V3;
    const horizon = mix(springs.colour(p.horizon) as unknown as V3, springs.colour(p.warm) as unknown as V3, up(-0.45, 0.75, side));
    // Towards the sun the sky is paler, and so much brighter that it does not look grey.
    let colour = v3(mix(zenith, horizon, exp(above.div(-p.rise))).mul(up(-0.35, 0.85, side).mul(f(u.day)).mul(p.sunward).add(1)));
    // Dawn: the arch opposite the sun.
    const dawn = f(up(0.1, 0.38, f(u.day)).mul(down(0.6, 0.92, f(u.day))));
    const far = f(down(-0.75, 0.35, side)).mul(dawn).mul(p.archStrength);
    const [a0, a1] = p.archAt;
    colour = v3(mix(colour, vec3(...light(p.shadow)), down(a0 * 0.35, a0 * 1.25, elevation).mul(far).mul(0.85)));
    const arch = up(a0 * 0.7, (a0 + a1) / 2, elevation).mul(down((a0 + a1) / 2, a1 * 1.35, elevation));
    colour = v3(mix(colour, vec3(...light(p.arch)), arch.mul(far).mul(0.8)));
    // Night: the Milky Way's own light, with the dark lanes of its dust.
    const { band } = p.stars;
    const sweep = f(atan(d.x, d.z.negate()).mul(1 / DEG)).sub(band.azimuth);
    const tilt = [Math.sin(band.slope * DEG), Math.cos(band.slope * DEG)] as const;
    const alongBand = f(sweep.mul(tilt[1]).add(elevation.sub(band.elevation).mul(tilt[0])));
    const acrossBand = f(elevation.sub(band.elevation).mul(tilt[1]).sub(sweep.mul(tilt[0])).div(band.width));
    const dust = texture(springs.noise, vec2(alongBand.mul(0.021), acrossBand.mul(0.17).add(0.37)));
    const off = acrossBand.sub(dust.x.sub(0.5).mul(1.6)).mul(2.6);
    const lane = exp(off.mul(off).negate()).mul(up(0.3, 0.62, f(dust.y))).mul(0.75);
    const milk = exp(acrossBand.mul(acrossBand).mul(-0.8)).mul(dust.x.mul(0.9).add(0.35)).mul(lane.oneMinus()).mul(down(0.02, 0.4, f(u.day))).mul(up(0, 5, elevation));
    colour = v3(colour.add(vec3(...light(band.glow)).mul(milk)));
    // Thin high cloud, drawn out along its drift.
    const plane = d.xz.div(max(d.y, 0.01).add(0.14));
    const drift = time.mul(p.cloudDrift);
    const n1 = texture(springs.noise, vec2(plane.x.mul(0.052).add(drift), plane.y.mul(0.15)));
    const n2 = texture(springs.noise, vec2(plane.x.mul(0.19).add(drift.mul(1.7)), plane.y.mul(0.4).add(0.3)));
    const wisps = up(0.94 - 0.46 * p.cloudCover, 1.24 - 0.4 * p.cloudCover, f(n1.x.add(n2.y.mul(0.42)))).mul(up(1.5, 7, elevation));
    colour = v3(mix(colour, springs.colour(p.cloud) as unknown as V3, wisps.mul(0.62)));
    colour = v3(colour.mul(mix(p.shade, 1, calmNode(v3(positionWorld)))).mul(glow));
    const domeGeometry = new SphereGeometry(DOME * 1.08, 40, 24);
    const domeMaterial = new MeshBasicNodeMaterial();
    domeMaterial.colorNode = vec4(asSeen(colour), presence);
    domeMaterial.side = BackSide;
    domeMaterial.transparent = true;
    domeMaterial.depthWrite = false;
    domeMaterial.fog = false;
    noBloom(domeMaterial);
    const dome = new Mesh(domeGeometry, domeMaterial);
    dome.name = 'springs-sky';
    dome.frustumCulled = false;
    dome.renderOrder = -20;

    // ---- The stars.
    const count = scaledCount(p.stars.count, ctx.quality.detail, Math.max(0.3, ctx.quality.particles));
    const rand = seeded(61);
    const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(Math.PI * 2 * rand());
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const milky = rand() < band.share;
      let azimuth: number;
      let elevationAt: number;
      if (milky) {
        // Along a sloping band, thinned by dark lanes through its middle.
        const s = gauss() * 26;
        const lane = Math.sin(s * 0.16) * 0.35;
        let w = gauss();
        if (Math.abs(w - lane) < 0.34 && rand() < 0.7) w += (w > lane ? 1 : -1) * 0.5;
        azimuth = band.azimuth + s * Math.cos(band.slope * DEG) - w * band.width * Math.sin(band.slope * DEG);
        elevationAt = band.elevation + s * Math.sin(band.slope * DEG) + w * band.width * Math.cos(band.slope * DEG);
      } else {
        // The sky in the picture gets most of them; the rest is for a head that turns.
        const seen = rand() < 0.72;
        azimuth = (rand() - 0.5) * (seen ? 104 : 320);
        elevationAt = seen ? 1 + rand() * 24 : Math.asin(0.1 + rand() * 0.85) / DEG;
      }
      if (elevationAt < 0.5) elevationAt = 0.5 + rand() * 30;
      const v = skyDirection(azimuth, Math.min(89, elevationAt));
      positions.set([v.x * DOME, v.y * DOME, v.z * DOME + 30], i * 3);
      // Few bright, many faint, as the sky has them.
      const magnitude = Math.min(3.2, 0.2 * (0.02 + rand() * 0.98) ** -0.62);
      const lum = milky ? Math.min(0.9, magnitude) : magnitude;
      const kind = rand();
      const hue = kind < 0.2 ? [0.68, 0.8, 1.15] : kind < 0.72 ? [0.95, 0.98, 1.05] : kind < 0.92 ? [1.08, 0.92, 0.72] : [1.15, 0.72, 0.5];
      colors.set([lum * (hue[0] as number), lum * (hue[1] as number), lum * (hue[2] as number)], i * 3);
      sizes[i] = ((p.stars.size * DOME) / 1410) * (0.5 + 0.5 * Math.min(1.5, Math.sqrt(lum)));
    }
    const field = dotCloud({
      positions,
      sizes,
      colors,
      seed: 5,
      haze: { color: '#000000', density: 0 },
      dimAtFloor: false,
      minPixels: 1.2,
      bloom: 0.12,
      renderOrder: -19,
      name: 'springs-stars:particles',
      light: (dot_, at) => {
        const beat = sin(time.mul(dot_.seed.mul(3.1).add(1.3)).add(dot_.seed.mul(91))).mul(0.5).add(0.5);
        // Low stars shine through more air: dimmer, redder and unsteadier.
        const low = f(down(0, 0.22, f(at.y.div(DOME))));
        const steady = float(1).sub(beat.mul(p.stars.twinkle).mul(low.mul(0.6).add(0.4)).mul(environmentUniforms.music.shimmer.mul(0.6).add(0.75)));
        const night = down(0.05, 0.44, f(u.day));
        return v3(dot_.color.mul(vec3(1, float(1).sub(low.mul(0.2)), float(1).sub(low.mul(0.42)))).mul(steady).mul(float(1).sub(low.mul(0.55))).mul(night).mul(stars).mul(mix(0.3, 1, calmNode(at))).mul(clearFront(at).mul(0.5).add(1)));
      },
      scale: () => f(down(0.42, 0.5, f(u.day))),
    });

    const group = new Group();
    group.name = 'springs-sky';
    group.add(dome, field.object);
    return {
      object: group,
      reactive: { glow, stars, size: field.reactive.size },
      update(frame) {
        springs.tick(frame);
        field.object.visible = u.day.value < 0.5 && presence.value > 1e-3 && count > 0;
      },
      setPresence(v) {
        presence.value = v;
        field.setPresence(v);
        dome.visible = v > 1e-3;
      },
      dispose() {
        domeGeometry.dispose();
        domeMaterial.dispose();
        field.dispose();
        leaveSprings(ctx);
      },
    };
  },
};

/** Exported for its test: how far a direction lies from the band's middle line, in half widths. */
export function bandDistance(azimuth: number, elevation: number, band: Params['stars']['band']): number {
  const s = Math.sin(band.slope * DEG);
  const c = Math.cos(band.slope * DEG);
  return Math.abs(-(azimuth - band.azimuth) * s + (elevation - band.elevation) * c) / band.width;
}
