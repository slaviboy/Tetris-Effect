import {
  abs,
  atan,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mod,
  mx_cell_noise_float,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_worley_noise_float,
  mx_worley_noise_vec2,
  sin,
  smoothstep,
  step,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * Procedural block surfaces for stage block themes. Every surface keeps the piece colour as its
 * identity (tint, glow or crack colour), so the seven pieces stay distinguishable in any theme.
 */
export const BLOCK_SURFACES = ['plain', 'wood', 'ice', 'sandstone', 'obsidian', 'emerald', 'cosmic', 'aquatic', 'neon', 'mineral', 'aurora', 'paper', 'lumen', 'dichroic', 'ingot', 'ribbon', 'gel', 'rosette', 'marble', 'lantern', 'basalt', 'veil', 'jade', 'machined', 'frontier', 'storm', 'silk', 'azure', 'hologram', 'gemcut', 'plasma', 'enamel', 'circuit', 'honeycomb', 'pixel', 'carbon', 'stained', 'opal', 'mosaic', 'ink', 'chrome', 'litglass'] as const;
export type BlockSurface = (typeof BLOCK_SURFACES)[number];

type F = Node<'float'>;
type V3 = Node<'vec3'>;

export interface SurfaceInputs {
  /** Position in the block's own geometry space (about ±0.47). */
  readonly p: V3;
  /** Stable per-cell offset (different blocks get different patterns). */
  readonly seed: V3;
  /**
   * Per-cell key that is constant across the whole block. `seed` rounds half-unit cell centres, so
   * it can flip between neighbouring values from pixel to pixel; hashes of fine detail use this.
   */
  readonly cell: V3;
  /** Piece colour (linear). */
  readonly base: V3;
  /** View alignment (1 facing the camera). */
  readonly ndv: F;
  /** Bevel edge mask (1 on edges). */
  readonly edge: F;
  readonly time: F;
  /** Music energy for living details (0..1, already scaled by reactivity). */
  readonly music: F;
  /**
   * How full of light the block is: 1 while it falls and at the moment it locks, draining away
   * over the next seconds; a landing nearby lifts it for a moment, above 1 for the piece itself
   * (brighter than full). Surfaces that hold light use it; the others ignore it.
   */
  readonly lit: F;
}

export interface SurfaceOutputs {
  readonly albedo: V3;
  readonly emissive: V3;
  readonly roughness: F | null;
  /** Clear coat per point (0..1), for surfaces that are glossy only in places; absent = the preset's value everywhere. */
  readonly clearcoat?: F;
  /** Strength of the mirror reflection per point (0..1); absent = full everywhere. */
  readonly specular?: F;
}

const cast = <T>(n: unknown): T => n as T;
const HALF = 0.47;
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Coordinates on the block face this point belongs to (the axis of its largest component). */
function faceUV(p: V3): Node<'vec2'> {
  const a = abs(p);
  const onZ = step(max(a.x, a.y), a.z);
  const onY = step(max(a.x, a.z), a.y).mul(onZ.oneMinus());
  return cast<Node<'vec2'>>(mix(mix(p.yz, p.xz, onY), p.xy, onZ));
}

/** Distance from the face border (0 on the block's edges, HALF at a face centre). */
function borderDistance(p: V3): F {
  const a = abs(p);
  const m1 = max(a.x, max(a.y, a.z));
  const mn = min(a.x, min(a.y, a.z));
  return cast<F>(float(HALF).sub(a.x.add(a.y).add(a.z).sub(m1).sub(mn)));
}

/**
 * A line of half width `w` at distance `dist`, filtered to the pixel footprint `px`: thinner than
 * a pixel, it dims instead of breaking up, so fine engraving softens to a sheen at a distance.
 */
function fineLine(dist: F, w: number, px: F): F {
  const hw = max(px.mul(0.5), float(w));
  return cast<F>(smoothstep(hw.add(px.mul(0.5)), hw.sub(px.mul(0.5)), dist).mul(float(w).div(hw)));
}

/** Silk threads of half width `w`: radii and capture spiral, faded to their mean where they crowd within a few pixels. */
function webThreads(spokeDist: F, spokeGap: F, spiralDist: F, spiralGap: number, w: number, px: F): { spokes: F; spiral: F } {
  const spokeLod = smoothstep(px.mul(2.5), px.mul(5), spokeGap);
  const spiralLod = smoothstep(px.mul(2.5), px.mul(5), float(spiralGap));
  const spokes = mix(min(float(2 * w).div(spokeGap.max(1e-4)), 0.3), fineLine(spokeDist, w, px), spokeLod);
  const spiral = mix(float((2 * w) / spiralGap), fineLine(spiralDist, w, px), spiralLod);
  return { spokes: cast<F>(spokes), spiral: cast<F>(spiral) };
}

/** Builds the TSL nodes for one surface kind. */
export function buildSurface(kind: BlockSurface, i: SurfaceInputs): SurfaceOutputs {
  const { p, seed, cell, base, ndv, edge, time, music, lit } = i;
  const q = p.add(seed.mul(7.31));
  const zero = cast<V3>(vec3(0, 0, 0));
  switch (kind) {
    case 'wood': {
      // Rings around the grain axis, fine fibres, a carved inset line and darker worn edges.
      const warp = mx_noise_float(q.mul(vec3(0.7, 2.2, 2.2))).mul(0.45);
      const r = length(q.yz.mul(vec3(5.5, 4.2, 0).xy)).add(warp);
      const ring = fract(r.mul(3.1));
      const rings = smoothstep(0.0, 0.18, ring).mul(smoothstep(1.0, 0.55, ring));
      const fibre = mx_noise_float(q.mul(vec3(2.5, 46, 46))).mul(0.5).add(0.5);
      const front = max(abs(p.x), abs(p.y));
      const groove = smoothstep(0.012, 0.0, abs(front.sub(0.355))).mul(step(0.43, abs(p.z)));
      // Knots: a few darker swirls per block.
      const knot = smoothstep(0.85, 1.0, mx_worley_noise_float(q.mul(vec3(1.2, 2.4, 2.4)))).mul(0.35);
      const tone = mix(float(0.42), float(1.18), rings.mul(0.6).add(fibre.mul(0.4))).mul(float(1).sub(knot));
      const albedo = base.mul(tone).mul(1.15).mul(mix(float(1), float(0.6), edge)).mul(float(1).sub(groove.mul(0.5)));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(float(0.58).sub(rings.mul(0.16))) };
    }
    case 'ice': {
      // Frosted patches, internal fracture planes lit from within, frozen pale edges.
      const frost = mx_fractal_noise_float(q.mul(5.5), 3, 2, 0.5).mul(0.5).add(0.5);
      const cells = mx_worley_noise_vec2(q.mul(3.6));
      const crack = smoothstep(0.07, 0.0, cells.y.sub(cells.x));
      const albedo = base.mul(0.38).add(vec3(0.55, 0.72, 0.85).mul(frost.mul(0.22))).add(vec3(0.75, 0.88, 1).mul(edge.mul(0.25)));
      const emissive = base.mul(ndv.pow(2).mul(0.2)).add(vec3(0.55, 0.85, 1).mul(crack.mul(0.32)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.08), float(0.55), frost)) };
    }
    case 'sandstone': {
      // Wind-laid strata, fine grain, eroded pits and the odd golden glint.
      const strata = sin(q.y.mul(26).add(mx_noise_float(q.mul(2)).mul(3))).mul(0.5).add(0.5);
      const grain = mx_noise_float(q.mul(48)).mul(0.5).add(0.5);
      const grit = mx_cell_noise_float(floor(q.mul(110)));
      const pits = smoothstep(0.66, 1.0, mx_worley_noise_float(q.mul(4.5)));
      const albedo = base
        .mul(float(0.68).add(strata.mul(0.3)))
        .mul(float(0.78).add(grain.mul(0.3)).add(grit.mul(0.12)))
        .mul(float(1).sub(pits.mul(0.45)))
        .mul(mix(float(1), float(0.72), edge));
      const glint = step(0.986, mx_cell_noise_float(floor(q.mul(70)))).mul(sin(time.mul(2.5).add(mx_cell_noise_float(floor(q.mul(70))).mul(40))).mul(0.5).add(0.5));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(vec3(1, 0.78, 0.35).mul(glint.mul(0.55))), roughness: cast<F>(float(0.86)) };
    }
    case 'obsidian': {
      // Black volcanic glass; cracks glow in the piece colour and breathe with the music.
      const w = mx_worley_noise_vec2(q.mul(3.1));
      const w2 = mx_worley_noise_vec2(q.mul(7.3).add(2.1));
      const crack = max(smoothstep(0.06, 0.0, w.y.sub(w.x)), smoothstep(0.035, 0.0, w2.y.sub(w2.x)).mul(0.55));
      const albedo = base.mul(0.1).add(0.015);
      const emissive = base.mul(crack.mul(float(0.9).add(music.mul(0.5)))).add(base.mul(0.03));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.1)) };
    }
    case 'emerald': {
      // Faceted crystal: per-facet brightness, organic veins, a soft inner light.
      const facetId = mx_cell_noise_float(floor(q.mul(3.2)));
      const veins = smoothstep(0.08, 0.0, abs(mx_noise_float(q.mul(4)).sub(0.1)));
      const albedo = base.mul(float(0.55).add(facetId.mul(0.4))).add(base.mul(veins.mul(0.25)));
      const emissive = base.mul(ndv.pow(2.5).mul(0.16)).add(base.mul(veins.mul(0.12)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.12)) };
    }
    case 'cosmic': {
      // Deep space inside each block: drifting nebula in the piece colour and twinkling stars.
      const neb = mx_fractal_noise_float(q.mul(2.4).add(vec3(0, 0, time.mul(0.03))), 4, 2, 0.55).mul(0.5).add(0.5);
      const cell = floor(q.mul(52));
      const star = step(0.993, mx_cell_noise_float(cell)).mul(sin(time.mul(3).add(mx_cell_noise_float(cell.add(3)).mul(50))).mul(0.4).add(0.6));
      const albedo = base.mul(0.08);
      const emissive = base.mul(neb.pow(2).mul(0.32)).add(vec3(0.9, 0.95, 1).mul(star.mul(0.9)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.08)) };
    }
    case 'aquatic': {
      // Glassy water with bubbles rising inside and a slow caustic shimmer.
      const bq = q.mul(8).add(vec3(0, time.mul(0.55), 0));
      const f1 = mx_worley_noise_float(bq);
      const bubble = smoothstep(0.11, 0.08, f1).sub(smoothstep(0.075, 0.045, f1));
      const caustic = mx_worley_noise_float(q.mul(3.5).add(vec3(time.mul(0.25), 0, time.mul(0.2)))).pow(3);
      const albedo = base.mul(0.42);
      const emissive = base.mul(ndv.pow(2).mul(0.14)).add(vec3(0.75, 0.95, 1).mul(clamp(bubble, 0, 1).mul(0.45))).add(base.mul(caustic.mul(0.18)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.06)) };
    }
    case 'neon': {
      // Dark smoked glass with fine lit grid lines in the piece colour.
      const g = vec3(abs(sin(q.x.mul(Math.PI * 4))), abs(sin(q.y.mul(Math.PI * 4))), abs(sin(q.z.mul(Math.PI * 4))));
      const lines = smoothstep(0.985, 1.0, max(g.x, max(g.y, g.z)));
      return { albedo: cast<V3>(base.mul(0.07)), emissive: cast<V3>(base.mul(lines.mul(0.45).add(0.02))), roughness: cast<F>(float(0.14)) };
    }
    case 'mineral': {
      // Polished stone with flowing veins.
      const veinField = abs(sin(q.x.mul(3).add(mx_fractal_noise_float(q.mul(1.8), 4, 2, 0.5).mul(4))));
      const vein = smoothstep(0.16, 0.0, veinField);
      const speck = mx_noise_float(q.mul(30)).mul(0.5).add(0.5);
      const albedo = base.mul(float(0.7).add(speck.mul(0.18))).add(vec3(0.85, 0.85, 0.9).mul(vein.mul(0.22)));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(mix(float(0.22), float(0.4), speck)) };
    }
    case 'aurora': {
      // Translucent crystal whose inner light drifts between the piece colour and a cooler hue.
      const band = sin(p.y.mul(3.2).add(p.x.mul(1.3)).add(time.mul(0.5)).add(seed.x.mul(5))).mul(0.5).add(0.5);
      const cool = vec3(dot(base, vec3(0.2, 0.3, 0.5)), dot(base, vec3(0.3, 0.6, 0.4)), dot(base, vec3(0.5, 0.4, 0.8)));
      const albedo = base.mul(0.3);
      const emissive = mix(base, cool, band).mul(ndv.pow(1.5).mul(0.24));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.1)) };
    }
    case 'paper': {
      // Washi: soft fibres and a faint deckled edge.
      const fibres = mx_noise_float(q.mul(vec3(40, 6, 40))).mul(0.5).add(0.5);
      const albedo = base.mul(float(0.86).add(fibres.mul(0.12))).mul(mix(float(1), float(0.88), edge));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(float(0.95)) };
    }
    case 'lumen': {
      // Dark smoked tile with one crisp lit line inset around every face, like a lit glass edge.
      const d = borderDistance(p);
      const line = smoothstep(0.026, 0.01, abs(d.sub(0.06)));
      const fill = smoothstep(0.08, 0.22, d).mul(ndv.pow(2)).mul(0.06);
      const albedo = base.mul(0.05).add(0.004);
      const emissive = base.mul(line.mul(float(1.7).add(music.mul(0.4)))).add(base.mul(fill));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.16)) };
    }
    case 'dichroic': {
      // Dichroic glass: a thin-film sheen that shifts hue with the viewing angle over the piece colour.
      // The coating's thickness varies across the glass (soft swirls), and the hue also shifts with angle.
      const thickness = mx_fractal_noise_float(q.mul(1.25), 3, 2, 0.5).mul(0.75);
      const film = ndv.mul(1.3).add(thickness).add(seed.x.mul(0.13));
      const tau = Math.PI * 2;
      const rainbow = vec3(cos(film.mul(tau)), cos(film.mul(tau).sub(2.094)), cos(film.mul(tau).sub(4.189))).mul(0.5).add(0.5);
      const sheen = ndv.oneMinus().pow(1.4).mul(0.6).add(0.28);
      const albedo = mix(base.mul(0.34), rainbow.mul(dot(base, LUMA).mul(0.45).add(0.2)), sheen.mul(0.6));
      const emissive = base.mul(ndv.pow(2.2).mul(0.1)).add(rainbow.mul(sheen.mul(0.07)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.05)) };
    }
    case 'ingot': {
      // Polished, anodised metal in the piece colour: a brushed grain and an engraved inset panel.
      const d = borderDistance(p);
      const groove = smoothstep(0.012, 0.0, abs(d.sub(0.085)));
      const brushed = mx_noise_float(q.mul(vec3(2.5, 90, 90))).mul(0.5).add(0.5);
      const metal = mix(base, vec3(dot(base, LUMA)), 0.15).mul(0.92).add(0.05);
      const albedo = metal.mul(float(1).sub(groove.mul(0.55))).mul(float(0.92).add(brushed.mul(0.08)));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(float(0.16).add(brushed.mul(0.12)).add(groove.mul(0.3))) };
    }
    case 'ribbon': {
      // Candy glass with diagonal ribbons: deep bands of colour between clear, brighter glass.
      const s = fract(p.x.add(p.y).add(p.z.mul(0.5)).mul(3.4));
      const band = smoothstep(0.02, 0.06, s).mul(smoothstep(0.52, 0.48, s));
      const albedo = mix(base.mul(1.05).add(0.06), base.mul(0.4), band);
      const emissive = base.mul(ndv.pow(2).mul(mix(float(0.12), float(0.05), band)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.06), float(0.12), band)) };
    }
    case 'gel': {
      // Jelly: deep colour, light scattering out of the edges, a darker core and a few suspended bubbles.
      // Light travels further through the jelly at grazing angles: bright edges, a deep centre.
      const scatter = ndv.oneMinus().pow(2);
      const depth = ndv.pow(3);
      const f1 = mx_worley_noise_float(q.mul(6.5));
      const bubble = smoothstep(0.075, 0.055, f1).sub(smoothstep(0.045, 0.02, f1));
      const albedo = base.mul(mix(float(0.3), float(0.14), depth));
      const emissive = base.mul(scatter.mul(0.55).add(0.03)).add(base.mul(0.5).add(0.25).mul(clamp(bubble, 0, 1).mul(0.22)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.04)) };
    }
    case 'rosette': {
      // Lacquered tile with a gilded eight-petal rosette pressed into each face.
      const uv = faceUV(p);
      const r = length(uv);
      const ang = atan(uv.y, uv.x);
      const edgeR = float(0.24).add(cos(ang.mul(8)).mul(0.045));
      const petal = smoothstep(edgeR.add(0.008), edgeR.sub(0.008), r);
      const outline = smoothstep(0.012, 0.0, abs(r.sub(edgeR)));
      const centre = smoothstep(0.075, 0.06, r);
      const veins = smoothstep(0.08, 0.0, abs(sin(ang.mul(8)))).mul(petal).mul(smoothstep(0.07, 0.12, r)).mul(0.3);
      const gold = mix(base, vec3(1, 0.82, 0.45), 0.55).mul(1.05);
      const lacquer = base.mul(0.78).mul(mix(float(1), float(0.82), edge));
      const gild = petal.sub(centre.mul(0.9)).clamp(0, 1);
      const albedo = mix(lacquer, gold.mul(float(1).sub(veins)), gild).mul(float(1).sub(outline.mul(0.5))).add(base.mul(centre.mul(0.12)));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(mix(float(0.42), float(0.2), petal)) };
    }
    case 'marble': {
      // A glass marble: clear tinted glass around a twisted ribbon of colour.
      const twist = sin(atan(p.z, p.x).mul(2).add(p.y.mul(7)).add(seed.x.mul(3.1)).add(mx_noise_float(q.mul(2)).mul(1.2)));
      const ribbon = smoothstep(0.55, 0.9, twist).mul(smoothstep(0.42, 0.15, length(p.xz)));
      const albedo = mix(base.mul(0.22), base.mul(0.95).add(0.08), ribbon);
      const emissive = base.mul(ndv.pow(2.5).mul(0.14)).add(base.mul(ribbon.mul(0.06)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.03)) };
    }
    case 'lantern': {
      // A paper lantern: thin paper on bamboo ribs, lit warmly from inside; the light breathes with the music.
      const rib = smoothstep(0.05, 0.02, abs(fract(p.y.mul(3.2).add(0.5)).sub(0.5)));
      const fibres = mx_noise_float(q.mul(vec3(30, 8, 30))).mul(0.5).add(0.5);
      const warm = mix(base, vec3(1, 0.8, 0.55), 0.35);
      const albedo = mix(base.mul(0.62).add(0.05), vec3(0.08, 0.05, 0.03), rib).mul(mix(float(1), float(0.6), edge));
      // Lit from a flame inside: brightest in the middle of each face, dim towards the frame.
      const centre = smoothstep(0.03, 0.32, borderDistance(p));
      const light = ndv.pow(2).mul(centre).mul(float(0.36).add(music.mul(0.08))).mul(float(0.82).add(fibres.mul(0.18))).mul(rib.oneMinus());
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(warm.mul(light)), roughness: cast<F>(float(0.88)) };
    }
    case 'basalt': {
      // Dark volcanic stone in the piece colour: fine grain and mottling, a few hairline cracks lit
      // by molten energy (the piece colour heated towards orange), iron-dark bevels that catch
      // reflections. The stone tint keeps the seven pieces apart.
      const grain = mx_noise_float(q.mul(14)).mul(0.5).add(0.5);
      const mottle = mx_fractal_noise_float(q.mul(2.2), 3, 2, 0.5).mul(0.5).add(0.5);
      const cells = mx_worley_noise_vec2(q.mul(2.6));
      const reach = smoothstep(0.3, 0.65, mx_noise_float(q.mul(1.3).add(5.1)).mul(0.5).add(0.5));
      const crack = smoothstep(0.045, 0.0, cells.y.sub(cells.x)).mul(reach).mul(edge.oneMinus());
      const stone = base.mul(float(0.36).add(mottle.mul(0.14)).add(grain.mul(0.06)));
      const iron = vec3(0.09, 0.08, 0.075).add(base.mul(0.06));
      const albedo = mix(stone, iron, edge.mul(0.7)).mul(float(1).sub(crack.mul(0.5)));
      const heat = mix(base, vec3(1.0, 0.36, 0.1), 0.45);
      const emissive = heat.mul(crack.mul(float(0.5).add(music.mul(0.3)))).add(base.mul(ndv.pow(2.5).mul(0.03)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.34).add(grain.mul(0.12)), float(0.2), edge)) };
    }
    case 'veil': {
      // Smoked glass holding a slow drift of mist: charcoal and blue-grey glass tinted by the
      // piece colour, frosted faces with a faint inner light where the mist thickens, and one fine
      // lit line just inside every edge. Dense enough that the seven colours stay apart.
      const drift = vec3(time.mul(0.021), time.mul(0.034), time.mul(-0.017));
      const mist = mx_fractal_noise_float(q.mul(1.7).add(drift), 3, 2, 0.5).mul(0.5).add(0.5);
      const d = borderDistance(p);
      const core = smoothstep(0.03, 0.3, d);
      const tint = mix(vec3(dot(base, LUMA)), base, 0.9);
      const smoke = vec3(0.03, 0.036, 0.046);
      const albedo = mix(smoke, tint.mul(0.46), float(0.58).add(mist.mul(0.22))).mul(mix(float(1), float(0.72), edge));
      const line = smoothstep(0.022, 0.006, abs(d.sub(0.034)));
      const inner = tint.mul(mist.mul(core).mul(ndv.pow(1.6)).mul(float(0.16).add(music.mul(0.05))));
      const emissive = tint.mul(line.mul(0.42)).add(inner);
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.3).sub(mist.mul(0.06)), float(0.07), edge)) };
    }
    case 'jade': {
      // Carved jade (The Lost Kingdom): polished stone in the piece colour with cloudy mineral
      // mottling and fine fibrous grain, a carved inset border around each face with a thin gold
      // inlay in the groove, small stepped-fret notches at the corners, a faint translucent inner
      // light and fine pitting. The colour stays saturated so the seven pieces read apart.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const cloud = mx_fractal_noise_float(q.mul(2.4), 4, 2, 0.55).mul(0.5).add(0.5);
      const fibre = mx_noise_float(q.mul(vec3(26, 7, 26))).mul(0.5).add(0.5);
      const pits = smoothstep(0.8, 1.0, mx_worley_noise_float(q.mul(9.0))).mul(0.35);
      const groove = smoothstep(0.016, 0.004, abs(d.sub(0.07)));
      const inlay = smoothstep(0.007, 0.0, abs(d.sub(0.07)));
      const corner = max(abs(uv.x), abs(uv.y));
      const fret = step(0.29, min(abs(uv.x), abs(uv.y))).mul(step(corner, 0.36)).mul(step(0.3, corner));
      const stone = base.mul(float(0.52).add(cloud.mul(0.34)).add(fibre.mul(0.08))).mul(float(1).sub(pits));
      const carved = stone.mul(float(1).sub(groove.mul(0.45)).sub(fret.mul(0.3)));
      const gold = vec3(0.82, 0.6, 0.26);
      const albedo = mix(carved, gold, inlay.mul(0.75)).mul(mix(float(1), float(0.78), edge));
      const glow = base.mul(ndv.pow(2.2).mul(smoothstep(0.05, 0.3, d)).mul(cloud.mul(0.06).add(0.03).add(music.mul(0.02))));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(glow), roughness: cast<F>(mix(float(0.18).add(fibre.mul(0.08)), float(0.42), groove.max(pits))) };
    }
    case 'machined': {
      // Machined gunmetal (Red Horizon): an anodised face plate in the piece colour carrying
      // fly-cut tool arcs and a brushed grain, bright bare-metal chamfers, an engraved groove with a
      // fine red-lit line, a small indicator lamp in one corner and the odd fine scratch. Dark
      // metal, but the colour stays saturated so the seven pieces read apart.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const arcs = sin(length(uv.sub(0.95)).mul(330)).mul(0.5).add(0.5);
      const brushed = mx_noise_float(q.mul(vec3(2.2, 70, 70))).mul(0.5).add(0.5);
      const scratch = smoothstep(0.86, 0.95, mx_noise_float(q.mul(vec3(36, 2.5, 36)).add(seed.mul(3.3)))).mul(0.6);
      const groove = smoothstep(0.014, 0.005, abs(d.sub(0.088)));
      const line = smoothstep(0.006, 0.0015, abs(d.sub(0.088)));
      const lampD = length(uv.sub(0.29));
      const lamp = smoothstep(0.03, 0.017, lampD);
      const bezel = smoothstep(0.05, 0.036, lampD).sub(lamp).max(0);
      const plate = mix(base, vec3(dot(base, LUMA)), 0.2).mul(0.6).add(0.025);
      const bare = vec3(0.34, 0.34, 0.36).add(base.mul(0.08));
      const face = plate.mul(float(0.9).add(arcs.mul(0.06)).add(brushed.mul(0.06))).add(scratch.mul(0.08));
      const albedo = mix(face, bare, edge.mul(0.85)).mul(float(1).sub(groove.mul(0.7)).sub(bezel.mul(0.6)));
      const red = mix(base, vec3(1, 0.1, 0.04), 0.6);
      const emissive = red.mul(line.mul(float(0.42).add(music.mul(0.12)))).add(mix(base, vec3(1, 0.95, 0.9), 0.35).mul(lamp.mul(0.9)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.24).add(brushed.mul(0.1)).add(scratch.mul(0.1)), float(0.14), edge).add(groove.mul(0.3))) };
    }
    case 'frontier': {
      // Frontier timber (The Last Frontier): weathered oak planks painted in the piece colour, two
      // boards per face with a seam, open grain and the odd knot, paint worn back to bare wood on
      // the arrises, forged-iron corner straps with brass rivet heads. No glow: lit like the town.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const board = fract(uv.y.mul(2.13).add(0.5));
      const seam = smoothstep(0.04, 0.0, min(board, float(1).sub(board)));
      const grain = mx_noise_float(q.mul(vec3(3, 3, 3)).add(vec3(uv.x.mul(1.5), uv.y.mul(38), 0))).mul(0.5).add(0.5);
      const fibre = mx_noise_float(vec3(uv.x.mul(4), uv.y.mul(90), seed.x.mul(9))).mul(0.5).add(0.5);
      const knot = smoothstep(0.9, 1.0, mx_worley_noise_float(q.mul(2.2))).mul(0.4);
      const wear = smoothstep(0.7, 0.86, mx_fractal_noise_float(q.mul(4.5), 3, 2, 0.5).mul(0.5).add(0.5).mul(0.6).add(smoothstep(0.07, 0.0, d).mul(0.55)));
      const wood = vec3(0.3, 0.19, 0.11).mul(float(0.75).add(grain.mul(0.4)));
      const paint = base.mul(float(0.74).add(fibre.mul(0.18)).add(grain.mul(0.12)));
      let albedo = cast<V3>(mix(paint, wood, wear.mul(0.8)).mul(float(1).sub(seam.mul(0.55))).mul(float(1).sub(knot)));
      // Iron straps across each corner (an L of flat bar) with a brass rivet at the knee.
      const ax = abs(uv.x);
      const ay = abs(uv.y);
      const strap = step(0.335, max(ax, ay)).mul(step(0.24, min(ax, ay)));
      const rivet = smoothstep(0.03, 0.018, length(vec3(ax.sub(0.4), ay.sub(0.4), 0)));
      const iron = vec3(0.055, 0.05, 0.047).add(vec3(0.12, 0.06, 0.03).mul(smoothstep(0.7, 1.0, fibre).mul(0.6)));
      albedo = cast<V3>(mix(albedo, iron, strap.mul(0.92)));
      albedo = cast<V3>(mix(albedo, vec3(0.78, 0.55, 0.24), rivet).mul(mix(float(1), float(0.8), edge)));
      const rough = mix(mix(float(0.7).sub(grain.mul(0.08)), float(0.85), wear), float(0.42), strap).sub(rivet.mul(0.25));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(rough) };
    }
    case 'storm': {
      // Storm crystal (Dark Storm): deep, polished crystal in the piece colour over graphite, faint
      // charge filaments far inside it (a slow, steady glow, never a flicker), a fine silver bevel
      // on every edge and beads of rain standing on the faces. The colour stays saturated and the
      // glow low, so the seven pieces read as solid, distinct cubes in the dark.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const depth = mx_fractal_noise_float(q.mul(1.9), 3, 2, 0.5).mul(0.5).add(0.5);
      const graphite = vec3(0.022, 0.025, 0.03);
      const crystal = mix(graphite, base.mul(0.84), float(0.8).add(depth.mul(0.16)));
      // Charge filaments: thin cell boundaries deep in the crystal, drifting very slowly.
      const cells = mx_worley_noise_vec2(q.mul(2.6).add(vec3(0, time.mul(0.012), 0)));
      const filament = smoothstep(0.045, 0.0, cells.y.sub(cells.x)).mul(smoothstep(0.04, 0.2, d));
      // Silver edges: a fine bright metal line along the bevel.
      const silver = smoothstep(0.035, 0.012, d);
      // Rain beads: small round drops on the faces, each with a bright rim and a tiny highlight.
      const beadCells = mx_worley_noise_vec2(vec3(uv.x.mul(7.5), uv.y.mul(7.5), seed.x.mul(3.7).add(seed.y.mul(1.3))));
      const beadR = mx_cell_noise_float(floor(vec3(uv.x.mul(7.5), uv.y.mul(7.5), seed.z.mul(5.1)))).mul(0.12).add(0.06);
      const bead = smoothstep(beadR, beadR.mul(0.7), beadCells.x).mul(step(0.62, mx_cell_noise_float(floor(vec3(uv.x.mul(7.5).add(0.5), uv.y.mul(7.5), seed.x)))));
      const beadRim = smoothstep(beadR.mul(0.55), beadR.mul(0.95), beadCells.x).mul(bead);
      const albedo = mix(mix(crystal, vec3(0.62, 0.65, 0.7), silver.mul(0.85)), crystal.mul(1.25).add(0.02), beadRim.mul(0.6)).mul(mix(float(1), float(0.85), edge.mul(float(1).sub(silver))));
      const inner = mix(base, vec3(0.75, 0.85, 1), 0.35).mul(filament.mul(float(0.1).add(music.mul(0.04)))).add(base.mul(ndv.pow(2).mul(depth).mul(0.03)));
      const glint = vec3(0.8, 0.86, 1).mul(beadRim.mul(ndv.pow(4)).mul(0.08)).add(vec3(0.6, 0.66, 0.74).mul(silver.mul(0.05)));
      const rough = mix(mix(float(0.13).add(depth.mul(0.05)), float(0.07), silver), float(0.02), bead);
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(inner.add(glint)), roughness: cast<F>(rough) };
    }
    case 'silk': {
      // Silk obsidian (The Web): volcanic glass in a deep jewel tone of the piece colour under a
      // smoky glass skin, faint crystal cleavage planes and smoke inside, dark violet-metal
      // chamfers carrying one fine lit line, and an orb web engraved into every face: uneven radii
      // and a polygonal capture spiral, inlaid with silver-violet silk that catches the light as a
      // sheen (lit, barely self-lit). Each block turns its web and a few threads are broken. The
      // threads are filtered to the pixel size, so at a distance the web softens, never shimmers.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const px = max(max(fwidth(uv.x), fwidth(uv.y)), float(1e-4));
      const h1 = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      const h2 = fract(sin(dot(cell, vec3(39.346, 11.135, 83.155))).mul(24634.6345));
      const qc = p.add(cell.mul(7.31));
      const SPOKES = 10;
      const SECTOR = (Math.PI * 2) / SPOKES;
      const SPACING = 0.05;
      const w = uv.sub(vec2(h1.sub(0.5), h2.sub(0.5)).mul(0.07));
      const r = length(w);
      const theta0 = atan(w.y, w.x);
      const theta = theta0.add(h1.mul(Math.PI * 2));
      // Uneven radii: a periodic warp of the angle (gentle enough to stay monotonic).
      const ang = theta.add(sin(theta.mul(3).add(h2.mul(6.283))).mul(0.12));
      const a = ang.div(SECTOR);
      const spokeDist = abs(fract(a.add(0.5)).sub(0.5)).mul(SECTOR).mul(r);
      // Straight threads between neighbouring radii, wound as one spiral (continuous across atan's cut).
      const chord = r.mul(cos(fract(a).sub(0.5).mul(SECTOR)));
      const turn = chord.div(SPACING).add(ang.div(Math.PI * 2));
      const spiralDist = abs(fract(turn.add(0.5)).sub(0.5)).mul(SPACING);
      const ring = floor(turn.add(0.5));
      const seg = mod(floor(a), SPOKES);
      const broken = step(0.86, fract(sin(ring.mul(17.31).add(seg.mul(5.17)).add(h1.mul(41.3))).mul(43758.5453)));
      const inSpiral = smoothstep(0.055, 0.07, chord).mul(smoothstep(0.31, 0.29, chord)).mul(broken.oneMinus());
      const fromHub = smoothstep(0.008, 0.02, r);
      const reach = smoothstep(0.06, 0.1, d);
      const thread = webThreads(spokeDist, r.mul(SECTOR), spiralDist, SPACING, 0.003, px);
      const channel = webThreads(spokeDist, r.mul(SECTOR), spiralDist, SPACING, 0.0065, px);
      // The hub reads as a dot only where it is resolved (a bright core at a distance looked lit).
      const hub = smoothstep(0.016, 0.009, r).mul(0.55).add(fineLine(abs(r.sub(0.03)), 0.0025, px).mul(0.5)).mul(smoothstep(0.012, 0.004, px));
      // Silk glints where a thread lies across the moonlight (upper left in face space): radii and
      // spiral catch it in different sectors, so the web reads as lit silk rather than a drawn grid.
      const across = sin(theta0.sub(2.3));
      const glintSpoke = mix(float(0.3), float(1), abs(across).pow(2));
      const glintSpiral = mix(float(0.3), float(1), across.mul(across).oneMinus().pow(1.5));
      const silk = clamp(max(max(thread.spokes.mul(fromHub).mul(glintSpoke), thread.spiral.mul(inSpiral).mul(glintSpiral)), hub), 0, 1).mul(reach);
      const groove = clamp(max(channel.spokes.mul(fromHub), channel.spiral.mul(inSpiral)), 0, 1).mul(reach);
      // Glass body: deep jewel tone, smoke drifting very slowly, soft internal cleavage planes.
      const smoke = mx_fractal_noise_float(qc.mul(1.5).add(vec3(0, time.mul(0.012), 0)), 3, 2, 0.5).mul(0.5).add(0.5);
      const cells = mx_worley_noise_vec2(qc.mul(2.2));
      const plane = smoothstep(0.16, 0.0, cells.y.sub(cells.x));
      // A slight lift of the weaker channels: dark colours fall into the tone curve's toe, which
      // otherwise pushes orange to red and yellow to amber.
      const jewel = base.pow(0.88);
      const glass = jewel.mul(float(0.6).add(plane.mul(0.08)).sub(smoke.mul(0.12)));
      const charcoal = vec3(0.018, 0.016, 0.024);
      // Looking through more smoky glass towards the border: a little deeper there.
      const body = mix(charcoal, glass, mix(float(0.82), float(0.96), ndv)).mul(mix(float(0.84), float(1), smoothstep(0.06, 0.3, d)));
      const metal = vec3(0.075, 0.065, 0.1).add(base.mul(0.1));
      const silkColor = mix(vec3(0.72, 0.68, 0.86), base, 0.2);
      const carved = mix(body, metal, edge.mul(0.7)).mul(float(1).sub(groove.mul(0.3)));
      const albedo = mix(carved, silkColor, silk.mul(0.4));
      // Light: a faint inner glow, the silk's sheen (stronger at grazing angles, with a slow
      // shimmer sliding out along the threads) and one fine lit line on the chamfer.
      const inner = base.mul(ndv.pow(2).mul(smoothstep(0.06, 0.3, d)).mul(float(0.04).add(music.mul(0.02))));
      const shimmer = smoothstep(0.82, 1.0, sin(r.mul(16).sub(time.mul(0.7)).add(h2.mul(6.283))).mul(0.5).add(0.5));
      const sheen = silkColor.mul(silk.mul(float(0.05).add(ndv.oneMinus().pow(2).mul(0.12)).add(shimmer.mul(0.08)).add(music.mul(0.03))));
      const lineColor = mix(base, vec3(0.62, 0.45, 1), 0.3);
      const line = fineLine(abs(d.sub(0.04)), 0.0035, px);
      const emissive = inner.add(sheen).add(lineColor.mul(line.mul(0.3)));
      const rough = mix(mix(float(0.26).add(smoke.mul(0.06)), float(0.16), edge), float(0.22), silk);
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(rough) };
    }
    case 'azure': {
      // Lit glass (the library's flagship): clear, deep glass in the piece colour with light held
      // in it. Every face carries a bright line just inside its edge and a second, fainter square
      // further in, as if a smaller cube sat inside; the face is lighter towards the top and deep
      // at the bottom, and a soft sheen crosses it slowly. The glow sits on the lines, so the body
      // stays a solid, saturated colour.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const px = max(max(fwidth(uv.x), fwidth(uv.y)), float(1e-4));
      const outer = fineLine(abs(d.sub(0.05)), 0.012, px);
      const inner = fineLine(abs(d.sub(0.17)), 0.006, px);
      const well = smoothstep(0.17, 0.3, d);
      const lift = uv.y.mul(0.9).add(0.5).clamp(0, 1);
      const sheen = smoothstep(0.75, 1.0, sin(uv.x.add(uv.y).mul(3.2).sub(time.mul(0.35)).add(seed.x.mul(0.9))).mul(0.5).add(0.5));
      const body = base.mul(mix(float(0.5), float(0.86), lift)).mul(mix(float(1), float(0.78), well));
      const albedo = body.add(base.mul(outer.mul(0.25)));
      const pale = mix(base, vec3(0.86, 0.95, 1), 0.5);
      const emissive = pale
        .mul(outer.mul(float(0.85).add(music.mul(0.35))))
        .add(pale.mul(inner.mul(0.32)))
        .add(base.mul(ndv.pow(2.4).mul(well).mul(float(0.1).add(music.mul(0.05)))))
        .add(pale.mul(sheen.mul(ndv.pow(2)).mul(0.05)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.05), float(0.14), well)) };
    }
    case 'litglass': {
      // Glass that holds light. At rest it is clear glass in its own colour, lit from its rim: a
      // soft band of light along every edge with one fine bright line in it, a darker bevel line
      // further in, and a face that is lighter towards the top with a small soft highlight in its
      // upper left corner. When the block is full of light (`lit`: falling, or just locked) the
      // whole face glows, paler towards the middle; the light then drains back to the rim. A
      // landing nearby lends it light for a moment, and the piece that landed goes past full: its
      // faces turn towards white at the top of the swell.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const px = max(max(fwidth(uv.x), fwidth(uv.y)), float(1e-4));
      const band = smoothstep(0.17, 0.015, d);
      const line = fineLine(abs(d.sub(0.05)), 0.012, px);
      const bevel = fineLine(abs(d.sub(0.165)), 0.009, px);
      const face = smoothstep(0.04, 0.2, d);
      const lift = uv.y.mul(0.9).add(0.55).clamp(0, 1);
      const spot = smoothstep(0.21, 0, length(uv.sub(vec2(-0.19, 0.21)).mul(vec2(1, 1.45))));
      // The colour of the block's light where it is strongest: not the colour washed towards white
      // but the colour heated, its hue moved towards its brighter neighbour (blue to cyan, red to
      // orange, green to lime) by lifting its middle channel most, with only a little white in it.
      const mx = max(base.x, max(base.y, base.z));
      const mn = min(base.x, min(base.y, base.z));
      const mid = base.x.add(base.y).add(base.z).sub(mx).sub(mn);
      const share = clamp(base.sub(mn).div(max(mid.sub(mn), 0.001)), 0, 1);
      const hot = base.add(vec3(mx, mx, mx).sub(base).mul(share.mul(0.5).add(0.14)));
      const pale = mix(hot, vec3(1, 1, 1), 0.16);
      const beat = float(1).add(music.mul(0.3));
      const held = lit.clamp(0, 1);
      const over = lit.sub(1).clamp(0, 1);
      const albedo = base.mul(mix(float(0.03), float(0.09), lift)).mul(mix(float(1), float(2.2), held));
      // At rest it is dark glass: the body keeps only a deep tint of its colour, lighter towards
      // the top, and the light lives in the rim.
      const rest = base
        .mul(band.mul(band).mul(1.7).mul(beat).add(face.mul(mix(float(0.025), float(0.13), lift))))
        .mul(float(1).sub(bevel.mul(0.45)))
        .add(pale.mul(line.mul(0.85)))
        .add(pale.mul(spot.mul(0.16)));
      // Full of light, the glow is in the block itself: the whole face shines in its own colour and
      // the rim, where the light gathers, turns pale and bright. Nothing of it is drawn outside.
      const full = mix(base, hot, face.mul(0.3))
        .mul(mix(float(0.72), float(1.1), lift))
        .add(hot.mul(band.mul(0.8)))
        .add(pale.mul(line.mul(0.7)))
        .add(vec3(1, 1, 1).mul(spot.mul(0.2)));
      // The light does not drain evenly: it lingers in the middle of the face for a moment.
      const fill = held.mul(mix(float(1), held, face.oneMinus()));
      // Past full (the top of a landing's swell) the rim goes white first, then the face follows.
      const emissive = mix(rest, full, fill).add(mix(hot, vec3(1, 1, 1), 0.35).mul(over.mul(band.mul(0.7).add(face.mul(0.55)).add(0.15))));
      // Polished along the rim and the bevels, where a glint belongs; the flat of the face is
      // satin, so it shows the block's own light and never a mirror image of the lights around it
      // (which turned whole faces white wherever one happened to be reflected).
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.06), float(0.5), face)), clearcoat: cast<F>(mix(float(1), float(0.12), face)), specular: cast<F>(mix(float(1), float(0.25), face)) };
    }
    case 'hologram': {
      // A projected block: dark glass carrying fine scan lines that drift upward, a lit frame, a
      // band of interference rolling through now and then and a faint shimmer with the music.
      const d = borderDistance(p);
      const scan = sin(p.y.mul(150).sub(time.mul(5))).mul(0.5).add(0.5);
      const roll = smoothstep(0.92, 1.0, sin(p.y.mul(2.4).sub(time.mul(0.9)).add(seed.y.mul(1.7))).mul(0.5).add(0.5));
      const frame = smoothstep(0.03, 0.012, abs(d.sub(0.045)));
      const fill = smoothstep(0.02, 0.2, d).mul(ndv.pow(1.5));
      const cool = mix(base, vec3(0.6, 0.95, 1), 0.25);
      const albedo = base.mul(0.2).add(0.004);
      const emissive = cool
        .mul(fill.mul(float(0.11).add(scan.mul(0.12))).add(roll.mul(fill).mul(0.2)))
        .add(cool.mul(frame.mul(float(0.9).add(music.mul(0.4)))));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.2)) };
    }
    case 'gemcut': {
      // A cut gem: each face is a table surrounded by eight crown facets, every facet catching the
      // light at its own angle, with hairline bright facet edges and the odd glint that travels.
      const uv = faceUV(p);
      const r = length(uv);
      const ang = atan(uv.y, uv.x);
      const sector = floor(ang.div(Math.PI / 4).add(8.5));
      const table = smoothstep(0.2, 0.185, max(abs(uv.x), abs(uv.y)).mul(0.92).add(min(abs(uv.x), abs(uv.y)).mul(0.38)));
      const facet = fract(sin(sector.mul(12.9898).add(seed.x.mul(3.1)).add(seed.y.mul(7.7))).mul(43758.5453));
      const girdle = fract(sin(sector.mul(5.31).add(floor(r.mul(4.2)).mul(9.17)).add(seed.z)).mul(24634.63));
      const facetEdge = smoothstep(0.03, 0.0, abs(fract(ang.div(Math.PI / 4).add(0.5)).sub(0.5)).mul(r).mul(Math.PI / 4)).mul(table.oneMinus());
      const tableEdge = smoothstep(0.014, 0.0, abs(max(abs(uv.x), abs(uv.y)).mul(0.92).add(min(abs(uv.x), abs(uv.y)).mul(0.38)).sub(0.193)));
      const shade = mix(mix(float(0.42), float(1.05), facet).mul(mix(float(0.85), float(1.1), girdle)), float(0.78), table);
      const albedo = base.mul(shade);
      const glint = smoothstep(0.985, 1.0, sin(facet.mul(40).add(time.mul(1.3)).add(ndv.mul(9))).mul(0.5).add(0.5)).mul(table.oneMinus());
      const emissive = base
        .mul(ndv.pow(2.5).mul(table).mul(0.14))
        .add(mix(base, vec3(1, 1, 1), 0.6).mul(facetEdge.max(tableEdge).mul(0.16).add(glint.mul(0.5))));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.04), float(0.1), facet)) };
    }
    case 'plasma': {
      // Dark glass holding slow, twisting filaments of energy in the piece colour; the music stirs them.
      const warp = vec3(mx_noise_float(q.mul(1.6).add(vec3(0, time.mul(0.12), 0))), mx_noise_float(q.mul(1.6).add(vec3(7.1, 0, time.mul(0.1)))), mx_noise_float(q.mul(1.6).add(vec3(time.mul(0.09), 3.3, 0))));
      const field = mx_noise_float(q.mul(2.6).add(warp.mul(1.4)));
      const filament = smoothstep(0.16, 0.0, abs(field)).add(smoothstep(0.09, 0.0, abs(field.sub(0.32))).mul(0.6));
      const depth = smoothstep(0.0, 0.25, borderDistance(p));
      const hot = mix(base, vec3(1, 1, 1), 0.12);
      const albedo = base.mul(0.24).add(0.006);
      const emissive = hot.mul(filament.mul(depth).mul(float(0.5).add(music.mul(0.35)))).add(base.mul(ndv.pow(2).mul(0.06)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.08)) };
    }
    case 'enamel': {
      // An enamel badge: glossy fired enamel in the piece colour inside a raised, polished gold
      // rim, with a second fine gold wire set in from it and a small four-point star in one corner.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const px = max(max(fwidth(uv.x), fwidth(uv.y)), float(1e-4));
      const rim = smoothstep(0.075, 0.06, d);
      const wire = fineLine(abs(d.sub(0.13)), 0.008, px);
      const sp = uv.sub(vec2(0.24, 0.24));
      const star = smoothstep(0.012, 0.0, abs(sp.x).mul(abs(sp.y)).mul(60).add(length(sp).mul(0.35)).sub(0.03));
      const speck = mx_noise_float(q.mul(26)).mul(0.5).add(0.5);
      const gold = mix(vec3(0.95, 0.72, 0.32), base, 0.12);
      const fill = base.mul(float(0.82).add(speck.mul(0.08)));
      const metal = clamp(max(max(rim, wire), star), 0, 1);
      const albedo = mix(fill, gold, metal);
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(base.mul(ndv.pow(3).mul(0.04))), roughness: cast<F>(mix(float(0.1), float(0.24), metal)) };
    }
    case 'circuit': {
      // A circuit board: dark laminate with right-angled copper traces and solder pads in the piece
      // colour; pulses of light run along the traces, quicker with the music.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const g = uv.mul(7);
      const cellId = floor(g);
      const f = fract(g).sub(0.5);
      const h = fract(sin(dot(vec3(cellId.x, cellId.y, seed.x.add(seed.y.mul(3)).add(seed.z.mul(7))), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      // Each cell carries a straight run, a corner or nothing.
      const horiz = smoothstep(0.09, 0.05, abs(f.y));
      const vert = smoothstep(0.09, 0.05, abs(f.x));
      const run = mix(horiz, vert, step(0.5, h));
      const corner = max(horiz.mul(step(f.x, 0.05)), vert.mul(step(f.y, 0.05)));
      const trace = mix(run, corner, step(0.72, h)).mul(step(0.18, h));
      const pad = smoothstep(0.22, 0.16, length(f)).mul(step(0.86, h));
      const hole = smoothstep(0.09, 0.06, length(f)).mul(step(0.86, h));
      const inside = smoothstep(0.03, 0.07, d);
      const pulse = smoothstep(0.8, 1.0, sin(cellId.x.add(cellId.y).mul(0.9).sub(time.mul(float(2.2).add(music.mul(2)))).add(h.mul(6.283))).mul(0.5).add(0.5));
      const copper = clamp(max(trace, pad), 0, 1).mul(inside);
      const board = base.mul(0.26).add(vec3(0.006, 0.012, 0.01));
      const albedo = mix(board, base.mul(0.95).add(0.08), copper).mul(float(1).sub(hole.mul(0.8)));
      const emissive = base.mul(copper.mul(float(0.12).add(pulse.mul(0.6)))).add(base.mul(smoothstep(0.03, 0.012, abs(d.sub(0.04))).mul(0.3)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.5), float(0.22), copper)) };
    }
    case 'honeycomb': {
      // Honeycomb glass: hexagonal cells, each a slightly different depth of colour, with lit walls.
      const uv = faceUV(p).mul(8.5);
      const r3 = 1.7320508;
      const a1 = vec2(fract(uv.x.div(r3)).sub(0.5).mul(r3), fract(uv.y).sub(0.5));
      const a2 = vec2(fract(uv.x.div(r3).add(0.5)).sub(0.5).mul(r3), fract(uv.y.add(0.5)).sub(0.5));
      const useA = step(dot(a1, a1), dot(a2, a2));
      const hx = mix(a2, a1, useA);
      const id = mix(vec2(floor(uv.x.div(r3).add(0.5)).add(0.5), floor(uv.y.add(0.5)).add(0.5)), vec2(floor(uv.x.div(r3)), floor(uv.y)), useA);
      const wallDist = float(0.5).sub(max(abs(hx.y), abs(hx.x).mul(0.8660254).add(abs(hx.y).mul(0.5))));
      const wall = smoothstep(0.07, 0.02, wallDist);
      const tone = fract(sin(dot(vec3(id.x, id.y, seed.x.add(seed.y.mul(5)).add(seed.z.mul(11))), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      const inside = smoothstep(0.02, 0.07, borderDistance(p));
      const albedo = base.mul(mix(float(0.36), float(0.8), tone)).mul(float(1).sub(wall.mul(0.35)));
      const emissive = mix(base, vec3(1, 0.92, 0.7), 0.25).mul(wall.mul(inside).mul(float(0.3).add(music.mul(0.15)))).add(base.mul(ndv.pow(2.5).mul(tone).mul(0.08)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.08), float(0.3), wall)) };
    }
    case 'pixel': {
      // Pixel art: each face is a six-by-six tile drawn in flat steps, lit from the top left and
      // shaded to the bottom right, with one bright corner pixel. No glow: flat, crisp colour.
      const uv = faceUV(p);
      const n = 6;
      const g = floor(uv.add(0.47).div(0.94).mul(n).clamp(0, n - 0.001));
      const fx = g.x;
      const fy = g.y;
      const light = step(fx, 0.5).add(step(n - 1.5, fy)).clamp(0, 1);
      const dark = step(n - 1.5, fx).add(step(fy, 0.5)).clamp(0, 1).mul(light.oneMinus());
      const shine = step(abs(fx.sub(1)), 0.5).mul(step(abs(fy.sub(n - 2)), 0.5));
      const dither = mod(fx.add(fy), 2).mul(step(fx.add(float(n - 1).sub(fy)), n - 0.5).oneMinus()).mul(0.1);
      const gridX = smoothstep(0.06, 0.0, abs(fract(uv.add(0.47).div(0.94).mul(n).x.add(0.5)).sub(0.5)));
      const gridY = smoothstep(0.06, 0.0, abs(fract(uv.add(0.47).div(0.94).mul(n).y.add(0.5)).sub(0.5)));
      const tone = float(0.8).add(light.mul(0.35)).sub(dark.mul(0.42)).sub(dither).add(shine.mul(0.5));
      const albedo = mix(base.mul(tone), vec3(1, 1, 1), shine.mul(0.35)).mul(float(1).sub(max(gridX, gridY).mul(0.12)));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(float(0.7)) };
    }
    case 'carbon': {
      // Carbon fibre: a two-by-two twill weave under a coloured clear coat, each tow catching the
      // light along its own direction, with a fine pinstripe in the piece colour inside the edge.
      const uv = faceUV(p);
      const d = borderDistance(p);
      const g = uv.mul(15);
      const cx = floor(g.x);
      const cy = floor(g.y);
      const over = step(mod(cx.add(cy), 4), 1.5);
      const f = fract(g);
      const warp = sin(f.x.mul(Math.PI)).mul(0.5).add(0.5);
      const weft = sin(f.y.mul(Math.PI)).mul(0.5).add(0.5);
      const tow = mix(weft, warp, over);
      const strand = sin(mix(g.x, g.y, over).mul(34)).mul(0.5).add(0.5);
      const weave = float(0.25).add(tow.mul(0.6)).add(strand.mul(0.08));
      const stripe = smoothstep(0.016, 0.006, abs(d.sub(0.06)));
      const albedo = mix(vec3(0.02, 0.022, 0.026).add(base.mul(0.5)).mul(weave), base, stripe.mul(0.9));
      const emissive = base.mul(stripe.mul(float(0.22).add(music.mul(0.12))));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.12), float(0.3), tow)) };
    }
    case 'stained': {
      // Stained glass: panes of slightly different tints leaded together, lit from behind, with
      // the small bubbles and ripples of hand-made glass.
      const cells = mx_worley_noise_vec2(q.mul(4.2));
      const lead = smoothstep(0.07, 0.03, cells.y.sub(cells.x));
      const pane = mx_cell_noise_float(floor(q.mul(4.2).add(mx_noise_float(q.mul(4.2)).mul(0.3))));
      const ripple = mx_noise_float(q.mul(18)).mul(0.5).add(0.5);
      const frame = smoothstep(0.035, 0.015, borderDistance(p));
      const tint = mix(base, vec3(dot(base, vec3(0.4, 0.2, 0.4)), dot(base, vec3(0.3, 0.5, 0.2)), dot(base, vec3(0.2, 0.3, 0.6))), pane.mul(0.3));
      const glass = tint.mul(mix(float(0.5), float(0.95), pane)).mul(float(0.9).add(ripple.mul(0.14)));
      const dark = max(lead, frame);
      const albedo = mix(glass, vec3(0.03, 0.03, 0.035), dark.mul(0.92));
      const emissive = tint.mul(ndv.pow(1.8).mul(mix(float(0.1), float(0.2), pane)).mul(dark.oneMinus()).mul(float(1).add(music.mul(0.3))));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.1), float(0.5), dark)) };
    }
    case 'opal': {
      // Opal: a milky stone in the piece colour with patches of fire that change hue as the view
      // turns, brighter in some patches than others.
      const patch = mx_worley_noise_vec2(q.mul(3.4));
      const id = mx_cell_noise_float(floor(q.mul(3.4)));
      const fire = smoothstep(0.55, 0.15, patch.x).mul(smoothstep(0.35, 0.8, id));
      const tau = Math.PI * 2;
      const hue = ndv.mul(1.6).add(id.mul(3)).add(mx_noise_float(q.mul(2)).mul(0.4));
      const rainbow = vec3(cos(hue.mul(tau)), cos(hue.mul(tau).sub(2.094)), cos(hue.mul(tau).sub(4.189))).mul(0.5).add(0.5);
      const milk = mix(base, vec3(0.88, 0.9, 0.94), 0.1).mul(float(0.7).add(mx_fractal_noise_float(q.mul(2.2), 3, 2, 0.5).mul(0.14)));
      const lit = mix(base, rainbow.mul(dot(base, LUMA).add(0.35)), 0.32);
      const albedo = mix(milk, lit, fire.mul(0.55));
      const emissive = lit.mul(fire.mul(ndv.pow(1.5)).mul(0.14)).add(base.mul(ndv.pow(2.5).mul(0.05)));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.16), float(0.06), fire)) };
    }
    case 'mosaic': {
      // Mosaic: small glazed tiles set in pale grout, no two quite the same shade, some set a little askew.
      const uv = faceUV(p);
      const n = 5;
      const g = uv.add(0.47).div(0.94).mul(n);
      const cellId = floor(g);
      const h = fract(sin(dot(vec3(cellId.x, cellId.y, seed.x.mul(3).add(seed.y.mul(5)).add(seed.z.mul(7))), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      const f = fract(g).sub(0.5).add(vec2(h.sub(0.5), fract(h.mul(7.3)).sub(0.5)).mul(0.05));
      const tile = smoothstep(0.46, 0.4, max(abs(f.x), abs(f.y)));
      const dome = float(1).sub(length(f).mul(0.5));
      const glaze = mx_noise_float(q.mul(22)).mul(0.5).add(0.5);
      const shade = mix(float(0.62), float(1.08), h).mul(dome).mul(float(0.94).add(glaze.mul(0.1)));
      const grout = vec3(0.5, 0.48, 0.44).mul(0.42).add(base.mul(0.05));
      const albedo = mix(grout, base.mul(shade), tile);
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(mix(float(0.85), float(0.14).add(glaze.mul(0.08)), tile)) };
    }
    case 'ink': {
      // Ink on paper: warm handmade paper with one loaded brush stroke of the piece colour swept
      // across each face, dry and streaked where the brush ran out, and a small vermilion seal.
      const uv = faceUV(p);
      const fibres = mx_noise_float(q.mul(vec3(34, 9, 34))).mul(0.5).add(0.5);
      const bend = mx_noise_float(vec3(uv.x.mul(2.2), seed.x.mul(3.3), seed.y.mul(1.7))).mul(0.12);
      const across = uv.y.sub(uv.x.mul(0.22)).sub(bend);
      const width = float(0.33).sub(uv.x.mul(0.12));
      const bristle = mx_noise_float(vec3(uv.x.mul(3), across.mul(70), seed.z.mul(2.1))).mul(0.5).add(0.5);
      const run = smoothstep(-0.44, -0.3, uv.x).mul(smoothstep(0.46, 0.2, uv.x.add(bristle.mul(0.18))));
      const stroke = smoothstep(width, width.sub(0.05), abs(across)).mul(run).mul(mix(float(1), bristle, smoothstep(-0.1, 0.4, uv.x).mul(0.85)));
      const sealD = max(abs(uv.x.sub(0.3)), abs(uv.y.add(0.3)));
      const seal = smoothstep(0.075, 0.062, sealD).mul(smoothstep(0.03, 0.042, sealD).mul(0.6).add(0.4));
      const paper = mix(vec3(0.86, 0.82, 0.72), base, 0.3).mul(float(0.82).add(fibres.mul(0.1))).mul(mix(float(1), float(0.86), edge));
      const inked = mix(paper, base.mul(0.7), clamp(stroke, 0, 1).mul(0.95));
      const albedo = mix(inked, vec3(0.72, 0.13, 0.08), seal.mul(0.85));
      return { albedo: cast<V3>(albedo), emissive: zero, roughness: cast<F>(float(0.9)) };
    }
    case 'chrome': {
      // Liquid chrome: a mirror tinted by the piece colour whose reflections bend into slow bands
      // across the faces, as if the metal were still moving.
      const flow = mx_noise_float(q.mul(1.4).add(vec3(0, time.mul(0.05), 0)));
      const bands = sin(p.y.mul(9).add(flow.mul(5)).add(ndv.mul(6)).add(seed.x.mul(1.3))).mul(0.5).add(0.5);
      const sharp = smoothstep(0.35, 0.65, bands);
      const tint = mix(vec3(dot(base, LUMA)), base, 0.85);
      const albedo = mix(tint.mul(0.5), tint.mul(1.1).add(0.14), sharp);
      const emissive = tint.mul(sharp.mul(0.1).add(0.05));
      return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.14), float(0.04), sharp)) };
    }
    default:
      return { albedo: base, emissive: zero, roughness: null };
  }
}
