# Manual checks

Automated tests cover rules, input mapping, rendering start-up, audio analysis, persistence and emulated VR; see [FEATURES.md](FEATURES.md). This list covers what only a person playing on the real hardware can judge. Each item gives what "good" looks like.

**Target setup:**
- the owner's PC: RX 9070 XT, Ryzen 7 5800X3D;
- the 2560×1080 display at 144 Hz;
- headphones and speakers;
- the controllers listed below.

Play through `Play.cmd` (production build) unless an item says otherwise.

Useful tools:
- **Settings → Audio → Sound test** plays any world's music, with a "Preview intensity" slider, and every gameplay sound.
- **Settings → Graphics → Performance overlay** shows frame rate, frame time, GPU time and renderer details.
- **Settings → Data → Developer tools** turns on the audio analysis dashboard (F9).

## Game feel

- [ ] **DAS** (Gameplay → Delayed auto shift, default 167 ms): holding a direction starts sliding after the same short pause every time, with no stutter and no double step.
- [ ] **ARR** (default 33 ms; 0 = instant): sliding steps are perfectly even. At 0, the piece reaches the wall on the first DAS frame.
- [ ] **Soft drop** (default 20×; 41 = instant): fast but controllable. A tap moves at least one row. Releasing stops at once.
- [ ] **Hard drop:** the piece lands, locks, and the sound and impact effect play on the same frame as the key press. They never lag behind.
- [ ] **Hard drop goes through blocks** (Settings → Gameplay; on in Hexagons and Triangles, elsewhere with "All modes"): with a gap under blocks that the piece fits into, the ghost stands in the gap and the hard drop puts the piece there. A soft drop lands it on top. Where there are several gaps, the one the ghost takes is the one you would have picked.
- [ ] **Lock delay** (500 ms, up to 15 move/rotate resets): sliding under an overhang or spinning a T at the floor feels possible but not endless. The piece dims as its lock timer runs out ("Lock timer glow").
- [ ] **Rotation and kicks:** SRS kicks feel familiar. T-spins and I-piece wall kicks behave as expected, and no rotation "teleports" unexpectedly.
- [ ] **Buffering:** rotate, hold or hard drop pressed during the gap between pieces applies the instant the next piece appears. Both "Buffer" toggles are on by default.
- [ ] **DAS charge carry-over:** holding a direction through a lock keeps the next piece sliding immediately.
- [ ] **Input latency:** the response to keys and controller buttons feels instant at 144 Hz. It stays unchanged during big clears, stage transitions and Voyage world changes.
- [ ] **Frame pacing:** with Frame rate limit on "Display refresh", motion is smooth at 144 Hz. Changing the limit never affects game speed.
- [ ] **Calibration:** Settings → Audio → Timing → tap-along calibration gives a stable offset when you tap to the beat, and applying it makes beat visuals land on the beat you hear. Bluetooth headphones need a larger offset. There is **no** input-latency calibration, only this audio-to-visual offset.
- [ ] **Pause and resume:** pausing is instant. The resume countdown (if enabled) is long enough to re-orient, and no input is lost or doubled across a pause.
- [ ] **Focus loss:** alt-tabbing away mid-game pauses it, and no key stays "stuck" on return.
- [ ] **Modes:**
  - Marathon speeds up every 10 lines.
  - Sprint 40 ends on the 40th line with an exact time.
  - Ultra ends at its time limit.
  - Zen never ends: topping out clears the board.
  - Practice options (gravity, lock, preview, hold, drill pieces, undo, reset) do what they say.

## The special modes

The modes were played by the built-in player and judged from pictures and film strips. These are for hands and eyes. All but five of them are under **Play → Modes**, and the settings of a mode are on the page before the game.

- [ ] **Finding one:** the page Modes makes clear what a mode does before it starts. With the new menus (Settings → Interface → Menu style), the well beside the cards comes to the point quickly.
- [ ] **Both styles of menus:** the classic ones look as they did before there were modes, and nothing is missing in them.
- [ ] **How hard they are:** the difficulty and the minutes that stand with a mode fit what you feel. Modes with a goal can be won, and those that end with the stack are fair about it.
- [ ] **Jelly:** soft, playful, and still clear about where a block lies.
- [ ] **Upside-Down, Mirror, Gravity Flip, Rotating Board:** the turns are smooth and announced early enough, nobody gets dizzy, and *Controls* offers the way you prefer.
- [ ] **Mystery:** you know which surprise is on without looking for it, and each is over before it is a nuisance.
- [ ] **Bomb:** explosions feel good without a flash, and their three shapes can be told apart while the piece falls.
- [ ] **Darkness, Invisible:** hard, but not a guess.
- [ ] **Floating, Zen:** calm enough to relax with.
- [ ] **Master:** pieces are down at once and can still be steered along the stack.
- [ ] **Survival, Purification, Countdown, Challenge:** the pressure rises steadily, and the numbers beside the well help.
- [ ] **Power-ups:** the energy fills at a rate that makes you choose, and no power-up is always the right one.
- [ ] **Modes of your own:** two or three modifiers of your choice make a game worth playing again.
- [ ] **Levels and goals:** a level comes often enough to be pleased about, and the goals of the day are something to look forward to.
- [ ] **Shake:** explosions and quakes move the picture a little and never hide the well. Settings → Camera switches it off.

