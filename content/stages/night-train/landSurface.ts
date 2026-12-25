import { DoubleSide, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, cameraPosition, cos, dot, exp, float, fract, fwidth, max, mix, normalize, positionGeometry, pow, screenCoordinate, sin, smoothstep, sqrt, step, varying, vec3, vec4 } from 'three/tsl';
import { environmentUniforms, frameUniforms, noBloom } from '@prismfall/sdk';
import { throughAir } from './bodies';
import { GORGE, ICE, LEDGE, PERIOD, PIXEL, RIVER, VIEW, farTrack, onDam, rowsAt, shares, swellAt } from './country';
import { glade, landGrid, onSnow } from './landMesh';
import { hash2 } from './maths';
import { as, asMeant, asShown, groundNode, heightNode, mapReader, node, paint, real, regionNode, type F, type Line, type V3 } from './shared';

/**
 * The country as a surface, for whoever has things drawn as 3D models: the same hills, fields, lake
 * and sea as the land of dots (`land.ts`), in snow that the moon shines on. What the rows of dots
 * tell there is told here by the snow itself: the furrows of a field show through it and turn past
 * like spokes, the ice has its drifts and cracks, the rock its ledges and frozen falls.
 */
export interface SurfaceLook {
  readonly haze: number;
  readonly hazeLight: number;
  readonly sheen: readonly [number, number];
  readonly calm: number;
  readonly wave: number;
  readonly windowColor: string;
  readonly windowLight: number;
  readonly windowGap: number;
  /** Light of the snow, how deep its drifts are, and how much of the furrows shows through it. */
  readonly snow: number;
  readonly drifts: number;
  readonly furrows: number;
}

/** Plots along the gorge's wall, each of which may have a frozen fall: as in the land of dots. */
const FALLS = 64;

