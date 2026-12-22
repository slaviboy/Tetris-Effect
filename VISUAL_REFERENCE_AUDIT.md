# Visual reference audit

Benchmark: Tetris Effect: Connected, installed locally and owned by the project owner. The goal is to reach (and exceed) its presentation quality with **original** content: nothing here is copied, extracted or traced — no assets, music, models, shaders or stage designs. Controls and gameplay rules are out of scope; this audit is about the rendered experience.

## Sources

| Source | Notes |
|---|---|
| 16-minute screen recording, 2026-11-03 | The owner played while the screen was recorded at 2560×1080, 60 fps (`scripts\record-screen.cmd`-style ddagrab capture, GPU-encoded). Seven stages: an abyssal ocean stage, a desert, a dark forest, a dolphin ocean stage, a bright windmill stage, a night stage and a hot-air-balloon stage that goes from day to night. Includes four-line clears, back-to-backs and results screens. |
| Frames and filmstrips extracted from it | Overview sheets (one frame per 20 s), 16 full-resolution key frames, and 15 fps filmstrips around three line clears. |
| Brightness timeline | Mean luminance sampled 10× per second over the whole recording; spikes mark clears and flashes. |
| A short run driven by simulated keys | Menus and the first minute of the abyssal stage, captured frame by frame. |