## Hexagons and Triangles

**Play → Hexagons** and **Play → Triangles**, in any level.

- [ ] **The look:** the blocks are the level's own in another shape, and the frame belongs to them. Try your favourite levels.
- [ ] **A line of triangles** (`<><><><>`) clears on its own. What lay above keeps its shape and comes down by half a triangle, and the floor folds over to fit it. It is clear at a glance what has happened, and the next piece is easy to place.
- [ ] **Reading the well:** it is clear at once where a piece fits, what a row is and how far it is filled.
- [ ] **Turning and moving:** a sixth of a turn at a time feels natural, and a piece never goes another way than expected.
- [ ] **How hard they are:** the pieces, the size of the well and the speed make a good game of five to ten minutes.
- [ ] **Triangles, easier:** the short pieces of "Rules" are a game you want to go on with, not too hard and not too easy. A filled landing place tells you at a glance that the piece fits. Turning a piece over (A, Y or Triangle on a controller, two fingers) is what you want it to be.
- [ ] **Squares:** every other mode, in every level, is exactly as before.

## Listening

Use headphones first, then speakers. Play each world for several minutes: in menus, quiet early play, then busy play with combos and quads.

- [ ] **Each world's music** has a recognisable identity matching its look:
  - Luminous Tide "Moonwater" (84 BPM)
  - Moving Sands "Caravan of Embers" (94)
  - Ancient Garden "Lanterns on Still Water" (82)
  - Frozen Kingdom "Glass Meridian" (76)
  - Deep Cosmos "Orbit of Glass" and "Leviathan of Stars" (84)
  - Alpine Horizon "Above the Treeline" (88)
  - The Abyss "Pressure and Light" (72)
  - Enchanted Wilderness "Where the Fireflies Gather" (90)
  - Ember Foundry "Anvil Pulse" (128)
  - Ember Core "Heart of the Mountain" (112)
  - Northern Lights "Curtains of the Sky" (80)
  - Future Nights "Afterglow District" (118)
  - Folded Sky "Paper Wind" (136)
- [ ] **The ten tracks of December 2026.** Their levels are measured and even (-21.5 to -20.8 LUFS), but nobody has listened to them yet:
  - Valley of Giants "Ferns and Thunder" (74)
  - Sundog Coast "Three Suns" (142)
  - Star Atlas "Compass and Gold Leaf" (62)
  - Event Horizon "Slower Near the Edge" (130)
  - Echo Hollow "What the Dark Says Back" (86)
  - Ink and Water "One Breath of Ink" (56)
  - Painted Springs "Sulphur and Sky" (102)
  - Night Train "Sleeper to the Coast" (152)
  - Monsoon Terraces "Water Steps" (140)
  - Monarch Grove "The Trees Are Breathing" (184 eighths)

  A word is enough ("the bell in Three Suns tires me", "Water Steps is too quiet in the middle"): [docs/handoff/music.md](docs/handoff/music.md) says which part of each track to turn.
- [ ] **Musical quality:** each track sounds like a coherent piece, not a demo loop. It is still pleasant after 20+ minutes and has no harsh, clicky or detuned notes. The music is synthesised live, so this is the main judgement only a listener can make.
- [ ] **Loops and sections:** the loop point is seamless. Section changes (intro, build, drop, break) are audible but never abrupt.
- [ ] **Adaptive layers** (Audio → Adaptive music):
  - calm play stays spacious;
  - active play adds rhythm;
  - combos and quads bring emphasis or a climax;
  - layers join on musical boundaries, not mid-phrase;
  - turning the setting off gives a steady arrangement.
- [ ] **Mix balance:** gameplay sounds stay audible over the music without dominating it. Nothing clips or pumps, even during a quad on a loud section. Master, Music, Sound effects, Ambience, Hard drop and landing, World effects and Menu sliders each change only their own part.
- [ ] **Material impacts:** the hard drop sounds like each world's block material:
  - pearl glass (Luminous Tide)
  - sandstone into sand (Moving Sands)
  - wood (Ancient Garden)
  - ice (Frozen Kingdom)
  - cosmic (Deep Cosmos)
  - mineral (Alpine Horizon)
  - water (The Abyss)
  - organic (Enchanted Wilderness)
  - metal (Ember Foundry)
  - obsidian (Ember Core)
  - aurora crystal (Northern Lights)
  - neon (Future Nights)
  - paper (Folded Sky)

  A full-height hard drop is heavier than a short one.
