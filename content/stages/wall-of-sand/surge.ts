import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, max, mix, normalize, positionLocal, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, PLAIN, airOf, as, asShown, dustColor, f, inDust, lumpNode, releaseAir, sideOf, tick, v3, type F, type V3 } from './shared';

const schema = z.object({
  /** Units the surge stands high, and across one of its billows. */
  height: z.number().positive().default(24),
  lump: z.number().positive().default(17),
  /** Sheets it is made of, one behind the other, and units between two of them. */
  sheets: z.number().int().min(1).max(5).default(3),
  apart: z.number().min(0).default(9),
  /** Share of its light it keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.34),
});
type Params = z.infer<typeof schema>;

/** Points across one sheet. */
const ACROSS = 72;

/**
 * What a QUAD lets loose: a bank of dust breaks out of the wall's foot and rolls over the whole plain
 * towards the viewer, over the wreck and the palms, which are gone for a moment and stand there again;
 * shortly before it would reach the board it has thinned out, and only its wind arrives.
 */
export const surgeLayer: ComponentFactory<Params> = {
  type: 'sandstormSurge',
  version: 1,
  description: 'The bank of dust that a QUAD sends rolling over the plain.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const sheets = ctx.quality.detail === 'low' ? Math.min(2, p.sheets) : p.sheets;

    // The sheets as strips: across (-1..1), up (0..1), and which one of them. The far ones come first.
    const [positions, index]: number[][] = [[], []];
    for (let k = sheets - 1; k >= 0; k--)
      for (let i = 0; i <= ACROSS; i++) {
        const at = positions!.length / 3;
        positions!.push((i / ACROSS) * 2 - 1, 0, k, (i / ACROSS) * 2 - 1, 1, k);
        if (i < ACROSS) index!.push(at, at + 2, at + 3, at, at + 3, at + 1);
      }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions!), 3));
    geometry.setIndex(index!);

    const material = new MeshBasicNodeMaterial();
    material.positionNode = Fn(() => {
      const q = positionLocal;
      const away = f(u.surge.add(q.z.mul(p.apart)));
      const x = f(q.x.mul(away.mul(1.35).add(40)));
      // Its front is no ruler: it runs ahead here and stays behind there.
      const bow = f(bakedNoise(v3(vec3(x.div(110), q.z.mul(0.37), u.boil.mul(0.05)))).mul(26));
      return vec3(x, float(PLAIN - 1.5).add(q.y.mul(p.height * 1.3 + 1.5)), float(EYE.z).sub(away).add(bow));
    })();

    material.colorNode = Fn(() => {
      const at = v3(positionWorld);
      const h = f(at.y.sub(PLAIN));
      const away = f(float(EYE.z).sub(at.z));
      // The billows roll up its face while it comes on.
      const roll = f(u.time.mul(7.5));
      const q = v3(vec3(at.x.div(p.lump), h.sub(roll).div(p.lump * 1.05), at.z.div(p.lump * 2.2)));
      const lumps = (o: V3): F => f(as<F>(lumpNode(air, o).x).mul(0.66).add(lumpNode(air, v3(o.mul(2.3).add(vec3(1.3, roll.div(p.lump).mul(-0.4), 0.7)))).x.mul(0.34)));
      const b = lumps(q);
      const lee = lumps(v3(q.add(vec3(u.light.x, u.light.y, 0).mul(0.3))));
      const crest = f(bakedNoise(v3(vec3(at.x.div(52), 3.1, at.z.div(160)))).mul(0.55).add(0.74).mul(u.surgeHigh).mul(p.height));
      const deep = f(crest.sub(h).div(p.height).add(b.sub(0.62).mul(0.6)));
      const thick = f(smoothstep(0, 0.3, deep));
      // Lit from the side like the wall it comes from; at night the lightning behind it shines through its rim.
      const lit = f(b.sub(lee).mul(1.9).add(0.5).clamp(0, 1).mul(b.mul(0.7).add(0.3)));
      const up = f(smoothstep(-0.2, 1, h.div(max(crest, 1))));
      let color: V3 = v3(mix(u.color.shade.mul(1.7), u.color.lit, lit.mul(0.85).add(0.08)).mul(up.mul(0.6).add(0.45)));
      const rim = f(exp(deep.mul(-5)).mul(u.shine.min(1.2)).mul(0.22));
      color = v3(color.add(u.color.glow.mul(rim)));
      color = v3(mix(color, dustColor(air, v3(normalize(at.sub(cameraPosition)))), smoothstep(5, 0, h).mul(0.35)));
      color = v3(inDust(air, color, at).mul(mix(float(p.calm), 1, sideOf(at, 9, 23))));
      const near = f(smoothstep(36, 60, away));
      // It drags its foot: no line where it meets the ground.
      const foot = f(smoothstep(0, 7, h.add(b.mul(4)).sub(0.5)).mul(0.92).add(0.08));
      return vec4(asShown(v3(color.mul(brightness))), thick.mul(near).mul(foot).mul(smoothstep(0, 0.12, u.surgeHigh)).mul(0.9).mul(u.here).mul(presence));
    })();
    material.transparent = true;
    material.depthWrite = false;
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);

    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.name = 'surge';
    return {
      object: mesh,
      reactive: { brightness },
      update(frame) {
        tick(ctx, air, frame);
        mesh.visible = u.surgeHigh.value > 0.004 && presence.value > 0.002;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        releaseAir(ctx);
      },
    };
  },
};
