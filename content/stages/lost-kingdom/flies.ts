import { AdditiveBlending, BufferAttribute, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, ZeroFactor } from 'three/webgpu';
import { attribute, exp, float, length, max, mix, mrt, positionGeometry, sin, smoothstep, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, seeded, z, zColor, type ComponentFactory } from '@game/sdk';
import { WAVES, airOf, f, releaseAir, v2, v3, v4, type Air, type F, type V3 } from './air';
import { aroundOf, inSight, type Around } from './flock';
import { colorOf } from './hours';
import { calmNode, inMirror, mirrorShows, seenFrom, spotOf, toWorld, type Sight } from './nodes';
import { BOARD_AHEAD, FAR, MOST } from './place';

const schema = z.object({
  /** Fireflies of the night, and motes that the sun finds in the morning, on a good graphics card. */
  flies: z.number().int().min(0).default(190),
  motes: z.number().int().min(0).default(170),
  brightness: z.number().min(0).default(1),
  /** Their light, and what it turns into when a cleared line runs through them. */
  color: zColor.default('#c4f04a'),
  woken: zColor.default('#4dffb0'),
});
type Params = z.infer<typeof schema>;

/** Where they live: middle and half the size of a place (metres of the site), and how many of a hundred. */
const HOMES = [
  // Over the ferns of the left bank, round the stela and the altar.
  { at: [-8.6, 1.5, 14.2], half: [4.2, 1.3, 4.6], share: 34 },
  // On the right bank, before the great trunk.
  { at: [8.1, 1.2, 10.4], half: [1.9, 0.9, 2], share: 14 },
  // Low over the pool.
  { at: [3.5, 0.7, 19.5], half: [10, 0.5, 6], share: 20 },
  // Under the trees behind it, up to the foot of the temple.
  { at: [-9, 3, 33], half: [11, 2.6, 6], share: 20 },
  // Beside the stream and before the gate.
  { at: [11, 6.2, 31.5], half: [5.5, 2.6, 2.6], share: 12 },
] as const;

/** One of them: its home, chance, and for a mote how fast it sinks. */
function lots(many: number, seed: number, day: boolean): { readonly homes: Float32Array; readonly chances: Float32Array } {
  const rand = seeded(seed);
  const [homes, chances] = [new Float32Array(many * 4), new Float32Array(many * 4)];
  const whole = HOMES.reduce((a, h) => a + h.share, 0);
  for (let k = 0; k < many; k++) {
    let left = ((k + rand()) / many) * whole;
    const home = HOMES.find((h) => (left -= h.share) < 0) ?? HOMES[0];
    const at = (c: 0 | 1 | 2): number => home.at[c] + home.half[c] * (rand() + rand() - 1);
    // Motes hang over the water, where the shafts of the sun come down.
    const [x, y, ahead] = day ? [-7 + 21 * rand(), 0.3 + 5.4 * rand() ** 1.4, 12.5 + 14 * rand()] : [at(0), Math.max(0.25, at(1)), at(2)];
    // None flies before the board.
    const beside = ahead < BOARD_AHEAD + 1 && Math.abs(x) < 3 ? Math.sign(x || 1) * 3.4 : x;
    homes.set([beside, y, ahead, rand()], k * 4);
    chances.set([rand(), rand(), rand(), rand()], k * 4);
  }
  return { homes, chances };
}

function cards(many: number, seed: number, day: boolean): InstancedBufferGeometry {
  const shape = new InstancedBufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  const { homes, chances } = lots(many, seed, day);
  shape.setAttribute('home', new InstancedBufferAttribute(homes, 4));
  shape.setAttribute('chance', new InstancedBufferAttribute(chances, 4));
  shape.instanceCount = many;
  return shape;
}

interface Own {
  readonly brightness: F;
  readonly presence: F;
  readonly color: V3;
  readonly woken: V3;
}

