import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { appStore, useApp } from '../../app/stores';
import { useSettings } from '../../settings/store';
import { getStage, resolveAsset, type StageInfo } from '../../stages/registry';

/** How long one picture takes to give way to another, or to the world itself (app.css has the same). */
const FADE_MS = 320;

/** The picture on a world's card, or null when it has none. */
export function thumbnailUrl(info: StageInfo | undefined): string | null {
  const m = info?.manifest;
  return m?.thumbnail && info ? resolveAsset(info.dir, m.thumbnail) : null;
}

/** A world's wide picture (previews/backdrop.jpg) when it has one, else its card's. */
function pictureUrl(info: StageInfo | undefined): string | null {
  return (info ? resolveAsset(info.dir, 'previews/backdrop.jpg') : null) ?? thumbnailUrl(info);
}

/** The world chosen for free play. */
export function useChosenWorld(): StageInfo | undefined {
  useSettings((s) => s.setup.stageId);
  return getStage(shell.menuStageId());
}

/**
 * Puts a world's still picture behind this screen for as long as it is open. Without one (null, a
 * world that has no picture, or the Live world previews setting) the world itself is there.
 */
export function usePicture(info: StageInfo | null | undefined): void {
  const live = useSettings((s) => s.interface.liveWorldPreviews);
  const id = info && !live && pictureUrl(info) ? info.id : null;
  // Before the frame is painted, so that a screen giving way to the next one never uncovers the world between them.
  useLayoutEffect(() => appStore.setState({ picture: id }), [id]);
  useLayoutEffect(() => () => appStore.setState({ picture: null }), []);
}

interface Layer {
  readonly key: number;
  readonly url: string;
  /** Decoded: it may fade in over what lies below. */
  readonly ready: boolean;
}

/**
 * The still picture behind the menus (`appStore.picture`), in place of the world: drawing one costs
 * most of a 144 Hz frame and building one stalls the page, so the menus where the player chooses
 * what to play show this and the shell leaves the world alone meanwhile.
 *
 * There is one for all screens. It stays where it is while they change, crossfades when another
 * world comes into focus, and fades away when the world itself takes over.
 */
export function WorldBackdrop(): ReactNode {
  const id = useApp((s) => s.picture);
  const url = id === null ? null : pictureUrl(getStage(id));
  const entering = useApp((s) => s.picture === null && (s.screen === 'game' || s.screen === 'replay'));
  const [layers, setLayers] = useState<readonly Layer[]>([]);
  const [leaving, setLeaving] = useState(false);
  const top = layers[layers.length - 1];
  // A new picture joins on top of those already to be seen (state adjusted while rendering, not in an effect).
  if (url && top?.url !== url) setLayers([...layers.filter((l) => l.ready), { key: (top?.key ?? 0) + 1, url, ready: false }]);
  if (url && leaving) setLeaving(false);

  // Once the newest picture has faded in, those under it go.
  const arrived = top?.ready ? top.key : null;
  useEffect(() => {
    if (arrived === null) return;
    const timer = setTimeout(() => setLayers((l) => l.slice(-1)), FADE_MS + 80);
    return () => clearTimeout(timer);
  }, [arrived]);

  // The world takes over: it draws a frame of its own first, which may take it a while, and then the picture fades.
  const uncover = url === null && layers.length > 0;
  useEffect(() => {
    if (!uncover) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setLeaving(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [uncover]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      setLayers([]);
      setLeaving(false);
    }, FADE_MS + 80);
    return () => clearTimeout(timer);
  }, [leaving]);

  if (layers.length === 0) return null;
  const show = (key: number): void => setLayers((l) => l.map((x) => (x.key === key ? { ...x, ready: true } : x)));
  return (
    <div className={`world-backdrop${entering ? ' is-entering' : ''}${leaving ? ' is-leaving' : ''}`} aria-hidden data-testid="world-backdrop">
      {layers.map((l) => (
        <img
          key={l.key}
          src={l.url}
          alt=""
          className={l.ready ? 'is-ready' : undefined}
          // Decoded first, so that the fade does not begin with an empty frame.
          onLoad={(e) => void e.currentTarget.decode().then(() => show(l.key), () => undefined)}
        />
      ))}
    </div>
  );
}
