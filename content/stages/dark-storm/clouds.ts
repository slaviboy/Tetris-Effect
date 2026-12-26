import { ClampToEdgeWrapping, Data3DTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGFormat, RepeatWrapping, UnsignedByteType, type Texture } from 'three/webgpu';
import { Break, Fn, If, Loop, acos, asin, atan, dot, exp, float, int, max, mix, rtt, smoothstep, texture3D, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, type EnvironmentContext, type GroundField } from '@prismfall/sdk';
import { ROOF, f, flashIn, gleam, hazeColour, risen, sideOf, sunDir, v2, v3, v4, type F, type Gale, type V2, type V3, type V4 } from './air';
import { OPPOSITE, SHIP, toward } from './place';

/**
 * The clouds of the storm: bodies of vapour, followed along every line of sight. At night the roof of
 * the storm hangs low over the sea; towards morning it draws away and stands before the viewer as a
 * wall, its towers in the first light and the rain under it.
 *
 * That is far too much work to do for every point of the screen, and clouds are soft and slow. So they
 * are drawn into a picture of their own, all directions of the sky the viewer looks into, a good many
 * times a second. The sky shows it, and the sea looks up the light it mirrors in the same picture: the
 * rougher the water, the more blurred.
 */

/** Degrees the picture reaches to each side and up, and how it shares its height out: more to what lies low. */
const WIDE = 62;
const HIGH = 72;
const LOW = 0.58;
const RAD = Math.PI / 180;

/** Lumps along a side of the noise, and texels along a lump. */
export const LUMPS = 6;
const FINE = 11;

const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Lumps like a cauliflower's: 1 in the middle of each, falling to a sharp crease where two meet; and beside it lumps of a third their size. */
export function lumpBytes(cells = LUMPS, fine = FINE, seed = 9): Uint8Array {
  const rnd = seeded(seed);
  const n = cells * fine;
  const layer = (across: number): Float32Array => {
    const points = new Float32Array(across ** 3 * 3).map(() => 0.12 + 0.76 * rnd());
    const out = new Float32Array(n ** 3);
    const step = across / n;
    let o = 0;
    for (let k = 0; k < n; k++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const [x, y, zz] = [(i + 0.5) * step, (j + 0.5) * step, (k + 0.5) * step];
          const [cx, cy, cz] = [Math.floor(x), Math.floor(y), Math.floor(zz)];
          let near = 9;
          for (let c = 0; c < 27; c++) {
            const [ax, ay, az] = [cx + (c % 3) - 1, cy + (Math.floor(c / 3) % 3) - 1, cz + Math.floor(c / 9) - 1];
            const p = ((((az + across) % across) * across + ((ay + across) % across)) * across + ((ax + across) % across)) * 3;
            const [ex, ey, ez] = [ax + points[p]! - x, ay + points[p + 1]! - y, az + points[p + 2]! - zz];
            near = Math.min(near, ex * ex + ey * ey + ez * ez);
          }
          out[o++] = Math.max(0, 1 - near * 1.05);
        }
    return out;
  };
  const [large, small] = [layer(cells), layer(cells * 3)];
  const bytes = new Uint8Array(n ** 3 * 2);
  for (let i = 0; i < large.length; i++) {
    bytes[i * 2] = Math.round(large[i]! * 255);
    bytes[i * 2 + 1] = Math.round(small[i]! * 255);
  }
  return bytes;
}

export interface Clouds {
  users: number;
  /** Looks up the picture in a direction, `blur` steps coarser: sunlight on the clouds, light of the sky on them, how far off they are (0..1), how much of the sky they hide. */
  at(dir: V3, blur?: F | number): V4;
  update(dt: number): void;
}

const all = new WeakMap<GroundField, { clouds: Clouds; free: () => void }>();

/** Where a direction lies in the picture. */
const inPicture = (dir: V3): V2 => {
  const right = f(atan(dir.x, dir.z.negate()).div(2 * WIDE * RAD).add(0.5));
  const up = f(asin(dir.y.clamp(0, 1)).div(HIGH * RAD).clamp(0, 1).pow(LOW));
  return v2(vec2(right.clamp(0.002, 0.998), up.clamp(0.003, 0.997)));
};

