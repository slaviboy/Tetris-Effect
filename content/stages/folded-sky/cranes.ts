import { DataTexture, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, Quaternion, Vector3, Vector4, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { cameraPosition, cos, cross, dot, float, instanceIndex, length, mix, mrt, normalGeometry, normalize, positionGeometry, sin, smoothstep, texture, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, disposeKinds, floatUniform, modelKinds, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type F, type V3, type V4 } from './air';
import { MOST_CRANES, craneAt, flightsFor, paperOf, type Flight } from './flights';
import { fromMeet, runningLight } from './folds';
import { calmNode, held, openLight } from './nodes';

/** A folded crane out of a scan (`scripts/build-crater.ts crane`): one metre from tip to tip, its head towards -z. */
const MODEL = '/content/shared/creatures/paper-crane.glb';
/** Half as wide as its body: what is further out are the wings, which turn about that line. */
const BODY = 0.075;

const schema = z.object({
  brightness: z.number().min(0).default(1),
  /** Times the size of all cranes, and of how many there are. */
  size: z.number().positive().default(1),
  many: z.number().min(0).max(1).default(1),
});
type Params = z.infer<typeof schema>;

/** A place or a direction, turned. */
const turnedBy = (q: V4, p: V3): V3 => v3(p.add(cross(q.xyz, cross(q.xyz, p).add(p.mul(q.w))).mul(2)));

function paperMaterial(air: Air, paper: Texture, o: { readonly at: V4; readonly turn: V4; readonly how: V4 }, brightness: F, presence: F, dots: boolean): MeshBasicNodeMaterial {
  const { at, turn, how } = o;
  // The wings turn about the edge of the body, stiff as paper is.
  const bent = (p: V3, moved: boolean): V3 => {
    const side = f(positionGeometry.x.sign());
    const [s, c] = [f(sin(how.x)), f(cos(how.x))];
    const out = moved ? f(p.x.abs().sub(BODY)) : f(p.x.mul(side));
    const x = f(out.mul(c).sub(p.y.mul(s)));
    const y = f(out.mul(s).add(p.y.mul(c)));
    return v3(vec3(side.mul(moved ? x.add(BODY) : x), y, p.z));
  };
  const wing = f(smoothstep(BODY * 0.8, BODY * 1.4, positionGeometry.x.abs()));
  const own = v3(mix(positionGeometry, bent(v3(positionGeometry), true), wing));
  const slope = v3(mix(normalGeometry, bent(v3(normalGeometry), false), wing));
  const place = v3(turnedBy(turn, v3(own.mul(at.w))).add(at.xyz));
  const material = new MeshBasicNodeMaterial();
  material.name = 'paper crane';
  material.positionNode = place;

  const here = v3(varying(place));
  const look = v3(here.sub(cameraPosition));
  const metres = f(length(look));
  const dir = v3(look.div(metres));
  const facing = v3(normalize(varying(turnedBy(turn, slope))));
  // Paper has the light on whichever side one sees, and lets some of it through.
  const n = v3(facing.mul(dot(facing, dir).lessThanEqual(0).select(1, -1)));
  const tile = v2(vec2(how.y.mod(2), how.y.div(2).floor()));
  const paint = v3(v4(texture(paper, v2(uv().add(tile).mul(0.5)))).rgb);
  const light = openLight(air, n, 0.45);
  // The light that runs through the folds shines on them as well.
  const run = f(runningLight(air, fromMeet(dir)).mul(0.5));
  const lit = v3(paint.mul(light.mul(1.12).add(v3(air.u.color.crest).mul(run.add(0.06)))));
  const shown = held(v3(lit.mul(brightness)), 0.72, 0.26);
  const alpha = f(varying(how.z).mul(presence).mul(dots ? bodyDots(26) : float(1)));
  material.colorNode = vec4(asShown(v3(shown.mul(calmNode(air, dir))), 1.05).mul(presence), 1);
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
  material.opacityNode = alpha;
  material.alphaTest = 0.04;
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = true;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** White paper, for a file whose picture is missing. */
function plainPaper(): Texture {
  const white = new DataTexture(new Uint8Array([235, 235, 235, 255]), 1, 1);
  white.needsUpdate = true;
  return white;
}

/** Paper cranes: a few for every cleared line, forty for a QUAD. They rise on both sides of the board and draw away under the folded sky. */
export const craneLayer: ComponentFactory<Params> = {
  type: 'paperCranes',
  version: 2,
  description: 'Folded paper cranes that rise beside the board for cleared lines, a whole flock of them for a QUAD, and fly off to where the folds of the sky meet.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const [brightness, presence] = [floatUniform(p.brightness), floatUniform(1)];
    const file = await ctx.assets.loadGLTF(MODEL);
    const kinds = modelKinds(file.scene as unknown as Object3D, { unit: 'metre', origin: 'keep' });
    const part = kinds[0]?.parts[0];
    if (!part) throw new Error(`${MODEL} has no paper in it`);
    const paper = (part.source as MeshStandardMaterial).map ?? plainPaper();
    const [ats, turns, hows] = [0, 1, 2].map(() => Array.from({ length: MOST_CRANES }, () => new Vector4())) as [Vector4[], Vector4[], Vector4[]];
    const node = (list: Vector4[]): V4 => v4(uniformArray(list, 'vec4').element(instanceIndex));
    const dots = ctx.quality.objects !== 'solid';
    const geometry = part.geometry;
    if (dots) geometry.setAttribute('rest', geometry.getAttribute('position'));
    const material = paperMaterial(air, paper, { at: node(ats), turn: node(turns), how: node(hows) }, f(brightness), f(presence), dots);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'paper cranes';
    mesh.frustumCulled = false;
    // After the sky, the land and the lake, before everything that glows.
    mesh.renderOrder = -20;
    mesh.visible = false;
    const group = new Group();
    group.name = 'cranes';
    group.add(mesh);

    const rand = seeded(4711);
    const share = p.many * (ctx.quality.detail === 'low' ? 0.5 : 1) * (ctx.quality.reducedMotion ? 0.35 : 1);
    let flying: { readonly flight: Flight; readonly since: number }[] = [];
    let seconds = 0;
    const rise = (lines: number): void => {
      const fresh = flightsFor(lines, rand, share * Math.min(1, ctx.uniforms.worldEvents.value)).map((flight) => ({ flight, since: seconds }));
      // When there are too many, those that have come furthest make room.
      flying = [...flying, ...fresh].slice(-MOST_CRANES);
    };
    air.cranes.add(rise);
    const [at, turn] = [new Vector3(), new Quaternion()];
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        // They keep their pace, whoever wants less movement: there are fewer of them then.
        seconds += Math.min(0.1, Math.max(0, frame.dt));
        flying = flying.filter(({ flight, since }) => seconds - since < flight.wait + flight.lasts);
        mesh.visible = flying.length > 0 && presence.value > 1e-3;
        mesh.count = Math.max(1, flying.length);
        flying.forEach(({ flight, since }, i) => {
          const { wings, there } = craneAt(flight, seconds - since, at, turn);
          ats[i]!.set(at.x, at.y, at.z, flight.wide * p.size);
          turns[i]!.set(turn.x, turn.y, turn.z, turn.w);
          hows[i]!.set(wings, paperOf(flight.paper), there, 0);
        });
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        air.cranes.delete(rise);
        disposeKinds(kinds);
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
