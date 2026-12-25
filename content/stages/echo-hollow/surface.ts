import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, cos, dot, exp, float, length, max, mix, normalize, positionLocal, positionWorld, pow, sin, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { clearFront, floatUniform, type EnvironmentContext } from '@prismfall/sdk';
import { EYE } from './field';
import { paletteAt } from './stone';
import { cast, echoLight, lampLight, slope, type F, type Hollow, type V2, type V3, type V4 } from './shared';

/**
 * The surface of the lake for a player who has things drawn as solid 3D models. What it mirrors is
 * the turned-over rock under it (stone.ts); this lays the light on top that only the water itself
 * throws back: the crest of an echo as it runs across, its gleam on the swell, the path of light
 * from the lantern, the rings of the drops.
 */

/** Rows and columns of the sheet: closer together where the player sees them closer together. */
const ROWS = 110;
const COLUMNS = 72;

/** The sheet, from under the player's feet to the far end of the cave, a little wider than the picture all the way. */
export function sheet(lake: number, side: number, down: number, far: number): { position: Float32Array; index: Uint32Array } {
  const position = new Float32Array((ROWS + 1) * (COLUMNS + 1) * 3);
  const index = new Uint32Array(ROWS * COLUMNS * 6);
  const near = (EYE.y - lake) / down;
  let at = 0;
  let k = 0;
  for (let r = 0; r <= ROWS; r++) {
    // Even steps down the picture, which is even in one over the distance; the last ones even in the distance itself.
    const t = r / ROWS;
    const depth = 1 / ((1 - t) / near + t / far);
    for (let c = 0; c <= COLUMNS; c++) {
      position.set([EYE.x + (2 * (c / COLUMNS) - 1) * side * depth, lake, EYE.z - depth], at);
      at += 3;
      if (r === ROWS || c === COLUMNS) continue;
      const i = r * (COLUMNS + 1) + c;
      index.set([i, i + 1, i + COLUMNS + 1, i + 1, i + COLUMNS + 2, i + COLUMNS + 1], k);
      k += 6;
    }
  }
  return { position, index };
}

export interface SheetTune {
  readonly glint: F;
  readonly answer: F;
  readonly calm: readonly [number, number, number];
}

export function lakeSheet(ctx: EnvironmentContext, h: Hollow, tune: SheetTune): { mesh: Mesh; setPresence(v: number): void; dispose(): void } {
  const lake = h.options.lake;
  const { position, index } = sheet(lake, 1.05, 0.5, 380);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const there = floatUniform(1);
  const time = cast<F>(ctx.uniforms.time);
  const eye = vec3(EYE.x, EYE.y, EYE.z);

  const e = echoLight(h, cast<V3>(positionLocal));
  const [light, crest, way] = [cast<F>(varying(e.light)), cast<F>(varying(e.crest)), cast<V3>(varying(e.way))];
  const at = cast<V3>(positionWorld);
  const far = length(at.sub(eye));
  const toEye = normalize(eye.sub(at));
  // The swell and the rings of the drops, and on top the fine shiver of water that is never quite still.
  const s = slope(h, cast<V2>(at.xz), time);
  const fine = exp(far.div(-70)).mul(h.u.calmMotion).mul(h.u.ripple).mul(0.011);
  const shiver = vec2(
    sin(at.x.mul(2.1).add(at.z.mul(0.7)).add(time.mul(1.7))).add(sin(at.x.mul(-1.3).add(at.z.mul(2.9)).add(time.mul(2.3)))),
    cos(at.x.mul(0.9).add(at.z.mul(2.3)).sub(time.mul(1.9))).add(cos(at.x.mul(3.1).sub(at.z.mul(1.1)).add(time.mul(2.7)))),
  ).mul(fine);
  const lean = s.mul(1.6).add(shiver);
  const n = normalize(vec3(lean.x.negate(), 1, lean.y.negate()));
  const gleam = (from: V3, sharp: number): F => cast<F>(pow(max(dot(n, normalize(from.add(toEye))), 0), sharp));

  const tone = cast<V3>(varying(paletteAt(h.options.colors, cast<F>(length(cast<V3>(positionLocal).sub(eye))))));
  const grazing = pow(toEye.y.abs().oneMinus(), 4);
  const whence = cast<V3>(normalize(way.add(vec3(0, 1e-3, 0))));
  // A crest on its way over the water: a line of light, broken by the swell it lifts.
  const line = crest.mul(grazing.mul(0.5).add(0.12)).mul(lean.x.mul(22).add(lean.y.mul(34)).add(1).clamp(0.2, 2.2));
  const spark = gleam(whence, 340).mul(light).mul(1.3).min(0.45);
  const front = clearFront(at).mul(grazing.mul(0.3).add(0.05));
  let sum: V3 = cast<V3>(mix(tone, vec3(1, 1, 1), 0.12).mul(line.add(spark).mul(tune.answer).add(front)));
  // The lantern's path over the water.
  const lamp = cast<V4>(h.u.lamp);
  const from = cast<V3>(normalize(lamp.xyz.sub(at)));
  sum = cast<V3>(sum.add(lampLight(h, at, cast<V3>(vec3(0, 1, 0))).mul(gleam(from, 420).mul(9).add(0.05))));
  const across = abs(at.x.sub(EYE.x).div(max(eye.z.sub(at.z), 1)));
  const beside = smoothstep(tune.calm[0], tune.calm[1], across).mul(1 - tune.calm[2]).add(tune.calm[2]);

  const material = new MeshBasicNodeMaterial();
  material.name = 'echo-lake:surface';
  material.fog = false;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.colorNode = sum.mul(beside).mul(tune.glint).mul(there).mul(float(1));
  const mesh = new Mesh(geometry, material);
  mesh.name = material.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return {
    mesh,
    setPresence(v) {
      there.value = v;
      mesh.visible = v > 0.01;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
