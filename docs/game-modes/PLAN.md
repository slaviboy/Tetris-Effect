# New game modes: the plan

Branch `game-modes`. Written on 2026-12-27, before any code; the boxes in section 6 are ticked as the work lands.

## 1. What is there and what is missing

| Asked for | In the game today | To build |
|---|---|---|
| Marathon, Sprint, Ultra | yes | nothing |
| Endless | yes, hidden inside Marathon | a card of its own (same records) |
| Time Attack, High Score, Survival, Challenge | no | all four |
| Zen | yes | adjustable speed |
| Jelly, Upside-Down, Mirror, Gravity Flip, Mystery, Bomb, Purification, Target Hunt, Combo, Countdown, Master | no | all eleven |
| The twenty extra modifiers (tiny, giant, invisible, darkness, earthquake, …) | no | all twenty, each a mode and an ingredient |
| Power-ups with energy | no | nine abilities |
| Backgrounds, music that follows the game, sounds, dust, transitions | yes (47 worlds) | a world, a colour and effects for every mode; explosions; big combo counter |
| Screen shake that can be switched off | yes, off by default | a second switch, for explosions and quakes only |
| Mode screen with categories, preview, difficulty, duration, best score, settings | a plain list | the whole screen |
| Custom mode creator | a level creator (world, music, blocks) | a creator for rules |
| Player level, XP, achievements, unlockables, daily and random challenges, statistics per mode | personal bests and lifetime statistics | the rest |
| Keyboard, gamepad, mouse | yes | nothing |
| Touch | no | gestures and buttons |

## 2. How it is built

**One engine.** The falling-block engine stays the only place with rules. A mode without modifiers runs through the
same code as today and gives the same replays bit for bit; a test with recorded results guards that.

**A modifier is a small module.** `RuleConfig` gets one optional field, `mods`: a list of modifiers with their numbers.
Each modifier lives in its own file in `src/game/mods/` and hooks into fixed moments: a piece is about to appear, it
has landed, rows went, the board has settled, a millisecond passed. Modifiers do not know about each other, so any set
of them can be combined, and a mode is a line of data.

**Everything random comes from the seed.** Modifiers draw from their own stream of random numbers, so the order of the
pieces is the same with and without them, and replays, daily challenges and undo stay exact.

**Collisions stay on the grid.** Jelly, sliding, turning and quakes are rules on whole cells; what wobbles, turns or
slides smoothly is only the picture of them.

**The board can turn.** Upside down and mirrored are a state of the engine and a turn of the drawn well. Whether *left*
means left on the screen or left on the board is a setting of the mode.

## 3. The modes

Difficulty 1 to 5. Every mode has a score table of its own.

### Classic
| Mode | What makes it different | Ends |
|---|---|---|
| Voyage, Marathon, Sprint, Ultra | as today | as today |
| Endless | speed without a finish line | top-out |
| Time Attack | objectives, each one buys time | the clock |
| High Score | 150 pieces, every one counts | the last piece |

### Relax
| Mode | What makes it different | Ends |
|---|---|---|
| Zen | as today, with a speed of your choice | never |
| Jelly | a soft piece sags into the gaps below it; in *Runny* the whole stack does, and clears chain | top-out or line goal |
| Floating | pieces drift down and hover before they lock | top-out or line goal |
| Practice | as today | never |

### Challenge
| Mode | What makes it different | Ends |
|---|---|---|
| Master | pieces are on the floor at once, the time to place them shrinks with every level | 300 lines, top-out |
| Survival | rows push up from below, faster and faster; clears hold them back | top-out (ranked by time) |
| Countdown | the clock runs out; blocks with a clock in them give time back | the clock |
| Target Hunt | places in the well glow; clear those very rows, fast for a bonus | 12 rounds, top-out |
| Purification | infected blocks spread through the stack | 10 waves, or 24 infected at once |
| Combo | an endless well four cells wide: clear with every piece | three broken combos |
| Challenge | a ladder of objectives, each with a limited number of pieces | the last one, or three misses |
| Perfect Clear | puzzles with a sure solution: empty the field with the given pieces | the clock |
| Narrow Well | four, five or six columns | top-out or line goal |
| Colour Challenge, Shape Challenge | clear given colours, clear with given pieces | the clock |

### Chaos
| Mode | What makes it different | Ends |
|---|---|---|
| Mystery | every few pieces another modifier, for a short time | top-out or line goal |
| Upside-Down | pieces rise; in *Tumbling* the well turns over every ten lines | top-out or line goal |
| Mirror | the well flips without a plan, left and right with it | top-out or line goal |
| Gravity Flip | the whole stack falls to the other side, announced beforehand | top-out or line goal |
| Bomb | three kinds of explosive blocks; two that touch go off at once | top-out or line goal |
| Double Trouble | two pieces fall, *Hold* switches between them | top-out or line goal |

### Experimental
Invisible, Darkness, Giant, Tiny, Earthquake, Slippery, Sticky, Speed Burst, Rotating Board, Randomizer, Reverse Queue,
Chain Reaction, Unstable Stack.

## 4. Around the modes

- **Power-ups**: slow motion, freeze, bomb, line cleaner, shuffle, gravity control, shield, double points, clear screen.
  Clears fill an energy bar; every ability costs energy and has its own cooldown. Three of them go along into a game.
  A game with power-ups has its own score table, so old records stay honest.
- **Mode screen**: tabs for the categories, cards, and a large preview beside them in which the real engine plays the
  mode; under it difficulty, duration, best score, settings and Play. The same layout as the world screen.
- **My modes**: base, speed, size of the well, modifiers, time limit, power-ups, how many modifiers act at a time.
  Saved, changed, copied, played again, with their own scores.
- **Progress**: XP and player level, achievements, statistics per mode, a daily challenge that is the same all day, and
  a random one on demand. Levels and achievements also open extras: ten block designs and eight sets of colours for the menus.
- **Touch**: gestures on the board, or buttons, or both.

## 5. Where the request and earlier decisions pull apart

- *Unlockable themes and skins* against *nothing is locked*: every world, area and block design that exists stays open.
  Only new extras (ten block designs, eight sets of colours for the menus) are earned, and one switch opens those as well.
- *Screen shake*: the shake on landings stays off as it is; explosions and quakes get a switch of their own, on.
- *Visually exciting* against *nothing invented over the board*: special blocks carry their sign as light inside the
  block, and an explosion is blocks that turn white and break up, like a clear. No rings, no flares.
- Nothing is taken from the commercial game: no names of its modes, no pictures, no sounds.

## 6. Stages

Each stage ends with green tests and at least one commit.

- [x] 1. Guard for today's modes (recorded results), then the foundation in the engine
- [x] 2. All modifiers, objectives and abilities, each with tests
- [x] 3. The modes, their settings and score tables; a bot plays every one of them to the end
- [x] 4. Drawing: size of the well, turning, special blocks, darkness, fading, jelly, explosions
- [x] 5. HUD, sounds and controls for all of it
- [x] 6. The mode screen
- [x] 7. My modes
- [x] 8. Player level, achievements, extras, daily and random challenges, statistics
- [x] 9. Touch controls and small screens
- [ ] 10. End-to-end tests, a look at every mode in motion, documents (what is left of it: [HANDOFF.md](HANDOFF.md))
