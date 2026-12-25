import { Color, Group, type Material, type Texture } from 'three/webgpu';
import { abs, float, floor, instanceIndex, int, max, mix, normalGeometry, positionGeometry, sin, smoothstep, step, texture, uv, varying, vec3 } from 'three/tsl';
import { disposeKinds, frameUniforms, modelKinds, type EnvironmentContext } from '@prismfall/sdk';
import { bodyMesh, plain, solidMaterial } from './bodies';
import { FAR_TRACK, VIEW, farTrack } from './country';
import { hash2 } from './maths';
import { as, node, real, regionNode, type F, type Line, type V3, type V4 } from './shared';

/**
 * The carriages of a passing train, for whoever has things drawn as 3D models: a real one
 * (scripts/build_carriage.py), with a light behind each of its windows.
 */
export const CARRIAGE = {
  src: '/content/shared/creatures/night-carriage.glb',
  /** From one carriage to the next, and how far its walls stand from its middle. */
  pitch: 23.75,
  half: 11.74,
  /** Where its windows are (metres from the middle, on either side of it), half their width, and the walls between them. */
  windows: [1.16, 3.46, 5.77, 7.94, 9.47, 10.8],
  wide: [0.57, 0.57, 0.57, 0.4, 0.4, 0.32],
  walls: [2.3, 4.6, 6.95, 8.7, 10.17],
  /** The sill of the windows over the rails, and their height. */
  sill: 1.93,
  high: 0.95,
} as const;

/** The windows of a carriage from its head to its end, counted from its head (metres). */
export const windowsAlong = (): number[] => [...CARRIAGE.windows.map((x) => -x).reverse(), ...CARRIAGE.windows].map((x) => x + CARRIAGE.half);

export interface WindowLight {
  /** How bright it is, 0 where someone sleeps. */
  readonly light: F;
  /** 1 in the dining car, 1 in a sleeper. */
  readonly dining: F;
  readonly sleeper: F;
  readonly chance: F;
}

/** What burns behind a window: every carriage is a seating car, a sleeper with its blinds down, or the dining car. */
export function windowLight(train: F, coach: F, item: F): WindowLight {
  const sort = node(hash2(real(as<F>(train.mul(7).add(coach))), real(float(11))));
  const chance = node(hash2(real(as<F>(coach.mul(13).add(item))), real(as<F>(train.add(5)))));
  const sleeper = as<F>(step(0.72, sort));
  const dining = as<F>(step(0.56, sort).mul(float(1).sub(sleeper)));
  const lit = step(chance, mix(mix(float(0.86), float(0.42), sleeper), float(1), dining));
  return { light: as<F>(lit.mul(mix(mix(chance.mul(0.45).add(0.7), float(0.5), sleeper), float(1.12), dining))), dining, sleeper, chance };
}

export interface CarriageLook {
  /** Of every train: x of its front, its carriages, its number, its share of light. */
  readonly runs: { element(i: unknown): unknown };
  readonly trains: number;
  readonly longest: number;
  /** Room for the engine in front of the first one. */
  readonly engine: number;
  readonly windows: V3;
  readonly tables: V3;
  readonly calm: number;
  readonly passing: F;
  readonly presence: F;
}

