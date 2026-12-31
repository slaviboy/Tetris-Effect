import { useMemo, useState, type ReactNode } from 'react';
import { modeNow } from '../../app/modes';
import { goBack, navigate } from '../../app/stores';
import { IDEAS, surprise } from '../../game/modes/ideas';
import { getMode, minutesOf, type ModeDefinition } from '../../game/modes/modes';
import type { Recipe } from '../../game/modes/recipe';
import { getSettings, useSettings } from '../../settings/store';
import { Button, MenuItem, MenuList, Tabs } from '../components/controls';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { ControlHints, MenuScreen } from '../menus/MenuScreen';
import { DIFFICULTY, minutesText } from '../modes/modeFacts';
import { lastKey, otherModes, PLAY_LIST, sectionsWith } from '../modes/sections';
import { turn, useFirstItem } from './TabbedScreen';

/** Play in the classic menus: the modes it has always had, and behind the last entry all the others. */
export function PlayList(props: { onPick: (mode: ModeDefinition) => void }): ReactNode {
  const { confirm, back } = useConfirmBackLabels();
  const last = useSettings((s) => s.setup.lastMode);
  return (
    <MenuScreen
      title="Play"
      className="play-list"
      onBack={() => goBack()}
      testId="mode-select"
      footer={
        <ControlHints
          hints={[
            { keys: confirm, label: 'Select' },
            { keys: back, label: 'Back' },
          ]}
        />
      }
    >
      <MenuList>
        {PLAY_LIST.map((id) => {
          const mode = getMode(id);
          return <MenuItem key={id} label={mode.name} description={mode.description} onSelect={() => props.onPick(mode)} autoFocus={id === last} testId={`mode-${id}`} />;
        })}
        <MenuItem
          label="Modes"
          description="All the others: more classic ones, relaxed ones, challenges and chaos, the challenge of the day, and those you make yourself."
          onSelect={() => navigate('moreModes')}
          autoFocus={!PLAY_LIST.includes(last)}
          testId="mode-more"
        />
      </MenuList>
    </MenuScreen>
  );
}

/** What a mode is, how hard it is and how long a game of it takes ("Hard, 5–25 min", which stays in one line). */
function about(mode: ModeDefinition): string {
  const minutes = minutesText(minutesOf(mode, mode.defaultVariant)).replace('–', '\u2060–\u2060').replace(' min', '\u00a0min');
  return `${mode.description} ${DIFFICULTY[mode.difficulty - 1]}, ${minutes.charAt(0).toLowerCase()}${minutes.slice(1)}.`;
}

/** The other modes, kind by kind, and the place to make one. */
export function MoreModes(props: { onPick: (mode: ModeDefinition) => void; onMake: (recipe?: Recipe) => void }): ReactNode {
  const own = useSettings((s) => s.creator.modes);
  const random = useSettings((s) => modeNow(s, 'random'));
  const sections = useMemo(() => otherModes(sectionsWith(own, random)), [own, random]);
  const [last] = useState(() => lastKey(getSettings()));
  const [tab, setTab] = useState(() => (sections.find((s) => s.entries.some((e) => e.key === last)) ?? sections[0])?.id ?? '');
  const [ideas] = useState(() => [...IDEAS, surprise()]);
  const section = sections.find((s) => s.id === tab);
  const page = useFirstItem(tab);
  const { confirm, back } = useConfirmBackLabels();
  const { prev, next } = useTabLabels();
  return (
    <MenuScreen
      title="Modes"
      className="more-modes"
      onBack={() => goBack()}
      onTab={(by) => setTab(turn(sections, tab, by))}
      testId="more-modes"
      footer={
        <ControlHints
          hints={[
            { keys: confirm, label: 'Select' },
            { keys: back, label: 'Back' },
            { keys: `${prev} / ${next}`, label: 'Switch tab' },
          ]}
        />
      }
    >
      <Tabs tabs={sections.map((s) => ({ id: s.id, label: s.name }))} value={tab} onChange={setTab} />
      <div className="classic-page" key={tab} ref={page}>
        <MenuList>
          {section?.entries.map(({ key, mode }) =>
            mode ? (
              <MenuItem key={key} label={mode.name} description={about(mode)} onSelect={() => props.onPick(mode)} autoFocus={key === last} testId={`mode-${key}`} />
            ) : (
              <MenuItem
                key={key}
                label="New mode"
                description="Choose what happens in it, the size of the well, the speed, the goal and the power-ups."
                onSelect={() => props.onMake()}
                autoFocus={key === last}
                testId="mode-new"
              />
            ),
          )}
        </MenuList>
        {tab === 'mine' ? (
          <div className="classic-ideas">
            <p className="menu-note">Or begin with one of these:</p>
            {ideas.map((idea, i) => (
              <Button key={idea.name} onClick={() => props.onMake(idea.recipe)} testId={`idea-${i}`}>
                {idea.name}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </MenuScreen>
  );
}
