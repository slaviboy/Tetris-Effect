import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Button, Tabs } from '../components/controls';
import { useConfirmBackLabels, useTabLabels, useTouch } from '../hints';
import { ControlHints } from '../menus/MenuScreen';
import { useNavScope } from '../navigation/useNavScope';

/** The first tab after this one, or the last before the first: they go round. */
export function turn<T extends string>(tabs: readonly { readonly id: T }[], now: T, by: number): T {
  const at = tabs.findIndex((t) => t.id === now);
  return tabs[(at + by + tabs.length) % tabs.length]?.id ?? now;
}

/** Another tab begins with its first item: what was in focus went with the tab before. */
export function useFirstItem(tab: string): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  const before = useRef(tab);
  useLayoutEffect(() => {
    if (before.current === tab) return;
    before.current = tab;
    ref.current?.querySelector<HTMLElement>('[data-focusable]')?.focus({ preventScroll: true });
  }, [tab]);
  return ref;
}

/** A screen with tabs in the frame of the settings: a title, the tabs, the rows of the one that is open, and under them what can be done. */
export function TabbedScreen<T extends string>(props: {
  title: string;
  subtitle?: string;
  /** Stands between the title and the tabs. */
  top?: ReactNode;
  tabs: readonly { readonly id: T; readonly label: string }[];
  tab: T;
  onTab: (tab: T) => void;
  onBack: () => void;
  /** What a press does here, for the line that says what the keys do. */
  press: string;
  actions?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  testId: string;
}): ReactNode {
  const { tabs, tab, onTab } = props;
  const ref = useNavScope<HTMLDivElement>({ onBack: props.onBack, onTab: (by) => onTab(turn(tabs, tab, by)) });
  const page = useFirstItem(tab);
  const { confirm, back } = useConfirmBackLabels();
  const { prev, next } = useTabLabels();
  const touch = useTouch();
  return (
    <div className="settings-screen classic" style={props.style}>
      <div className="menu-scrim" aria-hidden />
      <div className="settings-panel" data-nav-scope ref={ref} data-testid={props.testId}>
        <header className="settings-header">
          <div className="menu-header">
            <h1 className="menu-title">{props.title}</h1>
            {props.subtitle ? <p className="menu-subtitle">{props.subtitle}</p> : null}
          </div>
          {props.top}
          <Tabs tabs={tabs} value={tab} onChange={onTab} />
        </header>
        <div className="classic-page" key={tab} ref={page}>
          {props.children}
        </div>
        {props.actions || touch ? (
          <footer className="setup-actions">
            {props.actions}
            {touch ? (
              <Button onClick={props.onBack} exit testId="menu-back">
                Back
              </Button>
            ) : null}
          </footer>
        ) : null}
        {touch ? null : (
          <ControlHints
            hints={[
              { keys: confirm, label: props.press },
              { keys: back, label: 'Back' },
              { keys: `${prev} / ${next}`, label: 'Switch tab' },
            ]}
          />
        )}
      </div>
    </div>
  );
}
