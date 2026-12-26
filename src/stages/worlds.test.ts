import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimationClip, Bone, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, Skeleton, SkinnedMesh, Uint16BufferAttribute, type Vector3 } from 'three/webgpu';
import { createAudioFeatures } from '../audio/analysis/features';
import { registerBuiltinComponents } from '../rendering/environments/builtins';
import { createGround } from '../rendering/environments/ground';
import { NEUTRAL_LEVELS } from '../rendering/environments/living/intensity';
import { createMusicDrive } from '../rendering/environments/living/musicDirector';
import type { ReactivitySettings } from '../rendering/environments/reactivity';
import { StageEnvironment } from '../rendering/environments/StageEnvironment';
import { registerBuiltinEffects } from '../rendering/fx/lineClearEffects';
import { registerBuiltinTransitions } from '../rendering/fx/transitions';
import { frameUniforms } from '../rendering/shaders/uniforms';
import { registries } from '../sdk/registry';
import type { EnvFrame, EnvironmentContext, GameSignals, StageAssets } from '../sdk/types';
import { discoverStages, loadStageModule, readDataFile, type StageInfo } from './registry';

/*
 * Every world, built. `content:validate` reads the manifests; this builds each world's layers the
 * way the game does (its own module included), without a GPU: node graphs are made, not compiled.
 * It finds what reading cannot: a layer type nothing registers, a parameter a custom component
 * refuses, a reaction bound to a target that does not exist, a clip the model does not have, a
 * component that throws on its first frame, on a clear or when it is let go.
 *
 * One world: `WORLD=savanna-dawn npx vitest run src/stages/worlds.test.ts`.
 */

registerBuiltinComponents();
registerBuiltinEffects();
registerBuiltinTransitions();

/** Node's file access without its types (this file is checked with the browser's). */
interface NodeFs {
  openSync(path: string, flags: string): number;
  readSync(fd: number, buffer: Uint8Array, offset: number, length: number, position: number): number;
  closeSync(fd: number): void;
}
const node = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined>; getBuiltinModule(id: string): unknown } }).process;
const fs = node.getBuiltinModule('node:fs') as NodeFs;

interface GlbInfo {
  readonly clips: readonly string[];
  readonly nodes: readonly string[];
  /** Joint names of the first skin (empty for a rigid model). */
  readonly joints: readonly string[];
  /** Nodes whose mesh hangs on the skeleton as it is, without a skin of its own: antlers, a saddle. */
  readonly stiff: ReadonlySet<string>;
  /** What each node with a mesh is made of: its materials, and the numbers its corners carry beyond the usual ones, by the names three.js gives them. */
  readonly meshes: ReadonlyMap<string, readonly { readonly material: string; readonly more: readonly (readonly [name: string, size: number])[] }[]>;
}
const glbs = new Map<string, GlbInfo>();
/** The names inside a GLB: its header's JSON chunk only, not its megabytes. */
function readGlb(path: string): GlbInfo {
  let info = glbs.get(path);
  if (!info) {
    const fd = fs.openSync(`${node.cwd()}${path}`, 'r');
    const head = new Uint8Array(20);
    fs.readSync(fd, head, 0, 20, 0);
    const length = new DataView(head.buffer).getUint32(12, true);
    const chunk = new Uint8Array(length);
    fs.readSync(fd, chunk, 0, length, 20);
    fs.closeSync(fd);
    const json = JSON.parse(new TextDecoder().decode(chunk)) as {
      animations?: { name?: string }[];
      nodes?: { name?: string; mesh?: number; skin?: number }[];
      skins?: { joints: number[] }[];
      meshes?: { primitives: { material?: number; attributes: Record<string, number> }[] }[];
      materials?: { name?: string }[];
      accessors?: { type: string }[];
    };
    const nodes = (json.nodes ?? []).map((n) => n.name ?? '');
    const size = (accessor: number): number => ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[json.accessors?.[accessor]?.type ?? ''] ?? 4;
    const meshes = new Map(
      (json.nodes ?? []).flatMap((n) =>
        n.mesh === undefined
          ? []
          : [
              [
                n.name ?? '',
                (json.meshes?.[n.mesh]?.primitives ?? []).map((p) => ({
                  material: json.materials?.[p.material ?? -1]?.name ?? '',
                  more: Object.entries(p.attributes).flatMap(([name, at]) => (name === 'COLOR_0' ? [['color', size(at)] as const] : name === 'TEXCOORD_1' ? [['uv1', size(at)] as const] : name.startsWith('_') ? [[name.toLowerCase(), size(at)] as const] : [])),
                })),
              ] as const,
            ],
      ),
    );
    info = { clips: (json.animations ?? []).map((a, i) => a.name ?? `animation_${i}`), nodes, joints: (json.skins?.[0]?.joints ?? []).map((j) => nodes[j] ?? ''), stiff: new Set((json.nodes ?? []).filter((n) => n.mesh !== undefined && n.skin === undefined).map((n) => n.name ?? '')), meshes };
    glbs.set(path, info);
  }
  return info;
}

