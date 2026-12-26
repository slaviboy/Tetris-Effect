import { AdditiveBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector4 } from 'three/webgpu';
import { Fn, abs, cross, exp, float, instancedBufferAttribute, int, length, max, mix, mrt, normalize, positionGeometry, screenSize, smoothstep, step, uniformArray, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { LEADER, f, facing, galeOf, releaseGale, tick, v3, v4, type ActiveStrike } from './air';
import { buildChannel } from './bolt';

const schema = z.object({
  /** Strikes drawn at once and the segment budget of each. */
  slots: z.number().int().min(1).max(6).default(4),
  segments: z.number().int().min(64).max(1600).default(1000),
  /** Core and halo widths at full brightness, in points of a picture 1080 points high: a smaller picture has a finer bolt. */
  core: z.number().positive().default(1.05),
  halo: z.number().positive().default(6),
  brightness: z.number().positive().default(1),
});
type Params = z.infer<typeof schema>;

/**
 * The lightning itself: every strike's own branching channel (`bolt.ts`), drawn as ribbons that face the
 * eye, with a white core in a violet halo, a few pixels wide however far away, dimmed by the rain with
 * distance. The dim leader grows down from the cloud for a few hundredths of a second, then each return
 * stroke lights the whole channel; later strokes follow the main channel while most branches stay dark.
 * Its brightness follows the storm's, so flash reduction and the comfort settings hold the bolts back too.
 */
export const lightningLayer: ComponentFactory<Params> = {
  type: 'stormLightning',
  version: 2,
  description: 'Lightning: branching channels with leaders, return strokes and afterglow, one of its own for every strike. A QUAD calls it down upon the ship.',
  schema,
  create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const presence = floatUniform(1);
    const { detail } = ctx.quality;
    const segs = Math.round(p.segments * (detail === 'low' ? 0.5 : detail === 'medium' ? 0.75 : 1));
    const SLOTS = p.slots;
    const total = SLOTS * segs;
    const [aBuf, bBuf, cBuf] = [new Float32Array(total * 4), new Float32Array(total * 4), new Float32Array(total * 4)];
    const [attrA, attrB, attrC] = [new InstancedBufferAttribute(aBuf, 4), new InstancedBufferAttribute(bBuf, 4), new InstancedBufferAttribute(cBuf, 4)];
    for (const a of [attrA, attrB, attrC]) a.setUsage(DynamicDrawUsage);
    const plane = new PlaneGeometry(1, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('segA', attrA);
    geometry.setAttribute('segB', attrB);
    geometry.setAttribute('segC', attrC);
    geometry.instanceCount = total;
    // Per slot: brightness, how far the leader has come (0..1 along the channel), how much of the branches shows.
    const slotValues = Array.from({ length: SLOTS }, () => new Vector4(0, 0, 0, 0));
    const slots = uniformArray(slotValues, 'vec4');
    const [A, B, C] = [attrA, attrB, attrC].map((a) => v4(instancedBufferAttribute(a, 'vec4'))) as [ReturnType<typeof v4>, ReturnType<typeof v4>, ReturnType<typeof v4>];
    const vX = varyingProperty('float', 'vBoltX');
    const vAlong = varyingProperty('float', 'vBoltAlong');
    const vEnds = varyingProperty('float', 'vBoltEnds');
    const vHalf = varyingProperty('float', 'vBoltHalfPx');
    const vLight = varyingProperty('float', 'vBoltLight');
    const vHaze = varyingProperty('float', 'vBoltHaze');
    const material = new MeshBasicNodeMaterial();
    material.name = 'storm-lightning';
    material.positionNode = Fn(() => {
      const state = v4(slots.element(int(C.y)));
      const [order, level] = [f(C.x), f(C.z)];
      const end = f(positionGeometry.y.mul(0.5).add(0.5));
      const side = f(positionGeometry.x.mul(2));
      const reached = f(smoothstep(state.y.sub(0.04), state.y, order).oneMinus());
      const branches = f(mix(float(1), state.z, step(0.5, level)));
      const light = f(state.x.mul(B.w).mul(reached).mul(branches));
      const at = v3(mix(A.xyz, B.xyz, end));
      const way = v3(normalize(B.xyz.sub(A.xyz)));
      const { dir, far } = facing(at);
      const pixel = f(pixelSize(far));
      // A wider glare for brighter, nearer channels.
      const halfPx = f(float(p.halo).mul(light.min(1.6).mul(0.7).add(0.3)).mul(A.w.mul(0.6).add(0.4)));
      const fine = f(max(float(screenSize.y).div(1080), 0.6));
      const half = f(max(pixel.mul(fine).mul(halfPx), A.w.mul(0.045).mul(halfPx.div(p.core))));
      const on = f(step(0.002, light));
      const across = v3(normalize(cross(way, dir)));
      vX.assign(side);
      // How far along its piece of the channel, and where that ends, in halves of the width.
      const ends = f(length(B.xyz.sub(A.xyz)).mul(0.5).div(half));
      vAlong.assign(end.sub(0.5).mul(2).mul(ends.add(1)));
      vEnds.assign(ends);
      vHalf.assign(halfPx);
      vLight.assign(light);
      vHaze.assign(exp(far.mul(g.thick).div(-1500)));
      // Ends overlap by half a width so that the joints between segments never show gaps.
      return at.add(across.mul(side.mul(half).mul(on))).add(way.mul(end.sub(0.5).mul(2).mul(half).mul(on)));
    })();
    // Every piece has round ends: at the kinks they lie one on the other and nothing sticks out.
    const beyond = f(max(abs(f(vAlong)).sub(f(vEnds)), 0));
    const x = f(length(vec2(f(vX), beyond)).mul(f(vHalf)));
    const core = f(exp(x.div(p.core).pow(2).negate()));
    const halo = f(exp(x.div(f(vHalf).mul(0.45)).pow(2).negate()).mul(smoothstep(1, 0.7, x.div(f(vHalf)))));
    const color = v3(
      vec3(1, 1, 1)
        .mul(core.mul(5.5))
        .add(c.flash.mul(vec3(0.72, 0.78, 1.15)).mul(halo.mul(0.055)))
        .mul(f(vLight).mul(p.brightness))
        .mul(f(vHaze))
        .mul(presence),
    );
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.22).mul(ctx.uniforms.flashLimit), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(geometry, material);
    mesh.name = 'lightning';
    mesh.frustumCulled = false;
    mesh.renderOrder = 930;

    // For review tools and pictures (`scene.traverse` finds it): the director, a way to call for a strike, and one for the strike that finds the ship.
    mesh.userData.storm = {
      director: g.director,
      active: g.active,
      force: (level: 1 | 2 | 3 | 4, azimuth?: number, distance?: number) => g.director.force(level, azimuth, distance),
      find: () => g.director.accent(4),
    };

    const owners: (ActiveStrike | null)[] = Array.from({ length: SLOTS }, () => null);
    const write = (slot: number, a: ActiveStrike): void => {
      const channel = buildChannel({ kind: a.strike.kind, top: a.top.toArray(), bottom: a.bottom.toArray(), seed: a.strike.seed, detail: detail === 'low' ? 0.3 : detail === 'medium' ? 0.6 : 1, maxSegments: segs });
      // Near ones are thicker in the world.
      const thick = 0.6 + a.strike.energy * 1.6;
      for (let i = 0; i < segs; i++) {
        const o = (slot * segs + i) * 4;
        const s = channel.segments[i];
        if (!s) {
          aBuf.fill(0, o, o + 4);
          bBuf.fill(0, o, o + 4);
          cBuf.set([2, slot, 0, 0], o);
          continue;
        }
        aBuf.set([...s.a, s.width * thick], o);
        bBuf.set([...s.b, s.glow], o);
        cBuf.set([s.order, slot, s.level, s.branch], o);
      }
      for (const attribute of [attrA, attrB, attrC]) attribute.needsUpdate = true;
    };
    const drawn = (a: ActiveStrike): void => {
      if (a.strike.kind === 'intracloud') return;
      // A free slot, or the dimmest one.
      let slot = owners.findIndex((o) => o === null || !g.active.includes(o));
      if (slot < 0) slot = owners.reduce((least, o, i) => ((o?.level ?? 0) < (owners[least]?.level ?? 0) ? i : least), 0);
      const before = owners[slot];
      if (before) before.slot = -1;
      owners[slot] = a;
      a.slot = slot;
      write(slot, a);
    };
    g.onStrike.add(drawn);

    return {
      object: mesh,
      update(frame) {
        tick(ctx, g, frame);
        let shown = false;
        owners.forEach((a, i) => {
          const v = slotValues[i]!;
          if (!a || a.slot !== i || !g.active.includes(a)) {
            owners[i] = null;
            v.set(0, 0, 0, 0);
            return;
          }
          shown = true;
          const t = frame.time - a.start;
          // Before the first stroke the leader grows down the channel, dimly.
          const leader = a.reduced ? 1 : Math.min(1, Math.max(0, (t + LEADER) / LEADER));
          let stroke = 0;
          for (let k = 1; k < a.strike.strokes.length; k++) if (t >= a.strike.strokes[k]!) stroke = k;
          v.set(Math.max(a.level, t < 0 && !a.reduced ? 0.12 * a.peak : 0), t < 0 ? leader : 1.05, stroke === 0 ? 1 : 0.16, 0);
        });
        mesh.visible = shown;
      },
      onGameEvent(e) {
        // The storm answers big clears: at night a QUAD calls the lightning down upon the ship (its thunder
        // follows), two or three lines a flicker in the clouds. A landing never does.
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        if (four && g.day.value < 0.62) g.director.accent(4);
        else if (e.lines >= 2 || four) g.director.flicker();
      },
      onSection(info) {
        // The song steers the storm (build: active, drop: intense, break: calm or distant), by the director's own rules and comfort limits.
        g.director.followSection(info.kind);
      },
      onCall(call) {
        // A drop of the music, or a long combo: one strike of the asked strength somewhere over the sea.
        if (call.action !== 'burst') return;
        const asked = typeof call.params.level === 'number' ? Math.round(call.params.level) : 3;
        const level = Math.min(3, Math.max(1, asked)) as 1 | 2 | 3;
        // `at`: at a certain place of the sky, degrees to the right of straight ahead.
        if (typeof call.params.at === 'number') g.director.force(level, call.params.at, typeof call.params.far === 'number' ? call.params.far : undefined);
        else g.director.accent(level);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        g.onStrike.delete(drawn);
        geometry.dispose();
        plane.dispose();
        material.dispose();
        releaseGale(ctx);
      },
    };
  },
};
