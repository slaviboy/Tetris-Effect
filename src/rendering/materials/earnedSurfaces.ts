import { abs, clamp, cos, dot, exp, float, floor, fract, fwidth, length, max, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_vec2, normalize, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { HALF, LUMA, borderDistance, cast, faceUV, fineLine, hash, heated, type F, type SurfaceInputs, type SurfaceOutputs, type V2, type V3 } from './surfaceKit';

/**
 * The surfaces of the block designs a player earns. All of them hold the light of a landing, each
 * in its own way: in the gold of a mended bowl, in the windows of a little house.
 */

/** The size of a pixel on the block. */
const footprint = (uv: V2): F => cast<F>(max(max(fwidth(uv.x), fwidth(uv.y)), float(1e-4)));
/** What a block holds of light: up to full, and past it at the top of a landing's swell. */
const light = (lit: F): { held: F; over: F } => ({ held: cast<F>(lit.clamp(0, 1)), over: cast<F>(lit.sub(1).clamp(0, 1)) });

/**
 * Polished along the rim, satin on the flat of the face: a glint belongs on the bevel, and a face
 * that mirrored the lights around it would turn white instead of showing what is in the glass.
 */
const satin = (d: F): Pick<SurfaceOutputs, 'clearcoat' | 'specular'> => {
  const face = smoothstep(0.03, 0.15, d);
  return { clearcoat: cast<F>(mix(float(1), float(0.08), face)), specular: cast<F>(mix(float(1), float(0.2), face)) };
};

/** Mended pottery: a deep, glossy glaze in the piece colour, broken once and put together again with gold. */
function kintsugi({ p, cell, base, ndv, lit }: SurfaceInputs): SurfaceOutputs {
  const q = p.add(cell.mul(7.31));
  const uv = faceUV(p);
  const { held, over } = light(lit);
  // The shards are cells whose borders wander, so that a crack looks broken and not cut.
  const bend = vec3(mx_noise_float(q.mul(2.3)), mx_noise_float(q.mul(2.3).add(17.3)), mx_noise_float(q.mul(2.3).add(41.7))).mul(0.24);
  const shard = mx_worley_noise_vec2(q.mul(1.5).add(bend));
  const gap = shard.y.sub(shard.x);
  const seam = smoothstep(0.085, 0.055, gap);
  const crest = smoothstep(0.06, 0.01, gap);
  const lip = smoothstep(0.17, 0.08, gap).mul(seam.oneMinus());
  // The glaze pools darker here and there, with specks of iron in it.
  const pool = mx_fractal_noise_float(q.mul(1.7), 3, 2, 0.5).mul(0.5).add(0.5);
  const specks = smoothstep(0.5, 0.62, mx_noise_float(q.mul(19)));
  const lift = uv.y.mul(0.9).add(0.55).clamp(0, 1);
  const glaze = base.mul(mix(float(0.2), float(0.5), lift)).mul(pool.mul(0.4).add(0.75)).mul(float(1).sub(lip.mul(0.4))).mul(float(1).sub(specks.mul(0.45)));
  const gold = vec3(1, 0.66, 0.22);
  const albedo = mix(glaze, gold.mul(mix(float(0.5), float(0.95), crest)), seam);
  const emissive = gold
    .mul(seam.mul(crest.mul(0.55).add(0.45)).mul(held.mul(0.95).add(over.mul(0.8)).add(0.2)))
    .add(heated(base).mul(seam.oneMinus()).mul(held.mul(0.3).add(over.mul(0.35)).add(ndv.pow(2).mul(0.05))));
  const face = smoothstep(0.03, 0.17, borderDistance(p));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(mix(float(0.1), float(0.3), face), float(0.34), seam)), clearcoat: cast<F>(mix(float(1), float(0.4), face)), specular: cast<F>(mix(float(1), float(0.5), face)) };
}

