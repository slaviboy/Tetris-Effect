import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type BufferGeometry } from 'three/webgpu';
import { abs, atan, attribute, float, fract, frontFacing, fwidth, mix, normalGeometry, normalize, positionGeometry, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { CASTERS, byNight, calm, drawn, f, goldLit, inAir, lightOn, releaseSands, sandsOf, seenFrom, tick, v2, v3, v4, type F, type V2, type V3 } from './air';
import { fallingSand, sideFor, type FallingSand } from './falling';
import { FIGURES, sandAbout, stands } from './figures';
import { picture, shapeOf } from './pictures';
import { HIGH } from './place';
import { SAND } from './sand';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  calm: z.number().min(0).max(1).default(0.7),
});
type Params = z.infer<typeof schema>;

/** The pleats of a king's headcloth lie in bands, gold and lapis in turn: each is so high (metres of his own). */
const BAND = 0.063;
/** Where a place of the king lies in the bands: which part of it is lapis (0..1), and how the band is rounded there, -1 its lower edge .. 1. Over the brow they fan out from the crown, at the sides and on the breast they lie level; the cobra, the band over the brow, belt and bracelet are gold all over. */
function bands(own: V3): V2 {
  const brow = f(smoothstep(8.46, 8.48, own.y).mul(smoothstep(0.66, 0.6, abs(own.x))));
  const turn = f(mix(own.y.div(BAND * 2), atan(own.x, own.z.add(1)).div(0.19), brow));
  const at = f(fract(turn));
  const soft = f(fwidth(turn).clamp(0.02, 0.5));
  const blue = f(smoothstep(0.25, float(0.25).add(soft), abs(at.sub(0.5))));
  const round = f(fract(turn.mul(2).add(0.5)).mul(2).sub(1).mul(smoothstep(0.35, 0.15, soft)).mul(brow.oneMinus()));
  // Only the cloth, and the beard with narrower bands.
  const cobra = f(smoothstep(0.24, 0.2, abs(own.x.sub(0.05))).mul(smoothstep(8.4, 8.46, own.y)));
  const beard = f(smoothstep(0.27, 0.24, abs(own.x)).mul(smoothstep(7.46, 7.42, own.y)));
  const cloth = f(smoothstep(6.3, 6.32, own.y).mul(cobra.oneMinus()).mul(beard.oneMinus()).mul(float(1).sub(smoothstep(8.31, 8.33, own.y).mul(smoothstep(8.48, 8.46, own.y)).mul(smoothstep(0.72, 0.66, abs(own.x))))));
  return v2(vec2(blue.mul(cloth), round.mul(cloth.add(beard).min(1))));
}

