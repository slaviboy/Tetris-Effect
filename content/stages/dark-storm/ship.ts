import { BufferAttribute, DoubleSide, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NormalBlending, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3, type Object3D, type Side, type Texture } from 'three/webgpu';
import { abs, attribute, cos, cross, distance, dot, float, max, mix, mrt, normalize, positionGeometry, sin, smoothstep, sqrt, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, bodyDots, floatUniform, pixelSize, restOf, z, type ComponentFactory } from '@game/sdk';
import { BLAZE, STRUCK, f, facing, flashOn, galeOf, inGale, lampsOn, releaseGale, risen, sunDir, tick, v3, v4, type F, type Gale, type V2, type V3 } from './air';
import rig from './rig.json';
import { Sailing } from './sailing';

const schema = z.object({
  /** Times the light on her. */
  brightness: z.number().min(0).max(3).default(1),
  /** How ragged her sails are at night: 0 whole .. 1 in shreds. */
  rags: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

export const SHIP_FILE = 'models/ship.glb';
/** Where her lights are, in her own metres: the heads of main, fore and mizzen mast, the end of her bowsprit, her two stern lanterns taken together. */
export const LIGHTS: readonly (readonly [number, number, number])[] = [
  [0, 30.4, -1.8],
  [0, 25.5, 9.7],
  [0, 26.2, -11.6],
  [0, 10.2, 18],
  [0, 9.6, -17.5],
];
/** Dots to a metre of her, for who wants her in dots. */
const DOTS = 3.6;
/** Heights of the sun for which her own shadows were worked out (`scripts/build-storm.ts`, `SUNS`). */
const SUNS = [4, 13, 25] as const;

/** What her material asks of a place on her. */
interface Spot {
  readonly at: V3;
  readonly dir: V3;
  readonly far: F;
}

/** How far the fire of a QUAD has come to a place of hers: 0 not yet, or gone out .. 1 it burns. */
export function burning(g: Gale, rest: V3): F {
  const away = f(distance(rest, vec3(STRUCK.x, STRUCK.y, STRUCK.z)));
  return f(smoothstep(g.blazeFront, g.blazeFront.sub(5), away).mul(g.blaze));
}

/** How the sun lies on her: the shadows of her own sails and masts for the height it has now. */
const sunShare = (g: Gale, light: F[]): F => f(mix(mix(light[1]!, light[2]!, g.sunUp.sub(SUNS[0]).div(SUNS[1] - SUNS[0]).clamp(0, 1)), light[3]!, g.sunUp.sub(SUNS[1]).div(SUNS[2] - SUNS[1]).clamp(0, 1)));

function ropes(): InstancedBufferGeometry {
  const pieces: number[][] = [];
  rig.ropes.forEach((rope, own) => {
    const [thick, loose, ...points] = rope as [number, number, ...number[]];
    const n = points.length / 3;
    const at = (i: number): [number, number, number] => [points[i * 3]! / 100, points[i * 3 + 1]! / 100, points[i * 3 + 2]! / 100];
    const lengths = [0];
    for (let i = 1; i < n; i++) lengths.push(lengths[i - 1]! + Math.hypot(...at(i).map((v, k) => v - at(i - 1)[k]!)));
    const all = lengths[n - 1]! || 1;
    for (let i = 1; i < n; i++) pieces.push([...at(i - 1), thick! / 1000, ...at(i), loose! * Math.min(1, all / 9), lengths[i - 1]! / all, lengths[i]! / all, (own * 0.618) % 1]);
  });
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const [a, b, c] = [new Float32Array(pieces.length * 4), new Float32Array(pieces.length * 4), new Float32Array(pieces.length * 3)];
  pieces.forEach((p, i) => {
    a.set(p.slice(0, 4), i * 4);
    b.set(p.slice(4, 8), i * 4);
    c.set(p.slice(8, 11), i * 3);
  });
  g.setAttribute('ropeA', new InstancedBufferAttribute(a, 4));
  g.setAttribute('ropeB', new InstancedBufferAttribute(b, 4));
  g.setAttribute('ropeIs', new InstancedBufferAttribute(c, 3));
  g.instanceCount = pieces.length;
  return g;
}

/** The Flying Dutchman. By night the storm shows through her and her sails are rags; when the day comes up she is a ship like any other. */
export const shipLayer: ComponentFactory<Params> = {
  type: 'stormShip',
  version: 1,
  description: 'The Flying Dutchman, a real pinnace of the Golden Age that rides the waves of the storm: a ghost in rags by night, whole and solid in the morning.',
  schema,
  async create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const billow = floatUniform(1);
    const dots = ctx.quality.objects === 'solid' ? null : DOTS;
    const group = new Group();
    group.name = 'dutchman';

    const picture = async (file: string): Promise<Texture> => {
      const url = ctx.assets.url(file);
      if (!url) throw new Error(`${file} is missing: node scripts/build-storm.ts ship`);
      const t = await new TextureLoader().loadAsync(url);
      t.flipY = false;
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = ctx.quality.detail === 'low' ? 2 : 8;
      return t;
    };
    const [file, sheet, cloth] = await Promise.all([ctx.assets.loadGLTF(SHIP_FILE), picture('textures/ship.webp'), picture('textures/sails.webp')]);
    const model = file.scene as never as Object3D;
    model.updateWorldMatrix(true, true);
    const meshOf = (name: string): Mesh => {
      let found: Mesh | undefined;
      model.traverse((o) => {
        if ((o as Mesh).isMesh && (o.name === name || o.parent?.name === name)) found = o as Mesh;
      });
      if (!found) throw new Error(`ship.glb has no ${name}`);
      restOf(found, model);
      return found;
    };
    const [timber, sails] = [meshOf('timber'), meshOf('sails')];

    // ---- Where everything is: her own metres, carried by the matrix of `sailing.ts`
    const world = (at: V3): V3 => v3(g.ship.mul(vec4(at, 1)).xyz);
    const turned = (n: V3): V3 => v3(normalize(g.ship.mul(vec4(n, 0)).xyz));
    const rest = v3(attribute<'vec3'>('rest', 'vec3'));
    const own = v3(attribute<'vec3'>('normal', 'vec3'));
    const night = f(smoothstep(0.52, 0.2, g.day));

    // Sails breathe with the gusts, and small waves run through the cloth.
    const free = attribute<'vec2'>('_free', 'vec2') as unknown as V2;
    const [loose, which] = [f(free.x), f(free.y.mul(37))];
    const t = g.time;
    const [r1, r2] = [f(rest.y.mul(2.3).add(rest.x.mul(0.9)).add(t.mul(6.3)).add(which)), f(rest.y.mul(1.2).sub(rest.x.mul(1.9)).add(t.mul(4.4)).add(which.mul(2)))];
    const wild = f(g.gust.mul(0.8).add(0.5).mul(billow));
    const slow = f(sin(t.mul(1.1).add(which).add(rest.y.mul(0.3))).mul(0.5).add(sin(t.mul(0.63).add(which.mul(1.7))).mul(0.5)));
    const push = f(loose.mul(slow.mul(0.16).mul(billow).add(g.gust.mul(0.34)).add(sin(r1).mul(0.05).add(sin(r2).mul(0.07)).mul(wild))));
    const blown = v3(rest.add(vec3(0, push.mul(-0.12), push)));
    const slant = f(loose.mul(wild));
    const leanX = f(cos(r1).mul(0.05 * 0.9).sub(cos(r2).mul(0.07 * 1.9)).mul(slant));
    const leanY = f(cos(r1).mul(0.05 * 2.3).add(cos(r2).mul(0.07 * 1.2)).mul(slant));
    const clothNormal = v3(own.sub(vec3(leanX, leanY, 0).mul(own.z.sign()).mul(1.5)));

    // At night they are rags: holes eat into them from the foot and the sides, and heal with the light.
    const place = v3(varying(rest));
    const eaten = f(varying(loose));
    const sail = f(varying(f(free.y)));
    const torn = f(night.mul(p.rags));
    const shreds = f(bakedNoise(v3(vec3(place.x.mul(0.34), place.y.mul(0.13), sail.mul(29)))).mul(0.62).add(bakedNoise(v3(vec3(place.x.mul(1.5), place.y.mul(0.42), sail.mul(17).add(4)))).mul(0.38)));
    const hole = f(shreds.add(eaten.mul(0.42)).sub(mix(float(1.6), 0.02, torn)));
    const canvas = v4(texture(cloth, uv()));
    const whole = f(smoothstep(0.045, -0.015, hole).mul(canvas.a));

    const shown = v4(texture(sheet, uv()));
    const reveal = f(presence.mul(g.real));

    // ---- Light
    const spot = (at: V3): Spot => ({ at, ...facing(at) });
    const finish = (s: Spot, color: V3): V3 => v3(inGale(g, v3(color.mul(brightness)), s.dir, s.far, s.at));
    const day = risen(g);
    const sun = sunDir(g);
    const flicker = f(bakedNoise(v3(vec3(g.time.mul(2.3), 0.4, 0.7))).mul(0.12).add(1));

    const timberColour = (): { color: V3; glow: V3 } => {
      const at = v3(varying(world(rest)));
      const n = v3(normalize(varying(turned(own))));
      const s = spot(at);
      const [sky, ...suns] = attributeLight();
      // Wet oak: darker near the water, and it shines.
      const wet = f(smoothstep(6.5, 0.5, place.y));
      const albedo = v3(shown.rgb.mul(1.7).mul(wet.mul(-0.42).add(1)));
      const facingSun = f(max(dot(n, sun), 0).mul(sunShare(g, [sky, ...suns])).mul(day));
      const flash = flashOn(g, at, n, 0.15);
      const lamps = lampsOn(g, at, n, 0.35, 6);
      let light: V3 = v3(c.sky.mul(sky).mul(n.y.mul(0.32).add(0.72)).add(c.sun.mul(facingSun.mul(0.86))));
      light = v3(light.add(c.crest.mul(f(n.y.negate().mul(0.5).add(0.5)).mul(sky.mul(0.4).add(0.1)).mul(day.mul(0.3)))));
      light = v3(light.add(c.flash.mul(flash.mul(sky.mul(0.7).add(0.3)))).add(c.fire.mul(lamps.x.mul(0.75))).add(c.lamp.mul(lamps.y.mul(1.2))));
      const half = v3(normalize(sun.sub(s.dir)));
      const sheen = v3(c.sun.mul(dot(n, half).max(0).pow(26).mul(facingSun).mul(wet.mul(0.4).add(0.08))).add(c.flash.mul(flash.mul(flash).mul(wet.mul(0.22).add(0.05)))));
      // The panes of her stern windows and lanterns: at night somebody is at home.
      const pane = f(smoothstep(0.72, 0.52, shown.a));
      const lamp = v3(c.lamp.mul(g.lantern.mul(flicker).mul(pane).mul(1.15)));
      // The fire of a QUAD creeps over masts and yards.
      const crawl = f(bakedNoise(v3(vec3(place.x.mul(1.3), place.y.mul(1.1).sub(g.time.mul(7)), place.z.mul(1.3)))).mul(0.5).add(0.5).pow(2.2));
      const alight = f(burning(g, place).mul(smoothstep(7, 12, place.y)).mul(crawl).mul(2.1));
      const edge = f(abs(dot(n, s.dir)).oneMinus().clamp(0, 1).pow(3));
      const ghost = v3(c.fire.mul(edge.mul(0.12).add(0.012)).mul(night).mul(g.fire.mul(0.5).add(0.5)));
      const glow = v3(lamp.add(c.fire.mul(alight)).add(ghost));
      return { color: finish(s, v3(albedo.mul(light).mul(pane.mul(-0.7).add(1)).add(sheen).add(glow))), glow: v3(lamp.mul(0.5).add(c.fire.mul(alight.mul(0.5)))) };
    };

    const attributeLight = (): [F, F, F, F] => {
      const l = v4(varying(v4(attribute<'vec4'>('_light', 'vec4'))));
      return [f(l.x), f(l.y), f(l.z), f(l.w)];
    };

    const sailColour = (): { color: V3; glow: V3 } => {
      const at = v3(varying(world(blown)));
      const raw = v3(normalize(varying(turned(clothNormal))));
      const s = spot(at);
      // Cloth has no back: whichever side one sees faces one, and light that falls on the other comes through.
      const n = v3(raw.mul(dot(raw, s.dir).lessThan(0).select(float(1), float(-1))));
      const [sky, ...suns] = attributeLight();
      const towards = f(dot(n, sun));
      const facingSun = f(max(towards, 0).add(max(towards.negate(), 0).mul(0.5)).mul(sunShare(g, [sky, ...suns])).mul(day));
      const flash = f(flashOn(g, at, n, 0.4).add(flashOn(g, at, v3(n.negate()), 0.3).mul(0.6)));
      const here = lampsOn(g, at, n, 0.6, 7);
      const behind = lampsOn(g, at, v3(n.negate()), 0.6, 7);
      const albedo = v3(canvas.rgb.mul(vec3(2.25, 2.12, 1.92)).min(0.92));
      const light = v3(
        c.sky
          .mul(sky.mul(0.85).add(0.12))
          .add(c.sun.mul(facingSun.mul(0.8)))
          .add(c.flash.mul(flash.mul(0.95)))
          .add(c.fire.mul(here.x.add(behind.x.mul(0.6)).mul(0.9)))
          .add(c.lamp.mul(here.y.add(behind.y.mul(0.6)).mul(1.1))),
      );
      // Round the holes the threads catch the light.
      const fray = f(smoothstep(-0.16, 0.02, hole).mul(torn));
      const ghost = v3(c.fire.mul(night).mul(g.fire.mul(0.5).add(0.5)).mul(fray.mul(0.11).add(0.03)));
      const crawl = f(bakedNoise(v3(vec3(place.x.mul(0.9), place.y.mul(0.7).add(g.time.mul(5)), sail.mul(20)))).mul(0.5).add(0.5).pow(4));
      const alight = f(burning(g, place).mul(crawl).mul(1.1));
      const glow = v3(ghost.add(c.fire.mul(alight)));
      return { color: finish(s, v3(albedo.mul(light).add(glow))), glow: v3(c.fire.mul(alight.mul(0.4))) };
    };

    /** One of her two meshes: at night drawn first into the depth alone, so that only her near side shows and the storm behind it, not her inside. */
    const materials: MeshBasicNodeMaterial[] = [];
    let rigging: InstancedBufferGeometry | null = null;
    const before: Mesh[] = [];
    const dressed = (mesh: Mesh, name: string, order: number, at: V3, cover: F, made: { color: V3; glow: V3 }, side: Side): void => {
      const there = dots ? f(cover.mul(bodyDots(dots))) : cover;
      const deep = new MeshBasicNodeMaterial();
      deep.name = `${name}-depth`;
      deep.positionNode = at;
      deep.colorNode = vec4(0, 0, 0, there);
      deep.alphaTest = 0.5;
      deep.colorWrite = false;
      deep.transparent = true;
      deep.polygonOffset = true;
      deep.polygonOffsetFactor = 1;
      deep.polygonOffsetUnits = 2;
      const m = new MeshBasicNodeMaterial();
      m.name = name;
      m.positionNode = at;
      const alpha = f(there.mul(reveal));
      m.colorNode = vec4(asShown(made.color, 1.06), alpha);
      m.mrtNode = mrt({ emissive: vec4(made.glow.mul(0.6), alpha) });
      m.transparent = true;
      m.blending = NormalBlending;
      for (const material of [deep, m]) {
        material.side = side;
        material.fog = false;
        material.depthWrite = true;
        material.userData.ownNight = true;
        materials.push(material);
      }
      const [first, then] = [new Mesh(mesh.geometry, deep), new Mesh(mesh.geometry, m)];
      first.renderOrder = order;
      then.renderOrder = order + 4;
      first.name = `${name}:depth`;
      then.name = name;
      before.push(first);
      for (const part of [first, then]) {
        part.frustumCulled = false;
        group.add(part);
      }
    };
    dressed(timber, 'dutchman-timber', 940, world(rest), f(float(1)), timberColour(), FrontSide);
    dressed(sails, 'dutchman-sails', 941, world(blown), whole, sailColour(), DoubleSide);

    // ---- Her ropes: ribbons that face the eye, never thinner than a point of the picture, but as faint as they are thin
    if (!dots) {
      const a = v4(attribute<'vec4'>('ropeA', 'vec4'));
      const b = v4(attribute<'vec4'>('ropeB', 'vec4'));
      const is = v3(attribute<'vec3'>('ropeIs', 'vec3'));
      const swung = (at: V3, s: F): V3 => {
        const much = f(b.w.mul(sin(s.mul(Math.PI))));
        const turn = f(is.z.mul(40));
        const side = f(sin(t.mul(1.9).add(turn)).mul(0.22).add(sin(t.mul(3.1).add(turn.mul(2)).add(s.mul(7))).mul(0.07)));
        return v3(at.add(vec3(side, side.mul(0.3), sin(t.mul(1.4).add(turn.mul(1.3))).mul(0.2).add(g.gust.mul(0.5))).mul(much)));
      };
      const [from, to] = [world(swung(v3(a.xyz), f(is.x))), world(swung(v3(b.xyz), f(is.y)))];
      const k = f(positionGeometry.x);
      const on = v3(mix(from, to, k));
      const { dir, far } = facing(on);
      const tangent = v3(normalize(to.sub(from)));
      const pixel = f(pixelSize(far));
      const half = f(sqrt(a.w.mul(a.w).add(pixel.mul(pixel).mul(1.2))).mul(0.6));
      const across = v3(normalize(cross(tangent, dir)));
      const rope = new MeshBasicNodeMaterial();
      rope.name = 'dutchman-ropes';
      rope.positionNode = on.add(across.mul(positionGeometry.y.mul(half))).add(tangent.mul(k.sub(0.5).mul(half.mul(0.6))));
      const mine = v3(mix(a.xyz, b.xyz, k));
      // Lit as a thin rod is: most by what comes across it.
      const over = f(sqrt(dot(tangent, sun).pow(2).oneMinus().max(0)));
      const flash = flashOn(g, on, v3(dir.negate()), 0.8);
      const alight = f(varying(f(burning(g, mine).mul(bakedNoise(v3(vec3(mine.x, mine.y.mul(0.9).sub(t.mul(6)), mine.z.mul(0.9)))).mul(0.5).add(0.6)))));
      const light = v3(c.sky.mul(0.6).add(c.sun.mul(over.mul(day).mul(0.55))).add(c.flash.mul(flash.mul(0.5))).add(c.fire.mul(lampsOn(g, on, v3(dir.negate()), 1, 5).x.mul(0.8))));
      const plain = v3(varying(inGale(g, v3(vec3(0.2, 0.165, 0.115).mul(light)), dir, far)));
      const s = f(varying(positionGeometry.y));
      const profile = f(s.mul(s).oneMinus().max(0).pow(1.2));
      const alpha = f(varying(f(a.w.div(half.mul(1.5)).clamp(0, 1).mul(reveal))).mul(profile).add(alight.mul(profile).mul(0.6)).clamp(0, 1));
      const hot = v3(c.fire.mul(alight.mul(1.25)));
      rope.colorNode = vec4(asShown(v3(plain.add(hot)), 1.06), alpha);
      rope.mrtNode = mrt({ emissive: vec4(hot.mul(0.4), alpha) });
      rope.transparent = true;
      rope.depthWrite = false;
      rope.blending = NormalBlending;
      rope.fog = false;
      rope.userData.ownNight = true;
      materials.push(rope);
      rigging = ropes();
      const lines = new Mesh(rigging, rope);
      lines.name = 'dutchman:ropes';
      lines.renderOrder = 946;
      lines.frustumCulled = false;
      group.add(lines);
    }

    // ---- How she sails
    const sailing = new Sailing(g.great);
    let under = false;
    const matrix: number[] = [];
    const _v = new Vector3();
    const carry = (): void => {
      g.ship.value.fromArray(sailing.matrix(matrix));
      LIGHTS.forEach((at, i) => {
        _v.set(...at).applyMatrix4(g.ship.value);
        const lantern = i === LIGHTS.length - 1;
        const own = g.reduced ? 1 : 0.86 + 0.14 * Math.sin(g.time.value * (9 + i * 2.3) + i * 2) * Math.sin(g.time.value * 3.7 + i);
        g.lampAt[i]!.set(_v.x, _v.y, _v.z, lantern ? g.lantern.value * 1.4 : g.fire.value * own * (i === 3 ? 0.55 : 1));
      });
    };
    sailing.step(0, 0, 1, 0.05);
    carry();
    // The lightning that finds her sets her alight.
    const struck = (a: { readonly strike: { readonly accent?: boolean; readonly level: number }; readonly start: number }): void => {
      if (a.strike.accent && a.strike.level === 4) g.blazeAge = -Math.max(0, a.start - g.lastTime);
    };
    g.onStrike.add(struck);
    /** Seconds until the fire comes by itself: where the settings keep the lightning away from her, a QUAD still sets her alight. */
    let alight = Infinity;

    return {
      object: group,
      reactive: {
        brightness,
        /** How her sails move. */
        billow,
        /** The fire on her mastheads and yards. */
        fire: {
          get value() {
            return g.fireGain;
          },
          set value(v: number) {
            g.fireGain = Math.max(0, v);
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(Math.max(frame.dt, 0), 0.1) * (g.reduced ? 0.5 : 1);
        sailing.step(g.time.value, dt, g.swell.value * (g.reduced ? 0.5 : 1), 0.035 + 0.03 * g.gust.value);
        carry();
        // Her bow goes into the wave before her: once for every plunge.
        const deep = sailing.bury > 0.5 && sailing.plunge > 0.3;
        if (deep && !under) g.onPlunge.forEach((tell) => tell(Math.min(1, 0.35 + sailing.plunge * 0.6)));
        if (deep) under = true;
        else if (sailing.bury < 0.1) under = false;
        for (const mesh of before) mesh.visible = g.real.value < 0.995;
        alight -= frame.dt;
        if (alight <= 0) {
          alight = Infinity;
          if (g.blazeAge > BLAZE.run + BLAZE.stay) g.blazeAge = 0;
        }
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (events <= 0) return;
        // Every landing makes the fires on her masts leap up a little.
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear) && g.day.value < 0.62) alight = 1.3;
        if (e.kind === 'lock' || e.kind === 'hardDrop') g.flare.value = Math.max(g.flare.value, (e.kind === 'hardDrop' ? 1 : 0.55) * events);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        g.onStrike.delete(struck);
        for (const m of materials) m.dispose();
        rigging?.dispose();
        sheet.dispose();
        cloth.dispose();
        ctx.assets.release(SHIP_FILE);
        releaseGale(ctx);
      },
    };
  },
};
