# Game modes: how they are built and how to add one

There are 43 modes, and players can make their own. All of them run in one engine. This guide says where everything is,
what to do for a new mode, a new modifier or a new power-up, and what must not change any more.
What was asked for and decided is in [PLAN.md](PLAN.md).

## 1. The idea

A **mode** is a line of data: words, a world, settings, and rules (`RuleConfig`). A **modifier** is a small module that
changes the rules while a game runs: it lets bombs fall, turns the well over, pushes rows up. Most new modes are a list of
modifiers with their numbers. Modifiers do not know about each other, so any set of them can be put together, and that
is also how players build modes in *My modes*.

Three things hold for all of it:

- **Rules are whole cells.** Jelly, sliding, quakes and turning are rules on the grid. What wobbles or turns smoothly is
  only the picture, drawn from the engine's events. The picture never changes what is where.
- **All chance comes from the seed.** A modifier draws from `m.rng`, never from `Math.random()` or a clock. The same
  seed, rules and keys give the same game, which replays, daily challenges and undo rely on.
- **A mode without modifiers is the old game.** `rules.mods` is absent then, and the engine runs the same code as before.
  `src/game/modes/golden.test.ts` holds the first modes to games recorded before any of this existed. Never change it.

## 2. Where things are

| What | Where |
|---|---|
| The list of modes, variant ids, score tables | `src/game/modes/modes.ts`; the entries in `classicModes.ts` and `specialModes.ts` |
| Hexagons and Triangles (section 9) | the modes in `src/game/modes/shapeModes.ts`, their cells and pieces in `src/game/grid/` |
| Settings of a mode (length, speed, power-ups, controls) | `src/game/modes/options.ts` |
| Modifiers: their numbers, their words, their code | `src/game/mods/config.ts`, `catalog.ts`, `modifiers/*.ts` |
| What runs them, and the switches they turn | `src/game/mods/runtime.ts`, `modifier.ts` (`ModFlags`, `ModStatus`) |
| Power-ups | `src/game/mods/abilities.ts`, words in `catalog.ts` |
| Tasks ("Clear 12 cyan blocks"), puzzles | `src/game/mods/objectives.ts`, `puzzles.ts` |
| Modes made of a recipe: the player's own, the daily and the random challenge | `src/game/modes/recipe.ts`, `made.ts`, `deal.ts`; `src/app/ownModes.ts`, `challenges.ts` |
| Which world and which blocks a mode is played with | `src/app/modeWorlds.ts` |
| Drawing: size and turning of the well, signs in blocks, darkness, jelly, explosions | `src/rendering/board/` |
| Sounds | `src/audio/modeSounds.ts` |
| Beside the well: tasks, gauges, chances, power-ups, warnings | `src/ui/hud/ModHud.tsx`; words in `src/game/mods/words.ts`, call-outs in `src/app/feedback.ts` |
| The classic menus, which a player begins with: plain lists and rows | `src/ui/classic/`, `src/ui/styles/classic.css`; which mode stands where: `src/ui/modes/sections.ts` |
| The new menus (Settings, Interface, Menu style): cards, small signs and moving previews | `src/ui/modes/`, `src/ui/preview/` |
| Points, levels, achievements, extras, goals of the day | `src/progress/` |

## 3. Adding a mode

1. **Give it an id** in `MODE_IDS` (`src/game/modes/types.ts`). It is saved with every score, so it stays for ever.
2. **Describe it** in `src/game/modes/specialModes.ts`:

   ```ts
   mode('chaos', {
     id: 'landslide',
     name: 'Landslide',
     tagline: 'The stack does not stay where it is',
     description: 'Two or three sentences: what happens, what to do about it, when it is over.',
     difficulty: 4,                    // 1 (anyone) to 5 (experts)
     minutes: [3, 8],                  // a quick player and an unhurried one
     stage: 'alpine-horizon',          // the world it is at home in; players can pick another
     variants: [
       { id: 'standard', label: 'Landslide', description: 'Every fifteen seconds.', rules: with_([{ id: 'quake' }, { id: 'unstable' }]) },
     ],
     options: [length(), speed('calm'), power('off')],
     tips: ['A flat stack slides less.'],
   }),
   ```

   A number that a modifier leaves out is the one in `MOD_DEFAULTS`. The mode needs a way to end: a goal, a clock,
   chances, or a stack that reaches the top.
3. **Draw its sign** in `src/ui/modes/emblems.ts`: rows of letters, one for each block.
4. **Give it an achievement** in `src/progress/achievements.ts`.
5. **Run the tests.** They tell what is missing: `npx vitest run src/game src/ui src/progress`. If the preview does not
   come to the point of the mode within half a minute, name its moment and a seed in `src/ui/preview/scripts.ts`.
6. **Look at it in motion.** The first line films the well in a world, played by the built-in player, in about ten
   seconds (the head of the script lists what else it can do). The second plays the mode in the real game, from the menu
   to its result, and leaves a picture with everything around the well in `test-results/modes/`.

   ```sh
   node scripts/view-world.ts alpine-horizon film --mode landslide --frames 12 --step 0.3
   npx playwright test e2e/every-mode.spec.ts -g "Landslide"
   ```

