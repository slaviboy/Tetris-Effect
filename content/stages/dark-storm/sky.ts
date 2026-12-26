import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, float, mix, mrt, normalize, positionWorld, smoothstep, vec4 } from 'three/tsl';
import { asShown, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { f, galeOf, hazeColour, releaseGale, sideOf, tick, v3, type V3 } from './air';
import { cloudsOf, curtains, rainbow, releaseClouds, skyColour } from './clouds';
import { BOW, along } from './hours';
import { EYE } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.62),
  /** Times the light of the bow in the rain. */
  bow: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;

/** The sky of the storm: its low roof with the lightning inside it, and in the morning its back, with the rain under it and the bow in the rain. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'stormSky',
  version: 2,
  description: 'The sky of the storm: a low roof of cloud lit by lightning from inside, which draws away towards morning and shows its towers in the first sun, with rain under them and a rainbow in the rain.',
  schema,
  create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const clouds = cloudsOf(ctx, g);
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const bow = floatUniform(0);
    let bowGain = 1;

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    let sky: V3 = skyColour(g, clouds, dir);
    // Sheets of rain under the clouds: dark before a bright sky, pale where the sun is on them.
    const sheet = f(curtains(g, dir).mul(mix(float(0.5), 0.62, g.passed)));
    const wet = v3(mix(c.dark.mul(1.15), hazeColour(g, dir), mix(float(0.5), 0.72, g.day)));
    sky = v3(mix(sky, wet, sheet));
    sky = v3(sky.add(rainbow(g, dir).mul(c.sun).mul(bow).mul(smoothstep(-0.012, 0.03, dir.y))));

    const shown = v3(sky.max(0).mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.name = 'storm-sky';
    material.colorNode = vec4(asShown(shown, 1.08).mul(presence), 1);
    material.mrtNode = mrt({ emissive: vec4(c.flash.mul(g.skyFlash).mul(0.02).mul(presence), 1) });
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    const group = new Group();
    group.add(dome);

    return {
      object: group,
      reactive: {
        exposure,
        /** The light of the bow. */
        bow: {
          get value() {
            return bowGain;
          },
          set value(v: number) {
            bowGain = v;
          },
        },
        /** How brightly the lightning lights the clouds. */
        flash: {
          get value() {
            return g.flashGain;
          },
          set value(v: number) {
            g.flashGain = Math.max(0, v);
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        clouds.update(frame.dt);
        bow.value = 0.115 * p.bow * Math.max(0, bowGain) * along(BOW, g.day.value);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        releaseClouds(ctx);
        releaseGale(ctx);
      },
    };
  },
};
