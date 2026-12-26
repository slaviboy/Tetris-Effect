import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, clamp, cross, dot, float, frontFacing, length, max, mix, modelWorldMatrix, modelWorldMatrixInverse, normalLocal, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, floatUniform, noBloom, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { FLAME, TORCH, calm, cityOf, f, flicker, inAir, releaseCity, seenAt, tick, v3, v4, type City, type F, type V3 } from './air';
import { shapeOf } from './city';
import { ARCH_SUNS, GALLEY, METRE, aboard, inWorld } from './place';
import { picture } from './pictures';
import rig from './rig.json';
import { PACE, Voyage, oarAt } from './rowing';
import tops from './textures/galley.json';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light she keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

const RAD = Math.PI / 180;
/** Where her sail hangs from its yard, and how far down it reaches (her own metres). */
const SAIL = { top: 13.7, bottom: 4 } as const;

/** Between the three heights of the sun for which the light on a thing is worked out. */
export function sunOf(g: City, map: Texture): F {
  const suns = v3(v4(texture(map, uv())).rgb.pow(2));
  const [low, middle, high] = ARCH_SUNS;
  const up = f(g.sunUp);
  return f(mix(mix(suns.x, suns.y, clamp(up.sub(low).div(middle - low), 0, 1)), suns.z, clamp(up.sub(middle).div(high - middle), 0, 1)).mul(smoothstep(-0.5, 2.5, up)));
}

