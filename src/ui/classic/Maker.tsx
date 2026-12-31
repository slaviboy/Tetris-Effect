import type { ReactNode } from 'react';
import { changeOwn, chosenOwn } from '../../app/ownModes';
import { MOD_CATALOG, MOD_GROUPS, type ModInfo } from '../../game/mods/catalog';
import { recipeName } from '../../game/modes/recipe';
import type { OwnMode } from '../../settings/schema';
import { useSettings } from '../../settings/store';
import { Button, ChoiceRow, ToggleRow } from '../components/controls';
import { toneOf } from '../menus/cards';
import { usePicture } from '../menus/WorldBackdrop';
import { Looks, SpeedAndGoal, Turns, WellAndPieces, type PanelProps } from '../modes/maker/panels';
import { setMod } from '../modes/maker/setMod';
import { MAKER_TABS, useMaker } from '../modes/maker/useMaker';
import { hoverFocus } from '../navigation/hoverFocus';
import { leaveFieldWithArrows } from '../navigation/leaveField';
import { PowerRows } from './PowerRows';
import { TabbedScreen } from './TabbedScreen';

/** The page where the player puts a mode of their own together, as rows like those of the settings. Every choice is saved at once. */
export function ClassicMaker(props: { onStart: () => void }): ReactNode {
  const own = useSettings(chosenOwn);
  return own ? <Maker key={own.id} own={own} onStart={props.onStart} /> : null;
}

const OFF = 'off';

/** One modifier: off, or as strong as the player wants it. */
function ModRow({ info, recipe, change }: PanelProps & { readonly info: ModInfo }): ReactNode {
  const strength = recipe.mods.find((m) => m.id === info.id)?.strength ?? null;
  const set = (to: number | null): void => change({ mods: setMod(recipe.mods, info.id, to) });
  if (info.strengths.length === 1) return <ToggleRow label={info.name} description={info.text} value={strength !== null} onChange={(on) => set(on ? 0 : null)} testId={`mod-${info.id}`} />;
  return (
    <ChoiceRow
      label={info.name}
      description={info.text}
      value={strength === null ? OFF : String(strength)}
      options={[{ value: OFF, label: 'Off' }, ...info.strengths.map((s, i) => ({ value: String(i), label: s.label }))]}
      onChange={(v) => set(v === OFF ? null : Number(v))}
      testId={`mod-${info.id}`}
    />
  );
}

function Maker(props: { own: OwnMode; onStart: () => void }): ReactNode {
  const { own } = props;
  const { recipe } = own;
  const { mode, world, tabId, setTabId, change, leave, asking, setAsking, remove } = useMaker(own);
  usePicture(world);
  return (
    <TabbedScreen
      title={mode.name}
      subtitle={mode.tagline}
      top={
        <label className="setting-row level-name-row" onMouseEnter={hoverFocus}>
          <span className="setting-text">
            <span className="setting-label">Name</span>
          </span>
          <input
            className="level-name-input"
            data-focusable
            data-testid="maker-name"
            maxLength={40}
            value={own.name}
            placeholder={recipeName(recipe)}
            onChange={(e) => changeOwn(own.id, { name: e.target.value })}
            onKeyDown={leaveFieldWithArrows}
            spellCheck={false}
          />
        </label>
      }
      tabs={MAKER_TABS}
      tab={tabId}
      onTab={setTabId}
      onBack={leave}
      press="Change"
      style={toneOf(world)}
      testId="mode-maker"
      actions={
        <>
          <Button tone="primary" onClick={props.onStart} testId="maker-play">
            Play
          </Button>
          <span onBlur={() => setAsking(false)}>
            <Button tone="danger" onClick={remove} exit testId="maker-delete">
              {asking ? 'Press again: it goes with its scores' : 'Delete'}
            </Button>
          </span>
        </>
      }
    >
      {tabId === 'mods' ? (
        <div className="settings-rows" data-testid="maker-mods">
          {MOD_GROUPS.map((g) => (
            <div key={g.id} role="group" aria-label={g.name}>
              <h3 className="settings-group">{g.name}</h3>
              {MOD_CATALOG.filter((m) => m.group === g.id).map((m) => (
                <ModRow key={m.id} info={m} recipe={recipe} change={change} />
              ))}
            </div>
          ))}
          <Turns recipe={recipe} change={change} />
        </div>
      ) : null}
      {tabId === 'well' ? <WellAndPieces recipe={recipe} change={change} /> : null}
      {tabId === 'speed' ? <SpeedAndGoal recipe={recipe} change={change} /> : null}
      {tabId === 'power' ? (
        <div className="settings-rows" data-testid="maker-power">
          <PowerRows ids={recipe.abilities} least={0} onChange={(abilities) => change({ abilities })} />
        </div>
      ) : null}
      {tabId === 'look' ? <Looks own={own} mode={mode} /> : null}
    </TabbedScreen>
  );
}