const contentPath = (info: StageInfo, relative: string): string => (relative.startsWith('/') ? relative : `${info.dir}/${relative.replace(/^\.\//, '')}`);

/** A box for one part of a model, with the file's material name and with every kind of number its corners carry. */
function part(info: GlbInfo, name: string): Mesh[] {
  return (info.meshes.get(name) ?? [{ material: '', more: [] }]).map(({ material, more }) => {
    const box = new BoxGeometry(0.6, 1.5, 1.8);
    for (const [attribute, size] of more) box.setAttribute(attribute, new Float32BufferAttribute(new Float32Array(box.getAttribute('position').count * size).fill(0.5), size));
    return new Mesh(box, Object.assign(new MeshStandardMaterial(), { name: material }));
  });
}

/** A stand-in for a loaded model: boxes a metre and a half tall with the file's own clip, node and material names. */
function standIn(path: string): { scene: Group; animations: AnimationClip[] } {
  const info = readGlb(path);
  const scene = new Group();
  const names = [...new Set(info.nodes.filter((n) => n !== ''))];
  const root = new Group();
  root.name = names[0] ?? 'root';
  scene.add(root);
  const main = names.find((n) => !info.joints.includes(n) && n !== root.name) ?? 'mesh';
  let [mesh] = part(info, main) as [Mesh];
  const box = mesh.geometry;
  if (info.joints.length > 0) {
    // As rigged as the file: every vertex on the first joint, the joints in a chain under it.
    const n = box.getAttribute('position').count;
    box.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    box.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    const bones = info.joints.map((name) => {
      const b = new Bone();
      b.name = name;
      return b;
    });
    bones.slice(1).forEach((b) => bones[0]!.add(b));
    const skinned = new SkinnedMesh(box, mesh.material);
    root.add(bones[0]!);
    skinned.bind(new Skeleton(bones));
    mesh = skinned;
  }
  mesh.name = main;
  mesh.position.y = 0.75;
  root.add(mesh);
  for (const n of names.slice(1, 60)) {
    if (n === mesh.name || info.joints.includes(n)) continue;
    const child = new Group();
    child.name = n;
    if (info.stiff.has(n)) child.add(...part(info, n));
    root.add(child);
  }
  return { scene, animations: info.clips.map((name) => new AnimationClip(name, 1, [])) };
}

function context(info: StageInfo, objects: 'solid' | 'dots'): EnvironmentContext {
  const assets: StageAssets = {
    url: (relative) => contentPath(info, relative),
    loadGLTF: (relative) => Promise.resolve(standIn(contentPath(info, relative)) as never),
    release: () => undefined,
    json: (relative) => readDataFile(info.dir, relative),
  };
  return {
    stageId: info.id,
    scene: new Scene(),
    quality: { detail: 'ultra', particles: 0.1, reflections: 'off', reducedMotion: false, objects },
    uniforms: frameUniforms,
    assets,
    bursts: { emit: () => undefined, budget: (n: number) => Math.min(n, 8), setGround: () => undefined } as unknown as EnvironmentContext['bursts'],
    palette: info.manifest!.palette,
    ground: createGround(-14),
    sounds: { emit: () => undefined, drone: () => undefined, roar: () => undefined, weather: () => undefined, storm: () => undefined },
    shakeWorld: () => undefined,
    view: {
      boardRect: () => ({ x0: -0.25, y0: -0.85, x1: 0.25, y1: 0.85 }),
      toWorld: (x, y, distance, out) => out.set(x * distance * 0.7, y * distance * 0.4, 30 - distance),
      cameraPosition: (out: Vector3) => out.set(0, 2, 31),
    },
  };
}

const SETTINGS: ReactivitySettings = { enabled: true, preset: 'cinematic', strength: 1, bassSensitivity: 1, trebleSensitivity: 1, beatSensitivity: 1, particleResponse: 1, environmentResponse: 1, lightingResponse: 1 };

/** What only a browser has: a world whose layers need it cannot be built here, and says so. */
const BROWSER_ONLY = /document is not defined|window is not defined|OffscreenCanvas|createImageBitmap|HTMLCanvasElement|ImageBitmap|Image is not defined|self is not defined|navigator|XMLHttpRequest|ProgressEvent|Failed to parse URL|fetch failed/;

const only = node.env.WORLD?.split(',');
const stages = discoverStages().filter((s) => s.manifest && (!only || only.includes(s.id)));