- [ ] **Impact hierarchy:** hard drop > land > lock > soft drop in weight. Landing and line-clear sounds are never confused.
- [ ] **Clears 1–4:** single, double, triple and quad clearly escalate. The quad has the world's own signature answer ("World quad answer" in the sound test). Spins, back-to-back and perfect clears are distinct.
- [ ] **Combo escalation:** combos 1–2, 3–5 and 6+ step up audibly. With "Musical clear accents" on, the accent phrase is in key and on the beat.
- [ ] **Sounds of the special modes:** jelly squelches, bombs thump, the well turns with a sweep, rows push up, a shield rings, time runs out. Each says what happens without looking, none is a nuisance after ten minutes, and none covers the music. They are measured, but nobody has listened to them yet.
- [ ] **Repetition:** with "Sound variation" at its default, fast repeated moves and rotations do not sound machine-gun identical. At 0 they repeat exactly, as intended.
- [ ] **Ambience:** each world's bed fits it (waves, desert wind, garden, ice, cosmos, alpine, abyss, forest, foundry, volcano, aurora, city rain). It is audible in quiet passages and never masks the music. The Ambience slider controls it.
- [ ] **Spatial footsteps** (Audio → Spatial audio): on headphones, walking creatures (camels in Moving Sands, deer and spirits, the whales) are placed where they are seen. "Creature passing (spatial)" in the sound test moves left to right. With the setting off, sounds fall back to plain stereo.
- [ ] **Spider sounds** ("Spiders in the dark (spatial)" in the sound test):
  - the skitters are quick, light and irregular, never a click track;
  - the large spider's steps are slower and heavier, with a low thud;
  - the silk creak is soft and airy;
  - the web hum is a soft plucked shimmer in the music's key;
  - on headphones, each sound is placed where it is played.
- [ ] **Pause audio:** "Quieter and muffled" ducks smoothly, and "Stop" freezes the music, which resumes in place.
- [ ] **Mute while playing:** the speaker beside Pause and the M key silence the game at once, without a click, and the music is still in time when it comes back. On a controller the touchpad (PlayStation) or Share (Xbox) does the same.
- [ ] **Transitions:** world changes in Voyage crossfade the music on a bar line without a gap or a tempo jolt.
- [ ] **Your own music:** a file added in the Music Room plays, gets a sensible BPM estimate, and drives the world's reactivity in free play.

## Visuals per world (2560×1080, 144 Hz)

For every world, check a fresh board and a **tall stack** (15+ rows) under the default High preset and under Ultra.

- [ ] **Readability:** all seven pieces are distinguishable at a glance in every block theme.
  - The ghost piece is visible but quiet.
  - Hold and next pieces are clear.
  - The HUD never overlaps the board at 21:9.