/** Her ropes as ribbons that are never thinner than a point of the picture, but as faint as they are thin. */
function ropeRibbons(): InstancedBufferGeometry {
  const pieces: number[][] = [];
  for (const rope of rig.ropes) {
    const [thick, ...p] = rope as [number, ...number[]];
    for (let i = 3; i < p.length; i += 3) pieces.push([p[i - 3]! / 100, p[i - 2]! / 100, p[i - 1]! / 100, thick / 1000, p[i]! / 100, p[i + 1]! / 100, p[i + 2]! / 100]);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('ropeA', new InstancedBufferAttribute(Float32Array.from(pieces.flatMap((p) => p.slice(0, 4))), 4));
  g.setAttribute('ropeB', new InstancedBufferAttribute(Float32Array.from(pieces.flatMap((p) => p.slice(4, 7))), 3));
  g.instanceCount = pieces.length;
  return g;
}

/** A quadrireme with a red sail. She lies in the opening of the river, rows away and comes back, and raises her oars to a QUAD. */
export const galleyLayer: ComponentFactory<Params> = {
  type: 'romeGalley',
  version: 1,
  description: 'A galley with an eagle on her red sail: she rows to the drum of the music, lies in the river, and salutes a QUAD with raised oars.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const billow = floatUniform(1);
    const dots = ctx.quality.objects === 'solid' ? 0 : 7;
    const [gltf, map, a, b] = await Promise.all([ctx.assets.loadGLTF('models/galley.glb'), picture(ctx, 'galley', { color: true, fine: 4 }), picture(ctx, 'galley-a'), picture(ctx, 'galley-b')]);
    const shapes = new Map<string, BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      if (!(o as Mesh).isMesh) return;
      const shape = shapeOf(o as Mesh);
      if (dots) shape.setAttribute('rest', shape.getAttribute('position').clone());
      shapes.set(o.name || o.parent!.name, shape);
    });
    const shapeNamed = (name: string): BufferGeometry => {
      const found = shapes.get(name);
      if (!found) throw new Error(`models/galley.glb has no ${name}: node scripts/build-city.ts galley`);
      return found;
    };

    const root = new Group();
    root.name = 'galley';
    root.scale.setScalar(METRE);
    root.rotation.set(0, GALLEY.turn * RAD, 0);
    const c = g.light.color;
    const seen = seenAt(v3(positionWorld));
    const facing = v3(normalize(varying(v3(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz))));
    const lanterns = f(g.stalls.mul(flicker(g, f(float(4.4)), 0.6)));
    const finish = (lit: V3, name: string): MeshBasicNodeMaterial => {
      const m = new MeshBasicNodeMaterial();
      m.colorNode = vec4(asShown(v3(inAir(g, lit, seen, 0.6).mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
      if (dots) {
        m.opacityNode = bodyDots(dots);
        m.alphaTest = 0.5;
      }
      m.fog = false;
      m.name = name;
      m.userData.ownNight = true;
      noBloom(m);
      return m;
    };

    // ---- Hull: its light is worked out as she lies, and she never turns
    const colour = v3(v4(texture(map, uv())).rgb);
    const rest = v3(v4(texture(b, uv())).rgb.pow(2));
    const open = v3(c.sky.mul(rest.x).add(c.bounce.mul(rest.x.mul(0.8))).add(c.moon.mul(rest.y)));
    const own = v3(vec3(...FLAME).mul(rest.z.mul(tops.fires).mul(TORCH).mul(lanterns)));
    const timber = finish(v3(colour.mul(open.add(c.sun.mul(sunOf(g, a))).add(own))), 'galley:hull');
    timber.side = DoubleSide;

    // ---- Sails: light comes through them, and the wind moves them
    const through = f(dot(facing, g.sunward));
    const front = f(frontFacing.select(1, -1).mul(through));
    const cloth = finish(v3(colour.mul(1.15).mul(open.mul(0.75).add(c.sky.mul(0.28)).add(c.moon.mul(0.35)).add(c.sun.mul(max(front, 0).add(max(front.negate(), 0).mul(0.6)).mul(smoothstep(-0.5, 2.5, g.sunUp)))).add(own))), 'galley:sail');
    cloth.side = DoubleSide;
    const at = v3(positionGeometry);
    const loose = f(smoothstep(SAIL.top, SAIL.bottom, at.y));
    const breath = f(sin(g.time.mul(0.8).add(at.y.mul(0.35))).mul(0.5).add(sin(g.time.mul(1.9).add(at.z.mul(0.8)).add(at.y.mul(0.9))).mul(0.22)).mul(g.wind.mul(0.8).add(0.12)).mul(billow));
    cloth.positionNode = at.add(vec3(breath.mul(loose).mul(-0.42), 0, 0));

    // ---- Oars: plain wood, all alike
    const wood = finish(v3(vec3(0.3, 0.19, 0.1).mul(c.sky.mul(0.85).add(c.moon.mul(0.6)).add(c.sun.mul(max(dot(facing, g.sunward), 0).mul(0.7).add(0.15).mul(smoothstep(-0.5, 2.5, g.sunUp)))).add(c.bounce.mul(0.5)))), 'galley:oars');

    const add = (name: string, m: MeshBasicNodeMaterial): Mesh => {
      const mesh = new Mesh(shapeNamed(name), m);
      mesh.name = `galley:${name}`;
      mesh.frustumCulled = false;
      root.add(mesh);
      return mesh;
    };
    add('hull', timber);
    add('sail', cloth);
    add('banner', cloth);
    const oars = new InstancedMesh(shapeNamed('oar'), wood, rig.oars.length);
    oars.name = 'galley:oars';
    oars.frustumCulled = false;
    root.add(oars);

    const line = new MeshBasicNodeMaterial();
    const ribbons = ropeRibbons();
    const [from, to] = [v4(attribute<'vec4'>('ropeA', 'vec4')), v3(attribute<'vec3'>('ropeB', 'vec3'))];
    const point = v3(mix(from.xyz, to, positionGeometry.y));
    const eye = v3(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz);
    const away = v3(eye.sub(point));
    const pixel = f(f(pixelSize(f(length(away).mul(METRE)))).div(METRE));
    const half = f(max(from.w, pixel).mul(0.55));
    line.positionNode = point.add(normalize(cross(to.sub(from.xyz), away)).mul(positionGeometry.x.mul(half)));
    const faint = varying(f(from.w.div(max(from.w, pixel)).min(1)));
    line.colorNode = vec4(asShown(v3(inAir(g, v3(vec3(0.24, 0.17, 0.1).mul(c.sky.add(c.moon.mul(0.8)).add(c.sun.mul(0.5)).add(vec3(...FLAME).mul(lanterns.mul(0.05))))), seen, 0.6).mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), f(faint).mul(0.85).mul(presence));
    line.transparent = true;
    line.depthWrite = false;
    line.side = DoubleSide;
    line.fog = false;
    line.userData.ownNight = true;
    noBloom(line);
    const ropes = new Mesh(ribbons, line);
    ropes.name = 'galley:ropes';
    ropes.frustumCulled = false;
    ropes.renderOrder = 4;
    root.add(ropes);

    const voyage = new Voyage();
    /** Seconds between two strokes: as many bars of the music as come nearest to an oarsman's own pace. */
    let every: number = PACE.stroke;
    let [lastBar, clock] = [-1, 0];
    const pose = new Matrix4();
    const [along, broad, flat, ahead] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(1, 0, 0)];
    const place = (): void => {
      const lift = g.reduced ? 0 : 1;
      const t = g.time.value;
      const y = lift * (0.07 * Math.sin(t * 0.62) + 0.03 * Math.sin(t * 1.31 + 1));
      const [x, , z0] = aboard(0, 0, 0, voyage.way);
      root.position.set(...inWorld(x, y, z0));
      root.rotation.set(lift * 0.012 * Math.sin(t * 0.71 + 0.4), GALLEY.turn * RAD, lift * 0.006 * Math.sin(t * 0.53));
      g.galleyAt.value.set(x - GALLEY.rest[0], y, z0 - GALLEY.rest[1]);
      g.galleyWake.value = voyage.speed / PACE.most;
      rig.oars.forEach((o, i) => {
        const [ox, oy, oz, side] = o as [number, number, number, number];
        // No two rowers are quite together.
        const own = oarAt(voyage.stroke + 0.014 * Math.sin(i * 7.3), voyage.rowed, voyage.raised * Math.min(1, 0.94 + 0.06 * Math.sin(i * 3.1)), oy);
        along.set(Math.sin(own.swung) * Math.cos(own.dipped), -Math.sin(own.dipped), side * Math.cos(own.swung) * Math.cos(own.dipped));
        broad.copy(ahead).addScaledVector(along, -along.x).normalize();
        broad.applyAxisAngle(along, own.upright * (Math.PI / 2));
        flat.crossVectors(broad, along);
        pose.makeBasis(along, flat, broad).setPosition(ox, oy, oz);
        oars.setMatrixAt(i, pose);
      });
      oars.instanceMatrix.needsUpdate = true;
    };
    place();

    return {
      object: root,
      reactive: { brightness, billow },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        clock += dt;
        voyage.step(dt, every);
        root.visible = presence.value > 1e-3 && voyage.now !== 'away';
        place();
      },
      onBeat(beat) {
        if (!beat.downbeat) return;
        const bar = lastBar >= 0 ? clock - lastBar : 0;
        lastBar = clock;
        if (bar < 0.6 || bar > 6) return;
        const bars = Math.max(1, Math.round(PACE.stroke / bar));
        every = Math.min(4, bar * bars);
        // The blades go in on the first beat.
        if (beat.bar % bars === 0) voyage.drum(0);
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear) && ctx.uniforms.worldEvents.value > 0.05) voyage.greet();
      },
      onSection() {
        if (ctx.uniforms.worldEvents.value > 0.05) voyage.leave();
      },
      onCall(call) {
        if (call.action === 'pass') voyage.leave(call.params.now === true);
        else if (call.action === 'show') voyage.greet(2.4);
      },
      setPresence(v) {
        presence.value = v;
        root.visible = v > 1e-3 && voyage.now !== 'away';
      },
      dispose() {
        for (const s of shapes.values()) s.dispose();
        for (const t of [map, a, b]) t.dispose();
        for (const m of [timber, cloth, wood, line]) m.dispose();
        ribbons.dispose();
        oars.dispose();
        ctx.assets.release('models/galley.glb');
        releaseCity(ctx);
      },
    };
  },
};
