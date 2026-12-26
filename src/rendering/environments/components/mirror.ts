import { mrt, output, type reflector } from 'three/tsl';
import type { MRTNode, Object3D, Renderer } from 'three/webgpu';

/** What a mirror has that the world has not, and the other way round (SDK 1.14). The lists may still grow: they are read every time. */
export interface MirrorCast {
  /** Only in the mirror: what looks different from under the surface than upside down. Keep it invisible; the mirror shows it. */
  readonly only?: readonly Object3D[];
  /** Never in the mirror. */
  readonly never?: readonly Object3D[];
}

/**
 * Makes a `reflector()` mirror the world alone: the playfield and its effects are hidden while the
 * mirrored view is drawn, and that view is drawn to the plain colour output. (The mirror asks for no
 * outputs at all, and then a material's `mrtNode`, its bloom mask, would take the place of its colour.)
 *
 * `skip` is asked every frame: true keeps the picture of the frame before.
 */
export function mirrorWorldOnly(node: ReturnType<typeof reflector>, scene: Object3D, skip?: (renderer: Renderer) => boolean, cast: MirrorCast = {}): void {
  const colourOnly: MRTNode = mrt({ '': output });
  colourOnly.setBlendMode('', colourOnly.getBlendMode('output'));
  const base = node.reflector as unknown as { updateBefore(frame: { renderer: Renderer }): unknown };
  const original = base.updateBefore.bind(base);
  let hidden: Object3D[] | null = null;
  base.updateBefore = (frame) => {
    const r = frame.renderer;
    if (skip?.(r)) return undefined;
    hidden ??= ['board', 'fx'].map((name) => scene.getObjectByName(name)).filter((o): o is Object3D => !!o);
    const setMRT = r.setMRT;
    // Only the mirror's own request, the first, is answered this way. A pass inside the mirrored view
    // (the shadow map of a world that is fading out, say) draws into targets of its own and must get
    // what it asks for: with this output instead of none, its shaders would have no output at all.
    let own = true;
    r.setMRT = (m: MRTNode | null) => {
      const given = own && m === null ? colourOnly : m;
      own = false;
      return setMRT.call(r, given);
    };
    const away = cast.never?.length ? [...hidden, ...cast.never] : hidden;
    const shown = away.map((o) => o.visible);
    for (const o of away) o.visible = false;
    for (const o of cast.only ?? []) o.visible = true;
    try {
      return original(frame);
    } finally {
      r.setMRT = setMRT;
      away.forEach((o, i) => (o.visible = shown[i] as boolean));
      for (const o of cast.only ?? []) o.visible = false;
    }
  };
}
