import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Node, type Object3D, type Texture } from 'three/webgpu';
import { cos, dot, normalWorld, normalize, positionLocal, positionWorld, sin, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, releaseWood, seenAt, smooth, tick, v3, woodLit, woodOf, type V3 } from './air';
import { EYE, FLOOR, OWL, SCALE, STUMP, TOADSTOOLS, groundAt } from './place';
import { shapeOf } from './shapes';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/things.glb';
/** The owl's neck: what lies over it (metres of her own) turns with her head, about an upright through this place. */
const NECK = { from: 0.315, to: 0.355, x: 0.055, z: -0.035 } as const;

/** The picture of a thing in the file. */
function pictureOf(root: Object3D, name: string): Texture | null {
  for (const q of root.getObjectsByProperty('isMesh', true) as Mesh[]) {
    const map = q.name === name || q.parent?.name === name ? (q.material as Material & { map?: Texture | null }).map : null;
    if (!map) continue;
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  return null;
}

/** The old mossy stump with the trunk that has grown beside it, the barn owl on it, and toadstools in the moss. */
export const stumpLayer: ComponentFactory<Params> = {
  type: 'wildStump',
  version: 1,
  description: 'A mossy stump with a barn owl, who turns her head to where the pieces land, and three toadstools.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'stump';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const file = await ctx.assets.loadGLTF(FILE);
    const root = file.scene as unknown as Object3D;
    const materials: Material[] = [];
    const shapes: BufferGeometry[] = [];
    const turn = floatUniform(0);
    const bob = floatUniform(0);

    const put = (name: string, at: { readonly x: number; readonly ahead: number; readonly high: number; readonly yaw: number; readonly size: number }, tint: readonly [number, number, number], o: { readonly soft?: number; readonly head?: boolean } = {}): void => {
      const shape = shapeOf(root, name);
      shapes.push(shape);
      const map = pictureOf(root, name);
      const m = new MeshBasicNodeMaterial();
      m.name = `wild:${name}`;
      let normal = v3(normalize(varying(v3(normalWorld))));
      if (o.head) {
        // Her head sits on her neck like a lid: it turns, and what is under it stays.
        const share = f(smoothstep(NECK.from, NECK.to, positionLocal.y));
        const a = f(turn.mul(share));
        const [x, zz] = [f(positionLocal.x.sub(NECK.x)), f(positionLocal.z.sub(NECK.z))];
        m.positionNode = vec3(x.mul(cos(a)).add(zz.mul(sin(a))).add(NECK.x), positionLocal.y.add(bob.mul(share)), zz.mul(cos(a)).sub(x.mul(sin(a))).add(NECK.z));
        const b = f(varying(a));
        normal = v3(vec3(normal.x.mul(cos(b)).add(normal.z.mul(sin(b))), normal.y, normal.z.mul(cos(b)).sub(normal.x.mul(sin(b)))));
      }
      const paint = map ? v3((texture(map, uv()) as unknown as Node<'vec4'>).rgb) : v3(vec3(0.2));
      const at0 = v3(positionWorld);
      const seen = seenAt(at0);
      const albedo = v3(paint.mul(vec3(...tint)));
      const edge = f(dot(seen.dir, normal).abs().oneMinus().clamp(0, 1).pow(4));
      const lit: V3 = woodLit(g, { albedo: v3(albedo.mul(edge.mul(o.soft ? 1.1 : 0.5).add(1))), normal, at: at0, soft: o.soft ?? 0.08, open: f(smoothstep(-0.05, 0.6, seen.at.y).mul(0.45).add(0.55)), off: 0.3 });
      m.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(calm(seen.dir, p.calm))), 1.08), 1);
      m.opacityNode = revealMask(presence, 1400);
      m.alphaTest = 0.5;
      m.side = DoubleSide;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      materials.push(m);
      const mesh = new Mesh(shape, m);
      mesh.name = `stump:${name}`;
      mesh.position.set(EYE.x + at.x * SCALE, FLOOR + at.high * SCALE, EYE.z - at.ahead * SCALE);
      mesh.rotation.y = at.yaw;
      mesh.scale.setScalar(at.size * SCALE);
      mesh.frustumCulled = false;
      group.add(mesh);
    };

    const ground = groundAt(STUMP.x, STUMP.ahead);
    put('stump', { x: STUMP.x, ahead: STUMP.ahead, high: ground, yaw: STUMP.yaw, size: STUMP.size }, [0.72, 0.84, 0.46]);
    // The owl, where the stump is highest: seen from the viewer's place, her branch grows out of it.
    const az = Math.atan2(STUMP.x, STUMP.ahead);
    const [right, out] = [OWL.right * STUMP.size, OWL.out * STUMP.size];
    const owl = { x: STUMP.x + Math.cos(az) * right - Math.sin(az) * out, ahead: STUMP.ahead - Math.sin(az) * right - Math.cos(az) * out };
    put('owl', { ...owl, high: ground + OWL.high * STUMP.size - 0.03, yaw: -az + OWL.yaw, size: OWL.size }, [1.75, 1.6, 1.42], { soft: 0.3, head: true });
    for (const t of TOADSTOOLS) put(t.old ? 'agaric-old' : 'agaric', { x: t.x, ahead: t.ahead, high: groundAt(t.x, t.ahead) - 0.012, yaw: t.yaw, size: t.size * 1.1 }, [1, 0.92, 0.85], { soft: 0.2 });

    // ---- She turns her head to what she hears: quickly, as owls do, and holds it still.
    const head = new Vector3(EYE.x + owl.x * SCALE, 0, EYE.z - owl.ahead * SCALE);
    let [from, to, age, rest] = [0, 0, 1, 4];
    const look = (angle: number): void => {
      from = turn.value;
      to = Math.max(-1.9, Math.min(1.9, angle));
      age = 0;
    };
    let clock = 0;

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        clock += dt;
        if (ctx.uniforms.worldEvents.value > 0) {
          age += dt / (g.reduced ? 1.2 : 0.42);
          turn.value = from + (to - from) * smooth(0, 1, age);
          rest -= dt;
          if (rest < 0) {
            // Nothing to hear: she looks about herself.
            const pick = Math.sin(clock * 12.9898) * 43758.5453;
            const chance = pick - Math.floor(pick);
            rest = 3 + 6 * chance;
            look(-1.3 + 2.4 * ((chance * 7.13) % 1));
          }
        }
        bob.value = g.reduced ? 0 : Math.sin(clock * 1.7) * 0.0016;
      },
      onGameEvent(e) {
        // Towards the column where it landed: she sits at the left and looks along the file's `z`, which points at the viewer.
        if (e.kind === 'lock') {
          if (e.column === undefined || rest > 8.4) return;
          look(Math.atan2(e.column - 5 - head.x, -head.z) - (-az + OWL.yaw) - 0.62);
          rest = Math.max(rest, 2.4);
        }
        if (e.kind === 'clear') {
          // Straight at the viewer.
          look(-0.62 + 0.1);
          rest = e.lines >= 4 ? 11 : 9;
        }
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const s of shapes) s.dispose();
        for (const m of materials) m.dispose();
        ctx.assets.release(FILE);
        releaseWood(ctx);
      },
    };
  },
};
