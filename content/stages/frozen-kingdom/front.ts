import { Group, type Material, type Mesh } from 'three/webgpu';
import { dot, float, max, mix, normalize, smoothstep, vec3 } from 'three/tsl';
import { asShown, disposeKinds, floatUniform, modelCopies, modelKinds, z, type ComponentFactory, type CopySurface } from '@prismfall/sdk';
import { EYE, ICE, f, gorgeOf, nearLit, releaseGorge, running, sideOf, tick, v3, type V3 } from './air';
import { BERG, FRONT, bergAt, placeOf } from './land';

const schema = z.object({
  /** Share of its light the ice keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const FRONT_FILE = '/content/shared/creatures/calving-front.glb';
const BERG_FILE = '/content/shared/creatures/svalbard-iceberg.glb';

/**
 * The glacier's front, a wall of ice across the whole gorge, and an iceberg the lake has frozen in:
 * both scanned from the air on Svalbard. The sun stands behind them, so it is the light that comes
 * through the ice one sees, and after a QUAD a light of its own that runs along the front.
 */
export const frontLayer: ComponentFactory<Params> = {
  type: 'iceFront',
  version: 1,
  description: 'A wall of glacier ice across the gorge and an iceberg in the lake; light goes through them.',
  schema,
  async create(ctx, p) {
    const g = gorgeOf(ctx);
    const group = new Group();
    group.name = 'front';
    const brightness = floatUniform(1);
    /** Light from inside the ice, which the bass breathes. */
    const glow = floatUniform(0);
    const [frontScene, bergScene] = await Promise.all([FRONT_FILE, BERG_FILE].map((file) => ctx.assets.loadGLTF(file)));
    const [front] = modelKinds(frontScene!.scene as never, { unit: 'metre', origin: 'keep' });
    const [berg] = modelKinds(bergScene!.scene as never, { unit: 'metre', origin: 'keep' });

    const light = (s: CopySurface, crest: number): V3 => {
      const from = v3(s.at.sub(vec3(EYE.x, EYE.y, EYE.z)));
      const dir = v3(normalize(from));
      const grey = f(dot(s.albedo, vec3(0.3, 0.6, 0.1)));
      // The scans were flown under a grey sky: the blue of the ice is deeper than they show it, and its snow whiter.
      const white = f(smoothstep(0.3, 0.62, grey));
      // Where the camera saw little it has painted the green of the sea on the ice: out with it.
      const sea = f(smoothstep(-0.012, 0.012, s.albedo.y.sub(s.albedo.z)));
      const seen = v3(mix(s.albedo, vec3(grey).mul(vec3(0.72, 1.02, 1.3)), sea));
      const ice = v3(max(mix(vec3(grey), seen, 1.9), 0).mul(mix(vec3(0.84, 1.06, 1.16), vec3(1.35, 1.34, 1.32), white)).mul(grey.mul(1.5).add(0.62)));
      // Thin at the crest and at every edge, thick below; snow lets nothing through.
      const grain = f(grey.mul(3.4).pow(1.5).min(1.5));
      // Down in the crevasses it is blue as well: there the light has gone a long way through the ice.
      const crevasse = f(smoothstep(0.3, 0.06, grey).mul(smoothstep(0.02, 0.3, s.rise)));
      const thin = f(smoothstep(crest * 0.7, crest * 1.04, s.rise).pow(1.4).mul(0.8).add(0.16).mul(grain).add(crevasse.mul(0.14)).mul(white.mul(-0.8).add(1)));
      const lit = nearLit(g, { albedo: ice, normal: s.normal, at: s.at, soft: 0.2, open: f(s.rise.mul(0.5).add(0.5).min(1).mul(crevasse.mul(-0.35).add(1))), thin: f(thin.mul(0.42)) });
      const inside = v3(g.light.color.through.mul(white.mul(-0.6).add(1)).mul(grain.mul(0.75).add(0.2)));
      // At night a little of the day is still in the ice: without it the wall would be a black bar.
      const kept = f(smoothstep(0.34, 0.08, g.day).mul(s.rise.mul(0.075).add(0.035)));
      const own = v3(inside.mul(running(g, f(s.at.x)).mul(1.5).add(glow.mul(0.5)).add(kept)));
      return asShown(v3(lit.add(own).mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.1);
    };

    const pieces = FRONT.slice(0, ctx.quality.detail === 'low' ? 4 : FRONT.length);
    const walls = modelCopies(
      [{ kind: front!, places: pieces.map((piece) => { const at = placeOf(piece); return { x: at.x, y: ICE - 3.2, z: at.z, yaw: at.yaw, scale: piece.scale }; }) }],
      { name: 'front', twoSided: true, light: (s) => light(s, 0.8) as never },
    );
    const spot = bergAt();
    const lone = modelCopies([{ kind: berg!, places: [{ x: spot.x, y: ICE - 0.7, z: spot.z, yaw: BERG.yaw, scale: BERG.scale }] }], {
      name: 'berg',
      twoSided: true,
      position: (n) => v3(vec3(n.home.x, n.home.y.sub(ICE).mul(BERG.tall).add(ICE), n.home.z)),
      light: (s) => light(s, 1.05) as never,
    });
    for (const copies of [walls, lone]) {
      copies.object.traverse((o) => {
        const m = (o as Mesh).material as Material | undefined;
        if (m?.userData) m.userData.ownNight = true;
      });
      group.add(copies.object);
    }
    return {
      object: group,
      reactive: { brightness, glow },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        walls.setPresence(v);
        lone.setPresence(v);
      },
      dispose() {
        walls.dispose();
        lone.dispose();
        disposeKinds([front!, berg!]);
        for (const file of [FRONT_FILE, BERG_FILE]) ctx.assets.release(file);
        releaseGorge(ctx);
      },
    };
  },
};