- [ ] **No over-glow or washed-out blocks:** blocks read as solid, saturated, crisp cubes. There are no bloom halos merging neighbouring blocks, and no pale pastel stacks, especially on tall stacks and right after quads. Block glow defaults to 60 %.
- [ ] **High contrast and symbols** (Accessibility): the colour-blind-safe palette and piece symbols work in every world.
- [ ] **Classic block style** (Graphics → Block style): traditional colours and glass blocks everywhere.
- [ ] **Line clears:** each world's clear effect (frost wave, petal shatter, sand spiral, supernova, bubble ascent and so on) is satisfying and finishes quickly. It never hides where the remaining blocks are.
- [ ] **Transitions:** each world's entrance (frost, petals, sand, stars, bubbles, aurora, embers, digital, paper fold, mist) is smooth and short. Gameplay continues during Voyage transitions.
- [ ] **Creatures and life:**

  | World | What to check |
  |---|---|
  | Moving Sands | Camels made of glowing sand walk naturally, as a lone camel, small groups and distant caravans, then fade into the haze |
  | The Abyss | Fish schools, jellyfish, rays, turtles and the whale |
  | Deep Cosmos | The star whale |
  | Frozen Kingdom | A polar bear and her cub walk their round on the ice at the left, an owl comes past; a landing sends light through the cracks of the lake, a clear drives snow over it; on a QUAD the aurora breaks up (by night) and light runs through the whole wall of ice |
  | Enchanted Wilderness | A stag and his hinds graze, look up and walk a few steps in the glade at the right, one hind lies in front, a bear goes its round in the mist behind the stump, an owl sits on it. A landing sends light through threads in the ground to the mushrooms, and the owl turns her head; at a clear a gust goes through ferns and leaves and the animals look up; on a QUAD the stag throws his head back and calls, once long and twice short, with his breath before his mouth, while every mushroom lights up and leaves come down |
  | Northern Lights | Reindeer and light birds |
  | Alpine Horizon | Does along the shore, eagles and birds; a landing sends a ring over the lake, a clear a breeze; on a QUAD the clouds close and one shaft of sun walks along the range |
  | Ancient Garden | A landing sends a ring over the pond that parts the petals on it, a clear shakes petals out of the crown; on a QUAD the whole tree leans in the wind, petals whirl round it and stream over the pond at both sides, light runs through the blossom, and a toki flies past at each side of the board |
  | Ember Core | No creatures: the volcano itself. Where a piece lands a ring of heat runs through the crust, a hard drop makes the fountains spurt, a clear sends fresh lava down every channel from the vents to the viewer; on a QUAD the whole fissure tears open into a curtain of fire |
  | The Veil | The giant stag stands before the moon when a run begins, breathes, lowers his head to drink, and after a while wades behind the board to the left, slowly, with rings round every step and a few lights in his antlers. A landing sends a ring over the water and lets the nearest lantern flare, a clear opens the mist; on a QUAD he lifts his head and looks at you while every light in the wood flies to his antlers |
  | The Web | The wasp spider sits head down beside the board. A landing runs through the web as a wave, and she turns towards it when it was a hard one; when the stack grows high she walks to the board's edge and reaches for it. A line loosens a shower of drops; on a QUAD she shakes the web and every drop flies into the light, by night with all the fireflies of the meadow |
  | Dark Storm | The Flying Dutchman pitches and rolls beside the board, and the storm shows through her. A landing makes the violet fires on her masts leap up; a clear sends a gust over the sea and water over her bow; on a QUAD by night the lightning finds her, and the fire runs over all her masts, yards and ropes for some seconds. In the morning she is a real ship under a double rainbow |
  | The Lost Kingdom | A jaguar stands on the altar at the left, breathes, stretches, washes a paw, and turns its head to the board when lines go, to the gate at a QUAD and after whatever flies. A landing sends a ring over the pool under its column, and the rings come back from the stones; a clear lights the masks behind the fall, the stream swells, and by night a wave of light runs through the fireflies. On a QUAD by day two quetzals come out of the gate, pass behind the board and rise before the red temple; by night a stream of bats. Every half minute or so a kingfisher stands over the pool and dives (by day), or a bat drinks from it (at night). Nothing flies before the board. Before sunrise Venus stands in the gate, then the sun |
  | Future Nights | Drones |
  | Folded Sky | Paper cranes |
  | Luminous Tide | No creatures: the water carries this world |
  | Ember Foundry | No creatures: the steam hammer strikes on the beat and rests in the quiet parts; a hard drop is a blow of its own, a clear lets the fires flare one after another, from near to far; on a QUAD four blows shake the hall, the flames stand two metres high and sparks fly up to the rafters |
  | Savanna Dawn | Elephants, giraffes, zebras, a rhinoceros and a lion, all in dots: each walks, halts and grazes on a round of its own, feet do not slide, stripes and manes read |
  | Blackwater | The bait ball, the lanterns and the comb jellies move with the water; the moonlight is many thin shafts, never one stripe |

  Silhouettes are recognisable, motion is not jittery, and nothing crosses in front of the playfield.
- [ ] **The ten worlds of December 2026**, each through a whole run (night at the start, day at the end) with at least one QUAD. Six of them have real 3D models since; Settings → Graphics → "Animals and objects" shows the same in dots:

  | World | Through the run | On a QUAD |
  |---|---|---|
  | Valley of Giants | The comet is larger every time you look; giants graze on both sides from the first second (points of light at night, their own colours by day), more herds come in through the run, and their footfalls shake dew, ferns, mist and river | Pieces break off the comet and the giants look up at it, the sky lights up behind the volcanoes, a wave comes in through the ground |
  | Sundog Coast | Rings, arcs and false suns of flashing ice crystals around a moon that becomes the sun; penguins in single file on the right, seals at the water's edge, icebergs behind | The whole display appears, one arc after another, and the whale comes up |
  | Star Atlas | A pen draws the constellations, and beasts rise out of them in gold dust | A beast gallops beside the board, a stride to every beat |
  | Event Horizon | The disc goes from ember through violet to blue-white; the middle stays black | A star is torn apart around the hole |
  | Echo Hollow | Every landing and every clear sends light through the cave, near rock first | The whole cavern, near to far, then a stream of bats on both sides |
  | Ink and Water | Silver on indigo, then ink on gold, then colours and a red sun; ink unfolds in the lake; koi swim in it, a boat carries a lantern, a red pagoda is painted on the ridge | Six cranes rise past the moon; the dragon comes when the music drops, for a perfect clear and near the end |
  | Painted Springs | White-gold heat by night, the rings of the springs in their true colours by day | The grand geyser |
  | Night Train | Fields, villages with a chapel, a frozen lake, a pass, a gorge, and by morning the sea; firs under snow and now and then a lit station go by, nothing pops up. After a clear a steam train passes: black engine, red wheels, lit coaches under its steam | A tunnel |
  | Monsoon Terraces | Rain, mirrors of the sky on every step, lanterns along the banks; a buffalo with her calf wading on the right, ibises on the left, a house on stilts with a lit window behind them | The rain stops and lanterns light from the lowest step to the highest; the ibises fly up and come back |
  | Monarch Grove | The sun reaches tree after tree, and the butterflies on it wake | A river of butterflies passes on each side and returns over the crowns |