/** A small round light on a card: `size` metres to its edge, `glow` what it shines with. */
function lightOf(air: Air, around: Around, own: Own, sight: Sight, name: string, o: { readonly at: V3; readonly size: F; readonly glow: V3; readonly core: number }): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.name = sight === 'pool' ? `${name} in the pool` : name;
  const corner = v3(o.at.add(vec3(positionGeometry.x.mul(o.size), positionGeometry.y.mul(o.size), 0)));
  if (sight === 'pool') material.vertexNode = inMirror(corner);
  else material.positionNode = toWorld(seenFrom(corner));
  const seen = seenFrom(o.at);
  const free = f(varying(sight === 'pool' ? mirrorShows(around.mirror, o.at, 0.5) : inSight(around, seen, 0.5)));
  const q = v2(uv().mul(2).sub(1));
  const off = f(length(q));
  const round = f(exp(off.div(-0.2)).sub(Math.exp(-5)).max(0).mul(0.42).add(smoothstep(o.core * 0.35, o.core, off).oneMinus()));
  const dir = v3(seen.div(length(seen)));
  const color = v3(v3(varying(o.glow)).mul(round).mul(free).mul(own.brightness).mul(own.presence).mul(sight === 'pool' ? float(1) : calmNode(air, v3(varying(dir)))));
  material.colorNode = vec4(color, 1);
  if (sight === 'air') material.mrtNode = mrt({ emissive: vec4(color.mul(0.35), 1) });
  material.transparent = true;
  material.blending = AdditiveBlending;
  if (sight === 'pool') {
    // Light on top of what the mirror shows: it must not say that something stands there.
    material.blending = CustomBlending;
    [material.blendSrc, material.blendDst, material.blendSrcAlpha, material.blendDstAlpha] = [OneFactor, OneFactor, ZeroFactor, OneFactor];
  }
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** A firefly: it wanders about its home, glows up and goes out again; the light of a cleared line runs through all of them. */
function flyMaterial(air: Air, around: Around, own: Own, sight: Sight): MeshBasicNodeMaterial {
  const [home, chance] = [v4(attribute<'vec4'>('home', 'vec4')), v4(attribute<'vec4'>('chance', 'vec4'))];
  const t = f(air.u.time);
  const slow = f(t.mul(chance.x.mul(0.1).add(0.13)));
  const wander = v3(vec3(bakedNoise(v3(vec3(slow, home.w.mul(31), 1.3))), bakedNoise(v3(vec3(slow, home.w.mul(31), 7.7))).mul(0.6), bakedNoise(v3(vec3(slow, home.w.mul(31), 13.1)))).mul(1.5));
  const quick = v3(vec3(sin(t.mul(1.9).add(chance.y.mul(40))), sin(t.mul(2.7).add(chance.z.mul(40))).mul(0.8), 0).mul(0.05));
  const moved = v3(home.xyz.add(wander).add(quick));
  const at = v3(vec3(moved.x, moved.y.max(0.12), moved.z));
  // It rises to its brightest in a tenth of its time and fades slowly.
  const beat = f(t.div(chance.w.mul(3).add(2.6)).add(chance.y).fract());
  const shines = f(smoothstep(0, 0.07, beat).mul(exp(beat.sub(0.07).max(0).mul(-7))).mul(0.95).add(0.05));
  let woken = f(float(0));
  const from = f(length(at.sub(vec3(0, 0, BOARD_AHEAD))));
  for (let k = 0; k < WAVES; k++) {
    const wave = v4(air.u.waves.element(k));
    woken = f(max(woken, exp(from.sub(wave.x).div(air.p.wave.wide * 0.6).pow(2).negate()).mul(wave.y)));
  }
  const night = f(air.u.amount.flies);
  const glow = v3(own.color.mul(shines).add(own.woken.mul(woken.min(1.3))).mul(night).mul(chance.z.mul(0.5).add(0.6)));
  return lightOf(air, around, own, sight, 'fireflies', { at, size: f(at.z.mul(0.0052).add(0.055).mul(woken.min(1).mul(0.35).add(1))), glow, core: 0.13 });
}