/** Every clip name a manifest or living profile asks a `model` layer for, with where it says so. */
function clipsAsked(info: StageInfo): { layer: string; src: string; clip: string; where: string }[] {
  const out: { layer: string; src: string; clip: string; where: string }[] = [];
  const m = info.manifest!;
  const models = m.environment.layers.filter((l) => l.type === 'model' && typeof l.params.src === 'string');
  for (const l of models) {
    const src = l.params.src as string;
    const layer = l.id ?? l.type;
    const own = (l.params.animation as { clip?: string } | undefined)?.clip;
    if (own) out.push({ layer, src, clip: own, where: 'animation.clip' });
    for (const inst of (l.params.instances as { walk?: { stops?: { clip?: string }[] } }[] | undefined) ?? []) {
      for (const stop of inst.walk?.stops ?? []) if (stop.clip) out.push({ layer, src, clip: stop.clip, where: 'walk.stops' });
    }
    for (const e of [...m.events, ...info.living.events]) {
      if (e.action === 'clip' && e.layer === l.id && typeof e.params.clip === 'string') out.push({ layer, src, clip: e.params.clip, where: `event ${e.on}` });
    }
  }
  return out;
}

describe('every world, built as the game builds it', () => {
  let warned: string[] = [];
  beforeEach(() => {
    warned = [];
    vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => void warned.push(args.map(String).join(' ')));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('knows the worlds it was asked for', () => {
    expect(stages.length).toBeGreaterThan(0);
    if (only) expect(stages.map((s) => s.id).sort()).toEqual([...only].sort());
  });

  for (const info of stages) {
    it.each(['solid', 'dots'] as const)(`"${info.id}" builds, answers a run and is let go, with its objects drawn %s`, async (objects) => {
      await loadStageModule(info);
      const m = info.manifest!;
      expect(registries.lineClearEffects.has(m.effects.lineClear.effect), `line-clear effect "${m.effects.lineClear.effect}"`).toBe(true);
      expect(registries.transitions.has(m.effects.transition.effect), `transition "${m.effects.transition.effect}"`).toBe(true);
      const env = await StageEnvironment.build(m, context(info, objects));
      expect(env.warnings.filter((w) => !BROWSER_ONLY.test(w))).toEqual([]);

      // A short run: night to day, a landing, a single, a QUAD, a drop in the music, danger.
      const audio = createAudioFeatures();
      const base: GameSignals = { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0 };
      let time = 100;
      const step = (frames: number, game: Partial<GameSignals> = {}): void => {
        for (let i = 0; i < frames; i++) {
          time += 1 / 30;
          const frame: EnvFrame = { time, dt: 1 / 30, audio, game: { ...base, ...game }, presence: 1, music: createMusicDrive(), levels: NEUTRAL_LEVELS };
          env.update(frame, SETTINGS);
        }
      };
      env.setPresence(1);
      audio.section = 'opening';
      audio.sectionKind = 'intro';
      step(3);
      env.onGameEvent({ kind: 'spawn', piece: 'T', column: 5 });
      env.onGameEvent({ kind: 'move', dx: 1, column: 6 });
      env.onGameEvent({ kind: 'rotate', kick: false, column: 6 });
      env.onGameEvent({ kind: 'hardDrop', rows: 14, column: 6 });
      env.onGameEvent({ kind: 'lock', column: 6 });
      env.onGameEvent({ kind: 'clear', lines: 1, intensity: 0.3, spin: false, perfectClear: false, combo: 0, backToBack: false });
      env.onBeat({ beat: 4, bar: 1, beatInBar: 0, downbeat: true, time });
      step(4, { progress: 0.3, daylight: 0.4, clearPulse: 0.4, clearWave: 0.5, heat: 0.3 });
      audio.section = 'the drop';
      audio.sectionKind = 'drop';
      env.onGameEvent({ kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 3, backToBack: true });
      env.onBeat({ beat: 16, bar: 4, beatInBar: 0, downbeat: true, time });
      step(8, { progress: 0.8, daylight: 1, clearPulse: 1, clearWave: 1, heat: 1, combo: 3, danger: 0.6, stackHeight: 0.8 });
      env.onGameEvent({ kind: 'levelUp', level: 2 });
      env.onGameEvent({ kind: 'danger', active: true });
      env.onGameEvent({ kind: 'gameOver' });
      step(2);
      env.setPresence(0.3);
      step(1);
      // Nothing it moves has become a number that is not one (a uniform gone NaN blanks the layer for good).
      for (const layer of env.layers()) {
        for (const [name, target] of Object.entries(layer.reactive)) expect(Number.isFinite(target.value), `${layer.id}.${name}`).toBe(true);
      }
      env.dispose();
      expect(warned.filter((w) => /failed/.test(w) && !BROWSER_ONLY.test(w))).toEqual([]);
    });

    it(`"${info.id}" asks its models only for clips they have`, () => {
      const missing = clipsAsked(info)
        .filter((c) => !readGlb(contentPath(info, c.src)).clips.includes(c.clip))
        .map((c) => `${c.layer} (${c.where}): "${c.clip}" is not in ${c.src}; it has ${readGlb(contentPath(info, c.src)).clips.join(', ')}`);
      expect(missing).toEqual([]);
    });
  }
});
