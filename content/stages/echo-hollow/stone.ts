import { BackSide, BufferAttribute, Color, DataTexture, FrontSide, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type BufferGeometry, type Object3D, type Texture } from 'three/webgpu';
import { abs, attribute, dot, exp, float, fract, length, log, max, mix, normalLocal, normalize, positionLocal, positionWorld, pow, sign, sin, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { clearFront, floatUniform, z, type EnvironmentContext } from '@prismfall/sdk';
import { settled } from './colony';
import { EYE } from './field';
import { at4, cast, echoLight, GLOWS, lampLight, returned, water, type EchoNodes, type F, type Hollow, type Stops, type V3, type V4 } from './shared';

/**
 * The cave for a player who has things drawn as solid 3D models: its rock as real limestone
 * (`scripts/build-cave.ts` cut it out of the same field everything else in the level stands on; the
 * picture on it is photographed stone, Poly Haven "Rock Boulder Dry", CC0), wet, and lit by what
 * lights this place: the echoes, the glow-worms on the roof, crystals, and a lantern in a boat.
 */

const zPair = z.tuple([z.number(), z.number()]);

export const zStone = z.object({
  /** World units one picture of the stone covers, and how strongly its relief shows. */
  tile: z.number().min(1).max(200).default(13),
  relief: z.number().min(0).max(4).default(1),
  /** The light that stays, night and day: from everywhere, and from the side the day's light comes from. */
  ambient: zPair.default([0.06, 0.17]),
  key: zPair.default([0.17, 0.6]),
  /** Distance the light that stays reaches, at nightfall and in full daylight. */
  reach: zPair.default([95, 420]),
  /** How loudly the rock answers an echo, how much of a front that passes it shows, and how far over full its light may rise. */
  echo: z.number().min(0).max(6).default(1.25),
  front: z.number().min(0).max(4).default(0.8),
  hold: z.number().min(0.05).max(8).default(0.7),
  /** How wet it is: 0 dry .. */
  gloss: z.number().min(0).max(4).default(1),
  /** Light the crystals and the glow-worms throw on it. */
  crystals: z.number().min(0).max(6).default(1.5),
  worms: z.number().min(0).max(4).default(0.8),
  /** How much of the light's own colour is left out, so that the stone keeps some of its own. */
  pale: z.number().min(0).max(1).default(0.2),
});
export type StoneLook = z.infer<typeof zStone>;

/** What the rock's layer and every figure of the cave are lit by. */
export interface StoneTune {
  /** 1 where no board stands in the middle. */
  readonly open: F;
  /** How brightly it may answer (`answering` in echo.ts). */
  readonly answer: F;
  readonly glow: F;
  readonly memory: F;
}

/** A place on something solid. */
export interface StoneAt {
  /** Where it is seen, and where it is: an image in the lake is seen under it. */
  readonly at: V3;
  readonly real: V3;
  /** 1 for an image. */
  readonly image: F;
  /** Which way it faces in truth, its relief included. */
  readonly normal: V3;
  readonly albedo: V3;
  /** How open it is close by and further off, and whether the day's light falls on it. */
  readonly near: F;
  readonly wide: F;
  readonly key: F;
  readonly gloss: F;
  /** Glow-worms round it, 0..1. */
  readonly worms: F;
}

/** The echoes, worked out at the corners of a shape: they change slowly over it, and a pixel only has to know which way it faces. */
export interface Carried {
  readonly light: F;
  readonly crest: F;
  readonly way: V3;
}
export function carried(e: EchoNodes): Carried {
  return { light: cast<F>(varying(e.light)), crest: cast<F>(varying(e.crest)), way: cast<V3>(varying(e.way)) };
}

const EYE3 = (): V3 => cast<V3>(vec3(EYE.x, EYE.y, EYE.z));
/** Where the light comes from that lies over the cave by day (`KEY` in build-cave.ts). */
const KEY = [-0.661, 0.421, 0.621] as const;

/** The cave's colour at a distance, as `colorAt` in rock.ts. */
export function paletteAt(stops: Stops, far: F): V3 {
  const rgb = (hex: string): V3 => {
    const c = new Color(hex);
    return cast<V3>(vec3(c.r, c.g, c.b));
  };
  let color = rgb(stops[0]![1]);
  const l = log(max(far, 1));
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [Math.log(stops[i - 1]![0]), Math.log(stops[i]![0])];
    color = cast<V3>(mix(color, rgb(stops[i]![1]), l.sub(a).div(b - a).clamp(0, 1)));
  }
  return color;
}

const held = (light: F, much: number): F => cast<F>(light.min(1).add(exp(light.sub(1).max(0).div(-much)).oneMinus().mul(much)));

