import { Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import { abs, attribute, cameraPosition, dot, float, fract, length, log, max, min, mix, mrt, normalGeometry, normalize, positionWorld, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, overTheLand, revealMask, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { f, fire, inAir, inGround, inLava, lift, releaseVolcano, ringsAt, send, shouldered, sideOf, siteAt, sunDir, surgeAt, tick, touch, v2, v3, v4, volcanoOf, within, type F, type V2, type V3, type Volcano } from './air';
import facts from './light.json';
import { AS_IS, GROUPS, ROOM, SOFT, drawnAt } from './place';

const schema = z.object({
  /** Times the light on the land. */
  exposure: z.number().min(0).max(4).default(1),
  /** Metres the threads of the lava drift before they begin again. */
  drift: z.number().min(0).max(20).default(5),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/land.glb';
const FULL = (facts as { readonly full: readonly number[] }).full;
/** What the numbers of the picture of light stand for on the land, group by group. */
const POWER = [15, 105, 105] as const;

interface Pictures {
  readonly heat: Texture;
  readonly flow: Texture;
  readonly ground: Texture;
  readonly shape: Texture;
  readonly light: Texture;
  readonly close: Texture;
  readonly ropes: Texture;
}
async function picturesOf(ctx: EnvironmentContext): Promise<Pictures> {
  const loader = new TextureLoader();
  const load = async (file: string, o: { readonly color?: boolean; readonly sharp?: number; readonly tiles?: boolean; readonly plain?: boolean } = {}): Promise<Texture> => {
    const url = ctx.assets.url(`textures/${file}`);
    if (!url) throw new Error(`${file} is missing`);
    const map = await loader.loadAsync(url);
    map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
    map.minFilter = o.plain ? LinearFilter : LinearMipmapLinearFilter;
    map.generateMipmaps = !o.plain;
    map.anisotropy = o.sharp ?? 4;
    if (o.tiles) map.wrapS = map.wrapT = RepeatWrapping;
    return map;
  };
  const [heat, flow, ground, shape, light, close, ropes] = await Promise.all([
    load('heat.webp', { sharp: 16 }),
    load('flow.png', { plain: true }),
    load('ground.webp', { color: true, sharp: 8 }),
    load('shape.webp', { sharp: 8 }),
    load('light.webp'),
    load('close.webp', { sharp: 8, tiles: true }),
    load('ropes.webp', { sharp: 8, tiles: true }),
  ]);
  return { heat, flow, ground, shape, light, close, ropes };
}

interface Lava {
  /** How hot the surface is, 0..1, with everything that has happened to it. */
  readonly heat: F;
  /** How hot it is round there: what lights the crust between the threads. */
  readonly round: F;
  /** 1 where the new lava lies. */
  readonly there: F;
}

/** The lava at a place: the photograph's own threads, drifting the way the lava runs, and what surges and landings add. */
function lavaAt(g: Volcano, maps: Pictures, site: V2, world: V2, near: F, drift: F): Lava {
  const uv = v2(varying(inLava(site)));
  const inside = within(uv, 0.012);
  const run = v4(texture(maps.flow, uv));
  const way = v2(run.xy.mul(2).sub(1));
  const wide = v2(vec2(1 / 307.2, -1 / 230.4));
  const round = f(v4(texture(maps.heat, uv).level(float(5))).r);
  // Fast in the open streams, a crawl under the crust.
  const pace = f(smoothstep(0.16, 0.62, round).mul(0.85).add(0.15));
  // Two copies of the threads, each fading while the other has the best of its way: they drift for ever and stay where the channel is.
  const own = f(bakedNoise(v3(vec3(site.x.div(23), 1.7, site.y.div(23)))).mul(0.9));
  const clock = f(g.run.div(5.6).add(own));
  const [a, b] = [f(fract(clock)), f(fract(clock.add(0.5)))];
  // Close by the photograph is soft: there ropes of crust with fire between them carry it on, and drift with it.
  const copy = (phase: F): F => {
    const gone = v2(way.mul(drift).mul(pace).mul(phase.sub(0.5)));
    const hot = f(v4(texture(maps.heat, v2(uv.sub(gone.mul(wide))))).r);
    const lies = v2(site.sub(gone));
    const ropes = f(v4(texture(maps.ropes, v2(lies.div(15.5)))).r.mul(0.6).add(v4(texture(maps.ropes, v2(vec2(lies.y.mul(0.94).sub(lies.x.mul(0.34)), lies.x.mul(0.94).add(lies.y.mul(0.34))).div(6.3)))).r.mul(0.4)));
    return f(hot.add(ropes.sub(0.61).mul(near).mul(smoothstep(0.1, 0.42, hot)).mul(0.74)));
  };
  const share = f(abs(a.mul(2).sub(1)));
  const [ha, hb] = [copy(a), copy(b)];
  // Halfway between the two their threads lie over each other: the hotter of them wins a little.
  let heat = f(mix(mix(ha, hb, share), max(ha, hb), share.mul(share.oneMinus()).mul(1.6)));
  // The crust thickens and breaks open again, here and there.
  const skin = f(bakedNoise(v3(vec3(site.x.div(15), g.run.mul(0.045), site.y.div(15)))).mul(0.65).add(bakedNoise(v3(vec3(site.x.div(5.2), g.run.mul(0.09).add(3.3), site.y.div(5.2)))).mul(0.35)));
  heat = f(heat.mul(skin.mul(0.22).add(1)));
  const there = f(smoothstep(0.03, 0.14, round).mul(inside));
  // Fresh lava comes down: channels fill, and light breaks through the crust beside them.
  const more = f(surgeAt(g, f(run.b)).add(ringsAt(g, world).mul(0.8)));
  // It fills up, it does not flash: nothing outside the vents gets hotter than fresh lava is.
  const filled = f(heat.add(more.mul(heat.mul(0.2).add(round.mul(0.24))).mul(there)));
  heat = f(max(heat, min(filled, 0.86)));
  return { heat: f(heat.mul(inside).mul(g.heat)), round: f(round.add(more.mul(0.1)).mul(inside)), there };
}

/** The valley with its first night's lava, scanned and photographed from the air, on the real heights of the land round it. */
export const landLayer: ComponentFactory<Params> = {
  type: 'eruptionLand',
  version: 1,
  description: 'The valley of a new volcano in Iceland, scanned on its first morning: real rivers of lava that run, and the light they throw on the hills.',
  schema,
  async create(ctx, p) {
    const g = volcanoOf(ctx);
    const brightness = floatUniform(p.exposure);
    /** How hot the lava is and how fast it runs: the music breathes in it. */
    const heat = floatUniform(1);
    const pace = floatUniform(1);
    const presence = floatUniform(1);
    const drift = floatUniform(p.drift);
    const group = new Group();
    group.name = 'land';
    const [gltf, maps] = await Promise.all([ctx.assets.loadGLTF(FILE), picturesOf(ctx)]);
    let source: Mesh | null = null;
    (gltf.scene as unknown as Group).traverse((o) => {
      if ((o as Mesh).isMesh) source = o as Mesh;
    });
    if (!source) throw new Error('land.glb holds no mesh');

    // The furthest hills are drawn nearer than they are (`drawnAt`): how far away they stand is worked out again.
    const from = v3(positionWorld.sub(cameraPosition));
    const drawn = f(length(from));
    const dir = v3(from.div(drawn));
    const far = f(drawn.lessThan(AS_IS).select(drawn, log(drawn.sub(AS_IS).div(ROOM).oneMinus().max(1e-3)).mul(-SOFT).add(AS_IS)));
    const at = v3(cameraPosition.add(dir.mul(far)));
    const site = siteAt(at);
    const uv = v2(varying(inGround(site)));
    const known = within(uv, 0.03);
    const c = g.light.color;

    // ---- What it is made of: photographs where there are some, else what the corners of the mesh know
    const corner = v4(varying(v4(attribute<'vec4'>('_light', 'vec4'))));
    const bare = v3(varying(v3(v4(attribute<'vec4'>('_ground', 'vec4')).rgb.pow(2.2))));
    const near = f(smoothstep(130, 30, far));
    // The same stones never twice in the same order: one picture, laid twice, turned and in another size.
    const [s1, s2] = [v2(at.xz.div(7.3)), v2(vec2(at.x.mul(0.8).sub(at.z.mul(0.6)), at.x.mul(0.6).add(at.z.mul(0.8))).div(19))];
    const [close1, close2] = [v4(texture(maps.close, s1)), v4(texture(maps.close, s2))];
    const grain = f(mix(float(1), close1.r.mul(close2.r).mul(3.3).pow(1.25), smoothstep(230, 40, far).mul(0.9)));
    const patches = f(bakedNoise(v3(vec3(at.x.div(60), 2.2, at.z.div(60)))).mul(0.2).add(bakedNoise(v3(vec3(at.x.div(17), 5.2, at.z.div(17)))).mul(0.16)).add(1));
    const lava = lavaAt(g, maps, site, v2(at.xz), near, f(drift));
    const albedo = v3(mix(bare.mul(patches), v4(texture(maps.ground, uv)).rgb, known).mul(grain));

    const shape = v4(texture(maps.shape, uv));
    const lean = v2(shape.rg.mul(2).sub(1));
    const fine = v3(vec3(lean.x, sqrt(max(float(1).sub(dot(lean, lean)), 0.02)), lean.y));
    const normal = v3(normalize(mix(v3(varying(v3(normalGeometry))), fine, known)));
    const horizon = f(mix(corner.w, shape.b, known).mul(45));

    // ---- Its light: the lava's, the sky's, the sun's
    const given = v3(mix(v3(corner.xyz), v4(texture(maps.light, uv)).rgb, known));
    // Stones on the slope before the viewer stand against the light: their far sides catch it.
    const stones = f(mix(float(1), close1.b.add(close2.b).sub(1).mul(2.4).add(1).max(0.12), near.mul(lava.there.oneMinus())));
    let light: V3 = v3(vec3(0));
    GROUPS.forEach((_, i) => {
      const e = f([given.x, given.y, given.z][i]!);
      light = v3(light.add(v3(g.glow[i]!).mul(e.mul(e).mul(FULL[i]! * POWER[i]!))));
    });
    light = v3(light.mul(stones));
    // What glows close by lights the crust between its threads.
    light = v3(light.add(vec3(1, 0.16, 0.02).mul(lava.round.mul(lava.round).mul(3.4)).mul(g.seen)));
    const sunlit = f(max(dot(normal, sunDir(g)), 0).mul(overTheLand(f(g.sunUp), horizon)));
    const under = f(smoothstep(0.42, 0.1, bakedNoise(v3(vec3(at.x.add(g.wind.x).div(900), 0.6, at.z.add(g.wind.y).div(900)))).add(0.05)).mul(0.45).add(0.55));
    light = v3(light.add(c.sun.mul(sunlit).mul(under)).add(c.sky.mul(normal.y.mul(0.45).add(0.55))));
    const lit = v3(albedo.mul(shouldered(light, 9)).mul(brightness));

    // ---- And what glows itself
    const glows = v3(fire(g, lava.heat));
    // Straight behind the board the crust is thicker: nothing there outshines the blocks.
    const calm = f(mix(float(0.62), 1, sideOf(dir, 5, 13)));
    const color = v3(inAir(g, v3(lit.add(glows.mul(calm))), at, dir, far));

    const m = new MeshBasicNodeMaterial();
    m.name = 'eruption-land';
    m.colorNode = vec4(asShown(color, 1.1), 1);
    m.opacityNode = f(revealMask(f(presence), drawnAt(12_000)));
    m.alphaTest = 0.5;
    m.fog = false;
    // It knows the hour already: without this the game's own night would be laid over it once more.
    m.userData.ownNight = true;
    m.mrtNode = mrt({ emissive: vec4(glows.mul(calm).mul(0.34).mul(presence), 1) });
    const mesh = new Mesh((source as Mesh).geometry, m);
    mesh.name = 'land';
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);

    return {
      object: group,
      reactive: { brightness, heat, pace },
      update(frame) {
        g.heatGain = Math.max(0, heat.value);
        g.pace = Math.max(0, pace.value);
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          // Where the piece stands, seen from the viewer, the lava lies some forty metres behind it.
          touch(g, ((e.column ?? 4.5) - 4.5) * 2.1, -26, (e.kind === 'hardDrop' ? 0.85 : 0.5) * events);
          if (e.kind === 'hardDrop') lift(g, 0.75, 0.5);
        }
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        lift(g, four ? 1.6 : 0.7 + 0.32 * e.lines + (e.spin ? 0.4 : 0), four ? 2.6 : 1.1 + 0.2 * e.lines);
        send(g, (four ? 1.15 : 0.45 + 0.14 * e.lines) * events, four ? 2.6 : 3.4, four ? 0.6 : 0.34);
        if (four) g.openAge = 0;
      },
      // The mountain does something of its own accord: at a drop of the music, and now and then.
      onCall(call) {
        if (call.action === 'burst') lift(g, Number(call.params.power ?? 0.8) * call.strength, Number(call.params.long ?? 1.2));
        if (call.action === 'pass') send(g, Number(call.params.power ?? 0.5) * call.strength, Number(call.params.seconds ?? 5), Number(call.params.tail ?? 0.4));
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        m.dispose();
        for (const map of Object.values(maps)) map.dispose();
        ctx.assets.release(FILE);
        releaseVolcano(ctx);
      },
    };
  },
};