/** Folded steel: the layers of the smith show as flowing lines, and a landing heats them. */
function damascus({ p, cell, base, edge, lit }: SurfaceInputs): SurfaceOutputs {
  const q = p.add(cell.mul(3.7));
  const { held, over } = light(lit);
  const swirl = mx_noise_float(q.mul(1.45)).mul(1.5).add(mx_noise_float(q.mul(3.3).add(9.1)).mul(0.4));
  const layer = swirl.mul(4.4).add(p.y.mul(2.4)).add(p.x.mul(0.8));
  const soft = clamp(fwidth(layer).mul(1.4), 0.14, 0.5);
  const steel = smoothstep(float(0.5).sub(soft), float(0.5).add(soft), abs(fract(layer).sub(0.5)).mul(2));
  // The soft layers keep the colour, the hard ones are bright.
  const bright = mix(vec3(0.62, 0.65, 0.7), base, 0.5);
  const etched = mix(base.mul(0.17).add(0.006), bright, steel);
  const albedo = mix(etched, bright, edge.mul(0.75));
  const emissive = heated(base).mul(steel.mul(held.mul(0.62).add(over.mul(0.7)))).add(base.mul(held.mul(0.12).add(0.03).add(steel.mul(0.05)).add(edge.mul(0.08))));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(mix(float(0.46), float(0.2), steel), float(0.14), edge)) };
}

/** Knitted wool: seven stitches by seven, with a diamond whose points meet those of the next blocks. */
function knit({ p, cell, base, ndv, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const { held, over } = light(lit);
  const n = 7;
  const gx = uv.x.div(2 * HALF).add(0.5).mul(n);
  const col = floor(gx).clamp(0, n - 1);
  const side = abs(gx.sub(col).sub(0.5));
  // The two halves of a stitch lean apart like a V.
  const gy = uv.y.div(2 * HALF).add(0.5).mul(n).sub(side.mul(0.95)).add(0.24);
  const row = floor(gy);
  const along = gy.sub(row).sub(0.5);
  const across = side.sub(0.25);
  const r = length(vec2(across.mul(3.5), along.mul(1.5)));
  const plump = smoothstep(1.02, 0.12, r);
  const strands = sin(across.mul(46).add(along.mul(15))).mul(0.5).add(0.5);
  const fuzz = mx_noise_float(p.add(cell.mul(7.31)).mul(46)).mul(0.5).add(0.5);
  const c = abs(col.sub(3));
  const w = abs(row.sub(3));
  const same = (a: F, b: F | number): F => cast<F>(step(abs(a.sub(b)), 0.5));
  const ring = c.add(w);
  const pattern = max(step(1.5, ring).mul(step(ring, 3.5)), same(cast<F>(ring), 0));
  const pale = mix(base, vec3(1, 0.95, 0.88), 0.74);
  const wool = mix(base.mul(0.72), pale, pattern);
  const albedo = wool.mul(mix(float(0.16), float(1), plump)).mul(strands.mul(0.2).add(0.82)).mul(fuzz.mul(0.24).add(0.86));
  // Light comes through the wool as from a lamp under a cloth.
  const emissive = mix(heated(base), pale, pattern)
    .mul(held.mul(0.4).add(over.mul(0.45)).mul(mix(float(0.6), float(1), plump)))
    .add(wool.mul(plump.mul(0.09)))
    .add(base.mul(ndv.oneMinus().pow(2).mul(0.16)));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.95)), specular: cast<F>(float(0.12)) };
}

/** Level meters: four columns of small lamps that dance with the music, all of them lit in a piece that lands. */
function meter({ p, cell, base, time, music, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const d = borderDistance(p);
  const px = footprint(uv);
  const { held, over } = light(lit);
  const g = vec2(uv.x.div(0.7).add(0.5).mul(4), uv.y.div(0.72).add(0.5).mul(6));
  const inside = step(0, g.x).mul(step(g.x, 4)).mul(step(0, g.y)).mul(step(g.y, 6));
  const col = floor(g.x);
  const seg = floor(g.y);
  const f = abs(fract(g).sub(0.5));
  const lamp = smoothstep(0.45, 0.33, f.x).mul(smoothstep(0.42, 0.24, f.y)).mul(inside);
  const h = hash(cast<V3>(vec3(col, cell.x, cell.y)));
  const swing = abs(sin(time.mul(h.mul(1.9).add(1)).add(h.mul(6.283))));
  const level = mix(swing.mul(music.mul(0.85).add(0.24)).add(0.12), float(1), held);
  const on = smoothstep(-0.35, 0.35, level.mul(6).sub(seg).sub(0.5));
  const high = seg.div(5);
  const hot = heated(base);
  const colour = mix(mix(base, hot, high), vec3(1, 1, 1), smoothstep(0.75, 1, high).mul(0.3));
  const rim = fineLine(cast<F>(abs(d.sub(0.05))), 0.01, px);
  const albedo = base.mul(0.05).add(0.005).add(base.mul(lamp.mul(0.06)));
  const emissive = colour.mul(lamp.mul(on.mul(over.mul(0.7).add(0.82)).add(0.05))).add(base.mul(rim.mul(0.6).add(held.mul(0.06))));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.3)), ...satin(d) };
}

