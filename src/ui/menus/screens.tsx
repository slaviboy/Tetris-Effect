import { useEffect, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { goBack, navigate, useApp } from '../../app/stores';
import { useProgress } from '../../app/progressStore';
import { MODES, getMode, getVariant, highScoreKey, type ModeId } from '../../game/modes/modes';
import { getSettings, updateSection, useSettings } from '../../settings/store';
import type { HighScoreEntry } from '../../storage/repositories';
import { Button, ChoiceRow, MenuItem, MenuList } from '../components/controls';
import { formatDate, formatDuration, formatScore, formatTime, piecesPerSecond } from '../format';
import { useConfirmBackLabels } from '../hints';
import { ControlHints, MenuScreen } from './MenuScreen';
import { useNavScope } from '../navigation/useNavScope';
import { BRAND } from '../../config/branding';
import { useLatest } from '../useLatest';
import { getCampaign, getStage } from '../../stages/registry';
import { PracticeOptions } from './PracticeOptions';
import { StageArt, orderedStages } from './StageSelect';
import { useChosenWorld, usePicture } from './WorldBackdrop';
import { hoverFocus } from '../navigation/hoverFocus';
import { activeLevel } from '../../app/levels';
import { VRMenuItem } from '../vr/VRControls';

function useHints(extra: readonly { keys: string; label: string }[] = []): readonly { keys: string; label: string }[] {
  const { confirm, back } = useConfirmBackLabels();
  return [{ keys: confirm, label: 'Select' }, { keys: back, label: 'Back' }, ...extra];
}

// ----------------------------------------------------------------------------- boot

export function BootScreen(props: { onStart: () => void }): ReactNode {
  const ref = useNavScope<HTMLDivElement>({ autoFocus: true });
  const { confirm } = useConfirmBackLabels();
  const onStart = useLatest(props.onStart);
  usePicture(useChosenWorld());
  useEffect(
    () =>
      // Any key or controller button begins (Esc is not a user gesture for audio, so it is ignored).
      shell.input.onAnyInput((e) => {
        if (e.control !== 'Escape') onStart.current();
      }),
    [onStart],
  );
  return (
    <div className="boot-screen" data-nav-scope ref={ref} data-testid="boot-screen">
      <div className="boot-title-block">
        <h1 className="boot-title">{BRAND.title}</h1>
        <p className="boot-tagline">{BRAND.tagline}</p>
      </div>
      <button type="button" className="boot-start" data-focusable data-autofocus onClick={props.onStart} data-testid="boot-start">
        Press {confirm}, any key or click to begin
      </button>
      <p className="boot-note">Audio starts after your first input — browsers require it.</p>
    </div>
  );
}

// ----------------------------------------------------------------------------- main menu

export function MainMenu(): ReactNode {
  const hints = useHints();
  const lifetime = useProgress((s) => s.lifetime);
  return (
    <MenuScreen testId="main-menu" footer={<ControlHints hints={hints} />}>
      <h1 className="brand-mark">{BRAND.title}</h1>
      <MenuList>
        <MenuItem label="Voyage" description="A journey through the worlds, one after another, as the music carries you on." onSelect={() => navigate('voyage')} testId="menu-voyage" />
        <MenuItem label="Play" description="Choose a mode and a world to play in." onSelect={() => navigate('modes')} autoFocus testId="menu-play" />
        <VRMenuItem />
        <MenuItem label="Level creator" description="Make your own levels: any world, any music and any blocks." onSelect={() => navigate('creator')} testId="menu-creator" />
        <MenuItem label="Music Room" description="Listen to every world's music, add your own and choose what plays in free play." onSelect={() => navigate('musicRoom')} testId="menu-music" />
        <MenuItem label="High scores" description="Your best runs in every mode, with replays." onSelect={() => navigate('highscores')} testId="menu-highscores" />
        <MenuItem label="Settings" description="Controls, graphics, audio, camera and accessibility." onSelect={() => navigate('settings')} testId="menu-settings" />
        <MenuItem label="Credits" description="Who made what, and the licences of every asset." onSelect={() => navigate('credits')} testId="menu-credits" />
      </MenuList>
      {lifetime.games > 0 ? (
        <p className="menu-note">
          {lifetime.games} games, {formatScore(lifetime.lines)} lines and {formatDuration(lifetime.playTimeMs)} played so far
        </p>
      ) : null}
    </MenuScreen>
  );
}

// ----------------------------------------------------------------------------- modes

export function ModeSelectScreen(props: { onPick: (id: ModeId) => void }): ReactNode {
  const hints = useHints();
  const last = useSettings((s) => s.setup.lastMode);
  const modes = MODES.filter((m) => m.id !== 'voyage');
  return (
    <MenuScreen title="Play" onBack={() => goBack()} testId="mode-select" footer={<ControlHints hints={hints} />}>
      <MenuList>
        {modes.map((m) => (
          <MenuItem key={m.id} label={m.name} description={m.description} onSelect={() => props.onPick(m.id)} autoFocus={m.id === last} testId={`mode-${m.id}`} />
        ))}
      </MenuList>
    </MenuScreen>
  );
}

/** The chosen world as a card; opens world selection. */
function WorldRow(): ReactNode {
  const stageId = useSettings((s) => s.setup.stageId);
  const level = useSettings(activeLevel);
  const stages = orderedStages();
  if (stages.length === 0) return null;
  const info = getStage(level?.stageId ?? stageId) ?? stages[0];
  const m = info?.manifest;
  return (
    <>
      <button type="button" className="setup-world" data-focusable onClick={() => navigate('stages')} onMouseEnter={hoverFocus} data-testid="setup-world">
        <StageArt info={info} className="setup-world-art" />
        <span className="setup-world-text">
          <span className="setup-world-label">{level ? 'Your level' : 'World'}</span>
          <span className="setup-world-name">{level ? level.name : (m?.name ?? stageId)}</span>
          <span className="setup-world-desc">{level ? `In ${m?.name ?? level.stageId}. Change world` : 'Change world'}</span>
        </span>
      </button>
      {level ? (
        <Button onClick={() => updateSection('setup', { levelId: '' })} testId="setup-clear-level">
          Play {m?.name ?? 'the world'} as it is
        </Button>
      ) : null}
    </>
  );
}

export function LoadingScreen(): ReactNode {
  const loading = useApp((s) => s.loading);
  // The world being entered, until it is there.
  usePicture(loading ? getStage(loading.stageId) : null);
  return (
    <div className="loading-screen" data-testid="loading-screen" role="status">
      <p className="loading-kicker">Entering</p>
      <h1 className="loading-title">{loading?.label ?? ''}</h1>
      <div className="loading-bar" aria-hidden>
        <span style={{ width: `${Math.round((loading?.progress ?? 0) * 100)}%` }} />
      </div>
    </div>
  );
}

export function ModeSetupScreen(props: { modeId: ModeId; onStart: () => void }): ReactNode {
  const hints = useHints();
  const mode = getMode(props.modeId);
  const variants = useSettings((s) => s.setup.variants);
  const variantId = getVariant(mode, variants[mode.id] ?? mode.defaultVariant).id;
  const [best, setBest] = useState<HighScoreEntry | null>(null);
  useEffect(() => {
    void shell.highScores.top(highScoreKey(mode.id, variantId), mode.lowerIsBetter, 1).then((t) => setBest(t[0] ?? null));
  }, [mode, variantId]);
  const variant = getVariant(mode, variantId);
  return (
    <MenuScreen
      title={mode.name}
      subtitle={mode.tagline}
      onBack={() => goBack()}
      testId="mode-setup"
      footer={<ControlHints hints={hints} />}
    >
      <div className="setup-rows">
        {mode.stageSelectable ? <WorldRow /> : null}
        {mode.id === 'practice' ? <PracticeOptions /> : null}
        {mode.variants.length > 1 ? (
          <ChoiceRow
            label="Rules"
            description={variant.description}
            value={variantId}
            options={mode.variants.map((v) => ({ value: v.id, label: v.label }))}
            onChange={(v) => updateSection('setup', { variants: { ...getSettings().setup.variants, [mode.id]: v } })}
            testId="setup-variant"
          />
        ) : mode.id === 'practice' ? null : (
          <p className="setup-desc">{mode.description}</p>
        )}
        {best ? (
          <p className="setup-best">
            Best: <strong>{mode.metric === 'time' ? formatTime(best.timeMs) : formatScore(best.score)}</strong> on {formatDate(best.date)}
          </p>
        ) : mode.metric !== 'none' ? (
          <p className="setup-best">No record yet — this run sets it.</p>
        ) : null}
      </div>
      <div className="setup-actions">
        <Button tone="primary" onClick={props.onStart} autoFocus testId="setup-start">
          Start
        </Button>
      </div>
    </MenuScreen>
  );
}

// ----------------------------------------------------------------------------- results

export function ResultsScreen(): ReactNode {
  const r = useApp((s) => s.results);
  const hints = useHints();
  if (!r) return null;
  const mode = getMode(r.modeId);
  const variant = getVariant(mode, r.variantId);
  const headline =
    r.outcome === 'complete' ? (mode.metric === 'time' ? formatTime(r.timeMs) : formatScore(r.score)) : formatScore(r.score);
  const verdict =
    r.voyage
      ? r.outcome === 'complete'
        ? 'Voyage complete'
        : `The voyage ended in ${r.voyage.lastStage}`
      : r.outcome === 'complete'
      ? mode.id === 'sprint'
        ? `${variant.label} cleared`
        : mode.id === 'ultra'
          ? 'Time is up'
          : 'Goal reached'
      : 'The stack reached the top';
  const s = r.stats;
  return (
    <MenuScreen
      title={verdict}
      subtitle={r.voyage ? `Voyage from ${r.voyage.areaName}, ${variant.label}` : `${mode.name}, ${variant.label}`}
      onBack={() => shell.quitToMenu()}
      testId="results-screen"
      // The world stays as the game left it.
      picture={null}
      footer={<ControlHints hints={hints} />}
    >
      <div className="results-hero">
        <span className="results-number" data-testid="results-headline">{headline}</span>
        {r.isPersonalBest ? <span className="results-badge">New personal best</span> : r.rank ? <span className="results-badge quiet">Rank {r.rank} of 10</span> : null}
      </div>
      <dl className="results-stats">
        {r.voyage ? <div><dt>Worlds cleared</dt><dd data-testid="results-legs">{r.voyage.legsCleared} of {r.voyage.legs}</dd></div> : null}
        <div><dt>Score</dt><dd>{formatScore(r.score)}</dd></div>
        <div><dt>Time</dt><dd>{formatTime(r.timeMs)}</dd></div>
        <div><dt>Lines</dt><dd>{r.lines}</dd></div>
        <div><dt>Level</dt><dd>{r.level}</dd></div>
        <div><dt>Pieces</dt><dd>{s.pieces} ({piecesPerSecond(s.pieces, r.timeMs)}/s)</dd></div>
        <div><dt>Quads</dt><dd>{s.quads}</dd></div>
        <div><dt>T-spins</dt><dd>{s.tSpins + s.tSpinMinis}</dd></div>
        <div><dt>Best combo</dt><dd>{Math.max(0, s.maxCombo)}</dd></div>
        <div><dt>Back-to-back</dt><dd>{Math.max(0, s.maxBackToBack)}</dd></div>
        <div><dt>Perfect clears</dt><dd>{s.perfectClears}</dd></div>
      </dl>
      <MenuList className="results-actions">
        <MenuItem label="Play again" onSelect={() => shell.restart()} autoFocus testId="results-retry" />
        {r.replayId ? <MenuItem label="Watch replay" onSelect={() => void shell.watchReplay(r.replayId as string, r.stageId)} testId="results-replay" /> : null}
        <MenuItem label="Main menu" onSelect={() => shell.quitToMenu()} testId="results-menu" />
      </MenuList>
    </MenuScreen>
  );
}

// ----------------------------------------------------------------------------- high scores

export function HighScoresScreen(): ReactNode {
  const campaign = getCampaign('voyage').campaign;
  const ranked = MODES.flatMap((m) => {
    if (m.metric === 'none') return [];
    if (m.id === 'voyage') {
      // One table per start area and difficulty.
      return (campaign?.areas ?? []).flatMap((a) => m.variants.map((v) => ({ mode: m, variant: { ...v, id: `${v.id}@${a.id}`, label: `${a.name}, ${v.label}` } })));
    }
    return m.variants.map((v) => ({ mode: m, variant: v }));
  });
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; list: HighScoreEntry[] } | null>(null);
  const current = ranked[index] ?? ranked[0]!;
  const key = highScoreKey(current.mode.id, current.variant.id);
  const entries = loaded?.key === key ? loaded.list : null;
  const hints = useHints([{ keys: 'Q / E', label: 'Change table' }]);
  useEffect(() => {
    void shell.highScores.top(key, current.mode.lowerIsBetter).then((list) => setLoaded({ key, list }));
  }, [key, current.mode.lowerIsBetter]);
  const step = (d: number): void => setIndex((i) => (i + d + ranked.length) % ranked.length);
  return (
    <MenuScreen title="High scores" onBack={() => goBack()} onTab={step} wide testId="highscores-screen" footer={<ControlHints hints={hints} />}>
      <ChoiceRow
        label="Table"
        value={index}
        options={ranked.map((r, i) => ({ value: i, label: `${r.mode.name}: ${r.variant.label}` }))}
        onChange={setIndex}
        testId="highscores-table"
      />
      {entries === null ? (
        <p className="menu-note">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="menu-note">No runs recorded yet. Play {current.mode.name} to set the first one.</p>
      ) : (
        <ol className="score-table" data-testid="highscores-list">
          {entries.map((e, i) => (
            <li key={e.id}>
              <span className="rank">{i + 1}</span>
              <span className="primary">{current.mode.metric === 'time' ? formatTime(e.timeMs) : formatScore(e.score)}</span>
              <span className="secondary">{e.lines} lines, level {e.level}</span>
              <span className="secondary">{formatDate(e.date)}</span>
              {e.replayId ? (
                <Button onClick={() => void shell.watchReplay(e.replayId as string, e.stageId)}>Replay</Button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ol>
      )}
    </MenuScreen>
  );
}

// ----------------------------------------------------------------------------- credits

export function CreditsScreen(): ReactNode {
  const hints = useHints();
  return (
    <MenuScreen title="Credits" onBack={() => goBack()} testId="credits-screen" footer={<ControlHints hints={hints} />}>
      <div className="prose">
        <p>{BRAND.title} is a personal project. The music, sound effects, block designs, procedural worlds and code are original to this project.</p>
        <p>Real-world imagery: landscape panoramas and photoscanned rocks and trees from Poly Haven (CC0; by Andreas Mischok, Greg Zaal, Dario Barresi, James Ray Cock, Rico Cilliers and Jenelle van Heerden). Deep Cosmos: the Milky Way from &ldquo;The Milky Way panorama&rdquo;, ESO/S. Brunier (CC BY 4.0); the giant planet&rsquo;s surface from Cassini&rsquo;s maps of Jupiter, NASA/JPL/Space Science Institute.</p>
        <p>The Lost Kingdom: the stones, trees and plants of the place and its light worked out from Sketchfab models &ldquo;The mountain of K&rsquo;inich Yax K&rsquo;uk&rsquo; Mo&rsquo;&rdquo; by Alexandre Tokovinine (sketchfab.com/3d-models/the-mountain-of-kinich-yax-kuk-mo-3446538689b442d08558368b7f9fa745), &ldquo;El Arco @ Labná&rdquo; by joshua.albers (sketchfab.com/3d-models/el-arco-labna-fa6c1cfac6994ef89f86f81e65b59be0), &ldquo;El Castillo Carved Frieze - Xunantunich, Belize&rdquo; by gregory_lepere (sketchfab.com/3d-models/el-castillo-carved-frieze-xunantunich-belize-39dbfec2555e4adcbffeed928ffbe8f2), &ldquo;Stela A, Copan, Honduras&rdquo; by komatsu.ngas (sketchfab.com/3d-models/stela-a-copan-honduras-59939830243348caa73123a4ae0e5841), &ldquo;Copan Altar Q&rdquo; by rmark (sketchfab.com/3d-models/copan-altar-q-da26bdf035314c2eb02608948f84499f), &ldquo;Jungle Tree Roots&rdquo; by stuff scanner (sketchfab.com/3d-models/jungle-tree-roots-09e13d6ea140493a8ce7494c15d1d747), &ldquo;Jungle tree&rdquo; by stuff scanner (sketchfab.com/3d-models/jungle-tree-e6fac27a832f4eec8b8ca49f4da26fbc), &ldquo;Jungle Tree&rdquo; by gelmi.com.br (sketchfab.com/3d-models/jungle-tree-b760147faadf41eabb2bb6cb85274d8a), &ldquo;Hanging Plants Pack (LODs, game-ready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/hanging-plants-pack-lods-game-ready-4adf9301069143ba8a855a451dc5b476), &ldquo;Tropical Plants Pack M02P&rdquo; by MozzarellaARC (sketchfab.com/3d-models/tropical-plants-pack-m02p-2f093afb792742438f0f7ba7eaab90f0), &ldquo;Realistic HD Hong Kong orchid tree (40/40)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-hong-kong-orchid-tree-4040-160de59f02b946b0aa51f1c0f34ecbdd), &ldquo;Realistic HD Royal poinciana (16/40)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-royal-poinciana-1640-5046ae4088714df4b3b2f0c479a40d47), &ldquo;Realistic HD Royal palm (5/25)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-royal-palm-525-3573cfe8fc634f258bea88e3c9cd4f41), &ldquo;Realistic HD Bamboo palm (10/30)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-bamboo-palm-1030-3e4abcb771a04fca83074a47c2bb0346); the animals &ldquo;jaguar&rdquo; by Ear.Rodriguez (sketchfab.com/3d-models/jaguar-91c61c329d2a4668816f81f08dfcd492), &ldquo;Quetzal Animation &amp; Texture Test&rdquo; by Christian-Gomez (sketchfab.com/3d-models/quetzal-animation-texture-test-b55517c209d74762b371bc6ce0d1e56f), &ldquo;Belted Kingfisher - in Flight&rdquo; by osuecampus (sketchfab.com/3d-models/belted-kingfisher-in-flight-14286cc021d34a5798c9e46319717551), &ldquo;Borboleta Azul - Butterfly&rdquo; by Lancaster Modelagem 3D (sketchfab.com/3d-models/borboleta-azul-butterfly-ab9192b6bc8f49e3baed63e984c7073a) and &ldquo;Bat&rdquo; by ice9 (sketchfab.com/3d-models/bat-8719886cf8f645ca9d53d766976baf9c); all CC BY 4.0, changed as the licence allows. Rocks, ferns, leaves and ground surfaces from Poly Haven (CC0); the stars from the Bright Star Catalogue.</p>
        <p>The Last Frontier: Sketchfab models &ldquo;Horse&rdquo; by Henry S (sketchfab.com/3d-models/horse-a6f860e43e364619bccb174a1ac7d0c9), &ldquo;Western Cowboy (Rigged)&rdquo; by human being (sketchfab.com/3d-models/western-cowboy-rigged-160bf043b71c458984c81c717b7483c9), &ldquo;Gunslinger&rdquo; by archiebattley (sketchfab.com/3d-models/gunslinger-95336de7a15145238c151388ee84d22b), &ldquo;Conestoga Wagon&rdquo; by Ursei (sketchfab.com/3d-models/conestoga-wagon-2bfd8f4232054fd982b29e4df0f367d1) and &ldquo;US Mail Stagecoach&rdquo; by tony chopper (sketchfab.com/3d-models/us-mail-stagecoach-17d0e94cc0ef4691a0a088ccc33f9b19), all CC BY 4.0; the riders posed in the saddle, and everything converted to particles. The Goegap Road panorama (Greg Zaal and James Ray Cock), the ground, timber and metal textures and the shrub scan are from Poly Haven (CC0); the sign lettering uses Rye, Alfa Slab One and Old Standard TT (SIL OFL 1.1) and Ultra (Apache 2.0).</p>
        <p>Particle animals in Northern Lights, Moving Sands, The Abyss, Frozen Kingdom, Dead Acre, Alpine Horizon, Enchanted Wilderness and Tradewind Cove: Sketchfab models &ldquo;Realistic Animated Elk 3D Model&rdquo; by WildMesh 3D (sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7), &ldquo;Camel&rdquo; by eb78 (sketchfab.com/3d-models/camel-99af7daa5baf450ea7b809937937e6d5), &ldquo;Blue whale&rdquo; by dannzjs (sketchfab.com/3d-models/blue-whale-a7969d8046754fa1b90f989ef451df1c), &ldquo;Humpback Whale (Idle)&rdquo; by Connlan_Immure (sketchfab.com/3d-models/humpback-whale-idle-bd64878acb0844b2be796ee91855c69e), &ldquo;Model 53A - Flatback Sea Turtle&rdquo; by DigitalLife3D (sketchfab.com/3d-models/model-53a-flatback-sea-turtle-442372b7f02b4730882d41d959726156), &ldquo;Alpha wolf&rdquo; by PrinceAli (sketchfab.com/3d-models/alpha-wolf-eabfb1220f3d4c4c88f3216bcf3d3bd0), &ldquo;Zombie Walk Test&rdquo; by OSCAR CREATIVO (sketchfab.com/3d-models/zombie-walk-test-165fd9342c364216bfdd8c2f1102223c), &ldquo;.fuse female zombie 1&rdquo; by Leonardo Carvalho (sketchfab.com/3d-models/fuse-female-zombie-1-98415df5d3124381a46ccef5c2e02b71), &ldquo;animated EAGLE&rdquo; by Asim3d (sketchfab.com/3d-models/animated-eagle-8fb150270adb45aa9653e857f3fa351b) and &ldquo;Dolphin&rdquo; by Alex_Pfe (sketchfab.com/3d-models/dolphin-c24dc835a6aa4d3c827450513525cdb8), all CC BY 4.0 and converted to particles.</p>
        <p>Creatures and machines of the living worlds: Sketchfab models &ldquo;Animated Sperm Whale&rdquo; by Anees Animates (sketchfab.com/3d-models/animated-sperm-whale-3076676b30294c119ec2065c3bf3dc47), &ldquo;Manta_new&rdquo; by yaniu03 (sketchfab.com/3d-models/manta-new-a87dcc1af76a464892c60540979274b5), &ldquo;Female Great White Shark - Rigged, 9 Animations&rdquo; and &ldquo;Akhal-Teke Stallion &mdash; Rigged &amp; Animated 3D Model&rdquo; by Animal Animator (sketchfab.com/3d-models/female-great-white-shark-rigged-9-animations-9f61db4db17b4d14918d25c404af01fb, sketchfab.com/3d-models/akhal-teke-stallion-rigged-animated-3d-model-3d6e93ffd4154c308ee2e35cfde3bc42), &ldquo;Anglerfish&rdquo; by Abby_Holzworth1 (sketchfab.com/3d-models/anglerfish-5e2f4b2d2e1a4613a008b6caaf40d50c), &ldquo;Waltz of the sharks&rdquo; by Eques_inferno (sketchfab.com/3d-models/waltz-of-the-sharks-a2120785dd7e43b797301413ba109c37), &ldquo;Eagle stingray&rdquo;, &ldquo;Flamingosf&rdquo;, &ldquo;Jaguarsf&rdquo; and &ldquo;Gazella&rdquo; by kenchoo (sketchfab.com/3d-models/eagle-stingray-4d615971858940f38703a1f1ffb370be, sketchfab.com/3d-models/flamingosf-1e3177972173413c9533f59395bd4910, sketchfab.com/3d-models/jaguarsf-194775ef066e41cf8f4e6f69608f3310, sketchfab.com/3d-models/gazella-b2c70a0821ef4c6ca0c096e33bc97593), rebuilt and animated from &ldquo;Stingray&rdquo; by all of life, &ldquo;American_flamingo_obj&rdquo; and &ldquo;Jaguar&rdquo; by SAVIA_Colombia and &ldquo;Gazelle&rdquo; by hendrikReyneke, &ldquo;Seagull&rdquo; by Dayvable (sketchfab.com/3d-models/seagull-dc42ffc81c86480e9e7f7752fa134174), &ldquo;Quetzal Animation &amp; Texture Test&rdquo; by Christian-Gomez (sketchfab.com/3d-models/quetzal-animation-texture-test-b55517c209d74762b371bc6ce0d1e56f), &ldquo;Realistic Animated Bear 3D Model&rdquo;, &ldquo;Realistic Animated Doe 3D Model&rdquo; and &ldquo;Realistic Animated Donkey 3D Model&rdquo; by WildMesh 3D (sketchfab.com/3d-models/realistic-animated-bear-3d-model-bffc3c87d2d148ff8533e1cc8a11c9f1, sketchfab.com/3d-models/realistic-animated-doe-3d-model-b6172618aa304473a4cf7b9246c0a218, sketchfab.com/3d-models/realistic-animated-donkey-3d-model-2b4086035df94d9e88fd0f18d34b3872), &ldquo;Farm Cow Animated Dairy cattle&rdquo; by Rukh3D (sketchfab.com/3d-models/farm-cow-animated-dairy-cattle-0e780cb5ab6d457198ded7d4e191a03e), &ldquo;Whooping Crane &ndash; Flying Rigged Bird&rdquo; and &ldquo;Snowy Owl - Gliding 3D Bird Model&rdquo; by Pigcraft (sketchfab.com/3d-models/whooping-crane-flying-rigged-bird-c207f839b5ad4f8eb5605c166fe6d790, sketchfab.com/3d-models/snowy-owl-gliding-3d-bird-model-22ccf3e782484f968e4c1be1e78deffa), &ldquo;Bat&rdquo; by ice9 (credited as Dzimge in the download; sketchfab.com/3d-models/bat-8719886cf8f645ca9d53d766976baf9c) and &ldquo;Crow&rdquo; by Alexei Ostapenko (sketchfab.com/3d-models/crow-d5a9b0df4da3493688b63ce42c8a83e2), all CC BY 4.0; simplified and optimised for the game.</p>
        <p>Sundog Coast: Sketchfab models &ldquo;Walking Adelie Penguin&rdquo; and &ldquo;Walking Emperor Penguin Chick&rdquo; by heydotory (sketchfab.com/3d-models/walking-adelie-penguin-09178de5f7634a7d904716bd14ac1be0, sketchfab.com/3d-models/walking-emperor-penguin-chick-8985393a97944658bbf5dbc50856194a), &ldquo;Aniamted Seal&rdquo; by igor-lir (sketchfab.com/3d-models/aniamted-seal-28d9c15e455b4bbca3843ca1a3629b76), &ldquo;Flying Seagull&rdquo; by The lighthouse keeper (sketchfab.com/3d-models/flying-seagull-07dde3ea7d9048588d3c4edfd37ac20d), &ldquo;Svalbard Ausfonna Glacier Wall&rdquo; by Sircher (sketchfab.com/3d-models/svalbard-ausfonna-glacier-wall-5e85cea18e0d453d878ce089da4b0a92), &ldquo;Ice Glacier&rdquo; by Svenja (sketchfab.com/3d-models/ice-glacier-933b3c2ee51c48bb958d06655d1ff8bd) and &ldquo;Ice Castles NY &mdash; Ice Formations&rdquo; by Katie Alois (sketchfab.com/3d-models/ice-castles-ny-ice-formations-293eff95dafc409f8d203374e0ff45be), &ldquo;Walking Adelie Penguin&rdquo; and &ldquo;Aniamted Seal&rdquo; and &ldquo;Walking Emperor Penguin Chick&rdquo; and &ldquo;Svalbard Ausfonna Glacier Wall&rdquo; and &ldquo;Ice Glacier&rdquo; and &ldquo;Ice Castles NY &mdash; Ice Formations&rdquo; CC BY 4.0, &ldquo;Flying Seagull&rdquo; CC BY-SA 4.0; the animals drawn in dots, the gull painted white as a snow petrel, single pieces cut out of the ice scans and the iceberg group.</p>
        <p>Monsoon Terraces: Sketchfab models &ldquo;water buffalo&rdquo; by noguyin (sketchfab.com/3d-models/water-buffalo-5a4c3796ea7e46ed8df88c60bddde1db), &ldquo;Ibis Anim_ Textured&rdquo; by ben.mazza (sketchfab.com/3d-models/ibis-anim--textured-ea7fbc7a164045f6a47031f9677bc596), &ldquo;stork&rdquo; by chernyi.r (sketchfab.com/3d-models/stork-224ec84e92424611a1ba9178b663be0b), &ldquo;Stilt house in DenHung (CanTho - VietNam)&rdquo; by Wang Sh D (sketchfab.com/3d-models/stilt-house-in-denhung-cantho-vietnam-73b917a1b8564feaad1583dfe263c40b), &ldquo;Coconut Palm&rdquo; by evolveduk (sketchfab.com/3d-models/coconut-palm-26e787f2ff2e4c0fb004c3b0210805a3) and &ldquo;Bamboo&rdquo; by arthur (sketchfab.com/3d-models/bamboo-b2e6f889630e4ab593376a151836a3e1), all CC BY 4.0; the animals drawn in dots, the buffalo given a skeleton, a walk and rests, the stork painted white and flown without its bundle, the two palms parted, panes set into the windows of the house.</p>
        <p>Ink and Water: Sketchfab models &ldquo;Koi Fish&rdquo; by SDPM Esare (sketchfab.com/3d-models/koi-fish-3e1b80c3653f43349252aab3b4fb1d86), &ldquo;Viet Boat&rdquo; by jojo_kyduyen (sketchfab.com/3d-models/viet-boat-0c84f61608354ea6bf5606b4490aa057), &ldquo;Pine bonsai tree&rdquo; by lannoo.niels (sketchfab.com/3d-models/pine-bonsai-tree-526fa2b9bc344bfdb663d0a16e308b8a), &ldquo;Zentsuji Gojyunotou(Five Storied Pagoda )&rdquo; by Akihiko Tarutani (sketchfab.com/3d-models/zentsuji-gojyunotoufive-storied-pagoda-a56954aeb62f43d1a323ffb8c373cece), &ldquo;Bamboo&rdquo; by 1-3D.com (sketchfab.com/3d-models/bamboo-420d5be345904567a51466259c9476a2) and &ldquo;Chinese Dragon&rdquo; by youmeowmeow (sketchfab.com/3d-models/chinese-dragon-fa05f2a6596041938152a84a956212e0), CC BY 4.0 but for &ldquo;Bamboo&rdquo; (CC BY-SA 4.0); all painted in the world’s own ink: the koi and the dragon laid out straight and drawn in dots, the dragon’s body shortened, the pine without its pot, the pagoda’s tiles fused for its distance and its parts coloured by us, three canes taken out of the bamboo.</p>
        <p>Valley of Giants: Sketchfab models &ldquo;Animated Argentinosaurus (Free)&rdquo; by Anees Animates (sketchfab.com/3d-models/animated-argentinosaurus-free-e5f130a58bb04eb18520bc25f9f01576), CC BY 4.0; &ldquo;Triceratops&rdquo; by martinmor (sketchfab.com/3d-models/triceratops-cc4445c4efe1409fbdafc8dd539c6e1b), CC BY 4.0; &ldquo;Maiasaura With Rig&rdquo; by Dino Dan (sketchfab.com/3d-models/maiasaura-with-rig-3da9f211ae304bd0afd1d15a290eabbd), CC BY 4.0; &ldquo;Animated Sauropelta (Free)&rdquo; by Anees Animates (sketchfab.com/3d-models/animated-sauropelta-free-c6373f12f3954facb8d5fe48055c9161), CC BY 4.0; &ldquo;Tyrannosaurus rex &ndash; Animated&rdquo; by Animal Animator (sketchfab.com/3d-models/tyrannosaurus-rex-animated-3f39bdd3b5ee4e9494700c6addf51c23), CC BY 4.0; &ldquo;Male Pteranodon - Natural Locomotion Rig&rdquo; by Animal Animator (sketchfab.com/3d-models/male-pteranodon-natural-locomotion-rig-cfc9ae11a807447dbcaece3753ded59f), CC BY 4.0; &ldquo;Tropical Plants Pack M02P&rdquo; by MozzarellaARC (sketchfab.com/3d-models/tropical-plants-pack-m02p-2f093afb792742438f0f7ba7eaab90f0), CC BY 4.0; &ldquo;fern grass 02&rdquo; by POLYSCAN (sketchfab.com/3d-models/fern-grass-02-93d1f6a261e24b8394d0ea41cf985ef9), CC BY 4.0.</p>
        <p>Echo Hollow: Sketchfab models &ldquo;Crystal Cluster (Free)&rdquo; by chrismartin1337 (sketchfab.com/3d-models/crystal-cluster-free-06d912aa58774a498ac95c90d5a2b614), CC BY 4.0; &ldquo;Victorian Row Boat&rdquo; by Ashley Aslett (sketchfab.com/3d-models/victorian-row-boat-3e9093b6f0ce474da4d8cfea7e01f420), CC BY 4.0; &ldquo;Rainbow Trout - Redband&rdquo; by eb78 (sketchfab.com/3d-models/rainbow-trout-redband-442ab10476d0486e8eb689941bc4ad6e), CC BY 4.0; &ldquo;Stalagmite&rdquo; by korsakovnikita (sketchfab.com/3d-models/stalagmite-d2be479c72384a4fa2abab61bc9a71ce), CC BY 4.0; &ldquo;Limonite dripstone&rdquo; by Virtual Museums of Małopolska (sketchfab.com/3d-models/limonite-dripstone-d41f797b9bed4347ae976324a75e532f), CC0; &ldquo;Bat&rdquo; by ice9 (sketchfab.com/3d-models/bat-8719886cf8f645ca9d53d766976baf9c), CC BY 4.0.</p>
        <p>Blackwater: Sketchfab model &ldquo;CC0 マイワシ 🐟 Sardine, Sardinops melanostictus&rdquo; by ffish.asia / floraZia.com (sketchfab.com/3d-models/cc0-sardine-sardinops-melanostictus-c62e1491ce5144358bacb09b9b539177), CC0.</p>
        <p>The Abyss: Sketchfab model &ldquo;CC0 サンゴイワシ 🐟, Neoscopelus microchir&rdquo; by ffish.asia / floraZia.com (sketchfab.com/3d-models/cc0-neoscopelus-microchir-3060eb2ab3724241aa0974c4f0860f2a), CC0.</p>
        <p>Night Train: Sketchfab models &ldquo;BR 01 german steam locomotive&rdquo; by Tom Zimmermann (sketchfab.com/3d-models/br-01-german-steam-locomotive-cdf7e415aa75441897c0b5dfb384302f), CC BY 4.0; &ldquo;Snow Pine Tree and Bush Pack LOWPOLY&rdquo; by sixonetwo (sketchfab.com/3d-models/snow-pine-tree-and-bush-pack-lowpoly-7afc4ca23dd84adea90dc0ba8506c500), CC BY 4.0; &ldquo;Karelian Orthodox Chapel&rdquo; by andrea.notarstefano (sketchfab.com/3d-models/karelian-orthodox-chapel-0dbc0ad6c0e5447cb817711f2167f76f), CC BY 4.0; &ldquo;Train Station - Nieborowice, Poland&rdquo; by Balaclava3DStudio (sketchfab.com/3d-models/train-station-nieborowice-poland-a8c64b5719564007838493cf12960f31), CC BY 4.0; &ldquo;Phare de Ouistreham LOWPOLY&rdquo; by Vlasov Daniil (sketchfab.com/3d-models/phare-de-ouistreham-lowpoly-f4c4bc0bdfe14e35bc08e6221a35802e), CC BY 4.0; &ldquo;Passenger Car(Rail)&rdquo; by Lyskilde (sketchfab.com/3d-models/passenger-carrail-1ec9ef29c1604487a2f498df7e744c88), CC BY 4.0; &ldquo;Railway Carriage&rdquo; by Wallenstain (sketchfab.com/3d-models/railway-carriage-327a137b219d4a0b917a31f8aced79b5), CC BY 4.0; &ldquo;Utility Pole - 2048px²&rdquo; by Mark Peters (sketchfab.com/3d-models/utility-pole-2048px2-dbb782fcb99b4b4395ffc44b0bca7e92), CC BY 4.0; &ldquo;Early 1900s Railroad Oil Lamps&rdquo; by Mad_Lobster_Workshop (sketchfab.com/3d-models/early-1900s-railroad-oil-lamps-62f6c24afc4d438fa0742fe0294bee87), CC BY 4.0; &ldquo;Old wooden hut (gameready,LODs + parts)&rdquo; by LOLIPOP (sketchfab.com/3d-models/old-wooden-hut-gamereadylods-parts-2be5e8063ebb43b7a1271f5896001597), CC BY 4.0; &ldquo;Traditional Russian Cabin (Izba)&rdquo; by Mad_Lobster_Workshop (sketchfab.com/3d-models/traditional-russian-cabin-izba-63f35b42bf3f4b2cb8b15262d5d3b991), CC BY 4.0; &ldquo;Fishing Boat&rdquo; by masterjack20 (sketchfab.com/3d-models/fishing-boat-649c006b72e748bf84e7cda011faaff2), CC BY 4.0; &ldquo;Realistic fir trees pack (LODS, gameready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/realistic-fir-trees-pack-lods-gameready-f58e8b6d733e4b0586e5b7db847b89e7), CC BY 4.0; &ldquo;Spruce tree&rdquo; by Georgeous (sketchfab.com/3d-models/spruce-tree-7a5db417827244d98827459bce0cc944), CC BY 4.0; &ldquo;Larch tree&rdquo; by Georgeous (sketchfab.com/3d-models/larch-tree-d027dae8c92544d79b946edcea98deca), CC BY 4.0.</p>
        <p>Coral Shallows: Sketchfab models &ldquo;Rainbow Haven Reef - coral&rdquo;, &ldquo;Aurora Reef - coral&rdquo;, &ldquo;Lazulight - coral&rdquo; and &ldquo;Whispering Crown - coral&rdquo; by Brian Trepanier (sketchfab.com/CMBC), &ldquo;Fan Coral Med&rdquo; by Valery.Li (sketchfab.com/3d-models/fan-coral-med-f438cf7717284f9ea70b8fbff89dc836) and &ldquo;Animated Swimming Tropical Fish School Loop&rdquo; by LasquetiSpice (sketchfab.com/3d-models/animated-swimming-tropical-fish-school-loop-62ccf83b35c744d7b5ffb7be80d4ea99), all CC BY 4.0, simplified and optimised; &ldquo;CC0 マイワシ 🐟 Sardine, Sardinops melanostictus&rdquo; by ffish.asia / floraZia.com (sketchfab.com/3d-models/cc0-sardine-sardinops-melanostictus-c62e1491ce5144358bacb09b9b539177), CC0.</p>
        <p>Wall of Sand: Sketchfab models &ldquo;DC3 Plane Wreckage On Iceland (4)&rdquo; by AndrasKis (sketchfab.com/3d-models/dc3-plane-wreckage-on-iceland-4-e1f7e4a106f349f88a0a9cfe1c1712d9), CC BY 4.0; &ldquo;Realistic HD Date palm (16/78)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-date-palm-1678-2f34e3f54bef40eb8d94ca6507c2f822), CC BY 4.0; &ldquo;Realistic HD Date palm (21/78)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-date-palm-2178-6371a8ec5738434cae1644b330d5798d), CC BY 4.0.</p>
        <p>Alpine Horizon: the land from elevation data courtesy of the U.S. Geological Survey (3D Elevation Program), public domain; Sketchfab models &ldquo;Shore Rocks River Basalt PBR Scan&rdquo; by Pers Scans (sketchfab.com/3d-models/shore-rocks-river-basalt-pbr-scan-77585c1bdcd14d8790af67ccf80e50dc), CC BY 4.0; &ldquo;Spruce tree&rdquo; by Georgeous (sketchfab.com/3d-models/spruce-tree-7a5db417827244d98827459bce0cc944), CC BY 4.0; &ldquo;Grass pack (lowpoly, game-ready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/grass-pack-lowpoly-game-ready-422f42f618d342c6958b02613dc57403), CC BY 4.0; &ldquo;Realistic fir trees pack (LODS, gameready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/realistic-fir-trees-pack-lods-gameready-f58e8b6d733e4b0586e5b7db847b89e7), CC BY 4.0.</p>
        <p>Frozen Kingdom: the land from elevation data courtesy of the U.S. Geological Survey (3D Elevation Program), public domain; ice and snow surfaces by ambientCG, CC0; Sketchfab models &ldquo;Recherchebreen calving front&rdquo; by Erik Schytt Mannerfelt (sketchfab.com/3d-models/recherchebreen-calving-front-9c7307056c22440691803ab6a9e0ff80), CC BY 4.0; &ldquo;Recent iceberg in Magdalenefjorden, Svalbard&rdquo; by Erik Schytt Mannerfelt (sketchfab.com/3d-models/recent-iceberg-in-magdalenefjorden-svalbard-2cd12687125b40debad99cb25174b332), CC BY 4.0; &ldquo;Polar Bear&rdquo; by cedes (sketchfab.com/3d-models/polar-bear-401e5a7e5ad04f498cbfe1b7054d83ec), CC BY-SA 4.0.</p>
        <p>Ancient Garden: Sketchfab models &ldquo;Taki-Sakura,Famous sakura tree(Japan)&rdquo; by Fujihiko Matsumoto (sketchfab.com/3d-models/taki-sakurafamous-sakura-treejapan-16c01cf07d344c79bde4ac1c003001f4), CC BY 4.0; &ldquo;Stone Lantern from Ichigaya Kameoka Hachiman&rdquo; by Reynir Virtual (sketchfab.com/3d-models/stone-lantern-from-ichigaya-kameoka-hachiman-42cf428c58b344b288680ae7efdb2274), CC BY 4.0; &ldquo;Zentsuji Gojyunotou(Five Storied Pagoda )&rdquo; by Akihiko Tarutani, &ldquo;stork&rdquo; by chernyi.r, &ldquo;fern grass 02&rdquo; by POLYSCAN and &ldquo;Grass pack (lowpoly, game-ready)&rdquo; by LOLIPOP, CC BY 4.0, their links above; &ldquo;CC0 ヨウコウ？ Youko Sakura, Prunus ”Yoko”&rdquo; by ffish.asia / floraZia.com (sketchfab.com/3d-models/cc0-youko-sakura-prunus-yoko-428f55efa9734c0b8524430bb7e4c114), CC0, for the blossom; the stones from Poly Haven and the moss from ambientCG, CC0. The cherry was scanned in winter and blossoms by our doing.</p>
        <p>Christmas Eve: the land from elevation data courtesy of the U.S. Geological Survey (3D Elevation Program), public domain; the moon from the CGI Moon Kit of NASA&rsquo;s Scientific Visualization Studio; the snow&rsquo;s surface by ambientCG, CC0; Sketchfab models &ldquo;Winter Cottage&rdquo; by CEDET-CIIRC-CVUT (sketchfab.com/3d-models/winter-cottage-8869f2de566047a4aa1189ce1be56bd8), CC BY 4.0; &ldquo;Realistic HD Norway spruce (2/43)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-norway-spruce-243-522f917e745a4cfc89ba12e2d7c88d76), CC BY 4.0; &ldquo;Christmas Sleigh&rdquo; and &ldquo;Christmas Bauble&rdquo; by Phil Gornall (sketchfab.com/3d-models/christmas-sleigh-52df21b7acba42b5b9ba97d2f228210a, sketchfab.com/3d-models/christmas-bauble-d7cccc81d91c41a5aa86be9a2d88ec20), CC BY 4.0; &ldquo;Santa Claus&rdquo; by andrettia (sketchfab.com/3d-models/santa-claus-83daad8419594199969362c5a5199235), CC BY 4.0; &ldquo;Christmas Star&rdquo; by Criistinaa (sketchfab.com/3d-models/christmas-star-de23837809ab4afa92e73bc3244100d4), CC BY 4.0; &ldquo;Realistic Animated Elk 3D Model&rdquo; by WildMesh 3D, &ldquo;Realistic fir trees pack (LODS, gameready)&rdquo; by LOLIPOP and &ldquo;Spruce tree&rdquo; by Georgeous, CC BY 4.0, their links above. Its music sets three old carols anew: &ldquo;Jingle Bells&rdquo; (James Lord Pierpont, 1857), &ldquo;God Rest You Merry, Gentlemen&rdquo; (English, traditional) and &ldquo;Silent Night&rdquo; (Franz Xaver Gruber, 1818).</p>
        <p>Ember Foundry: Sketchfab models &ldquo;Barn Interior and Exterior&rdquo; by Beer Knight (sketchfab.com/3d-models/barn-interior-and-exterior-c2d7164e11544537b68a46e1afd1e9bf), CC BY 4.0; &ldquo;Heavy Duty Steam Hammer&rdquo;, &ldquo;Wood Gas Furnace (V&auml;llugn)&rdquo; and &ldquo;Iron Smelt Transfer Cart&rdquo; by Skebobruks museum (sketchfab.com/3d-models/heavy-duty-steam-hammer-826ae4cfad1f4db3a9d0eafc5c034dd1, sketchfab.com/3d-models/wood-gas-furnace-vallugn-28239e956b5c430c8069d851df86ee18, sketchfab.com/3d-models/iron-smelt-transfer-cart-78683c34ef394476a5d7cd4c79e4aae0), CC BY 4.0; surfaces by Poly Haven, CC0.</p>
        <p>Ember Core: the volcano is Sketchfab model &ldquo;Geldingadalir eruption 20.03.2021 - 07:30 UTC&rdquo; by N&aacute;tt&uacute;rufr&aelig;&eth;istofnun, the Icelandic Institute of Natural History (sketchfab.com/3d-models/geldingadalir-eruption-20032021-0730-utc-ec07c4c86cdd433e95277061d6f38150), CC BY 4.0, data by &Aacute;sta Rut Hjartard&oacute;ttir, model by Nils Gies; the land round it from ArcticDEM, courtesy of the Polar Geospatial Center (NSF-OPP awards 1043681, 1559691, 1542736, 1810976 and 2129685), and IslandsDEM by the National Land Survey of Iceland, both CC BY 4.0; surfaces by Poly Haven and ambientCG, CC0.</p>
        <p>The Veil: the dead trees are Sketchfab models &ldquo;Realistic HD Northern red oak&rdquo; (130/138, 128/138 and 127/138) and &ldquo;Realistic HD Black poplar&rdquo; (65/105, 94/105 and 103/105) by PlantCatalog (sketchfab.com/3d-models/realistic-hd-northern-red-oak-130138-d3423847cd3a4c50a538140e94b119ce, sketchfab.com/3d-models/realistic-hd-northern-red-oak-128138-286556fc0fea4d6e94d65e8e82385963, sketchfab.com/3d-models/realistic-hd-northern-red-oak-127138-ee8ae23ae8f242ec837f6094542b86d3, sketchfab.com/3d-models/realistic-hd-black-poplar-65105-3bab3a855b4846f7b6248c6641d63c63, sketchfab.com/3d-models/realistic-hd-black-poplar-94105-2efd9b92d38a4d06954b9bb1e27ad720, sketchfab.com/3d-models/realistic-hd-black-poplar-103105-3af42ffb38504b03b884402b6a78098f), CC BY 4.0; the giant is &ldquo;Realistic Animated Elk 3D Model&rdquo; by WildMesh 3D, CC BY 4.0, its link above; the moon from the CGI Moon Kit of NASA&rsquo;s Scientific Visualization Studio.</p>
        <p>The Web: Sketchfab models &ldquo;CC0 ナガコガネグモ ♀ Orb-weaver Spider&rdquo; (sketchfab.com/3d-models/cc0-orb-weaver-spider-d05e362c140247ce8a766d55d7b2846c), &ldquo;CC0 ノアザミ Japanese Thistle, Cirsium japonicum&rdquo; (sketchfab.com/3d-models/cc0-japanese-thistle-cirsium-japonicum-c08288875ebe4d339421f02f70f0c58f), &ldquo;CC0 キツネアザミ Kitsune Thistle, Hemisteptia lyrata&rdquo; (sketchfab.com/3d-models/cc0-kitsune-thistle-hemisteptia-lyrata-c666d60498944b48a5cfff026f19244a), &ldquo;CC0 アキノエノコログサ Giant Foxtail, Setaria faberi&rdquo; (sketchfab.com/3d-models/cc0-giant-foxtail-setaria-faberi-32cb8755d8604d2bb78670c6e8654541), &ldquo;CC0 キンエノコロ Yellow Foxtail, Setaria pumila&rdquo; (sketchfab.com/3d-models/cc0-yellow-foxtail-setaria-pumila-eabfb3f6997b46018a5666ea98604162), &ldquo;CC0 ヒメコバンソウ Lesser Quaking-grass, Briza minor&rdquo; (sketchfab.com/3d-models/cc0-lesser-quaking-grass-briza-minor-c6b6129b93324ffdb027a6a9e5a62d74) and &ldquo;CC0 ススキ Chinese Silver Grass, M. sinensis&rdquo; (sketchfab.com/3d-models/cc0-chinese-silver-grass-m-sinensis-99f88f1b9a6b4313bc2380addee29791), all by ffish.asia / floraZia.com, CC0. The spider learned to walk by our doing.</p>
        <p>Dark Storm: the ship is &ldquo;Ship Pinnace&rdquo; (polyhaven.com/a/ship_pinnace) by James Ray Cock, Rico Cilliers, Nicolò Zubbini and Yann Kervran, Poly Haven, CC0. Her name board is left blank.</p>
        <p>Enchanted Wilderness: Sketchfab models &ldquo;Large oak tree with parasitic fungi&rdquo;, &ldquo;Mossy tree&rdquo; and &ldquo;Mossy tree with ground&rdquo; by ZiemniaQ (sketchfab.com/3d-models/large-oak-tree-with-parasitic-fungi-1a475a11690d4bf5aa1af1850c628fff, sketchfab.com/3d-models/mossy-tree-86198ed9753a4db880111f9c1f26b6db, sketchfab.com/3d-models/mossy-tree-with-ground-ed1676d3895346379f7dc37b18072f5c), CC BY 4.0; &ldquo;Realistic HD Male fern (13/50)&rdquo;, &ldquo;Realistic HD Northern red oak branch (2/3)&rdquo;, &ldquo;Realistic HD Red oak leaf litter (29/36)&rdquo; and &ldquo;Realistic HD Northern red oak&rdquo; (82/138, 83/138, 94/138 and 99/138) by PlantCatalog (sketchfab.com/3d-models/realistic-hd-male-fern-1350-b17b44e11499491e8bbea0bd87ca00fa, sketchfab.com/3d-models/realistic-hd-northern-red-oak-branch-23-9e2aeeb8d0894eb19c46ba6619099d09, sketchfab.com/3d-models/realistic-hd-red-oak-leaf-litter-2936-948bf81a32cd435d8c132282f36a85da, sketchfab.com/3d-models/realistic-hd-northern-red-oak-82138-eae0bb3a98e341398e0fd88d78f551e5, sketchfab.com/3d-models/realistic-hd-northern-red-oak-83138-ee723a5fd62442efb56e3c97f4079d85, sketchfab.com/3d-models/realistic-hd-northern-red-oak-94138-5a61bc20e3a64e348c4bbc25f3dc73ce, sketchfab.com/3d-models/realistic-hd-northern-red-oak-99138-5d5bb454bf3e47eebeacc8c26954cdf8), CC BY 4.0; &ldquo;Fly Agaric (Amanita muscaria) Mushroom | UK&rdquo; by Arb Innovators (sketchfab.com/3d-models/fly-agaric-amanita-muscaria-mushroom-uk-9ca8f239deb940f6aee3355e33bb594f), CC BY 4.0; &ldquo;Fly agaric - photogrammetry scan&rdquo; by luke_gibbs (sketchfab.com/3d-models/fly-agaric-photogrammetry-scan-46a74e2eddb64b0ea5283c09c8704178), CC BY 4.0; &ldquo;Barn owl&rdquo; by Virtual Museums of Małopolska (sketchfab.com/3d-models/barn-owl-0e65de5934db4f0eae02835ba7227dcc), CC0; the mushrooms that glow are &ldquo;CC0 ツキヨタケ Moonlight Mushroom, O. japonicus&rdquo; by ffish.asia / floraZia.com (sketchfab.com/3d-models/cc0-moonlight-mushroom-o-japonicus-32b824d9e5a7470aafe3a1f47994da8c, sketchfab.com/3d-models/cc0-moonlight-mushroom-o-japonicus-c5ea95b7b7b840bd9926acad5fc4d186), CC0; the deer and the bear are models by WildMesh 3D, CC BY 4.0, their links above; the ground by Poly Haven and ambientCG, CC0.</p>
        <p>Morning on Mars: the canyon from terrain models of the U.S. Geological Survey (Laura and others, 2023, doi.org/10.5066/P9JKVWR3), CC0, and from the HRSC and MOLA Blended Digital Elevation Model (Fergason, Hare and Laura, 2018; MOLA: NASA/JPL/GSFC; HRSC: ESA/DLR/FU Berlin), CC BY-SA 3.0 IGO; the ground from Sketchfab models by Mastcam-Z, the camera team of NASA&rsquo;s rover Perseverance: &ldquo;M2020 ZCAM -- Rocky Top, Sol 526&rdquo; (sketchfab.com/3d-models/m2020-zcam-rocky-top-sol-526-4977e91c2ae948a18636365047679a1a), &ldquo;M2020 ZCAM -- Rio Chiquito Site, Sol 1337&rdquo; (sketchfab.com/3d-models/m2020-zcam-rio-chiquito-site-sol-1337-23ec4b6a176545cb8f41fd973dcac3f9), &ldquo;M2020 ZCAM -- Caille, Brac, and Cheiron, sol 239&rdquo; (sketchfab.com/3d-models/m2020-zcam-caille-brac-and-cheiron-sol-239-4163c55044a34d9aa63407adf4b3a240), &ldquo;M2020 ZCAM -- Caille Village Martra, sol 205&rdquo; (sketchfab.com/3d-models/m2020-zcam-caille-village-martra-sol-205-46280442d34043988469aa7434e62abb), &ldquo;M2020 ZCAM -- Seitah Toe-Dip, sol 200-300&rdquo; (sketchfab.com/3d-models/m2020-zcam-seitah-toe-dip-sol-200-300-174e3f2cb9244cc4b11f46762d18d09e), CC BY 4.0; the rover Perseverance and the helicopter Ingenuity from NASA&rsquo;s own models, courtesy NASA/JPL-Caltech, their logos left out: NASA has no part in this game. &ldquo;Five Steps in the Dust&rdquo; is built on the rhythm and three notes of &ldquo;Mars&rdquo; by Gustav Holst (1914).</p>
        <p>Eternal City: Sketchfab models &ldquo;Rome River Side&rdquo; by Shahriar Shahrabi (sketchfab.com/3d-models/rome-river-side-8521d86dcd9043eba0b518ccab430d0f), &ldquo;Quadrireme&rdquo; by Kroko.blend (jaromir.ternavskiy) (sketchfab.com/3d-models/quadrireme-2bb1af64f1384bcda66f8626d7121b76), &ldquo;Medieval Multi-Story Arch Bridge&rdquo; by Sereib (sketchfab.com/3d-models/medieval-multi-story-arch-bridge-42befed15e8343488b3f3f127a6c9a5d), &ldquo;Umbrella Pine&rdquo; by rhcreations (sketchfab.com/3d-models/umbrella-pine-0de584cdb07a408c8e411d892cb2c9a7) and &ldquo;Cypress tree&rdquo; by ElectroNick (sketchfab.com/3d-models/cypress-tree-249d8cb553a8469e9d645713f8e96ed1), CC BY 4.0; the hills beyond the river from TINITALY 1.1, a map of the heights of Italy by S. Tarquini, I. Isola, M. Favalli, A. Battistini and G. Dotta, INGV (doi.org/10.13127/tinitaly/1.1), CC BY 4.0; the Milky Way from Deep Star Maps 2020 by NASA&rsquo;s Scientific Visualization Studio, the single stars from the Bright Star Catalogue of D. Hoffleit and W. H. Warren Jr. &ldquo;While You Live, Shine&rdquo; is the song from the gravestone of Seikilos, first or second century.</p>
        <p>Ozymandias: Sketchfab models &ldquo;Pyramid of Menkaure, Giza pyramid complex, Egypt&rdquo; by PolarNick239 (sketchfab.com/3d-models/pyramid-of-menkaure-giza-pyramid-complex-egypt-b03835b1723c4395a50d0a8c54861c6b), &ldquo;The Sphinx&rdquo; by Vitbak (sketchfab.com/3d-models/the-sphinx-81599b1dcdd54eb48503b61a1174b6c6), &ldquo;Canis aureus — Golden Jackal, Rigged&rdquo; by PortMatt (sketchfab.com/3d-models/canis-aureus-golden-jackal-rigged-e3348b394f5a405283971c8870434574) and &ldquo;American Kestrel - in Flight&rdquo; by osuecampus (Oregon State University) (sketchfab.com/3d-models/american-kestrel-in-flight-befbb2c422fc4b92aecae8c5114967e9), CC BY 4.0, and &ldquo;Ramesses II&rdquo; by danielpett (sketchfab.com/3d-models/ramesses-ii-3c428e07649b4d3b8cc64409f44f3e0f), CC0; the ripples of the sand from &ldquo;Ground 055 S&rdquo; by ambientCG (ambientcg.com/view?id=Ground055S), CC0; the Milky Way from Deep Star Maps 2020 by NASA&rsquo;s Scientific Visualization Studio, the single stars from the Bright Star Catalogue of D. Hoffleit and W. H. Warren Jr. The level tells Percy Bysshe Shelley&rsquo;s sonnet of 1818 backwards.</p>
        <p>Dawn Patrol: the mountains from elevation data courtesy of the U.S. Geological Survey (3D Elevation Program), public domain; Sketchfab models &ldquo;The Getaway BALLOON2&rdquo; by KevinAz61 (sketchfab.com/3d-models/the-getaway-balloon2-fb4d408d1d7f49019ffa0d9681493603) and &ldquo;Realistic HD Black poplar&rdquo; (10/105, 25/105, 40/105, 55/105 and 90/105) by PlantCatalog (sketchfab.com/3d-models/realistic-hd-black-poplar-10105-29d5f5a8dc174ac288b0d6808dc90431, sketchfab.com/3d-models/realistic-hd-black-poplar-25105-a927d7f2dd6a41fa855e93dcfd6fdb96, sketchfab.com/3d-models/realistic-hd-black-poplar-40105-9e5dfbb9f96a471f95c21c816a974b24, sketchfab.com/3d-models/realistic-hd-black-poplar-55105-79fc8a20869d486c97bcee83aca1f1de and sketchfab.com/3d-models/realistic-hd-black-poplar-90105-634ed7a39d0e47179f060d41dcc2ea30), CC BY 4.0. One of its tracks sets the song &ldquo;Up in a Balloon&rdquo; by G. W. Hunt (1868).</p>
        <p>Open Arms: the statue &ldquo;Cristo Redentor (Rio de Janeiro)&rdquo; by Miguel Pynto (archive.org/details/thingiverse-714853), GNU General Public License 2; the city from the open maps &ldquo;Mosaico 2024&rdquo;, &ldquo;Modelo Digital de Terreno&rdquo;, &ldquo;Edificações (2013)&rdquo;, &ldquo;Logradouros&rdquo; and &ldquo;Cobertura Vegetal e Uso da Terra 2018&rdquo; (data.rio) of the Instituto Pereira Passos and the Secretaria do Meio Ambiente e Clima, Prefeitura da Cidade do Rio de Janeiro, CC BY 4.0; the coast beyond it produced using Copernicus WorldDEM-30 &copy; DLR e.V. 2010-2014 and &copy; Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA, all rights reserved; Sketchfab models &ldquo;Realistic HD Hong Kong orchid tree (40/40)&rdquo;, &ldquo;Realistic HD Common fig tree (2/30)&rdquo;, &ldquo;Realistic HD Frangipani tree (45/50)&rdquo;, &ldquo;Realistic HD Lemon tree (1/30)&rdquo;, &ldquo;Realistic HD Bamboo palm (10/30)&rdquo;, &ldquo;Realistic HD Royal palm (5/25)&rdquo; and &ldquo;Realistic HD Royal poinciana (16/40)&rdquo; by PlantCatalog (sketchfab.com/3d-models/realistic-hd-hong-kong-orchid-tree-4040-160de59f02b946b0aa51f1c0f34ecbdd, sketchfab.com/3d-models/realistic-hd-common-fig-tree-230-e2e2c85754b1424cab4133d2ed155353, sketchfab.com/3d-models/realistic-hd-frangipani-tree-4550-eea2985deb204421a2122e6c6512ffe9, sketchfab.com/3d-models/realistic-hd-lemon-tree-130-f7802d77b707411fb2843b3f604b16fe, sketchfab.com/3d-models/realistic-hd-bamboo-palm-1030-3e4abcb771a04fca83074a47c2bb0346, sketchfab.com/3d-models/realistic-hd-royal-palm-525-3573cfe8fc634f258bea88e3c9cd4f41 and sketchfab.com/3d-models/realistic-hd-royal-poinciana-1640-5046ae4088714df4b3b2f0c479a40d47), CC BY 4.0; street lamp, wall and paving from Poly Haven, CC0; the stars from the Bright Star Catalogue. One of its tracks sets &ldquo;Ó Abre Alas&rdquo; by Chiquinha Gonzaga (1899), another &ldquo;Odeon&rdquo; by Ernesto Nazareth (1909).</p>
        <p>Ten Thousand Li: the Great Wall from the scans &ldquo;14th century Great Wall&rdquo; and &ldquo;Great Wall survey&rdquo; by DroneScan China (sketchfab.com/3d-models/14th-century-great-wall-405928f2624742d18408896d26fc0d28 and sketchfab.com/3d-models/great-wall-survey-eb94be2c56a14f009e6f0f2533c996d7), CC BY 4.0; the mountains produced using Copernicus WorldDEM-30 &copy; DLR e.V. 2010-2014 and &copy; Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA, all rights reserved; the line of the Wall &copy; OpenStreetMap contributors (openstreetmap.org/copyright), Open Database License; Sketchfab models &ldquo;Realistic HD Northern red oak&rdquo; (36/138, 38/138, 82/138, 83/138, 94/138, 96/138, 97/138, 99/138 and 111/138), &ldquo;Realistic HD Rosemary willow&rdquo; (47/99, 63/99 and 84/99) and &ldquo;Realistic HD Chinese fringe flower (6/10)&rdquo; by PlantCatalog (sketchfab.com/PlantCatalog), &ldquo;Realistic Pine Tree Low Poly (kind of)&rdquo; by OGmarkypoo (sketchfab.com/3d-models/realistic-pine-tree-low-poly-kind-of-b0ea9ddf772e42e2b48a72de6400309d), &ldquo;Medieval brazier&rdquo; by dzubei777 (sketchfab.com/3d-models/medieval-brazier-22357284793a44e7848c241f5e5816f3), &ldquo;Mountain pine&rdquo; by SCADL &amp; Co (sketchfab.com/3d-models/mountain-pine-7432e1741b6941298cd739746b99571b) and &ldquo;Grass pack (lowpoly, game-ready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/grass-pack-lowpoly-game-ready-422f42f618d342c6958b02613dc57403), CC BY 4.0; rock, soil and boulders from Poly Haven and leaves from ambientCG, CC0; the moon from NASA&rsquo;s Scientific Visualization Studio; the stars from the Bright Star Catalogue. One of its tracks sets the folk song &ldquo;Meng Jiangnü&rdquo;.</p>
        <p>Crane Castle: Sketchfab models &ldquo;National Historic Site: Tsuruga Castle(japan)&rdquo; by Fujihiko Matsumoto (sketchfab.com/3d-models/national-historic-site-tsuruga-castlejapan-4caff309930b40159e8824cc9723d3bc), its film from the air provided by the city of Aizu-Wakamatsu, &ldquo;Armadura Samurai Do-maru, BMVB&rdquo; by Giravolt (sketchfab.com/3d-models/armadura-samurai-do-maru-bmvb-b35366f45556412d98b70276e03853af), the armour in the V&iacute;ctor Balaguer Library &amp; Museum, &ldquo;NINJA - RAW SCAN&rdquo; by Colin Greenall (sketchfab.com/3d-models/ninja-raw-scan-2ef1ac9a3fd843ccbee5fb60c0a8f0d0), &ldquo;Cherry Blossom Trees&rdquo; by Jagobo (sketchfab.com/3d-models/cherry-blossom-trees-f69be55d2e4f4f73b568ebb185bd8496), &ldquo;Mountain pine&rdquo; by SCADL &amp; Co (sketchfab.com/3d-models/mountain-pine-7432e1741b6941298cd739746b99571b), &ldquo;Grass pack (lowpoly, game-ready)&rdquo; by LOLIPOP (sketchfab.com/3d-models/grass-pack-lowpoly-game-ready-422f42f618d342c6958b02613dc57403) and &ldquo;Medieval brazier&rdquo; by dzubei777 (sketchfab.com/3d-models/medieval-brazier-22357284793a44e7848c241f5e5816f3), CC BY 4.0. The data used in this project was obtained from mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217: the ninja run and leap by it. The hills produced using Copernicus WorldDEM-30 &copy; DLR e.V. 2010-2014 and &copy; Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA, all rights reserved; turf, earth and rock from Poly Haven, CC0; the moon from NASA&rsquo;s Scientific Visualization Studio; the stars from the Bright Star Catalogue. One of its tracks sets &ldquo;Kōjō no Tsuki&rdquo; by Rentarō Taki (1901).</p>
        <p>Built with three.js (MIT), React (MIT), Zustand (MIT), Zod (MIT) and idb (ISC). Interface type is Unbounded and Atkinson Hyperlegible Next, both under the SIL Open Font License 1.1.</p>
        <p>The complete asset and licence record lives in ASSET_LICENSES.md in the project folder.</p>
      </div>
      <MenuList>
        <MenuItem label="Back" onSelect={() => goBack()} autoFocus />
      </MenuList>
    </MenuScreen>
  );
}
