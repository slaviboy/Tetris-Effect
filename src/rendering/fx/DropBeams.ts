import { AdditiveBlending, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { abs, clamp, exp, float, instancedBufferAttribute, max, mix, mrt, positionGeometry, sin, smoothstep, step, uv, vec3, vec4 } from 'three/tsl';
import { frameUniforms } from '../shaders/uniforms';

const CAP = 16;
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
 * The light a hard drop leaves behind: one soft column as wide as the piece, from where it fell to
 * where it landed, brightest at the foot, feathered at the sides and the top, gone in a moment.
 * It sits behind the blocks' faces, so the piece and the stack stay in front of it. The CPU writes
 * a beam only when a piece drops; its fade is worked out in the shader. One draw call.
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
    // A flat core with sides feathered over about half a cell, whatever the beam's width.
    const feather = clamp(float(1.1).div(max(width, 0.5)), 0.08, 0.95);
    const sides = smoothstep(1, float(1).sub(feather), abs(p.x).mul(2));
    // Brightest where the piece landed, thinning out towards where it came from.
    const rise = mix(float(1), float(0.3), up).mul(smoothstep(1, 0.72, up)).mul(smoothstep(0, 0.02, up));
    // Fine vertical streaks, as of something that moved fast.
    const across = p.x.mul(width);
    const streaks = sin(across.mul(21).add(a2.z.mul(40))).mul(sin(across.mul(47).add(a2.z.mul(17)))).mul(0.16).add(0.84);
    const fade = exp(k.mul(-2.6)).mul(float(1).sub(k));
    const shape = sides.mul(rise).mul(streaks).mul(fade);
    const color = a1.xyz.mul(shape).mul(alive).mul(frameUniforms.effectsIntensity).mul(frameUniforms.flashLimit.mul(0.6).add(0.4));

    const material = new MeshBasicNodeMaterial();
    material.positionNode = positionGeometry.mul(vec3(width, a2.y, 1)).add(a0.xyz);
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.3), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.fog = false;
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