/** A small world: a giant with bands of cloud, or one with a sea, land and ice at its poles. It turns, and the air is lit at its edge. */
function planet({ p, cell, base, ndv, time, lit }: SurfaceInputs): SurfaceOutputs {
  const { held, over } = light(lit);
  const n = normalize(p);
  const h1 = hash(cell);
  const h2 = hash(cast<V3>(cell.add(vec3(3.1, 7.7, 1.3))));
  // Its axis leans, and it turns: each planet as it likes.
  const lean = h1.mul(1).sub(0.5);
  const tilted = vec3(n.x.mul(cos(lean)).sub(n.y.mul(sin(lean))), n.x.mul(sin(lean)).add(n.y.mul(cos(lean))), n.z);
  const turn = time.mul(h2.mul(0.08).add(0.06)).add(h1.mul(6.283));
  const globe = vec3(tilted.x.mul(cos(turn)).add(tilted.z.mul(sin(turn))), tilted.y, tilted.z.mul(cos(turn)).sub(tilted.x.mul(sin(turn))));
  const place = globe.add(cell.mul(5.1));
  const pale = mix(base, vec3(1, 0.98, 0.94), 0.5);
  const deep = base.mul(0.42);
  // The giant: soft bands, drawn out along the way it turns, and one storm in them.
  const weather = mx_fractal_noise_float(place.mul(vec3(1.4, 3.6, 1.4)), 3, 2, 0.5);
  const height = globe.y.add(weather.mul(0.1));
  const band = sin(height.mul(h2.mul(5).add(8)).add(h1.mul(6))).mul(0.5).add(0.5);
  const thin = sin(height.mul(31).add(h2.mul(9))).mul(0.5).add(0.5);
  const eye = vec3(sin(h2.mul(6.283)).mul(0.9), h1.mul(0.7).sub(0.35), cos(h2.mul(6.283)).mul(0.9));
  const storm = smoothstep(0.3, 0.2, length(globe.sub(eye).mul(vec3(1, 2.1, 1))));
  const giant = mix(mix(mix(deep, base, band), pale, smoothstep(0.55, 1, band).mul(0.75)).mul(thin.mul(0.16).add(0.88)), mix(pale, base, 0.25), storm);
  // The other: land out of the sea, clouds above both.
  const ground = mx_fractal_noise_float(place.mul(1.15), 4, 2.1, 0.5);
  const land = smoothstep(0.0, 0.05, ground);
  const ice = smoothstep(0.78, 0.86, abs(globe.y).add(ground.mul(0.14)));
  const clouds = smoothstep(0.1, 0.6, mx_fractal_noise_float(place.mul(vec3(1.6, 3.4, 1.6)).add(vec3(time.mul(0.03), 0, 7)), 3, 2, 0.5));
  const soil = mix(heated(base), pale, 0.45).mul(ground.mul(0.9).add(0.62));
  const shore = mix(mix(base.mul(0.55), soil, land), vec3(0.93, 0.96, 1), max(ice, clouds.mul(0.5)));
  const skin = mix(giant, shore, step(0.55, h2));
  const day = smoothstep(-0.32, 0.6, dot(n, normalize(vec3(-0.5, 0.6, 0.62))));
  const albedo = skin.mul(mix(float(0.05), float(0.95), day));
  const air = ndv.oneMinus().pow(2.2);
  const emissive = heated(base)
    .mul(air.mul(day.mul(0.9).add(0.12)).add(air.mul(held.mul(0.5))))
    .add(skin.mul(day.mul(0.26).add(held.mul(0.5)).add(over.mul(0.6))));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.8)), specular: cast<F>(float(0.1)) };
}

