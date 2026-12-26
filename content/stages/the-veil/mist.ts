import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending } from 'three/webgpu';
import { exp, float, mix, mrt, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { dawned, f, lampGlow, lampLight, mistColour, releaseWood, seenAt, sideOf, through, tick, v3, woodOf, type F } from './air';
import { EYE, SCALE, WATER } from './place';
import { SLICES, curtainOrder } from './wood';

const schema = z.object({
  /** How much mist hangs between the slices of the wood. */
  thick: z.number().min(0).max(1).default(0.72),
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

/** The curtains: metres away, how high the mist reaches in them (metres), how large its drifts are, and how fast it goes by. */
export const CURTAINS = [
  { away: 41, high: 2.6, size: 13, pace: 0.55, share: 0.62 },
  { away: 61, high: 4.4, size: 21, pace: 0.8, share: 0.85 },
  { away: 85, high: 6.2, size: 28, pace: -0.5, share: 0.95 },
  { away: 117, high: 8.5, size: 40, pace: 0.7, share: 1 },
  { away: 164, high: 13, size: 58, pace: -0.6, share: 1 },
  { away: 234, high: 20, size: 80, pace: 0.8, share: 1 },
] as const;

/** A strip that stands on the water round the viewer: `away` metres from the eye, fifty-five degrees to each side. */
function strip(away: number, high: number): BufferGeometry {
  const parts = 48;
  const position = new Float32Array((parts + 1) * 6);
  const index: number[] = [];
  for (let i = 0; i <= parts; i++) {
    const at = ((i / parts) * 2 - 1) * ((55 * Math.PI) / 180);
    const [x, z1] = [EYE.x + Math.sin(at) * away * SCALE, EYE.z - Math.cos(at) * away * SCALE];
    position.set([x, WATER, z1, x, WATER + high * SCALE, z1], i * 6);
    if (i < parts) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

/** The mist that lies over the water in drifts and hangs between the slices of the wood: each curtain goes its own way, and a line opens one after the other. */
export const mistLayer: ComponentFactory<Params> = {
  type: 'veilMist',
  version: 3,
  description: 'Curtains of mist between the slices of the wood, drifting each at its own pace; a line opens one after the other.',
  schema,
  create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'mist';
    const presence = floatUniform(1);
    const thick = floatUniform(p.thick);
    /** How restless its drifts are; the music leads it. */
    const stir = floatUniform(1);
    const detail = ctx.quality.detail;
    const materials: MeshBasicNodeMaterial[] = [];
    CURTAINS.forEach((curtain, i) => {
      // The lowest setting keeps the three that do most.
      if (detail === 'low' && i % 2 === 0) return;
      const seen = seenAt(v3(positionWorld));
      const m = seen.at;
      const along = f(m.x.sub(g.wind.x.mul(curtain.pace / 0.62)));
      const q = v3(vec3(along.div(curtain.size), m.y.div(curtain.size * 0.42).sub(g.time.mul(0.012)).add(i * 3.7), g.time.mul(0.022).add(i * 1.9)));
      const wave = f(bakedNoise(q).mul(stir));
      const bent = v3(q.mul(2.3).add(vec3(wave.mul(0.8), wave.mul(0.35), 4.1)));
      const small = f(bakedNoise(bent).mul(0.5).add(detail === 'low' ? float(0) : bakedNoise(v3(bent.mul(2.4).add(7.7))).mul(0.24)));
      const body = f(wave.mul(0.85).add(small).add(0.42));
      // Thick at the water, torn at its upper edge.
      const h = f(m.y.max(0));
      const top = f(smoothstep(curtain.high * 2.6, curtain.high * 0.5, h.sub(body.mul(curtain.high * 1.1))));
      const fall = f(exp(h.div(-curtain.high)));
      // Nothing of it stands on the water like a wall: there the drifts of `inMist` go on.
      const foot = f(smoothstep(0, curtain.high * 0.3, h));
      // A front of clear air takes it away as soon as it has come through.
      const open = f(smoothstep(curtain.away - 9, curtain.away + 9, g.front).mul(g.gone).oneMinus());
      const share: F = f(smoothstep(0.02, 0.85, body).mul(top).mul(fall).mul(foot).mul(open).mul(g.mist.min(1.3)).mul(thick).mul(curtain.share));
      const veil = v3(mistColour(g, seen.dir));
      // It is white itself: it takes the light a little better than the thin air before it, and the lights over the water shine into it.
      const lit = v3(veil.mul(1.16).add(c.halo.mul(mix(float(0.03), 0.06, dawned(g)))).add(lampLight(g, m, v3(seen.dir.negate()), 1).mul(0.34)));
      const color = v3(mix(veil, lit, through(g, seen)).add(lampGlow(g, seen.dir, seen.far)));
      const alpha = f(share.mul(presence).clamp(0, 0.96));
      const material = new MeshBasicNodeMaterial();
      material.name = `curtain-${curtain.away}`;
      material.colorNode = vec4(asShown(v3(color.mul(mix(float(p.calm), 1, sideOf(seen.dir)))), 1.08), alpha);
      material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
      material.transparent = true;
      material.depthWrite = false;
      material.blending = NormalBlending;
      material.side = DoubleSide;
      material.fog = false;
      material.userData.ownNight = true;
      materials.push(material);
      const mesh = new Mesh(strip(curtain.away, curtain.high * 3), material);
      mesh.name = material.name;
      mesh.renderOrder = curtainOrder(SLICES.findIndex((s) => s > curtain.away));
      mesh.frustumCulled = false;
      group.add(mesh);
    });
    return {
      object: group,
      reactive: {
        thick,
        stir,
        /** The haze of the whole wood. */
        haze: {
          get value() {
            return g.mistGain;
          },
          set value(v: number) {
            g.mistGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        group.traverse((o) => (o as Mesh).geometry?.dispose());
        for (const m of materials) m.dispose();
        releaseWood(ctx);
      },
    };
  },
};
