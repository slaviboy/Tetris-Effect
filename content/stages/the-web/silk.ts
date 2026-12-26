import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending } from 'three/webgpu';
import { attribute, cos, cross, dot, exp, float, length, max, mix, mrt, normalize, positionGeometry, sqrt, varying, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { beam, dawned, f, letGo, lightDir, meadowOf, onWeb, pluck, releaseMeadow, sideOf, spreadAt, tick, toEye, touch, v3, v4, type F, type V3 } from './air';
import { dropMaterial, dropQuads } from './dew';
import { FRAME_THREAD, RIBBON_THREAD, beadsOf, orbOf, threadsOf, type Bead, type Piece } from './orb';
import { worldOf } from './place';

const schema = z.object({
  /** Times as many drops as she has room for on her threads. */
  dew: z.number().min(0).max(2).default(1),
  /** Share of its light the web keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.42),
});
type Params = z.infer<typeof schema>;

export const WEB = orbOf();

function threads(pieces: readonly Piece[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const [a, b, c] = [new Float32Array(pieces.length * 4), new Float32Array(pieces.length * 4), new Float32Array(pieces.length * 3)];
  pieces.forEach((s, i) => {
    a.set([s.a[0], s.a[1], s.nA, s.sagA], i * 4);
    b.set([s.b[0], s.b[1], s.nB, s.sagB], i * 4);
    c.set([s.wide, s.kind, s.chance], i * 3);
  });
  g.setAttribute('threadA', new InstancedBufferAttribute(a, 4));
  g.setAttribute('threadB', new InstancedBufferAttribute(b, 4));
  g.setAttribute('threadIs', new InstancedBufferAttribute(c, 3));
  g.instanceCount = pieces.length;
  return g;
}

function pearls(beads: readonly Bead[]): InstancedBufferGeometry {
  const [at, own] = [new Float32Array(beads.length * 4), new Float32Array(beads.length * 4)];
  beads.forEach((b, i) => {
    at.set([b.at[0], b.at[1], 0, b.size], i * 4);
    own.set([b.chance, b.own, b.sag, 0], i * 4);
  });
  return dropQuads({ at, own });
}

/** The web itself: every thread of it, and the dew that grows on them through the night. A landing plucks it, a line loosens drops, a QUAD shakes all of them off. */
export const silkLayer: ComponentFactory<Params> = {
  type: 'webSilk',
  version: 1,
  description: 'An orb web as large as the view, hung with dew. Every landing runs through it as a wave; a line loosens a shower of drops, a QUAD shakes them all into the light.',
  schema,
  async create(ctx, p) {
    const g = meadowOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'web';
    const presence = floatUniform(1);
    const sheen = floatUniform(1);
    const drops = floatUniform(1);

    // ---- The threads: ribbons that always face the eye, as wide as a point of the picture at least
    const a = v4(attribute<'vec4'>('threadA', 'vec4'));
    const b = v4(attribute<'vec4'>('threadB', 'vec4'));
    const is = v3(attribute<'vec3'>('threadIs', 'vec3'));
    const from = onWeb(g, v3(a.xyz), f(a.w));
    const to = onWeb(g, v3(b.xyz), f(b.w));
    const way = v3(to.sub(from));
    const tangent = v3(normalize(way));
    const k = f(positionGeometry.x);
    const on = v3(mix(from, to, k));
    const line = toEye(on);
    const away = f(length(line));
    const dir = v3(line.div(away).negate());
    const pixel = f(pixelSize(away));
    const blur = f(spreadAt(away));
    const half = f(sqrt(is.x.mul(is.x).add(pixel.mul(pixel).mul(1.25)).add(blur.mul(blur))).mul(0.62));
    const across = v3(normalize(cross(tangent, dir)));
    const material = new MeshBasicNodeMaterial();
    material.name = 'web-silk';
    // A little longer than it is: at a bend the next one lies over its end.
    material.positionNode = on.add(across.mul(positionGeometry.y.mul(half))).add(tangent.mul(k.sub(0.5).mul(half.mul(0.5))));

    // Silk is a glass thread: it only shines where it lies across the way from the light to the eye.
    const light = lightDir(g);
    const between = v3(normalize(light.sub(dir)));
    const lies = f(dot(tangent, between));
    const strong = f(is.y.lessThan(FRAME_THREAD + 0.5).select(float(1.25), is.y.greaterThan(RIBBON_THREAD - 0.5).select(float(1.35), float(1))));
    const narrow = f(is.y.greaterThan(RIBBON_THREAD - 0.5).select(float(0.7), float(0.15)));
    const off = f(lies.div(narrow));
    const glint = f(exp(off.mul(off).negate()));
    const toLight = f(max(dot(dir, light), 0));
    // Thin as it is, it parts the light into its colours, which change with the angle.
    const angle = f(toLight.mul(23).add(is.z.mul(1.4)).add(lies.mul(6)));
    const hue = v3(vec3(cos(angle), cos(angle.sub(2.1)), cos(angle.sub(4.2))).mul(0.42).add(0.72));
    const lit = v3(beam(g).mul(glint).mul(toLight.pow(1.5).mul(1.15).add(0.16)).mul(mix(vec3(1, 1, 1), hue, 0.62)));
    const plain = v3(c.silk.mul(mix(float(0.3), 0.42, dawned(g))).add(c.sky.mul(0.14)));
    const side = f(mix(float(p.calm), 1, sideOf(dir)));
    const color: V3 = v3(varying(v3(plain.add(lit.mul(mix(float(0.95), 0.62, dawned(g)))).mul(strong).mul(g.shine).mul(side).mul(sheen))));
    const s = f(varying(positionGeometry.y));
    const profile = f(s.mul(s).oneMinus().max(0).pow(1.4));
    const cover: F = f(varying(f(is.x.div(half.mul(1.15)).mul(strong).clamp(0, 1).mul(mix(side, 1, 0.4)))));
    const alpha = f(cover.mul(profile).mul(presence));
    material.colorNode = vec4(asShown(color, 1.06), alpha);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.1), alpha) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = NormalBlending;
    material.fog = false;
    material.userData.ownNight = true;
    const silk = new Mesh(threads(threadsOf(WEB)), material);
    silk.name = 'web:silk';
    silk.renderOrder = -30;
    silk.frustumCulled = false;
    group.add(silk);

    // ---- The dew
    const many = p.dew * (ctx.quality.detail === 'low' ? 0.45 : ctx.quality.detail === 'medium' ? 0.7 : 1);
    const dew = dropMaterial(g, { place: (at, own) => onWeb(g, v3(at.xyz), f(own.z)), presence, brightness: drops, calm: p.calm });
    const beads = new Mesh(pearls(beadsOf(WEB, many)), dew);
    beads.name = 'web:particles';
    beads.renderOrder = -29;
    beads.frustumCulled = false;
    group.add(beads);

    return {
      object: group,
      reactive: {
        sheen,
        drops,
        /** How brightly drops and threads take the light, and how the drops tremble. */
        glitter: g.glitter,
        shine: {
          get value() {
            return g.shineGain;
          },
          set value(v: number) {
            g.shineGain = v;
          },
        },
        /** The wind in the web. */
        wind: {
          get value() {
            return g.wind;
          },
          set value(v: number) {
            g.wind = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        g.stack = frame.game.stackHeight ?? 0;
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (events <= 0) return;
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const [u, v] = touch(g, e.column ?? 4.5, -8 + 17 * g.stack, (e.kind === 'hardDrop' ? 1.5 : 0.75) * events);
          g.felt = { u, v, at: g.time, power: e.kind === 'hardDrop' ? 1 : 0.5 };
          if (e.kind === 'hardDrop') letGo(g, 0.012, 0, 0.12);
        }
        if (e.kind !== 'clear') return;
        const four = e.lines >= 4 || e.perfectClear;
        if (four) {
          // She shakes the web, and every drop flies.
          g.shakeAge = 0;
          g.fright = events;
          ctx.sounds.emit('webHum', ...worldOf(0, 0), 0.7);
          letGo(g, g.reduced ? 0.4 : 1, 1, 0.45);
        } else {
          pluck(g, ...touch(g, 4.5, -6 + 12 * g.stack, 1.7 * events), 0.5 * events, 0.12);
          g.fright = Math.max(g.fright, 0.14 * e.lines * events);
          letGo(g, 0.1 + 0.13 * e.lines + (e.spin ? 0.08 : 0), 0, 0.1);
        }
      },
      onCall(call) {
        // The music touches a thread: a wave from somewhere at the frame, or a few drops that fall.
        const power = Math.min(1, call.strength);
        if (call.action === 'pass') {
          const a1 = Math.random() * 2 * Math.PI;
          pluck(g, Math.cos(a1) * 24, Math.sin(a1) * 18, 0.7 * power);
        }
        if (call.action === 'burst') letGo(g, Number(call.params.share ?? 0.05) * power, 0);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        silk.geometry.dispose();
        material.dispose();
        beads.geometry.dispose();
        dew.dispose();
        releaseMeadow(ctx);
      },
    };
  },
};
