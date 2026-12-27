import type { ReactNode } from 'react';
import { useNavScope } from '../navigation/useNavScope';
import { Glyph, isGlyphLabel } from '../components/Glyph';
import { useApp } from '../../app/stores';
import type { StageInfo } from '../../stages/registry';
import { useChosenWorld, usePicture } from './WorldBackdrop';

/** Shared layout for menu screens: left column of typography over a scrim, the world on the right. */
export function MenuScreen(props: {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  onTab?: (delta: number) => void;
  children: ReactNode;
  aside?: ReactNode;
  /** The world whose still picture stands behind this screen: the one chosen for free play unless it names another. Null: the world itself, as after a game. */
  picture?: StageInfo | null;
  wide?: boolean;
  /** A class for a screen that is laid out in a way of its own. */
  className?: string;
  testId?: string;
  footer?: ReactNode;
}): ReactNode {
  const ref = useNavScope<HTMLDivElement>({ onBack: props.onBack, onTab: props.onTab });
  const chosen = useChosenWorld();
  usePicture(props.picture === undefined ? chosen : props.picture);
  return (
    <div className={`menu-screen ${props.wide ? 'wide' : ''} ${props.className ?? ''}`} data-nav-scope ref={ref} data-testid={props.testId}>
      <div className="menu-scrim" aria-hidden />
      <section className="menu-column">
        {props.title ? (
          <header className="menu-header">
            <h1 className="menu-title">{props.title}</h1>
            {props.subtitle ? <p className="menu-subtitle">{props.subtitle}</p> : null}
          </header>
        ) : null}
        <div className="menu-body">{props.children}</div>
        {props.footer ? <footer className="menu-footer">{props.footer}</footer> : null}
      </section>
      {props.aside ? <aside className="menu-aside">{props.aside}</aside> : null}
    </div>
  );
}

/** A key, or the glyph of a controller's button (a keyboard "A" or "X" stays a key). */
export function KeyCap(props: { label: string }): ReactNode {
  const pad = useApp((s) => s.device) === 'gamepad';
  return pad && isGlyphLabel(props.label) ? <Glyph label={props.label} /> : <kbd>{props.label}</kbd>;
}

/** Small hint line showing what confirm/back do on the current device. */
export function ControlHints(props: { hints: readonly { keys: string; label: string }[] }): ReactNode {
  return (
    <div className="control-hints">
      {props.hints.map((h) => (
        <span key={h.label} className="hint">
          <KeyCap label={h.keys} />
          {h.label}
        </span>
      ))}
    </div>
  );
}