All of it is stored only in `reference-capture\` (git-ignored, never committed or reused as assets).

Not covered yet: the Zone mechanic, a mid-run stage transition inside Journey mode, and VR.

## Findings

### 1. Stages reveal themselves over time

Every stage starts almost empty and builds up as lines are cleared and the music progresses. The abyssal stage stays nearly black for its first ~100 s (only small creature formations appear); its large creatures arrive later. The balloon stage starts in daylight and ends at night with lit balloons. The reveal is part of the experience — but it also hides a stage's full look until you have played into it. (Prismfall will add a way to skip straight to a world's full visual state for review.)

### 2. Value structure: either very dark or deliberately overexposed — never murky

Mean luminance per stage (0–255), from the timeline:

| Stage | Mean luminance |
|---|---|
| Abyssal ocean, forest, dolphins, night | 18–23 (near black) |
| Hot-air balloons (day → night) | 85–100 → 50 |
| Desert | 120 |
| Windmills | 210 (white, overexposed) |

Dark stages put small luminous elements on black. Bright stages blow the sky out to white with heavy bloom and keep the **board interior dark** (a deep blue or grey gradient backplate) so the stack still reads. No stage sits in a hazy, evenly lit middle grey.

### 3. The playfield is minimal and constant

- One thin line frames the well, coloured per stage (cyan, gold, pink, pale yellow). No walls, no box, no bevelled frame.
- The interior is black or a dark gradient; the environment barely shows through.
- The layout never moves: the well is centred and fills ~83% of the screen height; speed level and lines sit to its left, time, score and high score to its right, in a bold white sans with no panels; the next queue is small at the top right.
- The camera is straight-on, with only a hint of perspective on the blocks' side faces near the edges.

### 4. Blocks carry each stage's material identity

| Stage | Block look |
|---|---|
| Abyssal ocean | Translucent "jelly" cubes, saturated blue body, bright cyan fresnel rim |
| Dolphins | Glossy liquid-glass cubes with sharp specular highlights and bubbles drifting over them |
| Desert | Sculpted pillow blocks with deep embossed bevels, warm gold, like carved sandstone |
| Forest | Green blocks with diagonal stripes |
| Night | Glowing LED-dot cells (red, green, yellow, cyan) |
| Balloons at night | Neon glass cubes with bright emissive cores (cyan, orange, magenta) |
| Windmills | Orange cells with a flower or cog pattern |

Constant across all of them: a clear dark gap between every block (each cell reads as its own object), a white outline ghost of the whole piece, and piece colours chosen from the stage palette while staying distinguishable.

### 5. Line clears are a short, layered event

From the filmstrips (15 fps):

1. The instant the clear registers, the cleared rows turn **solid white-hot** (about 0.25–0.3 s).
2. A dense burst of fine particles sprays out of them, mostly downward and outward past the frame; on the night stage the rows become a sheet of embers.
3. The callout ("TETRIS", "BACK-TO-BACK") slides in from the left with motion blur and holds for about 2 s.
4. The white rows dissolve into dust, and the stack above drops.
5. Afterwards the remaining stack **recolours in a ripple** over about half a second (blue to magenta and cyan on the abyssal stage), so the board itself changes with the clear.

A hard drop leaves a **vertical beam of light** above the piece that fades in about 0.3 s.

### 6. Creatures and set pieces are large and frame the board

- Creatures are built from particles on recognisable forms: white luminous particle camels walking across the dunes, a glossy dolphin with particle shimmer along its body, schools of small fish formations.
- Set pieces are detailed 3D models at large scale: hot-air balloons with neon rim lines and sparkle-filled envelopes, windmills.
- They are placed left and right of the board and at the frame edges, close to the camera, rather than scattered in the distance.

### 7. Particles have a job

Each stage uses a few particle families with a clear role: ring-shaped bubbles (dolphins), gold glints and drifting sand (desert), embers (night), star fields (space, balloons at night), fine dust inside the well. Sizes vary with depth; near particles are big and soft.

### 8. Environments are rendered, not just decorated

The desert is real terrain: rolling dunes with a strong glitter-like sand sparkle and a bloom-white sky. The balloon stage has a lit landscape below and detailed balloons above. Atmosphere comes from light and value, not fog.

### 9. Motion

The recording runs at 60 fps; motion in the extracted sequences is even (no visible hitches). Board events are fast and snappy (flash, burst, drop within half a second), while the environment moves slowly and continuously. A per-frame pacing measurement of the reference was not done (the capture is limited to 60 fps and the display runs at 144 Hz).

## The playfield, frame by frame (2026-12-22)

A second pass over the same material, made because Prismfall's own clear effects had drifted away from it. Sources: the 16 key frames in `reference-capture\frames` and every frame (60 fps) around the line clears in the clips in `reference-capture\te-clips` (found by scanning for rows of the well that turn white).

### Blocks

- A rounded cube with a visible gap to its neighbours. It is **lit from itself**, not by the scene: a bright rim along its edges, a body in the same colour that is darker towards the lower right, a soft highlight in the upper left.
- **One colour per stage.** The abyssal stack is one blue, the desert one gold, the dolphin stage one cyan, the forest one green. Pieces are told apart by shape, not by colour; where a stage has a second or third hue (the abyssal stage later on, the balloon stages), they are neighbours of the first or a single accent.
- The well around them is dark, so the blocks are the brightest things in it.

### How the blocks change: illumination

- **A piece is full of light when it lands and the light drains out of it.** On the night stage every block is a dark cell with a small coloured core, and the last few pieces placed are whole glowing cubes at different stages of fading; on the abyssal stage the last piece is a pale, filled cyan against the deeper blue of the older stack. The stack therefore shows where the player has just been.
- **After a clear the stack that remains changes colour in a ripple**, over about half a second: on the abyssal stage one blue becomes blue, violet and cyan. The colours stay in the stage's family.

### A line clear, at 60 fps

| Frames | Seconds | What is on screen |
|---|---|---|
| 1–2 | 0–0.03 | The cleared rows are thin horizontal streaks of white light, wider than the cells. |
| 3–24 | 0.03–0.4 | They are **solid white blocks**, still block-shaped, still with gaps. Nothing else in the well changes. A few sparks lift off them. |
| 25–30 | 0.4–0.5 | The white goes translucent and **breaks into a dense band of fine dust** (hundreds of points a few pixels across) in the stage's light. |
| 31–40 | 0.5–0.65 | The dust hangs where the rows were and drifts upward; then the stack above falls, smoothly, in about 0.15 s. |
| to 80 | to 1.3 | The dust thins and goes. |

There are **no beams across the screen, no rings, no flares and no pillars**. A four-line clear is the same event with four rows, more dust thrown past the walls, and a typographic callout beside the well.

### A hard drop and a lock

- A hard drop leaves **one soft column of light** as wide as the piece, from where it fell to where it landed: faint and stage-coloured early in the abyssal stage, near white on the dolphin and forest stages. Feathered sides, brightest at the foot, gone in about 0.3 s.
- The lock itself is the illumination above. No sparks.

### A landing, at 60 fps (third pass, 2026-12-22)

Made after the owner found Prismfall's hard drop "an extreme flash", and then its glow "too big" and "outside the blocks". Sources: 60 fps strips of the well around ten landings in `reference-capture\te-clips\deep-run-v0.mp4` (found by scanning for light that jumps in the upper well), and the key frame `deep-fish` at full size.

| Frames | Seconds | What is on screen |
|---|---|---|
| 1 | 0 | The piece is in its place. **Nothing flashes**: no frame is brighter than the one after it. |
| 2–8 | 0.02–0.13 | Light **swells** in the piece and in the blocks around it, further for the nearer ones: a soft patch three or four cells across. |
| 9–13 | 0.15–0.22 | The top of the swell: the piece's own blocks are nearly white at their rims; the neighbours are filled with the stage's light. |
| to 60 | to 1 | It drains. The piece stays the brightest thing in the stack for a second or two more. |

- **The light is in the blocks.** A lit block is a bright rim and a filled body; around it there is next to no halo. A block at rest is a bright rim around an almost black body.
- **The falling piece is not lit** on that stage: it is the same dark glass with a bright rim as the resting stack. The light arrives with the landing.
- **Lit is not paler, it is hotter**: the blue blocks turn towards cyan as they fill, and only the very brightest rims go white.
- On that stage the drop column is too faint to find in the strips; the two key frames with a strong white column are other stages.

### The landing shadow, and what comes next

- The landing position is **a single white line around the whole piece's silhouette**, with rounded corners and nothing inside it (a dark line on the one bright stage).
- **One** next piece is shown, small, at the top right of the well.

### The background

- It never stops for the player: creatures, balloons and dunes keep their own slow motion.
- What the player does makes it **more vivid, not different**: on a clear the stage's own particles flare, swell and multiply across the whole screen for about a second (large soft orbs and bright points on the abyssal stage, gold sparks from the ground in the desert), then settle.

### What Prismfall does with it

Built as original work to those observations, none of it copied:

| Observation | Prismfall |
|---|---|
| White rows, hold, dust, then the fall | `FeedbackDirector` (cleared blocks as light, `clearDust`), `clearHold` and `clearSettle` in `BoardView` time it inside each mode's clear delay |
| No beams, rings or flares | Removed (they were added on 2026-12-22 and looked wrong) |
| One soft drop column | `DropBeams`, since the third pass a faint trail in the piece's own colour that thins out a third of the way up (the white column read as a flash on every drop) |
| Light-holding blocks in one colour | The `litGlass` block preset (`litglass` surface) and a one-colour palette in 26 worlds; Moving Sands keeps its own blocks |
| Lit when it lands, then draining | Per-block lock time in the block material (`lit`) |
| The landing swells and spills into the blocks around | `frameUniforms.landing0..2` (the last three landings, `emitLanding`) and `landingSpill` in the block material: a swell over 0.1 s that reaches about 2.6 cells and drains in a second; harder landings are stronger (`landingStrength`) |
| The light is in the block; rest is a rim around a dark body | The `litglass` surface: dark glass with a lit rim at rest, a lit body and a pale bright rim when full, white from the rim inwards past full. Nothing is drawn around a block, and lit blocks send no extra light to bloom |
| The falling piece is not the bright thing | `FALLING_LIGHT` (0.4) and `PREVIEW_LIGHT` in `BoardView` |
| Lit is hotter, not paler | The surface's `hot` colour: the middle channel lifted most (blue to cyan, red to orange, green to lime) |
| A well drawn in light | The preset's `well: 'light'`: one thin line in the world's accent instead of the metal rails (`createFrameLineMaterial`) |
| The stack recolours in a ripple | `frameUniforms.stackTone` and the preset's `hueDrift` |
| Outline landing shadow | The ghost material |
| One next piece | The default of Settings → Gameplay → Next pieces shown |
| The world gets more vivid with play | The play kick (`living/playKick.ts`) on the music drives, and the `particles` layer's `play` |
| Stages begin dark and build as the run goes on (finding 1) | Daylight (`rendering/environments/daylight.ts`): every run begins at night, with only what shines of itself showing, and the light comes up with the run's progress |

## Implications for Prismfall (principles, not designs)

1. Give each world a decisive value key: near black, or bright with a dark board interior. Remove the murky mid-tone haze.
2. Replace the heavy 3D board frame with a single thin luminous line in the world's accent colour, over a black or dark-gradient interior.
3. Make block materials per world much more distinctive (glass, jelly, carved stone, emissive cores, patterned cells), always with a visible gap between cells. Draw piece colours from the world palette.
4. Rebuild line clears as a sequence: white-hot rows, then a particle burst, then dissolve and drop, then a stack recolour ripple; hard-drop light beams; sliding typographic callouts.
5. Scale creatures and set pieces up and compose them around the board, built from dense particles on solid recognisable forms.
6. Build a progressive reveal into each world, plus a **preview switch that shows a world at full intensity immediately**.
7. Keep the HUD typographic and fixed: no panels, bold white type beside the board.