Nothing else: its place in both styles of menus, the preview, the settings, the score tables, the replays, the statistics and the mode of the day
come by themselves.

A setting that changes the rules is a *variant* (what the mode is about) or an *option* (length, speed). Both are part of
the id of the score table: `runny+length.short+power.on`. So do not rename the ids of choices, and do not change the
rules behind an id once it has been played. Give the new rules a new id.

## 4. Adding a modifier

1. **Its numbers**: a line in `ModParams` and one in `MOD_DEFAULTS` (`config.ts`).
2. **Its code**: a function that returns a `Modifier` in one of the files in `modifiers/`, and its name in `registry.ts`.
   One that only turns a switch the engine or the drawing knows goes into `simple.ts`.

   ```ts
   export function bombs(m: ModRuntime, spec: ModSpec): Modifier {
     const { everyPieces } = paramsOf('bombs', spec);
     let left = everyPieces;
     return {
       id: 'bombs',
       dress: (piece) => { /* a piece is about to appear: give it a mark */ },
       state: () => [left],   // everything it remembers, for the hash of the state
     };
   }
   ```

   The moments it can act in are the hooks of `Modifier` (`modifier.ts`): `dress`, `placed`, `cleared`, `more`,
   `missed`, `settled`, `toppedOut`, `tick`, `begin`, `end`. It changes the game only through `m`, the runtime.
   `end` has to put back what `begin` changed: Mystery switches modifiers on and off all the time.
3. **Its words and strengths** in `catalog.ts`: then players can build with it, and the menus can name it. `not` names
   modifiers it cannot be put together with. To let Mystery surprise with it, add it to `SURPRISES` in `modifiers/mystery.ts`.
4. **What the player sees of it.** A counter goes into `status()` as a gauge, with its words in `words.ts`; with `warnMs`
   it is also announced over the well. Something new to draw needs a switch in `ModFlags` that `BoardView` and the
   preview's `WellPainter` read. A block that is special carries one of the marks of `MARK`; there is room for eight more.
5. **A test** in `mods.test.ts` that says what it does. `fuzz.test.ts` picks it up by itself: random keys, the bot, and
   any three modifiers together, always with a replay that has to end in the same state.

Warn before anything that happens to the whole well, long enough to do something about it. A modifier that takes
something away (sight, room, time) should give points for it.

## 5. What must not change

- **The deal of challenges** (`deal.ts`). A day and a code always bring the same challenge; score tables and shared codes
  go by them. `deal.test.ts` compares with recorded ones. New modifiers get a new deal beside this one.
- **The order of `GAME_ACTIONS`**: replays store positions in it.
- **Ids** of modes, variants, options, modifiers and achievements that were in a version somebody played.
- **`golden.test.ts`** and its recorded games.

A replay holds the keys of a game, not its pictures. If a modifier does something else from now on, earlier replays of
it play differently from there. That is no reason not to repair one, but a reason not to change one for nothing.

## 6. Left and right in a well that is turned

When the well is mirrored or stands on its head, *left* is the left of the screen, unless the mode's *Controls* are set
to reversed. `mods.mapAction` does that for every device before the engine moves anything. Input code never has to know.

## 7. Power-ups

Clears fill a bar of energy (100, 30 to begin with); using an ability takes some of it and starts its own cooldown.
Three of the nine go along. To add one: its price, cooldown and time in `ABILITIES` (`abilities.ts`), what it does in
`use()` there or in its `flags`, its words in `ABILITY_INFO`, its drawing in `src/ui/components/AbilityIcon.tsx`, and a sound in
`src/audio/modeSounds.ts` if the usual one does not fit. A game with power-ups has a score table of its own (`+power.on`), so records stay fair.

## 8. Points and achievements

`src/progress/tally.ts` counts what happened in a game, from its events. Everything else is read from those counts: the
points (`record.ts`), the achievements (a number and the value that has to be reached), the goals of the day. An
achievement therefore needs no code during a game, and one that is added later is earned at once by whoever has already
done it. Worlds, modes and block designs that a game needs are never locked; only the extras in `extras.ts` are earned,
and *Settings → Interface* opens those as well.

## 9. Blocks that are not squares

*Hexagons* and *Triangles* are the plain rules with other cells. `RuleConfig.grid` names them; a mode without it has
squares and runs the same code as before.

**Every world has them.** The shape comes from the mode, the design and the colours from the world, so a world needs
nothing in its files. They began in Frozen Kingdom alone, for the owner to try, and went into all the others when they had
approved them. What a world does over the board by itself, its clear effect, must not count on ten cells in a row: it asks
`ctx.cols`, and measures from the middle of the well with `ctx.cellToWorld`. `worldClears.test.ts` plays the effect of every
world in every kind of well. Look at a new world once in both shapes:

```sh
node scripts/view-world.ts <world> night day --mode hexagons
node scripts/view-world.ts <world> night day --mode triangles
```

