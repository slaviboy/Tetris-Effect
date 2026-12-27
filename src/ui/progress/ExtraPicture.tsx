import type { CSSProperties, ReactNode } from 'react';
import { colorVars, getColorSet } from '../../config/colorSets';
import type { ExtraKind } from '../../progress/extras';
import { resolveAsset } from '../../stages/registry';

/** The menu in a set of colours, small: the strip beside what is in focus, entries, and a switch that is on. */
function MenuInColors(props: { set: string }): ReactNode {
  return (
    <span className="colors-picture" style={colorVars(getColorSet(props.set)) as CSSProperties}>
      <i className="colors-rail" />
      <b>Play</b>
      <span>Progress</span>
      <span>Settings</span>
      <i className="colors-bar" />
      <i className="colors-switch" />
    </span>
  );
}

/** What an extra looks like: a pile of blocks in its design (scripts/block-pictures.ts), or a menu in its colours. */
export function ExtraPicture(props: { kind: ExtraKind; /** A design ('' for the worlds' own) or a set of colours. */ item: string }): ReactNode {
  const { kind, item } = props;
  return (
    <span className="extra-picture" aria-hidden>
      {kind === 'colors' ? <MenuInColors set={item} /> : <img src={resolveAsset('', `/content/shared/block-previews/${item || 'own'}.jpg`) ?? undefined} alt="" loading="lazy" draggable={false} />}
    </span>
  );
}