export function cloudsOf(ctx: EnvironmentContext, g: Gale): Clouds {
  const known = all.get(ctx.ground);
  if (known) {
    known.clouds.users++;
    return known.clouds;
  }
  const n = LUMPS * FINE;
  const volume = new Data3DTexture(lumpBytes(), n, n, n);
  volume.format = RGFormat;
  volume.type = UnsignedByteType;
  volume.unpackAlignment = 1;
  volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping;
  volume.magFilter = volume.minFilter = LinearFilter;
  volume.needsUpdate = true;
  const lump = (p: V3): V2 => v2(v4((texture3D(volume, p.div(LUMPS)) as unknown as { level(l: unknown): unknown }).level(float(0))).xy);

  const { detail } = ctx.quality;
  const low = detail === 'low';
  const [toFace, inside] = low ? [12, 5] : detail === 'medium' ? [17, 7] : [22, 9];
  const size = low ? [768, 192] : detail === 'medium' ? [1280, 320] : [2048, 512];

  // ---- Both clouds are bodies: a number says how deep a place lies in one, less than nothing outside it.

  /** The roof (metres): it hangs down in lobes, large ones and small ones on them, and breaks up into rags at its lower side. */
  const roofBody = (p: V3, fine: boolean): { readonly deep: F; readonly lobe: F } => {
    const q = v3(vec3(p.x.sub(g.drift.mul(19)), p.y.add(g.drift.mul(2.2)), p.z.sub(g.drift.mul(11))));
    const big = f(bakedNoise(v3(vec3(q.x.div(1500), 1.7, q.z.div(2100)))));
    const l1 = lump(v3(q.div(vec3(690, 520, 690))));
    const l2 = lump(v3(q.div(vec3(235, 190, 235)).add(vec3(0.7, 0.2, 1.9))));
    let lobe = f(l1.x.mul(0.62).add(l2.x.mul(0.3)));
    if (fine) lobe = f(lobe.add(l2.y.mul(0.1)));
    return { deep: f(p.y.sub(ROOF).sub(big.mul(190)).add(lobe.sub(0.45).mul(260))), lobe };
  };

  /** The wall (kilometres): a front twenty kilometres away with towers on it, bulges on bulges. */
  const wallSmooth = (p: V3): F => {
    const across = f(p.x.sub(g.drift.mul(0.012)));
    const n1 = f(bakedNoise(v3(vec3(across.div(9), 4.1, 0.6))));
    const n2 = f(bakedNoise(v3(vec3(across.div(3.7), 8.3, 1.9))));
    const right = f(p.x.div(max(p.z.negate(), 1)));
    const face = f(p.z.negate().sub(19.5).sub(n1.mul(3)).sub(p.y.pow(2).mul(0.045)));
    // It stands highest at the sides; where the board is it is lower.
    const crest = f(float(5.6).add(n1.mul(2.6)).add(n2.mul(2)).add(smoothstep(0.12, 0.5, right.abs()).mul(2.2)).sub(p.y));
    const k = f(face.sub(crest).div(2.6).mul(0.5).add(0.5).clamp(0, 1));
    return f(mix(face, crest, k).sub(k.mul(k.oneMinus()).mul(2.6)));
  };
  /** `large`: with its largest bulges only; `middling`: with those that sit on them as well. */
  const wallBody = (p: V3, fine: boolean): { readonly deep: F; readonly large: F; readonly middling: F; readonly lobe: F } => {
    const q = v3(vec3(p.x.sub(g.drift.mul(0.012)), p.y.sub(g.drift.mul(0.006)), p.z));
    const bend = v3(vec3(bakedNoise(v3(q.div(3.1).add(3.7))), bakedNoise(v3(q.div(3.1).add(11.3))), 0).mul(0.42));
    const at = v3(q.add(bend));
    const l1 = lump(v3(at.div(vec3(3.3, 2.7, 3.3))));
    const l2 = lump(v3(at.div(vec3(1.25, 1.1, 1.25)).add(vec3(2.1, 0.6, 1.3))));
    // Where three bulges meet there is a dent and no pit.
    const dented = (x: F): F => f(x.mul(x).add(0.075).sqrt());
    const whole = wallSmooth(p);
    const deepOf = (l: F): F => f(whole.add(l.sub(0.42).mul(3)));
    const both = dented(f(l1.x.mul(0.56).add(l2.x.mul(0.28))));
    const lobe = fine ? f(both.add(l2.y.mul(0.11)).add(lump(v3(at.div(0.62).add(vec3(0.4, 1.7, 0.2)))).y.mul(0.05))) : both;
    return { deep: deepOf(lobe), large: deepOf(dented(f(l1.x.mul(0.56).add(0.16)))), middling: deepOf(both), lobe };
  };

  /** How much of the wall the sun reaches: its towers; its foot stands in the shadow of the clouds behind the viewer, which lets go of it in places. */
  const sunny = (p: V3): F => {
    const shade = f(bakedNoise(v3(vec3(p.x.div(6.5).sub(g.drift.mul(0.006)), p.y.div(4.5), 7.7))).mul(2.1).add(p.y.sub(3.1)));
    return f(smoothstep(-0.9, 1.7, shade).mul(0.93).add(0.07));
  };

  const picture = Fn(() => {
    const at = uv();
    const right = f(at.x.sub(0.5).mul(2 * WIDE * RAD));
    const up = f(at.y.pow(1 / LOW).mul(HIGH * RAD).max(0.0035));
    const dir = v3(vec3(right.sin().mul(up.cos()), up.sin(), right.cos().mul(up.cos()).negate())).toVar();
    const out = vec4(0, 0, 0, 0).toVar();
    const left = float(1).toVar();
    const deep = float(0).toVar();
    // By night what light there is comes from far away, under the clouds behind the ship, and rakes along their lower side.
    const sun = v3(mix(vec3(...toward(SHIP.at + 6, 9)), sunDir(g), smoothstep(0.05, 0.6, risen(g))).normalize()).toVar();

    // ---- The wall, which stands behind the last of the roof
    If(g.passed.greaterThan(0.02), () => {
      const flat = f(max(dir.z.negate(), 0.16));
      // A little more from above and from the side than it is: so every bulge throws a shadow on the next.
      const above = v3(sun.add(vec3(-0.5, 0.42, 0)).normalize()).toVar();
      const t = f(float(14).div(flat)).toVar();
      const closest = float(-9).toVar();
      const nearest = f(t).toVar();
      const stride = 0.17;
      /** What a place at the skin of the wall has of the sun, and of the sky's light. */
      const lightAt = (p: V3, here: ReturnType<typeof wallBody>): { readonly lit: F; readonly sky: F } => {
        // Large bulges have a bright side and a dark one, the smaller ones on them only lend it relief:
        // small and dark at once is what a stain looks like.
        const large = f(here.large.sub(wallBody(v3(p.add(above.mul(1.2))), false).large).div(1.2));
        const middling = f(here.middling.sub(wallBody(v3(p.add(above.mul(0.36))), false).middling).div(0.36));
        const crease = f(smoothstep(0.24, 0.66, here.lobe));
        const over = f(exp(max(wallBody(v3(p.add(vec3(0, 0.9, 0.35))), false).deep, 0).div(-1.1)));
        return {
          lit: f(smoothstep(-0.42, 1.02, large).mul(0.95).add(0.17).mul(smoothstep(-1.2, 1.4, middling).mul(0.52).add(0.5)).mul(crease.mul(0.18).add(0.84)).mul(sunny(p))),
          // Even in a deep crease there is light: what the vapour round it throws about.
          sky: f(over.mul(0.5).add(0.5).mul(crease.mul(0.4).add(0.6)).mul(smoothstep(0.4, 6, p.y).mul(0.65).add(0.35))),
        };
      };
      Loop({ start: int(0), end: int(toFace + inside) }, () => {
        If(left.lessThan(0.02).or(t.mul(flat).greaterThan(40)), () => {
          Break();
        });
        const p = v3(dir.mul(t)).toVar();
        const near = wallBody(p, true);
        const d = f(near.deep).toVar();
        const lobe = f(near.lobe).toVar();
        If(d.greaterThan(closest), () => {
          closest.assign(d);
          nearest.assign(t);
        });
        If(d.lessThan(0), () => {
          t.addAssign(d.mul(-0.62).max(0.09));
        }).Else(() => {
          // Its base is flat and hangs a kilometre over the sea.
          // Under it the rain falls, in sheets and gaps, and the wind bends it.
          const falls = f(smoothstep(-0.12, 0.42, bakedNoise(v3(vec3(p.x.add(p.y.mul(0.7)).div(3.4).sub(g.drift.mul(0.004)), 3.3, p.z.div(5))))).mul(0.13).add(0.006));
          const thick = f(smoothstep(0, 0.22, d).mul(mix(falls, 1, smoothstep(0.75, 1.35, p.y.add(lobe.mul(0.5))))));
          const { lit, sky } = lightAt(p, near);
          const taken = f(exp(thick.mul(-stride * 9)));
          const w = f(left.mul(taken.oneMinus()));
          out.addAssign(vec4(lit.mul(w), sky.mul(w), 0, 0));
          deep.addAssign(w.mul(t.div(40)));
          left.mulAssign(taken);
          t.addAssign(stride);
        });
      });
      // A crease between two bulges is no hole: what lies behind it is the same cloud, in its own shadow.
      // Nor is there one where a line of sight slips through between them, or runs along the side of one.
      const slit = f(smoothstep(-0.36, -0.06, closest));
      const behind = f(max(smoothstep(-0.6, 1.2, wallSmooth(v3(dir.mul(float(26).div(flat))))), slit).mul(smoothstep(0.9, 1.6, dir.y.mul(26).div(flat))));
      // It has the light of the bulge that the line of sight came nearest to.
      const skin = v3(dir.mul(nearest)).toVar();
      const beside = lightAt(skin, wallBody(skin, true));
      out.addAssign(vec4(beside.lit, beside.sky, 0, 0).mul(left.mul(behind)));
      deep.addAssign(left.mul(behind).mul(0.65));
      left.mulAssign(behind.oneMinus());
      // As it draws away it comes out of the rain.
      const there = f(smoothstep(0.02, 0.55, g.passed));
      out.mulAssign(there);
      deep.mulAssign(there);
      left.assign(mix(float(1), left, there));
    });

    // ---- The roof, over and before all else: seen from below
    If(g.passed.lessThan(0.985), () => {
      // In the end only rags are left of it.
      const gone = f(g.passed.mul(620));
      const t = f(float(ROOF - 330).div(dir.y)).toVar();
      const stride = f(float(26).div(dir.y.max(0.09)));
      const [through, light, sky, away] = [float(1).toVar(), float(0).toVar(), float(0).toVar(), float(0).toVar()];
      Loop({ start: int(0), end: int(toFace + inside) }, () => {
        If(through.lessThan(0.02).or(t.greaterThan(19_000)), () => {
          Break();
        });
        const p = v3(dir.mul(t)).toVar();
        const near = roofBody(p, true);
        const d = f(near.deep.sub(gone)).toVar();
        const lobe = f(near.lobe).toVar();
        If(d.lessThan(0).or(p.y.greaterThan(1500)), () => {
          t.addAssign(d.mul(-0.6).max(9).div(dir.y.mul(0.8).add(0.12)));
        }).Else(() => {
          const thick = f(smoothstep(0, 70, d));
          const before = f(max(roofBody(v3(p.add(sun.mul(120))), false).deep.sub(gone), 0).div(110).add(max(roofBody(v3(p.add(sun.mul(420))), false).deep.sub(gone), 0).div(300)));
          // What hangs lowest is the thickest: the light of the night only comes through between the lobes.
          const thin = f(smoothstep(0.62, 0.16, lobe));
          const taken = f(exp(thick.mul(-0.62)));
          const w = f(through.mul(taken.oneMinus()));
          light.addAssign(exp(before.negate()).mul(w));
          sky.addAssign(thin.mul(thin).mul(0.94).add(0.06).mul(w));
          away.addAssign(w.mul(t.div(20_000)));
          through.mulAssign(taken);
          t.addAssign(stride);
        });
      });
      // Where the steps ran out before a line of sight was through there is cloud as well, and no hole.
      const rest = f(through.mul(smoothstep(19_000, 15_000, t)));
      light.addAssign(rest.mul(0.32));
      sky.addAssign(rest.mul(0.24));
      away.addAssign(rest.mul(t.div(20_000)));
      through.subAssign(rest);
      const seen = f(through.oneMinus());
      out.assign(vec4(mix(out.x, light.div(seen.max(1e-3)), seen), mix(out.y, sky.div(seen.max(1e-3)), seen), 0, 0));
      deep.assign(mix(deep, away.div(seen.max(1e-3)), seen));
      left.mulAssign(through);
    });
    return vec4(out.x, out.y, deep, left.oneMinus());
  })();

  const node = rtt(picture, size[0], size[1], { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false, autoUpdate: false } as object);
  (node as unknown as { name: string }).name = 'storm clouds';
  const renewed = node as unknown as { textureNeedsUpdate: boolean; value: Texture; dispose(): void; sample(uv: unknown): { level(l: unknown): unknown } };

  let since = Infinity;
  /** Seconds from one picture of the clouds to the next. */
  const often = (low ? 2 : 1) / 24;
  const clouds: Clouds = {
    users: 1,
    at: (dir, blur = 0) => v4(renewed.sample(inPicture(dir)).level(float(0).add(blur))),
    update(dt) {
      since += dt;
      if (since < often) return;
      since = 0;
      renewed.textureNeedsUpdate = true;
    },
  };
  all.set(ctx.ground, {
    clouds,
    free: () => {
      renewed.dispose();
      volume.dispose();
    },
  });
  return clouds;
}