/** A lava lamp the size of the well: slow drops of light rise from block to block, meet and part. */
function lava({ p, at, base, time, music, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const d = borderDistance(p);
  const px = footprint(uv);
  const { held, over } = light(lit);
  const large = mx_noise_float(vec3(at.x.mul(0.62), at.y.mul(0.5).sub(time.mul(0.11)), time.mul(0.05)));
  const small = mx_noise_float(vec3(at.x.mul(1.45).add(3.7), at.y.mul(1.2).sub(time.mul(0.2)), time.mul(0.07).add(5.3)));
  const field = large.add(small.mul(0.5)).add(music.mul(0.05));
  const drop = smoothstep(0.08, 0.16, field);
  const heart = smoothstep(0.14, 0.62, field);
  const hot = heated(base);
  const wax = mix(base.mul(0.85), hot, heart).mul(heart.mul(0.5).add(0.5));
  const rim = fineLine(cast<F>(abs(d.sub(0.05))), 0.01, px);
  const liquid = base.mul(uv.y.add(0.5).mul(0.05).add(0.035));
  const rest = mix(liquid, wax, drop);
  const full = hot.mul(uv.y.mul(0.25).add(0.75)).add(hot.mul(heart.mul(0.25)));
  const emissive = mix(rest, full, held.mul(0.85)).add(mix(hot, vec3(1, 1, 1), 0.35).mul(over.mul(0.5))).add(hot.mul(rim.mul(0.5)));
  return { albedo: cast<V3>(base.mul(0.06)), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.3)), ...satin(d) };
}

/** Little houses at night: in a piece that lands every lamp is on, and then one after the other goes out. */
function houses({ p, cell, base, time, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const px = footprint(uv);
  const { held, over } = light(lit);
  const g = uv.div(2 * HALF).add(0.5).mul(3);
  const id = floor(g);
  const f = fract(g).sub(0.5);
  const h1 = hash(cast<V3>(vec3(id.x.add(cell.x.mul(3)), id.y.add(cell.y.mul(3)), cell.z)));
  const h2 = hash(cast<V3>(vec3(id.y.add(cell.y.mul(5)), id.x.add(cell.x.mul(7)), cell.z.add(2.3))));
  const box = (x: F, y: F, w: number, h: number): F => cast<F>(smoothstep(px.mul(1.6), 0, abs(x).sub(w)).mul(smoothstep(px.mul(1.6), 0, abs(y).sub(h))));
  const window = box(cast<F>(f.x), cast<F>(f.y.sub(0.02)), 0.215, 0.285);
  const frame = box(cast<F>(f.x), cast<F>(f.y.sub(0.02)), 0.265, 0.335).mul(window.oneMinus());
  const bars = max(fineLine(cast<F>(abs(f.x)), 0.018, cast<F>(px.mul(3))), fineLine(cast<F>(abs(f.y.sub(0.1))), 0.018, cast<F>(px.mul(3))));
  const sill = box(cast<F>(f.x), cast<F>(f.y.add(0.355)), 0.29, 0.03);
  // At rest there is a lamp on here and there, and now and then in another room.
  const evening = step(hash(cast<V3>(vec3(h1, floor(time.mul(0.06).add(h2.mul(9))), h2))), 0.26);
  const on = max(evening, smoothstep(0, 0.12, held.mul(1.3).sub(h1.mul(0.92)).sub(0.12)));
  const lamp = mix(vec3(1, 0.58, 0.17), heated(base), 0.14);
  const room = f.y.mul(0.7).add(0.9).mul(h2.mul(0.35).add(0.75));
  // Brickwork, softer the smaller it is drawn.
  const by = uv.y.mul(15);
  const bx = uv.x.mul(7).add(fract(floor(by).mul(0.5)));
  const mortar = max(smoothstep(0.38, 0.48, abs(fract(by).sub(0.5))), smoothstep(0.44, 0.49, abs(fract(bx).sub(0.5)))).mul(smoothstep(0.03, 0.012, px));
  const brick = hash(cast<V3>(vec3(floor(bx), floor(by), cell.x.add(cell.y.mul(13)))));
  const wall = base.mul(brick.mul(0.16).add(0.32)).mul(float(1).sub(mortar.mul(0.4)));
  const wood = mix(base, vec3(0.95, 0.92, 0.86), 0.5).mul(0.62);
  const pane = window.mul(bars.oneMinus());
  const albedo = mix(mix(wall, wood, max(max(frame, sill), window.mul(bars))), vec3(0.012, 0.016, 0.03), pane);
  const emissive = lamp
    .mul(pane.mul(on).mul(room).mul(over.mul(0.7).add(1.15)))
    .add(wall.mul(held.mul(0.35).add(0.1)))
    .add(vec3(0.05, 0.07, 0.12).mul(pane.mul(on.oneMinus()).mul(uv.y.add(0.6))));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(float(0.85), float(0.3), pane)), clearcoat: cast<F>(pane.mul(0.15)), specular: cast<F>(mix(float(0.2), float(0.3), pane)) };
}

