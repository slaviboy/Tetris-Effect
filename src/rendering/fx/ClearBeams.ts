import { AdditiveBlending, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { abs, clamp, exp, float, instancedBufferAttribute, length, max, mix, mrt, positionGeometry, select, smoothstep, step, uv, vec3, vec4 } from 'three/tsl';
import { frameUniforms } from '../shaders/uniforms';

const CAP = 96;
const STRIDE = 12; // [x y z t0] [r g b dur] [w h kind seed]

/**
 * row: a bar of light that shoots out along a cleared row from the middle of the well.
 * pillar: a column of light that rises from its foot (QUADs, perfect clears).
 * flare: a soft four-point star that pops and fades (where a beam leaves the well).
 */
export const BEAM_KINDS = { row: 0, pillar: 1, flare: 2 } as const;
export type BeamKind = keyof typeof BEAM_KINDS;

export interface Beam {
  /** Centre in board space (a pillar's centre is the middle of its full height). */
  x: number;
  y: number;
  z: number;
  /** Linear RGB; values above 1 bloom. */
  r: number;
  g: number;
  b: number;
  /** Full size in cells once it has shot out. */
  width: number;
  height: number;
  duration: number;
  kind: BeamKind;
  delay?: number;
}

/**
 * The light of a line clear: beams along the cleared rows, flares and pillars, drawn as additive
 * quads in board space. The CPU only writes a beam when a clear happens; each one's whole life
 * (shooting out, thinning, fading) is worked out in the shader from its start time. One draw call.
 */
export class ClearBeams {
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
    const kind = a2.z;
    const isRow = step(abs(kind.sub(BEAM_KINDS.row)), 0.5);
    const isPillar = step(abs(kind.sub(BEAM_KINDS.pillar)), 0.5);
    const isFlare = step(abs(kind.sub(BEAM_KINDS.flare)), 0.5);

    // The quad keeps its full length and thins as it fades; flares pop a little larger.
    const thin = float(1).sub(k.mul(0.7));
    const pop = float(0.45).add(k.pow(0.4).mul(0.75));
    const sx = a2.x.mul(mix(mix(float(1), thin, isPillar), pop, isFlare));
    const sy = a2.y.mul(mix(mix(thin, float(1), isPillar), pop, isFlare));
    const position = positionGeometry.mul(vec3(sx, sy, 1)).add(a0.xyz);

    const p = uv().sub(0.5).mul(2);
    // Along the beam (0 at its origin .. 1 at its tip) and across it (-1..1).
    const along = mix(abs(p.x), p.y.mul(0.5).add(0.5), isPillar);
    const across = mix(p.y, p.x, isPillar);
    // It shoots out fast and eases to its full length; the tip is soft and a bright front rides it.
    const out = float(1).sub(float(1).sub(clamp(k.mul(3.4), 0, 1)).pow(3));
    const body = smoothstep(out, out.mul(0.78), along);
    const front = exp(along.sub(out).mul(9).pow(2).negate()).mul(float(1).sub(k)).mul(0.9);
    const core = exp(across.mul(6.5).pow(2).negate());
    const halo = exp(across.mul(2.1).pow(2).negate()).mul(0.32);
    const fade = exp(k.mul(-3.6)).mul(1.5).add(float(1).sub(k).pow(2).mul(0.3));
    const beam = body.add(front).mul(core.add(halo)).mul(fade);
    // Flare: a hot centre with a horizontal and a fainter vertical streak.
    const r = length(p);
    const star = exp(r.mul(r).mul(-7))
      .add(exp(p.y.mul(9).pow(2).negate()).mul(smoothstep(1, 0, abs(p.x))).mul(0.55))
      .add(exp(p.x.mul(11).pow(2).negate()).mul(smoothstep(1, 0, abs(p.y))).mul(0.3))
      .mul(float(1).sub(k).pow(2));
    const shape = select(isFlare.greaterThan(0.5), star, beam.mul(max(isRow, isPillar)));
    // The core burns towards white; the rest keeps its colour.
    const hot = mix(a1.xyz, vec3(1, 1, 1), core.mul(core).mul(0.55).mul(float(1).sub(isFlare)));
    const color = hot.mul(shape).mul(alive).mul(frameUniforms.effectsIntensity).mul(frameUniforms.flashLimit.mul(0.6).add(0.4));

    const material = new MeshBasicNodeMaterial();
    material.positionNode = position;
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.45), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    material.blending = AdditiveBlending;
    material.fog = false;
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, CAP);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  emit(b: Beam, now: number): void {
    const o = this.cursor * STRIDE;
    this.cursor = (this.cursor + 1) % CAP;
    this.data.set([b.x, b.y, b.z, now + (b.delay ?? 0), b.r, b.g, b.b, b.duration, b.width, b.height, BEAM_KINDS[b.kind], Math.random()], o);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.geometry.dispose();
  }
}