- [ ] **Wall of Sand** (25 December 2026), through a whole run with at least one QUAD. By night a wall of dust stands on the horizon under the moon, lit from inside by lightning, and comes closer; at sunrise it glows; at two thirds of the run it goes over the board, and what is left of the light goes with it; then blue sky. The palms bend with the gusts, snakes of sand run over the plain, the old airliner is half sunk in it. A QUAD wakes the lightning and sends a bank of dust over the plain that swallows wreck and palms for some seconds. The blocks stay the brightest thing in every state, inside the storm as well. By ear: Four Winds is one tune at four speeds, and sand hisses through it from the right to the left without becoming a nuisance.
- [ ] **Christmas Eve** (26 December 2026), through a whole run with at least one QUAD. It begins in a snowfall so dense that one sees only the tree, the windows and the lanterns of the sleigh that comes home; then the sky clears, the moon and the mountains come out, the lamps climb up the spruce with every line, and when all of them burn its star lights up; towards noon the summits turn pink, but the sun never reaches the valley. A landing sends a light up the tree from the side it fell on; a clear makes the lamps burn golden for a moment and throws up the snow; on a QUAD Santa drives out: over the snow, past the moon with a trail of gold, close by the star, behind the board and home, where the deer come to rest. He never flies before the board. The deer trot without sliding, and in dots (Settings → Graphics → "Animals and objects") sleigh and deer are points of light. By ear: three carols, each recognised at once. In "One Horse Open" (Jingle Bells) every deer and the sleigh have one bell of the five its chorus needs, "Comfort and Joy" is sung against its own echo from a mountain, and "Silent Night, 1818" is a guitar and two voices as at its first night; the bells never turn shrill.
- [ ] **Morning on Mars** (26 December 2026), through a whole run with at least one QUAD by night. By night clouds of mother-of-pearl light the canyon, the earth is the morning star over the cliff, and the rover's lamp lights the sand before it; then the sun comes over the cliff, small and white in a blue glow, and by day the sky is the colour of butterscotch, never pink or washed out. A landing sends a ring of light through the sand from its own column, and grains flash in it; the rover looks at a hard drop, after its helicopter, and out over the canyon. A clear sends the helicopter up and sand over the ground; on a QUAD it flies out over the cliff and home again, a whirlwind walks through the canyon on the right, and the clouds flush. At night its rotors glow faintly. The helicopter always comes home and never leaves the picture. By ear: "A Sol Is Longer Than a Day", two clocks that drift apart and meet again at sunrise; "Fear and Dread", a march; "Five Steps in the Dust", five beats in a bar, quiet, with three notes one knows from Holst.
- [ ] **Eternal City** (26 December 2026), through a whole run with at least one QUAD by night. By night a fire burns on every post of both quays and draws a long, calm streak on black water; the great temple is lit from within on the right, the round one stands like a lantern over the houses on the left, and between them, over the aqueduct, the Milky Way. No streak and no star flickers like grain. A landing sends a ring over the river under its own column and lets the round temple's fire leap a little. A clear sends a wave of fire along both quays and turns the blocks to rose leaves; on a QUAD the altars flare up, signal fires are lit one after another along the aqueduct, and the galley raises all her oars at once. Between the parts of the music she rows away and comes back later: her blades go in on the beat, and she never jumps. Then a rose band stands over the horizon, the fires are put out, and the sun climbs down the columns; by day gulls wheel over the houses, and the fire in the round temple still burns. By ear: "While You Live, Shine", the oldest song there is, first on one lyre and then by a whole city; "Three Times Nine", boys on the left and girls on the right; "Spin, Measure, Cut", a thread that is cut off, shorter each time.
- [ ] **Ozymandias** (26 December 2026), through a whole run with at least one QUAD by night. By night a colossus stands to the belt in a dune whose crest runs up to him from the viewer, its lee dark; at the right a pyramid without its casing and a sphinx to the breast in sand, the Milky Way over them. A landing lets sand run off the king on the side where the piece came down. A clear sends a course of light up both pyramids: their white casing shines through, higher the more lines it was, the king's gold with it, the sky turns back and the stars draw trails, and the wind drags streams of sand over the ground. A QUAD reaches the golden tip, and it gleams. Cleared blocks go to gold leaf and blue dust. Now and then a jackal trots past, halts, looks about, and howls when the music holds its breath. With the run the dune sinks, king and sphinx come free, the casing grows course by course, and the sun strikes the tip of the pyramid first; in the hour before sunrise the king stands firmly in the sand and does not hover. By day the pyramid is white with a golden tip, the king wears gold and lapis, and a falcon stands in the wind over the sand. By ear: "The Lone and Level Sands", one harp, a traveller's tale and a king of kings; "Friends of Khufu", one sings and all pull; "Drunkards of Menkaure", a dance of seven that comes in too late once.
- [ ] **Dawn Patrol** (26 December 2026), through a whole run with at least one QUAD by night. By night the valley is a sea of blue mist with the lights of the city along the foot of the mountains and a thin moon; one or two balloons near the viewer are always alight, their liveries glow like lanterns and light the mist and the trees below them, and their burners can be heard on the side where they are. A landing pushes the near balloon on that side, a hard drop makes its pilot give a short burst and leaves a ring in the mist. A clear is answered by burners out to the horizon, more of them for more lines, and the cleared blocks go up as embers and warm dust. A QUAD lights every burner in the valley, and a great balloon rises out of the mist beside the board, now left, now right. With the run more and more balloons come up, the sky turns pink, the city's lights go out, the sun comes over the low hills at the right and the cottonwoods stand there in gold. No balloon hides the score or the next pieces. Listen to all three tracks (the second one is the song of 1868) and to the burners over them. In dots (Settings, Graphics, World) the balloons are made of points and the rest stays as it is.
- [ ] **Open Arms** (26 December 2026), through a whole run with at least one QUAD by night, and one after sunrise. By night the lamps of Rio burn under a dark blue sky, the ones far away tremble, cars drive on the avenues, and the lagoon mirrors the streets in long golden streaks; the statue of Christ stands on the right in white floodlight, and here and there somebody fires a small shell of their own. A landing sends a ring of light out through the streets. A clear sends up one shell for one row, three for two, five for three, each lighting houses, water and statue in its own colour, and the cleared blocks sink as golden glitter. While clears follow each other quick small shells join in, and the statue's floodlight turns golden, green, blue and rose, and white again by itself. A QUAD fires a chain along the beach and two golden willows as high as the mountain, one of them behind the statue. No shell bursts behind the board, and the score at the left can always be read. From about half of a run on the sky turns violet and pink; at three quarters the sun strikes the statue first and climbs down to the city, and the lamps go out; by day the fireworks are threads of coloured smoke. Listen to all three tracks (the second is a march of 1899, the third a tango of 1909), to the ten strokes of the bell before midnight in the first one, and to the fireworks over them: soft and far away, never a crack.
- [ ] **Crane Castle** (27 December 2026), through a whole run with at least one QUAD by night, and one after sunrise. By night the full moon stands over a dark tiled roof at the left, the keep of a Japanese castle is lit from below at the right, and lanterns glow under cherry trees in blossom; a samurai stands beside his fire on the corner of a wall. A landing makes the fire leap up, throws sparks, lights him and the grass, and shakes petals off the trees; it never flashes. A clear cuts through the row like a sword, and the blocks fall apart into petals; light runs through the lanterns to the foot of the keep, softly for one clear and brighter the more there are in a row. When the camera sways, the roof moves before the castle and nothing tears at its edges. From about two fifths of a run on the sky turns rosy and the moon goes down behind the gallery; at about two thirds the sun comes up behind the viewer, onto white walls and pink trees; the violet blocks can be told from both at every hour. Listen to all three tracks (the second is an old song).
- [ ] **Folded Sky** (rebuilt 31 December 2026), through a whole run with at least one QUAD before sunrise, and one after it. It begins in moonlight over Crater Lake: the full moon at the right of the board, its glitter on the water, thin cloud in long folds over the dark rim. The moon sinks and turns golden, a rosy band stands over the far rim, the clouds take fire; at about seven tenths of a run the first sun lies on the mountains, and at the end the sky is clear and the lake deep blue. A landing sends a breath of wind over the lake that one can see running outwards, and nothing flashes. Every line sends a soft light through the folds and a few paper cranes up beside the board; a QUAD folds the whole sky like paper, in the lake as well, and a flock of them rises. No crane ever flies before the blocks. The glitter on the water does not flicker like noise.
- [ ] **Earthlight** (31 December 2026), through a whole run with at least one QUAD in the blue half, and one after the sun has come. It begins without any sun: the full Earth stands at the right over the far rim of a crater on the Moon and lights the plain blue, the Milky Way rises at the left. From about a quarter of a run on the sun finds the far rim, then the mountains one after the other, with a golden edge along every shadow; at the end most of the land is bright, the sky is still black, and the Earth is half. A landing sends a ring through the plain that one can see running outwards by the dust that hops; nothing flashes. Every line brings a stone down beside the board, never behind it; its dust rises blue and turns golden where the sunlight begins, and falls back in the same curve, without a cloud, because there is no air. A QUAD brings a great one: a wide veil of dust as high as the rim, and bright rays round the place that fade within a minute. The orange blocks can be told from the lit land at every hour. Listen to all three tracks: in "One and a Quarter Seconds" the right side answers the left; in "One Sixth" the balls of glass have to lie still in time.
- [ ] **Broken Skyline** (2 January 2027), for at least six minutes, with at least one QUAD while the sun is there and one in the rain. It begins nearly dark: fires burn in ruins on both sides, a red sun hangs in the smoke at the right, an old cloud glows. After five seconds the first bomb goes off beyond the skyline; it swells and never flashes, its light comes through the empty windows and turns with the ball as it rises, and eight seconds later its blast runs through the streets as a wall of dust and shakes the city a little, never the board. Every clear sets off a smaller one, a QUAD the great one; no cloud stands behind the board, and after many clears old ones thin out instead of vanishing. After two minutes the first drops fall, after three it pours: streets and craters fill with water and mirror fires and sky. The sun goes down in the rain (about five minutes), then it is night, lightning comes down at the left and at the right, and later the water shines a little in a sick green. The blocks can be told from everything at every hour. Listen to the rumble of a bomb, to the rain, to the thunder and to all three tracks: in "Eight, Four, Two, One" every return of the melody has half as many notes, and the counter ticks faster.
- [ ] **Ten Thousand Li** (26 December 2026), through a whole run with at least one QUAD by night, and one after sunrise. By night a watchtower of the Great Wall stands in the moonlight at the left, torches burn in iron baskets along the Wall, and on to the far ridge, and mist lies in the valley like a sea, with soft billows that drift and never look like water. A landing sends a gust along the Wall: the torches flare up one after the other, leaves shake and fly past. A clear lights signal fires on the roof of the near tower, one for each row, each with a gun that is soft and far enough away never to startle; the fires light the tower's own stones, smoke rises, and the next towers answer one after the other as far as one can see. When the camera sways, the tower moves before the mountains and nothing tears at its edges. From about half of a run on the sky turns violet and red, then the sun strikes the tower and the ridges, and the torches go out; by day the fires are orange, not pink, and their smoke stands white against the sky. The red blocks can be told from the autumn leaves at every hour. Listen to all three tracks (the second is an old folk song), and to the guns over them.
- [ ] **Enchanted Wilderness** (rebuilt 26 December 2026), through a whole run with at least one QUAD by night. By night blue mist with shafts of moonlight, and mushrooms that glow pale green on the stump and along a fallen trunk; the moon sinks, the mist turns gold behind the trees, and by day the sun shines green through the leaves. The deer live by themselves: their feet do not slide, nobody walks through anybody else, their coats have a soft bright edge against the light. The blocks stay the brightest thing in every state, and the score at the left can always be read.
- [ ] **Music reactivity:** bass, treble and beats produce distinguishable, intentional responses, never random flashing. Quiet passages still look alive. Reactivity presets and the strength sliders change the response live.
- [ ] **Reduced motion and Reduce flashing:** camera motion and shake stop, transitions thin out, and no bright full-screen flashes remain.
- [ ] **Dark Storm** (rebuilt 26 December 2026), through a whole run with at least one QUAD by night. The Flying Dutchman sails beside the board through a storm: one sees the lightning through her torn sails, violet fire sits on her mastheads and leaps up at a landing, somebody has light in the stern cabin. She pitches and rolls as the waves under her do, and throws water when her bow goes into one. A clear sends a gust over the sea and a wave over her bow; a QUAD calls the lightning down on her, and the fire runs over all her masts, yards and ropes. Towards morning the rain thins, her sails are whole again, the storm draws away as a wall of cloud, and at last a double rainbow stands over a green sea. The blocks stay the brightest thing in every state, also with a tall stack during a near strike.
- [ ] **Dark Storm by ear (headphones and speakers):** one hears great waves in uneven groups, now and then a crest that breaks close by and the creak of her timbers, never a machine's rhythm. By night the rain never stops and never audibly loops; thunder rolls rather than repeats, nearby claps crack before the boom, distant thunder is low and late; the delay between flash and thunder grows with distance; thunder rises over the music without the mix turning harsh. Settings → Audio → Weather: each slider (rain, wind, distant thunder, nearby thunder, lightning crack) changes only its own sound, and Storm intensity Subtle and Extreme are clearly calmer and wilder. With Reduce flashing on, every strike is one slow, dimmer flash; with World events Calm the lightning stays far away.
- [ ] **Quality presets:** Low to Ultra changes detail without changing the art direction. Dynamic resolution and FSR 1 at lower render scales look acceptable on the 2560×1080 display.
- [ ] **WebGL 2** (Graphics → Graphics API → WebGL 2, then reload): every world still looks correct.