**How the cells lie** (`src/game/grid/lattice.ts`). Both shapes share one lattice whose columns are upright, so pieces fall
straight down. A row goes across all columns in a zigzag. Hexagons lie flat side up, one in each column of a row, every
other column half a cell higher. Triangles stand on their side edges, ▷ and ◁, one in each column of a row: `<><><><>`. In the
next column and in the next row they point the other way, and a row is half a triangle above the one below it.

**Every line of triangles clears on its own, and the well folds over then.** On the first day a row was twice as high, two of
what looks like a line, and the owner asked for the single one. What stood above a cleared line comes down by half a triangle
and keeps its shape. That fits only if the zigzag of the floor lies the other way from then on, and so it does:

- `Board.fold` says which way: 0 at first, and the other one after every odd number of lines. Whoever asks where a cell is,
  or which way it points, has to name it (`middleOf`, `pointsRight`, `besideOf`, `outlineOf` in `lattice.ts`). In the
  picture `cellToWorld` and `isTurned` do that by themselves (`src/rendering/board/well.ts`).
- Rows that were left open below the cleared one stay where they are, and their triangles turn round.
- Both ways are different states: the fold is part of the state hash, of undo and of a snapshot.
- `BoardView` shows it as the lines come down: the floor and the lines of the well lie flat for a moment and go over to the
  other side, and blocks that turn round do so about the upright line in the middle of their column.

**What is different is asked from the grid** (`grid.ts`): the cells of a piece, what has to be free below it and beside it,
where it may end up when it turns. Everything else (clears, points, hold, levels) does not know which cells it is about. Five
things to keep in mind:

- A piece turns by 60°, so `Rotation` goes up to 5. `grid.turns` says how many turns there are.
- The cells of a piece of hexagons depend on its column, since every other one stands half a row higher. Never keep them for
  another `x`.
- A piece of triangles falls by two rows at a time (`grid.fall`): the row between them has room for it only the other way
  round. So it stands on the floor where that slopes like its lower end, and leaves a gap of one triangle elsewhere.
- On the way to the side a piece takes the step along the row if that is free, and the one round the corner if not. A
  triangle that falls or moves passes through others: `below` and `aside` name those as well.
- Modifiers were written for squares. None is put together with the new cells, and the workshop does not offer them.

**Pieces** are in `latticePieces.ts`, one for each of the seven letters, because colours, queue and hold go by those: three
or four hexagons, or one to six triangles. Four rows can clear at once with hexagons, five or six with triangles; more than
four count as a QUAD.

**Triangles has two sets of pieces**, its two "Rules" (`RuleConfig.pieceSet`). *Long pieces* (`long`) are three to six
triangles, some of them bent. The owner found them very hard: they come in lying across the zigzag of the floor, and a piece
that looks as if it fits often leaves a gap. *Short pieces* (`short`, what a new player gets) put that right:

- Only straight strips of one to five triangles, dealt from a bag of their own in which the strip of three comes twice
  (`SHORT_BAG`). They come in upright, over one column, so all that counts is how the ground slopes there: a triangle that
  points left sits on a slope that falls to the right, and the other way round.
- Half a turn in one go puts the other end down, over the same column (`halfTurn` in `grid.ts`). Every mode with such cells
  has it, whatever the setting says; on a touch screen it is a tap with two fingers, or a button.
- The outline of the landing place is filled where the piece leaves no gap below it (`fitsGround`), for both sets.

Both have a well of 8 columns and 28 rows, which is as large on the screen as one of squares, and a line takes about as many
pieces as with squares. Pieces fall at two thirds of the usual speed (`gravity.percent`), because they fall by a whole
triangle at a time, and lie a little longer before they lock (`lockDelayMs`).

**Hard drops go through blocks in both modes from the start**, as the owner asked: into a gap that the piece fits, where its
ghost stands as well. It is a setting with three values (with hexagons and triangles, in all modes, off; `dropsThrough` in
`src/settings/store.ts`), not a rule of the modes, and it can be changed in the middle of a game.

A study with simulated players chose the pieces and the size. One who sees only a few of the places a piece could go to has
lost every game with the long pieces after 68 pieces and 20 lines, and every game with squares after 42 pieces and 4 lines.
With the short ones that player lost no game within 300 pieces and cleared 113 lines in that time; when a row was twice as
high, 95 of 100 games were lost, after 41 lines.

**Never change a set that was played:** replays hold only which keys were pressed, so its pieces, their turning points and
where they move to when they turn have to stay. A better set is a new one, with a new variant. The games of the first day
(variants `standard` and `strips`: never use these ids again) cannot be played back any more, and the game says so when one
is opened (`isReplayable`); their scores stay, in tables called "Rules until …".

**How they are drawn.** `src/rendering/materials/blockShape.ts` is the outline of a block. The surfaces measure from it how
far a point is from the edge, so all designs and colours go for every shape, and there is no design that exists for one
shape only. `src/rendering/board/prism.ts` makes the bodies, `outlines.ts` the edge of the well, its lines and the outline of
the landing place; `CELL_HEIGHT` says how high a cell is beside a square one, and `ROW_HEIGHT` how far apart rows are. For
squares all of it gives what was there before. The built-in player for these wells is `src/game/ai/latticeBot.ts`.