/** A piece of the night sky: five stars and the lines that make a sign of them. */
function stars({ p, cell, base, time, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const d = borderDistance(p);
  const px = footprint(uv);
  const { held, over } = light(lit);
  const at = [0, 1, 2, 3, 4].map((k) => {
    const a = hash(cast<V3>(cell.add(vec3(k * 1.7, 0, k))));
    const b = hash(cast<V3>(cell.add(vec3(0, k * 2.3 + 5, k * 0.7))));
    return { x: a, y: b, at: cast<V2>(vec2(a.sub(0.5).mul(0.1).add((k - 2) * 0.155), b.sub(0.5).mul(0.52))) };
  });
  let lines: F = cast<F>(float(0));
  for (let k = 0; k < 4; k++) {
    const from = uv.sub(at[k]!.at);
    const way = at[k + 1]!.at.sub(at[k]!.at);
    const along = clamp(dot(from, way).div(dot(way, way)), 0, 1);
    // A line stops a little before its stars.
    const open = smoothstep(0.03, 0.055, length(from)).mul(smoothstep(0.03, 0.055, length(uv.sub(at[k + 1]!.at))));
    lines = cast<F>(max(lines, fineLine(cast<F>(length(from.sub(way.mul(along)))), 0.0055, px).mul(open)));
  }
  let shine: F = cast<F>(float(0));
  for (const s of at) {
    const r = length(uv.sub(s.at));
    const size = s.x.mul(0.5).add(0.75);
    const twinkle = sin(time.mul(s.y.mul(2).add(1.2)).add(s.x.mul(20))).mul(0.18).add(0.82);
    shine = cast<F>(shine.add(exp(r.mul(r).mul(-1 / 0.0006).div(size.mul(size))).add(exp(r.mul(r).mul(-1 / 0.0045).div(size)).mul(0.24)).mul(twinkle)));
  }
  // Dust behind them, and a band of the milky way across.
  const grid = uv.mul(17);
  const speck = hash(cast<V3>(vec3(floor(grid.x).add(cell.x.mul(17)), floor(grid.y).add(cell.y.mul(17)), 4.2)));
  const dust = smoothstep(0.3, 0.1, length(fract(grid).sub(0.5))).mul(step(0.9, speck)).mul(speck.sub(0.9).mul(7)).mul(smoothstep(0.045, 0.02, px));
  const haze = mx_fractal_noise_float(p.add(cell.mul(2.1)).mul(2.1), 3, 2, 0.55).mul(0.5).add(0.5);
  const hot = heated(base);
  const rim = fineLine(cast<F>(abs(d.sub(0.05))), 0.01, px);
  const albedo = base.mul(haze.mul(0.05).add(0.015)).add(vec3(0.004, 0.005, 0.012));
  const emissive = base
    .mul(haze.mul(haze).mul(0.1).add(held.mul(0.24)).add(over.mul(0.25)))
    .add(hot.mul(lines.mul(held.mul(0.8).add(over.mul(0.5)).add(0.3))))
    .add(mix(hot, vec3(1, 1, 1), 0.6).mul(clamp(shine, 0, 1.4).mul(held.mul(0.5).add(over.mul(0.5)).add(0.85)).add(dust.mul(0.5))))
    .add(hot.mul(rim.mul(0.5)));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(float(0.3)), ...satin(d) };
}

