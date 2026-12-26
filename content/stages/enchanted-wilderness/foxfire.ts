import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu';
import { attribute, cameraPosition, cos, cross, dot, exp, float, max, mix, mrt, normalGeometry, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, pixelSize, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { CLUSTERS, RUNS, blow, calledAgain, f, releaseWood, runOut, seenAt, tick, v3, v4, woodLit, woodOf, type F, type V3, type V4 } from './air';
import seats from './fungi.json';
import { EYE, FLOOR, SCALE } from './place';
import { picture } from './pictures';
import { shapeOf, turnedBy } from './shapes';
import { ribbons, threadsOf } from './threads';

const schema = z.object({
  /** How bright the web in the ground is while nothing happens. */
  rest: z.number().min(0).max(1).default(0.012),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/caps.glb';

/** Which group of mushrooms one belongs to: the nearest. */
const groupOf = (x: number, high: number, ahead: number): number => {
  let [best, least] = [0, Infinity];
  CLUSTERS.forEach((c, i) => {
    const d = Math.hypot(c.x - x, (c.high - high) * 1.6, c.ahead - ahead);
    if (d < least) [best, least] = [i, d];
  });
  return best;
};

/** Foxfire: mushrooms whose gills shine at night, as the moonlight mushroom's do, and the web of threads in the ground that feeds them. Every landing sends light along it. */
export const foxfireLayer: ComponentFactory<Params> = {
  type: 'wildFoxfire',
  version: 1,
  description: 'Mushrooms that shine at night on the stump and the fallen trunk; a landing sends light to them through the threads in the ground, and a QUAD lights them all.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'foxfire';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const [file, paint] = await Promise.all([ctx.assets.loadGLTF(FILE), picture(ctx, 'caps', { color: true, turned: true })]);
    const root = file.scene as unknown as Object3D;
    const powers = g.powersNode as unknown as { element(i: unknown): V4 };

    // ---- The mushrooms
    const place = v4(attribute<'vec4'>('capAt', 'vec4'));
    const own = v4(attribute<'vec4'>('capOwn', 'vec4'));
    const m = new MeshBasicNodeMaterial();
    m.name = 'wild-caps';
    // Their outer edge is lifted, some more, some less: so one looks into their gills.
    const lifted = (v: V3): V3 => v3(vec3(v.x, v.y.mul(cos(own.z)).add(v.z.mul(sin(own.z))), v.z.mul(cos(own.z)).sub(v.y.mul(sin(own.z)))));
    m.positionNode = place.xyz.add(turnedBy(lifted(v3(positionGeometry.mul(own.x))), f(place.w)).mul(SCALE));
    const px = v4(texture(paint, uv()));
    const at = v3(positionWorld);
    const seen = seenAt(at);
    const facing = v3(normalize(varying(turnedBy(lifted(v3(normalGeometry)), f(place.w)))));
    // The lower half of their picture is what one sees from below: the gills, and only they shine.
    const gills = f(smoothstep(0.499, 0.501, uv().y));
    const power = f(varying(f(powers.element(own.y.add(0.5).toInt()).w)));
    const grey = f(dot(px.rgb, vec3(0.3, 0.6, 0.1)));
    // The edges of the gills shine, what is between them stays dark.
    const lamella = f(smoothstep(0.3, 0.86, grey));
    const shine = f(power.mul(g.fox).mul(brightness));
    // Seen from above, light comes through the thin rim of the cap.
    const rim = f(dot(seen.dir, facing).abs().oneMinus().clamp(0, 1).pow(2.2).mul(gills.oneMinus()));
    const glow = v3(c.fox.mul(shine).mul(mix(rim.mul(0.16), lamella.mul(lamella).mul(0.72).add(0.04), gills)));
    const lit = woodLit(g, { albedo: v3(px.rgb.mul(mix(vec3(0.85), vec3(0.82, 0.66, 0.52), gills))), normal: facing, fox: f(gills.oneMinus()), at, soft: 0.25, off: 0.4, glow });
    m.colorNode = vec4(asShown(lit, 1.08), 1);
    m.opacityNode = revealMask(presence, 1400);
    m.alphaTest = 0.5;
    m.fog = false;
    m.userData.ownNight = true;
    m.mrtNode = mrt({ emissive: vec4(glow.mul(gills).mul(0.35), 1) });
    const shapes: BufferGeometry[] = [];
    const all = [...seats.stump, ...seats.fallen];
    for (let kind = 0; kind < 6; kind++) {
      const some = all.filter((s) => s[5] === kind);
      if (some.length === 0) continue;
      const from = shapeOf(root, `cap-${kind}`);
      const shape = new InstancedBufferGeometry();
      for (const [name, a] of Object.entries(from.attributes)) shape.setAttribute(name, a as BufferAttribute);
      shape.setIndex(from.index);
      const [where, what] = [new Float32Array(some.length * 4), new Float32Array(some.length * 4)];
      some.forEach((s, i) => {
        const [x, high, ahead, yaw, size] = s as [number, number, number, number, number, number];
        where.set([EYE.x + x * SCALE, FLOOR + high * SCALE, EYE.z - ahead * SCALE, yaw], i * 4);
        const chance = Math.abs(Math.sin(x * 91.7 + high * 47.3)) % 1;
        what.set([size, groupOf(x, high, ahead), high > 1.5 ? 0.1 + 0.3 * chance : 0.32 + 0.3 * chance, 0], i * 4);
      });
      shape.setAttribute('capAt', new InstancedBufferAttribute(where, 4));
      shape.setAttribute('capOwn', new InstancedBufferAttribute(what, 4));
      shape.instanceCount = some.length;
      shapes.push(shape);
      const mesh = new Mesh(shape, m);
      mesh.name = `foxfire:cap-${kind}`;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    // ---- The threads
    const web = ribbons(threadsOf());
    const threads = new BufferGeometry();
    threads.setAttribute('position', new BufferAttribute(web.at, 3));
    threads.setAttribute('next', new BufferAttribute(web.next, 3));
    threads.setAttribute('own', new BufferAttribute(web.own, 4));
    threads.setIndex(new BufferAttribute(web.index, 1));
    shapes.push(threads);
    const runs = g.runsNode as unknown as { element(i: number): V4 };
    /** `wide`: times as wide as the thread is; `bright`: the light in it. A thread is drawn twice: itself, and the light it throws on the moss. */
    const thread = (wide: number, bright: number, soft: boolean): MeshBasicNodeMaterial => {
      const t = new MeshBasicNodeMaterial();
      t.name = soft ? 'wild-threads:glow' : 'wild-threads';
      const mine = v4(attribute<'vec4'>('own', 'vec4'));
      const middle = v3(positionGeometry.mul(SCALE).add(vec3(EYE.x, FLOOR, EYE.z)));
      const to = v3(cameraPosition.sub(middle));
      const far = f(to.length());
      // It lies on the ground, but is as wide as it is from wherever one looks; never thinner than a hair on the screen.
      const across = v3(normalize(cross(normalize(attribute<'vec3'>('next', 'vec3')), to.div(far))));
      const pixel = f(pixelSize(far));
      const half = f(max(mine.z.mul(wide * SCALE), pixel.mul(soft ? 5 : 0.75)));
      t.positionNode = middle.add(across.mul(mine.x).mul(half)).add(vec3(0, soft ? 0.03 : 0.05, 0));
      const side = f(varying(f(mine.x)));
      const along = f(varying(f(mine.y)));
      const start = f(varying(f(mine.w)));
      let light: F = f(float(p.rest).mul(exp(along.mul(-0.12))));
      for (let i = 0; i < RUNS.most; i++) {
        const run = runs.element(i);
        const front = f(run.y.mul(RUNS.speed));
        const behind = f(front.sub(along));
        // A bright head, and light that lingers behind it.
        const pulse = f(smoothstep(-0.05, 0.16, behind).mul(exp(behind.max(0).mul(-1.15)).mul(0.75).add(exp(behind.max(0).mul(-7)))));
        const near = f(exp(start.sub(run.x).div(0.34).pow(2).negate()).mul(0.85).add(0.15));
        light = f(light.add(pulse.mul(near).mul(run.z).mul(smoothstep(RUNS.life, RUNS.life * 0.6, run.y))));
      }
      light = f(light.add(g.called.mul(0.19)));
      // Under the board all of them come together: there each one is dimmer.
      light = f(light.mul(smoothstep(-0.2, 2.1, along).mul(0.84).add(0.16)));
      const body = soft ? f(side.abs().oneMinus().max(0).pow(2)) : f(smoothstep(1, 0.4, side.abs()));
      const place2 = seenAt(v3(positionWorld));
      const air = g.air!.at(place2);
      const color = v3(c.fox.mul(light.mul(body).mul(bright).mul(g.fox).mul(air.w).mul(presence)));
      t.colorNode = vec4(asShown(color, 1), 1);
      t.mrtNode = mrt({ emissive: vec4(color.mul(soft ? 0 : 0.25), 1) });
      t.transparent = true;
      t.depthWrite = false;
      t.blending = AdditiveBlending;
      t.side = DoubleSide;
      t.fog = false;
      t.userData.ownNight = true;
      return t;
    };
    const [fine, wide] = [thread(1, 1.15, false), thread(17, 0.2, true)];
    for (const [material, name, order] of [[wide, 'foxfire:glow', 3], [fine, 'foxfire:threads', 4]] as const) {
      const mesh = new Mesh(threads, material);
      mesh.name = name;
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    return {
      object: group,
      reactive: {
        brightness,
        /** The mushrooms' light, and what it falls on. */
        glow: {
          get value() {
            return g.foxGain;
          },
          set value(v: number) {
            g.foxGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (e.kind === 'lock' && e.column !== undefined) runOut(g, e.column - 5, 0.75 * events);
        if (e.kind === 'hardDrop' && e.column !== undefined) runOut(g, e.column - 5, Math.min(1.15, 0.75 + e.rows * 0.025) * events);
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        blow(g, four ? 1 : 0.42 + 0.14 * e.lines);
        if (four) g.callAge = calledAgain(g.callAge);
        else for (const x of [-3, 0, 3]) runOut(g, x, 0.5 * events);
      },
      onCall(call) {
        if (call.action === 'pass') runOut(g, (Number(call.params.column ?? 5) || 5) - 5, 0.8 * Math.min(1, call.strength));
        if (call.action === 'reveal') blow(g, Number(call.params.power ?? 0.35) * Math.min(1, call.strength));
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const s of shapes) s.dispose();
        for (const x of [m, fine, wide]) x.dispose();
        paint.dispose();
        ctx.assets.release(FILE);
        releaseWood(ctx);
      },
    };
  },
};