/** The colossus of Ramesses II and a sphinx, stone as it was scanned. Sand lies on them at night; gold comes back to the king as time goes back. */
export const statuesLayer: ComponentFactory<Params> = {
  type: 'gizaStatues',
  version: 1,
  description: 'The colossus of Ramesses II, sunk to the belt in sand at night, and a sphinx. With the morning the sand has let go of them, and the gold is back on the king\'s headdress.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
    const [presence, brightness, shimmer] = [floatUniform(1), floatUniform(p.brightness), floatUniform(1)];
    const group = new Group();
    group.name = 'statues';
    const drop: (() => void)[] = [];
    let falling: FallingSand | null = null;
    await Promise.all(
      FIGURES.map(async (o) => {
        const [file, map] = await Promise.all([ctx.assets.loadGLTF(`models/${o.name}.glb`), picture(ctx, o.name, { color: true, fine: 4 })]);
        const shapes = new Map<string, BufferGeometry>();
        file.scene.traverse((n) => {
          if ((n as Mesh).isMesh) shapes.set(n.name.startsWith('shadow') ? 'shadow' : 'body', shapeOf(n as Mesh));
        });
        const [body, plain] = [shapes.get('body'), shapes.get('shadow')];
        if (!body || !plain) throw new Error(`models/${o.name}.glb is not what build-giza.ts writes`);
        if (o.name === 'king') {
          falling = fallingSand(g, body, { many: ctx.quality.detail === 'low' ? 14 : 30, presence, brightness, calm: p.calm });
          group.add(falling.object);
        }

        const m = new MeshBasicNodeMaterial();
        m.name = o.name;
        const place = stands(g, o, v3(positionGeometry), true);
        m.positionNode = drawn(place);
        const seen = seenFrom(v3(varying(place)));
        const out = v3(normalize(varying(stands(g, o, v3(normalGeometry), false))));
        const normal = v3(frontFacing.select(out, out.negate()));
        const opens = v2(varying(attribute<'vec2'>('_open', 'vec2')));
        const paint = v4(texture(map, uv()));

        // How far a place stands out of the sand, and the sand that lies on him.
        const { day, night } = sandAbout(o.stands, o.reach);
        const [dx, dz] = [f(seen.at.x.sub(o.stands.at[0])), f(seen.at.z.sub(o.stands.at[1]))];
        const level = f(dx.mul(day[1]).add(dz.mul(day[2])).add(day[0]).add(f(dx.mul(night[1]).add(dz.mul(night[2])).add(night[0])).mul(g.heaped)));
        const over = f(seen.at.y.sub(level));
        const rough = f(bakedNoise(v3(seen.at.mul(0.9))).mul(0.6).add(bakedNoise(v3(seen.at.mul(3.7))).mul(0.4)));
        const lies = f(smoothstep(0.62, 0.92, normal.y.add(rough.mul(0.35))).mul(g.heaped.mul(0.85).add(0.06)));
        const blown = f(smoothstep(0.75, 0.05, over.add(rough.mul(0.5))).mul(0.7));
        const dusty = f(lies.add(blown).min(0.94));
        const albedo = v3(mix(paint.rgb.mul(1.04), vec3(...SAND), dusty));
        const foot = f(smoothstep(-0.1, 2.2, over).mul(0.62).add(0.38));
        const open = f(opens.x.mul(foot));
        const light = lightOn(g, { normal, seen, open, low: f(opens.y.mul(foot)), shade: g.shade, high: f(seen.at.y) });
        let shown = byNight(g, v3(albedo.mul(light)));

        // Where he was gilded: it comes back in flakes, and a clear lets all of it shine through.
        const mask = f(paint.a.oneMinus().mul(2.02).clamp(0, 1));
        const flakes = f(bakedNoise(v3(seen.at.mul(2.1))).add(0.5).mul(0.6).add(bakedNoise(v3(seen.at.mul(7.3))).add(0.5).mul(0.4)).clamp(0.02, 0.98));
        const back = f(smoothstep(-0.05, 0.05, g.gilded.mul(1.12).sub(0.06).sub(flakes)));
        const past = f(smoothstep(0, 0.3, g.past.mul(1.3).mul(g.pastTop.div(HIGH).mul(1.45).min(1)).sub(flakes)).mul(back.oneMinus()).mul(0.8));
        const pleat = o.name === 'king' ? bands(v3(varying(positionGeometry))) : v2(vec2(0, 0));
        const worn = v3(normalize(normal.add(vec3(0, pleat.y.mul(0.42), 0)).add(vec3(bakedNoise(v3(seen.at.mul(5))), bakedNoise(v3(seen.at.mul(5).add(7))), bakedNoise(v3(seen.at.mul(5).add(13)))).mul(0.16))));
        const surface = { normal: worn, seen, open, shade: g.shade, high: f(seen.at.y) };
        // Lapis: a deep blue glaze with the light on it.
        const lapis = (leafed: V3, lamp: F | number): V3 => v3(mix(leafed, v3(vec3(0.018, 0.05, 0.34).mul(lightOn(g, { ...surface, low: f(opens.y) }).mul(0.9).add(lamp)).add(leafed.mul(vec3(0.05, 0.08, 0.2)))), pleat.x.mul(0.94)));
        const gold = goldLit(g, surface);
        const then = lapis(v3(gold.add(vec3(1, 0.56, 0.17).mul(worn.y.mul(0.35).add(0.45)).mul(mix(float(0.75), 0.2, g.day)))), f(mix(float(0.9), 0.1, g.day)));
        const leaf = f(mask.mul(dusty.oneMinus()));
        shown = v3(mix(shown, v3(lapis(gold, 0).mul(shimmer)), leaf.mul(back)));
        shown = v3(mix(shown, then, leaf.mul(past)));

        m.colorNode = vec4(asShown(v3(inAir(g, shown, seen).mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
        m.side = DoubleSide;
        m.fog = false;
        m.userData.ownNight = true;
        noBloom(m);
        const mesh = new Mesh(body, m);
        mesh.name = o.name;
        mesh.frustumCulled = false;
        mesh.renderOrder = -7;
        group.add(mesh);

        const dark = new MeshBasicNodeMaterial();
        dark.positionNode = drawn(place);
        dark.side = DoubleSide;
        const caster = new Mesh(plain, dark);
        caster.name = `${o.name}:shadow`;
        caster.castShadow = true;
        caster.frustumCulled = false;
        caster.layers.set(CASTERS);
        group.add(caster);
        drop.push(() => {
          m.dispose();
          dark.dispose();
          body.dispose();
          plain.dispose();
          map.dispose();
          ctx.assets.release(`models/${o.name}.glb`);
        });
      }),
    );

    return {
      object: group,
      reactive: { brightness, shimmer },
      update(frame) {
        tick(ctx, g, frame);
        falling?.update(Math.min(frame.dt, 0.1));
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (events <= 0) return;
        // A landing shakes the sand off him, on the side where the piece came down.
        if (e.kind === 'lock' || e.kind === 'hardDrop') falling?.shake(sideFor('column' in e ? e.column : undefined), (e.kind === 'hardDrop' ? 0.85 : 0.5) * events, 0.34);
        else if (e.kind === 'clear') falling?.shake(0, (e.lines >= 4 || e.perfectClear ? 1.3 : 0.45 + 0.15 * e.lines) * events, 3);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        falling?.dispose();
        for (const d of drop) d();
        releaseSands(ctx);
      },
    };
  },
};
