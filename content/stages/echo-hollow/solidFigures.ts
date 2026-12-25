import { Color, DoubleSide, Group, InstancedBufferAttribute, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3, Box3, type BufferGeometry, type Material, type Mesh, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cross, dFdx, dFdy, dot, float, max, mix, normalize, normalWorld, positionWorld, pow, smoothstep, texture, uv, varying, vec3 } from 'three/tsl';
import { floatUniform, z, type EnvironmentComponent, type EnvironmentContext } from '@prismfall/sdk';
import { litAt, settled } from './colony';
import { answering, pulseLight } from './echo';
import { EYE } from './field';
import type { FigureParams } from './figures';
import { bodiesOf, flickering, footOf, standing, type Stand } from './placing';
import { carried, inTheCave, towards, zStone, type StoneTune } from './stone';
import { cast, echoLight, lit, release, returned, unmirror, type F, type Hollow, type V3, type V4 } from './shared';

/**
 * The real things of the cave as they are: whole models with their own pictures, lit by the same
 * light as the rock they stand on (`inTheCave`). Crystals are the one thing that gives light: they
 * hold what an echo brings them, ring on with it and light the stone round them.
 */

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const zReal = z.object({
  made: z.enum(['stone', 'wood', 'crystal']).default('stone'),
  /** How bright its own picture is taken, and what colour lies over it. */
  light: z.number().min(0).max(8).default(1.5),
  tint: zHex.default('#ffffff'),
  /** How much of its own colour it keeps: coloured light on brown stone would come out dark red, where the pale rock round it is rose. */
  hue: z.number().min(0).max(1).default(1),
  gloss: z.number().min(0).max(4).default(0.6),
  /** Crystal: its colour in the depth, in the body and at its lit edges. */
  colors: z.tuple([zHex, zHex, zHex]).default(['#0d1f9c', '#2f86ff', '#cdf4ff']),
  /** Crystal: its light at rest at night and by day, and how much an echo gives it. */
  rest: z.tuple([z.number(), z.number()]).default([0.42, 0.6]),
  rings: z.number().min(0).max(8).default(1.1),
  /** Crystal: the light it throws on what is near. */
  throws: z.number().min(0).max(8).default(1.5),
});

const rgb = (hex: string): V3 => {
  const c = new Color(hex);
  return cast<V3>(vec3(c.r, c.g, c.b));
};