/** How a solid thing in the cave looks where it stands: the light of everything there is, on its own colour. */
export function inTheCave(h: Hollow, look: StoneLook, tune: StoneTune, e: Carried, s: StoneAt, calm: readonly [number, number, number]): V3 {
  const eye = EYE3();
  const lake = h.options.lake;
  const far = length(s.at.sub(eye));
  // The eye that sees an image stands as far under the lake as the player does over it.
  const from = vec3(EYE.x, mix(float(EYE.y), float(2 * lake - EYE.y), s.image), EYE.z);
  const toEye = normalize(from.sub(s.real));
  const day = h.u.day;
  const tone = cast<V3>(varying(paletteAt(h.options.colors, far)));
  const pale = cast<V3>(mix(tone, vec3(dot(tone, vec3(0.3, 0.45, 0.25))), look.pale));
  const shine = (way: V3, sharp: number): F => cast<F>(pow(max(dot(s.normal, normalize(way.add(toEye))), 0), sharp));

  // The light that stays: the near cave has it first.
  const reach = mix(float(look.reach[0]), float(look.reach[1]), day).mul(h.u.close.mul(-0.4).add(1));
  const close = smoothstep(reach.mul(0.35), reach, far).oneMinus().mul(0.85).add(0.15);
  const key = vec3(...KEY);
  const facing = dot(s.normal, key);
  const rest = mix(float(look.ambient[0]), float(look.ambient[1]), day)
    .mul(s.wide.mul(s.near).mul(s.normal.y.mul(0.12).add(1)))
    .add(mix(float(look.key[0]), float(look.key[1]), day).mul(facing.max(0)).mul(s.key.mul(0.85).add(s.wide.mul(0.15))))
    .mul(close)
    .mul(tune.memory);

  // An echo: from where it was made, straight on what faces it, and a little from everywhere as the cave throws it back.
  const way = normalize(e.way.add(vec3(0, 1e-4, 0)));
  const straight = length(e.way).div(max(e.light, 1e-3)).min(1);
  const onIt = mix(s.wide.mul(0.6), max(dot(s.normal, way), 0).mul(s.near.mul(0.75).add(0.25)).add(s.wide.mul(0.16)), straight);
  const echo = e.light.mul(onIt).mul(look.echo).mul(tune.answer);
  const front = clearFront(s.real).mul(look.front).mul(s.near).mul(facing.mul(0.3).add(0.7));
  const heard = held(cast<F>(rest.add(echo.add(front).mul(tune.glow))), look.hold);
  // The crest itself is nearly white, as a wave of light is.
  const color = mix(pale, vec3(1, 0.94, 1), e.crest.mul(tune.answer).clamp(0, 1).mul(0.2));
  let sum: V3 = cast<V3>(s.albedo.mul(color).mul(heard));
  const wet = s.gloss.mul(look.gloss);
  sum = cast<V3>(sum.add(color.mul(shine(way, 70).mul(e.light).mul(straight).mul(tune.answer).mul(0.9).add(shine(key as unknown as V3, 34).mul(s.key).mul(mix(float(0.05), float(0.34), day)).mul(close))).mul(wet)));

  // Glow-worms: a cold light on the stone they live on, from the roof down.
  // It comes up softly where they are most, and widens from there.
  const settledNow = s.worms.mul(smoothstep(0, 0.6, h.u.growth.mul(1.35).sub(s.worms.oneMinus().mul(0.75))));
  const cold = mix(vec3(0.1, 0.22, 1), vec3(0.03, 0.62, 0.52), smoothstep(62, 125, far));
  sum = cast<V3>(sum.add(s.albedo.mul(cold).mul(settledNow).mul(s.near.mul(0.7).add(0.3)).mul(look.worms)));

  // Crystals: each lights what is round it.
  let cast1: V3 = cast<V3>(vec3(0, 0, 0));
  let gleam: F = cast<F>(float(0));
  for (let i = 0; i < GLOWS; i++) {
    const g: V4 = at4(h.u.glows, i);
    const v = g.xyz.sub(s.real);
    const d = max(length(v), 0.5);
    const q = d.div(h.u.glowReach);
    const falls = smoothstep(0.3, 1, q).oneMinus().div(q.mul(q).mul(16).add(1)).mul(g.w);
    const to = cast<V3>(v.div(d));
    cast1 = cast<V3>(cast1.add(falls.mul(max(dot(s.normal, to), 0).mul(0.9).add(0.1))));
    gleam = cast<F>(gleam.add(falls.mul(shine(to, 46))));
  }
  const ice = cast<V3>(h.u.glowColor);
  sum = cast<V3>(sum.add(ice.mul(s.albedo.mul(cast1).mul(s.near.mul(0.8).add(0.2)).add(gleam.mul(wet).mul(0.8))).mul(look.crystals)));

  // The lantern, and its gleam on wet stone.
  const lamp = cast<V4>(h.u.lamp);
  const warm = lampLight(h, s.real, s.normal);
  sum = cast<V3>(sum.add(s.albedo.mul(warm).mul(1.5)).add(warm.mul(shine(cast<V3>(normalize(lamp.xyz.sub(s.real))), 60)).mul(wet).mul(1.6)));

  // Nothing behind the board competes with it; the furthest galleries are lost in the dark.
  const across = abs(s.at.x.sub(EYE.x).div(eye.z.sub(s.at.z).max(1)));
  const beside = smoothstep(calm[0], calm[1], across).mul(1 - calm[2]).add(calm[2]);
  const middle = mix(beside, max(beside, 0.9), tune.open);
  return cast<V3>(sum.mul(middle).mul(smoothstep(150, 430, far).mul(-0.55).add(1)).mul(mix(float(1), returned(s.at), s.image)));
}

