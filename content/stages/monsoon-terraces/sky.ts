import { BackSide, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { attribute, dot, exp, float, fract, mix, mrt, normalize, positionWorld, positionWorldDirection, screenCoordinate, uniform, vec2, vec3, vec4, cameraPosition } from 'three/tsl';
import { bakedNoise, clearFront, frameUniforms, Noise2, type ComponentFactory } from '@prismfall/sdk';
import { skySchema, type SkyParams } from './light';
import { calmHour, calmNode, clock, hourColor, hushed, mistLight, now, sideOf, skyNode, tint, written } from './nodes';
import { EYE } from './terraces';
import { as, valley, type F, type V3, type V4 } from './valley';

type Range = SkyParams['ranges'][number];

/** Height of a range's crest at an azimuth, in degrees above the horizon. */
export function crestAt(range: Range, noise: Noise2, azimuth: number): number {
  let ridged = 0;
  let round = 0;
  let amp = 1;
  let f = range.peaks / 100;
  let sum = 0;
  for (let o = 0; o < 5; o++) {
    const n = noise.get(azimuth * f + o * 17.3 + 60, o * 7.7 + 0.5) * 1.6;
    ridged += (1 - 2 * Math.min(1, Math.abs(n))) * amp;
    round += n * amp;
    sum += amp;
    amp *= 0.47;
    f *= 2.07;
  }
  const shape = (ridged * range.sharp + round * (1 - range.sharp)) / sum;
  return range.crest + range.relief * shape + range.middle * Math.exp(-((azimuth + 2) * (azimuth + 2)) / 190);
}

/** The ranges as one strip each: position; and (height below the crest in units, haze at crest, haze at foot, number of the range). */
export function rangeMesh(ranges: readonly Range[], columns: number): { position: Float32Array; ridge: Float32Array; index: Uint32Array } {
  const n = ranges.length * (columns + 1) * 2;
  const position = new Float32Array(n * 3);
  const ridge = new Float32Array(n * 4);
  const index = new Uint32Array(ranges.length * columns * 6);
  let vtx = 0;
  let idx = 0;
  ranges.forEach((range, ri) => {
    const noise = new Noise2(range.seed * 101 + 7);
    const first = vtx;
    const foot = EYE.y - Math.tan((9 * Math.PI) / 180) * range.distance;
    for (let i = 0; i <= columns; i++) {
      const az = -96 + (192 * i) / columns;
      const a = (az * Math.PI) / 180;
      const top = EYE.y + Math.tan((crestAt(range, noise, az) * Math.PI) / 180) * range.distance;
      const x = EYE.x + Math.sin(a) * range.distance;
      const z = EYE.z - Math.cos(a) * range.distance;
      for (const y of [foot, top]) {
        position.set([x, y, z], vtx * 3);
        ridge.set([top - y, range.haze[0], range.haze[1], ri], vtx * 4);
        vtx++;
      }
    }
    for (let i = 0; i < columns; i++) {
      const a = first + i * 2;
      index.set([a, a + 3, a + 1, a, a + 2, a + 3], idx);
      idx += 6;
    }
  });
  return { position, ridge, index };
}

/**
 * The sky over the valley and the mountains across it. The dome is the light everything else in this
 * world is lit and mirrored by; the mountains are layers that stand dark at their crests and are
 * lost in mist at their feet. Two draw calls.
 */
export const monsoonSky: ComponentFactory<SkyParams> = {
  type: 'monsoonSky',
  version: 1,
  description: 'Monsoon sky from night to day: moon and stars between drifting clouds, a dawn from one side, silver light, and ranges in mist.',
  schema: skySchema,
  create(ctx, p) {
    const v = valley(ctx);
    v.look = p;
    const u = { light: uniform(1), presence: uniform(1) };
    const group = new Group();

    const dir = as<V3>(normalize(positionWorldDirection));
    const sky = skyNode(v, p, dir, now, { octaves: ctx.quality.detail === 'low' ? 3 : 4, stars: true });
    // A big clear lifts the light low over the hills as its front arrives there.
    const flat = as<V3>(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-3))));
    const arrived = clearFront(as<V3>(frameUniforms.waveOrigin.add(flat.mul(420))));
    const low = exp(dir.y.max(0).div(-0.13));
    const [toDawn, toDay] = now;
    const lifted = sky.color.mul(u.light).add(hourColor(p, 'horizon', now).mul(arrived.mul(low).mul(0.16)).mul(calmNode(p, sideOf(dir), calmHour)));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0018);
    const dome = new MeshBasicNodeMaterial();
    dome.name = 'monsoon sky';
    dome.side = BackSide;
    dome.depthWrite = false;
    dome.fog = false;
    dome.colorNode = vec4(written(as<V3>(lifted.add(grain).max(0))).mul(u.presence), 1);
    dome.mrtNode = mrt({ emissive: vec4(sky.discs.mul(0.42).mul(u.presence), 1) });
    const domeMesh = new Mesh(new SphereGeometry(900, 48, 24), dome);
    // After the land, the water and the ranges (all solid): the sky is only worked out where it is seen.
    domeMesh.renderOrder = -4;
    domeMesh.frustumCulled = false;
    group.add(domeMesh);

    const shapes = rangeMesh(p.ranges, ctx.quality.detail === 'low' ? 380 : 900);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(shapes.position, 3));
    geometry.setAttribute('ridge', new BufferAttribute(shapes.ridge, 4));
    geometry.setIndex(new BufferAttribute(shapes.index, 1));
    const ridge = as<V4>(attribute<'vec4'>('ridge', 'vec4'));
    const at = as<V3>(positionWorld);
    const level = as<V3>(normalize(vec3(at.x.sub(cameraPosition.x), 0, at.z.sub(cameraPosition.z))));
    // Mist lies in the folds and climbs them, slowly.
    const wisps = bakedNoise(vec3(at.x.mul(0.011).add(clock.mul(0.012)), at.y.mul(0.03).sub(clock.mul(0.009)), ridge.w.mul(9)))
      .mul(0.6)
      .add(bakedNoise(vec3(at.x.mul(0.031).add(clock.mul(0.02)), at.y.mul(0.07).sub(clock.mul(0.017)), ridge.w.mul(9).add(4))).mul(0.3));
    const sunk = as<F>(exp(ridge.x.mul(-0.036)).oneMinus());
    const haze = as<F>(mix(ridge.y, ridge.z, sunk).add(wisps.mul(0.2).mul(sunk.mul(0.8).add(0.2))).clamp(0, 1));
    const folds = bakedNoise(vec3(at.x.mul(0.05), ridge.x.mul(0.017), ridge.w.mul(5))).mul(0.4).add(0.9);
    const rock = as<V3>(mix(tint(p.rock[0]), tint(p.rock[1]), toDay.max(toDawn.mul(0.35))).mul(folds).mul(hushed(v, p)).mul(calmNode(p, sideOf(level), calmHour).mul(0.5).add(0.5)));
    // Farther ranges go over into the light of the sky behind them, nearer ones into the valley's mist.
    const veil = mix(mistLight(v, p, level), hourColor(p, 'horizon', now).mul(calmNode(p, sideOf(level), calmHour)).mul(hushed(v, p)), ridge.w.mul(0.13).add(0.04).mul(toDawn.mul(-0.6).add(1).max(toDay)));
    const mountains = new MeshBasicNodeMaterial();
    mountains.name = 'monsoon ranges';
    mountains.fog = false;
    mountains.colorNode = vec4(written(as<V3>(mix(rock, veil, haze))).mul(u.presence), 1);
    mountains.mrtNode = mrt({ emissive: vec4(float(0), 0, 0, 1) });
    const ranges = new Mesh(geometry, mountains);
    ranges.renderOrder = -12;
    ranges.frustumCulled = false;
    group.add(ranges);

    return {
      object: group,
      reactive: { light: u.light },
      setPresence(value) {
        u.presence.value = value;
      },
      dispose() {
        for (const m of [domeMesh, ranges]) {
          m.geometry.dispose();
          m.material.dispose();
        }
      },
    };
  },
};
