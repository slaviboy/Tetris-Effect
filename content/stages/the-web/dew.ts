import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, MeshBasicNodeMaterial, NormalBlending } from 'three/webgpu';
import { attribute, cos, dot, float, fract, length, max, min, mix, mrt, normalize, positionGeometry, sin, smoothstep, sqrt, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, pixelSize, type floatUniform } from '@prismfall/sdk';
import { DROP, FALLS, backdrop, beam, dawned, dropOf, f, lightDir, sideOf, spreadAt, toEye, v2, v3, v4, type F, type Meadow, type V3, type V4 } from './air';
import { OUT } from './place';

/**
 * Drops of dew. In the lens's focus each of them is a small round lens itself, with the meadow upside
 * down in it and the light as a spark; out of focus it is an even disc, and what the spark was makes
 * the whole disc shine.
 */

export interface DropPlaces {
  /** Four numbers a drop: `place` makes of them where it is; the last is its size (units, at its largest). */
  readonly at: Float32Array;
  /** Which of them it is and its own time (0..1 each), and how far it hangs down. */
  readonly own: Float32Array;
}

export interface DropOptions {
  /** Where a drop of a place is in the world. */
  readonly place: (at: V4, own: V4) => V3;
  readonly presence: ReturnType<typeof floatUniform>;
  readonly brightness: ReturnType<typeof floatUniform>;
  /** Share of their light the drops keep behind the board. */
  readonly calm: number;
  /** Times as much out of focus as they are: less for what should stay sharp. */
  readonly blur?: number;
}

export function dropQuads(p: DropPlaces): InstancedBufferGeometry {
  const quads = new InstancedBufferGeometry();
  quads.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  quads.setIndex([0, 1, 2, 0, 2, 3]);
  quads.setAttribute('dropAt', new InstancedBufferAttribute(p.at, 4));
  quads.setAttribute('dropOwn', new InstancedBufferAttribute(p.own, 4));
  quads.instanceCount = p.at.length / 4;
  return quads;
}