## Controllers

Test each controller over USB and, where possible, Bluetooth. Check Settings → Controller for the detected name and family, then play a full Marathon.

- [ ] **DualShock 4 (USB):** detected as "DualShock 4", with PlayStation glyphs (Cross, Circle, Square, Triangle). Every default binding works.
- [ ] **DualShock 4 (Bluetooth):** same as USB. If the browser reports a non-standard layout, the mapping wizard fixes it, and the mapping survives a reconnect.
- [ ] **DualSense (USB and Bluetooth):** detected as "DualSense", PlayStation glyphs, all buttons correct.
- [ ] **Xbox controller:** detected as "Xbox Controller", Xbox glyphs (A, B, X, Y, LB, RB, View, Menu).
- [ ] **Generic or other pad:** works with generic names. Non-standard layouts can be mapped with "Map buttons" and play correctly afterwards.
- [ ] **Button tester:** every press lights the right control in "Test buttons".
- [ ] **Sticks:** no drift at the default dead zone (22 %), with clean left, right and down, and no accidental soft drop while moving. Stick sensitivity and trigger threshold behave as described.
- [ ] **Rumble:** "Test rumble" vibrates. Hard drops, clears and danger rumble during play at a comfortable level, the Rumble strength slider scales it, and turning rumble off stops it.
- [ ] **Steam Input / DS4Windows duplicates:** when one physical pad shows up twice, "Ignore this controller" or "Use only this controller" stops double inputs.
- [ ] **Disconnect:** pulling the cable or switching the pad off mid-game pauses the game with a toast. Reconnecting resumes control without stuck buttons.
- [ ] **Menus by pad only:** every screen, including settings tabs (L1/R1) and the world select, can be used without the keyboard. "Swap confirm and back" works.

