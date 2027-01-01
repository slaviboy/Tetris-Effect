import type { ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { activeLevel } from '../../app/levels';
import { chooseWorld, homeOf } from '../../app/modeWorlds';
import { goBack, navigate } from '../../app/stores';
import { changeVariant, cleanVariantId, getChoices, getMode, getVariant, usesPower, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { updateSection, useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import { Button, SegmentRow } from '../components/controls';
import { useConfirmBackLabels } from '../hints';
import { toneOf } from '../menus/cards';
import { KeyCap } from '../menus/MenuScreen';
import { PracticeOptions } from '../menus/PracticeOptions';
import { orderedStages, StageArt } from '../menus/StageSelect';
import { usePicture } from '../menus/WorldBackdrop';
import { hoverFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { Emblem } from './Emblem';
import { ModeFacts, useBests } from './Facts';
import { LoadoutPicker } from './LoadoutPicker';
import { ModeShow } from './ModeShow';

/** The world the mode is played in, as a card that opens the chooser. */
export function WorldRow(props: { mode: ModeDefinition }): ReactNode {
  const { mode } = props;
  useSettings((s) => s.setup);
  const active = useSettings(activeLevel);
  const stageId = shell.worldFor(mode);
  const level = active?.stageId === stageId ? active : null;
  const world = getStage(stageId);
  const name = world?.manifest?.name ?? stageId;
  const home = homeOf(mode);
  const homeName = home && home !== stageId ? getStage(home)?.manifest?.name : undefined;
  const take = (world: string): void => {
    chooseWorld(mode, world);
    shell.browse(world || shell.menuStageId(), true);
  };
  // Hexagons and triangles are not in every world: with a single one there is nothing to choose, and the card only says where it is played.
  const only = orderedStages(mode).length === 1;
  const where = level ? `In ${name}. ` : '';
  const card = (
    <>
      <StageArt info={world} className="setup-world-art" />
      <span className="setup-world-text">
        <span className="setup-world-label">{level ? 'Your level' : 'World'}</span>
        <span className="setup-world-name">{level ? level.name : name}</span>
        <span className="setup-world-desc">{only ? `${where}The only world with ${mode.name.toLowerCase()} so far` : `${where}Change world`}</span>
      </span>
    </>
  );
  return (
    <div className="setup-world-row">
      {only ? (
        <div className="setup-world is-only" data-testid="setup-world-only">
          {card}
        </div>
      ) : (
        <button type="button" className="setup-world" data-focusable onClick={() => navigate('stages')} onMouseEnter={hoverFocus} data-testid="setup-world">
          {card}
        </button>
      )}
      {level ? (
        <Button onClick={() => updateSection('setup', { levelId: '' })} testId="setup-clear-level">
          Play {name} as it is
        </Button>
      ) : mode.id === 'custom' && home ? (
        <Button onClick={() => take('')} testId="setup-home-world">
          Same world as in Marathon
        </Button>
      ) : homeName && home ? (
        <Button onClick={() => take(home)} testId="setup-home-world">
          Back to {homeName}
        </Button>
      ) : null}
    </div>
  );
}

/** Everything that can be set before a game, beside the mode playing itself with these settings. */
export function ModeSetup(props: { modeId: ModeId; onStart: () => void }): ReactNode {
  const mode = getMode(props.modeId);
  const setup = useSettings((s) => s.setup);
  const variantId = cleanVariantId(mode, setup.variants[mode.id]);
  const variant = getVariant(mode, variantId);
  const choices = getChoices(mode, variantId);
  const world = getStage(shell.worldFor(mode));
  const bests = useBests();
  const { confirm, back } = useConfirmBackLabels();
  const leave = (): void => goBack();
  const ref = useNavScope<HTMLDivElement>({ onBack: leave });
  usePicture(world);
  const set = (change: Parameters<typeof changeVariant>[2]): void =>
    updateSection('setup', { variants: { ...setup.variants, [mode.id]: changeVariant(mode, variantId, change) } });

  return (
    <div className="cards-screen setup-screen" data-nav-scope ref={ref} data-testid="mode-setup" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <section className="setup-panel">
        <div className="setup-about">
          <header className="setup-head">
            <Emblem mode={mode} />
            <h1 className="cards-name">{mode.name}</h1>
            <p className="setup-tagline">{mode.tagline}</p>
          </header>
          <p className="cards-text">{mode.description}</p>
          <ModeFacts mode={mode} variantId={variantId} bests={bests} />
        </div>
        <div className="setup-choices">
          <div className="setup-rows">
            {mode.id === 'practice' ? <PracticeOptions /> : null}
            {mode.variants.length > 1 ? (
              <SegmentRow
                label="Rules"
                description={variant.description}
                value={variant.id}
                options={mode.variants.map((v) => ({ value: v.id, label: v.label }))}
                onChange={(v) => set({ variant: v })}
                testId="setup-variant"
              />
            ) : null}
            {mode.options.map((o) => (
              <SegmentRow
                key={o.id}
                label={o.label}
                description={o.hint}
                value={choices.get(o)?.id ?? o.standard}
                options={o.choices.map((c) => ({ value: c.id, label: c.label }))}
                onChange={(choice) => set({ option: o.id, choice })}
                testId={`setup-${o.id}`}
              />
            ))}
            {usesPower(mode.id, variantId) ? <LoadoutPicker /> : null}
            {mode.stageSelectable ? <WorldRow mode={mode} /> : null}
          </div>
          {mode.tips.length > 0 ? (
            <ul className="setup-tips">
              {mode.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
      <div className="cards-actions setup-actions">
        <button type="button" className="cards-button is-main" data-focusable data-autofocus data-testid="setup-start" onMouseEnter={hoverFocus} onClick={props.onStart}>
          <KeyCap label={confirm} />
          Start
        </button>
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="setup-back" onMouseEnter={hoverFocus} onClick={leave}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
      <div className="mode-stage">
        <ModeShow modeId={mode.id} variantId={variantId} />
      </div>
    </div>
  );
}
