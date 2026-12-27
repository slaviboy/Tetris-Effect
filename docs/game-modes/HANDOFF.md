# The game modes: where they stand, and how to go on

For whoever continues. The owner stopped the work on 27 December 2026, to go on the week after. Everything is on the branch `game-modes`, in the worktree `.claude/worktrees/game-modes`. Nothing of it is on `main`, and nothing is pushed.

Read [PLAN.md](PLAN.md) first (what was asked for, what was missing, the ten steps), then [GAME_MODES.md](GAME_MODES.md) (how it is built).

## Where it stands

Steps 1 to 9 of the plan are done. Step 10 is under way:

- Unit tests, types and lint pass at this commit.
- `e2e/every-mode.spec.ts` plays each of the forty modes beside Voyage from its card to its results: all passed.
- The whole light browser suite last ran at `23dc0d8` (93 passed, 1 skipped by design). Since then only the tests of VR, of touch and of every mode have run.
- Every mode has been looked at in pictures, and those with a movement of their own in films. The README pictures are taken.

## What is left

1. **README:** a row more for Purification and Mystery. `scripts/readme-shots.ts` takes both (`mode-purification`, `mode-mystery`), the README shows neither yet. For Mystery, `seed: 2` is the best game: it shows giant pieces.
2. **FEATURES.md:** a section for this request before "Known limitations", one row for each point of it with its status and evidence. Rows that are out of date: "Every mode stays the same game … modes only set `RuleConfig` values", "Keyboard and controllers", the menus (section 9), the game modes (section 10), input and accessibility. New limitations: nobody has listened to the new sounds yet, touch is tested in Chrome's emulation only, the modes in VR in the emulated headset only.
3. **CLAUDE.md:** pointers to the modes and modifiers, `docs/game-modes/`, `src/progress`, touch and `src/app/screenLayout.ts`, `data-nav-scroll`, `e2e/every-mode.spec.ts`, and how `scripts/view-world.ts` films a mode (`film`, `event`, `--mode`).
4. **MANUAL_CHECKS.md:** playing the modes, their sounds, touch on a real phone or tablet.
5. **Merge `main` into the branch.** It has at least one world more (The Lost Kingdom, `5fd23d5`). Then `node scripts/protectedPlayfield.ts --update`, the number of worlds in the documents, and all README pictures again (`npm run build:test`, then `npm run content:readme`). `phone-marathon.jpg` was taken just before the numbers at the top got a little more air.
6. **Last checks:** `npm run build` (with the content validation), and `npm run test:e2e:light` on a fresh test build.
7. Not looked at yet: the power-up bar where it stands in a column (`is-stacked`), and the older list of worlds on a touch screen.
8. Tick step 10 in the plan and tell the owner, also how three wishes that pulled in different directions were settled: worlds, modes and older blocks stay open from the start and only the new extras are earned, with a switch that opens them; the board still does not shake when a piece lands, and the shake for special events has a switch of its own; explosions are white blocks and dust, like a clear, without beams or rings.

Whether the branch is merged into `main` is the owner's decision.

## Good to know

- Run commands inside the worktree, with an upper-case drive letter: `cd "D:/Projects/Web/TetrisEffect/.claude/worktrees/game-modes"`.
- Port 4174 may belong to another session. A server of one's own for the browser tests: `npm run build:test`, `npx vite preview --mode test --outDir dist-test --port 4180 --strictPort`, then `PW_PORT=4180 npx playwright test … --output=.cache/pw-results`. Without another output folder, Playwright empties `test-results/`.
- Small tools for looking at things lie in `.cache/tools/` on the owner's PC (not in git): `hud.mjs <mode>` plays a mode in the dev server on port 5273 and photographs it, `menu.mjs` goes through menus, `callouts.mjs` shows long messages over the well, `sheet.py` puts pictures together. The dev server for them: `npx vite --config .cache/tools/vite.dev.ts --port 5273 --strictPort`.
- Commits that touch the protected playfield need the renewed snapshot and a row in [PROTECTED_PLAYFIELD.md](../../PROTECTED_PLAYFIELD.md) in the same commit.
