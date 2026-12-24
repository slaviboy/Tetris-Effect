import { BufferAttribute, BufferGeometry, FrontSide, Mesh, MeshBasicNodeMaterial, RepeatWrapping } from 'three/webgpu';
import { attribute, cameraPosition, clamp, dot, exp, float, length, max, mix, normalize, normalWorld, positionWorld, sin, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, noBloom, z, zColor, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { DEG, EYE, lerp, smooth, type Basin } from './basin';
import { appear, asSeen, calmNode, f, heatNode, rampNode, truthNode, up, v3, wakeNode, type F, type V3 } from './nodes';
import { joinSprings, leaveSprings, springsSchema, type Springs } from './shared';
import { picture } from './pictures';
import { light } from './thermal';

const schema = springsSchema.extend({
  /** Bare sinter, the ochre that old water leaves on it, thin soil and grass further out, the dark of the woods on the plateau (colours of the ground itself). */
  sinter: zColor.default('#ece2cc'),
  stain: zColor.default('#b88a56'),
  soil: zColor.default('#f0dcb4'),
  woods: zColor.default('#26352f'),
  /** Photographs of a pale mineral crust and of a dry meadow (scripts/painted_springs_textures.py), the size of each on the ground (units), and how much of the crust shows on the travertine. */
  crust: z.object({ src: z.string().default('textures/crust.webp'), size: z.number().positive().default(23), onStone: z.number().min(0).max(1).default(0.8) }).prefault({}),
  meadow: z.object({ src: z.string().default('textures/meadow.webp'), size: z.number().positive().default(41) }).prefault({}),
  /** How much of the sinter the ochre covers, and how plainly the net of low rims shows that it dries in. */
  stained: z.number().min(0).max(1).default(0.42),
  rims: z.number().min(0).max(1).default(0.34),
  /** Fresh travertine and the hanging stone of its falls. */
  travertine: zColor.default('#f1e8d8'),
  drapery: zColor.default('#c9a274'),
  /** Glow of the streams on the steps by night, as warm as they are (0 = none). */
  glow: z.number().min(0).default(0.42),
  /** What a clear does as it comes by: how much hotter the streams get (0..1 of the heat's colours) and how much brighter they burn by night; and by day how much brighter the wet stone lies there. */
  wake: z.object({ heat: z.number().min(0).max(1).default(0.2), burn: z.number().min(0).default(1.7), day: z.number().min(0).default(0.34) }).prefault({}),
  /** How strongly the living colours stain the steps by day, and how far they spread from the streams over the wet stone. */
  tint: z.number().min(0).max(1).default(0.85),
  spread: z.number().min(0).max(1).default(0.34),
  /** Fineness of the mesh: columns across the picture on the plain and round the travertine. */
  columns: z.number().int().min(40).max(600).default(210),
  lipColumns: z.number().int().min(60).max(1200).default(520),
});
type Params = z.infer<typeof schema>;

export interface LandMesh {
  readonly positions: Float32Array;
  /** kind (0 plain, 1 travertine); then sinter, woods, 0 on the plain or water, temperature, wetness on the travertine. */
  readonly land: Float32Array;
  /** Travertine: distance in from the lip (units), and place round the hill (units at 100 from its summit). */
  readonly lip: Float32Array;
  readonly index: Uint32Array;
}

/**
 * The ground as one mesh: a fan over the plain, finest where the picture is, and the travertine hill
 * with its rows of points exactly on the lips and the feet of the falls, so that every step has a
 * clean scalloped edge whatever the distance.
 */
export function buildLand(basin: Basin, columns: number, lipColumns: number): LandMesh {
  const positions: number[] = [];
  const land: number[] = [];
  const lip: number[] = [];
  const index: number[] = [];

  // ---- The plain: columns dense in the picture, coarse beside it (a headset looks there too).
  const azimuths: number[] = [];
  for (let a = -84; a < -48; a += 4) azimuths.push(a);
  for (let i = 0; i <= columns; i++) azimuths.push(-48 + (96 * i) / columns);
  for (let a = 52; a <= 84; a += 4) azimuths.push(a);
  const distances: number[] = [];
  for (let d = 9; d < 1000; d *= 1.034) distances.push(d);
  const hot = [...basin.pools.map((p) => ({ x: p.x, z: p.z, r: p.radius })), ...basin.vents.map((v) => ({ x: v.x, z: v.z, r: v.cone[1] }))];
  const { plateau, floor } = basin.params;
  for (const d of distances) {
    for (const a of azimuths) {
      const x = EYE.x + d * Math.sin(a * DEG);
      const zz = EYE.z - d * Math.cos(a * DEG);
      const { r, angle } = basin.mound.polar(x, zz);
      // It runs on level under the edge of the travertine, so that the two meet without a gap, and keeps
      // out of its way further in: more than the largest triangle at that distance.
      const under = basin.mound.level(r, angle) > -Infinity;
      const deep = basin.mound.level(r + 3 + d * 0.045, angle) > -Infinity;
      positions.push(x, deep ? floor - 3 : under ? basin.plain(x, zz) : basin.height(x, zz), zz);
      let sinter = 0;
      for (const p of hot) sinter = Math.max(sinter, Math.exp(-(Math.max(0, Math.hypot(x - p.x, zz - p.z) / p.r - 1.2) ** 2) / 2.6));
      const far = Math.hypot(x - EYE.x, zz - EYE.z);
      land.push(0, sinter * (1 - 0.5 * smooth((far - 200) / 260)), smooth((far - plateau.from * 0.9) / (plateau.to - plateau.from)), 0);
      lip.push(0, 0);
    }
  }
  const wide = azimuths.length;
  for (let i = 0; i < distances.length - 1; i++) {
    for (let j = 0; j < wide - 1; j++) {
      const a = i * wide + j;
      index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
    }
  }

  // ---- The travertine: rows across each step, along its lip and down its fall.
  const { mound } = basin;
  const base = positions.length / 3;
  const span = 132 * DEG;
  let rows = 0;
  const angles = Array.from({ length: lipColumns + 1 }, (_, j) => lerp(-span, span, j / lipColumns));
  /** One row round the hill: its distance and height in each direction, and what lies there. */
  const row = (at: (angle: number) => { r: number; y: number; water: number; inward: number }, k: number): void => {
    for (let j = 0; j <= lipColumns; j++) {
      const angle = angles[j] as number;
      const q = at(angle);
      const w = mound.world(q.r, angle);
      positions.push(w.x, q.y, w.z);
      land.push(1, q.water, mound.heat(k), mound.wet(q.r, angle));
      lip.push(q.inward, angle * 100);
    }
    rows++;
  };
  const summit = basin.params.geysers.filter((g) => {
    const p = mound.polar(g.at[0], g.at[1]);
    return p.r < (mound.steps[0]?.[1] ?? 0);
  });
  mound.steps.forEach(([y], k) => {
    const from = (a: number): number => (k === 0 ? 0 : mound.lip(k - 1, a) + mound.riser);
    const rise = (a: number, r: number): number => {
      const w = mound.world(r, a);
      return summit.length > 0 && k === 0 ? basin.height(w.x, w.z) : y;
    };
    const tread = (share: number, water: number) => (a: number) => {
      const edge = mound.lip(k, a);
      const r = lerp(from(a), edge - 1.25, share);
      return { r, y: rise(a, r), water, inward: edge - r };
    };
    if (k === 0) for (const s of [0, 0.12, 0.26, 0.42, 0.62, 0.82]) row(tread(s, s > 0.3 ? 1 : 0), k);
    else {
      // Rows enough for the bends of the streams on the broad steps.
      const n = Math.min(9, Math.max(2, Math.round((mound.lip(k, 0) - from(0)) / 5)));
      for (let i = 0; i < n; i++) row(tread(i / n, 1), k);
    }
    row(tread(1, 1), k);
    row((a) => ({ r: mound.lip(k, a) - 0.5, y: y + mound.lipHeight, water: 0, inward: 0.5 }), k);
    row((a) => ({ r: mound.lip(k, a), y: y + mound.lipHeight, water: 0, inward: 0 }), k);
    const below = mound.steps[k + 1]?.[0] ?? mound.foot;
    for (const s of [0.36, 0.72]) row((a) => ({ r: mound.lip(k, a) + mound.riser * s, y: lerp(y + mound.lipHeight, below, smooth(s)), water: 0, inward: 0 }), k);
  });
  const lastStep = mound.steps.length - 1;
  row((a) => ({ r: mound.lip(lastStep, a) + mound.riser, y: mound.foot, water: 0, inward: 0 }), lastStep);
  const around = lipColumns + 1;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < lipColumns; j++) {
      const a = base + i * around + j;
      index.push(a, a + around, a + 1, a + 1, a + around, a + around + 1);
    }
  }
  return { positions: new Float32Array(positions), land: new Float32Array(land), lip: new Float32Array(lip), index: new Uint32Array(index) };
}

