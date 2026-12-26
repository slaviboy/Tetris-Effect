import { BackSide, BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RedFormat, SphereGeometry, UnsignedByteType, type Texture } from 'three/webgpu';
import { float, mix, normalLocal, normalize, positionLocal, positionWorld, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, revealMask, z, type ComponentFactory } from '@prismfall/sdk';
import { FAR_MIST, calm, f, inMist, mistColour, pastBodies, releaseWood, seenAt, tick, v2, v3, v4, woodLit, woodOf, type V2 } from './air';
import { fernsOf } from './planted';
import { picture } from './pictures';
import { EYE, FALLEN, FLOOR, HALF, OVER, SCALE, STUMP, TRUNKS, groundAt } from './place';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

/** The floor's mesh: rings round the viewer's place, close together where one looks. */
export function floorShape(rings = 120, from = 0.5, to = 95): BufferGeometry {
  const turns: number[] = [];
  for (let a = -180; a < 180; a += Math.abs(a) < 62 ? 1.25 : 7.5) turns.push(a);
  turns.push(180);
  const n = turns.length;
  const position = new Float32Array(n * (rings + 1) * 3);
  for (let r = 0; r <= rings; r++) {
    const away = from * (to / from) ** (r / rings);
    turns.forEach((a, i) => {
      const [x, ahead] = [Math.sin((a * Math.PI) / 180) * away, Math.cos((a * Math.PI) / 180) * away];
      position.set([EYE.x + x * SCALE, FLOOR + groundAt(x, ahead) * SCALE, EYE.z - ahead * SCALE], (r * n + i) * 3);
    });
  }
  const index: number[] = [];
  for (let r = 0; r < rings; r++)
    for (let i = 0; i + 1 < n; i++) {
      const [a, b, c, d] = [r * n + i, r * n + i + 1, (r + 1) * n + i, (r + 1) * n + i + 1];
      index.push(a, d, c, a, b, d);
    }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(position, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

/** The map of what is dark under the plants: metres along a side, the place in its middle. */
export const UNDER = { size: 384, span: 26, x: 0, ahead: 12.5 } as const;
/** How much of the sky every spot of the ground still sees, 0..255. */
export function underBytes(size: number = UNDER.size): Uint8Array {
  const dark = new Float32Array(size * size);
  const each = UNDER.span / size;
  const put = (x: number, ahead: number, r: number, much: number): void => {
    const [cu, cv, ru] = [(x - UNDER.x) / each + size / 2, (ahead - UNDER.ahead) / each + size / 2, r / each];
    for (let v = Math.max(0, Math.floor(cv - ru)); v <= Math.min(size - 1, cv + ru); v++)
      for (let u = Math.max(0, Math.floor(cu - ru)); u <= Math.min(size - 1, cu + ru); u++) {
        const d = Math.hypot(u + 0.5 - cu, v + 0.5 - cv) / ru;
        if (d < 1) dark[v * size + u] = 1 - (1 - dark[v * size + u]!) * (1 - much * (1 - d * d) ** 1.5);
      }
  };
  for (const fern of fernsOf()) put(fern.x, fern.ahead, 0.62 * fern.size, 0.72);
  for (const t of TRUNKS) put(t.x, t.ahead, HALF[t.bark] * t.size + 0.7, 0.85);
  put(STUMP.x, STUMP.ahead, 1.5, 0.8);
  for (let i = 0; i <= 24; i++) put(FALLEN.from.x + ((FALLEN.to.x - FALLEN.from.x) * i) / 24, FALLEN.from.ahead + ((FALLEN.to.ahead - FALLEN.from.ahead) * i) / 24 - 0.05, 0.62, 0.3);
  return Uint8Array.from(dark, (v) => Math.round(255 * (1 - Math.min(1, v))));
}

/** The forest floor: moss over old roots, leaves of last autumn in its hollows, flecks of light that come through the crowns. */
export const groundLayer: ComponentFactory<Params> = {
  type: 'wildGround',
  version: 1,
  description: 'Moss and fallen leaves, with flecks of light that come through the crowns; and the mist behind everything.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'ground';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const [moss, mossFacing, leaves, leavesFacing] = await Promise.all([
      picture(ctx, 'floor-moss', { color: true, again: true, fine: 8 }),
      picture(ctx, 'floor-moss-facing', { again: true, fine: 8 }),
      picture(ctx, 'floor-leaves', { color: true, again: true, fine: 8 }),
      picture(ctx, 'floor-leaves-facing', { again: true, fine: 8 }),
    ]);
    const under = new DataTexture(underBytes() as Uint8Array<ArrayBuffer>, UNDER.size, UNDER.size, RedFormat, UnsignedByteType);
    under.magFilter = LinearFilter;
    under.minFilter = LinearMipmapLinearFilter;
    under.generateMipmaps = true;
    under.needsUpdate = true;

    const shape = floorShape();
    const m = new MeshBasicNodeMaterial();
    m.name = 'wild-ground';
    const at = v3(positionWorld);
    const seen = seenAt(at);
    const spot = v2(vec2(seen.at.x, seen.at.z));
    const turned = (q: V2, a: number, size: number, off: number): V2 => v2(vec2(q.x.mul(Math.cos(a)).sub(q.y.mul(Math.sin(a))), q.x.mul(Math.sin(a)).add(q.y.mul(Math.cos(a)))).div(size).add(off));
    const read = (map: Texture, q: V2) => v4(texture(map, q));
    // Two photographs of forest floors, each laid twice, so that one does not see them repeat.
    const big = f(bakedNoise(v3(vec3(spot.x.div(1.9), 2.3, spot.y.div(1.9)))));
    const other = f(smoothstep(-0.12, 0.12, bakedNoise(v3(vec3(spot.x.div(1.1).add(9), 0.4, spot.y.div(1.1))))));
    const pair = (map: Texture, size: number) => v4(mix(read(map, turned(spot, 0.35, size, 0.1)), read(map, turned(spot, 1.9, size * 0.87, 0.6)), other));
    const [mossPaint, mossFace] = [pair(moss, 1.35), pair(mossFacing, 1.35)];
    const [leafPaint, leafFace] = [pair(leaves, 1.55), pair(leavesFacing, 1.55)];
    // Leaves gather in the hollows, moss stands on what is raised.
    const share = f(smoothstep(-0.16, 0.3, big.add(leafFace.z.sub(0.5).mul(0.5)).sub(mossFace.z.sub(0.5).mul(0.4)).sub(0.12)));
    const face = v2(mix(mossFace.xy, leafFace.xy, share).mul(2).sub(1));
    const normal = v3(normalize(varying(v3(normalLocal)).add(vec3(face.x.mul(0.75), 0, face.y.mul(-0.75)))));
    const paint = v3(mix(mossPaint.rgb.mul(vec3(0.72, 0.98, 0.42)), leafPaint.rgb.mul(vec3(0.8, 0.62, 0.5)), share));
    const uvUnder = vec2(seen.at.x.sub(UNDER.x).div(UNDER.span).add(0.5), seen.at.z.negate().sub(UNDER.ahead).div(UNDER.span).add(0.5));
    const open = f(mix(1, v4(texture(under, uvUnder)).x, smoothstep(26, 22, seen.far)));
    const bodies = pastBodies(g, seen.at);
    const height = f(mix(mossFace.z, leafFace.z, share));
    const lit = woodLit(g, { albedo: v3(paint.mul(height.mul(0.75).add(0.55))), normal, at, open: f(open.mul(0.85).add(0.1).mul(bodies.near)), direct: bodies.direct, soft: 0.05, lost: [19, 58] });
    // Close by it is dim far out to both sides of the board; where it ends in the mist, no further than the mist itself.
    const dimmed = f(mix(calm(seen.dir, p.calm, 10, 24), calm(seen.dir, p.calm), smoothstep(12, 50, seen.far)));
    m.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(dimmed)), 1.08), 1);
    m.opacityNode = revealMask(presence, 1400);
    m.alphaTest = 0.5;
    m.fog = false;
    m.userData.ownNight = true;
    noBloom(m);
    const floor = new Mesh(shape, m);
    floor.name = 'ground';
    floor.frustumCulled = false;
    group.add(floor);

    // ---- What is behind everything: the mist, lighter where the crowns open.
    const dome = new Mesh(new SphereGeometry(1900, 48, 32));
    const sky = new MeshBasicNodeMaterial();
    sky.name = 'wild-mist';
    const dir = v3(normalize(varying(v3(positionLocal))));
    const lace = f(bakedNoise(v3(vec3(dir.x.mul(9), dir.y.mul(11), 3.3))).mul(0.5).add(bakedNoise(v3(vec3(dir.x.mul(27), dir.y.mul(31), 8.1))).mul(0.35)));
    const above = f(smoothstep(0.1, 0.5, dir.y));
    const behind = v3(mistColour(g, dir).mul(mix(float(FAR_MIST), f(lace.mul(0.9).add(0.7)), above)));
    const far = { dir, far: f(float(91)), at: v3(dir.mul(91).add(vec3(0, OVER, 0))) };
    sky.colorNode = vec4(asShown(v3(inMist(g, behind, far).mul(calm(dir, p.calm))), 1.08), 1);
    sky.opacityNode = presence;
    sky.transparent = true;
    sky.side = BackSide;
    sky.depthWrite = false;
    sky.fog = false;
    sky.userData.ownNight = true;
    noBloom(sky);
    dome.material = sky;
    dome.name = 'mist';
    dome.renderOrder = -900;
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.frustumCulled = false;
    group.add(dome);

    return {
      object: group,
      reactive: {
        brightness,
        shafts: g.shafts,
        /** How thick the mist is. */
        haze: {
          get value() {
            return g.mistGain;
          },
          set value(v: number) {
            g.mistGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        shape.dispose();
        dome.geometry.dispose();
        m.dispose();
        sky.dispose();
        for (const t of [moss, mossFacing, leaves, leavesFacing, under]) t.dispose();
        releaseWood(ctx);
      },
    };
  },
};
