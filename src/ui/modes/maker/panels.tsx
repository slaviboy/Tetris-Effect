import { useState, type ReactNode } from 'react';
import { useBlockDesigns } from '../../../app/extras';
import { changeOwn } from '../../../app/ownModes';
import { MOD_CATALOG, MOD_GROUPS, type ModInfo } from '../../../game/mods/catalog';
import type { ModId } from '../../../game/mods/config';
import type { ModeDefinition } from '../../../game/modes/modes';
import { hasMod, heightLimits, RECIPE_LIMITS, stepMod, takingTurns, turnsKeys, widthLimits, type Recipe } from '../../../game/modes/recipe';
import { PIECE_TYPES, type PieceType } from '../../../game/pieces/pieces';
import { shapeCells } from '../../../game/pieces/shapes';
import { getBlockDesign } from '../../../rendering/materials/blockDesigns';
import type { OwnMode } from '../../../settings/schema';
import { ChoiceRow, SegmentRow, SliderRow, ToggleRow } from '../../components/controls';
import { useClassic } from '../../menuStyle';
import { hoverFocus } from '../../navigation/hoverFocus';
import { AbilityGrid } from '../AbilityGrid';
import { ModSign } from '../Emblem';
import { WorldRow } from '../ModeSetup';

/** The pages of the mode maker. Each changes a part of the recipe; what no longer fits is put right by `cleanRecipe`. */
export interface PanelProps {
  readonly recipe: Recipe;
  readonly change: (part: Partial<Recipe>) => void;
}

/** A page of rows. In the classic menus it is one of the settings. */
function Rows(props: { children: ReactNode; testId: string }): ReactNode {
  return (
    <div className={useClassic() ? 'settings-rows' : 'maker-body setup-rows'} data-testid={props.testId}>
      {props.children}
    </div>
  );
}

const choices = <T extends string>(all: Readonly<Record<T, string>>): readonly { value: T; label: string }[] => (Object.entries(all) as [T, string][]).map(([value, label]) => ({ value, label }));

// ------------------------------------------------------------------ what happens

function ModTile(props: { info: ModInfo; strength: number | null; first: boolean; onLook: () => void; onPress: () => void }): ReactNode {
  const { info, strength } = props;
  const label = strength === null ? 'off' : (info.strengths[strength]?.label ?? 'on');
  return (
    <button
      type="button"
      className={`mod-tile${strength === null ? '' : ' is-on'}`}
      aria-pressed={strength !== null}
      aria-label={`${info.name}, ${label}. ${info.text}`}
      data-focusable
      data-autofocus={props.first ? '' : undefined}
      data-testid={`mod-${info.id}`}
      onFocus={props.onLook}
      onMouseEnter={hoverFocus}
      onClick={props.onPress}
    >
      <ModSign id={info.id} />
      <span className="mod-tile-name">{info.name}</span>
      {info.strengths.length > 1 ? (
        <span className="mode-pips">
          {info.strengths.map((s, i) => (
            <i key={s.label} className={strength !== null && i <= strength ? 'is-on' : ''} />
          ))}
        </span>
      ) : null}
    </button>
  );
}