/** Puts the carriages of all trains on the far track. */
export async function carriages(ctx: EnvironmentContext, line: Line, p: CarriageLook): Promise<{ group: Group; dispose(): void }> {
  const { u } = line;
  const gltf = await ctx.assets.loadGLTF(CARRIAGE.src);
  const [kind] = modelKinds(gltf.scene, { unit: 'metre', origin: 'keep' });
  const group = new Group();
  const materials: Material[] = [];
  const time = as<F>(frameUniforms.time);
  for (const part of kind!.parts) {
    const place = as<F>(float(instanceIndex));
    const train = floor(place.div(p.longest));
    const coach = as<F>(place.sub(train.mul(p.longest)));
    const R = as<V4>(p.runs.element(int(train)));
    const there = step(coach.add(0.5), R.y).mul(step(0.001, R.w)).mul(step(1e-3, p.passing));
    const g = as<V3>(positionGeometry);
    const x = as<F>(R.x.add(coach.mul(CARRIAGE.pitch)).add(p.engine + CARRIAGE.half).add(g.x.mul(there)));
    const track = farTrack(real(regionNode(line, x, as<F>(float(FAR_TRACK.away[0] + VIEW)))));
    // It rocks a little on its springs, the higher up the more; the wheels stay on the rails.
    const rock = sin(time.mul(2.1).add(coach.mul(1.7))).mul(0.012).mul(max(g.y.sub(0.9), 0));
    const at = as<V3>(vec3(x, node(track.bed).add(g.y.mul(there)), node(track.away).negate().add(g.z.add(rock).mul(there))));
    const source = part.source as Material & { map?: Texture | null; color?: Color };
    const picture = source.map && part.geometry.getAttribute('uv') ? texture(source.map, uv()).rgb : null;
    const own = as<V3>(picture ? picture.mul(plain(source.color ?? new Color(1, 1, 1))) : plain(source.color ?? new Color(1, 1, 1)));
    const glass = source.name === 'Glass';
    let glow: V3 | null = null;
    if (glass) {
      // Which window it is, how far across it and how high up.
      const local = varying(g.x);
      const side = abs(local);
      const nth = CARRIAGE.walls.reduce<F>((sum, wall) => as<F>(sum.add(step(wall, side))), as<F>(float(0)));
      const by = (values: readonly number[]): F => values.slice(1).reduce<F>((sum, v, i) => as<F>(sum.add(step(CARRIAGE.walls[i]!, side).mul(v - values[i]!))), as<F>(float(values[0]!)));
      const across = abs(side.sub(by(CARRIAGE.windows))).div(by(CARRIAGE.wide));
      const up = varying(g.y).sub(CARRIAGE.sill).div(CARRIAGE.high).clamp(0, 1);
      const item = mix(float(5).sub(nth), nth.add(6), step(0, local)).round();
      const what = windowLight(as<F>(varying(R.z).round()), as<F>(varying(coach).round()), as<F>(item));
      const door = step(CARRIAGE.walls[4], side);
      // The lamp hangs from the ceiling; curtains hang at both sides, a blind comes down in the sleeper.
      const lamp = up.mul(0.75).add(0.5);
      const curtain = smoothstep(0.5, 0.72, across).mul(float(1).sub(door));
      const folds = sin(local.mul(46)).mul(0.16).add(0.84);
      const blind = smoothstep(0.02, 0, up.sub(what.chance.mul(0.7).add(0.25)).negate()).mul(what.sleeper);
      const table = what.dining.mul(smoothstep(0.36, 0.05, up)).mul(smoothstep(0.42, 0.1, across));
      const warm = as<V3>(mix(p.windows, p.windows.mul(vec3(1, 0.62, 0.42)).mul(0.42).mul(folds), curtain));
      const color = as<V3>(mix(warm, p.windows.mul(vec3(1, 0.8, 0.6)).mul(0.5), blind).mul(lamp).add(p.tables.mul(table.mul(1.1))));
      glow = as<V3>(color.mul(mix(what.light, float(0.4), door)).mul(vec3(1.06, 0.86, 0.66)).mul(varying(R.w)).mul(mix(float(1), float(0.62), smoothstep(0.6, 1, u.hour))));
    }
    const material = solidMaterial(line, {
      at,
      normal: as<V3>(normalGeometry),
      own: glass ? as<V3>(vec3(0.02, 0.025, 0.035)) : as<V3>(own.mul(1.5)),
      snow: glass || source.name.startsWith('08') || source.name === 'Frame' ? 0 : 0.92,
      gloss: glass ? 1 : 0.25,
      edge: 0.6,
      glow,
      calm: p.calm,
      presence: p.presence,
    });
    materials.push(material);
    group.add(bodyMesh(part.geometry, material, p.trains * p.longest, `carriage:${source.name}`));
  }
  return {
    group,
    dispose() {
      for (const m of materials) m.dispose();
      disposeKinds([kind!]);
      ctx.assets.release(CARRIAGE.src);
    },
  };
}