export function countrySurface(line: Line, p: SurfaceLook, presence: F, columns: number, rows: number): { mesh: Mesh; dispose(): void } {
  const { u } = line;
  const g = positionGeometry as unknown as V3;
  const width = g.z;
  const time = as<F>(frameUniforms.time);

  // ---- The corners of the grid: where the ground is, and how it slopes there.
  const x0 = as<F>(g.x.mul(width).sub(u.along.mod(width)));
  const a0 = as<F>(g.y);
  const d0 = as<F>(a0.add(VIEW));
  const s0 = as<F>(x0.add(u.along));
  const region0 = regionNode(line, x0, d0);
  const e = as<F>(d0.mul(0.005).add(0.9));
  const h0 = heightNode(line, s0, a0, region0);
  const open0 = as<F>(node(shares(real(region0))[5]!).mul(smoothstep(6, 34, a0)).mul(float(1).sub(node(onDam(real(a0))))));
  const y0 = as<F>(h0.add(node(swellAt(real(s0), real(a0), real(time)).dy).mul(open0).mul(smoothstep(620, 190, d0))));
  const corner = as<V3>(vec3(x0, y0, a0.negate()));
  const slopes = varying(vec3(heightNode(line, as<F>(s0.add(e)), a0, region0).sub(h0).div(e), heightNode(line, s0, as<F>(a0.add(e)), region0).sub(h0).div(e), h0)) as unknown as V3;
  const at = varying(corner) as unknown as V3;
  const place = varying(vec3(s0, region0, open0)) as unknown as V3;

  // ---- Between them.
  const s = as<F>(place.x);
  const a = as<F>(at.z.negate());
  const d = as<F>(a.add(VIEW));
  const w = shares(real(as<F>(place.y))).map((r) => node(r));
  const open = as<F>(place.z);
  const h = as<F>(slopes.z);
  const tile = mapReader(line);
  const eye = normalize(cameraPosition.sub(at));

  // The wind's work on the snow: long drifts, and close by the small ones it is combed into.
  const long = tile(real(as<F>(s.mul(3))), real(as<F>(a.mul(3))));
  const drift = node(long.drift);
  const fine = exp(d.sub(VIEW).mul(-0.022));
  const step1 = 0.7;
  const step2 = 0.2;
  const sample = (k: number, along: number, ds0: number, da0: number) => tile(real(as<F>(s.add(ds0).mul(k * along))), real(as<F>(a.add(da0).mul(k))));
  const close = [sample(9, 0.55, 0, 0), sample(9, 0.55, step1, 0), sample(9, 0.55, 0, step2)] as const;
  const wider = [long, sample(3, 1, 1.2, 0), sample(3, 1, 0, 1.2)] as const;
  const [c0, c1, c2] = [node(close[0].drift), node(close[1].drift), node(close[2].drift)];
  const [l1, l2] = [node(wider[1].drift), node(wider[2].drift)];
  const combed = (one: F, other: F, run: number, high: number): F => as<F>(other.sub(one).div(run).mul(high));
  const longer = exp(d.sub(VIEW).mul(-0.006));
  const snowy = float(1).sub(open);
  // Mountains are cut finer than their grid: spurs and gullies out of the same relief at a third and a ninth of its size.
  const high = smoothstep(-6, 16, h).mul(w[1]!.add(w[2]!).add(w[3]!)).mul(smoothstep(60, 150, a));
  const cut = (of: readonly { readonly ridge: unknown }[], i: 1 | 2, run: number, deep: number): F => as<F>(as<F>(of[i]!.ridge).sub(as<F>(of[0]!.ridge)).div(run).mul(deep));
  const ds = combed(c0, c1, step1, 0.38).mul(fine).add(combed(drift, l1, 1.2, 0.5).mul(longer)).mul(p.drifts).mul(snowy).add(cut(wider, 1, 1.2, 34).add(cut(close, 1, step1, 5)).mul(high));
  const da = combed(c0, c2, step2, 0.14).mul(fine).add(combed(drift, l2, 1.2, 0.5).mul(longer)).mul(p.drifts).mul(snowy).add(cut(wider, 2, 1.2, 34).add(cut(close, 2, step2, 2.4)).mul(high));

  // Furrows under the snow, in the fields and on the valley's floor; each field has its own direction, some lie smooth.
  const field = rowsAt(real(s), real(a), real(as<F>(place.y.add(0.5).floor())), 0.5);
  const [cs, ca] = [node(field.across[0]), node(field.across[1])];
  const own = node(field.own);
  const gap = own.mul(1.1).add(2.1);
  const turn = as<F>(s.sub(node(field.origin)).mul(cs).add(a.mul(ca)).div(gap));
  const wave = turn.mul(Math.PI * 2);
  // Seen from here a furrow is this many pixels wide; where they would run together the field is one tone.
  const deep = ca.mul(d).div(13.3);
  const pixels = gap.mul(PIXEL).div(d.mul(sqrt(cs.mul(cs).add(deep.mul(deep)))));
  const level = smoothstep(0.34, 0.1, sqrt(slopes.x.mul(slopes.x).add(slopes.y.mul(slopes.y))));
  const ploughed = as<F>(w[0]!.add(w[1]!.mul(0.7)).mul(level).mul(smoothstep(3, 11, pixels)).mul(smoothstep(0.3, 0.42, fract(own.mul(13)))).mul(smoothstep(0.55, -0.15, drift.add(node(tile(real(s), real(a)).hills).mul(0.7)))).mul(smoothstep(-2, 6, a)).mul(p.furrows));
  const ridge = cos(wave);
  const furrow = sin(wave).mul(-0.17).mul(ploughed);

  // The sea's own surface: long swells and small ripples.
  const swell = swellAt(real(s), real(a), real(time));
  const ripple = (k: number, run: number, to: number): F => node(tile(real(as<F>(s.mul(k).add(time.mul(run)))), real(as<F>(a.mul(k * 2.2).add(time.mul(to))))).drift);
  const chop = exp(d.mul(-0.008)).mul(0.1);
  const seaS = node(swell.hs).add(ripple(7, 2.1, 0.8).mul(chop));
  const seaA = node(swell.ha).add(ripple(5, -1.3, 1.9).mul(chop));

  const hs = as<F>(mix(slopes.x.add(ds).add(furrow.mul(cs)), seaS, open));
  const ha = as<F>(mix(slopes.y.add(da).add(furrow.mul(ca)), seaA, open));
  const n = as<V3>(normalize(vec3(hs.negate(), 1, ha)));
  const steep = as<F>(sqrt(slopes.x.mul(slopes.x).add(slopes.y.mul(slopes.y))));

  // ---- Snow: blue in its own shadow, bright where the moon reaches it; a hollow holds its shade.
  const lit = onSnow(n, as<V3>(u.lamp));
  const sky = n.y.mul(0.5).add(0.5);
  const hollow = drift.mul(0.3).add(c0.mul(fine).mul(0.22)).add(0.94);
  const snow = as<V3>(u.color.shade.mul(sky.mul(0.26)).add(u.color.snow.mul(lit.mul(0.62))).mul(hollow).mul(p.snow));
  // Stubble and earth along the crests of the furrows, broken up by the drifts.
  const soil = smoothstep(0.35, 0.95, ridge.add(drift.mul(0.55)).add(c0.mul(0.35))).mul(ploughed);
  const earth = as<V3>(u.color.land.mul(1.1).add(u.color.snow.mul(vec3(0.62, 0.5, 0.44)).mul(lit.mul(0.12))));
  let ground = as<V3>(mix(snow, earth, soil.mul(0.42)));

  // Rock: where it is too steep for snow, in ledges; and in the gorge the streams that froze as they fell.
  const rough = node(tile(real(as<F>(s.mul(5))), real(as<F>(h.mul(7)))).hills);
  // On a slope the snow keeps to the hollows and leaves the ribs.
  const rib = as<F>(wider[0].ridge as unknown).mul(0.75).add(as<F>(close[0].ridge as unknown).mul(0.45)).sub(0.38).mul(high);
  const bare = smoothstep(0.52, 0.8, steep.add(rough.mul(0.4)).add(drift.mul(0.25)).add(rib)).mul(w[1]!.mul(0.8).add(w[2]!.mul(0.8)).add(w[3]!).add(w[4]!));
  const grain = rough.mul(0.45).add(c0.mul(0.3)).add(0.8);
  const rock = as<V3>(u.color.land.mul(1.5).add(u.color.shade.mul(0.05)).add(u.color.snow.mul(lit.mul(0.16))).mul(grain));
  ground = as<V3>(mix(ground, rock, bare.mul(0.9)));
  const plot = s.div(FALLS).floor();
  const number = as<F>(plot.sub(plot.mul(FALLS / PERIOD).floor().mul(PERIOD / FALLS)));
  const lot = node(hash2(real(number), real(float(71))));
  const breadth = node(hash2(real(number), real(float(41))));
  const hangs = step(node(hash2(real(number), real(float(5)))), 0.55);
  const foot = RIVER + GORGE.ledge;
  const up = smoothstep(foot - 1, foot + 3, h).mul(smoothstep(LEDGE, LEDGE + 0.02, h.sub(RIVER).div(GORGE.ledge + GORGE.height)));
  const middle = fract(s.div(FALLS)).sub(lot.mul(0.6).add(0.2)).mul(FALLS);
  const threads = cos(middle.mul(3.1).add(rough.mul(5)).add(h.mul(0.11))).mul(0.5).add(0.5);
  const fall = as<F>(w[4]!.mul(hangs).mul(up).mul(smoothstep(0.4, 0.8, steep)).mul(smoothstep(breadth.mul(breadth).mul(9).add(3), 1, abs(middle))).mul(threads.mul(0.6).add(0.4)));
  const runs = pow(sin(h.mul(0.42).add(time.mul(1.15)).add(middle)).mul(0.5).add(0.5), 2);
  ground = as<V3>(mix(ground, mix(u.color.snow, u.color.shade, 0.35).mul(runs.mul(0.16).add(0.34)), fall));

  // ---- Ice and water hold little light of their own and give back the sky near the horizon.
  const graze = pow(float(1).sub(max(dot(n, eye), 0)), 5).clamp(0, 1);
  const sunFacing = dot(normalize(vec3(eye.x.negate(), 0, eye.z.negate())), normalize(vec3(u.sun.x, 0, u.sun.z))).max(0);
  const mirrored = mix(u.color.middle, mix(u.color.horizon, u.color.glow, pow(sunFacing, 9)), graze);
  const moonPath = mix(u.color.glint, u.color.shade, 0.4).mul(glade(at, n, as<V3>(u.moon), 0.085)).mul(u.moonlight.mul(p.sheen[0] * 2.2));
  const sunPath = u.color.glint.mul(glade(at, n, as<V3>(u.sun), 0.16)).mul(smoothstep(-0.25, 0.25, u.sunlight).mul(p.sheen[1] * 1.5));
  const water = as<V3>(u.color.water.add(mirrored.mul(graze.mul(0.42).add(0.05))).add(moonPath).add(sunPath));

  const onIce = as<F>(w[2]!.mul(smoothstep(ICE + 0.5, ICE + 0.12, h)));
  const blown = smoothstep(0.1, 0.5, drift.add(node(tile(real(s), real(a)).drift).mul(0.6)));
  // The net of cracks: pale lines a hand wide, never thinner than the picture can show.
  const crack = groundNode(line, s, a, as<F>(float(2))).crack;
  const thin = max(fwidth(crack), 1e-4);
  const cracked = smoothstep(thin.mul(1.6), 0, crack.abs()).mul(smoothstep(0.35, 0.02, thin)).add(smoothstep(0.05, 0, crack.abs()).mul(0.3));
  const ice = as<V3>(mix(water.mul(1.15).add(u.color.shade.mul(0.035)).add(u.color.snow.mul(cracked.mul(0.2))), snow.mul(0.86), blown.mul(0.82)));
  ground = as<V3>(mix(ground, ice, onIce));
  const river = as<F>(w[4]!.mul(smoothstep(RIVER + 1.6, RIVER + 0.5, h)));
  ground = as<V3>(mix(ground, water, river));

  // The sea: paler along the crests, and foam where it runs out on the beach.
  const crest = smoothstep(0.35, 1.25, node(swell.dy));
  const lace = node(tile(real(as<F>(s.mul(11))), real(as<F>(a.mul(11).add(time.mul(1.4))))).drift);
  const wash = sin(a.mul(0.55).add(time.mul(0.6)).add(node(tile(real(s), real(a)).hills).mul(5))).mul(0.5).add(0.5);
  const foam = smoothstep(34, 20, a).mul(smoothstep(9, 17, a)).mul(smoothstep(0.35, 1, wash.add(lace.mul(0.6)))).add(crest.mul(smoothstep(0.2, 0.7, lace)).mul(exp(d.mul(-0.006))).mul(0.4));
  const sea = as<V3>(water.add(u.color.middle.mul(crest.mul(0.16))).add(u.color.snow.mul(foam.mul(0.34))));
  ground = as<V3>(mix(ground, sea, open));

  // The bed of the far track, whose stones and sleepers show through the snow, and its two rails.
  const track = farTrack(real(as<F>(place.y)));
  const off = a.sub(node(track.away)).abs();
  const bed = smoothstep(2.3, 1.2, off.add(c0.mul(0.5)));
  const rail = smoothstep(0.16, 0.06, off.sub(0.76).abs());
  ground = as<V3>(mix(ground, earth.mul(1.5), bed.mul(0.6)));
  ground = as<V3>(ground.add(u.color.snow.mul(rail.mul(lit.mul(0.2).add(0.06)))));

  // The light of our own windows lies on the snow beside the line and stays with us.
  const pane = cos(at.x.mul((Math.PI * 2) / p.windowGap)).mul(0.5).add(0.5);
  const reach = exp(a.max(0).div(-6.5)).mul(mix(pane.mul(pane), float(0.4), smoothstep(2, 15, a)));
  const beside = reach.mul(smoothstep(-15.5, -13.4, at.y)).mul(p.windowLight).mul(float(1).sub(u.hour.mul(0.85)));
  ground = as<V3>(ground.add(paint(p.windowColor).mul(vec3(1, 0.8, 0.6)).mul(beside).mul(lit.mul(0.12).add(0.13)).mul(float(1).sub(soil.mul(0.6)))));

  // ---- The air before it, and what a clear and the music do to it.
  const swells = environmentUniforms.music.swell.mul(0.14).add(0.94);
  const shown = throughAir(line, at, ground, { air: p.haze, hazeLight: p.hazeLight, calm: p.calm, wave: p.wave * 0.42 }).mul(swells);

  const material = new MeshBasicNodeMaterial();
  material.positionNode = corner;
  material.colorNode = vec4(asMeant(asShown(line, as<V3>(shown))), 1);
  const dissolve = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract();
  material.opacityNode = step(dissolve, presence.mul(1.01));
  material.alphaTest = 0.5;
  material.side = DoubleSide;
  material.fog = false;
  noBloom(material);
  const geometry = landGrid(rows, columns);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'night-train:country';
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