/** A mote: it hangs in the morning air and shines while it is in a shaft of the sun. */
function moteMaterial(air: Air, around: Around, own: Own): MeshBasicNodeMaterial {
  const [home, chance] = [v4(attribute<'vec4'>('home', 'vec4')), v4(attribute<'vec4'>('chance', 'vec4'))];
  const t = f(air.u.time);
  const slow = f(t.mul(0.09).add(chance.x.mul(9)));
  const sinks = f(home.y.sub(t.mul(chance.y.mul(0.05).add(0.02))).div(5.8).fract().mul(5.8));
  const at = v3(vec3(home.x.add(bakedNoise(v3(vec3(slow, home.w.mul(23), 2.1))).mul(1.3)), sinks.add(bakedNoise(v3(vec3(slow, home.w.mul(23), 9.2))).mul(0.5)).max(0.05), home.z.add(bakedNoise(v3(vec3(slow, home.w.mul(23), 15.4))).mul(1.1))));
  const seen = seenFrom(at);
  const spot = spotOf(FAR, f(seen.x.div(at.z)), f(seen.y.div(at.z)));
  const hung = v3(v4(texture(around.hanging, spot).level(float(0))).rgb);
  const shaft = f(hung.x.mul(hung.x).mul(air.u.gate).add(hung.y.mul(hung.y).mul(air.u.morning).mul(1.6)).mul(MOST.air).mul(6).min(1));
  const turns = f(sin(t.mul(chance.z.mul(1.6).add(0.7)).add(chance.w.mul(40))).mul(0.5).add(0.5).pow(3).mul(0.75).add(0.25));
  const day = f(mix(float(0), float(1), air.u.gate.add(air.u.morning).min(1)));
  const glow = v3(v3(air.u.color.key).mul(shaft.add(0.06)).mul(turns).mul(day).mul(0.6));
  return lightOf(air, around, own, 'air', 'motes', { at, size: f(at.z.mul(0.0021).add(0.012)), glow, core: 0.34 });
}

/** Fireflies over the banks and the pool at night, motes in the shafts of the morning sun. */
export const fliesLayer: ComponentFactory<Params> = {
  type: 'kingdomFlies',
  version: 1,
  description: 'Fireflies that glow over the banks and in the pool’s mirror at night, and take up the light of every cleared line; motes that the morning sun finds in the air.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const around = await aroundOf(ctx, air);
    const turned = { brightness: floatUniform(p.brightness), presence: floatUniform(1) };
    const own: Own = { brightness: f(turned.brightness), presence: f(turned.presence), color: v3(uniform(colorOf(p.color))), woken: v3(uniform(colorOf(p.woken))) };
    const share = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const [flies, motes] = [Math.round(p.flies * share), Math.round(p.motes * share)];
    const group = new Group();
    group.name = 'flies';
    const made: Mesh[] = [];
    const add = (shape: InstancedBufferGeometry, material: MeshBasicNodeMaterial, to: { add(o: Mesh): unknown }): Mesh => {
      const mesh = new Mesh(shape, material);
      mesh.name = `${material.name}:particles`;
      mesh.frustumCulled = false;
      mesh.renderOrder = -10;
      to.add(mesh);
      made.push(mesh);
      return mesh;
    };
    const [night, day] = [cards(Math.max(1, flies), 41, false), cards(Math.max(1, motes), 67, true)];
    const dark = [add(night, flyMaterial(air, around, own, 'air'), group)];
    if (ctx.quality.detail !== 'low') dark.push(add(night, flyMaterial(air, around, own, 'pool'), air.mirrored));
    const bright = add(day, moteMaterial(air, around, own), group);
    return {
      object: group,
      reactive: { brightness: turned.brightness },
      update() {
        for (const mesh of dark) mesh.visible = flies > 0 && turned.presence.value > 1e-3 && air.u.amount.flies.value > 0.01;
        bright.visible = motes > 0 && air.u.gate.value + air.u.morning.value > 0.01;
      },
      setPresence(v) {
        turned.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of made) {
          mesh.removeFromParent();
          (mesh.material as MeshBasicNodeMaterial).dispose();
        }
        night.dispose();
        day.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