export function releaseClouds(ctx: EnvironmentContext): void {
  const known = all.get(ctx.ground);
  if (!known || --known.clouds.users > 0) return;
  known.free();
  all.delete(ctx.ground);
}

/** The bow in the rain: how bright each of its colours is in a direction, and how much brighter the sky is inside it. */
export function rainbow(g: Gale, dir: V3): V3 {
  const [x, , z] = toward(OPPOSITE, 0);
  const down = f(g.sunUp.mul(-RAD));
  const middle = v3(vec3(down.cos().mul(x), down.sin(), down.cos().mul(z)));
  const angle = f(acos(dot(dir, middle).clamp(-1, 1)).div(RAD));
  // Every colour leaves the drops at its own angle, and the sun is half a degree wide: the colours run into each other.
  const band = (at: number, wide: number): F => f(exp(angle.sub(at).div(wide).pow(2).negate()));
  const first = v3(vec3(band(42.1, 0.62).add(band(40.4, 0.4).mul(0.2)), band(41.45, 0.6), band(40.75, 0.72)));
  const second = v3(vec3(band(50.7, 0.95), band(51.9, 1), band(53.2, 1.15)).mul(0.36));
  // Inside the first bow the drops throw back a little white light, between the two bows none.
  const inside = f(smoothstep(41, 38.5, angle).mul(exp(angle.sub(40).div(22))).mul(0.1));
  const between = f(smoothstep(42.4, 43.6, angle).mul(smoothstep(50.4, 49, angle)).mul(-0.035));
  return v3(first.add(second).add(inside).add(between));
}