/** A gold bar: a raised, brushed face with the marks of its mint, soft and hot as it falls and set where it lands. */
function bullion({ p, cell, base, ndv, edge, lit }: SurfaceInputs): SurfaceOutputs {
  const uv = faceUV(p);
  const d = borderDistance(p);
  const px = footprint(uv);
  const { held, over } = light(lit);
  const h = hash(cell);
  // The slope between the rim and the face; it is lit from above, dark on the side below.
  const slope = smoothstep(0.075, 0.1, d).mul(smoothstep(0.155, 0.13, d));
  const top = clamp(uv.y.div(max(max(abs(uv.x), abs(uv.y)), 0.001)), -1, 1);
  const brushed = mx_noise_float(vec3(uv.x.mul(3), uv.y.mul(90), h.mul(31))).mul(0.5).add(0.5);
  // The marks: a round stamp with a star in it, and three short strokes for the fineness.
  const stampAt = uv.sub(vec2(-0.1, 0.09));
  const r = length(stampAt);
  const ring = fineLine(cast<F>(abs(r.sub(0.1))), 0.012, px);
  const around = stampAt.div(max(r, 0.001));
  // Five points: the cosine of five times the angle, without asking for the angle itself.
  const c1 = around.y;
  const c5 = c1.pow(5).mul(16).sub(c1.pow(3).mul(20)).add(c1.mul(5));
  const point = smoothstep(px.mul(1.5), 0, r.sub(c5.mul(0.022).add(0.043)));
  const stroke = (x: number): F => cast<F>(smoothstep(px.mul(1.5), 0, abs(uv.x.sub(x)).sub(0.017)).mul(smoothstep(px.mul(1.5), 0, abs(uv.y.add(0.17)).sub(0.05))));
  const line = smoothstep(px.mul(1.5), 0, abs(uv.x.add(0.12)).sub(0.085)).mul(smoothstep(px.mul(1.5), 0, abs(uv.y.add(0.17)).sub(0.014)));
  const marks = clamp(max(max(max(ring, point), line), max(max(stroke(0.05), stroke(0.115)), stroke(0.18))), 0, 1);
  // Every alloy has gold in it.
  const alloy = mix(base, vec3(1, 0.68, 0.22).mul(dot(base, LUMA).mul(1.2).add(0.1)), 0.32);
  const metal = alloy.mul(brushed.mul(0.22).add(1));
  const albedo = mix(mix(metal, alloy.mul(top.mul(0.4).add(0.85)), slope), alloy.mul(0.4), marks.mul(0.85)).mul(mix(float(1), float(1.12), edge));
  const hot = heated(cast<V3>(alloy));
  const emissive = alloy
    .mul(ndv.pow(2).mul(0.16).add(brushed.mul(0.05)).add(0.15).add(slope.mul(top.mul(0.5).add(0.5)).mul(0.24)).add(edge.mul(0.14)))
    .add(hot.mul(held.mul(0.42).add(over.mul(0.6))).mul(marks.mul(0.6).add(1)));
  return { albedo: cast<V3>(albedo), emissive: cast<V3>(emissive), roughness: cast<F>(mix(mix(float(0.3), float(0.18), edge), float(0.5), marks).add(brushed.mul(0.08))) };
}

export const EARNED_SURFACES = { kintsugi, damascus, knit, meter, planet, lava, houses, stars, bullion } as const satisfies Record<string, (i: SurfaceInputs) => SurfaceOutputs>;
export type EarnedSurface = keyof typeof EARNED_SURFACES;