export function solidFigures(ctx: EnvironmentContext, h: Hollow, p: FigureParams, scene: Object3D): EnvironmentComponent {
  const lake = h.options.lake;
  const look = p.real;
  const box = new Box3().setFromObject(scene, true);
  const stands: Stand[] = p.places.map((place) => {
    const foot = footOf(place, h.cave);
    return { place, foot, to: standing(place, foot, box.min.toArray(), box.max.toArray()) };
  });
  const u = { glow: floatUniform(1), answer: floatUniform(1), there: floatUniform(1), flame: floatUniform(1) };
  const tune: StoneTune = { open: cast<F>(float(0)), answer: cast<F>(u.answer), glow: cast<F>(float(1)), memory: cast<F>(float(1)) };
  const stone = zStone.parse({ gloss: look.gloss });
  const eye = vec3(EYE.x, EYE.y, EYE.z);
  const born = p.from > 0 ? lit(h, cast<F>(float(p.from))) : cast<F>(float(1));
  const rings = p.rings.light > 0 ? p.rings : undefined;

  const materials: MeshBasicNodeMaterial[] = [];
  const shapes: BufferGeometry[] = [];
  const paint = (part: Mesh): Material => {
    const source = part.material as Material & { map?: Texture | null; color?: Color };
    const m = new MeshBasicNodeMaterial();
    m.name = `echo-figures:${look.made}`;
    m.fog = false;
    m.side = DoubleSide;
    m.userData.ownNight = true;
    materials.push(m);
    const about = cast<V4>(attribute('about', 'vec4'));
    const image = cast<F>(about.x);
    const at = cast<V3>(positionWorld);
    const real = cast<V3>(varying(unmirror(at, lake)));
    const echoes = carried(echoLight(h, unmirror(at, lake), undefined, rings));
    const toEye = cast<V3>(normalize(eye.sub(at)));
    const upright = (n: V3): V3 => cast<V3>(vec3(n.x, mix(n.y, n.y.negate(), image), n.z));
    const map = source.map ?? null;
    const own = cast<V3>(map ? texture(map, uv()).rgb : rgb('#ffffff')).mul(source.color ? vec3(source.color.r, source.color.g, source.color.b) : vec3(1, 1, 1));
    // A thing ends at the water, and so does its image.
    m.maskNode = at.y.sub(lake).mul(image.mul(-2).add(1)).greaterThan(-0.02) as unknown as typeof m.maskNode;
    // How far up the thing a place is: its foot stands in its own shadow.
    const up = real.y.sub(about.z).div(about.w).clamp(0, 1);
    const across = at.x.sub(EYE.x).div(eye.z.sub(at.z).max(1)).abs();
    const calm = smoothstep(0.2, 0.37, across).mul(0.7).add(0.3);

    if (p.lamp && /glass|flame|light/i.test(source.name)) {
      // The lantern's own light.
      const f = rgb(p.lamp.color);
      m.colorNode = f.mul(p.lamp.flame).mul(u.flame).mul(mix(float(1), returned(at), image)).mul(born).mul(u.there);
      return m;
    }
    if (look.made === 'crystal') {
      const flat = towards(cast<V3>(normalize(cross(dFdx(at), dFdy(at)))), toEye);
      const n = upright(flat);
      const facing = dot(flat, toEye).max(0);
      const bright = dot(own, vec3(0.3, 0.45, 0.25));
      const rim = pow(facing.oneMinus(), 2.6);
      const facet = max(dot(n, normalize(vec3(-0.6, 0.62, 0.5))), 0);
      // One looks into it: where a face is turned to the eye its depth is seen, at the edges the light it holds.
      const t = bright.mul(1.15).add(rim.mul(0.55)).add(facet.mul(facet).mul(0.42)).add(up.mul(0.16));
      const [deep, body, edge] = look.colors.map(rgb) as [V3, V3, V3];
      const color = mix(mix(deep, body, smoothstep(0.02, 0.42, t)), edge, smoothstep(0.55, 1.25, t));
      const heard = echoes.light.mul(p.echo).mul(look.rings).mul(u.answer);
      const strength = mix(float(look.rest[0]), float(look.rest[1]), h.u.day).add(heard.div(heard.mul(0.45).add(1))).mul(u.glow);
      const shade = mix(float(0.35), float(1), smoothstep(0, 0.3, up));
      const gleam = pow(max(dot(n, normalize(normalize(vec3(-0.5, 0.75, 0.45)).add(vec3(toEye.x, mix(toEye.y, toEye.y.negate(), image), toEye.z)))), 0), 90);
      m.colorNode = color
        .mul(t.mul(1.1).add(0.22))
        .mul(shade)
        .add(edge.mul(gleam).mul(1.4))
        .mul(strength)
        .mul(calm)
        .mul(mix(float(1), returned(at), image))
        .mul(born)
        .mul(u.there);
      return m;
    }
    const n = cast<V3>(normalize(upright(towards(cast<V3>(normalWorld), toEye))));
    const near = cast<F>(mix(float(0.45), float(1), smoothstep(0, 0.22, up)));
    m.colorNode = inTheCave(h, stone, tune, echoes, { at, real, image, normal: n, albedo: cast<V3>(mix(vec3(dot(own, vec3(0.34, 0.33, 0.33))), own, look.hue).mul(rgb(look.tint)).mul(look.light)), near, wide: cast<F>(near.mul(0.8)), key: cast<F>(float(0.8)), gloss: cast<F>(dot(own, vec3(0.6, 0.6, 0.6)).add(0.3)), worms: cast<F>(about.y) }, [0.2, 0.37, 0.34])
      .mul(born)
      .mul(u.there);
    return m;
  };

  const bodies = bodiesOf(scene, stands, {
    name: 'echo-figures:solid',
    mirror: p.mirror,
    lake,
    bob: p.bob,
    material: paint,
    geometry(shape) {
      // Whether a copy is an image, the glow-worms round it, where its foot is and how tall it is.
      const g = shape.clone();
      const stances = stands.flatMap((s) => (p.mirror ? [0, 1] : [0]).flatMap((image) => [image, settled(h.colonies, s.place.at[0], s.foot + s.place.size / 2, s.place.at[1]), s.foot, tall(s)]));
      g.setAttribute('about', new InstancedBufferAttribute(Float32Array.from(stances), 4));
      shapes.push(g);
      return g;
    },
  });
  function tall(s: Stand): number {
    return Math.max(0.1, new Box3().copy(box).applyMatrix4(s.to).max.y - s.foot);
  }
  const object = new Group();
  object.name = 'echo-figures';
  object.add(...bodies.meshes);

  // Crystals take their places among what glows.
  const taken = look.made === 'crystal' ? stands.slice(0, h.glows.length - h.glowing).map((s) => ({ slot: h.glows[h.glowing++]!, at: new Vector3(s.place.at[0], s.foot + tall(s) * 0.55, s.place.at[1]), size: s.place.size })) : [];
  taken.forEach(({ slot, at }) => slot.set(at.x, at.y, at.z, 0));
  if (taken.length > 0) h.u.glowColor.value.set(look.colors[1]);

  // Where the lantern hangs when nothing moves.
  const flameAt = new Vector3();
  if (p.lamp) {
    const carrier = stands[0]!;
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(carrier.to));
    flameAt.set(...p.lamp.at).multiplyScalar(carrier.place.size).applyQuaternion(turn).add(new Vector3(carrier.place.at[0], carrier.foot, carrier.place.at[1]));
    h.u.lampColor.value.set(p.lamp.color);
    h.u.lampReach.value = p.lamp.reach;
  }
  const lampNow = new Vector3();
  let presence = 1;
  const place = (now: number): void => {
    const lively = h.u.calmMotion.value;
    const share = p.from > 0 ? litAt(h.u.growth.value, p.from) : 1;
    bodies.place(now, lively);
    for (const mesh of bodies.meshes) mesh.visible = share > 0.02 && presence > 0.01;
    if (!p.lamp) return;
    bodies.carried(now, lively, flameAt, lampNow);
    const flicker = flickering(now);
    u.flame.value = flicker;
    h.u.lamp.value.set(lampNow.x, lampNow.y, lampNow.z, p.lamp.light * flicker * presence * share);
  };
  place(0);
  return {
    object,
    reactive: { glow: u.glow },
    update(frame) {
      h.tick(frame);
      u.answer.value = answering(ctx.uniforms.effectsIntensity.value, ctx.uniforms.flashLimit.value);
      place(ctx.uniforms.time.value);
      const day = h.u.day.value;
      for (const { slot, at, size } of taken) {
        let heard = 0;
        for (const q of h.echo.pulses) {
          const d = Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z);
          const since = q.age - d / h.options.echo.speed;
          heard += pulseLight(q, d, h.options.echo) + (rings && since > 0 && d < q.reach ? q.strength * rings.light * Math.exp(-since / rings.seconds) : 0);
        }
        heard *= p.echo * look.rings * u.answer.value;
        slot.w = look.throws * (size / 8) * (look.rest[0] + (look.rest[1] - look.rest[0]) * day + heard / (1 + 0.45 * heard)) * u.glow.value * presence;
      }
    },
    setPresence(v) {
      presence = v;
      u.there.value = v;
    },
    dispose() {
      if (p.lamp) h.u.lamp.value.w = 0;
      for (const { slot } of taken) slot.w = 0;
      bodies.dispose();
      for (const m of materials) m.dispose();
      for (const g of shapes) g.dispose();
      ctx.assets.release(p.src);
      release(ctx, h);
    },
  };
}
