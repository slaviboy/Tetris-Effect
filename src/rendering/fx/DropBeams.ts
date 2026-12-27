import { AdditiveBlending, DoubleSide, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { abs, clamp, exp, float, instancedBufferAttribute, max, mix, mrt, positionGeometry, sin, smoothstep, step, uv, vec3, vec4 } from 'three/tsl';
import { frameUniforms, placeInWell } from '../shaders/uniforms';

const CAP = 16;
/** How fast the trail thins with height (per trail length): 3.4 leaves a third of it at a third of the way up. */
const TRAIL_FALLOFF = 3.4;
const STRIDE = 12; // [x y z t0] [r g b dur] [w h seed -]

export interface DropBeam {
  /** Centre of the beam in board space. */
  x: number;
  y: number;
  /** Full size in cells: as wide as the piece, as tall as the fall. */
  width: number;
  height: number;
  /** Linear RGB. */
  r: number;
  g: number;
  b: number;
  duration: number;
}

/**
 * The trail a hard drop leaves behind: a faint streak of the piece's own light above where it
 * landed, as wide as the piece at its foot and narrower towards where it came from, with soft
 * sides and no hard edge anywhere. It is brightest just above the piece and has thinned to almost
 * nothing a third of the way up; gone in a fifth of a second. A trail, never a flash: the landing
 * itself is told by the blocks (their light swells; see `landing` in the block material).
 * It sits behind the blocks' faces, so the piece and the stack stay in front of it. The CPU writes
 * a trail only when a piece drops; its fade is worked out in the shader. One draw call.
 */
export class DropBeams {
  readonly mesh: InstancedMesh;
  private readonly data = new Float32Array(CAP * STRIDE);
  private readonly buffer: InstancedInterleavedBuffer;
  private cursor = 0;

  constructor() {
    for (let i = 0; i < CAP; i++) this.data[i * STRIDE + 3] = -1e6;
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
    const a0 = instancedBufferAttribute<'vec4'>(this.buffer, 'vec4', STRIDE, 0);
    const a1 = instancedBufferAttribute<'vec4'>(this.buffer, 'vec4', STRIDE, 4);
    const a2 = instancedBufferAttribute<'vec4'>(this.buffer, 'vec4', STRIDE, 8);
    const age = frameUniforms.time.sub(a0.w);
    const k = clamp(age.div(max(a1.w, 0.01)), 0, 1);
    const alive = step(0, age).mul(step(age, a1.w));
    const width = a2.x;

    const p = uv().sub(0.5);
    const up = uv().y;
    // Narrower towards where the piece came from, and soft from the middle to the side all the way.
    const half = mix(float(0.5), float(0.3), up);
    const sides = smoothstep(half, half.mul(0.15), abs(p.x));
    // Brightest just above the piece, thinning quickly: it never reads as a column.
    const rise = exp(up.mul(-TRAIL_FALLOFF)).mul(smoothstep(1, 0.6, up)).mul(smoothstep(0, 0.03, up));
    // Fine vertical streaks, as of something that moved fast.
    const across = p.x.mul(width);
    const streaks = sin(across.mul(21).add(a2.z.mul(40))).mul(sin(across.mul(47).add(a2.z.mul(17)))).mul(0.22).add(0.78);
    const fade = exp(k.mul(-2.6)).mul(float(1).sub(k));
    const shape = sides.mul(rise).mul(streaks).mul(fade);
    const color = a1.xyz.mul(shape).mul(alive).mul(frameUniforms.effectsIntensity).mul(frameUniforms.flashLimit.mul(0.6).add(0.4));

    const material = new MeshBasicNodeMaterial();
    material.positionNode = positionGeometry.mul(vec3(width, a2.y, 1)).add(a0.xyz).mul(placeInWell(a0.w));
    material.colorNode = vec4(color, 1);
    // Almost none of it reaches the bloom pass: a halo would turn the trail back into a column of light.
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.08), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.fog = false;
    // In a well that has flipped since, it is drawn from behind.
    material.side = DoubleSide;
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, CAP);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  emit(b: DropBeam, now: number): void {
    const o = this.cursor * STRIDE;
    this.cursor = (this.cursor + 1) % CAP;
    // Behind the faces of the blocks (which reach z = 0.47), in front of the back plate.
    this.data.set([b.x, b.y, -0.2, now, b.r, b.g, b.b, b.duration, b.width, b.height, Math.random(), 0], o);
    this.buffer.needsUpdate = true;
  }

  /** Beams that are still showing at `now` (tests and the review tools). */
  live(now: number): { x: number; y: number; width: number; height: number; light: number }[] {
    const out: { x: number; y: number; width: number; height: number; light: number }[] = [];
    for (let o = 0; o < this.data.length; o += STRIDE) {
      const t0 = this.data[o + 3] as number;
      if (now < t0 || now > t0 + (this.data[o + 7] as number)) continue;
      out.push({ x: this.data[o] as number, y: this.data[o + 1] as number, width: this.data[o + 8] as number, height: this.data[o + 9] as number, light: (this.data[o + 4] as number) + (this.data[o + 5] as number) + (this.data[o + 6] as number) });
    }
    return out;
  }

  dispose(): void {
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.geometry.dispose();
  }
}
