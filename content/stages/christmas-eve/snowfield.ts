import { BufferAttribute, BufferGeometry, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, RepeatWrapping, TextureLoader } from 'three/webgpu';
import { abs, attribute, dot, exp, float, floor, fract, length, max, mix, normalize, positionWorld, sin, smoothstep, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, clearFrontMotion, floatUniform, noBloom, underWell, z, type ComponentFactory } from '@game/sdk';
import { eveOf, f, lampLight, moonOut, nearLit, releaseEve, seenFrom, sideOf, tick, v2, v3, type F, type V2 } from './air';
import { flightOf, inTracks, tracksOf } from './flight';
import { groundAt, moonlitAt, openAt } from './land';
import { shadesOf, treesOf } from './plants';
import { EYE, PARKED, placed } from './place';

const schema = z.object({
  /** Share of its light the snow keeps under the board. */
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

/** Metres from the viewer at which the snow of the level gives way to the valley of the relief. */
const JOIN = [390, 470] as const;

const hash = (p: V2): F => f(fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));

/** The snow as triangles: rays from the viewer, rings that grow with the distance. */
export function snowPiece(detail: number, trees = 1500): BufferGeometry {
  const angles: number[] = [];
  for (let a = -84; a <= 84; a += Math.abs(a) < 47 ? 0.42 / detail : 1.6) angles.push(a);
  const rings: number[] = [];
  for (let r = 12; r < JOIN[1] * 1.03; r *= 1 + (r < 90 ? 0.0115 : 0.03) / detail) rings.push(r);
  const tracks = tracksOf(flightOf());
  const shades = shadesOf(treesOf(trees));
  const [nx, nz] = [angles.length, rings.length];
  const position = new Float32Array(nx * nz * 3);
  const normal = new Float32Array(nx * nz * 3);
  const light = new Float32Array(nx * nz * 4);
  rings.forEach((r, j) =>
    angles.forEach((a, i) => {
      const p = placed(a, r);
      const o = j * nx + i;
      position.set([p.x, groundAt(p), p.z], o * 3);
      const e = Math.max(0.1, r * 0.005);
      const [gx, gz] = [(groundAt({ x: p.x + e, z: p.z }) - groundAt({ x: p.x - e, z: p.z })) / (2 * e), (groundAt({ x: p.x, z: p.z + e }) - groundAt({ x: p.x, z: p.z - e })) / (2 * e)];
      const l = Math.hypot(gx, 1, gz);
      normal.set([-gx / l, 1 / l, -gz / l], o * 3);
      const near = Math.hypot(p.x - PARKED.x, p.z - PARKED.z) < 34;
      const [across, along] = near ? inTracks(p, tracks) : [9, 0];
      const [moon, sky] = shades(p);
      light.set(r < 130 ? [moonlitAt(p) * moon, openAt(p) * sky, across, along] : [moon, sky, 9, 0], o * 4);
    }),
  );
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const [a, b, c, d] = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1];
      index.set([a, b, c, b, d, c], k);
      k += 6;
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('about', new BufferAttribute(light, 4));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** Fresh snow down to the valley: soft drifts, blue in the moonlight, golden round the tree and the windows, with the tracks of a sleigh in it. */
export const snowfieldLayer: ComponentFactory<Params> = {
  type: 'christmasSnow',
  version: 1,
  description: 'Deep fresh snow in soft drifts, with crystals that sparkle in the lamplight and the tracks of a sleigh.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    ctx.ground.provide((x, z1) => groundAt({ x, z: z1 }));
    const url = ctx.assets.url('textures/snow-soft.webp');
    if (!url) throw new Error('snow-soft.webp is missing: node scripts/build-christmas.ts snow');
    const map = await new TextureLoader().loadAsync(url);
    map.colorSpace = NoColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = ctx.quality.detail === 'low' ? 2 : 8;
    const brightness = floatUniform(1);
    const sparkle = floatUniform(1);
    const drift = floatUniform(0.35);
    const presence = floatUniform(1);

    const at = v3(positionWorld);
    const about = varying(attribute<'vec4'>('about', 'vec4')) as unknown as { x: F; y: F; z: F; w: F };
    const { far, dir } = seenFrom(at);
    const turned = (degrees: number): V2 => {
      const [s, co] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
      return v2(vec2(at.x.mul(co).sub(at.z.mul(s)), at.x.mul(s).add(at.z.mul(co))));
    };
    const fine = v3(texture(map, turned(24).div(9.5)).xyz);
    const large = v3(texture(map, turned(-37).div(41)).xyz);
    const lie = v3(mix(fine, large, smoothstep(45, 150, far).mul(0.6).add(0.3)));
    const rough = f(exp(far.div(-170)));
    const lean = v2(lie.xy.mul(2).sub(1).mul(rough.mul(1.15).add(0.25)));

    // The tracks: two runners and between them the hooves of the deer.
    const [across, along] = [f(about.z), f(about.w)];
    const inThem = f(smoothstep(2.4, 1.7, abs(across)));
    const beside = f(abs(across).sub(0.66));
    const runner = f(smoothstep(0.17, 0.05, abs(beside)).mul(inThem));
    const wall = f(smoothstep(0.05, 0.12, abs(beside)).mul(smoothstep(0.24, 0.15, abs(beside))).mul(beside.sign()).mul(across.sign()).mul(inThem));
    let hooves: F = float(0);
    for (const [row, shift] of [[-0.78, 0], [-0.42, 0.45], [0.42, 0.2], [0.78, 0.7]] as const) {
      const cell = f(along.div(0.62).add(shift));
      const jitter = f(hash(v2(vec2(floor(cell), row * 10))).sub(0.5));
      const d = length(vec2(fract(cell).sub(0.5).add(jitter.mul(0.3)).mul(0.62), across.sub(row).add(jitter.mul(0.16))));
      hooves = f(hooves.add(smoothstep(0.17, 0.07, d)));
    }
    const pressed = f(max(runner, hooves.min(1).mul(0.8).mul(inThem)).mul(smoothstep(0, 5, along)));
    const right = vec3(Math.cos(PARKED.heading), 0, -Math.sin(PARKED.heading));

    const n = v3(normalize(v3(varying(attribute<'vec3'>('normal', 'vec3'))).add(vec3(lean.x, 0, lean.y.negate())).add(right.mul(wall.mul(0.5)))));
    const albedo = v3(vec3(0.83, 0.88, 0.955).mul(lie.z.mul(0.22).add(0.84)));
    const open = f(about.y.mul(lie.z.mul(0.35).add(0.74).min(1)).mul(pressed.mul(-0.34).add(1)));

    // Under the sleigh and under each of its deer it is dark while they are on the snow.
    const off = v2(at.xz.sub(vec2(g.teamAt.x, g.teamAt.z)));
    const [on1, by1] = [f(off.x.mul(g.teamWay.x).add(off.y.mul(g.teamWay.z))), f(abs(off.x.mul(g.teamWay.z).sub(off.y.mul(g.teamWay.x))))];
    const under = (middle: number, long: number, side: number, wide: number): F => f(smoothstep(long, long * 0.35, abs(on1.sub(middle))).mul(smoothstep(wide, wide * 0.25, abs(by1.sub(side)))));
    const shaded = f(max(under(0, 2.5, 0, 1.15), max(under(4.3, 1.35, 0.68, 0.55), under(7.55, 1.35, 0.68, 0.55))).mul(g.teamDown).mul(0.72).oneMinus());

    // Crystals that catch the light one by one, others from every place.
    const glint = (size: number, share: number, fade: number): F => {
      const cell = v2(at.xz.mul(size));
      const own = hash(v2(floor(cell)));
      const spot = f(smoothstep(0.26, 0.04, length(fract(cell).sub(0.5))));
      const turn = f(sin(own.mul(620).add(dir.x.mul(190)).add(dir.y.mul(150)).add(g.time.mul(0.5))).max(0).pow(30));
      return f(step(1 - share, own).mul(spot).mul(turn).mul(exp(far.div(-fade))));
    };
    const glints = f(glint(5.2, 0.3, 60).add(glint(9.1, 0.3, 34)).mul(sparkle).mul(1.6));
    const shine = v3(lampLight(g, at).mul(1.5).add(c.moon.mul(about.x).mul(moonOut(g)).mul(1.3)).add(c.sky.mul(0.35)));

    // Snow that runs over the ground in the wind, in long threads; a clear drives a gust of it before itself.
    const gust = f(clearFrontMotion(at).mul(1.4).add(g.gust));
    const run = f(at.x.sub(g.wind.x.mul(1.6)).sub(at.z.mul(0.35)));
    const wave = f(bakedNoise(v3(vec3(run.div(61), 3.3, at.z.div(44)))).mul(5));
    const threads = f(bakedNoise(v3(vec3(run.div(23), g.time.mul(0.12), at.z.add(wave).div(3)))).mul(0.65).add(bakedNoise(v3(vec3(run.div(8), g.time.mul(0.3).add(4), at.z.add(wave).div(1.1)))).mul(0.4)));
    const blown = f(smoothstep(0.16, 0.8, threads.add(gust.mul(0.3))).mul(drift.add(gust)).min(0.8));

    const lit = nearLit(g, {
      albedo: v3(mix(albedo, vec3(0.93, 0.95, 0.99), blown.mul(0.7))),
      normal: v3(normalize(mix(n, vec3(0, 1, 0), blown.mul(0.7)))),
      at,
      soft: 0.3,
      open: f(mix(open, 1, blown.mul(0.6)).mul(shaded)),
      moonlit: about.x,
      lamps: f(shaded.mul(0.7).add(0.3)),
      glow: v3(shine.mul(glints).mul(blown.oneMinus())),
    });

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir, 9, 26)))), 1.08).mul(presence), smoothstep(JOIN[1], JOIN[0], far));
    material.transparent = true;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    const group = new Group();
    const mesh = new Mesh(snowPiece(ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1), material);
    mesh.name = 'snowfield';
    mesh.frustumCulled = false;
    mesh.renderOrder = -7;
    // Under the well the snow lies a good metre higher than its floor.
    const foot = underWell(mesh, [EYE.x, EYE.y, EYE.z]);
    group.add(mesh);
    return {
      object: group,
      reactive: { brightness, sparkle, drift },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        g.gustLeft = Math.max(g.gustLeft, Math.min(1, 0.3 + e.lines * 0.2));
        g.cheerLeft = Math.max(g.cheerLeft, Math.min(1, 0.35 + e.lines * 0.18));
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        foot.dispose();
        material.dispose();
        map.dispose();
        releaseEve(ctx);
      },
    };
  },
};