export function dropMaterial(g: Meadow, o: DropOptions): MeshBasicNodeMaterial {
  const c = g.light.color;
  const at = v4(attribute<'vec4'>('dropAt', 'vec4'));
  const own = v4(attribute<'vec4'>('dropOwn', 'vec4'));
  const t = f(g.clock);

  // ---- Growing, letting go, growing again
  // Small ones first, all over the web; each has its own time in the night.
  const grown = f(smoothstep(own.x.mul(0.72), own.x.mul(0.72).add(0.34), g.dew).mul(g.dew.mul(0.35).add(0.65)));
  let left: F = grown;
  let moved: V3 = v3(vec3(0, 0, 0));
  let speed: V3 = v3(vec3(0, 0, 0));
  let thrown: F = f(float(0));
  for (let i = 0; i < FALLS; i++) {
    const s = v4((g.fallsNode as unknown as { element(i: number): V4 }).element(i));
    const lot = f(fract(own.x.mul(7.31).add(own.y.mul(3.7)).add(s.w)));
    const hit = f(lot.lessThan(s.y).select(float(1), float(0)));
    // Not all at once: thrown ones over the time she shakes, the others as the wave comes to them.
    const age = f(t.sub(s.x).sub(own.y.mul(mix(float(0.45), 1.2, s.z))));
    const falls = f(age.clamp(0, DROP.falls));
    const going = f(age.greaterThan(0).and(age.lessThan(DROP.falls)).select(float(1), float(0)).mul(hit));
    const turn = f(own.y.mul(40).add(own.x.mul(17)));
    const fling = v3(vec3(cos(turn).mul(15), sin(turn).mul(9).add(9), 0).add(vec3(...OUT).mul(sin(turn.mul(1.7)).mul(9).sub(4))).mul(s.z));
    moved = v3(moved.add(fling.mul(falls).sub(vec3(0, falls.mul(falls).mul(DROP.pull / 2), 0)).mul(going)));
    speed = v3(speed.add(fling.sub(vec3(0, falls.mul(DROP.pull), 0)).mul(going)));
    thrown = f(thrown.add(going.mul(s.z)));
    const again = f(age.lessThan(DROP.falls).select(float(1), smoothstep(DROP.falls, DROP.falls + DROP.grows, age)));
    left = f(left.mul(mix(float(1), again, hit)));
  }

  const centre = v3(o.place(at, own).add(moved));
  const line = toEye(centre);
  const away = f(length(line));
  const dir = v3(line.div(away).negate());
  const pixel = f(pixelSize(away));
  const size = f(at.w.mul(sqrt(max(left, 0))));
  const blur = f(spreadAt(away).mul(0.5 * (o.blur ?? 1)));
  // Smaller than a point of the picture it would flicker: it gets fainter instead.
  const wide = f(sqrt(size.mul(size).add(blur.mul(blur)).add(pixel.mul(pixel).mul(0.3))));
  // Upright in the picture: what a lens spreads is round there.
  const [right, up] = [v3(vec3(1, 0, 0)), v3(vec3(0, 1, 0))];
  // A falling drop is a short stroke.
  const [across, along] = [f(dot(speed, right)), f(dot(speed, up))];
  const fast = f(length(vec2(across, along)));
  const [sx, sy] = [f(fast.greaterThan(0.01).select(across.div(max(fast, 0.01)), float(0))), f(fast.greaterThan(0.01).select(along.div(max(fast, 0.01)), float(1)))];
  const stroke = f(fast.mul(0.0075));
  const q = v2(positionGeometry.xy);
  const longways = v3(right.mul(sx).add(up.mul(sy)));
  const sideways = v3(right.mul(sy).sub(up.mul(sx)));
  const material = new MeshBasicNodeMaterial();
  material.name = 'web-dew';
  material.positionNode = centre.add(longways.mul(q.y.mul(wide.add(stroke)))).add(sideways.mul(q.x.mul(wide)));
  // Nothing of a drop that is not there yet.
  const there = f(varying(f(smoothstep(0.004, 0.03, size))));

  // ---- What one sees of it
  const p = v2(varying(q));
  const r = f(length(p));
  const [vSize, vWide, vStroke, vBlur, vPixel] = [size, wide, stroke, blur, pixel].map((n) => f(varying(n))) as [F, F, F, F, F];
  const vDir = v3(normalize(varying(dir)));
  const vTurn = v2(varying(v2(vec2(sx, sy))));
  const side = f(varying(mix(float(o.calm), 1, sideOf(dir))));
  // Sharp: a lens. `on`: the place on its disc, up as the world has it.
  const in1 = v2(p.mul(vWide.div(max(vSize, 1e-4))));
  const on = v2(vec2(in1.x.mul(vTurn.y).add(in1.y.mul(vTurn.x)), in1.y.mul(vTurn.y).sub(in1.x.mul(vTurn.x))));
  const inside = f(length(in1));
  const lens = dropOf(g, vDir, on, f(vSize.div(vPixel)));
  const soft = f(vPixel.div(max(vSize, 1e-4)).mul(0.9).add(0.04).min(0.9));
  const sharp = f(smoothstep(soft.add(1), soft.negate().add(1), inside));
  // One that is thrown tumbles, and the light flashes in it again and again.
  const flies = f(thrown.min(1));
  const tumble = f(sin(t.mul(own.y.mul(9).add(13)).add(own.x.mul(50))).mul(0.5).add(0.5).pow(3).mul(2.6).add(0.9));
  const tremble = f(varying(f(sin(t.mul(own.y.mul(2.4).add(1.1)).add(own.x.mul(90))).mul(0.3).add(0.7).mul(mix(float(1), tumble, flies)).mul(g.glitter))));
  const light = beam(g);
  // Far from the light a drop sends little of it here: its spark sits at its very edge.
  const toLight = f(varying(f(max(dot(dir, lightDir(g)), 0).pow(2.4))));
  const spark = v3(light.mul(lens.glint).mul(tremble).mul(g.shine).mul(mix(float(3.2), 1.7, dawned(g))));
  const clear = v3(lens.shown.mul(1.08).add(spark));
  // Blurred: an even disc of all the light that comes through it, a little brighter at its rim.
  const mean = v3(mix(c.low, c.sky, 0.3).mul(0.42).add(backdrop(g, vDir).mul(0.4)));
  // Falling, it is drawn out, and what was an edge is lost.
  const still = f(vStroke.div(max(vWide, 1e-4)).oneMinus().clamp(0, 1));
  const flat = f(smoothstep(1, mix(float(0.35), 0.8, still), r).mul(r.mul(r).mul(still).mul(0.4).add(0.72)));
  const thin = f(vSize.div(max(vWide.add(vStroke), 1e-4)).pow(2).clamp(0, 1));
  const shine = v3(light.mul(toLight).mul(tremble).mul(g.shine).mul(mix(float(0.55), 0.8, dawned(g))));
  // How blurred: 0 sharp .. 1 only a disc.
  const lost = f(smoothstep(0.22, 0.95, vBlur.add(vStroke.mul(0.8)).div(max(vSize, 1e-4))));
  const cover = f(mix(sharp.mul(0.94).mul(min(vSize.div(vPixel).mul(1.6), 1)), flat.mul(thin.mul(0.9).add(shine.x.add(shine.y).mul(0.16).mul(sqrt(thin)))).clamp(0, 0.92), lost).mul(there));
  const color = v3(mix(clear, mean.add(shine.mul(1.05)), lost).mul(side).mul(o.brightness));
  const alpha = f(cover.mul(mix(side, 1, 0.45)).mul(o.presence));
  material.colorNode = vec4(asShown(color, 1.06), alpha);
  material.mrtNode = mrt({ emissive: vec4(spark.mul(lost.oneMinus()).mul(sharp).mul(side).mul(0.3).add(shine.mul(lost).mul(side).mul(0.06)), alpha) });
  material.transparent = true;
  material.depthWrite = false;
  material.blending = NormalBlending;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}
