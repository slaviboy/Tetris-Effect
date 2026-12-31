import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4, type Quaternion, type Texture, type Vector3 } from 'three/webgpu';
import { attribute, cross, dot, float, instanceIndex, int, ivec2, length, max, mix, mrt, normalize, smoothstep, texture, textureLoad, uniformArray, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, type EnvironmentContext } from '@game/sdk';
import { f, sharedPicture, v3, v4, type Air, type F, type V3, type V4 } from './air';
import { ACROSS, type Flips, type Part } from './flips';
import { calmNode, distant, held, inMirror, lightThere, mirrorShows, shows, spotOf, toWorld, type LightMaps, type Sight } from './nodes';
import { EYE_HIGH, FAR, NEAR } from './place';

/**
 * Everything small that lives here is drawn by the flock: one drawing for all of a kind, each at a place, in a turn and at a moment
 * of its own. It hangs in the light of the hour and in that of the stones behind it, it flies behind trees and ruins, and the pool
 * mirrors it.
 */

/** What says how far away the place is and what light hangs in it. */
export interface Around extends LightMaps {
  readonly far: Texture;
  readonly near: Texture;
  /** What of the picture near by is there at all. */
  readonly there: Texture;
  readonly mirror: Texture;
}
export async function aroundOf(ctx: EnvironmentContext, air: Air): Promise<Around> {
  const [open, sun, hanging, far, near, there, mirror] = await Promise.all([
    sharedPicture(ctx, air, 'far-open'),
    sharedPicture(ctx, air, 'far-sun'),
    sharedPicture(ctx, air, 'air', { plain: true }),
    sharedPicture(ctx, air, 'far-place', { plain: true }),
    sharedPicture(ctx, air, 'near-place', { plain: true }),
    sharedPicture(ctx, air, 'near-sun'),
    sharedPicture(ctx, air, 'mirror-place', { plain: true }),
  ]);
  return { open, sun, hanging, far, near, there, mirror };
}

/** Whether a place (metres from the eye) is free to be seen: neither the banks close by stand before it nor the ruins and the wood. */
export function inSight(around: Around, at: V3, give: number): F {
  const deep = f(at.z.negate().max(1));
  const spot = spotOf(NEAR, f(at.x.div(deep)), f(at.y.div(deep)));
  const stands = f(v4(texture(around.there, spot).level(float(0))).z);
  const nearFree = f(shows(around.near, NEAR, at, give).oneMinus().mul(smoothstep(0.3, 0.7, stands)).oneMinus());
  return f(nearFree.mul(shows(around.far, FAR, at, give)));
}

/** The light of the hour on something in the open air: `n` says which way it looks, `thin` how much light goes through it. */
export function openLight(air: Air, n: V3, thin: number): V3 {
  const { u } = air;
  const c = u.color;
  const reaches = (to: V3): F => {
    const faces = f(dot(n, to));
    return f(max(faces, 0).add(max(faces.negate(), 0).mul(thin)));
  };
  const sky = v3(v3(c.fill).mul(n.y.mul(0.32).add(0.72)));
  const dawn = v3(v3(c.dawn).mul(n.z.negate().mul(0.4).add(0.45).max(0.1)));
  const moon = v3(v3(c.moon).mul(reaches(v3(u.moonward))).mul(0.95));
  const sun = v3(v3(c.key).mul(reaches(v3(u.sun))).mul(u.gate.mul(0.5).add(u.morning).add(u.late).min(1)).mul(0.9));
  return v3(sky.add(dawn).add(moon).add(sun));
}

export interface Look {
  /** What its picture is multiplied by. */
  readonly tint?: readonly [number, number, number];
  /** How much light goes through its wings, 0..1. */
  readonly thin?: number;
  /** How much of the sky it throws back when one looks along it: feathers with a sheen. */
  readonly sheen?: readonly [number, number, number];
  /** Half as wide as its body (metres): what is further out are wings, which it can lay back. */
  readonly body: number;
  /** Dots to a metre, for who wants animals in dots. */
  readonly dots?: number;
}
export interface Shown {
  readonly presence: F;
  readonly brightness: F;
}

/** A direction or a place, turned. */
const turnedBy = (q: V4, p: V3): V3 => v3(p.add(cross(q.xyz, cross(q.xyz, p).add(p.mul(q.w))).mul(2)));

