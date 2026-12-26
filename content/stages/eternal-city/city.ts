import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Object3D, type Texture } from 'three/webgpu';
import { attribute, dot, float, frontFacing, max, mix, normalize, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { CASTERS, FLAME, TORCH, alongQuay, calm, cityOf, f, flareAltars, flareVesta, flicker, inAir, releaseCity, seenAt, sendGust, sendWave, tick, v3, v4, waveAt, type City, type V3 } from './air';
import { HOUSES, METRE, PANE, WINDOWS, inWorld } from './place';
import { picture } from './pictures';
import tops from './textures/light.json';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light the city keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

/** The light worked out for every point of the city (`scripts/build-city.ts light`): each kind of it by itself. */
export interface LightMaps {
  readonly a: Texture;
  readonly b: Texture;
}

/** What the sky, the moon and all fires throw on a point of the city. */
export function lightAt(g: City, maps: LightMaps, at: V3): V3 {
  const c = g.light.color;
  const a = v3(v4(texture(maps.a, uv())).rgb.pow(2).mul(vec3(tops.moon, tops.sky, tops.quay)));
  const b = v3(v4(texture(maps.b, uv())).rgb.pow(2).mul(vec3(tops.inside, tops.altars, tops.vesta)));
  const where = alongQuay(at);
  const quay = f(a.z.mul(g.quay).mul(flicker(g, f(where.div(4).add(0.5).floor()))).mul(waveAt(g, where).mul(2.4).add(1)));
  // The great temple's light and the stalls' share a picture: the temple stands high.
  const high = f(smoothstep(5.5, 7.5, at.y));
  const inside = f(b.x.mul(mix(g.stalls.mul(flicker(g, f(float(3.3)), 0.7)), g.jove, high)));
  const altars = f(b.y.mul(g.altars).mul(flicker(g, f(at.x.sign().mul(7).add(11)), 0.8)));
  const vesta = f(b.z.mul(g.vesta).mul(flicker(g, f(float(1.7)), 0.55)));
  const fire = f(quay.add(inside).add(altars).add(vesta).mul(TORCH));
  return v3(c.moon.mul(a.x).add(c.sky.mul(a.y)).add(c.bounce.mul(a.y)).add(vec3(...FLAME).mul(fire)));
}

/** Numbers written small in the file, read as they are meant, and moved to where they lie in the place. */
export function shapeOf(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const own = new BufferGeometry();
  for (const [key, a] of Object.entries(mesh.geometry.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    own.setAttribute(key, new BufferAttribute(out, a.itemSize));
  }
  own.setIndex(mesh.geometry.getIndex());
  // Only its place and size: the ways it faces are not packed with them.
  (own.getAttribute('position') as BufferAttribute).applyMatrix4(mesh.matrixWorld);
  return own;
}

/** The two banks of the river: temples, houses and stalls, lit by their own fires at night and by the sun in the morning. */
export const cityLayer: ComponentFactory<Params> = {
  type: 'romeCity',
  version: 1,
  description: 'The city on both banks: the temple of Jupiter, the round temple with its fire, houses and stalls. Fire runs along the quays at a clear; at a QUAD the altars flare up.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const [gltf, map, a, b] = await Promise.all([ctx.assets.loadGLTF('models/city.glb'), picture(ctx, 'city', { color: true, fine: 8 }), picture(ctx, 'light-a', { fine: 4 }), picture(ctx, 'light-b', { fine: 4 })]);
    const root = new Group();
    root.name = 'city';
    root.position.set(...inWorld(0, 0, 0));
    root.scale.setScalar(METRE);

    const material = new MeshBasicNodeMaterial();
    const seen = seenAt(v3(positionWorld));
    const facing = v3(normalize(varying(v3(attribute<'vec3'>('normal', 'vec3')))));
    const n = v3(frontFacing.select(facing, facing.negate()));
    const albedo = v3(v4(texture(map, uv())).rgb);
    const c = g.light.color;
    const sun = f(max(dot(n, g.sunward), 0).mul(g.shade).mul(smoothstep(-0.5, 2.5, g.sunUp)));
    // Light that the moving river throws up under the quays and the awnings.
    const ripple = f(bakedNoise(v3(vec3(seen.at.x.mul(0.9), seen.at.y.mul(1.4).sub(g.drift.mul(0.5)), seen.at.z.mul(0.9).add(g.drift.mul(0.33))))));
    const thread = f(ripple.abs().mul(-3.2).add(1).max(0).pow(3).mul(smoothstep(4.2, 0.4, seen.at.y)).mul(n.y.mul(-0.5).add(0.6).clamp(0, 1)));
    const lit = v3(lightAt(g, { a, b }, seen.at).add(c.sun.mul(sun)).add(c.sun.mul(thread.mul(0.22))).add(vec3(...FLAME).mul(thread.mul(g.quay).mul(0.05))));
    const color = inAir(g, v3(albedo.mul(lit)), seen, 0.35);
    material.colorNode = vec4(asShown(v3(color.mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);

    // ---- Lamps behind the panes of the houses, put out one after the other as it dawns
    const pane = new PlaneGeometry(PANE.wide, PANE.high);
    const panes = WINDOWS.map((w, k) => {
      const m = new MeshBasicNodeMaterial();
      const [across, up] = [f(uv().x), f(uv().y)];
      const burns = f(smoothstep(w.out + 0.05, w.out - 0.02, g.day).mul(flicker(g, f(float(20 + k * 3.1)), 0.35)).mul(w.bright));
      // The lamp stands on a table: the ceiling and the corners get less of it.
      const lamp = f(smoothstep(1.15, 0.1, up).mul(0.75).add(0.25).mul(smoothstep(0, 0.16, across.min(across.oneMinus())).mul(0.4).add(0.6)));
      m.colorNode = vec4(v3(vec3(1, 0.56, 0.2).mul(lamp).mul(burns).mul(brightness).mul(presence)), 1);
      m.fog = false;
      m.userData.ownNight = true;
      m.transparent = true;
      m.opacityNode = f(burns.mul(6).clamp(0, 1).mul(presence));
      noBloom(m);
      const mesh = new Mesh(pane, m);
      mesh.position.set(...w.at);
      mesh.rotation.y = (HOUSES.turn * Math.PI) / 180;
      mesh.name = `window:${k}`;
      root.add(mesh);
      return m;
    });

    const plain = new MeshBasicNodeMaterial({ side: DoubleSide });
    const shapes: BufferGeometry[] = [];
    const boats: Mesh[][] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const shape = shapeOf(mesh);
      shapes.push(shape);
      const name = o.name || o.parent?.name || '';
      const cast = new Mesh(shape, plain);
      cast.layers.set(CASTERS);
      cast.castShadow = true;
      cast.frustumCulled = false;
      root.add(cast);
      if (name.startsWith('casters')) return;
      const shown = new Mesh(shape, material);
      shown.name = name;
      shown.frustumCulled = false;
      root.add(shown);
      if (name.startsWith('boat')) boats.push([shown, cast]);
    });

    return {
      object: root,
      reactive: {
        brightness,
        /** The fire in the round temple, and all others: what the music adds. */
        vesta: {
          get value() {
            return g.musicVesta;
          },
          set value(v: number) {
            g.musicVesta = v;
          },
        },
        fires: {
          get value() {
            return g.musicFire;
          },
          set value(v: number) {
            g.musicFire = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        // The boats at the quay rise and fall, each in its own time.
        boats.forEach((boat, k) => {
          const y = g.reduced ? 0 : 0.045 * Math.sin(g.time.value * 0.9 + k * 2.1) + 0.02 * Math.sin(g.time.value * 1.7 + k);
          for (const mesh of boat) mesh.position.y = y;
        });
      },
      onGameEvent(e) {
        if (e.kind === 'clear') {
          const quad = e.lines >= 4 || e.perfectClear;
          const power = Math.min(1.5, 0.55 + 0.2 * e.lines + 0.06 * Math.min(5, e.combo));
          sendWave(g, quad ? 1.8 : power);
          flareVesta(g, quad ? 1.4 : 0.35 + 0.15 * e.lines);
          sendGust(g, quad ? 1.1 : 0.3 + 0.12 * e.lines);
          if (quad) {
            flareAltars(g, 1.6);
            g.signalAge.value = 0;
          } else if (e.lines >= 2 || e.spin) flareAltars(g, 0.35 + 0.15 * e.lines);
        } else if (e.kind === 'lock') flareVesta(g, 0.16);
      },
      onCall(call) {
        if (call.action === 'burst') {
          sendWave(g, 0.6 + 0.7 * call.strength);
          return true;
        }
        if (call.action === 'pass') {
          flareAltars(g, 0.5 + 0.6 * call.strength);
          // For the menu picture; in play the signal fires are the QUAD's own.
          if (call.params.signals === 1) g.signalAge.value = 0;
          return true;
        }
        return false;
      },
      setPresence(v) {
        presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        for (const s of shapes) s.dispose();
        for (const t of [map, a, b]) t.dispose();
        for (const m of [material, plain, ...panes]) m.dispose();
        pane.dispose();
        ctx.assets.release('models/city.glb');
        releaseCity(ctx);
      },
    };
  },
};
