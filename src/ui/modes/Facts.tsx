import { useEffect, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { highScoreKey, minutesOf, type ModeDefinition } from '../../game/modes/modes';
import type { HighScoreEntry } from '../../storage/repositories';
import { Icon } from '../menus/cards';
import { bestOfEach, DIFFICULTY, minutesText, resultText } from './modeFacts';

const NONE: ReadonlyMap<string, HighScoreEntry> = new Map();

/** The best run of every score table; empty until they have been read. */
export function useBests(): ReadonlyMap<string, HighScoreEntry> {
  const [bests, setBests] = useState(NONE);
  useEffect(() => {
    let here = true;
    void shell.highScores.all().then((all) => here && setBests(bestOfEach(all)));
    return () => {
      here = false;
    };
  }, []);
  return bests;
}

/** Whether the best runs have been read, so that a table that is not there is one without runs. */
export const areRead = (bests: ReadonlyMap<string, HighScoreEntry>): boolean => bests !== NONE;

/** How hard a mode is, how long a game of it takes, where it is played if that is not the player's to say, and the best run so far with these settings. */
export function ModeFacts(props: { mode: ModeDefinition; variantId: string; bests: ReadonlyMap<string, HighScoreEntry>; place?: string }): ReactNode {
  const { mode, variantId } = props;
  const best = props.bests.get(highScoreKey(mode.id, variantId));
  return (
    <ul className="cards-facts">
      <li aria-label={`Difficulty: ${DIFFICULTY[mode.difficulty - 1]}`}>
        <span className="mode-pips" aria-hidden>
          {DIFFICULTY.map((name, i) => (
            <i key={name} className={i < mode.difficulty ? 'is-on' : ''} />
          ))}
        </span>
        {DIFFICULTY[mode.difficulty - 1]}
      </li>
      <li>
        <Icon name="clock" />
        {minutesText(minutesOf(mode, variantId))}
      </li>
      {props.place ? <li>{props.place}</li> : null}
      {best ? (
        <li className="is-best" data-testid="mode-best">
          <Icon name="star" />
          Best {resultText(mode, best)}
        </li>
      ) : mode.metric === 'none' ? null : (
        <li data-testid="mode-best">No record yet</li>
      )}
    </ul>
  );
}