/** The whole sky in a direction, as the eye sees it (`blur`: steps coarser, for the water), with the rain before it. */
export function skyColour(g: Gale, clouds: Clouds, dir: V3, blur: F | number = 0): V3 {
  const c = g.light.color;
  const seen = clouds.at(dir, blur);
  let sky: V3 = v3(mix(c.clear, c.clear.mul(0.5), smoothstep(0.05, 0.6, dir.y)));
  // Under the clouds one looks out into the light beyond the storm.
  sky = v3(mix(sky, v3(c.haze.mul(1.12).add(c.sunlit.mul(risen(g).mul(0.16)))), exp(dir.y.max(0).div(-0.055))));
  // What the clouds have of the sun: at dawn it only reaches what stands high or far to the sides, and later the middle stays in the shadow of the storm.
  const right = f(atan(dir.x, dir.z.negate()).div(RAD));
  const near = f(exp(right.sub(SHIP.at + 6).div(38).pow(2).negate()).mul(0.8).add(0.2));
  const part = f(mix(near, mix(float(0.3), 1, sideOf(dir, 9, 27)), risen(g)));
  const lit = v3(c.dark.mul(seen.w).add(c.cloud.sub(c.dark).max(0).mul(seen.y)).add(c.sunlit.sub(c.cloud.mul(0.6)).max(0).mul(seen.x).mul(part)));
  // Lightning inside them: brightest where the cloud is thin before it, and never even.
  const flash = f(flashIn(g, dir).mul(seen.y.mul(seen.y).mul(2.9).add(0.08)).mul(seen.w));
  sky = v3(sky.mul(seen.w.oneMinus()).add(lit).add(c.flash.mul(flash)));
  // Through kilometres of rain the clouds are paler, and at the horizon nothing is left of them.
  const away = f(seen.z.mul(mix(float(20), 40, g.passed)));
  const gone = f(exp(away.mul(g.thick).mul(mix(float(-0.085), -0.03, g.passed))).oneMinus().max(exp(dir.y.max(0).div(-0.016)).mul(0.92)));
  sky = v3(mix(sky, hazeColour(g, dir), gone.clamp(0, 1)));
  return v3(sky.add(c.sky.mul(gleam(g, dir)).mul(g.passed.oneMinus()).mul(0.3)));
}

/** Sheets of rain that hang under the clouds far away, blown aslant: how dense they are in a direction, 0..1. */
export function curtains(g: Gale, dir: V3): F {
  const right = f(atan(dir.x, dir.z.negate()).div(RAD));
  const up = f(asin(dir.y.clamp(-1, 1)).div(RAD));
  const slant = f(right.add(up.mul(0.45)).sub(g.drift.mul(0.05)));
  const broad = f(bakedNoise(v3(vec3(slant.div(9), 2.3, g.drift.mul(0.01)))).mul(0.7).add(0.45));
  const fine = f(bakedNoise(v3(vec3(slant.div(1.7), up.div(26), 5.1))).mul(0.3).add(1));
  return f(broad.mul(fine).clamp(0, 1).mul(smoothstep(13, 1.5, up)).mul(smoothstep(-0.6, 0.4, up)));
}