/** Whether modifiers take turns, and whose left is left while the well is turned over: asked only where it matters. */
export function Turns({ recipe, change }: PanelProps): ReactNode {
  const turns = takingTurns(recipe).length;
  return (
    <>
      {turns > 1 ? (
        <SegmentRow
          label="At a time"
          description={recipe.atOnce > 0 ? 'They take turns.' : 'All of them, all the time.'}
          value={String(recipe.atOnce)}
          options={[{ value: '0', label: 'All' }, ...Array.from({ length: Math.min(5, turns - 1) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
          onChange={(v) => change({ atOnce: Number(v) })}
          testId="maker-atonce"
        />
      ) : null}
      {turnsKeys(recipe) ? (
        <SegmentRow
          label="Controls"
          description={recipe.controls === 'screen' ? 'Left is always left on the screen.' : 'The keys turn over with the well.'}
          value={recipe.controls}
          options={choices({ screen: 'Normal', board: 'Reversed' })}
          onChange={(controls) => change({ controls })}
          testId="maker-controls"
        />
      ) : null}
    </>
  );
}

/** Every modifier of the catalogue: a press puts it in, further ones make it stronger, the last takes it out. */
export function Happenings({ recipe, change }: PanelProps): ReactNode {
  const first = recipe.mods[0]?.id ?? MOD_CATALOG[0]?.id;
  const [shown, setShown] = useState<ModId | undefined>(first);
  const info = MOD_CATALOG.find((m) => m.id === shown);
  const strengthOf = (id: ModId): number | null => recipe.mods.find((m) => m.id === id)?.strength ?? null;
  const now = info ? strengthOf(info.id) : null;
  return (
    <>
      <div className="maker-body" data-testid="maker-mods">
        {MOD_GROUPS.map((g) => (
          <div key={g.id} className="mod-group" role="group" aria-label={g.name}>
            <h2>{g.name}</h2>
            {MOD_CATALOG.filter((m) => m.group === g.id).map((m) => (
              <ModTile key={m.id} info={m} strength={strengthOf(m.id)} first={m.id === first} onLook={() => setShown(m.id)} onPress={() => change({ mods: stepMod(recipe.mods, m.id) })} />
            ))}
          </div>
        ))}
        <Turns recipe={recipe} change={change} />
      </div>
      <p className="maker-note" data-testid="maker-note">
        {info ? (
          <>
            <strong>{info.name}.</strong> {info.text}{' '}
            {info.strengths.length > 1 ? (
              <span className="maker-strengths">
                {info.strengths.map((s, i) => (
                  <span key={s.label} className={i === now ? 'is-on' : ''}>
                    {s.label}
                  </span>
                ))}
              </span>
            ) : null}
          </>
        ) : null}
      </p>
    </>
  );
}

// ------------------------------------------------------------------ the well and the pieces

function Shape(props: { piece: PieceType }): ReactNode {
  const cells = shapeCells(props.piece, 0);
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const [left, top] = [Math.min(...xs), Math.max(...ys)];
  const [w, h] = [Math.max(...xs) - left + 1, top - Math.min(...ys) + 1];
  return (
    <svg viewBox={`0 0 ${w * 10} ${h * 10}`} style={{ width: `${w * 0.92}em`, height: `${h * 0.92}em` }} aria-hidden>
      {cells.map(({ x, y }) => (
        <rect key={`${x},${y}`} x={(x - left) * 10 + 0.6} y={(top - y) * 10 + 0.6} width={8.8} height={8.8} rx={1.7} />
      ))}
    </svg>
  );
}

/** Which of the seven pieces come: at least one. */
function PieceRow({ recipe, change }: PanelProps): ReactNode {
  const { pieces } = recipe;
  const press = (t: PieceType): void => {
    const next = pieces.includes(t) ? pieces.filter((x) => x !== t) : [...pieces, t];
    if (next.length > 0) change({ pieces: PIECE_TYPES.filter((x) => next.includes(x)) });
  };
  return (
    <div className="piece-row" role="group" aria-label="Pieces that come">
      <span className="segment-label">Pieces</span>
      <span className="piece-picks">
        {PIECE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`piece-pick${pieces.includes(t) ? ' is-in' : ''}`}
            aria-pressed={pieces.includes(t)}
            aria-label={`${t} piece`}
            data-focusable
            data-testid={`maker-piece-${t}`}
            onMouseEnter={hoverFocus}
            onClick={() => press(t)}
          >
            <Shape piece={t} />
          </button>
        ))}
      </span>
    </div>
  );
}

export function WellAndPieces({ recipe, change }: PanelProps): ReactNode {
  const width = widthLimits(recipe);
  const height = heightLimits(recipe);
  const twins = hasMod(recipe, 'doubleTrouble');
  return (
    <Rows testId="maker-well">
      {width.min < width.max ? <SliderRow label="Width" value={recipe.width} {...width} format={(v) => `${v} columns`} onChange={(v) => change({ width: v })} testId="maker-width" /> : null}
      <SliderRow label="Height" value={recipe.height} {...height} format={(v) => `${v} rows`} onChange={(v) => change({ height: v })} testId="maker-height" />
      <PieceRow recipe={recipe} change={change} />
      {recipe.pieces.length === PIECE_TYPES.length ? (
        <SegmentRow
          label="Order"
          description={recipe.order === 'fair' ? 'Each of the seven once, then all of them again.' : 'Anything may come, also three times in a row.'}
          value={recipe.order}
          options={choices({ fair: 'Fair', chance: 'By chance' })}
          onChange={(order) => change({ order })}
          testId="maker-order"
        />
      ) : null}
      {twins ? null : <ToggleRow label="Hold" description="Put a piece aside for later." value={recipe.hold} onChange={(hold) => change({ hold })} testId="maker-hold" />}
    </Rows>
  );
}

// ------------------------------------------------------------------ speed and goal

const GOAL_TEXT: Readonly<Record<Recipe['goal'], string>> = {
  none: 'It goes on until the well is full.',
  lines: 'Clear them all, with as many points as you can.',
  time: 'As many points as you can in the time.',
  clock: 'A clock runs down; every line gives a second back.',
};
const FALL_TEXT: Readonly<Record<Recipe['fall'], string>> = {
  level: 'Faster from level to level.',
  still: 'A piece stays where it is until you move it down.',
  instant: 'Every piece is on the stack at once; you slide it into place.',
};

export function SpeedAndGoal({ recipe, change }: PanelProps): ReactNode {
  const { goal, fall } = recipe;
  const clockOnly = hasMod(recipe, 'clockBlocks');
  return (
    <Rows testId="maker-speed">
      <SegmentRow
        label="It ends"
        description={clockOnly ? 'Clock blocks need a clock that runs down.' : GOAL_TEXT[goal]}
        value={goal}
        options={clockOnly ? choices({ clock: 'By the clock' }) : choices({ none: 'Never', lines: 'After lines', time: 'After minutes', clock: 'By the clock' })}
        onChange={(next) => change({ goal: next })}
        testId="maker-goal"
      />
      {goal === 'lines' ? <SliderRow label="Lines" value={recipe.lines} {...RECIPE_LIMITS.lines} onChange={(lines) => change({ lines })} testId="maker-lines" /> : null}
      {goal === 'time' ? <SliderRow label="Minutes" value={recipe.minutes} {...RECIPE_LIMITS.minutes} onChange={(minutes) => change({ minutes })} testId="maker-minutes" /> : null}
      {goal === 'clock' ? <SliderRow label="Seconds" value={recipe.seconds} {...RECIPE_LIMITS.seconds} onChange={(seconds) => change({ seconds })} testId="maker-seconds" /> : null}
      <SegmentRow
        label="A full well"
        value={recipe.safe ? 'safe' : 'over'}
        options={choices({ over: 'Ends the game', safe: 'Is emptied' })}
        onChange={(v) => change({ safe: v === 'safe' })}
        testId="maker-safe"
      />
      <SegmentRow label="Pieces fall" description={FALL_TEXT[fall]} value={fall} options={choices({ level: 'By level', still: 'Not at all', instant: 'At once' })} onChange={(next) => change({ fall: next })} testId="maker-fall" />
      {fall === 'level' ? <SliderRow label="First level" value={recipe.level} {...RECIPE_LIMITS.level} onChange={(level) => change({ level })} testId="maker-level" /> : null}
      {fall === 'still' ? null : (
        <SegmentRow
          label="Levels rise"
          value={recipe.rise}
          options={choices({ never: 'Never', slow: 'Slowly', normal: 'Normally', fast: 'Fast' })}
          onChange={(rise) => change({ rise })}
          testId="maker-rise"
        />
      )}
      <SegmentRow
        label="On the ground"
        description="How long a piece can still be moved there."
        value={recipe.settle}
        options={choices({ short: 'Short', normal: 'Normal', long: 'Long' })}
        onChange={(settle) => change({ settle })}
        testId="maker-settle"
      />
    </Rows>
  );
}

// ------------------------------------------------------------------ power-ups

export function PowerUps({ recipe, change }: PanelProps): ReactNode {
  const n = recipe.abilities.length;
  return (
    <div className="maker-body" data-testid="maker-power">
      <p className="cards-text">{n === 0 ? 'Choose up to three. Clears charge them.' : n === 3 ? 'Three go along. A fourth takes the place of the first.' : `${n === 1 ? 'One goes' : 'Two go'} along, and there is room for ${n === 1 ? 'two' : 'one'} more.`}</p>
      <AbilityGrid ids={recipe.abilities} least={0} label="Power-ups of this mode" onChange={(abilities) => change({ abilities })} />
    </div>
  );
}

// ------------------------------------------------------------------ the world and the look

const WORLD_BLOCKS = 'stage';

export function Looks({ own, mode }: { readonly own: OwnMode; readonly mode: ModeDefinition }): ReactNode {
  const designs = useBlockDesigns(own.blocks);
  const design = getBlockDesign(own.blocks);
  return (
    <Rows testId="maker-look">
      <WorldRow mode={mode} />
      <ChoiceRow
        label="Blocks"
        description={design?.description ?? 'The blocks this world comes with.'}
        value={own.blocks}
        options={[{ value: WORLD_BLOCKS, label: "The world's own" }, ...designs.map((d) => ({ value: d.id, label: d.name }))]}
        onChange={(blocks) => changeOwn(own.id, { blocks })}
        testId="maker-blocks"
      />
      <ToggleRow label="Piece colours" description={own.pieceColors ? 'Each piece has a colour of its own.' : 'All pieces are in the one colour of the world.'} value={own.pieceColors} onChange={(pieceColors) => changeOwn(own.id, { pieceColors })} testId="maker-colors" />
    </Rows>
  );
}