function flierMaterial(air: Air, around: Around, part: Part, moments: number, nodes: { readonly at: V4; readonly turn: V4; readonly how: V4 }, look: Look, shown: Shown, sight: Sight): MeshBasicNodeMaterial {
  const { at, turn, how } = nodes;
  const corner = attribute<'float'>('corner', 'float').toInt();
  const taken = (map: Texture): V3 => {
    const [column, line] = [corner.mod(int(ACROSS)), corner.div(int(ACROSS))];
    const read = (moment: F): V3 => v3(v4(textureLoad(map, ivec2(column, line.add(moment.toInt().mul(int(part.lines)))))).xyz);
    const now = f(how.x.fract().mul(moments));
    const before = f(now.floor());
    return v3(mix(read(before), read(f(before.add(1).mod(moments))), now.fract()));
  };
  // Wings laid back along the body, for who falls head first.
  const own = taken(part.places);
  const out = f(own.x.abs().sub(look.body).max(0));
  const laid = v3(vec3(own.x.sign().mul(own.x.abs().min(look.body).add(out.mul(0.2))), own.y.mul(out.mul(-30).exp().mul(0.7).add(0.3)), own.z.sub(out.mul(0.8))));
  const place = v3(turnedBy(turn, v3(v3(mix(own, laid, how.z)).mul(at.w))).add(at.xyz));
  const site = v3(vec3(place.x, place.y.add(EYE_HIGH), place.z.negate()));
  const material = new MeshBasicNodeMaterial();
  material.name = `${part.name}${sight === 'pool' ? ' in the pool' : ''}`;
  if (sight === 'pool') material.vertexNode = inMirror(site);
  else material.positionNode = toWorld(place);

  const here = v3(varying(place));
  const metres = f(length(here).max(0.1));
  const dir = v3(here.div(metres));
  // A wing has the light on whichever side one sees.
  const slope = v3(normalize(varying(turnedBy(turn, v3(taken(part.slopes))))));
  const eyeward = v3(sight === 'pool' ? normalize(here.add(vec3(0, 2 * EYE_HIGH, 0))).negate() : dir.negate());
  const n = v3(slope.mul(dot(slope, eyeward).greaterThanEqual(0).select(1, -1)));
  const paint = part.map ? v4(texture(part.map, uv())) : v4(vec4(part.color.r, part.color.g, part.color.b, 1));
  const tint = look.tint ?? [1, 1, 1];
  const body = v3(v3(paint.rgb).mul(vec3(part.map ? part.color.r * tint[0] : tint[0], part.map ? part.color.g * tint[1] : tint[1], part.map ? part.color.b * tint[2] : tint[2])));
  const behind = v3(varying(lightThere(air, around, v3(at.xyz))));
  const light = v3(openLight(air, n, look.thin ?? 0).mul(0.85).add(behind.mul(0.32)));
  let lit = v3(body.mul(light));
  if (look.sheen) {
    const along = f(dot(n, eyeward).abs().oneMinus().clamp(0, 1).pow(2));
    lit = v3(lit.add(vec3(...look.sheen).mul(v3(light)).mul(along.mul(0.8).add(0.2))));
  }
  const color = distant(air, held(lit), dir, metres);
  const free = f(sight === 'pool' ? mirrorShows(around.mirror, v3(vec3(here.x, here.y.add(EYE_HIGH), here.z.negate())), 0.6) : inSight(around, here, 0.45));
  const whole = f(part.cut ? smoothstep(0.25, 0.6, paint.a) : float(1));
  const dots = look.dots ? f(bodyDots(look.dots)) : f(float(1));
  const alpha = f(whole.mul(dots).mul(free).mul(varying(how.y)).mul(shown.presence));
  if (sight === 'pool') material.colorNode = vec4(v3(color.mul(shown.brightness)), 1);
  else {
    material.colorNode = vec4(asShown(v3(color.mul(shown.brightness).mul(calmNode(air, dir))), 1.05).mul(shown.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
  }
  material.opacityNode = alpha;
  material.alphaTest = 0.04;
  material.side = DoubleSide;
  // See-through only where something stands before it; it is drawn after the picture close by, or that would cover it.
  material.transparent = true;
  material.depthWrite = true;
  material.depthTest = true;
  material.blending = NormalBlending;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

export class Flock {
  readonly group = new Group();
  readonly many: number;
  private readonly at: Vector4[];
  private readonly turn: Vector4[];
  private readonly how: Vector4[];
  private readonly meshes: Mesh[] = [];
  private readonly mirrored: Mesh[] = [];
  private readonly flips: Flips;

  constructor(air: Air, around: Around, flips: Flips, many: number, look: Look, shown: Shown, inPool: boolean) {
    this.flips = flips;
    this.many = many;
    const row = (): Vector4[] => Array.from({ length: many }, () => new Vector4());
    [this.at, this.turn, this.how] = [row(), row(), row()];
    const which = instanceIndex;
    const [at, turn, how] = [uniformArray(this.at, 'vec4'), uniformArray(this.turn, 'vec4'), uniformArray(this.how, 'vec4')];
    const nodes = { at: v4(at.element(which)), turn: v4(turn.element(which)), how: v4(how.element(which)) };
    for (const part of flips.parts)
      for (const sight of inPool ? (['air', 'pool'] as const) : (['air'] as const)) {
        const mesh = new Mesh(part.shape, flierMaterial(air, around, part, flips.moments, nodes, look, shown, sight));
        mesh.name = part.name;
        mesh.frustumCulled = false;
        // Over the water and what stands close by, before the board.
        mesh.renderOrder = sight === 'air' ? -12 : 0;
        if (sight === 'air') {
          this.group.add(mesh);
          this.meshes.push(mesh);
        } else {
          air.mirrored.add(mesh);
          this.mirrored.push(mesh);
        }
      }
    for (let k = 0; k < many; k++) this.hide(k);
    this.show();
  }
  /** Puts one of them somewhere (metres of the site) at a moment of its clip (0..1, it goes round). */
  /** `laid`: how far it has laid its wings back, 0..1. */
  put(k: number, site: Vector3, turn: Quaternion, moment: number, size = 1, seen = 1, laid = 0): void {
    this.at[k]!.set(site.x, site.y - EYE_HIGH, -site.z, size);
    this.turn[k]!.set(turn.x, turn.y, turn.z, turn.w);
    this.how[k]!.set(moment - Math.floor(moment), Math.max(0, seen), laid, 0);
  }
  hide(k: number): void {
    this.at[k]!.set(0, -1e3, -10, 0);
    this.how[k]!.set(0, 0, 0, 0);
  }
  /** Nothing is drawn while nobody is out. Call it once everyone has been put somewhere. */
  show(visible = true): void {
    const out = visible && this.how.some((h) => h.y > 0);
    for (const mesh of [...this.meshes, ...this.mirrored]) mesh.visible = out;
  }
  dispose(): void {
    for (const mesh of [...this.meshes, ...this.mirrored]) {
      mesh.removeFromParent();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
    this.flips.dispose();
  }
}
