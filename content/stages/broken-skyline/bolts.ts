import { AdditiveBlending, BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, attribute, exp, float, length, max, mix, mrt, normalize, positionGeometry, smoothstep, step, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, pixelSize, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4 } from './air';
import { channelOf } from './channel';
import { shone } from './nodes';
import { EYE } from './place';

/** How far away they are drawn (the world's units straight ahead): before the low clouds, behind the city. */
const DEEP = 1160;

const schema = z.object({
  brightness: z.number().min(0).default(1),
  /** Half the width of its white core and of the light round it, in points of a picture 1080 points high. */
  core: z.number().positive().default(1.15),
  halo: z.number().positive().default(11),
  pieces: z.number().int().min(60).max(900).default(460),
});

/** The lightnings that strike behind the skyline: each a forked channel of its own, as bright as the clouds round it say. */
export const boltLayer: ComponentFactory<z.infer<typeof schema>> = {
  type: 'skylineBolts',
  version: 1,
  description: 'Lightning that strikes the ground behind the ruins: forked channels, every one new, which come down out of the low clouds in the black rain.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const own = { brightness: floatUniform(p.brightness) };
    const presence = floatUniform(1);
    const most = ctx.quality.detail === 'low' ? Math.ceil(p.pieces / 2) : p.pieces;
    /** How bright it is, and how far down it has come. */
    const [light, down] = [floatUniform(0), floatUniform(0)];
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const [ends, how] = [new InstancedBufferAttribute(new Float32Array(most * 4), 4), new InstancedBufferAttribute(new Float32Array(most * 4), 4)];
    for (const a of [ends, how]) a.setUsage(DynamicDrawUsage);
    g.setAttribute('boltEnds', ends);
    g.setAttribute('boltHow', how);
    g.instanceCount = most;
    const [vAt, vEnd, vHalf, vLight] = [varyingProperty('vec2', 'vBoltAt'), varyingProperty('float', 'vBoltEnd'), varyingProperty('float', 'vBoltHalf'), varyingProperty('float', 'vBoltLight')];
    const material = new MeshBasicNodeMaterial();
    material.name = 'lightning behind the skyline';
    material.positionNode = Fn(() => {
      const e = v4(attribute<'vec4'>('boltEnds', 'vec4'));
      const h = v4(attribute<'vec4'>('boltHow', 'vec4'));
      const [a, b] = [v2(e.xy.mul(DEEP)), v2(e.zw.mul(DEEP))];
      const pixel = f(pixelSize(f(float(DEEP))));
      // Its top is in the clouds.
      const bright = f(light.mul(h.y).mul(smoothstep(down.sub(0.05), down, h.z).oneMinus()).mul(smoothstep(-0.02, 0.16, h.z)));
      const half = f(pixel.mul(p.halo).mul(h.x.mul(0.6).add(0.4)));
      const way = v2(normalize(b.sub(a).add(vec2(1e-4, 0))));
      const long = f(length(b.sub(a)).mul(0.5).div(half));
      const along = f(positionGeometry.y.mul(2).sub(1));
      vAt.assign(vec2(positionGeometry.x, along.mul(long.add(1))));
      vEnd.assign(long);
      vHalf.assign(h.x.mul(0.6).add(0.4).mul(p.halo));
      vLight.assign(bright);
      const at = v2(mix(a, b, positionGeometry.y).add(way.mul(along.mul(half))).add(vec2(way.y.negate(), way.x).mul(positionGeometry.x.mul(half))).mul(1));
      // What is dark is nowhere.
      return v3(mix(vec3(0, -4000, 0), vec3(at, -DEEP).add(vec3(...EYE)), step(0.002, bright)));
    })();
    const beyond = f(max(abs(f(v2(vAt).y)).sub(f(vEnd)), 0));
    const off = f(length(vec2(f(v2(vAt).x), beyond)));
    const points = f(off.mul(f(vHalf)));
    const core = f(exp(points.div(p.core).pow(2).negate()));
    const halo = f(exp(off.div(0.42).pow(2).negate()).mul(smoothstep(1, 0.7, off)));
    const color = v3(shone(v3(vec3(0.9, 0.97, 1.05).mul(core.mul(3.2)).add(vec3(0.5, 0.62, 1).mul(halo.mul(0.12))).mul(f(vLight)))).mul(own.brightness).mul(presence));
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.2).mul(ctx.uniforms.flashLimit), 1) });
    material.transparent = true;
    material.blending = AdditiveBlending;
    material.side = DoubleSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -79;
    mesh.name = 'lightning';
    mesh.visible = false;
    let shown: unknown;
    return {
      object: mesh,
      reactive: { brightness: own.brightness },
      update() {
        const s = air.lightning.now;
        if (s?.ground && s !== shown) {
          const pieces = channelOf(s.seed, s.side, most);
          for (let k = 0; k < most; k++) {
            const q = pieces[k];
            ends.setXYZW(k, q?.a[0] ?? 0, q?.a[1] ?? 0, q?.b[0] ?? 0, q?.b[1] ?? 0);
            how.setXYZW(k, q?.wide ?? 0, q?.glow ?? 0, q?.order ?? 0, q?.level ?? 0);
          }
          ends.needsUpdate = how.needsUpdate = true;
        }
        shown = s;
        light.value = s?.ground ? air.boltNow : 0;
        down.value = 1.1 * Math.min(1, (s?.age ?? 0) / 0.05);
        mesh.visible = presence.value > 1e-3 && light.value > 0.004;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        g.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
