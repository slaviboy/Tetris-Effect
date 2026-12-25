import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector4, type Texture } from 'three/webgpu';
import { cameraPosition, exp, float, int, length, max, mix, normalize, normalWorld, positionWorld, sin, smoothstep, texture, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, clearFront, clearFrontMotion, floatUniform, noBloom, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { landHeight } from './relief';
import { SHADED } from './shade';
import { dropShade, shadePicture } from './shadows';
import { EYE, PLAIN, WIND, airOf, as, asShown, f, inDust, lightOn, paint, releaseAir, sideOf, tick, v3, windNode, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** The sand in full light, in the hollows between the dunes, and where the wind has laid the hard ground bare. */
  sand: zColor.default('#d8965a'),
  hollow: zColor.default('#a8683e'),
  bare: zColor.default('#8a5a3c'),
  /** Units of the ground one picture of ripples covers (30 m of a real beach), and how deep they are drawn. */
  ripples: z.object({ size: z.number().positive().default(34), depth: z.number().min(0).default(1.15) }).prefault({}),
  /** Snakes of sand that run over the ground before the wind: how much of the ground they cover, how bright they are. */
  snakes: z.object({ cover: z.number().min(0).max(2).default(1), light: z.number().min(0).default(1) }).prefault({}),
  /** Share of its light the ground keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.42),
});
type Params = z.infer<typeof schema>;

/** Rings of dust that landings leave on the ground, at a time. */
const RINGS = 4;

/** The ground as a fan of rings around the viewer: fine where they look, coarse behind them. */
export function fan(rings: number, front: number, behind: number, from = 24, to = 1500): BufferGeometry {
  const angles: number[] = [];
  for (let i = 0; i <= front; i++) angles.push(-62 + (124 * i) / front);
  for (let i = 1; i < behind; i++) angles.push(62 + (236 * i) / behind);
  const n = angles.length;
  const positions = new Float32Array((rings + 1) * n * 3);
  const normals = new Float32Array(positions.length);
  let o = 0;
  for (let r = 0; r <= rings; r++) {
    const away = from * Math.pow(to / from, r / rings);
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180;
      const x = EYE.x + Math.sin(a) * away;
      const z1 = EYE.z - Math.cos(a) * away;
      positions[o++] = x;
      positions[o++] = landHeight(x, z1);
      positions[o++] = z1;
    }
  }
  // The slope at each point, from its neighbours along the ring and along the ray.
  const q = positions;
  for (let r = 0; r <= rings; r++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [(Math.min(rings, r + 1) * n + i) * 3, (Math.max(0, r - 1) * n + i) * 3];
      const [c, d] = [(r * n + ((i + 1) % n)) * 3, (r * n + ((i + n - 1) % n)) * 3];
      const ax = q[a]! - q[b]!, ay = q[a + 1]! - q[b + 1]!, az = q[a + 2]! - q[b + 2]!;
      const cx = q[c]! - q[d]!, cy = q[c + 1]! - q[d + 1]!, cz = q[c + 2]! - q[d + 2]!;
      const nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax;
      const l = Math.hypot(nx, ny, nz) * Math.sign(ny);
      normals.set([nx / l, ny / l, nz / l], (r * n + i) * 3);
    }
  const index: number[] = [];
  for (let r = 0; r < rings; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b, c, d] = [r * n + i, r * n + j, (r + 1) * n + i, (r + 1) * n + j];
      index.push(a, b, c, b, d, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  g.setIndex(index);
  return g;
}

async function picture(url: string | null, colour: boolean): Promise<Texture> {
  if (!url) throw new Error('a texture of the sand is missing');
  const t = await new TextureLoader().loadAsync(url);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  if (colour) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** The desert floor: a plain of real rippled sand, dunes at its sides, and the wind that runs over it in snakes of sand. */
export const landLayer: ComponentFactory<Params> = {
  type: 'sandstormLand',
  version: 1,
  description: 'The desert: a plain of rippled sand, dunes the storm has made, and sand running over the ground before the wind.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    ctx.ground.provide(landHeight);
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const snakes = floatUniform(p.snakes.cover);
    const low = ctx.quality.detail === 'low';
    const rings = Array.from({ length: RINGS }, () => new Vector4(0, 0, -99, 0));
    const ring = uniformArray(rings, 'vec4');
    let slot = 0;

    const [ripple, grain] = await Promise.all([picture(ctx.assets.url('textures/aerial_beach_01_normal.webp'), false), picture(ctx.assets.url('textures/gravelly_sand_diff.webp'), true)]);
    const geometry = low ? fan(150, 170, 40) : fan(270, 330, 60);

    const pos = v3(positionWorld);
    const eye = v3(pos.sub(cameraPosition));
    const d = f(length(eye));
    /** Along the wind and across it: the ripples lie across, the snakes run along. */
    const a = f(pos.x.mul(WIND.x).add(pos.z.mul(WIND.z)));
    const c = f(pos.z.mul(WIND.x).sub(pos.x.mul(WIND.z)));
    const blow = windNode(air, f(pos.x), f(pos.z));

    // ---- The ground itself
    const n0 = v3(normalize(normalWorld));
    const wander = bakedNoise(v3(vec3(c.div(38), a.div(52), 4.4)));
    const tile = vec2(c.add(wander.mul(3)).div(p.ripples.size), a.add(wander.mul(5)).div(p.ripples.size));
    const r1 = as<V4>(texture(ripple, tile)).xyz.mul(2).sub(1);
    const r2 = as<V4>(texture(ripple, vec2(tile.x.mul(0.31).add(0.37), tile.y.mul(0.31).add(0.11)))).xyz.mul(2).sub(1);
    // Steep faces are smooth: sand slides there and keeps no ripples.
    const steep = f(smoothstep(0.9, 0.97, n0.y));
    const depth = f(smoothstep(330, 70, d).mul(p.ripples.depth).mul(steep.mul(0.85).add(0.15)));
    const tilt = r1.xy.mul(0.8).add(r2.xy.mul(0.5)).mul(depth);
    const n = v3(normalize(n0.add(vec3(-WIND.z, 0, WIND.x).mul(tilt.x)).add(vec3(WIND.x, 0, WIND.z).mul(tilt.y))));

    const patches = f(bakedNoise(v3(vec3(pos.x.div(46), 1.7, pos.z.div(46)))).mul(0.6).add(bakedNoise(v3(vec3(pos.x.div(17), 6.1, pos.z.div(17)))).mul(0.4)));
    const height = f(smoothstep(-1.2, 1.6, pos.y.sub(PLAIN)));
    let sand: V3 = v3(mix(paint(p.hollow), paint(p.sand), height.mul(0.75).add(patches.mul(0.35)).add(0.2).clamp(0, 1)));
    const hard = f(smoothstep(0.12, 0.42, patches.negate().add(0.08)).mul(smoothstep(0.7, -0.5, pos.y.sub(PLAIN))));
    const g1 = as<V4>(texture(grain, vec2(pos.x, pos.z).div(11))).xyz;
    const g2 = as<V4>(texture(grain, vec2(pos.z, pos.x).div(37))).xyz;
    sand = v3(mix(sand, paint(p.bare), hard.mul(0.75)));
    const speck = f(g1.y.mul(0.65).add(g2.y.mul(0.35)).div(0.235));
    sand = v3(sand.mul(mix(1, speck.clamp(0.4, 1.7), hard.mul(0.6).add(0.28))));

    // The shadows of what stands on it (shade.ts), by moonlight and by sunlight.
    const spot = vec2(pos.x.sub(SHADED.x).div(SHADED.wide), pos.z.sub(SHADED.z).div(SHADED.deep));
    const inside = smoothstep(0, 0.02, spot.x).mul(smoothstep(1, 0.98, spot.x)).mul(smoothstep(0, 0.02, spot.y)).mul(smoothstep(1, 0.98, spot.y));
    const shades = as<V4>(texture(shadePicture(ctx), spot).level(float(0)));
    const shade = f(mix(shades.x, shades.y, u.rising).mul(inside));
    let color: V3 = v3(sand.mul(lightOn(air, n, 0.06, f(shade.mul(0.94).oneMinus()))));
    // Moonlight and low sun glint on single grains.
    const half = v3(normalize(u.light.sub(normalize(eye))));
    const glint = f(max(n.dot(half), 0).pow(26).mul(0.22));
    color = v3(color.add(u.color.sun.mul(glint).mul(shade.oneMinus()).mul(exp(u.dust.mul(-4)))));

    // ---- Snakes of sand running before the wind, thicker where a gust passes
    const run = f(a.sub(u.blown));
    const sway = bakedNoise(v3(vec3(c.div(31), run.div(64), 2.2))).mul(9).add(sin(run.div(17).add(c.div(9))).mul(1.1));
    const cc = f(c.add(sway));
    const groups = f(smoothstep(-0.42, 0.4, bakedNoise(v3(vec3(c.div(52), run.div(120), u.time.mul(0.03))))));
    const s1 = bakedNoise(v3(vec3(cc.div(3.1), run.div(46), u.time.mul(0.11))));
    const s2 = bakedNoise(v3(vec3(cc.div(1.15), run.div(21), u.time.mul(0.23).add(5))));
    const front = f(clearFrontMotion(pos));
    const drive = f(blow.sub(0.62).mul(0.42).add(front.mul(0.35)));
    let trail = f(smoothstep(0.06, 0.62, s1.mul(0.75).add(low ? 0 : s2.mul(0.42)).add(drive).add(groups.mul(0.3)).sub(0.14)));
    // Far away they run together into one veil over the ground.
    trail = f(mix(trail, groups.mul(0.55).add(drive.mul(0.5)).clamp(0, 1), smoothstep(150, 420, d)).mul(steep.mul(0.6).add(0.4)));
    const sandInAir = v3(u.color.lit.mul(0.62).add(u.color.sky.mul(0.18)).add(u.color.glow.mul(u.shine).mul(0.12)));
    color = v3(mix(color, sandInAir.mul(p.snakes.light).mul(u.day.mul(0.45).add(0.55)), trail.mul(snakes).mul(0.62).clamp(0, 0.85)));

    // ---- What the game leaves on it: rings of dust under a landing, the front of a clear
    let puff: F = float(0);
    for (let i = 0; i < RINGS; i++) {
      const r = as<V4>(ring.element(int(i)));
      const age = f(max(u.time.sub(r.z), 0));
      const out = length(pos.xz.sub(r.xy)).sub(age.mul(13).add(3)).div(age.mul(1.6).add(2.2));
      puff = f(puff.add(exp(out.mul(out).negate()).mul(exp(age.div(-0.8))).mul(r.w)));
    }
    color = v3(color.add(sandInAir.mul(puff.min(1).mul(0.5).add(clearFront(pos).mul(0.4)))));

    color = v3(color.mul(mix(mix(float(p.calm), 1, sideOf(pos, 9, 23)), 1, u.dust.mul(0.6))));
    color = inDust(air, color, pos);

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(v3(color.mul(brightness))).mul(presence), 1);
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.name = 'land';
    return {
      object: mesh,
      reactive: { brightness, snakes },
      update(frame) {
        tick(ctx, air, frame);
      },
      onGameEvent(event) {
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const x = ((event.column ?? 5) - 5) * 1.6;
        rings[slot]!.set(x, -14, u.time.value, event.kind === 'hardDrop' ? 1 : 0.55);
        slot = (slot + 1) % RINGS;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        ctx.ground.provide(null);
        geometry.dispose();
        material.dispose();
        ripple.dispose();
        grain.dispose();
        dropShade(ctx);
        releaseAir(ctx);
      },
    };
  },
};