## Touch, on a real phone or tablet

Touch was tried in Chrome's emulation only. How to open the game on another device is in [DEPLOYMENT.md](DEPLOYMENT.md).

- [ ] **Gestures:** a drag moves the piece as far as you expect, a tap turns it, a slow pull drops it softly, a flick drops it, a flick up holds it. None is mistaken for another. Settings → Touch sets how fast the piece follows.
- [ ] **Buttons:** they lie under the thumbs, held upright and sideways, and a thumb can slide from one to the next.
- [ ] **Room:** nothing lies under the notch or the bar of the phone, and the numbers can be read at arm's length.
- [ ] **Menus:** everything can be reached with one finger, lists scroll without choosing something, and there is always a way back.
- [ ] **The phone hums** when pieces drop and rows clear, where the browser allows it.
- [ ] **Speed and warmth:** the frame rate holds with a preset the phone can carry, and it does not get hot.

## VR on a real headset

VR has been tested only under emulation (IWER, emulated Quest 3). Nothing about real-headset comfort, performance or controller layouts has been verified. Follow the full checklist in [VR_TESTING.md](VR_TESTING.md). In short:

- [ ] Entering VR, both eyes render correctly and head tracking is stable.
- [ ] The board sits comfortably when seated.
- [ ] Every control works with the real controllers.
- [ ] The VR menus are usable with rays and sticks. "Other modes" starts every special mode, and what a mode has to say can be read beside the well.
- [ ] The HUD is readable at its default distance and size.
- [ ] Music and spatial footsteps are correct.
- [ ] Exiting VR returns to the paused desktop game intact.
- [ ] Frame timing stays stable in every world under the Performance, Balanced and Quality VR graphics settings.

