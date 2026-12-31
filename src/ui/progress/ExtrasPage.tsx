import type { ReactNode } from 'react';
import { itemOf, useLocked, wear, wornNow } from '../../app/extras';
import { toast } from '../../app/stores';
import { ACHIEVEMENTS } from '../../progress/achievements';
import { EXTRAS, type Extra, type ExtraKind } from '../../progress/extras';
import { xpFor } from '../../progress/levels';
import { updateSection, useSettings } from '../../settings/store';
import type { Progress } from '../../storage/repositories';
import { ToggleRow } from '../components/controls';
import { formatScore } from '../format';
import { Sign } from '../modes/Emblem';
import { hoverFocus } from '../navigation/hoverFocus';
import { ExtraPicture } from './ExtraPicture';
import { wayOf } from './progressFacts';
import { signOf } from './signs';

const Lock = (): ReactNode => (
  <svg viewBox="0 0 14 16" aria-hidden>
    <rect x="1" y="7" width="12" height="9" rx="2" fill="currentColor" />
    <path d="M4 7V4.5a3 3 0 0 1 6 0V7" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/** What is still missing for it: in two words for the picture, and in a sentence. */
export function missing({ kind, item, needs }: Extra, p: Progress): { readonly sign: ReactNode; readonly short: string; readonly text: string } {
  const { name } = itemOf({ kind, item });
  if ('level' in needs) {
    const points = xpFor(needs.level) - p.xp;
    return { sign: <Lock />, short: `Level ${needs.level}`, text: `${name}: opens at level ${needs.level}, in ${formatScore(points)} points.` };
  }
  const a = ACHIEVEMENTS.find((one) => one.id === needs.achievement);
  if (!a) return { sign: <Lock />, short: '', text: '' };
  return { sign: <Sign sign={signOf(a)} />, short: wayOf(a, a.value(p)) || a.name, text: `${name}: opens with the achievement “${a.name}”. ${a.text}` };
}

function Card(props: { kind: ExtraKind; item: string; name: string; text: string; worn: boolean; lock: ReturnType<typeof missing> | null }): ReactNode {
  const { kind, item, name, text, worn, lock } = props;
  return (
    <button
      type="button"
      className={`extra${worn ? ' is-worn' : ''}${lock ? ' is-locked' : ''}`}
      data-focusable
      data-testid={`extra-${kind}-${item || 'own'}`}
      aria-pressed={lock ? undefined : worn}
      onMouseEnter={hoverFocus}
      onClick={() => (lock ? toast(lock.text) : wear(kind, item))}
    >
      <span className="extra-frame">
        <ExtraPicture kind={kind} item={item} />
        {lock ? (
          <span className="extra-needs">
            {lock.sign}
            {lock.short}
          </span>
        ) : worn ? (
          <span className="extra-worn">In use</span>
        ) : null}
      </span>
      <span className="extra-name">{name}</span>
      <span className="extra-text">{text}</span>
    </button>
  );
}

/** One kind of extras: first what was there before any of them, then each with what it takes. */
function Kind(props: { kind: ExtraKind; title: string; text: string; first: { readonly item: string; readonly name: string; readonly text: string }; progress: Progress }): ReactNode {
  const { kind, first, progress } = props;
  const locked = useLocked();
  const worn = useSettings((s) => wornNow(kind, s));
  const extras = EXTRAS.filter((e) => e.kind === kind);
  return (
    <section className="extras" aria-labelledby={`extras-${kind}`}>
      <h2 id={`extras-${kind}`}>
        {props.title}
        <span>
          {extras.filter((e) => !locked(kind, e.item)).length} of {extras.length}. {props.text}
        </span>
      </h2>
      <Card kind={kind} item={first.item} name={first.name} text={first.text} worn={worn === first.item} lock={null} />
      {extras.map((e) => {
        const { name, description } = itemOf(e);
        return <Card key={e.id} kind={kind} item={e.item} name={name} text={description} worn={worn === e.item} lock={locked(kind, e.item) ? missing(e, progress) : null} />;
      })}
    </section>
  );
}

/** Everything that is earned by playing, to look at and to put on. */
export function ExtrasPage(props: { progress: Progress }): ReactNode {
  const all = useSettings((s) => s.interface.allExtras);
  const { name, description } = itemOf({ kind: 'colors', item: 'night' });
  return (
    <>
      <Kind kind="blocks" title="Blocks" text="A design is worn in every world, in place of its own." first={{ item: '', name: 'Each world’s own', text: 'Lit glass in the one colour of the world, and sandstone in Moving Sands.' }} progress={props.progress} />
      <Kind kind="colors" title="Colours" text="For the menus and what stands beside the well." first={{ item: 'night', name, text: description }} progress={props.progress} />
      <div className="extras-all">
        <ToggleRow label="Open all of them" description="Every design and all the colours at once. Levels and achievements go on as before." value={all} onChange={(allExtras) => updateSection('interface', { allExtras })} testId="extras-all" />
      </div>
    </>
  );
}