/** A surface's colour through the air between it and the eye, and with the shade the middle of the picture lies in. */
export function inAir(springs: Springs, colour: V3, at: V3): V3 {
  const away = length(at.sub(cameraPosition)).mul(springs.params.hazeDensity);
  return v3(mix(v3(springs.light.haze), colour, exp(away.mul(away).negate())).mul(mix(springs.params.shade, 1, calmNode(at))));
}

/** What the light of the hour makes of a surface: direct light by its slope, the sky's from above. */
export function lit(albedo: V3, sunlight: V3, skylight: V3, toLight: V3, normal: V3): V3 {
  const direct = dot(normal, toLight).mul(0.86).add(0.14).max(0);
  return v3(albedo.mul(sunlight.mul(direct).add(skylight.mul(normal.y.mul(0.3).add(0.7)))));
}

/** Share of the sky a level sheet of water mirrors, seen from above at this slant (Schlick's approximation). */
export const mirrorShare = (slant: F): F => f(float(1).sub(clamp(slant, 0, 1)).pow(5).mul(0.98).add(0.02));

async function create(ctx: EnvironmentContext, p: Params) {
  const springs = joinSprings(ctx, p);
  const { basin, thermal, u } = springs;
  ctx.ground.provide(basin.height);
  const [crustMap, meadowMap] = await Promise.all([picture(ctx, p.crust.src, { colour: true, wrap: RepeatWrapping }), picture(ctx, p.meadow.src, { colour: true, wrap: RepeatWrapping })]);
  const share = ctx.quality.detail === 'low' ? 0.55 : ctx.quality.detail === 'medium' ? 0.75 : 1;
  const mesh = buildLand(basin, Math.round(p.columns * share), Math.round(p.lipColumns * share));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('land', new BufferAttribute(mesh.land, 4));
  geometry.setAttribute('lip', new BufferAttribute(mesh.lip, 2));
  geometry.setIndex(new BufferAttribute(mesh.index, 1));
  geometry.computeVertexNormals();

  const presence = floatUniform(1);
  const glow = floatUniform(p.glow);
  const shimmer = floatUniform(1);
  const P = v3(positionWorld);
  const land = attribute<'vec4'>('land', 'vec4');
  const lip = attribute<'vec2'>('lip', 'vec2');
  const stone = up(0.4, 0.6, f(land.x));
  const tone = (hex: string): V3 => v3(vec3(...light(hex)));
  const noise = (scale: number) => texture(springs.noise, P.xz.mul(1 / scale));
  const wide = noise(170);
  const mid = noise(46);
  const fine = noise(13);
  const crumb = noise(4.7);
  /** A photograph on the level ground, read twice (the second time turned and larger) and mixed in patches, so that no repeat shows. */
  const laid = (map: typeof crustMap, size: number): V3 => {
    const at = P.xz.div(size);
    const turned = vec2(at.x.mul(0.83).add(at.y.mul(0.56)), at.y.mul(0.83).sub(at.x.mul(0.56))).mul(0.39).add(0.37);
    return v3(mix(texture(map, at).rgb, texture(map, turned).rgb, up(0.42, 0.6, f(wide.y.mul(0.6).add(mid.w.mul(0.4))))));
  };
  const crust = v3(laid(crustMap, p.crust.size).mul(2));
  const sunlight = v3(springs.light.sunlight);
  const skylight = v3(springs.light.skylight);
  const mirror = v3(springs.light.mirror);
  const toEye = normalize(cameraPosition.sub(P));
  const mirrored = mirrorShare(f(toEye.y));

  // ---- The plain: sinter round everything hot, soil and grass between, woods on the plateau.
  const sinter = clamp(f(land.y).mul(1.25).add(wide.x.sub(0.5).mul(0.9)).add(mid.y.sub(0.5).mul(0.35)), 0, 1);
  const stained = up(0.5, 0.78, f(mid.x.mul(0.6).add(fine.z.mul(0.25)).add(wide.z.mul(0.2))));
  // Sinter dries in a net of low rims with a little water behind each: pale lines, darker between.
  const rims = up(0.62, 0.95, f(fine.z)).mul(0.6).add(up(0.6, 0.95, f(crumb.z)).mul(0.4));
  const bare = mix(tone(p.sinter), tone(p.stain), stained.mul(p.stained)).mul(crust).mul(fine.y.mul(0.24).add(0.88)).mul(rims.mul(p.rims).add(1 - 0.4 * p.rims));
  const grass = laid(meadowMap, p.meadow.size).mul(tone(p.soil)).mul(mid.y.mul(0.6).add(0.7));
  const plainTone = mix(mix(grass, bare, up(0.25, 0.7, f(sinter))), tone(p.woods).mul(mid.y.mul(0.6).add(0.7)), f(land.z)) as unknown as V3;
  // Water stands in the low places of the sinter and mirrors the sky.
  const damp = up(0.52, 0.66, f(wide.y.mul(0.5).add(mid.z.mul(0.3)).add(fine.x.mul(0.25)))).mul(up(0.3, 0.8, f(land.y)));

  // ---- The travertine: each step's water in the colour of its temperature, white lips, streaked falls.
  const normal = v3(normalize(normalWorld));
  const water = f(land.y);
  // The mesh gives the smooth course of a stream; the water in it runs in threads that wind, part and join.
  const course = f(land.w);
  const bend = mid.x.sub(0.5).mul(2.6).add(fine.x.sub(0.5));
  const thread = f(
    texture(springs.noise, vec2(lip.y.add(bend).mul(0.105), lip.x.mul(0.013).add(0.2)))
      .x.mul(0.5)
      .add(texture(springs.noise, vec2(lip.y.add(bend).mul(0.36), lip.x.mul(0.03).add(0.6))).y.mul(0.5)),
  );
  const stream = up(0.3, 0.8, f(course.mul(thread.mul(2.1).sub(0.12))));
  const heat = f(clamp(f(land.z).add(fine.x.sub(0.5).mul(0.1)).add(mid.y.sub(0.5).mul(0.08)).sub(float(1).sub(stream).mul(0.05)), 0, 1));
  // Folds of hanging stone: broad ones, and fine threads in them.
  const folds = texture(springs.noise, vec2(lip.y.mul(0.085), P.y.mul(0.03)));
  const threads = texture(springs.noise, vec2(lip.y.mul(0.31), P.y.mul(0.05).add(0.4)));
  const hairs = texture(springs.noise, vec2(lip.y.mul(0.93), P.y.mul(0.07).add(0.7)));
  const relief = threads.y.mul(0.62).add(hairs.y.mul(0.5)).add(0.44);
  const fall = mix(tone(p.travertine), tone(p.drapery), up(0.42, 0.66, f(folds.y.mul(0.5).add(threads.x.mul(0.5))))).mul(relief);
  // Over a lip the film is thin and cools at once: what hangs there is never warmer than the yellow of a rim.
  const hung = rampNode(thermal.rings, f(heat.mul(0.62).min(0.52)));
  // Down a fall it hangs in single threads.
  const runs = up(0.34, 0.8, f(course.mul(1.5))).mul(up(0.42, 0.68, f(threads.x.mul(0.42).add(hairs.y.mul(0.36)).add(folds.x.mul(0.22)))));
  // On the level the living colours follow the streams and spread over the stone in patches.
  const patches = up(0.5, 0.72, f(mid.x.mul(0.6).add(fine.y.mul(0.42))));
  const living = clamp(stream.add(patches.mul(p.spread)), 0, 1).mul(p.tint);
  const alive = rampNode(thermal.rings, heat).mul(fine.y.mul(0.3).add(crumb.y.mul(0.3)).add(0.72));
  // New stone is whitest along the lip, where the water spills.
  const fresh = up(0.3, 0.7, f(normal.y)).mul(up(0.3, 1.6, f(lip.x)).oneMinus());
  const dry = tone(p.travertine).mul(mix(vec3(1, 1, 1), crust, p.crust.onStone)).mul(fine.x.mul(0.2).add(0.88)).mul(rims.mul(p.rims).add(1 - 0.4 * p.rims));
  const tread = mix(mix(dry, alive, living), tone(p.travertine), fresh);
  const stoneTone = mix(mix(fall, hung.mul(relief), runs.mul(0.85).mul(p.tint)), tread, water.max(fresh)) as unknown as V3;
  const albedo = mix(plainTone, stoneTone, stone) as unknown as V3;

  const truth = truthNode(thermal.reveal, heat, f(u.day));
  // Before their colours have come in, the steps are pale stone under the moon.
  const seenAlbedo = mix(albedo, mix(plainTone, tone(p.travertine).mul(mix(mix(relief.mul(0.6), dry.x, water), 1.25, fresh)), stone), truth.oneMinus().mul(stone)) as unknown as V3;
  let colour = lit(seenAlbedo, sunlight, skylight, v3(u.toLight), normal);
  const film = f(max(damp.mul(stone.oneMinus()).mul(0.85), water.mul(stone)));
  // Small wind waves break the mirrored sky.
  const ripple = sin(P.x.mul(1.9).add(fine.x.mul(9)).add(ctx.uniforms.time.mul(1.1))).mul(0.12).add(1);
  colour = v3(mix(colour, mirror.mul(ripple).mul(shimmer), mirrored.mul(film)));
  // By night the water on the steps shows how warm it is, in the streams and in the threads that hang from the lips.
  const wake = f(varying(wakeNode(P)));
  const warm = heatNode(thermal.heat, f(heat.add(wake.mul(p.wake.heat)).min(1))).mul(glow).mul(heat.mul(0.75).add(0.25)).mul(wake.mul(p.wake.burn).add(1)).mul(mix(runs.mul(relief).mul(0.85), stream.mul(crumb.y.mul(0.5).add(0.72)), water)).mul(stone).mul(truth.oneMinus());
  colour = v3(colour.add(warm));
  // By day it runs over the stone and lies bright on it.
  colour = v3(colour.mul(wake.mul(mix(0.3, p.wake.day, f(u.day))).mul(film.mul(0.7).add(0.5)).add(1)));

  colour = inAir(springs, colour, P);

  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(asSeen(colour), 1);
  material.opacityNode = appear(f(presence));
  material.alphaTest = 0.5;
  material.side = FrontSide;
  material.fog = false;
  noBloom(material);
  const object = new Mesh(geometry, material);
  object.name = 'springs-ground';
  object.frustumCulled = false;
  object.renderOrder = -9;
  return {
    object,
    reactive: { glow, shimmer },
    update: springs.tick,
    setPresence(v: number) {
      presence.value = v;
      object.visible = v > 1e-3;
    },
    dispose() {
      ctx.ground.provide(null);
      geometry.dispose();
      material.dispose();
      crustMap.dispose();
      meadowMap.dispose();
      leaveSprings(ctx);
    },
  };
}

export const springsGround: ComponentFactory<Params> = {
  type: 'springsGround',
  version: 1,
  description: 'The geyser basin: sinter plain, plateau and travertine steps from the world’s own height function. Opens the state its other layers share.',
  schema,
  create,
};
