import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, Vector4, type Material } from 'three/webgpu';
import { attribute, cameraPosition, cos, exp, float, fract, int, max, mix, mod, normalize, positionWorld, sin, smoothstep, uniformArray, vec3, vec4 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory, type DotCloud } from '@prismfall/sdk';
import { crests } from './crests';
import { EYE, PLAIN, WIND, airOf, as, asShown, dustColor, f, inDust, releaseAir, sideOf, tick, v3, windNode, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** Grains in the wind; how long each is drawn (units at a wind of 1). */
  grains: z.number().int().min(0).max(30_000).default(8000),
  streak: z.number().min(0).default(1.5),
  /** Clouds torn off the crests of the dunes. */
  plumes: z.number().int().min(0).max(12_000).default(2600),
  /** Curtains of sand that rush by while the storm is here. */
  curtains: z.number().int().min(0).max(6).default(4),
  /** Share of its light the sand keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.34),
});
type Params = z.infer<typeof schema>;

/** The box the grains fly through, along the wind and across it (units), around a point before the viewer. */
const BOX = { along: 210, across: 190, x: 0, z: -38 } as const;
/** Puffs of dust that landings leave, at a time, and the clouds each is made of. */
const PUFFS = 4;
const PUFF = 40;
/** Where a landing stirs up the ground: behind the board, so that nothing is drawn over it. */
const PUFF_AT = -15;

/** The sand that flies: single grains in the wind, dunes that smoke, puffs under a landing, and the curtains that rush by inside the storm. */
export const sandLayer: ComponentFactory<Params> = {
  type: 'sandstormSand',
  version: 1,
  description: 'Sand in the wind: flying grains, smoking dune crests, puffs under landings, and curtains of sand inside the storm.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const group = new Group();
    const brightness = floatUniform(1);
    const amount = floatUniform(1);
    const presence = floatUniform(1);
    const clouds: DotCloud[] = [];
    const rand = seeded(17);

    /** What flying sand looks like at a place: the light that falls on it, and the wall's or the storm's own sand between it and the eye. */
    const sandLight = (at: V3, thin: number): V3 => {
      const lit = v3(u.color.lit.mul(0.8).add(u.color.sky.mul(0.25)).add(u.color.glow.mul(u.shine).mul(0.16)));
      // Inside the storm it is lit from above only, a little more than what flies behind it.
      const dir = v3(normalize(at.sub(cameraPosition)));
      const inside = v3(dustColor(air, dir).mul(1.7).add(u.color.glow.mul(u.shine).mul(0.1)));
      const c = v3(mix(lit, inside, smoothstep(0.1, 0.7, u.dust)));
      const middle = f(mix(float(p.calm), 1, sideOf(at, 10, 24)));
      return asShown(v3(inDust(air, v3(c.mul(thin)), at).mul(middle).mul(brightness)));
    };
    const add = (c: DotCloud): void => {
      (c.object.material as Material).userData.ownNight = true;
      group.add(c.object);
      clouds.push(c);
    };

    // ---- Grains: every one runs down the wind through its box and begins anew at the other end
    const n = scaledCount(p.grains, ctx.quality.detail, ctx.quality.particles);
    if (n > 0) {
      const positions = new Float32Array(n * 3);
      const extra = new Float32Array(n * 4);
      const sizes = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        // Most of the sand flies low; the box is filled evenly otherwise.
        positions.set([rand() * BOX.along, 0.15 + 27 * rand() ** 2.6, (rand() - 0.5) * BOX.across], i * 3);
        extra.set([0.75 + 0.6 * rand(), rand() * Math.PI * 2, 0.6 + 0.9 * rand(), 0], i * 4);
        sizes[i] = 0.035 + 0.05 * rand() ** 2;
      }
      add(
        dotCloud({
          positions,
          extra,
          sizes,
          blend: 'normal',
          minPixels: 1.1,
          near: [5, 14],
          renderOrder: 6,
          name: 'grains:particles',
          position: (d) => {
            const along = f(mod(d.home.x.add(u.blown.mul(d.extra.x)), BOX.along).sub(BOX.along / 2));
            const x = f(along.mul(WIND.x).sub(d.home.z.mul(WIND.z)).add(BOX.x));
            const z1 = f(along.mul(WIND.z).add(d.home.z.mul(WIND.x)).add(BOX.z));
            // It rises and sinks on its way, and in the storm it flies at every height.
            const hop = sin(along.mul(0.11).add(d.extra.y)).mul(0.5).add(0.5);
            const y = f(d.home.y.mul(hop.mul(0.6).add(0.4)).mul(u.dust.mul(0.9).add(1)).add(PLAIN + 0.1));
            return vec3(x, y, z1) as never;
          },
          light: (_d, at) => sandLight(at as unknown as V3, 1.25) as never,
          scale: (d, at) => {
            const w = windNode(air, f(at.x), f(at.z));
            const share = f(w.sub(0.32).mul(0.62).add(u.dust.mul(0.5)).add(0.1).mul(amount));
            return smoothstep(d.seed, d.seed.add(0.08), share).mul(1) as never;
          },
          opacity: (d, at) => {
            const place = at as unknown as V3;
            // Nothing flies before the board, and only a little of it behind.
            const side = sideOf(place, 10.5, 25);
            const behind = f(smoothstep(-9, -16, place.z).mul(0.22));
            const ends = f(d.home.x.add(u.blown.mul(d.extra.x)));
            const on = mod(ends, BOX.along).div(BOX.along);
            return max(side, behind).mul(smoothstep(0, 0.08, on)).mul(smoothstep(1, 0.92, on)).mul(0.75) as never;
          },
          stretch: (d, at) => {
            const w = windNode(air, f(at.x), f(at.z));
            return vec3(WIND.x, sin(d.extra.y).mul(0.05), WIND.z).mul(w.mul(0.7).add(0.35).add(u.dust.mul(1.1)).mul(d.extra.z).mul(p.streak)) as never;
          },
        }),
      );
    }

    // ---- The dunes smoke: small clouds torn off their crests
    const m = scaledCount(p.plumes, ctx.quality.detail, ctx.quality.particles);
    const from = m > 0 ? crests(Math.max(12, Math.round(m / 26))) : [];
    if (from.length > 0) {
      const positions = new Float32Array(m * 3);
      const extra = new Float32Array(m * 4);
      const sizes = new Float32Array(m);
      for (let i = 0; i < m; i++) {
        const c = from[Math.floor(rand() * from.length)]!;
        const off = (rand() - 0.5) * 9;
        positions.set([c.x - WIND.z * off, c.y + 0.1, c.z + WIND.x * off], i * 3);
        // When in its life it is now, how long the whole of it takes, how far it is carried, how high it is thrown.
        extra.set([rand(), 0.16 + 0.14 * rand(), (9 + 15 * rand()) * (0.6 + c.high / 9), 0.5 + 1.6 * rand() ** 2], i * 4);
        sizes[i] = 1.5 + 2.6 * rand();
      }
      const age = (d: { extra: V4 }): F => f(fract(d.extra.x.add(u.time.mul(d.extra.y))));
      add(
        dotCloud({
          positions,
          extra,
          sizes,
          blend: 'normal',
          near: [16, 36],
          maxPixels: 260,
          renderOrder: 4,
          name: 'plumes:particles',
          position: (d) => {
            const t = age(d as never);
            return v3(d.home.add(vec3(WIND.x, 0, WIND.z).mul(t.mul(d.extra.z)))).add(vec3(0, t.mul(t.oneMinus()).mul(4).mul(d.extra.w).sub(t.mul(t).mul(1.4)), 0)) as never;
          },
          scale: (d) => age(d as never).mul(1.5).add(0.35) as never,
          light: (_d, at) => sandLight(at as unknown as V3, 1.05) as never,
          opacity: (d, at) => {
            const t = age(d as never);
            const w = windNode(air, f(at.x), f(at.z));
            // Far out they are specks and no smoke any more.
            const far = smoothstep(150, 330, at.sub(cameraPosition).length()).oneMinus();
            return smoothstep(0, 0.12, t).mul(smoothstep(0.3, 1, t).oneMinus()).mul(w.sub(0.16).max(0)).mul(0.17).mul(amount).min(0.4).mul(far) as never;
          },
        }),
      );
    }

    // ---- Puffs: a landing stirs up the ground behind the board
    const puffs = Array.from({ length: PUFFS }, () => new Vector4(0, 0, -99, 0));
    const puff = uniformArray(puffs, 'vec4');
    let slot = 0;
    {
      const total = PUFFS * PUFF;
      const positions = new Float32Array(total * 3);
      const extra = new Float32Array(total * 4);
      for (let i = 0; i < total; i++) {
        extra.set([Math.floor(i / PUFF), rand() * Math.PI * 2, 0.35 + 0.65 * rand(), rand()], i * 4);
      }
      const of = (d: { extra: V4 }): V4 => as<V4>(puff.element(int(d.extra.x.add(0.5))));
      const since = (d: { extra: V4 }): F => f(max(u.time.sub(of(d).z), 0));
      add(
        dotCloud({
          positions,
          extra,
          sizes: 2.4,
          blend: 'normal',
          maxPixels: 260,
          renderOrder: 5,
          name: 'puffs:particles',
          position: (d) => {
            const e = d as never as { extra: V4 };
            const t = since(e);
            // Out in a ring, slower and slower, while the wind takes it along.
            const out = f(exp(t.mul(-1.7)).oneMinus().mul(6.5).mul(d.extra.z).add(1));
            const w = windNode(air, f(of(e).x), float(PUFF_AT));
            const carried = f(t.mul(t).mul(3.2).add(t.mul(1.5)).mul(w.mul(0.8).add(0.3)));
            const y = f(d.extra.w.mul(exp(t.mul(-1.3)).oneMinus()).mul(2.6).add(PLAIN + 0.5));
            return vec3(of(e).x.add(cos(d.extra.y).mul(out).mul(1.5)).add(carried.mul(WIND.x)), y, float(PUFF_AT).add(sin(d.extra.y).mul(out).mul(0.7))) as never;
          },
          scale: (d) => since(d as never).mul(0.9).add(0.5).min(2.6) as never,
          light: (_d, at) => sandLight(at as unknown as V3, 1.5) as never,
          opacity: (d) => {
            const e = d as never as { extra: V4 };
            const t = since(e);
            return smoothstep(0, 0.12, t).mul(exp(t.mul(-1.25))).mul(of(e).w).mul(0.3) as never;
          },
        }),
      );
    }

    // ---- Curtains: inside the storm the sand comes in sheets, one behind the other
    const sheets = Math.min(p.curtains, ctx.quality.detail === 'low' ? 2 : 6);
    const away = [-13, -29, -56, -96, -150, -220].slice(0, sheets);
    let curtain: Mesh | null = null;
    if (sheets > 0) {
      // Far ones first: they are laid over one another in this order.
      const [positions, own, index]: number[][] = [[], [], []];
      [...away].reverse().forEach((z1, k) => {
        const ahead = EYE.z - z1;
        const half = ahead * 1.6 + 6;
        const top = EYE.y + ahead * 0.62 + 4;
        positions!.push(-half, PLAIN - 1.5, z1, half, PLAIN - 1.5, z1, half, top, z1, -half, top, z1);
        own!.push(k, k, k, k);
        index!.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions!), 3));
      geometry.setAttribute('own', new BufferAttribute(new Float32Array(own!), 1));
      geometry.setIndex(index!);
      const at = v3(positionWorld);
      const own1 = f(attribute('own', 'float'));
      // The sheet's own streaks: long along the wind, thin across it, falling and rising in bows.
      const run = f(at.x.sub(u.blown.mul(WIND.x * 1.05)));
      const far = f(float(EYE.z).sub(at.z).div(60));
      const bow = f(bakedNoise(v3(vec3(run.div(70), own1.mul(3.7), u.time.mul(0.05)))).mul(9));
      const y = f(at.y.add(bow));
      const broad = bakedNoise(v3(vec3(run.div(far.mul(26).add(24)), y.div(far.mul(8).add(8.5)), own1.mul(5.3).add(u.time.mul(0.09)))));
      const thin = bakedNoise(v3(vec3(run.div(far.mul(11).add(12)), y.div(far.mul(1.6).add(1.9)), own1.mul(2.9).add(u.time.mul(0.21)))));
      const sheet = f(smoothstep(-0.12, 0.62, broad.add(thin.mul(0.42))));
      // Some come between the eye and the light and are dark, others stand in it.
      const tone = f(smoothstep(-0.35, 0.4, bakedNoise(v3(vec3(run.div(far.mul(40).add(46)), y.div(far.mul(14).add(15)), own1.mul(7.7).add(u.time.mul(0.07)))))));
      const low = f(smoothstep(26, -6, at.y.sub(PLAIN)).mul(0.35).add(0.65));
      const dir = v3(normalize(at.sub(cameraPosition)));
      const middle = sideOf(at, 9.5, 25);
      const color = v3(dustColor(air, dir).mul(mix(0.42, 1.75, tone)).add(u.color.glow.mul(u.shine).mul(0.1).mul(sheet)));
      const shut = f(smoothstep(0.18, 0.85, u.dust).mul(amount));
      const alpha = f(sheet.mul(low).mul(shut).mul(mix(0.3, 0.74, middle)));
      const material = new MeshBasicNodeMaterial();
      material.colorNode = vec4(asShown(v3(color.mul(mix(float(p.calm + 0.2), 1, middle)).mul(brightness))), alpha.mul(presence));
      material.transparent = true;
      material.depthWrite = false;
      material.side = DoubleSide;
      material.fog = false;
      material.userData.ownNight = true;
      noBloom(material);
      curtain = new Mesh(geometry, material);
      curtain.frustumCulled = false;
      curtain.renderOrder = 3;
      curtain.name = 'curtains';
      group.add(curtain);
    }

    return {
      object: group,
      reactive: { brightness, amount },
      update(frame) {
        tick(ctx, air, frame);
        if (curtain) curtain.visible = u.dust.value > 0.17 && presence.value > 0.002;
      },
      onGameEvent(event) {
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const x = ((event.column ?? 5) - 5) * 1.6;
        puffs[slot]!.set(x, 0, u.time.value, event.kind === 'hardDrop' ? 1 : 0.5);
        slot = (slot + 1) % PUFFS;
      },
      setPresence(v) {
        presence.value = v;
        for (const c of clouds) c.setPresence(v);
      },
      dispose() {
        for (const c of clouds) c.dispose();
        curtain?.geometry.dispose();
        (curtain?.material as Material | undefined)?.dispose();
        releaseAir(ctx);
      },
    };
  },
};
