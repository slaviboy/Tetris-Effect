import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { Break, Fn, If, Loop, cameraPosition, clamp, dot, exp, float, int, max, mix, normalize, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { bakedNoise, clearFront, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, PLAIN, WALL, airOf, as, asShown, dustColor, f, lumpNode, releaseAir, sideOf, tick, v3, type F, type V2, type V3, type V4 } from './shared';
import { GLOWS } from './storm';

const schema = z.object({
  /** Units across one of the great billows, and how far they stand out of the wall. */
  lump: z.number().positive().default(118),
  relief: z.number().min(0).default(120),
  /** Units from the first veil of dust to where nothing is seen through it any more. */
  soft: z.number().positive().default(17),
  /** How far the wall steps back straight ahead, behind the board: share of its distance, and units besides. */
  bay: z.tuple([z.number(), z.number()]).default([0.14, 30]),
  /** How far back its upper part leans (share of its height). */
  lean: z.number().min(0).default(0.2),
  /** Steps on the way to its face, and through it, at High detail. */
  steps: z.number().int().min(6).max(40).default(20),
  depth: z.number().int().min(3).max(16).default(9),
  /** Share of its light it keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.36),
  /** Times the light of the lightning inside it. */
  lightning: z.number().min(0).default(1),
  /** Times the light the front of a clear leaves on it. */
  wave: z.number().min(0).default(0.35),
});
type Params = z.infer<typeof schema>;

/** The dome it is drawn on: behind everything the land has. */
const DOME = 1750;

/**
 * The storm's wall: a front of sand as high as a mountain, over the whole width of the land, that rolls
 * on over the plain. It is not a picture and not a cloud of dots but a body of dust: every pixel's line
 * of sight is followed to where the first veil of it hangs, and then on into it until nothing is seen
 * any more. On the way each piece of it is lit by what light still reaches it: from the side by moon or
 * sun, less the more dust lies before it; from above by the sky; and from inside by lightning, which
 * shines brightest in the creases between the billows, because they are nearer to it.
 */
export const wallLayer: ComponentFactory<Params> = {
  type: 'sandstormWall',
  version: 1,
  description: 'The front of the sandstorm: a rolling wall of dust as high as a mountain, lit by moon, sun and the lightning inside it.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const { detail } = ctx.quality;
    const low = detail === 'low';
    const share = low ? 0.55 : detail === 'medium' ? 0.78 : detail === 'ultra' ? 1.35 : 1;
    const steps = Math.round(p.steps * Math.min(1.2, share));
    const inside = Math.max(4, Math.round(p.depth * share));
    /** Units from one look into the dust to the next. */
    const stride = (p.soft * 4.6) / inside;

    /** What changes slowly along the wall: where it stands forward, how high its crest is there. */
    const sweep = (x: F): V2 => as<V2>(vec3(bakedNoise(v3(vec3(x.div(360), 0.37, u.boil.mul(0.004)))), bakedNoise(v3(vec3(x.div(190), 5.2, u.boil.mul(0.006)))), 0).xy);

    /** The wall without its billows: how deep a point lies behind its smooth face (units, less than nothing in front of it). */
    const plainBody = (pos: V3, s: V2): F => {
      const h = f(pos.y.sub(PLAIN));
      const depth = float(EYE.z).sub(u.front).sub(pos.z);
      const r = f(max(h, 0).div(WALL));
      const middle = pos.x.div(u.front.mul(0.3).add(80));
      const bay = exp(middle.mul(middle).negate()).mul(u.front.mul(p.bay[0]).add(p.bay[1]));
      const lean = r.mul(0.05).add(r.mul(r).mul(r).mul(p.lean)).mul(WALL);
      const face = f(depth.sub(bay).sub(lean).add(s.x.mul(76)).add(exp(h.max(0).div(-22)).mul(26)));
      const crest = f(float(WALL * 0.9).add(s.x.mul(40)).add(s.y.mul(52)).add(u.swell.mul(16)).sub(h).mul(1.15));
      // The two surfaces melt into each other: the wall has a round shoulder.
      const k = clamp(face.sub(crest).div(84).mul(0.5).add(0.5), 0, 1);
      return f(mix(face, crest, k).sub(k.mul(k.oneMinus()).mul(84)));
    };

    /** A point among the billows, in billows. They roll up the face and over its shoulder. */
    const among = (pos: V3): V3 => {
      const depth = float(EYE.z).sub(u.front).sub(pos.z);
      return v3(vec3(pos.x, pos.y.mul(1.06).sub(u.boil.mul(3)), depth.mul(0.9).add(u.boil.mul(1.2))).div(p.lump));
    };
    /** What keeps them from standing in rows. */
    const bent = (q: V3): V3 => v3(vec3(bakedNoise(v3(q.mul(0.71).add(3.7))), bakedNoise(v3(q.mul(0.71).add(11.3))), bakedNoise(v3(q.mul(0.71).add(6.1)))).mul(0.36));
    /** Billows on billows, 0 in the deepest creases .. 1 on the tops: the large two alone, or all of them. */
    const billows = (q: V3, fine: boolean): F => {
      const a = f(lumpNode(air, q).x);
      const b = f(lumpNode(air, v3(q.mul(2.17).add(vec3(1.7, u.boil.mul(-0.02), 0.4)))).x);
      if (!fine) return f(a.mul(0.62).add(b.mul(0.25)).add(0.065));
      const c = f(lumpNode(air, v3(q.mul(4.9).add(vec3(0.3, u.boil.mul(-0.045), 2.1)))).x);
      let sum = f(a.mul(0.62).add(b.mul(0.25)).add(c.mul(0.1)).add(0.015));
      if (!low) sum = f(sum.add(bakedNoise(v3(q.mul(9.3).add(vec3(0, u.boil.mul(-0.08), 0)))).mul(0.035)));
      return sum;
    };
    /** How deep a point lies in the dust. */
    const deep = (pos: V3, s: V2, bend: V3, fine = false): F => f(plainBody(pos, s).add(billows(v3(among(pos).add(bend)), fine).sub(0.46).mul(p.relief)));

    const material = new MeshBasicNodeMaterial();
    material.colorNode = Fn(() => {
      const dir = v3(normalize(positionWorld.sub(cameraPosition)));
      const eye = cameraPosition;
      const ahead = f(max(dir.z.negate(), 0.06));
      const seen = vec4(0, 0, 0, 0).toVar();
      const start = f(max(float(EYE.z).sub(u.front).sub(eye.z).negate().sub(p.relief * 0.62 + 40), 0.5).div(ahead));
      // A line of sight that is over the crest where the wall begins stays over it.
      const highest = f(eye.y.add(dir.y.mul(start)).sub(PLAIN));
      If(dir.z.lessThan(-0.05).and(highest.lessThan(WALL * 1.36).or(dir.y.lessThan(0.02))), () => {
        const t = float(start).toVar();
        const first = float(-1).toVar();
        const s = as<V2>(sweep(f(eye.x.add(dir.x.mul(start.add(60)))))).toVar();
        const L = v3(u.light);
        Loop({ start: int(0), end: int(steps + inside) }, () => {
          const pos = v3(eye.add(dir.mul(t)));
          const q0 = v3(among(pos));
          const bend = v3(bent(q0)).toVar();
          const now = f(deep(pos, as<V2>(s), bend)).toVar();
          If(now.lessThan(-p.soft * 0.6), () => {
            // ---- Before it, or between two billows: on to where the next veil may hang
            t.addAssign(clamp(now.mul(-0.6), 4, 96));
          }).Else(() => {
            // ---- In it
            const b = billows(v3(q0.add(bend)), true);
            const d = f(plainBody(pos, as<V2>(s)).add(b.sub(0.46).mul(p.relief)));
            const thick = f(smoothstep(-p.soft * 0.5, p.soft, d));
            If(thick.greaterThan(0.004), () => {
              If(first.lessThan(0), () => {
                first.assign(t);
              });
              const h = f(pos.y.sub(PLAIN));
              const before = (way: number, thin: number): F => f(max(deep(v3(pos.add(L.mul(way))), as<V2>(s), bend), 0).div(thin));
              const dark = low ? before(34, 24) : f(before(22, 24).add(before(80, 66)));
              const reached = f(exp(dark.negate()));
              const above = f(exp(max(deep(v3(pos.add(vec3(0, 46, 14))), as<V2>(s), bend), 0).div(-46)));
              // Two billows shade each other where they meet: large creases are dark, small ones only a little.
              const crease = f(smoothstep(0.1, 0.66, b));
              const sunlit = f(mix(1, smoothstep(-55, 55, h.sub(u.lit).add(b.sub(0.4).mul(170))), u.rising));
              // Dust hands the light on: what lies in the shade still has a little of it, and nothing in it is quite black.
              const light = f(reached.mul(crease.mul(0.55).add(0.45)).add(0.05).mul(sunlit));
              const sky = f(above.mul(0.72).add(0.28).mul(crease.mul(0.6).add(0.4)));
              let color: V3 = v3(u.color.shade.mul(sky.mul(1.45)).add(u.color.lit.sub(u.color.shade).max(0).mul(light)));
              // Before the sun reaches it, the crest already has the red of the sky.
              color = v3(color.add(u.color.low.mul(0.3).mul(sky).mul(u.rising).mul(sunlit.oneMinus()).mul(smoothstep(30, 260, h))));
              // The higher, the more light: at its foot it stands in its own dust.
              color = v3(color.mul(smoothstep(-0.2, 0.9, h.div(WALL)).mul(0.74).add(0.34)));

              // Lightning, from where it burns: nearest to it are the creases.
              let flash: F = float(0);
              for (let i = 0; i < GLOWS; i++) {
                const g = as<V4>(u.glows.element(int(i)));
                // Through dust of uneven thickness: the light has no round edge.
                const way = vec3(pos.x.sub(g.x), h.sub(g.y), float(EYE.z).sub(u.front).sub(pos.z).sub(g.z)).add(bend.mul(210));
                const d2 = f(dot(way, way));
                flash = f(flash.add(exp(d2.div(-6500)).mul(0.85).add(exp(d2.div(-42000)).mul(0.6)).mul(g.w)));
              }
              // Red where it only just comes through, gold where it burns.
              const through = v3(mix(vec3(1, 0.3, 0.07), vec3(1, 0.6, 0.22), smoothstep(0.1, 1.4, flash)));
              color = v3(color.add(through.mul(u.color.glow.x).mul(flash.mul(p.lightning * 0.36).mul(mix(1.7, 0.42, crease)))));
              color = v3(color.add(u.color.glow.mul(clearFront(pos)).mul(p.wave * 0.1).mul(crease)));
              const a = f(exp(thick.mul(stride).div(-p.soft * 0.62)).oneMinus().mul(seen.w.oneMinus()));
              seen.addAssign(vec4(color.mul(a), a));
            });
            t.addAssign(stride);
          });
          If(seen.w.greaterThan(0.985).or(eye.y.add(dir.y.mul(t)).sub(PLAIN).greaterThan(WALL * 1.5)), () => {
            Break();
          });
        });

        If(seen.w.greaterThan(0.002), () => {
          // What is left is closed: nothing shines through a wall like this but at its rim.
          const alpha = f(clamp(seen.w.div(0.97), 0, 1));
          let color: V3 = v3(seen.xyz.div(max(seen.w, 1e-3)));

          // The raised dust at its foot, and the clear air in between.
          const h = f(eye.y.add(dir.y.mul(first)).sub(PLAIN));
          const sand = dustColor(air, dir);
          const foot = f(exp(max(h, 0).div(-24)).mul(0.8));
          color = v3(mix(color, sand, max(foot, f(exp(first.mul(u.color.air.x).mul(-1e-3)).oneMinus()).mul(0.7))));
          // Close to it there is no shape any more, only driving sand.
          color = v3(mix(color, sand, smoothstep(60, 330, u.front).oneMinus()));
          const middle = f(mix(float(p.calm), 1, sideOf(v3(eye.add(dir.mul(first))))));
          color = v3(color.mul(mix(middle, 1, u.dust)));
          seen.assign(vec4(asShown(v3(color.mul(brightness))), alpha));
        });
      });
      return vec4(seen.xyz, seen.w.mul(u.here).mul(presence).mul(smoothstep(-40, 10, u.front)));
    })();
    material.side = BackSide;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    const mesh = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    mesh.position.set(EYE.x, EYE.y, EYE.z);
    mesh.renderOrder = -20;
    mesh.frustumCulled = false;
    mesh.name = 'wall';

    return {
      object: mesh,
      reactive: { brightness },
      update(frame) {
        tick(ctx, air, frame);
        mesh.visible = u.front.value > -40 && u.here.value > 0.002 && presence.value > 0.002;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        releaseAir(ctx);
      },
    };
  },
};