## Performance at the owner's display

Methods and measured results are in [PERFORMANCE.md](PERFORMANCE.md), including the perf matrix and the soak test. By hand:

- [ ] With the performance overlay on, every world holds 144 fps at 2560×1080 on the High preset, through tall stacks, quads, combos and transitions, with no periodic hitches.
- [ ] A long session (an hour or more, several worlds) shows no creeping frame time and no growing memory in the overlay, and the browser stays responsive afterwards.
- [ ] Entering a new world for the first time causes no visible stall during play. Voyage preloads the next world.
- [ ] Recovery from a GPU reset (driver update, sleep and wake) works: the game pauses, the renderer rebuilds, and play resumes.

## Saves

- [ ] Settings and progress survive closing and reopening `Play.cmd`.
- [ ] **Profile separation:**
  - the `Play.cmd` window (its own Chrome profile on port 4173) does **not** share saves with a normal Chrome window, `npm run dev` (5173) or the e2e build (4174);
  - this is expected, and Settings → Data says so.
- [ ] **Export / import:** a file exported in one place restores settings, progress, lifetime stats and high scores in another. Replays and added music files are not included.
- [ ] Importing a file that is no save shows "That file is not a Tetris Effect save" and changes nothing. A save exported before the game was renamed (December 2026) still imports.
- [ ] "Erase progress" and "Restore all settings" ask for confirmation and do only what they say.