/** A picture that repeats, from the level's own folder; one grey dot where there is none (tests). */
async function picture(ctx: EnvironmentContext, src: string, color: boolean): Promise<Texture> {
  const url = ctx.assets.url(src);
  let t: Texture;
  if (url) t = await new TextureLoader().loadAsync(url);
  else {
    t = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    t.needsUpdate = true;
  }
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

/** The middle colour of the photographed stone, in linear light: what it is measured by. */
const MEAN = [0.4, 0.335, 0.27] as const;

/** Photographed stone laid on a shape from three sides. */
function stoneOn(stones: Texture, bumps: Texture, p: V3, n: V3, look: StoneLook): { albedo: V3; normal: V3; fine: F } {
  const w0 = pow(abs(n), vec3(4, 4, 4));
  const w = w0.div(w0.x.add(w0.y).add(w0.z));
  const q = p.div(look.tile);
  const [a, b, c] = [vec2(q.z, q.y), vec2(q.x, q.z), vec2(q.x, q.y)];
  const three = (map: Texture): V3 => cast<V3>(texture(map, a).rgb.mul(w.x).add(texture(map, b).rgb.mul(w.y)).add(texture(map, c).rgb.mul(w.z)));
  const own = three(stones).div(vec3(...MEAN));
  // The same picture again, four times as large, so that no pattern is seen in it, and the marks of water that ran down.
  const wide = texture(stones, vec2(p.x.mul(0.8).add(p.z.mul(0.6)), p.y.mul(0.55)).div(look.tile * 4.3)).g.div(MEAN[1]);
  const streaks = texture(stones, vec2(p.x.mul(0.6).sub(p.z.mul(0.8)).div(look.tile * 0.8), p.y.div(look.tile * 7))).g.div(MEAN[1]);
  const grey = dot(own, vec3(0.34, 0.33, 0.33));
  const fine = cast<F>(grey);
  const albedo = cast<V3>(mix(own, vec3(grey), 0.35).mul(wide.mul(0.75).add(0.25)).mul(streaks.mul(0.5).add(0.5)).mul(0.62));
  const bump = (at: ReturnType<typeof vec2>): V3 => cast<V3>(texture(bumps, at).rgb.mul(2).sub(1));
  const [ba, bb, bc] = [bump(a), bump(b), bump(c)];
  const lean = vec3(0, ba.y, ba.x).mul(w.x).add(vec3(bb.x, 0, bb.y).mul(w.y)).add(vec3(bc.x, bc.y, 0).mul(w.z));
  return { albedo, normal: cast<V3>(normalize(n.add(lean.mul(look.relief)))), fine };
}

/** Water running down the rock in beads: a thread every so often, now here and now there. 0..1. */
function trickle(p: V3, level: F, time: F): F {
  const u = p.x.mul(0.36).add(p.z.mul(0.31)).add(sin(p.y.mul(0.35)).mul(0.22)).add(sin(p.y.mul(0.9).add(p.x)).mul(0.08));
  const cell = u.floor();
  const own = fract(sin(cell.mul(127.1)).mul(43758.5));
  const thread = smoothstep(0.075, 0.01, abs(u.sub(cell).sub(0.3).sub(own.mul(0.4))));
  const run = fract(p.y.add(time.mul(own.mul(3).add(4))).div(16).add(own.mul(9)));
  const bead = smoothstep(0, 0.03, run).mul(exp(run.mul(-7)));
  return cast<F>(thread.mul(bead).mul(step(own, 0.55)).mul(smoothstep(0.35, 0.75, abs(level)).oneMinus()));
}

const CAVE = 'models/cave.glb';

/** The rock and its image in the lake. */
export async function solidRock(ctx: EnvironmentContext, h: Hollow, look: StoneLook, calm: readonly [number, number, number], tune: StoneTune): Promise<{ meshes: Mesh[]; setPresence(v: number): void; dispose(): void }> {
  const [gltf, stones, bumps] = await Promise.all([ctx.assets.loadGLTF(CAVE), picture(ctx, 'textures/stone_diff.webp', true), picture(ctx, 'textures/stone_nor.webp', false)]);
  const lake = h.options.lake;
  const time = cast<F>(ctx.uniforms.time);
  const there = floatUniform(1);
  const meshes: Mesh[] = [];
  const own: (BufferGeometry | MeshBasicNodeMaterial)[] = [];
  gltf.scene.updateWorldMatrix(true, true);
  gltf.scene.traverse((o: Object3D) => {
    if (!(o instanceof Mesh)) return;
    const image = o.name.startsWith('Image') || o.parent?.name === 'Image';
    // The file keeps its numbers packed: plain ones, where they are in the world.
    const geometry = (o.geometry as BufferGeometry).clone();
    const at = geometry.getAttribute('position');
    const plain = new Float32Array(at.count * 3);
    const worms = new Float32Array(at.count);
    const v = positionOf(o);
    for (let i = 0; i < at.count; i++) {
      const [x, y, zz] = v(i);
      plain.set([x, y, zz], i * 3);
      worms[i] = settled(h.colonies, x, y, zz);
    }
    geometry.setAttribute('position', new BufferAttribute(plain, 3));
    geometry.setAttribute('worms', new BufferAttribute(worms, 1));

    const material = new MeshBasicNodeMaterial();
    material.name = image ? 'echo-cave:image' : 'echo-cave:rock';
    material.fog = false;
    material.userData.ownNight = true;
    // An image is the rock turned over: so are its faces.
    material.side = image ? BackSide : FrontSide;
    const real = cast<V3>(positionLocal);
    const turned = cast<V3>(vec3(real.x, float(2 * lake).sub(real.y), real.z));
    if (image) material.positionNode = turned.add(water(h, turned, time));
    const echoes = carried(echoLight(h, real));
    const n = cast<V3>(normalize(varying(normalLocal)));
    const where = cast<V3>(varying(real));
    const baked = cast<V4>(attribute('color', 'vec4'));
    const stone = stoneOn(stones, bumps, where, n, look);
    // Where water has laid flowstone the rock is pale and shines; bare rock is darker and dull. At the waterline it is dark with wet.
    const dressed = baked.w;
    const wetLine = smoothstep(0.1, 1.4, where.y.sub(lake));
    const running = trickle(where, cast<F>(n.y), cast<F>(time.mul(h.u.calmMotion))).mul(smoothstep(80, 170, length(where.sub(EYE3()))).oneMinus());
    const surface: StoneAt = {
      at: cast<V3>(positionWorld),
      real: where,
      image: cast<F>(float(image ? 1 : 0)),
      normal: stone.normal,
      albedo: cast<V3>(stone.albedo.mul(mix(float(0.74), float(1.12), dressed)).mul(wetLine.mul(0.5).add(0.5))),
      near: cast<F>(baked.x.mul(baked.x)),
      wide: cast<F>(baked.y),
      key: cast<F>(baked.z),
      gloss: cast<F>(mix(float(0.25), float(0.85), dressed).mul(stone.fine.mul(0.6).add(0.4)).add(wetLine.oneMinus().mul(0.8)).add(running.mul(5))),
      worms: cast<F>(attribute('worms', 'float')),
    };
    const color = inTheCave(h, look, tune, echoes, surface, calm);
    material.colorNode = color.mul(there);
    // Neither reaches past the water's edge.
    material.maskNode = (image ? positionWorld.y.lessThan(lake + 0.02) : positionWorld.y.greaterThan(lake - 0.02)) as unknown as typeof material.maskNode;
    const mesh = new Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = image ? 1 : 0;
    meshes.push(mesh);
    own.push(geometry, material);
  });
  return {
    meshes,
    setPresence(v) {
      there.value = v;
      for (const m of meshes) m.visible = v > 0.01;
    },
    dispose() {
      for (const o of own) o.dispose();
      stones.dispose();
      bumps.dispose();
      ctx.assets.release(CAVE);
    },
  };
}

/** Reads the corners of a mesh of a file where they are in the world. */
function positionOf(mesh: Mesh): (i: number) => readonly [number, number, number] {
  const at = (mesh.geometry as BufferGeometry).getAttribute('position');
  const m = mesh.matrixWorld.elements;
  return (i) => {
    const [x, y, zz] = [at.getX(i), at.getY(i), at.getZ(i)];
    return [m[0]! * x + m[4]! * y + m[8]! * zz + m[12]!, m[1]! * x + m[5]! * y + m[9]! * zz + m[13]!, m[2]! * x + m[6]! * y + m[10]! * zz + m[14]!];
  };
}

/** Flat faces, each with a light of its own: which way the face a pixel lies on looks, turned to the eye. */
export const towards = (n: V3, toEye: V3): V3 => cast<V3>(n.mul(sign(dot(n, toEye).add(1e-5))));
