# Music-reactive environments

How each world answers its music (brief §40.5–§40.9). Every world has its own reaction profile in `content/stages/<id>/living.json`, read by the one Environment Music Director (LIVING_ENVIRONMENT_ARCHITECTURE.md). This page is generated from those files and from the drive measurements of each world's default track (`node scripts/living-report.ts` after `node scripts/living-survey.ts`); do not edit the per-world sections by hand.

## How the profiles were tuned

- **The measurements.** Each world's default track was rendered offline by the game's own synthesiser, analysed by the game's DSP with the composition's real beat grid and sections, and fed to the director at 60 Hz (`src/audio/lab/driveReport.ts`). The tables give the mean / 90th percentile of the main drives over the first pass, and per section.
- **The amounts.** Amounts are multipliers on top of the authored look. A `mul` amount of 0.3 on a drive averaging 0.5 adds about 15 % on average and 20–25 % at the drive's peaks.
- **Shared rules for every world.**
  - The bass drives (`body`, `swell`) go on the largest, slowest elements, the mids (`motion`) on medium ones, and the treble (`detail`, `shimmer`) on fine particles and small lights.
  - The song's structure (`intensity`, `tension`) goes on density and activity.
  - Drops and peaks get the world's big moments (pulses, a wave, a creature or a set piece).
  - Ambient timers keep visitors coming in quiet play.
- **Never on the beat.** Nothing pulses global light on the beat.
- **On top of the old bindings.** The worlds' earlier `stage.json` bindings (raw bass, treble and game signals) are kept: the profiles add to them.

Drives: `body` sub-bass+bass · `swell` slow bass/loudness · `motion` mids · `detail` treble · `shimmer` treble rising · `intensity` section · `tension` builds · `calm` quiet passages · `accent` governed onsets.

## Luminous Tide (`luminous-tide`)

Ocean at twilight: the bass raises the swell, the mids light the surf and the sea glow, the treble lights the plankton, builds gather the sea haze and drops roll a glitter front out to sea.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | ocean.amplitude | body | ×0.35 |
| Large (bass, slow) | ocean.speed | swell | ×0.14 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | ocean.surf | motion | ×0.35 |
| Medium (mids) | ocean.glow | motion | ×0.2 |
| Medium (mids) | plankton.turbulence | flux | ×0.4 |
| Fine (treble) | plankton.brightness | detail | ×0.45 |
| Fine (treble) | sky.stars | detail | ×0.2 |
| Song structure | sea-haze.opacity | tension | ×0.3 |
| Song structure | plankton.brightness | intensity | ×0.3 |
| Song structure | plankton.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music drop | a wave through the world (0.5) | cooldown 45 s |
| music build | sea-haze.opacity swells ×0.4 | cooldown 40 s |
| music peak | meteors burst {"count":1} | cooldown 60 s |
| every 60–120 s | dolphins pass | cooldown 20 s |

Measured on "Moonwater" (84 BPM, first 149 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| tidefall | intro | 0.20 | 0.50 / 0.75 | 0.59 / 0.97 | 0.51 / 0.77 | 0.25 / 0.31 | 0.00 / 0.00 | 0.87 / 1.00 | 28.9 |
| drift | verse | 0.45 | 0.60 / 0.76 | 0.53 / 0.69 | 0.55 / 0.74 | 0.43 / 0.45 | 0.10 / 0.47 | 0.51 / 0.71 | 45.9 |
| swell | build | 0.65 | 0.69 / 0.86 | 0.57 / 0.69 | 0.57 / 0.73 | 0.54 / 0.59 | 0.70 / 0.82 | 0.29 / 0.43 | 57.7 |
| moonrise | drop | 0.85 | 0.59 / 0.72 | 0.51 / 0.68 | 0.53 / 0.74 | 0.69 / 0.71 | 0.00 / 0.00 | 0.01 / 0.03 | 64.3 |
| still water | break | 0.30 | 0.31 / 0.50 | 0.51 / 0.67 | 0.33 / 0.63 | 0.35 / 0.57 | 0.00 / 0.00 | 0.71 / 0.84 | 2.6 |
| **whole track** | | | 0.54 / 0.73 | 0.53 / 0.70 | 0.50 / 0.73 | 0.48 / 0.70 | 0.08 / 0.57 | 0.43 / 0.84 | 43.2 |

## Blackwater (`blackwater`)

Black water: the bass breathes in the hammerheads and the bait ball, the mids drive the shoals of lanternfish and lift the mantas, accents send a flash down the shoals, the treble lights the sparks, and at the peak of the music every lantern gathers into the ring around the well.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | hammerheads.brightness | body | ×0.22 |
| Large (bass, slow) | moon-shafts.intensity | swell | ×0.4 |
| Medium (mids) | lanterns.brightness | motion | ×0.24 |
| Medium (mids) | mantas.brightness | motion | ×0.2 |
| Medium (mids) | comb-jellies.glow | motion | ×0.3 |
| Medium (mids) | marine-snow.turbulence | flux | ×0.3 |
| Medium (mids) | bait-ball.wave | motion | ×0.6 |
| Medium (mids) | bait-ball.brightness | body | ×0.2 |
| Medium (mids) | mantas.pulse | swell | ×0.6 |
| Medium (mids) | hunter.brightness | body | ×0.18 |
| Fine (treble) | sparks.brightness | detail | ×0.45 |
| Fine (treble) | marine-snow.brightness | detail | ×0.25 |
| Beat | anglerfish.brightness | accent | ×0.3 |
| Beat | lanterns.wave | accent | ×0.8 |
| Song structure | sparks.brightness | intensity | ×0.3 |
| Song structure | sparks.density | calm | ×-0.35 |
| Song structure | marine-snow.density | calm | ×-0.3 |
| Song structure | sky.exposure | intensity | ×0.12 |
| Song structure | hammerheads.pulse | intensity | ×0.7 |

| When | What | Limits |
|---|---|---|
| music peak | lanterns reveal {"hold":16} | cooldown 90 s |
| music section | moon-shafts.intensity swells ×0.5 | cooldown 30 s |
| every 70–130 s | manta-pass pass | group deep, cooldown 24 s |

Measured on "What Rises at Night" (84 BPM, first 194 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| no light from above | intro | 0.12 | 0.74 / 1.00 | 0.59 / 0.86 | 0.09 / 0.46 | 0.14 / 0.20 | 0.00 / 0.00 | 0.82 / 0.99 | 0 |
| the first lights | verse | 0.30 | 0.40 / 0.66 | 0.58 / 0.82 | 0.41 / 0.72 | 0.29 / 0.31 | 0.00 / 0.00 | 0.83 / 0.97 | 0 |
| the long climb | verse | 0.46 | 0.52 / 0.76 | 0.55 / 0.69 | 0.49 / 0.77 | 0.40 / 0.43 | 0.19 / 0.67 | 0.58 / 0.77 | 21 |
| a mile of water | build | 0.62 | 0.62 / 0.75 | 0.55 / 0.72 | 0.47 / 0.79 | 0.48 / 0.54 | 0.70 / 0.82 | 0.43 / 0.53 | 31.5 |
| what rises at night | drop | 0.84 | 0.62 / 0.71 | 0.52 / 0.67 | 0.49 / 0.74 | 0.71 / 0.72 | 0.00 / 0.00 | 0.02 / 0.06 | 73.5 |
| hanging in the dark | break | 0.20 | 0.43 / 0.80 | 0.31 / 0.72 | 0.07 / 0.26 | 0.30 / 0.57 | 0.19 / 0.67 | 0.79 / 0.96 | 0 |
| the whole sea climbs | drop | 0.90 | 0.63 / 0.72 | 0.55 / 0.70 | 0.54 / 0.79 | 0.70 / 0.76 | 0.00 / 0.00 | 0.10 / 0.48 | 72.2 |
| sinking with the dawn | outro | 0.24 | 0.49 / 0.64 | 0.25 / 0.41 | 0.22 / 0.44 | 0.43 / 0.71 | 0.00 / 0.00 | 0.60 / 0.79 | 5.3 |
| **whole track** | | | 0.56 / 0.73 | 0.50 / 0.71 | 0.40 / 0.74 | 0.51 / 0.75 | 0.09 / 0.52 | 0.40 / 0.94 | 38.9 |

## Coral Shallows (`coral-shallows`)

Lagoon: the bass swells the light falling through the water and warms the sand, the mids move the bubbles, the treble lights the glitter in the water, and the sections open and close the rays.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sun-shafts.intensity | swell | ×0.35 |
| Large (bass, slow) | seafloor.glow | body | ×0.25 |
| Medium (mids) | bubbles.speed | motion | ×0.3 |
| Medium (mids) | glitter.turbulence | flux | ×0.4 |
| Fine (treble) | glitter.brightness | detail | ×0.45 |
| Song structure | sun-shafts.intensity | intensity | ×0.3 |
| Song structure | glitter.brightness | intensity | ×0.3 |
| Song structure | sky.glow | intensity | ×0.15 |

Measured on "Sunlit Shoal" (112 BPM, first 146 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| light on the sand | intro | 0.22 | 0.81 / 0.99 | 0.83 / 0.93 | 0.66 / 0.82 | 0.19 / 0.32 | 0.00 / 0.00 | 0.73 / 0.90 | 35 |
| the shoal | verse | 0.44 | 0.66 / 0.80 | 0.47 / 0.77 | 0.58 / 0.81 | 0.46 / 0.48 | 0.00 / 0.00 | 0.46 / 0.68 | 63 |
| they turn as one | verse | 0.55 | 0.63 / 0.69 | 0.49 / 0.68 | 0.54 / 0.74 | 0.53 / 0.54 | 0.18 / 0.63 | 0.28 / 0.36 | 59.5 |
| a shadow overhead | build | 0.66 | 0.57 / 0.68 | 0.50 / 0.66 | 0.49 / 0.67 | 0.55 / 0.57 | 0.67 / 0.78 | 0.24 / 0.26 | 56 |
| sunlit shoal | drop | 0.88 | 0.61 / 0.69 | 0.51 / 0.70 | 0.53 / 0.68 | 0.71 / 0.73 | 0.00 / 0.00 | 0.02 / 0.07 | 59.5 |
| under the manta | break | 0.24 | 0.45 / 0.55 | 0.46 / 0.64 | 0.24 / 0.57 | 0.41 / 0.65 | 0.18 / 0.63 | 0.64 / 0.77 | 35 |
| silver turn | drop | 0.93 | 0.64 / 0.71 | 0.51 / 0.71 | 0.55 / 0.74 | 0.70 / 0.76 | 0.00 / 0.00 | 0.11 / 0.52 | 61.3 |
| the light moves on | outro | 0.30 | 0.52 / 0.59 | 0.36 / 0.59 | 0.25 / 0.41 | 0.55 / 0.73 | 0.00 / 0.00 | 0.54 / 0.69 | 63 |
| **whole track** | | | 0.61 / 0.72 | 0.51 / 0.74 | 0.50 / 0.73 | 0.57 / 0.75 | 0.08 / 0.48 | 0.28 / 0.73 | 56 |

## Mirror Flats (`mirror-flats`)

Salt flat at dawn: the bass breathes in the sun and the glow on the horizon, the mids drift the motes, the treble lights them, and the sections thicken and thin the cloud.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.disc | swell | ×0.2 |
| Large (bass, slow) | sky.glow | body | ×0.2 |
| Medium (mids) | motes.speed | motion | ×0.3 |
| Medium (mids) | motes.turbulence | flux | ×0.4 |
| Fine (treble) | motes.brightness | detail | ×0.45 |
| Song structure | sky.nebula | intensity | ×0.25 |
| Song structure | high-cloud.opacity | intensity | ×0.15 |
| Song structure | motes.brightness | intensity | ×0.3 |

Measured on "First Light" (76 BPM, first 202 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| before the sun | intro | 0.14 | 0.53 / 0.74 | 0.65 / 0.95 | 0.49 / 0.76 | 0.15 / 0.21 | 0.00 / 0.00 | 0.84 / 0.98 | 0 |
| the flat fills with sky | verse | 0.32 | 0.56 / 0.94 | 0.47 / 0.72 | 0.35 / 0.71 | 0.31 / 0.33 | 0.00 / 0.00 | 0.78 / 0.94 | 9.5 |
| long clouds | verse | 0.46 | 0.62 / 0.74 | 0.56 / 0.74 | 0.54 / 0.75 | 0.44 / 0.47 | 0.20 / 0.68 | 0.50 / 0.71 | 38 |
| the rim of the sun | build | 0.62 | 0.55 / 0.66 | 0.56 / 0.69 | 0.51 / 0.70 | 0.53 / 0.56 | 0.84 / 1.00 | 0.29 / 0.41 | 33.2 |
| first light | drop | 0.84 | 0.56 / 0.65 | 0.49 / 0.67 | 0.53 / 0.71 | 0.66 / 0.68 | 0.00 / 0.00 | 0.02 / 0.09 | 42.8 |
| the whole sky, twice | break | 0.22 | 0.50 / 0.69 | 0.47 / 0.69 | 0.27 / 0.61 | 0.33 / 0.53 | 0.20 / 0.68 | 0.73 / 0.84 | 4.7 |
| full morning | drop | 0.90 | 0.57 / 0.67 | 0.52 / 0.72 | 0.56 / 0.75 | 0.64 / 0.72 | 0.01 / 0.00 | 0.17 / 0.71 | 52.2 |
| day | outro | 0.26 | 0.45 / 0.66 | 0.31 / 0.64 | 0.19 / 0.49 | 0.41 / 0.65 | 0.00 / 0.00 | 0.61 / 0.78 | 4.7 |
| **whole track** | | | 0.55 / 0.70 | 0.51 / 0.72 | 0.45 / 0.71 | 0.48 / 0.68 | 0.16 / 0.75 | 0.41 / 0.84 | 28.2 |

## Savanna Dawn (`savanna-dawn`)

Savanna: the bass warms the horizon and the rising sun, the mids drive the wind that combs the long grass and carries the dust, the treble turns the blades to catch the light, a build gets the wind up before the plain wakes, and the quiet passages belong to the fireflies. Tuned against the drives of "The Plain Wakes" (calm 0.71 in its opening and 0.63 in its break, tension 0.78 in its build, intensity 0.72 in its two drops).

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.glow | body | ×0.2 |
| Large (bass, slow) | sky.disc | swell | ×0.18 |
| Medium (mids) | grass.wind | motion | ×0.35 |
| Medium (mids) | dust.speed | motion | ×0.5 |
| Medium (mids) | dust.turbulence | flux | ×0.4 |
| Fine (treble) | grass.sheen | detail | ×0.3 |
| Fine (treble) | dust.brightness | detail | ×0.4 |
| Fine (treble) | fireflies.activity | calm | ×0.45 |
| Song structure | dust.brightness | intensity | ×0.3 |
| Song structure | cloud.opacity | intensity | ×0.12 |
| Song structure | grass.wind | tension | ×0.3 |

| When | What | Limits |
|---|---|---|
| music drop | sky.glow swells ×0.5 | cooldown 30 s |
| music drop | a wave through the world (0.5) | cooldown 45 s |
| every 80–150 s | lion clip {"clip":"Roar","fade":0.5,"halt":true} | group plain, cooldown 40 s |
| every 80–150 s | zebras clip {"clip":"Idle02","fade":0.5,"halt":true,"instances":"random"} | group plain, cooldown 30 s |
| every 80–150 s | zebras-bolting pass | group plain, cooldown 40 s |

Class overrides: `sky.disc` → none, `sky.stars` → none, `cloud.opacity` → none, `fireflies.brightness` → none, `fireflies.activity` → none.

Measured on "The Plain Wakes" (104 BPM, first 194 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| before the light | intro | 0.20 | 0.76 / 0.91 | 0.69 / 0.96 | 0.57 / 0.81 | 0.30 / 0.39 | 0.00 / 0.00 | 0.71 / 0.86 | 65 |
| dark shapes, walking | verse | 0.38 | 0.55 / 0.63 | 0.51 / 0.65 | 0.53 / 0.75 | 0.43 / 0.45 | 0.00 / 0.00 | 0.51 / 0.63 | 65 |
| the first birds | verse | 0.50 | 0.59 / 0.65 | 0.56 / 0.69 | 0.54 / 0.78 | 0.51 / 0.53 | 0.09 / 0.44 | 0.32 / 0.43 | 68.3 |
| the rim of the sun | build | 0.66 | 0.55 / 0.61 | 0.56 / 0.69 | 0.59 / 0.77 | 0.59 / 0.61 | 0.78 / 0.97 | 0.16 / 0.27 | 65 |
| the plain wakes | drop | 0.88 | 0.58 / 0.65 | 0.53 / 0.66 | 0.53 / 0.74 | 0.72 / 0.74 | 0.00 / 0.00 | 0.01 / 0.02 | 68.3 |
| giraffes, standing very still | break | 0.24 | 0.57 / 0.68 | 0.55 / 0.69 | 0.49 / 0.71 | 0.44 / 0.63 | 0.18 / 0.64 | 0.63 / 0.70 | 55.2 |
| everything that walks | drop | 0.94 | 0.60 / 0.67 | 0.53 / 0.68 | 0.56 / 0.77 | 0.72 / 0.77 | 0.00 / 0.00 | 0.08 / 0.37 | 66.6 |
| the day begins | outro | 0.30 | 0.53 / 0.63 | 0.45 / 0.63 | 0.43 / 0.62 | 0.54 / 0.72 | 0.00 / 0.00 | 0.55 / 0.69 | 58.5 |
| **whole track** | | | 0.59 / 0.68 | 0.55 / 0.70 | 0.54 / 0.76 | 0.57 / 0.76 | 0.11 / 0.62 | 0.29 / 0.70 | 65.3 |

## Frozen Kingdom (`frozen-kingdom`)

Ice: the bass breathes slowly as light inside the glacier and in the cracks of the lake, the treble glints in the snow crystals and the stars, strong sections lift the aurora and set it moving, and the wind over the ice follows the energy.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | ice.glow | swell | ×0.3 |
| Large (bass, slow) | front.glow | swell | ×0.3 |
| Large (bass, slow) | sky.aurora | swell | ×0.16 |
| Medium (mids) | ice.drift | energy | ×0.25 |
| Medium (mids) | sky.pace | motion | ×0.5 |
| Medium (mids) | snowfall.speed | energy | ×0.2 |
| Fine (treble) | ice.sparkle | shimmer | ×0.8 |
| Fine (treble) | sky.starlight | detail | ×0.25 |
| Fine (treble) | snowfall.brightness | detail | ×0.3 |
| Song structure | front.glow | intensity | ×0.18 |
| Song structure | sky.aurora | intensity | ×0.3 |
| Song structure | sky.glow | intensity | ×0.16 |
| Song structure | snowfall.brightness | intensity | ×0.3 |
| Song structure | snowfall.turbulence | intensity | ×0.5 |
| Song structure | snowfall.density | intensity | ×0.25 |
| Song structure | snowfall.density | calm | ×-0.35 |

| When | What | Limits |
|---|---|---|
| music drop | sky.aurora swells ×0.7 | cooldown 40 s |
| music build | ice.drift swells ×0.5 | cooldown 40 s |
| music accent | snowfall.brightness swells ×0.6 | chance 0.3, cooldown 5 s |
| every 55–110 s | snowy-owl pass | group visitors, cooldown 20 s |

Measured on "Glass Meridian" (76 BPM, first 164 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| still air | intro | 0.15 | 0.49 / 0.74 | 0.62 / 0.93 | 0.42 / 0.74 | 0.18 / 0.23 | 0.00 / 0.00 | 0.98 / 1.00 | 0 |
| frost lines | verse | 0.42 | 0.58 / 0.75 | 0.51 / 0.65 | 0.43 / 0.77 | 0.38 / 0.41 | 0.10 / 0.48 | 0.61 / 0.75 | 20.2 |
| gathering | build | 0.62 | 0.22 / 0.50 | 0.55 / 0.66 | 0.50 / 0.79 | 0.46 / 0.49 | 0.71 / 0.84 | 0.46 / 0.57 | 38 |
| aurora | drop | 0.82 | 0.57 / 0.71 | 0.53 / 0.67 | 0.43 / 0.73 | 0.64 / 0.66 | 0.00 / 0.00 | 0.04 / 0.15 | 39.2 |
| thaw | break | 0.25 | 0.34 / 0.58 | 0.54 / 0.66 | 0.29 / 0.69 | 0.31 / 0.51 | 0.00 / 0.00 | 0.77 / 0.91 | 0 |
| **whole track** | | | 0.50 / 0.73 | 0.54 / 0.68 | 0.41 / 0.75 | 0.42 / 0.65 | 0.09 / 0.58 | 0.51 / 0.99 | 21.2 |

## Sundog Coast (`sundog-coast`)

Diamond dust: the bass breathes in the soft light of the arcs and in the black water, the mids drive the snow over the ice and the smoke out of the leads, the treble glitters in the crystals, and at the peak of the music the sundogs kindle by themselves.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.display | body | ×0.3 |
| Large (bass, slow) | sky.glow | swell | ×0.12 |
| Large (bass, slow) | sky.aurora | swell | ×0.4 |
| Large (bass, slow) | ice.water | swell | ×0.25 |
| Large (bass, slow) | ice.air | body | ×0.3 |
| Medium (mids) | sea-smoke.brightness | motion | ×0.3 |
| Medium (mids) | spindrift.speed | motion | ×0.35 |
| Medium (mids) | spindrift.brightness | flux | ×0.3 |
| Medium (mids) | display.pace | motion | ×0.25 |
| Fine (treble) | display.glitter | detail | ×0.35 |
| Fine (treble) | dust.glitter | shimmer | ×0.5 |
| Fine (treble) | sky.stars | shimmer | ×0.25 |
| Beat | dust.brightness | accent | ×0.22 |
| Song structure | sea-smoke.height | intensity | ×0.18 |
| Song structure | spindrift.snake | tension | ×0.35 |
| Song structure | spindrift.density | calm | ×-0.35 |
| Song structure | display.brightness | intensity | ×0.25 |
| Song structure | display.glitter | release | ×0.3 |

| When | What | Limits |
|---|---|---|
| music peak | display burst {"steps":3,"strength":0.7} | cooldown 60 s |
| every 48–95 s | display burst {"steps":1,"strength":0.6} | group air, cooldown 30 s |
| every 26–55 s | spindrift.speed swells ×0.8 | group wind, cooldown 16 s |
| every 40–80 s | sea-smoke.brightness swells ×0.55 | group wind, cooldown 20 s |
| music section | sky.aurora swells ×0.9 | cooldown 30 s |
| music build | spindrift.brightness swells ×0.5 | cooldown 24 s |
| music drop | a wave through the world (0.45) | cooldown 30 s |
| every 75–150 s | whale burst | cooldown 45 s |
| clear>=4 | whale burst {"wait":4.5} | cooldown 20 s |
| clear>=2 | adelies.glow swells ×0.6 | cooldown 8 s |
| clear>=3 | seals.glow swells ×0.6 | cooldown 8 s |
| every 70–140 s | petrels pass | cooldown 40 s |

Class overrides: `sky.display` → light, `sky.aurora` → light, `ice.water` → light, `ice.air` → light, `display.brightness` → light, `display.glitter` → particles, `display.pace` → motion, `dust.glitter` → particles, `sea-smoke.brightness` → atmosphere, `sea-smoke.height` → motion, `spindrift.speed` → motion, `spindrift.snake` → motion, `spindrift.brightness` → atmosphere.

Measured on "Three Suns" (142 BPM, first 193 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| forty below, and no wind | intro | 0.16 | 0.65 / 0.77 | 0.77 / 0.98 | 0.64 / 0.88 | 0.22 / 0.33 | 0.00 / 0.00 | 0.72 / 0.87 | 65.1 |
| one low sun | verse | 0.32 | 0.62 / 0.88 | 0.54 / 0.73 | 0.43 / 0.72 | 0.42 / 0.45 | 0.00 / 0.00 | 0.53 / 0.69 | 85.8 |
| and one on either side | verse | 0.48 | 0.56 / 0.65 | 0.55 / 0.73 | 0.49 / 0.77 | 0.51 / 0.54 | 0.07 / 0.35 | 0.33 / 0.48 | 97.6 |
| the light climbs the dust | build | 0.64 | 0.59 / 0.72 | 0.59 / 0.69 | 0.52 / 0.78 | 0.59 / 0.63 | 0.67 / 0.76 | 0.18 / 0.25 | 88.8 |
| three suns | drop | 0.86 | 0.56 / 0.64 | 0.52 / 0.71 | 0.49 / 0.77 | 0.73 / 0.75 | 0.00 / 0.00 | 0.00 / 0.01 | 91.7 |
| how slowly it turns | break | 0.18 | 0.21 / 0.39 | 0.40 / 0.66 | 0.28 / 0.48 | 0.45 / 0.66 | 0.00 / 0.00 | 0.58 / 0.72 | 47.4 |
| only the images | bridge | 0.42 | 0.62 / 0.73 | 0.53 / 0.67 | 0.51 / 0.70 | 0.42 / 0.47 | 0.07 / 0.34 | 0.54 / 0.76 | 53.2 |
| the same stair, and the sun on it | build | 0.66 | 0.69 / 0.74 | 0.64 / 0.74 | 0.58 / 0.80 | 0.58 / 0.66 | 0.67 / 0.77 | 0.23 / 0.41 | 94.6 |
| the whole halo | drop | 0.93 | 0.57 / 0.65 | 0.52 / 0.68 | 0.49 / 0.75 | 0.77 / 0.79 | 0.00 / 0.00 | 0.00 / 0.00 | 91.7 |
| one sun | outro | 0.28 | 0.41 / 0.59 | 0.33 / 0.61 | 0.30 / 0.55 | 0.52 / 0.74 | 0.00 / 0.00 | 0.56 / 0.69 | 71.1 |
| **whole track** | | | 0.56 / 0.71 | 0.54 / 0.72 | 0.48 / 0.75 | 0.58 / 0.78 | 0.09 / 0.59 | 0.27 / 0.69 | 82.8 |

## Dawn Patrol (`dawn-patrol`)

The pilots listen to the music. With every phrase of it a burner roars somewhere and its balloon lights up like a lantern; when the piece breaks out, a dozen of them fire at once. The bass swells the flames and lifts the billows of the mist; stars, the lights of the city and the droplets in the air glitter with the treble. The cottonwoods sway with the melody.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | balloons.glow | body | ×0.32 |
| Large (bass, slow) | balloons.light | swell | ×0.08 |
| Large (bass, slow) | air.billows | swell | ×0.35 |
| Large (bass, slow) | mist.light | swell | ×0.14 |
| Large (bass, slow) | droplets.wisps | swell | ×0.25 |
| Large (bass, slow) | bosque.light | body | ×0.1 |
| Medium (mids) | air.wind | motion | ×0.6 |
| Medium (mids) | droplets.stir | motion | ×0.7 |
| Medium (mids) | bosque.sway | detail | ×0.7 |
| Fine (treble) | droplets.brightness | shimmer | ×0.8 |
| Fine (treble) | mountains.city | shimmer | ×0.5 |
| Fine (treble) | sky.stars | shimmer | ×0.6 |
| Beat | balloons.glow | beat | ×0.1 |
| Song structure | sky.cloud | intensity | ×0.25 |

| When | What | Limits |
|---|---|---|
| music drop | balloons burst {"count":12,"hold":6} | cooldown 20 s |
| music peak | balloons burst {"count":8,"hold":5} | cooldown 30 s |
| music section | balloons burst {"count":3,"hold":4.5} | cooldown 12 s |
| music phrase | balloons burst {"count":1,"hold":3.5} | cooldown 7 s |
| combo>=4 | balloons burst {"count":4,"hold":4} | cooldown 6 s |
| every 18–40 s | balloons burst {"count":2,"hold":5} | cooldown 10 s |

Class overrides: `air.wind` → motion, `air.billows` → motion, `balloons.glow` → light, `balloons.light` → light, `bosque.sway` → motion, `bosque.light` → light, `droplets.brightness` → particles, `droplets.stir` → particles, `droplets.wisps` → atmosphere, `mist.light` → atmosphere, `mountains.city` → light, `sky.cloud` → atmosphere, `sky.stars` → light.

Measured on "Lighter than Air" (96 BPM, first 210 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| before first light | intro | 0.20 | 0.64 / 0.97 | 0.63 / 0.93 | 0.37 / 0.73 | 0.20 / 0.25 | 0.00 / 0.00 | 0.84 / 0.93 | 0 |
| the crew sets up | verse | 0.38 | 0.52 / 0.73 | 0.49 / 0.72 | 0.46 / 0.78 | 0.34 / 0.37 | 0.00 / 0.00 | 0.72 / 0.91 | 24 |
| the envelope stands up | verse | 0.52 | 0.59 / 0.73 | 0.54 / 0.69 | 0.52 / 0.80 | 0.48 / 0.50 | 0.19 / 0.65 | 0.41 / 0.58 | 48 |
| hands off | build | 0.68 | 0.57 / 0.67 | 0.56 / 0.68 | 0.56 / 0.72 | 0.56 / 0.60 | 0.80 / 0.99 | 0.22 / 0.32 | 45 |
| lift-off | drop | 0.88 | 0.62 / 0.71 | 0.52 / 0.68 | 0.46 / 0.69 | 0.71 / 0.72 | 0.00 / 0.00 | 0.01 / 0.03 | 57 |
| the wind aloft | break | 0.24 | 0.35 / 0.59 | 0.51 / 0.68 | 0.21 / 0.62 | 0.32 / 0.56 | 0.19 / 0.65 | 0.76 / 0.93 | 0 |
| the sun behind the hills | build | 0.64 | 0.71 / 0.80 | 0.49 / 0.68 | 0.67 / 0.86 | 0.47 / 0.59 | 0.68 / 0.80 | 0.55 / 0.88 | 66 |
| the whole field | drop | 0.96 | 0.62 / 0.70 | 0.51 / 0.70 | 0.45 / 0.72 | 0.76 / 0.78 | 0.00 / 0.00 | 0.01 / 0.04 | 60 |
| a field somewhere south | outro | 0.26 | 0.43 / 0.67 | 0.46 / 0.66 | 0.14 / 0.37 | 0.36 / 0.65 | 0.00 / 0.00 | 0.72 / 0.88 | 0 |
| **whole track** | | | 0.56 / 0.72 | 0.52 / 0.70 | 0.42 / 0.72 | 0.52 / 0.77 | 0.14 / 0.69 | 0.38 / 0.90 | 36.6 |

## Open Arms (`open-arms`)

The city hears the music. Its lamps burn up with the bass, the farthest ones glitter with the treble, the cars go faster when it does; the stars twinkle, and the lagoon stirs. With every phrase somebody fires a shell over the water, a new part of the piece brings two, and when it breaks out four go up at once and the floodlight of the statue changes its colour. Once the sun is up the shells wait for the player's lines.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | city.lamps | body | ×0.3 |
| Large (bass, slow) | city.windows | swell | ×0.22 |
| Large (bass, slow) | city.mirror | swell | ×0.2 |
| Large (bass, slow) | lamps.light | body | ×0.25 |
| Large (bass, slow) | summit.back | swell | ×0.28 |
| Large (bass, slow) | summit.side | body | ×0.12 |
| Large (bass, slow) | fireworks.light | swell | ×0.15 |
| Medium (mids) | city.shimmer | motion | ×0.6 |
| Medium (mids) | lamps.pace | motion | ×0.6 |
| Medium (mids) | wood.sway | detail | ×0.7 |
| Fine (treble) | lamps.twinkle | shimmer | ×0.9 |
| Fine (treble) | summit.posts | shimmer | ×0.25 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Beat | city.lamps | beat | ×0.08 |
| Song structure | sky.cloud | intensity | ×0.2 |

| When | What | Limits |
|---|---|---|
| music drop | fireworks burst {"count":4} | cooldown 20 s |
| music peak | fireworks burst {"count":3} | cooldown 30 s |
| music section | fireworks burst {"count":2} | cooldown 12 s |
| music phrase | fireworks burst {"count":1} | cooldown 9 s |
| music drop | summit show | cooldown 20 s |
| every 24–50 s | fireworks burst {"count":1} | cooldown 14 s |

Class overrides: `air.lamps` → light, `air.windows` → light, `air.floods` → light, `sky.exposure` → atmosphere, `sky.cloud` → atmosphere, `sky.starlight` → light, `city.exposure` → light, `city.lamps` → light, `city.windows` → light, `city.glow` → light, `city.mirror` → light, `city.shimmer` → motion, `lamps.light` → light, `lamps.cars` → light, `lamps.twinkle` → light, `lamps.pace` → motion, `summit.exposure` → light, `summit.front` → light, `summit.side` → light, `summit.back` → light, `summit.posts` → light, `summit.shine` → light, `wood.light` → light, `wood.sway` → motion, `fireworks.light` → particles, `fireworks.glow` → light, `fireworks.smoke` → atmosphere.

Measured on "Open Arms" (100 BPM, first 211 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| an hour before midnight | intro | 0.20 | 0.59 / 0.95 | 0.58 / 0.92 | 0.55 / 0.73 | 0.23 / 0.29 | 0.00 / 0.00 | 0.80 / 0.93 | 15.6 |
| over the lagoon | verse | 0.40 | 0.59 / 0.67 | 0.52 / 0.71 | 0.57 / 0.74 | 0.41 / 0.43 | 0.00 / 0.00 | 0.55 / 0.74 | 45.3 |
| the streets fill up | verse | 0.56 | 0.57 / 0.65 | 0.57 / 0.67 | 0.47 / 0.76 | 0.51 / 0.53 | 0.18 / 0.65 | 0.33 / 0.47 | 53.1 |
| ten, nine, eight | build | 0.70 | 0.54 / 0.73 | 0.51 / 0.71 | 0.50 / 0.77 | 0.54 / 0.58 | 0.68 / 0.80 | 0.25 / 0.28 | 37.5 |
| midnight | drop | 0.90 | 0.58 / 0.67 | 0.55 / 0.66 | 0.51 / 0.71 | 0.72 / 0.74 | 0.00 / 0.00 | 0.01 / 0.04 | 65.6 |
| seen from the mountain | break | 0.22 | 0.50 / 0.72 | 0.51 / 0.68 | 0.25 / 0.65 | 0.34 / 0.62 | 0.18 / 0.64 | 0.73 / 0.89 | 0 |
| the way down | build | 0.68 | 0.71 / 0.79 | 0.58 / 0.70 | 0.69 / 0.95 | 0.47 / 0.62 | 0.68 / 0.80 | 0.55 / 0.86 | 68.7 |
| a new year | drop | 0.98 | 0.57 / 0.65 | 0.53 / 0.66 | 0.45 / 0.72 | 0.80 / 0.82 | 0.00 / 0.00 | 0.01 / 0.02 | 95.3 |
| the first light | outro | 0.24 | 0.47 / 0.66 | 0.45 / 0.60 | 0.32 / 0.63 | 0.39 / 0.68 | 0.00 / 0.00 | 0.68 / 0.81 | 15.6 |
| **whole track** | | | 0.57 / 0.71 | 0.53 / 0.70 | 0.48 / 0.73 | 0.53 / 0.81 | 0.10 / 0.60 | 0.37 / 0.83 | 50 |

## Ten Thousand Li (`ten-thousand-li`)

The Wall hears the music. The torches burn up with the bass and tremble with the beat, the wind in the leaves blows as strongly as the piece does, the stars glitter with the treble, and the mist rises with its great swells. When the music breaks out or turns to a new part, a gust runs along the whole Wall. The signal fires are the player's alone: they burn for cleared lines and for nothing else.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | wall.torches | body | ×0.3 |
| Large (bass, slow) | wall.exposure | swell | ×0.1 |
| Large (bass, slow) | beacons.light | body | ×0.25 |
| Large (bass, slow) | air.mist | swell | ×0.5 |
| Medium (mids) | air.wind | motion | ×0.55 |
| Fine (treble) | wall.glitter | detail | ×0.7 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Beat | wall.torches | beat | ×0.1 |
| Beat | beacons.light | beat | ×0.1 |
| Song structure | sky.cloud | intensity | ×0.2 |

| When | What | Limits |
|---|---|---|
| music drop | air burst {"strength":1.3} | cooldown 20 s |
| music section | air burst {"strength":0.9} | cooldown 16 s |
| every 18–40 s | air burst {"strength":0.6} | cooldown 12 s |

Class overrides: `air.lamps` → light, `air.wind` → motion, `air.mist` → atmosphere, `sky.exposure` → atmosphere, `sky.cloud` → atmosphere, `sky.starlight` → light, `wall.exposure` → light, `wall.torches` → light, `wall.fires` → light, `wall.sway` → motion, `wall.glitter` → motion, `beacons.light` → particles, `beacons.smoke` → atmosphere, `leaves.light` → light.

Measured on "Ten Thousand Li" (84 BPM, first 240 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the first watch | intro | 0.18 | 0.68 / 0.89 | 0.75 / 0.97 | 0.35 / 0.78 | 0.17 / 0.24 | 0.00 / 0.00 | 0.80 / 0.95 | 0 |
| torches | verse | 0.36 | 0.51 / 0.72 | 0.46 / 0.68 | 0.49 / 0.76 | 0.34 / 0.37 | 0.00 / 0.00 | 0.70 / 0.87 | 23.6 |
| the next tower | verse | 0.52 | 0.61 / 0.71 | 0.52 / 0.71 | 0.48 / 0.70 | 0.42 / 0.43 | 0.19 / 0.67 | 0.53 / 0.62 | 5.3 |
| something moves in the valley | build | 0.70 | 0.64 / 0.75 | 0.51 / 0.69 | 0.51 / 0.72 | 0.56 / 0.64 | 0.82 / 1.00 | 0.25 / 0.50 | 44.6 |
| fire on every tower | drop | 0.90 | 0.59 / 0.66 | 0.53 / 0.66 | 0.44 / 0.66 | 0.65 / 0.68 | 0.00 / 0.00 | 0.01 / 0.03 | 10.5 |
| the moon goes down | break | 0.22 | 0.28 / 0.55 | 0.52 / 0.71 | 0.39 / 0.69 | 0.29 / 0.49 | 0.19 / 0.67 | 0.79 / 0.95 | 0 |
| the sky turns red | build | 0.72 | 0.70 / 0.79 | 0.53 / 0.72 | 0.52 / 0.71 | 0.56 / 0.64 | 0.82 / 1.00 | 0.28 / 0.83 | 49.9 |
| the sun on the Wall | drop | 0.98 | 0.61 / 0.66 | 0.53 / 0.66 | 0.41 / 0.66 | 0.72 / 0.74 | 0.00 / 0.00 | 0.00 / 0.00 | 28.9 |
| as far as one can see | outro | 0.26 | 0.27 / 0.53 | 0.37 / 0.63 | 0.27 / 0.56 | 0.35 / 0.58 | 0.00 / 0.00 | 0.71 / 0.87 | 15.8 |
| **whole track** | | | 0.55 / 0.72 | 0.52 / 0.69 | 0.43 / 0.69 | 0.51 / 0.72 | 0.20 / 0.83 | 0.35 / 0.88 | 20.8 |

## Moving Sands (`moving-sands`)

Desert: the bass lifts the dune ripples and the blowing sand, the mids pace the caravan, the treble glitters in the sand, percussive accents throw short sand bursts and builds raise the wind.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | dunes.ripple | body | ×0.35 |
| Large (bass, slow) | blowing-sand.turbulence | body | ×0.49 |
| Large (bass, slow) | sky.glow | swell | ×0.168 |
| Medium (mids) | camel-caravan.pace | motion | ×0.25 |
| Medium (mids) | camel-caravan.brightness | motion | ×0.2 |
| Fine (treble) | blowing-sand.brightness | detail | ×0.4 |
| Fine (treble) | dunes.sparkle | shimmer | ×0.7 |
| Song structure | blowing-sand.density | intensity | ×0.35 |
| Song structure | dunes.light | tension | ×0.15 |
| Song structure | blowing-sand.brightness | intensity | ×0.3 |
| Song structure | blowing-sand.density | calm | ×-0.35 |
| Song structure | dunes.light | intensity | ×0.12 |

| When | What | Limits |
|---|---|---|
| music accent | blowing-sand.brightness swells ×0.5 | chance 0.35, cooldown 4 s |
| music build | blowing-sand.turbulence swells ×0.9 | cooldown 40 s |
| music drop | a wave through the world (0.5) | cooldown 40 s |
| music peak | meteors burst {"count":2} | cooldown 60 s |
| every 40–90 s | meteors burst {"count":1} | cooldown 20 s |

Measured on "Caravan of Embers" (94 BPM, first 133 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| mirage | intro | 0.20 | 0.66 / 0.95 | 0.60 / 0.93 | 0.50 / 0.83 | 0.24 / 0.30 | 0.00 / 0.00 | 0.88 / 1.00 | 26.4 |
| caravan | verse | 0.45 | 0.56 / 0.72 | 0.52 / 0.65 | 0.53 / 0.75 | 0.44 / 0.47 | 0.09 / 0.46 | 0.48 / 0.69 | 49.9 |
| rising wind | build | 0.65 | 0.49 / 0.78 | 0.56 / 0.68 | 0.59 / 0.74 | 0.50 / 0.54 | 0.68 / 0.80 | 0.37 / 0.42 | 41.1 |
| dune sea | drop | 0.85 | 0.56 / 0.66 | 0.55 / 0.68 | 0.54 / 0.70 | 0.66 / 0.68 | 0.00 / 0.00 | 0.03 / 0.11 | 41.1 |
| oasis | break | 0.30 | 0.42 / 0.71 | 0.47 / 0.63 | 0.20 / 0.41 | 0.35 / 0.57 | 0.00 / 0.00 | 0.70 / 0.83 | 0 |
| **whole track** | | | 0.55 / 0.78 | 0.54 / 0.68 | 0.48 / 0.73 | 0.47 / 0.67 | 0.08 / 0.56 | 0.43 / 0.83 | 35.3 |

## Crane Castle (`crane-castle`)

The castle hears the music. The lanterns under the trees breathe with it and brighten on its great swells, the guard's fire burns with the bass, the wind in the blossom blows as strongly as the piece does, and more petals fall in its fast parts. When the music breaks out, and more softly at a new part, light runs through the garden to the foot of the keep, as it does for cleared lines.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | castle.lanterns | swell | ×0.4 |
| Large (bass, slow) | castle.fires | body | ×0.3 |
| Large (bass, slow) | air.halo | swell | ×0.22 |
| Medium (mids) | air.watch | body | ×0.24 |
| Medium (mids) | air.wind | motion | ×0.55 |
| Fine (treble) | castle.glitter | detail | ×0.7 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Beat | castle.lanterns | beat | ×0.08 |
| Song structure | petals.density | energy | ×0.35 |
| Song structure | sky.cloud | intensity | ×0.2 |

| When | What | Limits |
|---|---|---|
| music drop | air burst {"strength":1} | cooldown 20 s |
| music section | air burst {"strength":0.6} | cooldown 24 s |

Class overrides: `air.lamps` → light, `air.castle` → light, `air.watch` → light, `air.wind` → motion, `air.halo` → atmosphere, `sky.exposure` → atmosphere, `sky.cloud` → atmosphere, `sky.starlight` → light, `castle.exposure` → light, `castle.lanterns` → light, `castle.fires` → light, `castle.watch` → light, `castle.sway` → motion, `castle.glitter` → motion, `fire.light` → light, `petals.light` → light, `petals.density` → particles.

Measured on "Crane Castle" (88 BPM, first 229 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the drum tower | intro | 0.18 | 0.70 / 0.93 | 0.74 / 0.94 | 0.23 / 0.86 | 0.18 / 0.26 | 0.00 / 0.00 | 0.79 / 0.95 | 11 |
| moonlight on the walls | verse | 0.36 | 0.54 / 0.74 | 0.44 / 0.89 | 0.57 / 0.76 | 0.39 / 0.43 | 0.00 / 0.00 | 0.61 / 0.85 | 66 |
| a shadow on the ridge | verse | 0.54 | 0.62 / 0.72 | 0.53 / 0.69 | 0.48 / 0.70 | 0.47 / 0.49 | 0.19 / 0.66 | 0.40 / 0.45 | 27.5 |
| up the wall | build | 0.70 | 0.59 / 0.70 | 0.52 / 0.71 | 0.50 / 0.73 | 0.58 / 0.64 | 0.81 / 1.00 | 0.19 / 0.42 | 55 |
| the castle wakes | drop | 0.88 | 0.60 / 0.70 | 0.54 / 0.69 | 0.40 / 0.64 | 0.64 / 0.66 | 0.00 / 0.00 | 0.03 / 0.06 | 20.6 |
| petals on the moat | break | 0.24 | 0.35 / 0.78 | 0.49 / 0.72 | 0.37 / 0.77 | 0.36 / 0.57 | 0.19 / 0.66 | 0.68 / 0.79 | 33 |
| the last roof | build | 0.74 | 0.64 / 0.74 | 0.54 / 0.72 | 0.58 / 0.75 | 0.59 / 0.70 | 0.81 / 1.00 | 0.25 / 0.70 | 57.8 |
| the sun on the keep | drop | 0.97 | 0.58 / 0.67 | 0.52 / 0.68 | 0.37 / 0.78 | 0.73 / 0.76 | 0.00 / 0.00 | 0.00 / 0.00 | 44 |
| nobody was here | outro | 0.24 | 0.29 / 0.56 | 0.30 / 0.62 | 0.28 / 0.53 | 0.37 / 0.63 | 0.00 / 0.00 | 0.70 / 0.87 | 33 |
| **whole track** | | | 0.55 / 0.72 | 0.51 / 0.72 | 0.42 / 0.73 | 0.53 / 0.74 | 0.19 / 0.82 | 0.31 / 0.78 | 38.8 |

## The Last Frontier (`last-frontier`)

Wild West: the bass drifts the dust, the mids stir the motes in the low sun, the treble catches them, phrases bring riders past and now and then the donkey speaks up.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | dust.drift | body | ×0.35 |
| Medium (mids) | motes-town.turbulence | motion | ×0.3 |
| Fine (treble) | motes-town.brightness | detail | ×0.35 |
| Fine (treble) | motes-right.brightness | detail | ×0.35 |
| Song structure | riders.pace | intensity | ×0.15 |
| Song structure | motes-right.brightness | intensity | ×0.3 |
| Song structure | motes-right.density | calm | ×-0.35 |
| Song structure | motes-town.brightness | intensity | ×0.3 |
| Song structure | motes-town.density | calm | ×-0.35 |

| When | What | Limits |
|---|---|---|
| music phrase | stallion pass | chance 0.3, cooldown 40 s |
| music drop | a wave through the world (0.4) | cooldown 45 s |
| every 60–120 s | stallion pass | group frontier, cooldown 20 s |
| every 60–120 s | donkey clip {"clip":"H_Neigh","speed":1} | group frontier, cooldown 20 s |

Measured on "Long Shadows" (84 BPM, first 240 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| golden hour | intro | 0.18 | 0.55 / 0.99 | 0.64 / 0.91 | 0.56 / 0.76 | 0.21 / 0.25 | 0.00 / 0.00 | 0.94 / 1.00 | 5.3 |
| main street | verse | 0.38 | 0.54 / 0.65 | 0.49 / 0.67 | 0.53 / 0.75 | 0.36 / 0.39 | 0.00 / 0.00 | 0.67 / 0.85 | 28.9 |
| riders on the ridge | verse | 0.50 | 0.58 / 0.67 | 0.53 / 0.68 | 0.52 / 0.72 | 0.44 / 0.46 | 0.19 / 0.67 | 0.49 / 0.59 | 23.6 |
| dust rising | build | 0.66 | 0.63 / 0.71 | 0.57 / 0.68 | 0.49 / 0.72 | 0.50 / 0.57 | 0.70 / 0.82 | 0.38 / 0.48 | 36.7 |
| the long ride | drop | 0.86 | 0.56 / 0.65 | 0.52 / 0.68 | 0.49 / 0.71 | 0.65 / 0.66 | 0.00 / 0.00 | 0.02 / 0.06 | 31.5 |
| campfire | break | 0.24 | 0.46 / 0.63 | 0.49 / 0.69 | 0.44 / 0.66 | 0.33 / 0.53 | 0.00 / 0.00 | 0.73 / 0.86 | 2.6 |
| blue hour | bridge | 0.42 | 0.54 / 0.63 | 0.55 / 0.68 | 0.48 / 0.70 | 0.38 / 0.40 | 0.19 / 0.67 | 0.62 / 0.76 | 7.9 |
| night rider | build | 0.70 | 0.69 / 0.74 | 0.54 / 0.66 | 0.54 / 0.77 | 0.54 / 0.62 | 0.70 / 0.82 | 0.33 / 0.57 | 47.2 |
| last light | drop | 0.92 | 0.55 / 0.66 | 0.52 / 0.67 | 0.49 / 0.70 | 0.68 / 0.70 | 0.00 / 0.00 | 0.01 / 0.02 | 31.5 |
| lanterns lit | outro | 0.30 | 0.39 / 0.71 | 0.45 / 0.66 | 0.29 / 0.51 | 0.41 / 0.64 | 0.00 / 0.00 | 0.60 / 0.77 | 0 |
| **whole track** | | | 0.55 / 0.68 | 0.53 / 0.70 | 0.49 / 0.71 | 0.49 / 0.68 | 0.10 / 0.61 | 0.40 / 0.88 | 22.5 |

## Tradewind Cove (`tradewind-cove`)

Tradewind Cove: the bass works the chop in the lagoon, the mids move the palms, sections lift the sky, and gulls and dolphins come by.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | cove.chop | body | ×0.35 |
| Large (bass, slow) | sky.glow | swell | ×0.14 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | palms.wind | motion | ×0.3 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music drop | a wave through the world (0.4) | cooldown 45 s |
| every 50–100 s | seagull pass | group visitors, cooldown 20 s |
| every 50–100 s | dolphins show {"seconds":2,"hold":20} | group visitors, cooldown 20 s |

Measured on "Trade Winds" (90 BPM, first 267 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| first light on the water | intro | 0.20 | 0.56 / 0.99 | 0.64 / 0.94 | 0.51 / 0.69 | 0.22 / 0.26 | 0.00 / 0.00 | 0.92 / 1.00 | 2.8 |
| tradewind | verse | 0.42 | 0.58 / 0.69 | 0.49 / 0.72 | 0.46 / 0.67 | 0.41 / 0.44 | 0.00 / 0.00 | 0.56 / 0.76 | 39.4 |
| outrigger | verse | 0.52 | 0.58 / 0.69 | 0.52 / 0.73 | 0.51 / 0.75 | 0.48 / 0.49 | 0.00 / 0.00 | 0.37 / 0.45 | 46.4 |
| reef shadow | bridge | 0.38 | 0.47 / 0.60 | 0.52 / 0.67 | 0.35 / 0.60 | 0.38 / 0.45 | 0.19 / 0.66 | 0.58 / 0.67 | 5.6 |
| gathering swell | build | 0.60 | 0.68 / 0.78 | 0.58 / 0.68 | 0.46 / 0.67 | 0.49 / 0.56 | 0.69 / 0.81 | 0.42 / 0.64 | 62 |
| open water | drop | 0.80 | 0.56 / 0.64 | 0.54 / 0.66 | 0.51 / 0.72 | 0.68 / 0.70 | 0.00 / 0.00 | 0.02 / 0.10 | 74.5 |
| siesta | break | 0.28 | 0.49 / 0.66 | 0.49 / 0.67 | 0.27 / 0.51 | 0.37 / 0.58 | 0.19 / 0.66 | 0.68 / 0.80 | 5.6 |
| long tide | drop | 0.78 | 0.58 / 0.67 | 0.53 / 0.68 | 0.50 / 0.73 | 0.65 / 0.70 | 0.00 / 0.00 | 0.10 / 0.46 | 80.2 |
| sundown drift | outro | 0.32 | 0.51 / 0.73 | 0.47 / 0.72 | 0.31 / 0.54 | 0.38 / 0.59 | 0.00 / 0.00 | 0.66 / 0.74 | 0 |
| **whole track** | | | 0.56 / 0.70 | 0.53 / 0.71 | 0.45 / 0.70 | 0.48 / 0.70 | 0.06 / 0.15 | 0.41 / 0.80 | 42.1 |

## Eternal City (`eternal-city`)

Rome keeps its feast to the music. The fire in the round temple breathes with the bass, the flames on the quays with the whole of the sound, and every phrase sends a wave of fire along both banks. The river runs livelier as the music does, its streaks of light and the stars glitter with the treble. When the music breaks out the altars flare up and the galley raises her oars; when it changes she rows away, and comes back later. By day gulls come past now and then.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | city.vesta | body | +0.9 |
| Large (bass, slow) | city.fires | swell | +0.7 |
| Large (bass, slow) | river.stir | swell | ×0.2 |
| Large (bass, slow) | sky.glow | swell | +0.12 |
| Large (bass, slow) | galley.billow | swell | ×0.7 |
| Medium (mids) | city.fires | motion | +0.45 |
| Medium (mids) | river.streaks | detail | ×0.35 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Fine (treble) | shore.lamps | shimmer | ×0.5 |
| Beat | city.vesta | beat | +0.22 |
| Song structure | river.stir | intensity | ×0.4 |
| Song structure | sky.way | intensity | ×0.35 |
| Song structure | smoke.thick | intensity | ×0.35 |

| When | What | Limits |
|---|---|---|
| music phrase | city burst | cooldown 6 s |
| music accent | city pass | cooldown 11 s |
| music drop | city pass | cooldown 30 s |
| music drop | galley show | cooldown 40 s |
| music section | galley pass | cooldown 30 s |
| clear>=4 | gulls-near pass | cooldown 10 s |
| combo>=4 | gulls-near pass | cooldown 20 s |
| every 35–70 s | gulls-near pass | cooldown 15 s |

Class overrides: `city.vesta` → light, `city.fires` → light, `river.stir` → motion, `river.streaks` → light, `sky.glow` → light, `sky.way` → light, `sky.starlight` → particles, `galley.billow` → motion, `smoke.thick` → atmosphere, `shore.lamps` → light.

Measured on "While You Live, Shine" (96 BPM, first 158 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| on the stone | intro | 0.22 | 0.61 / 0.75 | 0.63 / 0.81 | 0.65 / 0.87 | 0.27 / 0.37 | 0.00 / 0.00 | 0.72 / 0.87 | 64.1 |
| two pipes | verse | 0.38 | 0.61 / 0.88 | 0.55 / 0.71 | 0.46 / 0.69 | 0.36 / 0.38 | 0.00 / 0.00 | 0.65 / 0.68 | 0 |
| the drum of the feast | verse | 0.52 | 0.53 / 0.74 | 0.54 / 0.65 | 0.57 / 0.74 | 0.45 / 0.49 | 0.17 / 0.60 | 0.49 / 0.68 | 44 |
| up the stair | build | 0.64 | 0.47 / 0.70 | 0.47 / 0.66 | 0.48 / 0.75 | 0.53 / 0.56 | 0.73 / 0.89 | 0.28 / 0.36 | 56 |
| the whole city | drop | 0.86 | 0.58 / 0.75 | 0.53 / 0.65 | 0.53 / 0.70 | 0.68 / 0.70 | 0.01 / 0.00 | 0.02 / 0.10 | 54 |
| time asks for its due | break | 0.26 | 0.24 / 0.53 | 0.54 / 0.66 | 0.35 / 0.65 | 0.38 / 0.61 | 0.17 / 0.60 | 0.65 / 0.80 | 20 |
| the fires are lit again | build | 0.60 | 0.73 / 0.84 | 0.57 / 0.69 | 0.70 / 0.80 | 0.43 / 0.53 | 0.66 / 0.77 | 0.60 / 0.79 | 64 |
| shine | drop | 0.94 | 0.51 / 0.72 | 0.54 / 0.68 | 0.51 / 0.69 | 0.71 / 0.74 | 0.00 / 0.00 | 0.04 / 0.15 | 54 |
| the ashes | outro | 0.28 | 0.49 / 0.61 | 0.51 / 0.70 | 0.21 / 0.50 | 0.39 / 0.66 | 0.00 / 0.00 | 0.65 / 0.81 | 0 |
| **whole track** | | | 0.53 / 0.74 | 0.54 / 0.69 | 0.49 / 0.74 | 0.52 / 0.73 | 0.14 / 0.65 | 0.37 / 0.77 | 41.1 |

## Ancient Garden (`ancient-garden`)

The old cherry breathes with the music: the bass is a slow light within the crown, the energy is the wind in its branches, the treble glints on the pond and in the stars, phrases send a breeze through the blossom, and strong sections let more petals fall.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | cherry.glow | swell | ×0.4 |
| Large (bass, slow) | banks.fire | swell | ×0.14 |
| Large (bass, slow) | woods.lit | swell | ×0.16 |
| Large (bass, slow) | sky.glow | body | ×0.08 |
| Medium (mids) | cherry.breeze | energy | ×0.35 |
| Medium (mids) | pond.stirred | motion | ×0.4 |
| Medium (mids) | petals.speed | energy | ×0.25 |
| Fine (treble) | pond.sparkle | shimmer | ×0.7 |
| Fine (treble) | sky.starlight | detail | ×0.3 |
| Fine (treble) | petals.brightness | detail | ×0.25 |
| Song structure | cherry.glow | intensity | ×0.3 |
| Song structure | cherry.breeze | intensity | ×0.35 |
| Song structure | sky.glow | intensity | ×0.18 |
| Song structure | petals.brightness | intensity | ×0.2 |
| Song structure | petals.density | intensity | ×0.3 |
| Song structure | petals.density | calm | ×-0.35 |

| When | What | Limits |
|---|---|---|
| music phrase | cherry.breeze swells ×0.8 | chance 0.5, cooldown 14 s |
| music drop | petals.density swells ×0.8 | cooldown 40 s |
| music accent | banks.fire swells ×0.35 | chance 0.3, cooldown 6 s |
| every 45–90 s | toki pass | cooldown 20 s |

Measured on "Lanterns on Still Water" (82 BPM, first 152 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| mist on the pond | intro | 0.15 | 0.50 / 0.75 | 0.65 / 0.94 | 0.37 / 0.63 | 0.18 / 0.23 | 0.00 / 0.00 | 0.98 / 1.00 | 0 |
| garden path | verse | 0.42 | 0.57 / 0.76 | 0.49 / 0.72 | 0.44 / 0.67 | 0.36 / 0.39 | 0.10 / 0.47 | 0.65 / 0.81 | 11.5 |
| wind rises | build | 0.62 | 0.61 / 0.83 | 0.55 / 0.69 | 0.60 / 0.79 | 0.44 / 0.49 | 0.69 / 0.82 | 0.51 / 0.60 | 20.5 |
| blossom storm | drop | 0.84 | 0.56 / 0.65 | 0.51 / 0.69 | 0.43 / 0.71 | 0.60 / 0.62 | 0.00 / 0.00 | 0.12 / 0.21 | 9 |
| still water | break | 0.25 | 0.29 / 0.50 | 0.51 / 0.69 | 0.24 / 0.51 | 0.29 / 0.47 | 0.00 / 0.00 | 0.80 / 0.93 | 0 |
| **whole track** | | | 0.52 / 0.71 | 0.53 / 0.73 | 0.41 / 0.69 | 0.40 / 0.61 | 0.08 / 0.57 | 0.55 / 0.98 | 7.9 |

## Monsoon Terraces (`monsoon-terraces`)

Rice terraces in the rains: the bass deepens the mirrors and the rain, the mids are the wind in the rice and the water running over the banks, the treble glints in the drops that hang along every step, a build gets the wind up, and the quiet passages belong to the mist and the fireflies. The rain keeps to the sections of "Water Steps" (it stops where the music's rain stops), water runs over the banks where the harp does, and a few lanterns are set out for its end.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | land.mirror | body | ×0.09 |
| Large (bass, slow) | sky.light | swell | ×0.06 |
| Large (bass, slow) | weather.rain | body | ×0.16 |
| Large (bass, slow) | mist.light | swell | ×0.24 |
| Large (bass, slow) | rays.intensity | swell | ×0.25 |
| Medium (mids) | rice.sway | motion | ×0.42 |
| Medium (mids) | spill.brightness | motion | ×0.34 |
| Medium (mids) | mist.drift | flux | ×0.3 |
| Medium (mids) | fireflies.dance | motion | ×0.3 |
| Fine (treble) | glints.sparkle | detail | ×0.6 |
| Fine (treble) | glints.sparkle | shimmer | ×0.35 |
| Fine (treble) | rice.sheen | detail | ×0.3 |
| Fine (treble) | rain.brightness | detail | ×0.28 |
| Beat | lanterns.light | accent | ×0.12 |
| Song structure | fireflies.light | calm | ×0.55 |
| Song structure | weather.wind | tension | ×0.6 |
| Song structure | land.sheen | release | ×0.4 |

| When | What | Limits |
|---|---|---|
| every 24–46 s | weather pass | cooldown 14 s |
| music phrase | weather show {"to":0.42,"strength":0.42} | cooldown 13 s |
| music drop | a wave through the world (0.45) | cooldown 40 s |
| section:outro | weather burst {"share":0.2,"seconds":13} | cooldown 60 s |
| music peak | glints.sparkle swells ×0.7 | cooldown 18 s |
| every 20–42 s | fireflies.light swells ×0.8 | cooldown 14 s |
| every 38–75 s | mist.light swells ×0.45 | cooldown 25 s |
| clear>=4 | rays.intensity swells ×-0.8 | cooldown 10 s |
| every 35–80 s | buffalo clip {"clip":"LookUp","instances":"random","fade":0.6,"halt":true} | cooldown 20 s |
| clear>=2 | buffalo clip {"clip":"LookUp","instances":[0],"fade":0.5,"halt":true} | cooldown 16 s |
| clear>=3 | ibises hide {"seconds":0.8,"hold":27} | cooldown 34 s |
| section:break | ibises hide {"seconds":0.8,"hold":27} | cooldown 34 s |
| clear>=3 | ibises-flying reveal {"hold":24} | cooldown 34 s |
| section:break | ibises-flying reveal {"hold":24} | cooldown 34 s |

Class overrides: `rays.intensity` → none, `weather.rain` → particles, `weather.open` → none, `land.mirror` → none, `sky.light` → none, `fireflies.dance` → motion.

Measured on "Water Steps" (140 BPM, first 206 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| before the rain | intro | 0.24 | 0.53 / 0.88 | 0.73 / 0.92 | 0.61 / 0.79 | 0.29 / 0.39 | 0.00 / 0.00 | 0.70 / 0.83 | 65.7 |
| the top terrace | verse | 0.42 | 0.53 / 0.77 | 0.50 / 0.66 | 0.47 / 0.72 | 0.46 / 0.50 | 0.00 / 0.00 | 0.45 / 0.61 | 74.4 |
| one step down, in the rain | verse | 0.54 | 0.53 / 0.63 | 0.53 / 0.72 | 0.47 / 0.73 | 0.56 / 0.59 | 0.08 / 0.40 | 0.21 / 0.34 | 94 |
| the rain thickens | build | 0.70 | 0.56 / 0.65 | 0.53 / 0.75 | 0.59 / 0.82 | 0.64 / 0.67 | 0.72 / 0.85 | 0.06 / 0.14 | 96.2 |
| water steps | drop | 0.88 | 0.55 / 0.67 | 0.53 / 0.69 | 0.53 / 0.71 | 0.76 / 0.77 | 0.01 / 0.00 | 0.00 / 0.00 | 105 |
| the rain stops | break | 0.20 | 0.42 / 0.67 | 0.44 / 0.79 | 0.17 / 0.64 | 0.32 / 0.58 | 0.08 / 0.40 | 0.79 / 0.93 | 10.9 |
| light on the water | build | 0.64 | 0.64 / 0.73 | 0.60 / 0.75 | 0.58 / 0.80 | 0.51 / 0.64 | 0.72 / 0.85 | 0.44 / 0.87 | 91.9 |
| emerald | drop | 0.93 | 0.58 / 0.70 | 0.52 / 0.69 | 0.61 / 0.76 | 0.76 / 0.80 | 0.17 / 0.59 | 0.01 / 0.02 | 96.2 |
| and silver | drop | 0.98 | 0.55 / 0.65 | 0.53 / 0.66 | 0.58 / 0.75 | 0.82 / 0.83 | 0.00 / 0.00 | 0.00 / 0.00 | 98.5 |
| lanterns along the bank | outro | 0.30 | 0.30 / 0.69 | 0.46 / 0.64 | 0.27 / 0.50 | 0.48 / 0.75 | 0.00 / 0.00 | 0.60 / 0.70 | 39.4 |
| **whole track** | | | 0.52 / 0.69 | 0.53 / 0.73 | 0.47 / 0.74 | 0.57 / 0.81 | 0.13 / 0.66 | 0.31 / 0.84 | 77 |

## The Lost Kingdom (`lost-kingdom`)

The old city hears the music. The light behind its masks breathes on the great swells, the stream pours more strongly with the bass and throws up more mist, the leaves move as much as the piece does, and the lines of light on the water shimmer with its high notes. When the music breaks out, a wave of light runs through the fireflies and the rooms of the gate wake; at a new part a kingfisher dives into the pool, or a bat drinks from it at night, and in the quiet parts the jaguar stretches. The quetzals come for four lines at once and for nothing else.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | air.jade | swell | ×0.45 |
| Large (bass, slow) | air.pour | body | ×0.14 |
| Large (bass, slow) | fall.mist | body | ×0.3 |
| Medium (mids) | air.wind | motion | ×0.55 |
| Medium (mids) | pool.ripples | motion | ×0.3 |
| Fine (treble) | pool.lines | shimmer | ×0.45 |
| Fine (treble) | gate.dance | shimmer | ×0.6 |
| Fine (treble) | gate.glitter | detail | ×0.6 |
| Fine (treble) | flies.brightness | detail | ×0.5 |
| Fine (treble) | sky.starlight | shimmer | ×0.5 |
| Beat | air.jade | beat | ×0.08 |
| Song structure | flies.brightness | intensity | ×0.3 |
| Song structure | air.shafts | intensity | ×0.25 |
| Song structure | sky.cloud | intensity | ×0.15 |

| When | What | Limits |
|---|---|---|
| music drop | air burst {"strength":1} | cooldown 20 s |
| music drop | air pass {"strength":0.8} | cooldown 20 s |
| music section | fliers pass {"who":"water"} | cooldown 24 s |
| every 28–60 s | fliers pass {"who":"water"} | cooldown 20 s |
| music calm | jaguar clip {"what":"stretch"} | cooldown 45 s |

Class overrides: `air.jade` → light, `air.pour` → motion, `air.wind` → motion, `air.shafts` → light, `sky.exposure` → atmosphere, `sky.cloud` → atmosphere, `sky.starlight` → light, `gate.exposure` → light, `gate.sway` → motion, `gate.dance` → light, `gate.glitter` → motion, `pool.exposure` → light, `pool.waves` → motion, `pool.ripples` → motion, `pool.mirror` → light, `pool.lines` → light, `pool.foam` → particles, `pool.glow` → light, `fall.light` → light, `fall.mist` → atmosphere, `fall.thick` → particles, `fliers.brightness` → creatures, `jaguar.brightness` → creatures, `jaguar.eyes` → creatures, `flies.brightness` → particles.

Measured on "Under the Ceiba" (84 BPM, first 217 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| mist on the plaza | intro | 0.18 | 0.51 / 0.73 | 0.63 / 0.92 | 0.44 / 0.66 | 0.19 / 0.23 | 0.00 / 0.00 | 0.88 / 0.97 | 0 |
| procession | verse | 0.40 | 0.56 / 0.79 | 0.50 / 0.71 | 0.45 / 0.73 | 0.39 / 0.42 | 0.00 / 0.00 | 0.59 / 0.80 | 38.1 |
| the steps | verse | 0.52 | 0.62 / 0.72 | 0.48 / 0.69 | 0.44 / 0.70 | 0.48 / 0.50 | 0.00 / 0.00 | 0.38 / 0.45 | 44.6 |
| roots in the stone | bridge | 0.34 | 0.34 / 0.56 | 0.53 / 0.67 | 0.29 / 0.58 | 0.30 / 0.30 | 0.19 / 0.67 | 0.77 / 0.83 | 0 |
| gathering | build | 0.62 | 0.73 / 0.86 | 0.46 / 0.64 | 0.49 / 0.75 | 0.44 / 0.55 | 0.70 / 0.82 | 0.55 / 0.78 | 31.5 |
| the summit | drop | 0.80 | 0.60 / 0.71 | 0.50 / 0.73 | 0.42 / 0.68 | 0.62 / 0.64 | 0.00 / 0.00 | 0.07 / 0.09 | 35.4 |
| rain in the leaves | break | 0.26 | 0.18 / 0.32 | 0.44 / 0.67 | 0.24 / 0.61 | 0.23 / 0.33 | 0.00 / 0.00 | 0.89 / 1.00 | 2.6 |
| **whole track** | | | 0.52 / 0.74 | 0.51 / 0.72 | 0.40 / 0.68 | 0.41 / 0.63 | 0.06 / 0.07 | 0.52 / 0.95 | 26.8 |

## Ink and Water (`ink-and-water`)

Ink and Water: the long strokes of bow and flute keep the picture wet, so the silver of the cliffs and the moonlit mist brighten as a stroke leans in; the plucked water runs down the flutes and moves the lake, its strokes rising and the moon's glitter breaking with every run; a build loosens the moss along the crests before the brush passes over the mountains on the drop; quiet passages belong to the mist, and a drop of ink falls at every phrase. Written against "One Breath of Ink" (56 BPM: two verses, a build of five starts, a drop, a nearly dry break, two crossing strokes).

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | paper.glow | body | ×0.25 |
| Large (bass, slow) | paper.mist | swell | ×0.4 |
| Large (bass, slow) | mountains.glow | body | ×0.22 |
| Large (bass, slow) | mountains.swell | swell | ×0.12 |
| Large (bass, slow) | blooms.glow | swell | ×0.35 |
| Large (bass, slow) | koi.glow | body | ×0.25 |
| Medium (mids) | mountains.flow | motion | ×0.6 |
| Medium (mids) | mountains.runSpeed | motion | ×0.22 |
| Medium (mids) | lake.swell | motion | ×0.7 |
| Medium (mids) | blooms.flow | motion | ×0.35 |
| Medium (mids) | cranes.glow | energy | ×0.2 |
| Medium (mids) | koi.pace | motion | ×0.35 |
| Fine (treble) | mountains.shimmer | shimmer | ×0.8 |
| Fine (treble) | mountains.runGlow | detail | ×0.3 |
| Fine (treble) | lake.glint | detail | ×0.7 |
| Beat | paper.ripple | accent | ×0.3 |
| Song structure | paper.mistAmount | calm | ×0.16 |
| Song structure | mountains.glow | intensity | ×0.18 |
| Song structure | mountains.flow | tension | ×1.1 |
| Song structure | lake.glow | release | ×0.35 |

| When | What | Limits |
|---|---|---|
| every 7–13 s | blooms burst {"count":1} | cooldown 4 s |
| music phrase | blooms burst {"count":1} | cooldown 15 s |
| every 55–100 s | cranes pass | cooldown 40 s |
| music drop | mountains burst {"strength":0.85} | cooldown 40 s |
| music drop | a wave through the world (0.5) | cooldown 40 s |
| music drop | blooms burst {"count":3} | cooldown 40 s |
| music break | paper.mistAmount swells ×0.4 | cooldown 40 s |
| combo>=4 | blooms burst {"count":2} | cooldown 8 s |
| progress>=0.5 | cranes pass | cooldown 30 s |
| music drop | dragon pass | cooldown 120 s |
| perfect | dragon pass | cooldown 60 s |
| progress>=0.9 | dragon pass | cooldown 60 s |
| combo>=7 | dragon pass | cooldown 90 s |

Class overrides: `paper.mistAmount` → atmosphere, `mountains.swell` → none, `mountains.runSpeed` → motion, `mountains.runGlow` → light.

Measured on "One Breath of Ink" (56 BPM, first 223 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the stone, wet | intro | 0.16 | 0.62 / 0.97 | 0.69 / 0.91 | 0.41 / 0.80 | 0.22 / 0.27 | 0.00 / 0.00 | 0.80 / 0.92 | 28 |
| a far mountain | verse | 0.34 | 0.48 / 0.68 | 0.49 / 0.70 | 0.37 / 0.75 | 0.33 / 0.36 | 0.00 / 0.00 | 0.71 / 0.82 | 22.8 |
| the water at its foot | verse | 0.48 | 0.53 / 0.69 | 0.51 / 0.70 | 0.43 / 0.76 | 0.41 / 0.43 | 0.21 / 0.71 | 0.55 / 0.65 | 14 |
| the brush, loaded | build | 0.66 | 0.44 / 0.67 | 0.52 / 0.68 | 0.50 / 0.74 | 0.52 / 0.56 | 0.84 / 1.00 | 0.30 / 0.45 | 18.7 |
| paper | drop | 0.86 | 0.53 / 0.69 | 0.49 / 0.70 | 0.39 / 0.70 | 0.62 / 0.65 | 0.00 / 0.00 | 0.09 / 0.30 | 24.5 |
| flying white | break | 0.20 | 0.41 / 0.65 | 0.53 / 0.68 | 0.31 / 0.71 | 0.35 / 0.57 | 0.42 / 0.81 | 0.69 / 0.86 | 21 |
| mountains and water | drop | 0.94 | 0.54 / 0.71 | 0.50 / 0.70 | 0.42 / 0.75 | 0.63 / 0.69 | 0.00 / 0.00 | 0.12 / 0.56 | 16.8 |
| a seal, and the rest left white | outro | 0.26 | 0.47 / 0.66 | 0.49 / 0.71 | 0.34 / 0.74 | 0.37 / 0.57 | 0.00 / 0.00 | 0.66 / 0.81 | 17.5 |
| **whole track** | | | 0.51 / 0.70 | 0.52 / 0.72 | 0.40 / 0.75 | 0.46 / 0.66 | 0.16 / 0.76 | 0.43 / 0.83 | 19.9 |

## Ozymandias (`ozymandias`)

The music is the wind here. The more of it there is, the more sand it drags over the ground and off the edge of the dune; grains and stars sparkle with the treble, and the Milky Way grows with the piece. When the music breaks out the pyramid remembers itself: for a moment its white casing shines through. The golden tip, once it is back, gleams with the bass. At night a jackal trots past, stands, and howls when the music holds its breath; by day a falcon comes and stands in the wind.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sand.wind | swell | +0.8 |
| Large (bass, slow) | sky.glow | swell | +0.12 |
| Large (bass, slow) | pyramid.tip | body | +0.4 |
| Medium (mids) | sand.wind | motion | +0.5 |
| Medium (mids) | statues.shimmer | detail | ×0.22 |
| Fine (treble) | sand.glitter | shimmer | ×0.9 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Beat | pyramid.tip | beat | +0.12 |
| Song structure | sky.way | intensity | ×0.4 |

| When | What | Limits |
|---|---|---|
| music drop | pyramid burst | cooldown 30 s |
| music peak | pyramid burst | cooldown 45 s |
| music section | jackal pass | cooldown 45 s |
| clear>=4 | jackal pass | cooldown 20 s |
| every 35–75 s | jackal pass | cooldown 25 s |
| music break | jackal reveal | cooldown 15 s |
| clear>=4 | falcon pass | cooldown 10 s |
| combo>=4 | falcon pass | cooldown 20 s |
| every 35–70 s | falcon pass | cooldown 15 s |

Class overrides: `sand.wind` → motion, `sand.glitter` → particles, `sky.glow` → light, `sky.way` → light, `sky.starlight` → particles, `pyramid.tip` → light, `statues.shimmer` → light.

Measured on "The Lone and Level Sands" (92 BPM, first 219 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| nothing beside remains | intro | 0.20 | 0.68 / 0.96 | 0.55 / 0.92 | 0.31 / 0.83 | 0.23 / 0.28 | 0.00 / 0.00 | 0.81 / 0.93 | 23 |
| a traveller | verse | 0.38 | 0.53 / 0.70 | 0.54 / 0.77 | 0.56 / 0.75 | 0.38 / 0.43 | 0.00 / 0.00 | 0.63 / 0.82 | 46 |
| half sunk | verse | 0.52 | 0.56 / 0.65 | 0.54 / 0.70 | 0.48 / 0.71 | 0.47 / 0.49 | 0.19 / 0.66 | 0.41 / 0.48 | 37.4 |
| the stars turn back | build | 0.66 | 0.56 / 0.66 | 0.57 / 0.69 | 0.59 / 0.75 | 0.53 / 0.57 | 0.81 / 0.99 | 0.29 / 0.38 | 23 |
| king of kings | drop | 0.88 | 0.58 / 0.66 | 0.52 / 0.66 | 0.51 / 0.67 | 0.68 / 0.70 | 0.00 / 0.00 | 0.02 / 0.07 | 37.4 |
| round the decay | break | 0.24 | 0.31 / 0.55 | 0.51 / 0.64 | 0.29 / 0.62 | 0.34 / 0.57 | 0.19 / 0.66 | 0.71 / 0.85 | 17.3 |
| the hand that mocked them | build | 0.62 | 0.70 / 0.84 | 0.60 / 0.71 | 0.64 / 0.84 | 0.44 / 0.56 | 0.69 / 0.81 | 0.57 / 0.82 | 34.5 |
| look on my works | drop | 0.95 | 0.57 / 0.65 | 0.55 / 0.68 | 0.47 / 0.68 | 0.72 / 0.76 | 0.00 / 0.00 | 0.02 / 0.06 | 46 |
| stretch far away | outro | 0.24 | 0.47 / 0.68 | 0.33 / 0.58 | 0.22 / 0.53 | 0.38 / 0.64 | 0.00 / 0.00 | 0.69 / 0.83 | 25.9 |
| **whole track** | | | 0.55 / 0.69 | 0.52 / 0.71 | 0.45 / 0.71 | 0.51 / 0.72 | 0.15 / 0.70 | 0.37 / 0.84 | 34 |

## Deep Cosmos (`celestial-drift`)

Dark space: the bass swells the giant's atmosphere, the mids drift the nebula, the treble lights the stars and dust, phrases send faint waves of light through space and sections change the haze.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | giant.atmosphere | body | ×0.35 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | nebula-haze.opacity | motion | ×0.2 |
| Medium (mids) | sky.nebula | motion | ×0.15 |
| Medium (mids) | star-dust.speed | energy | ×0.2 |
| Fine (treble) | sky.stars | detail | ×0.35 |
| Fine (treble) | star-dust.brightness | detail | ×0.4 |
| Song structure | leviathan.brightness | intensity | ×0.25 |
| Song structure | star-dust.brightness | intensity | ×0.3 |
| Song structure | star-dust.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music phrase | a wave through the world (0.3) | chance 0.6, cooldown 16 s |
| music drop | a wave through the world (0.55) | cooldown 40 s |
| music drop | giant.atmosphere swells ×0.6 | cooldown 40 s |
| music section | nebula-haze.opacity swells ×0.4 | cooldown 30 s |
| every 70–140 s | leviathan-pass pass | cooldown 20 s |

Measured on "Leviathan of Stars" (84 BPM, first 149 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| event horizon | intro | 0.15 | 0.63 / 0.96 | 0.61 / 0.90 | 0.31 / 0.67 | 0.18 / 0.24 | 0.00 / 0.00 | 0.97 / 1.00 | 0 |
| drift | verse | 0.40 | 0.54 / 0.75 | 0.52 / 0.68 | 0.47 / 0.69 | 0.40 / 0.42 | 0.10 / 0.47 | 0.58 / 0.78 | 36.7 |
| gravity well | build | 0.65 | 0.57 / 0.79 | 0.52 / 0.69 | 0.58 / 0.72 | 0.46 / 0.49 | 0.61 / 0.80 | 0.48 / 0.52 | 42 |
| leviathan | drop | 0.85 | 0.55 / 0.67 | 0.54 / 0.65 | 0.45 / 0.65 | 0.66 / 0.69 | 0.00 / 0.00 | 0.03 / 0.13 | 43.3 |
| starfall | break | 0.25 | 0.39 / 0.73 | 0.42 / 0.66 | 0.20 / 0.56 | 0.31 / 0.52 | 0.00 / 0.00 | 0.77 / 0.92 | 0 |
| **whole track** | | | 0.54 / 0.76 | 0.52 / 0.69 | 0.41 / 0.67 | 0.44 / 0.67 | 0.08 / 0.45 | 0.49 / 0.97 | 27.9 |

## Star Atlas (`star-atlas`)

The atlas breathes with the music: the bass moves the Milky Way and the wind over the engraved hills, the middle voices light the drawn lines and the beasts, the high notes set single leaves of gold flashing; phrases light the grid, and now and then a star rings by itself.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | field.dust | swell | ×0.32 |
| Large (bass, slow) | vault.milk | body | ×0.3 |
| Large (bass, slow) | engraving.wind | swell | ×0.4 |
| Medium (mids) | engraving.glow | body | ×0.16 |
| Medium (mids) | figures.lines | motion | ×0.24 |
| Medium (mids) | beasts.glow | motion | ×0.18 |
| Medium (mids) | grid.glow | phrase | ×0.45 |
| Fine (treble) | figures.shimmer | shimmer | +0.8 |
| Fine (treble) | field.twinkle | detail | ×0.45 |
| Fine (treble) | field.shimmer | shimmer | +0.6 |
| Fine (treble) | beasts.shimmer | detail | +0.8 |
| Fine (treble) | engraving.shimmer | detail | +0.6 |
| Fine (treble) | leaf.shimmer | shimmer | +1 |
| Song structure | leaf.glow | intensity | ×0.35 |
| Song structure | beasts.trickle | intensity | +0.07 |
| Song structure | vault.brightness | tension | ×-0.14 |

| When | What | Limits |
|---|---|---|
| clear>=4 | beasts pass | cooldown 1 s |
| combo>=3 | figures reveal {"lines":1} | cooldown 4 s |
| every 7–16 s | figures burst | cooldown 4 s |
| music accent | figures burst | chance 0.5, cooldown 6 s |
| combo>=2 | leaf.glow swells ×0.8 | cooldown 6 s |
| music phrase | engraving.glow swells ×0.35 | cooldown 14 s |
| music drop | a wave through the world (0.45) | cooldown 45 s |

Measured on "Compass and Gold Leaf" (62 BPM, first 232 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| a clean sheet | intro | 0.15 | 0.63 / 0.98 | 0.65 / 0.97 | 0.36 / 0.86 | 0.18 / 0.23 | 0.00 / 0.00 | 0.85 / 0.97 | 11.6 |
| outline | verse | 0.32 | 0.50 / 0.63 | 0.52 / 0.69 | 0.51 / 0.74 | 0.35 / 0.37 | 0.00 / 0.00 | 0.69 / 0.88 | 34.9 |
| cross-hatching | verse | 0.46 | 0.50 / 0.61 | 0.55 / 0.72 | 0.51 / 0.74 | 0.44 / 0.46 | 0.21 / 0.70 | 0.48 / 0.60 | 38.8 |
| gold size | build | 0.62 | 0.51 / 0.61 | 0.54 / 0.67 | 0.56 / 0.73 | 0.53 / 0.56 | 0.74 / 0.90 | 0.31 / 0.43 | 42.6 |
| gold leaf | drop | 0.80 | 0.51 / 0.60 | 0.51 / 0.66 | 0.52 / 0.70 | 0.64 / 0.65 | 0.01 / 0.00 | 0.05 / 0.17 | 42.6 |
| by one candle | break | 0.20 | 0.47 / 0.63 | 0.45 / 0.67 | 0.40 / 0.68 | 0.33 / 0.47 | 0.21 / 0.70 | 0.72 / 0.83 | 31 |
| the beast steps out | drop | 0.92 | 0.51 / 0.62 | 0.53 / 0.71 | 0.48 / 0.72 | 0.67 / 0.71 | 0.00 / 0.00 | 0.07 / 0.25 | 32.9 |
| the ink dries | outro | 0.26 | 0.39 / 0.60 | 0.34 / 0.67 | 0.15 / 0.57 | 0.37 / 0.63 | 0.00 / 0.00 | 0.68 / 0.86 | 7.8 |
| **whole track** | | | 0.50 / 0.63 | 0.51 / 0.70 | 0.46 / 0.73 | 0.48 / 0.70 | 0.11 / 0.60 | 0.40 / 0.83 | 32.6 |

## Event Horizon (`event-horizon`)

A black hole that breathes with the music: the bass fills the disc and lifts it, the mids stir its gas, the treble runs as glints round the photon ring, a build draws the inner edge closer, and in the break the hole dims, everything turns more slowly and the stars come out. Written for "Slower Near the Edge" (intensity 0.86 and 0.95 in its two drops, 0.16 in the break between them).

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | disc.brightness | swell | ×0.16 |
| Large (bass, slow) | disc.thickness | swell | ×0.55 |
| Large (bass, slow) | disc.arms | body | ×0.35 |
| Large (bass, slow) | rocks.brightness | swell | ×0.16 |
| Medium (mids) | disc.turbulence | motion | ×0.7 |
| Medium (mids) | dust.brightness | body | ×0.25 |
| Medium (mids) | dust.drift | motion | ×0.6 |
| Fine (treble) | disc.glints | detail | ×0.9 |
| Fine (treble) | sky.glint | shimmer | ×0.8 |
| Fine (treble) | dust.sparkle | detail | ×0.6 |
| Song structure | disc.brightness | intensity | ×0.18 |
| Song structure | disc.thickness | intensity | ×0.35 |
| Song structure | disc.edge | tension | ×-0.08 |
| Song structure | disc.heat | release | ×0.05 |
| Song structure | disc.brightness | calm | ×-0.16 |
| Song structure | sky.stars | calm | ×0.35 |

| When | What | Limits |
|---|---|---|
| every 16–34 s | disc burst {"count":1} | group infall, cooldown 8 s |
| every 16–34 s | disc pass | group infall, cooldown 24 s |
| every 55–110 s | comet pass | cooldown 40 s |
| music phrase | disc.glints swells ×1.2 | chance 0.6, cooldown 18 s |
| music drop | disc.arms swells ×0.7 | cooldown 40 s |
| music drop | disc pass | cooldown 40 s |
| music drop | a wave through the world (0.45) | cooldown 45 s |
| music break | sky.glint swells ×1.5 | cooldown 60 s |

Class overrides: `disc.arms` → light, `disc.glints` → light, `disc.heat` → none, `disc.edge` → none, `star.heat` → none, `comet.heat` → none, `sky.density` → none, `dust.brightness` → particles, `dust.density` → particles.

Measured on "Slower Near the Edge" (130 BPM, first 207 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| far out | intro | 0.20 | 0.66 / 0.98 | 0.71 / 0.89 | 0.68 / 0.79 | 0.25 / 0.38 | 0.00 / 0.00 | 0.74 / 0.92 | 56.9 |
| a hundred thousand grains | verse | 0.42 | 0.48 / 0.62 | 0.54 / 0.64 | 0.58 / 0.71 | 0.48 / 0.49 | 0.00 / 0.00 | 0.41 / 0.58 | 83.3 |
| the first lag | verse | 0.54 | 0.57 / 0.65 | 0.54 / 0.68 | 0.52 / 0.68 | 0.56 / 0.58 | 0.09 / 0.41 | 0.20 / 0.32 | 81.3 |
| time leans over | build | 0.68 | 0.60 / 0.70 | 0.54 / 0.73 | 0.61 / 0.74 | 0.62 / 0.65 | 0.73 / 0.88 | 0.09 / 0.18 | 81.3 |
| the bright ring | drop | 0.86 | 0.57 / 0.65 | 0.53 / 0.64 | 0.53 / 0.71 | 0.74 / 0.76 | 0.01 / 0.00 | 0.00 / 0.00 | 85.3 |
| almost nothing moves | break | 0.16 | 0.45 / 0.65 | 0.51 / 0.69 | 0.42 / 0.71 | 0.33 / 0.53 | 0.09 / 0.41 | 0.75 / 0.89 | 22.3 |
| one second, one year | build | 0.64 | 0.59 / 0.79 | 0.60 / 0.72 | 0.64 / 0.81 | 0.52 / 0.64 | 0.73 / 0.88 | 0.39 / 0.83 | 77.2 |
| the clocks agree | drop | 0.95 | 0.58 / 0.67 | 0.54 / 0.66 | 0.56 / 0.74 | 0.78 / 0.81 | 0.01 / 0.00 | 0.00 / 0.01 | 85.3 |
| weightless | outro | 0.24 | 0.41 / 0.64 | 0.48 / 0.63 | 0.39 / 0.71 | 0.44 / 0.71 | 0.00 / 0.00 | 0.61 / 0.72 | 44.7 |
| **whole track** | | | 0.54 / 0.66 | 0.54 / 0.70 | 0.54 / 0.74 | 0.54 / 0.78 | 0.13 / 0.67 | 0.33 / 0.81 | 69.6 |

## Morning on Mars (`morning-on-mars`)

The wind of Mars blows with the bass: sand streams over the ground, and grains glint in it with the treble. The clouds of mother-of-pearl and the light low over the canyon swell with the music, and every phrase sends light through the sand. When the music changes the helicopter goes up for a look round, and at its height a whirlwind walks through the canyon.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.glow | swell | +0.2 |
| Large (bass, slow) | sky.pearl | swell | ×0.25 |
| Large (bass, slow) | dust.wind | body | +0.75 |
| Medium (mids) | sky.pearl | motion | ×0.2 |
| Medium (mids) | ground.glitter | flux | ×0.6 |
| Medium (mids) | helicopter.sway | motion | +0.9 |
| Fine (treble) | sky.starlight | shimmer | ×0.5 |
| Fine (treble) | dust.spark | detail | ×0.9 |
| Song structure | sky.glow | intensity | +0.35 |
| Song structure | dust.drift | intensity | ×0.6 |

| When | What | Limits |
|---|---|---|
| music phrase | ground pass {"column":2} | cooldown 7 s |
| music accent | ground pass {"column":8} | cooldown 9 s |
| music accent | dust pass | cooldown 14 s |
| music drop | dust reveal | cooldown 60 s |
| every 35–75 s | dust pass | cooldown 12 s |
| music section | helicopter pass | cooldown 45 s |
| music drop | helicopter reveal | cooldown 60 s |
| every 70–130 s | helicopter pass | cooldown 40 s |

Class overrides: `sky.glow` → light, `sky.pearl` → light, `sky.starlight` → particles, `ground.glitter` → light, `dust.wind` → motion, `dust.drift` → atmosphere, `dust.spark` → particles, `helicopter.sway` → motion.

Measured on "A Sol Is Longer Than a Day" (108 BPM, first 268 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the same hour | intro | 0.20 | 0.49 / 0.69 | 0.62 / 0.93 | 0.47 / 0.75 | 0.20 / 0.24 | 0.00 / 0.00 | 0.85 / 0.94 | 0 |
| an echo | verse | 0.36 | 0.51 / 0.77 | 0.52 / 0.65 | 0.38 / 0.71 | 0.33 / 0.35 | 0.00 / 0.00 | 0.73 / 0.84 | 7.5 |
| an answer | verse | 0.50 | 0.55 / 0.65 | 0.55 / 0.67 | 0.45 / 0.72 | 0.46 / 0.48 | 0.00 / 0.00 | 0.43 / 0.58 | 37.5 |
| the cold before the sun | break | 0.22 | 0.31 / 0.52 | 0.51 / 0.62 | 0.44 / 0.73 | 0.28 / 0.40 | 0.11 / 0.49 | 0.81 / 0.93 | 0 |
| blue | build | 0.55 | 0.56 / 0.80 | 0.54 / 0.67 | 0.44 / 0.75 | 0.44 / 0.48 | 0.83 / 1.00 | 0.51 / 0.83 | 19.2 |
| they draw near | verse | 0.64 | 0.54 / 0.63 | 0.53 / 0.66 | 0.41 / 0.64 | 0.57 / 0.59 | 0.07 / 0.29 | 0.19 / 0.30 | 57 |
| sunrise | drop | 0.86 | 0.59 / 0.67 | 0.53 / 0.63 | 0.47 / 0.71 | 0.69 / 0.71 | 0.00 / 0.00 | 0.01 / 0.05 | 57.4 |
| the long shadows | bridge | 0.44 | 0.47 / 0.62 | 0.45 / 0.66 | 0.22 / 0.58 | 0.40 / 0.55 | 0.00 / 0.00 | 0.51 / 0.65 | 0 |
| **whole track** | | | 0.52 / 0.67 | 0.53 / 0.66 | 0.41 / 0.71 | 0.46 / 0.70 | 0.10 / 0.59 | 0.43 / 0.90 | 28.4 |

## Earthlight (`earthlight`)

There is no air here to carry a sound, so the music comes through the ground and through the light. The dust that hovers where light and shadow meet glitters with the treble, the light of the Earth on the land breathes with the great swells, the Milky Way comes nearer in quiet passages, and when the music turns to a new part a faint ring runs through the plain. The stones are the player's alone: they fall for cleared lines and for nothing else.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | dust.brightness | body | ×0.2 |
| Large (bass, slow) | land.earthlight | swell | ×0.14 |
| Large (bass, slow) | sky.milky | swell | ×0.2 |
| Large (bass, slow) | sky.globe | swell | ×0.08 |
| Medium (mids) | days.ring | body | ×0.3 |
| Fine (treble) | dust.loft | detail | ×0.8 |
| Fine (treble) | sky.starlight | shimmer | ×0.4 |
| Beat | dust.loft | accent | ×0.35 |
| Song structure | days.pace | intensity | ×0.6 |
| Song structure | land.earthlight | release | ×0.1 |
| Song structure | sky.milky | calm | ×0.35 |

| When | What | Limits |
|---|---|---|
| music drop | days burst {"strength":0.8} | cooldown 30 s |
| music section | days burst {"strength":0.55} | cooldown 16 s |
| every 20–44 s | days burst {"strength":0.4} | cooldown 14 s |
| music build | dust.loft swells ×0.5 | cooldown 40 s |

Class overrides: `days.ring` → motion, `days.pace` → motion, `sky.exposure` → atmosphere, `sky.milky` → atmosphere, `sky.globe` → light, `sky.starlight` → light, `land.exposure` → light, `land.earthlight` → light, `land.sunlight` → none, `dust.loft` → light, `dust.brightness` → light.

Measured on "One and a Quarter Seconds" (94 BPM, first 245 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| full Earth | intro | 0.14 | 0.47 / 0.74 | 0.61 / 0.94 | 0.42 / 0.76 | 0.18 / 0.22 | 0.00 / 0.00 | 0.89 / 0.98 | 0 |
| nothing but blue | verse | 0.36 | 0.60 / 0.75 | 0.51 / 0.71 | 0.41 / 0.71 | 0.36 / 0.39 | 0.00 / 0.00 | 0.66 / 0.89 | 32.3 |
| the first mountain | verse | 0.50 | 0.59 / 0.67 | 0.52 / 0.71 | 0.57 / 0.75 | 0.46 / 0.48 | 0.19 / 0.66 | 0.45 / 0.57 | 38.2 |
| the shadow draws back | build | 0.68 | 0.58 / 0.72 | 0.48 / 0.70 | 0.51 / 0.72 | 0.55 / 0.62 | 0.80 / 0.99 | 0.25 / 0.38 | 44.1 |
| the sun on the rim | drop | 0.88 | 0.60 / 0.67 | 0.50 / 0.62 | 0.50 / 0.67 | 0.72 / 0.74 | 0.00 / 0.00 | 0.01 / 0.02 | 64.6 |
| no air | break | 0.20 | 0.23 / 0.44 | 0.45 / 0.67 | 0.16 / 0.56 | 0.29 / 0.49 | 0.19 / 0.66 | 0.82 / 0.99 | 0 |
| peak after peak | build | 0.70 | 0.68 / 0.80 | 0.55 / 0.72 | 0.61 / 0.78 | 0.52 / 0.61 | 0.80 / 0.99 | 0.37 / 0.87 | 32.3 |
| both at once | drop | 0.96 | 0.60 / 0.68 | 0.50 / 0.66 | 0.50 / 0.65 | 0.76 / 0.79 | 0.00 / 0.00 | 0.01 / 0.02 | 64.6 |
| half an Earth | outro | 0.24 | 0.47 / 0.71 | 0.46 / 0.66 | 0.17 / 0.62 | 0.35 / 0.65 | 0.00 / 0.00 | 0.74 / 0.91 | 0 |
| **whole track** | | | 0.55 / 0.71 | 0.51 / 0.71 | 0.44 / 0.71 | 0.50 / 0.76 | 0.17 / 0.77 | 0.40 / 0.95 | 36.5 |

## Alpine Horizon (`alpine-horizon`)

Mountains over a lake: the bass lifts the light of the sky slowly, the mids draw a breeze over the water and stir what floats over the meadow, the treble lets the stars twinkle and catches the pollen; sections change the light, and visitors come and go: an eagle, the does.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.glow | swell | ×0.14 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | lake.stirred | motion | ×0.45 |
| Medium (mids) | pollen.turbulence | motion | ×0.35 |
| Medium (mids) | pollen.speed | energy | ×0.2 |
| Fine (treble) | sky.starlight | detail | ×0.3 |
| Fine (treble) | pollen.brightness | detail | ×0.35 |
| Song structure | pollen.density | intensity | ×0.3 |
| Song structure | eagles.pace | intensity | ×0.2 |
| Song structure | pollen.brightness | intensity | ×0.3 |
| Song structure | pollen.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music section | sky.glow swells ×0.25 | cooldown 40 s |
| music drop | a wave through the world (0.4) | cooldown 45 s |
| every 50–100 s | eagles pass | group visitors, cooldown 20 s |
| every 50–100 s | does show {"seconds":2.5,"hold":20} | group visitors, cooldown 20 s |

Measured on "Above the Treeline" (88 BPM, first 142 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| first light | intro | 0.15 | 0.48 / 0.75 | 0.60 / 0.95 | 0.45 / 0.71 | 0.18 / 0.22 | 0.00 / 0.00 | 0.99 / 1.00 | 0 |
| valley | verse | 0.42 | 0.57 / 0.68 | 0.54 / 0.68 | 0.45 / 0.70 | 0.34 / 0.36 | 0.10 / 0.47 | 0.70 / 0.89 | 0 |
| ascent | build | 0.65 | 0.77 / 0.83 | 0.48 / 0.62 | 0.51 / 0.77 | 0.45 / 0.50 | 0.69 / 0.81 | 0.50 / 0.64 | 0 |
| summit | drop | 0.85 | 0.48 / 0.68 | 0.54 / 0.65 | 0.48 / 0.72 | 0.61 / 0.63 | 0.00 / 0.00 | 0.11 / 0.19 | 9.6 |
| high meadow | break | 0.25 | 0.33 / 0.67 | 0.47 / 0.65 | 0.24 / 0.60 | 0.30 / 0.51 | 0.00 / 0.00 | 0.77 / 0.92 | 0 |
| **whole track** | | | 0.50 / 0.74 | 0.53 / 0.68 | 0.43 / 0.70 | 0.40 / 0.62 | 0.08 / 0.56 | 0.56 / 0.99 | 3 |

## Golden Steppe (`golden-steppe`)

Grassland: the bass warms the horizon, the mids drive the wind that combs the grass and carries the seeds, the treble turns the blades to catch the sun, and the sections gather and clear the cloud.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.glow | body | ×0.2 |
| Large (bass, slow) | sky.disc | swell | ×0.2 |
| Medium (mids) | seeds.speed | motion | ×0.5 |
| Medium (mids) | seeds.turbulence | flux | ×0.4 |
| Medium (mids) | grass.wind | motion | ×0.35 |
| Fine (treble) | seeds.brightness | detail | ×0.4 |
| Fine (treble) | grass.sheen | detail | ×0.3 |
| Song structure | sky.nebula | intensity | ×0.2 |
| Song structure | cumulus.opacity | intensity | ×0.12 |
| Song structure | seeds.brightness | intensity | ×0.3 |

Measured on "Open Country" (132 BPM, first 185 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| hoofbeats | intro | 0.24 | 0.80 / 0.93 | 0.81 / 0.91 | 0.61 / 0.74 | 0.21 / 0.34 | 0.00 / 0.00 | 0.75 / 0.92 | 22 |
| the herd | verse | 0.46 | 0.63 / 0.83 | 0.48 / 0.67 | 0.56 / 0.78 | 0.46 / 0.50 | 0.00 / 0.00 | 0.46 / 0.62 | 49.5 |
| wind in the manes | verse | 0.56 | 0.57 / 0.67 | 0.51 / 0.67 | 0.52 / 0.70 | 0.50 / 0.52 | 0.19 / 0.66 | 0.35 / 0.45 | 44 |
| over the rise | build | 0.70 | 0.54 / 0.64 | 0.51 / 0.67 | 0.52 / 0.75 | 0.55 / 0.61 | 0.69 / 0.81 | 0.24 / 0.30 | 60.5 |
| open country | drop | 0.90 | 0.57 / 0.67 | 0.52 / 0.65 | 0.52 / 0.72 | 0.69 / 0.71 | 0.00 / 0.00 | 0.01 / 0.02 | 46.8 |
| an eagle, very high | break | 0.26 | 0.49 / 0.69 | 0.47 / 0.61 | 0.34 / 0.67 | 0.36 / 0.58 | 0.19 / 0.66 | 0.69 / 0.81 | 8.3 |
| full gallop | drop | 0.95 | 0.58 / 0.68 | 0.53 / 0.68 | 0.54 / 0.73 | 0.69 / 0.75 | 0.00 / 0.00 | 0.09 / 0.45 | 53.6 |
| dust on the wind | outro | 0.30 | 0.50 / 0.64 | 0.30 / 0.47 | 0.26 / 0.52 | 0.49 / 0.73 | 0.00 / 0.00 | 0.57 / 0.69 | 27.5 |
| **whole track** | | | 0.58 / 0.71 | 0.51 / 0.69 | 0.50 / 0.72 | 0.56 / 0.73 | 0.09 / 0.52 | 0.29 / 0.77 | 42.1 |

## Painted Springs (`painted-springs`)

Painted Springs: the bass warms the water and lifts the steam, the mids drive its flow over the rims and down the steps, the treble is the glitter on the ripples and the small stars. A build heats the springs before a drop, the drop sets off the grand geyser, and after it the bow stands clearest.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | pools.glow | body | ×0.3 |
| Large (bass, slow) | ground.glow | body | ×0.35 |
| Large (bass, slow) | heat.brightness | swell | ×0.3 |
| Large (bass, slow) | steam.lift | swell | ×0.12 |
| Medium (mids) | pools.flow | motion | ×0.6 |
| Medium (mids) | cascade.flow | motion | ×0.5 |
| Medium (mids) | heat.swirl | flux | ×0.3 |
| Medium (mids) | heat.rise | motion | ×0.25 |
| Fine (treble) | pools.brightness | detail | ×0.35 |
| Fine (treble) | pools.glitter | shimmer | ×0.7 |
| Fine (treble) | ground.shimmer | detail | ×0.2 |
| Fine (treble) | cascade.brightness | detail | ×0.4 |
| Fine (treble) | sky.stars | shimmer | ×0.3 |
| Beat | pools.boil | accent | ×0.45 |
| Song structure | heat.warmth | tension | +0.8 |
| Song structure | steam.density | intensity | ×0.25 |
| Song structure | geysers.light | intensity | ×0.18 |
| Song structure | geysers.bow | release | ×0.4 |

| When | What | Limits |
|---|---|---|
| music drop | geysers burst {"geyser":"grand","strength":0.66,"seconds":7.5} | cooldown 40 s |
| music build | geysers burst {"geyser":"fan","strength":0.55,"seconds":6,"warn":3} | cooldown 24 s |
| music phrase | geysers burst {"geyser":"spouter","strength":0.9,"seconds":5} | chance 0.6, cooldown 14 s |
| music drop | a wave through the world (0.5) | cooldown 45 s |
| music calm | heat.brightness swells ×0.35 | cooldown 30 s |
| every 22–48 s | pools.boil swells ×1.1 | cooldown 15 s |
| every 34–70 s | steam.density swells ×0.5 | cooldown 20 s |

Class overrides: `heat.warmth` → light, `heat.rise` → motion, `heat.swirl` → motion, `pools.glitter` → light, `pools.boil` → particles, `pools.density` → none, `cascade.density` → none, `heat.density` → none, `geysers.density` → none, `pools.paint` → none, `steam.density` → atmosphere, `steam.lift` → none, `geysers.bow` → light.

Measured on "Sulphur and Sky" (102 BPM, first 216 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| a crack in the crust | intro | 0.20 | 0.72 / 0.88 | 0.67 / 0.92 | 0.56 / 0.89 | 0.29 / 0.38 | 0.00 / 0.00 | 0.72 / 0.87 | 63.8 |
| warm ground | verse | 0.42 | 0.61 / 0.69 | 0.55 / 0.78 | 0.61 / 0.79 | 0.45 / 0.48 | 0.00 / 0.00 | 0.47 / 0.65 | 67 |
| two pots | verse | 0.50 | 0.60 / 0.68 | 0.55 / 0.69 | 0.59 / 0.76 | 0.52 / 0.54 | 0.18 / 0.64 | 0.31 / 0.37 | 73.3 |
| the ground lifts | build | 0.66 | 0.57 / 0.66 | 0.55 / 0.75 | 0.59 / 0.74 | 0.59 / 0.62 | 0.78 / 0.98 | 0.14 / 0.25 | 67 |
| sulphur and sky | drop | 0.88 | 0.60 / 0.69 | 0.50 / 0.67 | 0.50 / 0.71 | 0.70 / 0.74 | 0.00 / 0.00 | 0.01 / 0.04 | 63.7 |
| steam | break | 0.16 | 0.31 / 0.54 | 0.50 / 0.69 | 0.38 / 0.80 | 0.33 / 0.63 | 0.00 / 0.00 | 0.77 / 0.96 | 9.6 |
| the same yawn upside down | verse | 0.48 | 0.68 / 0.80 | 0.56 / 0.69 | 0.59 / 0.74 | 0.46 / 0.52 | 0.18 / 0.64 | 0.49 / 0.88 | 66.9 |
| the kettle | build | 0.72 | 0.60 / 0.66 | 0.57 / 0.76 | 0.58 / 0.75 | 0.62 / 0.66 | 0.78 / 0.98 | 0.10 / 0.27 | 57.4 |
| the whole basin goes | drop | 0.95 | 0.60 / 0.69 | 0.51 / 0.70 | 0.51 / 0.73 | 0.74 / 0.77 | 0.00 / 0.00 | 0.01 / 0.02 | 62.2 |
| puddles | outro | 0.30 | 0.55 / 0.66 | 0.35 / 0.54 | 0.45 / 0.63 | 0.56 / 0.75 | 0.00 / 0.00 | 0.55 / 0.69 | 63.7 |
| **whole track** | | | 0.59 / 0.71 | 0.53 / 0.72 | 0.54 / 0.76 | 0.56 / 0.75 | 0.17 / 0.76 | 0.29 / 0.75 | 59.9 |

## Valley of Giants (`valley-of-giants`)

Valley of Giants: the bass breathes in the comet’s head and the glow of the mist, the mids drive the wind in the ferns and the kinks of the ion tail, the treble makes stars, dew and spores sparkle, accents brighten the giants’ footfalls, and at a drop the comet’s blue tail breaks off and a new one grows.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | comet.glow | body | ×0.2 |
| Large (bass, slow) | comet.dust | swell | ×0.22 |
| Large (bass, slow) | mist.glow | body | ×0.24 |
| Large (bass, slow) | land.veil | swell | ×0.2 |
| Medium (mids) | ferns.wind | motion | ×0.5 |
| Medium (mids) | comet.kink | motion | ×0.7 |
| Medium (mids) | mist.stir | flux | ×0.4 |
| Medium (mids) | pollen.speed | motion | ×0.4 |
| Fine (treble) | comet.ion | detail | ×0.35 |
| Fine (treble) | sky.twinkle | shimmer | ×0.6 |
| Fine (treble) | spores.dew | shimmer | ×0.6 |
| Fine (treble) | spores.brightness | detail | ×0.4 |
| Fine (treble) | pollen.brightness | detail | ×0.35 |
| Fine (treble) | spores.glints | detail | ×0.5 |
| Beat | herds.dew | accent | ×0.35 |
| Song structure | plume.wind | intensity | ×0.35 |
| Song structure | ferns.wind | tension | ×0.35 |
| Song structure | fireflies.activity | calm | ×0.4 |
| Song structure | sky.milkyWay | calm | ×0.35 |

| When | What | Limits |
|---|---|---|
| every 60–110 s | hunter pass | group plain, cooldown 50 s |
| every 9–20 s | flyers clip {"clip":"04_Flapping_Flight","instances":"random","fade":0.9} | cooldown 6 s |
| every 28–70 s | fragments burst | group heavens, cooldown 14 s |
| every 70–140 s | comet burst | group heavens, cooldown 40 s |
| music drop | comet burst | cooldown 40 s |
| music drop | a wave through the world (0.45) | cooldown 45 s |
| music peak | comet.glow swells ×0.45 | cooldown 40 s |
| music section | mist.glow swells ×0.35 | cooldown 30 s |

Class overrides: `fireflies.brightness` → none, `fireflies.activity` → none, `herds.dew` → particles, `land.rings` → none, `comet.kink` → motion.

Measured on "Ferns and Thunder" (74 BPM, first 259 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| one light over the river | intro | 0.16 | 0.61 / 0.88 | 0.61 / 0.91 | 0.42 / 0.77 | 0.24 / 0.30 | 0.00 / 0.00 | 0.80 / 0.94 | 27.8 |
| something very large is walking | verse | 0.32 | 0.52 / 0.65 | 0.47 / 0.70 | 0.43 / 0.75 | 0.34 / 0.37 | 0.00 / 0.00 | 0.71 / 0.87 | 32.4 |
| reeds in the mist | verse | 0.46 | 0.54 / 0.65 | 0.50 / 0.72 | 0.48 / 0.75 | 0.42 / 0.45 | 0.20 / 0.69 | 0.52 / 0.69 | 37 |
| the ground begins to answer | build | 0.62 | 0.54 / 0.64 | 0.54 / 0.74 | 0.49 / 0.80 | 0.51 / 0.53 | 0.71 / 0.84 | 0.35 / 0.47 | 41.6 |
| ferns and thunder | drop | 0.84 | 0.52 / 0.62 | 0.51 / 0.69 | 0.46 / 0.74 | 0.65 / 0.67 | 0.00 / 0.00 | 0.03 / 0.13 | 39.3 |
| they stand and look up | break | 0.20 | 0.44 / 0.68 | 0.45 / 0.67 | 0.29 / 0.62 | 0.28 / 0.46 | 0.20 / 0.68 | 0.81 / 0.98 | 0 |
| the herd sets out | build | 0.66 | 0.58 / 0.72 | 0.54 / 0.69 | 0.54 / 0.78 | 0.50 / 0.57 | 0.84 / 1.00 | 0.38 / 0.83 | 30.1 |
| the last morning | drop | 0.92 | 0.53 / 0.62 | 0.52 / 0.68 | 0.46 / 0.72 | 0.69 / 0.72 | 0.00 / 0.00 | 0.02 / 0.08 | 43.9 |
| what the comet was saying | outro | 0.26 | 0.45 / 0.56 | 0.39 / 0.66 | 0.37 / 0.66 | 0.44 / 0.65 | 0.00 / 0.00 | 0.60 / 0.71 | 27.8 |
| **whole track** | | | 0.53 / 0.66 | 0.51 / 0.70 | 0.44 / 0.74 | 0.49 / 0.70 | 0.16 / 0.75 | 0.38 / 0.88 | 32.8 |

## The Abyss (`the-abyss`)

The deep: the bass breathes in the light shafts and the seafloor, the mids pulse the jellies and glowing schools, the treble lights the plankton, and at the music's peak a vortex of glowing fish rings the board.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | light-shafts.intensity | swell | ×0.42 |
| Large (bass, slow) | seafloor.glow | body | ×0.21 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | jellyfish.glow | motion | ×0.3 |
| Medium (mids) | glow-fish-left.brightness | motion | ×0.25 |
| Medium (mids) | glow-fish-right.brightness | motion | ×0.25 |
| Medium (mids) | marine-snow.turbulence | flux | ×0.3 |
| Fine (treble) | plankton.brightness | detail | ×0.45 |
| Fine (treble) | marine-snow.brightness | detail | ×0.25 |
| Song structure | blue-whale.pace | intensity | ×0.15 |
| Song structure | marine-snow.brightness | intensity | ×0.3 |
| Song structure | marine-snow.density | calm | ×-0.35 |
| Song structure | plankton.brightness | intensity | ×0.3 |
| Song structure | plankton.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |
| Song structure | seafloor.light | intensity | ×0.12 |

| When | What | Limits |
|---|---|---|
| music drop | a wave through the world (0.45) | cooldown 45 s |
| music peak | climax-vortex reveal {"hold":14} | cooldown 90 s |
| music section | light-shafts.intensity swells ×0.5 | cooldown 30 s |
| every 60–120 s | great-white pass | group deep, cooldown 20 s |
| every 60–120 s | eagle-rays show {"seconds":2.5,"hold":18} | group deep, cooldown 20 s |

Measured on "Pressure and Light" (72 BPM, first 173 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| descent | intro | 0.15 | 0.53 / 0.77 | 0.53 / 0.84 | 0.25 / 0.69 | 0.17 / 0.22 | 0.00 / 0.00 | 0.99 / 1.00 | 0 |
| reef | verse | 0.42 | 0.57 / 0.77 | 0.53 / 0.74 | 0.25 / 0.55 | 0.35 / 0.37 | 0.10 / 0.49 | 0.68 / 0.83 | 1.1 |
| current | build | 0.62 | 0.52 / 0.82 | 0.55 / 0.66 | 0.53 / 0.72 | 0.42 / 0.46 | 0.72 / 0.85 | 0.54 / 0.61 | 4.5 |
| bioluminescence | drop | 0.82 | 0.53 / 0.70 | 0.53 / 0.67 | 0.35 / 0.58 | 0.58 / 0.59 | 0.00 / 0.00 | 0.17 / 0.20 | 3.4 |
| stillness | break | 0.22 | 0.28 / 0.44 | 0.41 / 0.69 | 0.28 / 0.71 | 0.28 / 0.47 | 0.00 / 0.00 | 0.82 / 0.97 | 0 |
| **whole track** | | | 0.50 / 0.73 | 0.51 / 0.73 | 0.31 / 0.64 | 0.39 / 0.59 | 0.09 / 0.59 | 0.58 / 0.99 | 1.7 |

## Echo Hollow (`echo-hollow`)

Echo Hollow: the slow swell of the music keeps the memory of the rock alight, its mids stir the mist and the threads of the glow-worms, its treble is the wet stone and the water; a build thickens the mist, the drop is answered from the deep of the cave, and the quiet passages belong to the roof.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | cave.memory | swell | ×0.3 |
| Large (bass, slow) | cave.glow | body | ×0.16 |
| Large (bass, slow) | glowworms.glow | swell | ×0.2 |
| Large (bass, slow) | glowworms.wave | body | ×0.45 |
| Large (bass, slow) | mist.glow | swell | ×0.35 |
| Medium (mids) | cave.seep | motion | ×0.5 |
| Medium (mids) | glowworms.sway | motion | ×0.5 |
| Medium (mids) | lake.ripple | motion | ×0.6 |
| Medium (mids) | mist.pace | motion | ×0.5 |
| Medium (mids) | bats.glow | energy | ×0.25 |
| Fine (treble) | cave.shimmer | shimmer | ×0.7 |
| Fine (treble) | glowworms.twinkle | detail | ×0.5 |
| Fine (treble) | lake.glint | detail | ×0.45 |
| Beat | cave.shimmer | accent | ×0.35 |
| Beat | lake.ring | downbeat | ×0.3 |
| Song structure | cave.memory | intensity | ×0.22 |
| Song structure | cave.glow | release | ×0.25 |
| Song structure | glowworms.glow | calm | ×0.3 |
| Song structure | mist.thickness | tension | ×0.4 |

| When | What | Limits |
|---|---|---|
| every 6–13 s | bats pass {"count":1} |  |
| every 8–15 s | cave burst {"from":[-68,6,-134],"strength":0.34,"reach":150,"linger":1.5} | group deep-by-itself |
| every 8–15 s | cave burst {"from":[74,2,-150],"strength":0.34,"reach":150,"linger":1.5} | group deep-by-itself |
| every 8–15 s | cave burst {"from":[0,-4,-190],"strength":0.34,"reach":170,"linger":1.5} | group deep-by-itself |
| music phrase | cave burst {"from":[-68,6,-134],"strength":0.42,"reach":190,"linger":3.4} | group deep, chance 0.7, cooldown 26 s |
| music phrase | cave burst {"from":[74,2,-150],"strength":0.42,"reach":190,"linger":3.4} | group deep, chance 0.7, cooldown 26 s |
| music drop | cave burst {"from":[0,-4,-190],"strength":0.8,"reach":330,"linger":5} | cooldown 20 s |
| music drop | bats pass {"count":4} | cooldown 20 s |
| music break | lake burst {"count":3} | cooldown 16 s |
| every 17–34 s | lake burst {"count":2} |  |
| music calm | glowworms.glow swells ×0.45 | cooldown 30 s |

Class overrides: `cave.memory` → atmosphere, `cave.glow` → light, `cave.shimmer` → particles, `cave.seep` → motion, `lake` → particles, `lake.ripple` → motion, `mist` → atmosphere, `glowworms` → light, `glowworms.sway` → motion, `bats` → creatures.

Measured on "What the Dark Says Back" (86 BPM, first 234 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the lamp goes out | intro | 0.14 | 0.71 / 1.00 | 0.74 / 0.92 | 0.30 / 0.69 | 0.18 / 0.25 | 0.00 / 0.00 | 0.79 / 0.93 | 21.5 |
| a voice, and the same voice | verse | 0.30 | 0.43 / 0.59 | 0.46 / 0.81 | 0.39 / 0.77 | 0.29 / 0.32 | 0.00 / 0.00 | 0.80 / 0.89 | 13.4 |
| it knows the words | verse | 0.46 | 0.50 / 0.65 | 0.45 / 0.74 | 0.47 / 0.79 | 0.42 / 0.45 | 0.13 / 0.57 | 0.54 / 0.74 | 35.8 |
| closer | build | 0.62 | 0.60 / 0.75 | 0.58 / 0.78 | 0.61 / 0.81 | 0.50 / 0.55 | 0.69 / 0.82 | 0.38 / 0.52 | 53.7 |
| the whole hall sings | drop | 0.86 | 0.55 / 0.64 | 0.48 / 0.70 | 0.52 / 0.81 | 0.69 / 0.71 | 0.00 / 0.00 | 0.02 / 0.08 | 55.1 |
| nothing answers | break | 0.16 | 0.17 / 0.32 | 0.37 / 0.68 | 0.18 / 0.47 | 0.36 / 0.63 | 0.00 / 0.00 | 0.64 / 0.92 | 0 |
| something is thinking about it | bridge | 0.42 | 0.49 / 0.66 | 0.49 / 0.71 | 0.45 / 0.72 | 0.36 / 0.40 | 0.13 / 0.57 | 0.66 / 0.92 | 19.7 |
| the cave draws breath | build | 0.66 | 0.62 / 0.74 | 0.57 / 0.77 | 0.61 / 0.79 | 0.50 / 0.59 | 0.69 / 0.82 | 0.42 / 0.62 | 48.4 |
| the dark speaks first | drop | 0.94 | 0.56 / 0.66 | 0.51 / 0.72 | 0.48 / 0.75 | 0.72 / 0.75 | 0.00 / 0.00 | 0.01 / 0.03 | 53.8 |
| it keeps the last word | outro | 0.24 | 0.34 / 0.47 | 0.30 / 0.52 | 0.21 / 0.47 | 0.42 / 0.68 | 0.00 / 0.00 | 0.60 / 0.77 | 21.5 |
| **whole track** | | | 0.51 / 0.67 | 0.49 / 0.74 | 0.45 / 0.76 | 0.50 / 0.73 | 0.10 / 0.61 | 0.39 / 0.80 | 36.9 |

## Enchanted Wilderness (`enchanted-wilderness`)

The wood breathes with the bass: the mist swells and sinks, and strong sections let more light between the trees. The mushrooms glow with the middle of the music, fireflies dance with its treble, and every phrase sends light through the ground. When the music changes, the deer go on, and at its height the stag calls.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | ground.haze | swell | ×0.2 |
| Large (bass, slow) | ground.shafts | swell | ×0.2 |
| Large (bass, slow) | ferns.stir | body | ×0.8 |
| Medium (mids) | foxfire.glow | motion | ×0.4 |
| Fine (treble) | flies.dance | detail | +1 |
| Fine (treble) | flies.brightness | shimmer | ×0.7 |
| Song structure | ground.shafts | intensity | ×0.35 |
| Song structure | leaves.open | intensity | +0.35 |
| Song structure | foxfire.glow | intensity | ×0.2 |
| Song structure | herd.rim | intensity | ×0.3 |

| When | What | Limits |
|---|---|---|
| music phrase | foxfire pass {"column":2} | cooldown 7 s |
| music accent | foxfire pass {"column":8} | cooldown 9 s |
| music drop | foxfire reveal {"power":0.55} | cooldown 30 s |
| music drop | herd reveal | cooldown 60 s |
| music section | herd pass | cooldown 35 s |
| every 40–80 s | herd pass | cooldown 20 s |
| every 50–95 s | foxfire reveal {"power":0.3} | cooldown 25 s |

Class overrides: `ground.haze` → atmosphere, `ground.shafts` → light, `ferns.stir` → motion, `leaves.open` → light, `foxfire.glow` → light, `flies.dance` → motion, `flies.brightness` → particles, `herd.rim` → light.

Measured on "Where the Fireflies Gather" (90 BPM, first 139 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| dusk canopy | intro | 0.15 | 0.54 / 0.76 | 0.62 / 0.95 | 0.42 / 0.70 | 0.18 / 0.23 | 0.00 / 0.00 | 0.88 / 0.99 | 0 |
| deep woods | verse | 0.42 | 0.52 / 0.80 | 0.53 / 0.66 | 0.43 / 0.77 | 0.37 / 0.41 | 0.10 / 0.46 | 0.63 / 0.82 | 19.7 |
| gathering light | build | 0.62 | 0.59 / 0.86 | 0.51 / 0.63 | 0.51 / 0.79 | 0.47 / 0.52 | 0.69 / 0.81 | 0.46 / 0.57 | 45 |
| firefly bloom | drop | 0.84 | 0.53 / 0.77 | 0.55 / 0.67 | 0.44 / 0.75 | 0.64 / 0.66 | 0.00 / 0.00 | 0.04 / 0.12 | 30.9 |
| moss and starlight | break | 0.24 | 0.28 / 0.64 | 0.49 / 0.64 | 0.20 / 0.59 | 0.31 / 0.53 | 0.00 / 0.00 | 0.77 / 0.93 | 0 |
| **whole track** | | | 0.49 / 0.77 | 0.54 / 0.68 | 0.41 / 0.74 | 0.42 / 0.65 | 0.08 / 0.56 | 0.49 / 0.94 | 19 |

## Monarch Grove (`monarch-grove`)

The grove breathes with the music: its opening waves keep to the four-bar breath of "The Trees Are Breathing", the strings deepen them, a build holds them open, a flight takes the insects up, the mids are the air that carries them and the treble glints along their wings.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | monarchs.breath | swell | ×0.3 |
| Large (bass, slow) | monarchs.bask | body | ×0.15 |
| Large (bass, slow) | monarchs.glow | body | ×0.25 |
| Large (bass, slow) | mist.strength | body | ×0.35 |
| Large (bass, slow) | rays-left.intensity | swell | ×0.25 |
| Large (bass, slow) | rays-right.intensity | swell | ×0.25 |
| Medium (mids) | monarchs.wind | motion | ×0.4 |
| Medium (mids) | motes.speed | motion | ×0.5 |
| Medium (mids) | motes.turbulence | flux | ×0.4 |
| Fine (treble) | monarchs.glints | shimmer | +0.9 |
| Fine (treble) | motes.brightness | detail | ×0.4 |
| Beat | monarchs.glints | accent | +0.4 |
| Song structure | monarchs.breath | tension | ×0.5 |
| Song structure | monarchs.flight | intensity | ×0.3 |
| Song structure | monarchs.flight | release | ×0.25 |
| Song structure | monarchs.flight | calm | ×-0.4 |

| When | What | Limits |
|---|---|---|
| music build | monarchs.breath swells ×0.5 | cooldown 40 s |
| music drop | monarchs burst {"lines":3} | cooldown 30 s |
| music drop | a wave through the world (0.6) | cooldown 30 s |
| section:bridge | monarchs.glow swells ×0.6 | cooldown 40 s |
| every 26–55 s | monarchs.wind swells ×1.1 | group grove, cooldown 20 s |
| every 26–55 s | monarchs burst {"lines":1} | group grove, cooldown 45 s |

Class overrides: `monarchs.flight` → creatures, `monarchs.breath` → creatures, `monarchs.bask` → none, `rays-left.intensity` → none, `rays-right.intensity` → none, `mist.strength` → none.

Measured on "The Trees Are Breathing" (184 BPM, first 219 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| frost | intro | 0.16 | 0.63 / 1.00 | 0.59 / 0.91 | 0.65 / 0.84 | 0.28 / 0.36 | 0.00 / 0.00 | 0.71 / 0.85 | 76.7 |
| wings closed | verse | 0.34 | 0.49 / 0.65 | 0.52 / 0.74 | 0.59 / 0.76 | 0.43 / 0.47 | 0.00 / 0.00 | 0.53 / 0.69 | 92 |
| a shiver goes through them | verse | 0.48 | 0.43 / 0.59 | 0.52 / 0.72 | 0.58 / 0.74 | 0.52 / 0.54 | 0.17 / 0.61 | 0.32 / 0.41 | 103.5 |
| the sun reaches the tree | build | 0.66 | 0.57 / 0.71 | 0.51 / 0.76 | 0.58 / 0.77 | 0.60 / 0.66 | 0.74 / 0.90 | 0.14 / 0.25 | 95.8 |
| the whole tree lifts | drop | 0.86 | 0.54 / 0.64 | 0.50 / 0.68 | 0.58 / 0.71 | 0.73 / 0.75 | 0.00 / 0.00 | 0.00 / 0.00 | 103.5 |
| a cloud over the sun | break | 0.22 | 0.36 / 0.67 | 0.36 / 0.61 | 0.32 / 0.68 | 0.41 / 0.66 | 0.00 / 0.00 | 0.64 / 0.79 | 42.2 |
| one tree at night | bridge | 0.12 | 0.18 / 0.61 | 0.42 / 0.78 | 0.19 / 0.57 | 0.21 / 0.30 | 0.00 / 0.00 | 0.92 / 1.00 | 0 |
| the first ray | verse | 0.45 | 0.58 / 0.78 | 0.57 / 0.77 | 0.67 / 0.87 | 0.43 / 0.53 | 0.17 / 0.61 | 0.57 / 1.00 | 92 |
| every tree at once | build | 0.72 | 0.57 / 0.69 | 0.53 / 0.74 | 0.60 / 0.78 | 0.63 / 0.69 | 0.74 / 0.90 | 0.11 / 0.28 | 99.7 |
| the mountain takes off | drop | 0.95 | 0.52 / 0.64 | 0.52 / 0.71 | 0.59 / 0.71 | 0.78 / 0.79 | 0.00 / 0.00 | 0.00 / 0.00 | 101 |
| the wings settle | outro | 0.25 | 0.39 / 0.62 | 0.35 / 0.59 | 0.43 / 0.71 | 0.49 / 0.71 | 0.00 / 0.00 | 0.61 / 0.70 | 80.5 |
| **whole track** | | | 0.49 / 0.67 | 0.50 / 0.73 | 0.54 / 0.75 | 0.56 / 0.79 | 0.13 / 0.68 | 0.33 / 0.79 | 85.2 |

## Ember Foundry (`ember-foundry`)

A forge at work: the bass makes the furnace breathe, the iron on the anvil answers the mids, the treble throws more sparks, strong sections thicken the smoke. The hammer itself needs no drive: it strikes on the beat, and rests in the breaks. At a drop, and now and then, the furnace flares up by itself.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | hall.fires | swell | ×0.3 |
| Medium (mids) | machines.iron | motion | ×0.26 |
| Fine (treble) | sparks.amount | detail | ×0.6 |
| Fine (treble) | sparks.embers | shimmer | ×0.8 |
| Song structure | hall.fires | intensity | ×0.24 |
| Song structure | hall.smoke | intensity | ×0.22 |
| Song structure | steam.density | calm | ×0.3 |

| When | What | Limits |
|---|---|---|
| music drop | hall burst {"power":0.9,"long":1.6,"blow":1.1} | cooldown 30 s |
| every 35–70 s | hall burst {"power":0.65,"long":1.1} | cooldown 12 s |
| music accent | sparks.embers swells ×0.9 | chance 0.35, cooldown 6 s |

Class overrides: `hall.fires` → light, `hall.smoke` → atmosphere, `machines.iron` → light, `sparks` → particles, `steam` → particles.

Measured on "Anvil Pulse" (128 BPM, first 105 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| ignition | intro | 0.30 | 0.79 / 0.91 | 0.60 / 0.69 | 0.54 / 0.68 | 0.31 / 0.42 | 0.00 / 0.00 | 0.70 / 0.84 | 68.1 |
| press | verse | 0.55 | 0.67 / 0.71 | 0.59 / 0.75 | 0.69 / 0.81 | 0.55 / 0.58 | 0.09 / 0.41 | 0.25 / 0.48 | 68 |
| heat | build | 0.75 | 0.69 / 0.78 | 0.61 / 0.70 | 0.65 / 0.75 | 0.65 / 0.68 | 0.73 / 0.89 | 0.07 / 0.19 | 68 |
| molten | drop | 0.95 | 0.65 / 0.70 | 0.54 / 0.65 | 0.59 / 0.73 | 0.77 / 0.79 | 0.01 / 0.00 | 0.00 / 0.00 | 64 |
| cooling | break | 0.40 | 0.36 / 0.65 | 0.47 / 0.67 | 0.27 / 0.65 | 0.50 / 0.72 | 0.00 / 0.00 | 0.61 / 0.70 | 44 |
| **whole track** | | | 0.64 / 0.77 | 0.56 / 0.69 | 0.57 / 0.77 | 0.58 / 0.77 | 0.13 / 0.67 | 0.27 / 0.70 | 63.4 |

## Ember Core (`ember-core`)

A volcano in its first night: the fountains leap with the middle of the music and stand higher in strong sections, the bass swells as heat in the rivers, energy makes the lava run faster and the treble throws more of it. At a drop the fountains shoot up, and now and then fresh lava comes down all channels by itself.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | land.heat | swell | ×0.07 |
| Large (bass, slow) | sky.glow | swell | ×0.3 |
| Medium (mids) | land.pace | energy | ×0.7 |
| Medium (mids) | fountains.height | motion | ×0.4 |
| Fine (treble) | fountains.amount | detail | ×0.22 |
| Fine (treble) | sky.starlight | shimmer | ×0.4 |
| Song structure | land.heat | intensity | ×0.04 |
| Song structure | fountains.height | intensity | ×0.3 |
| Song structure | smoke.density | intensity | ×0.2 |
| Song structure | sky.glow | intensity | ×0.2 |

| When | What | Limits |
|---|---|---|
| music drop | land burst {"power":1.1,"long":1.8} | cooldown 30 s |
| music drop | land pass {"power":0.6,"seconds":4,"tail":0.45} | cooldown 30 s |
| every 40–80 s | land pass {"power":0.45,"seconds":7,"tail":0.5} | cooldown 20 s |
| every 25–55 s | land burst {"power":0.7,"long":1.3} | cooldown 12 s |

Class overrides: `land.heat` → light, `land.pace` → motion, `land.brightness` → light, `fountains` → particles, `smoke` → atmosphere.

Measured on "Heart of the Mountain" (112 BPM, first 111 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| deep fire | intro | 0.20 | 0.68 / 0.94 | 0.64 / 0.89 | 0.34 / 0.64 | 0.26 / 0.33 | 0.00 / 0.00 | 0.73 / 0.89 | 45.5 |
| magma | verse | 0.45 | 0.61 / 0.70 | 0.50 / 0.61 | 0.49 / 0.71 | 0.45 / 0.48 | 0.09 / 0.43 | 0.47 / 0.66 | 57.8 |
| pressure | build | 0.68 | 0.37 / 0.56 | 0.56 / 0.68 | 0.51 / 0.81 | 0.48 / 0.52 | 0.67 / 0.78 | 0.40 / 0.43 | 28 |
| eruption | drop | 0.90 | 0.63 / 0.72 | 0.53 / 0.65 | 0.58 / 0.76 | 0.72 / 0.75 | 0.00 / 0.00 | 0.03 / 0.12 | 56 |
| cooling | break | 0.28 | 0.39 / 0.66 | 0.39 / 0.66 | 0.14 / 0.30 | 0.28 / 0.48 | 0.00 / 0.00 | 0.84 / 0.98 | 0 |
| **whole track** | | | 0.57 / 0.73 | 0.52 / 0.68 | 0.44 / 0.73 | 0.48 / 0.74 | 0.08 / 0.53 | 0.43 / 0.90 | 44.2 |

## Northern Lights (`northern-lights`)

Aurora: the bass moves the main curtains, the mids light the far aurora and the sky, the treble lights the stars and snow, phrases send light along the curtains and drops flare the far bands.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | aurora-main.intensity | swell | ×0.42 |
| Large (bass, slow) | aurora-main.speed | body | ×0.35 |
| Large (bass, slow) | mirror-lake.glow | swell | ×0.21 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | aurora-far.intensity | motion | ×0.25 |
| Medium (mids) | sky.glow | motion | ×0.12 |
| Fine (treble) | sky.stars | detail | ×0.35 |
| Fine (treble) | snow.brightness | detail | ×0.3 |
| Song structure | snow.brightness | intensity | ×0.3 |
| Song structure | snow.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |
| Song structure | tundra.light | intensity | ×0.12 |

| When | What | Limits |
|---|---|---|
| music phrase | aurora-main.intensity swells ×0.5 | chance 0.5, cooldown 20 s |
| music drop | aurora-far.intensity swells ×0.8 | cooldown 40 s |
| music drop | a wave through the world (0.45) | cooldown 45 s |
| every 30–70 s | meteors burst {"count":1} | cooldown 20 s |

Measured on "Curtains of the Sky" (80 BPM, first 156 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| polar night | intro | 0.15 | 0.41 / 0.71 | 0.61 / 0.95 | 0.36 / 0.60 | 0.18 / 0.22 | 0.00 / 0.00 | 0.99 / 1.00 | 0 |
| first glow | verse | 0.40 | 0.46 / 0.85 | 0.53 / 0.67 | 0.37 / 0.71 | 0.36 / 0.38 | 0.10 / 0.48 | 0.66 / 0.85 | 16.3 |
| rising curtains | build | 0.62 | 0.26 / 0.66 | 0.49 / 0.61 | 0.54 / 0.82 | 0.45 / 0.49 | 0.70 / 0.83 | 0.49 / 0.60 | 45 |
| corona | drop | 0.82 | 0.64 / 0.79 | 0.55 / 0.67 | 0.47 / 0.72 | 0.65 / 0.67 | 0.00 / 0.00 | 0.03 / 0.11 | 41.3 |
| after light | break | 0.22 | 0.27 / 0.64 | 0.49 / 0.66 | 0.19 / 0.50 | 0.29 / 0.52 | 0.00 / 0.00 | 0.81 / 0.98 | 0 |
| **whole track** | | | 0.47 / 0.77 | 0.54 / 0.68 | 0.39 / 0.71 | 0.42 / 0.66 | 0.09 / 0.58 | 0.53 / 1.00 | 21.2 |

## Future Nights (`future-nights`)

Neon city: the bass lights the river, the mids move the traffic, the treble lights the aircraft and the rain, and some downbeats send a soft wash of light over the water.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | river.glow | body | ×0.35 |
| Large (bass, slow) | river.amplitude | swell | ×0.21 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | traffic.brightness | motion | ×0.25 |
| Medium (mids) | traffic.lamps | motion | ×0.15 |
| Fine (treble) | aircraft.brightness | detail | ×0.35 |
| Fine (treble) | rain.brightness | detail | ×0.35 |
| Beat | splashes.brightness | accent | ×0.5 |
| Song structure | rain.brightness | intensity | ×0.3 |
| Song structure | rain.density | calm | ×-0.35 |
| Song structure | splashes.brightness | intensity | ×0.3 |
| Song structure | splashes.density | calm | ×-0.35 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music downbeat | river.glow swells ×0.3 | chance 0.3, cooldown 4 s |
| music section | sky.glow swells ×0.25 | cooldown 30 s |
| music drop | a wave through the world (0.5) | cooldown 45 s |

Measured on "Afterglow District" (118 BPM, first 106 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| rain on glass | intro | 0.20 | 0.65 / 0.95 | 0.65 / 0.97 | 0.63 / 0.83 | 0.23 / 0.29 | 0.00 / 0.00 | 0.90 / 1.00 | 18.4 |
| streetlights | verse | 0.45 | 0.66 / 0.70 | 0.53 / 0.63 | 0.60 / 0.79 | 0.49 / 0.53 | 0.09 / 0.42 | 0.38 / 0.73 | 83 |
| overpass | build | 0.68 | 0.70 / 0.84 | 0.58 / 0.70 | 0.52 / 0.72 | 0.58 / 0.61 | 0.66 / 0.78 | 0.20 / 0.27 | 66.4 |
| neon rush | drop | 0.90 | 0.59 / 0.65 | 0.53 / 0.61 | 0.62 / 0.78 | 0.75 / 0.77 | 0.00 / 0.00 | 0.01 / 0.02 | 79.3 |
| last train | break | 0.28 | 0.45 / 0.73 | 0.47 / 0.64 | 0.39 / 0.65 | 0.41 / 0.67 | 0.00 / 0.00 | 0.63 / 0.75 | 7.4 |
| **whole track** | | | 0.61 / 0.74 | 0.54 / 0.66 | 0.57 / 0.78 | 0.53 / 0.77 | 0.08 / 0.52 | 0.37 / 0.83 | 59 |

## Night Train (`night-train`)

The music drives the train: its intensity sets the speed over many seconds. The bass breathes through the snow of the land and the villages, the mids stir the wires, the treble sparkles in the snow crystals and the falling flakes, a build thickens the snow, quiet passages belong to the stars, and where the song goes into its tunnel the train does too.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | land.brightness | swell | ×0.14 |
| Large (bass, slow) | land.glitter | body | ×0.35 |
| Large (bass, slow) | lighthouse.brightness | swell | ×0.2 |
| Medium (mids) | lights.brightness | body | ×0.14 |
| Medium (mids) | trackside.brightness | motion | ×0.3 |
| Medium (mids) | express.brightness | body | ×0.15 |
| Fine (treble) | land.crystals | detail | ×0.55 |
| Fine (treble) | snow.brightness | detail | ×0.35 |
| Fine (treble) | sky.stars | shimmer | ×0.35 |
| Song structure | lights.brightness | release | ×0.2 |
| Song structure | snow.size | tension | ×0.25 |
| Song structure | sky.stars | calm | ×0.3 |
| Song structure | sky.cloud | tension | ×0.35 |
| Song structure | journey.pace | intensity | ×0.12 |

| When | What | Limits |
|---|---|---|
| section:break | tunnel show {"inside":9.6} | cooldown 120 s |
| every 48–95 s | express pass {"coaches":4} | group line, cooldown 30 s |
| every 48–95 s | express pass {"coaches":9} | group line, cooldown 30 s |
| every 48–95 s | meteors burst {"count":1} | group line, cooldown 30 s |
| music drop | a wave through the world (0.5) | cooldown 45 s |
| music peak | land.glitter swells ×0.5 | cooldown 40 s |

Class overrides: `journey.pace` → none, `meteors.brightness` → none.

Measured on "Sleeper to the Coast" (152 BPM, first 189 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| lights out | intro | 0.20 | 0.74 / 0.87 | 0.71 / 0.97 | 0.68 / 0.82 | 0.22 / 0.34 | 0.00 / 0.00 | 0.76 / 0.93 | 38 |
| dark fields | verse | 0.38 | 0.55 / 0.75 | 0.45 / 0.75 | 0.51 / 0.77 | 0.47 / 0.50 | 0.00 / 0.00 | 0.42 / 0.60 | 106.9 |
| villages | verse | 0.54 | 0.54 / 0.63 | 0.51 / 0.68 | 0.51 / 0.71 | 0.56 / 0.58 | 0.00 / 0.00 | 0.22 / 0.36 | 97.4 |
| the frozen lake | bridge | 0.28 | 0.38 / 0.71 | 0.42 / 0.81 | 0.28 / 0.69 | 0.35 / 0.49 | 0.08 / 0.38 | 0.63 / 0.77 | 23.7 |
| the pass | build | 0.60 | 0.58 / 0.81 | 0.60 / 0.84 | 0.61 / 0.80 | 0.56 / 0.62 | 0.78 / 0.98 | 0.28 / 0.71 | 101.3 |
| the summit | build | 0.72 | 0.59 / 0.66 | 0.50 / 0.59 | 0.64 / 0.77 | 0.65 / 0.67 | 0.65 / 0.69 | 0.04 / 0.08 | 104.5 |
| the tunnel | break | 0.18 | 0.38 / 0.62 | 0.17 / 0.46 | 0.11 / 0.54 | 0.36 / 0.63 | 0.15 / 0.48 | 0.67 / 0.94 | 33.3 |
| the coast at dawn | drop | 0.88 | 0.59 / 0.83 | 0.57 / 0.92 | 0.57 / 0.75 | 0.67 / 0.75 | 0.08 / 0.38 | 0.17 / 0.75 | 83.1 |
| the sea | drop | 0.96 | 0.56 / 0.65 | 0.54 / 0.69 | 0.54 / 0.74 | 0.78 / 0.81 | 0.00 / 0.00 | 0.00 / 0.00 | 80.7 |
| the next night | outro | 0.32 | 0.49 / 0.63 | 0.35 / 0.57 | 0.43 / 0.62 | 0.56 / 0.77 | 0.00 / 0.00 | 0.59 / 0.70 | 104.5 |
| **whole track** | | | 0.53 / 0.74 | 0.49 / 0.78 | 0.48 / 0.75 | 0.53 / 0.76 | 0.13 / 0.65 | 0.36 / 0.77 | 77.6 |

## Wall of Sand (`wall-of-sand`)

The storm breathes with the low voices: the wall swells with them, slowly, and the wind grows with the whole music. The snakes of sand run with the drum, the palms and the flying grains with the flute and the oud, the stars tremble in the treble. An accent lights the wall a little from inside, a build thickens the sand on the ground, and the drop sends a gust over the plain and wakes the lightning.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | weather.swell | swell | +0.6 |
| Large (bass, slow) | weather.wind | intensity | ×0.14 |
| Large (bass, slow) | wall.brightness | swell | ×0.1 |
| Medium (mids) | weather.light | accent | ×0.4 |
| Medium (mids) | land.snakes | body | ×0.3 |
| Medium (mids) | sand.amount | motion | ×0.35 |
| Medium (mids) | palms.bend | motion | ×0.16 |
| Fine (treble) | sand.brightness | detail | ×0.3 |
| Fine (treble) | sky.starlight | shimmer | ×0.4 |
| Song structure | land.snakes | tension | ×0.35 |
| Song structure | sky.exposure | calm | ×0.06 |
| Song structure | wreck.brightness | release | ×0.1 |

| When | What | Limits |
|---|---|---|
| every 17–36 s | weather pass | cooldown 10 s |
| music build | weather pass | cooldown 20 s |
| music drop | weather pass | group drop, cooldown 25 s |
| music drop | weather burst | cooldown 40 s |
| music peak | land.snakes swells ×0.6 | cooldown 45 s |

Class overrides: `weather.wind` → motion, `weather.swell` → motion, `weather.light` → light, `land.snakes` → particles, `sand.amount` → particles, `palms.bend` → motion.

Measured on "Four Winds" (118 BPM, first 274 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the horizon | intro | 0.18 | 0.38 / 0.68 | 0.64 / 0.96 | 0.58 / 0.81 | 0.22 / 0.29 | 0.00 / 0.00 | 0.82 / 0.94 | 30.9 |
| the dunes | verse | 0.36 | 0.62 / 0.75 | 0.53 / 0.67 | 0.51 / 0.70 | 0.39 / 0.44 | 0.00 / 0.00 | 0.59 / 0.71 | 35.1 |
| the palms | verse | 0.54 | 0.61 / 0.67 | 0.54 / 0.71 | 0.48 / 0.74 | 0.50 / 0.55 | 0.14 / 0.59 | 0.35 / 0.48 | 43.6 |
| the light goes | build | 0.68 | 0.55 / 0.66 | 0.48 / 0.68 | 0.54 / 0.73 | 0.60 / 0.65 | 0.81 / 1.00 | 0.13 / 0.23 | 73 |
| under the wall | drop | 0.94 | 0.62 / 0.68 | 0.54 / 0.66 | 0.52 / 0.70 | 0.76 / 0.78 | 0.00 / 0.00 | 0.00 / 0.00 | 70.3 |
| inside | break | 0.30 | 0.25 / 0.45 | 0.40 / 0.69 | 0.43 / 0.69 | 0.41 / 0.58 | 0.27 / 0.75 | 0.65 / 0.70 | 59 |
| it turns | build | 0.74 | 0.67 / 0.75 | 0.70 / 0.80 | 0.63 / 0.78 | 0.56 / 0.66 | 0.70 / 0.84 | 0.33 / 0.65 | 67.5 |
| all its wind | drop | 1.00 | 0.62 / 0.73 | 0.53 / 0.64 | 0.48 / 0.68 | 0.79 / 0.82 | 0.00 / 0.00 | 0.00 / 0.00 | 73 |
| clear air | outro | 0.22 | 0.21 / 0.43 | 0.39 / 0.61 | 0.32 / 0.64 | 0.31 / 0.56 | 0.00 / 0.00 | 0.79 / 0.93 | 4.2 |
| **whole track** | | | 0.53 / 0.69 | 0.52 / 0.70 | 0.49 / 0.72 | 0.53 / 0.80 | 0.13 / 0.68 | 0.37 / 0.86 | 50.4 |

## Christmas Eve (`christmas-eve`)

Christmas: the lamps of the great tree breathe with the bass and twinkle with the treble, strong sections make the windows and the lanterns burn warmer, the wind over the snow follows the energy and its crystals glint with the highest notes. At a drop, and now and then by himself, Santa sets out for a round over the valley.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | tree.lights | swell | ×0.34 |
| Large (bass, slow) | cottage.warmth | swell | ×0.2 |
| Large (bass, slow) | team.lantern | swell | ×0.18 |
| Medium (mids) | snow.drift | energy | ×0.3 |
| Fine (treble) | tree.twinkle | shimmer | ×0.9 |
| Fine (treble) | snow.sparkle | shimmer | ×0.8 |
| Fine (treble) | sky.starlight | detail | ×0.3 |
| Fine (treble) | snowfall.brightness | detail | ×0.3 |
| Song structure | tree.lights | intensity | ×0.24 |
| Song structure | cottage.warmth | intensity | ×0.16 |
| Song structure | snow.drift | intensity | ×0.3 |
| Song structure | sky.glow | intensity | ×0.18 |
| Song structure | snowfall.amount | intensity | ×0.2 |
| Song structure | snowfall.amount | calm | ×-0.18 |

| When | What | Limits |
|---|---|---|
| music drop | tree.lights swells ×0.5 | cooldown 40 s |
| music build | snow.drift swells ×0.6 | cooldown 40 s |
| music accent | snowfall.brightness swells ×0.5 | chance 0.3, cooldown 5 s |
| music drop | team pass | cooldown 60 s |
| every 85–150 s | team pass | cooldown 30 s |

Class overrides: `sky.starlight` → light, `cottage.warmth` → light, `tree.twinkle` → light, `team.lantern` → light, `snowfall` → particles.

Measured on "One Horse Open" (104 BPM, first 222 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| a bell in the snow | intro | 0.16 | 0.53 / 0.72 | 0.66 / 0.93 | 0.66 / 0.86 | 0.21 / 0.32 | 0.00 / 0.00 | 0.82 / 0.96 | 35.8 |
| dashing through the snow | verse | 0.40 | 0.57 / 0.95 | 0.52 / 0.73 | 0.53 / 0.73 | 0.43 / 0.46 | 0.00 / 0.00 | 0.52 / 0.70 | 55.2 |
| bells on bobtail ring | verse | 0.52 | 0.57 / 0.64 | 0.52 / 0.68 | 0.57 / 0.76 | 0.52 / 0.53 | 0.00 / 0.00 | 0.32 / 0.45 | 58.5 |
| four of them | verse | 0.62 | 0.61 / 0.67 | 0.51 / 0.69 | 0.56 / 0.73 | 0.57 / 0.59 | 0.07 / 0.33 | 0.20 / 0.27 | 61.8 |
| up the hill | build | 0.74 | 0.63 / 0.71 | 0.62 / 0.74 | 0.64 / 0.77 | 0.63 / 0.66 | 0.66 / 0.74 | 0.09 / 0.15 | 58.5 |
| all five | drop | 0.92 | 0.60 / 0.67 | 0.51 / 0.67 | 0.57 / 0.73 | 0.74 / 0.76 | 0.00 / 0.00 | 0.00 / 0.00 | 63.4 |
| the moon comes out | break | 0.20 | 0.46 / 0.68 | 0.45 / 0.70 | 0.40 / 0.67 | 0.36 / 0.64 | 0.00 / 0.00 | 0.70 / 0.85 | 9.8 |
| ringing the changes | verse | 0.60 | 0.63 / 0.75 | 0.56 / 0.67 | 0.60 / 0.76 | 0.51 / 0.57 | 0.07 / 0.33 | 0.38 / 0.78 | 61.7 |
| up and over the trees | build | 0.80 | 0.65 / 0.73 | 0.58 / 0.67 | 0.67 / 0.80 | 0.65 / 0.70 | 0.66 / 0.74 | 0.08 / 0.16 | 58.5 |
| one horse open | drop | 1.00 | 0.60 / 0.66 | 0.53 / 0.69 | 0.55 / 0.71 | 0.78 / 0.80 | 0.00 / 0.00 | 0.00 / 0.00 | 61.8 |
| home | outro | 0.22 | 0.43 / 0.66 | 0.43 / 0.67 | 0.38 / 0.58 | 0.39 / 0.70 | 0.00 / 0.00 | 0.68 / 0.84 | 16.2 |
| **whole track** | | | 0.57 / 0.69 | 0.53 / 0.71 | 0.55 / 0.75 | 0.56 / 0.78 | 0.07 / 0.33 | 0.31 / 0.82 | 50.6 |

## Dead Acre (`dead-acre`)

Dead Acre: the bass rolls the ground fog, the mids make the yard lamps hum brighter, sections quicken the horde, and bats come and go.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | ground-fog.density | swell | ×0.168 |
| Large (bass, slow) | ground-fog.drift | body | ×0.28 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Medium (mids) | lamps.glow | motion | ×0.25 |
| Song structure | horde.tempo | intensity | ×0.15 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music drop | a wave through the world (0.3) | cooldown 45 s |
| every 60–120 s | bats pass | cooldown 20 s |

Measured on "Fog Line" (64 BPM, first 180 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| mist | intro | 0.12 | 0.73 / 0.94 | 0.69 / 0.91 | 0.21 / 0.58 | 0.17 / 0.23 | 0.00 / 0.00 | 0.98 / 1.00 | 12 |
| the field | verse | 0.34 | 0.49 / 0.65 | 0.44 / 0.61 | 0.24 / 0.58 | 0.31 / 0.33 | 0.00 / 0.00 | 0.77 / 0.90 | 16 |
| shapes in the grey | verse | 0.48 | 0.52 / 0.65 | 0.47 / 0.62 | 0.42 / 0.63 | 0.43 / 0.45 | 0.20 / 0.70 | 0.51 / 0.67 | 32 |
| closer | build | 0.70 | 0.53 / 0.66 | 0.53 / 0.65 | 0.47 / 0.66 | 0.53 / 0.56 | 0.74 / 0.89 | 0.31 / 0.46 | 32 |
| lights out | drop | 0.92 | 0.57 / 0.68 | 0.48 / 0.59 | 0.48 / 0.65 | 0.69 / 0.72 | 0.01 / 0.00 | 0.03 / 0.12 | 44 |
| silence | break | 0.20 | 0.43 / 0.65 | 0.29 / 0.57 | 0.10 / 0.27 | 0.36 / 0.64 | 0.41 / 0.80 | 0.69 / 0.91 | 16 |
| they are here | drop | 0.88 | 0.60 / 0.71 | 0.55 / 0.75 | 0.55 / 0.71 | 0.63 / 0.70 | 0.00 / 0.00 | 0.17 / 0.75 | 46 |
| fog returns | outro | 0.30 | 0.48 / 0.70 | 0.38 / 0.66 | 0.27 / 0.47 | 0.43 / 0.64 | 0.00 / 0.00 | 0.61 / 0.70 | 28 |
| **whole track** | | | 0.55 / 0.71 | 0.48 / 0.67 | 0.37 / 0.64 | 0.47 / 0.71 | 0.13 / 0.65 | 0.46 / 0.92 | 30.3 |

## The Veil (`the-veil`)

A wood in the mist: the bass lets the mist swell and sink, strong sections make it shine round the moon, the middle of the music breathes in the lights over the water and the treble lets them dance and glitter. At a drop the mist opens, and when the music changes the giant wades on.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | mist.haze | swell | ×0.16 |
| Large (bass, slow) | mist.stir | body | ×0.3 |
| Large (bass, slow) | sky.glow | swell | ×0.12 |
| Medium (mids) | lights.glow | motion | ×0.35 |
| Medium (mids) | water.stirred | energy | ×0.004 |
| Fine (treble) | lights.dance | detail | ×0.8 |
| Fine (treble) | water.sparkle | shimmer | ×0.8 |
| Song structure | sky.glow | intensity | ×0.3 |
| Song structure | lights.glow | intensity | ×0.25 |
| Song structure | stag.rim | intensity | ×0.35 |

| When | What | Limits |
|---|---|---|
| music drop | stag reveal {"power":0.6,"long":8} | cooldown 40 s |
| music calm | stag pass | cooldown 45 s |
| every 45–90 s | stag reveal {"power":0.35,"long":7} | cooldown 20 s |
| every 60–110 s | stag pass | cooldown 40 s |

Class overrides: `mist.haze` → atmosphere, `mist.stir` → motion, `sky.glow` → light, `lights.glow` → light, `lights.dance` → motion, `water.sparkle` → light, `water.stirred` → motion, `stag` → light.

Measured on "Beyond the Mist" (58 BPM, first 300 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| still water | intro | 0.10 | 0.53 / 0.95 | 0.46 / 0.90 | 0.08 / 0.37 | 0.15 / 0.21 | 0.00 / 0.00 | 0.94 / 1.00 | 0 |
| the drowned wood | verse | 0.30 | 0.52 / 0.73 | 0.53 / 0.73 | 0.14 / 0.46 | 0.28 / 0.30 | 0.00 / 0.00 | 0.82 / 0.94 | 0 |
| shapes in the far fog | verse | 0.48 | 0.51 / 0.72 | 0.54 / 0.69 | 0.33 / 0.53 | 0.39 / 0.42 | 0.10 / 0.51 | 0.58 / 0.62 | 0 |
| something moves | build | 0.68 | 0.56 / 0.71 | 0.53 / 0.68 | 0.29 / 0.48 | 0.50 / 0.52 | 0.88 / 1.00 | 0.35 / 0.50 | 1.8 |
| the veil lifts | drop | 0.86 | 0.49 / 0.69 | 0.55 / 0.68 | 0.37 / 0.58 | 0.60 / 0.62 | 0.00 / 0.00 | 0.11 / 0.17 | 0.9 |
| it passes | break | 0.22 | 0.49 / 0.67 | 0.42 / 0.70 | 0.04 / 0.12 | 0.27 / 0.43 | 0.00 / 0.00 | 0.84 / 0.98 | 0 |
| deeper in | verse | 0.56 | 0.48 / 0.57 | 0.70 / 0.78 | 0.38 / 0.63 | 0.27 / 0.30 | 0.00 / 0.00 | 0.90 / 0.92 | 0 |
| **whole track** | | | 0.51 / 0.71 | 0.52 / 0.71 | 0.23 / 0.52 | 0.39 / 0.61 | 0.12 / 0.70 | 0.58 / 0.98 | 0.4 |

## Ashen Vigil (`ashen-vigil`)

Ashen Vigil: the bass breathes through the fire-lit sky, builds thicken the smoke, the treble shifts the falling ash, and very rarely a distant sun is born.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.glow | swell | ×0.168 |
| Large (bass, slow) | sky.fire | body | ×0.28 |
| Fine (treble) | ash.opacity | detail | ×0.15 |
| Song structure | smoke-layers.opacity | tension | ×0.2 |

| When | What | Limits |
|---|---|---|
| every 150–300 s | detonations burst | cooldown 20 s |

Measured on "Witness" (66 BPM, first 211 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| dusk | intro | 0.15 | 0.55 / 0.96 | 0.57 / 0.79 | 0.02 / 0.02 | 0.18 / 0.23 | 0.00 / 0.00 | 0.98 / 1.00 | 0 |
| the plain | verse | 0.36 | 0.49 / 0.64 | 0.51 / 0.66 | 0.35 / 0.59 | 0.34 / 0.37 | 0.00 / 0.00 | 0.70 / 0.86 | 22 |
| first light | verse | 0.50 | 0.53 / 0.68 | 0.52 / 0.63 | 0.31 / 0.51 | 0.42 / 0.45 | 0.14 / 0.60 | 0.52 / 0.63 | 19.3 |
| ascent | build | 0.70 | 0.51 / 0.63 | 0.56 / 0.69 | 0.45 / 0.74 | 0.49 / 0.53 | 0.73 / 0.88 | 0.37 / 0.46 | 0 |
| witness | drop | 0.88 | 0.52 / 0.63 | 0.53 / 0.66 | 0.42 / 0.64 | 0.64 / 0.66 | 0.00 / 0.00 | 0.05 / 0.19 | 22 |
| ash | break | 0.24 | 0.46 / 0.68 | 0.40 / 0.62 | 0.01 / 0.07 | 0.30 / 0.52 | 0.00 / 0.00 | 0.77 / 0.94 | 0 |
| vigil | outro | 0.30 | 0.45 / 0.64 | 0.58 / 0.76 | 0.38 / 0.54 | 0.30 / 0.33 | 0.00 / 0.00 | 0.80 / 0.88 | 8.2 |
| **whole track** | | | 0.51 / 0.67 | 0.52 / 0.67 | 0.29 / 0.58 | 0.40 / 0.65 | 0.08 / 0.45 | 0.56 / 0.98 | 13.7 |

## The Warden's Spire (`wardens-spire`)

The tower: the bass drives the heat in the land and the sky's glow, sections set the sentinels' pace, builds gather the storm and drops roll a front of heat across the land.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | land.heat | body | ×0.35 |
| Large (bass, slow) | sky.glow | swell | ×0.21 |
| Large (bass, slow) | sky.exposure | swell | ×0.04 |
| Song structure | sentinels.pace | intensity | ×0.2 |
| Song structure | sky.glow | intensity | ×0.2 |
| Song structure | sky.exposure | intensity | ×0.14 |

| When | What | Limits |
|---|---|---|
| music peak | storm burst | cooldown 40 s |
| music drop | a wave through the world (0.45) | cooldown 45 s |
| every 40–90 s | storm burst | cooldown 20 s |

Measured on "The Sleepless Watch" (70 BPM, first 165 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| ash on the wind | intro | 0.14 | 0.68 / 0.96 | 0.71 / 0.95 | 0.31 / 0.59 | 0.18 / 0.25 | 0.00 / 0.00 | 0.96 / 1.00 | 13.1 |
| the vigil | verse | 0.34 | 0.50 / 0.67 | 0.48 / 0.63 | 0.29 / 0.53 | 0.33 / 0.36 | 0.00 / 0.00 | 0.72 / 0.86 | 21.9 |
| the turning rings | verse | 0.50 | 0.48 / 0.67 | 0.49 / 0.62 | 0.33 / 0.56 | 0.42 / 0.46 | 0.20 / 0.69 | 0.52 / 0.65 | 19.7 |
| the gaze turns | build | 0.72 | 0.56 / 0.71 | 0.52 / 0.67 | 0.45 / 0.64 | 0.53 / 0.58 | 0.72 / 0.86 | 0.31 / 0.49 | 26.2 |
| the warden wakes | drop | 0.95 | 0.55 / 0.70 | 0.48 / 0.60 | 0.44 / 0.67 | 0.68 / 0.72 | 0.01 / 0.00 | 0.03 / 0.13 | 21.9 |
| embers | break | 0.22 | 0.42 / 0.57 | 0.26 / 0.54 | 0.15 / 0.36 | 0.37 / 0.62 | 0.40 / 0.79 | 0.66 / 0.90 | 8.7 |
| the black citadel | drop | 0.90 | 0.58 / 0.71 | 0.53 / 0.72 | 0.51 / 0.72 | 0.61 / 0.69 | 0.01 / 0.00 | 0.20 / 0.78 | 28.4 |
| the long dark | outro | 0.30 | 0.47 / 0.65 | 0.39 / 0.65 | 0.20 / 0.42 | 0.41 / 0.63 | 0.00 / 0.00 | 0.62 / 0.77 | 13.1 |
| **whole track** | | | 0.53 / 0.71 | 0.49 / 0.66 | 0.36 / 0.62 | 0.47 / 0.69 | 0.13 / 0.65 | 0.46 / 0.90 | 20.4 |

## Red Horizon (`red-horizon`)

Machine war: the bass sets the walkers' stride, the mids the patrols, the treble the sparks and embers, sections raise the distant explosions and drops make the machines take notice.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | walkers.pace | body | ×0.28 |
| Large (bass, slow) | sky.glow | swell | ×0.168 |
| Medium (mids) | machines.pace | motion | ×0.25 |
| Medium (mids) | ash.turbulence | motion | ×0.3 |
| Fine (treble) | embers.brightness | detail | ×0.45 |
| Song structure | explosions.rate | intensity | ×0.4 |
| Song structure | ash.brightness | intensity | ×0.3 |
| Song structure | ash.density | calm | ×-0.35 |
| Song structure | embers.brightness | intensity | ×0.3 |
| Song structure | embers.density | calm | ×-0.35 |

| When | What | Limits |
|---|---|---|
| music drop | machines burst | cooldown 30 s |
| music drop | a wave through the world (0.4) | cooldown 45 s |

Class overrides: `explosions.rate` → events, `smoke.rate` → atmosphere.

Measured on "Iron Meridian" (96 BPM, first 140 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| cold start | intro | 0.25 | 0.64 / 0.97 | 0.63 / 0.95 | 0.32 / 0.77 | 0.23 / 0.28 | 0.00 / 0.00 | 0.90 / 1.00 | 0 |
| patrol | verse | 0.50 | 0.62 / 0.73 | 0.52 / 0.67 | 0.53 / 0.79 | 0.48 / 0.51 | 0.09 / 0.45 | 0.41 / 0.69 | 66 |
| assembly | build | 0.72 | 0.60 / 0.71 | 0.48 / 0.62 | 0.56 / 0.79 | 0.59 / 0.62 | 0.80 / 0.99 | 0.15 / 0.30 | 60 |
| red horizon | drop | 0.95 | 0.64 / 0.79 | 0.52 / 0.67 | 0.51 / 0.75 | 0.74 / 0.76 | 0.00 / 0.00 | 0.01 / 0.02 | 61.5 |
| smoke | break | 0.35 | 0.53 / 0.71 | 0.47 / 0.64 | 0.20 / 0.45 | 0.42 / 0.64 | 0.00 / 0.00 | 0.63 / 0.70 | 0 |
| **whole track** | | | 0.61 / 0.77 | 0.52 / 0.68 | 0.45 / 0.76 | 0.52 / 0.75 | 0.14 / 0.72 | 0.36 / 0.85 | 45 |

## Folded Sky (`folded-sky`)

The sky hears the music. The crests of the folds brighten with its great swells, the clouds thicken as it grows, the wind draws more of the lake out of its stillness when it moves, the way of the moon on the water glitters with the treble, and the stars with it. When the music breaks out or turns to a new part, a faint light runs through the folds or a breath of wind over the lake. The folding of the sky and the cranes are the player's alone: they come for cleared lines and for nothing else.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sky.crests | swell | ×0.5 |
| Large (bass, slow) | shore.exposure | swell | ×0.08 |
| Medium (mids) | air.wind | motion | ×0.55 |
| Fine (treble) | sky.starlight | shimmer | ×0.6 |
| Fine (treble) | shore.glitter | detail | ×0.6 |
| Beat | sky.crests | beat | ×0.12 |
| Song structure | sky.cloud | intensity | ×0.2 |
| Song structure | air.pace | intensity | ×0.7 |

| When | What | Limits |
|---|---|---|
| music drop | a wave through the world (0.4) | cooldown 30 s |
| music section | air burst {"strength":0.8} | cooldown 16 s |
| every 18–40 s | air burst {"strength":0.6} | cooldown 12 s |

Class overrides: `air.wind` → motion, `air.pace` → motion, `sky.exposure` → atmosphere, `sky.crests` → light, `sky.cloud` → atmosphere, `sky.starlight` → light, `shore.exposure` → light, `shore.mirror` → atmosphere, `shore.waves` → motion, `shore.glitter` → light, `cranes.brightness` → light.

Measured on "Paper Wind" (136 BPM, first 92 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| unfold | intro | 0.20 | 0.56 / 0.72 | 0.70 / 0.95 | 0.50 / 0.72 | 0.19 / 0.25 | 0.00 / 0.00 | 0.82 / 0.94 | 0 |
| cranes | verse | 0.45 | 0.66 / 0.83 | 0.48 / 0.61 | 0.60 / 0.82 | 0.48 / 0.52 | 0.08 / 0.40 | 0.43 / 0.82 | 89.3 |
| updraft | build | 0.65 | 0.23 / 0.40 | 0.61 / 0.74 | 0.74 / 0.83 | 0.55 / 0.57 | 0.65 / 0.76 | 0.25 / 0.29 | 85.1 |
| thousand cranes | drop | 0.88 | 0.66 / 0.77 | 0.50 / 0.64 | 0.54 / 0.75 | 0.74 / 0.77 | 0.00 / 0.00 | 0.02 / 0.08 | 91.4 |
| settle | break | 0.25 | 0.25 / 0.42 | 0.54 / 0.66 | 0.21 / 0.45 | 0.39 / 0.69 | 0.00 / 0.00 | 0.66 / 0.88 | 0 |
| **whole track** | | | 0.55 / 0.77 | 0.54 / 0.70 | 0.52 / 0.78 | 0.51 / 0.77 | 0.08 / 0.50 | 0.39 / 0.90 | 62.1 |

## Broken Skyline (`broken-skyline`)

The dead city hears the music. Its fires burn higher with the bass and throw more sparks into the fine notes, the wind that bends the smoke blows as strongly as the piece does, the mushroom clouds glow on the great swells, and the wet streets mirror more of it all. In the quiet parts the poison in the puddles begins to shine. A drop sets off a bomb beyond the skyline, and when the music winds itself up in the black rain, lightning comes down.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | air.fires | body | ×0.32 |
| Large (bass, slow) | bombs.fire | swell | ×0.35 |
| Large (bass, slow) | city.mirror | swell | ×0.3 |
| Medium (mids) | air.wind | motion | ×0.5 |
| Fine (treble) | fires.sparks | detail | ×0.9 |
| Fine (treble) | ash.brightness | shimmer | ×0.55 |
| Beat | fires.exposure | beat | ×0.1 |
| Song structure | city.sick | calm | ×0.9 |
| Song structure | storm.exposure | intensity | ×0.16 |
| Song structure | smoke.thick | tension | ×0.18 |
| Song structure | rain.brightness | energy | ×0.3 |

| When | What | Limits |
|---|---|---|
| music drop | air burst {"what":"other","strength":1} | cooldown 24 s |
| music section | air burst {"what":"other","strength":0.3} | cooldown 45 s |
| music build | air burst {"what":"lightning","strength":0.85} | cooldown 12 s |
| music peak | air burst {"what":"lightning","strength":1} | cooldown 9 s |

Class overrides: `air.fires` → light, `air.wind` → motion, `air.glow` → light, `air.storm` → atmosphere, `air.rain` → particles, `sky.exposure` → atmosphere, `sky.sun` → light, `bombs.exposure` → light, `bombs.fire` → light, `bombs.lit` → light, `storm.exposure` → atmosphere, `bolts.brightness` → light, `city.exposure` → light, `city.fires` → light, `city.bombs` → light, `city.mirror` → light, `city.sick` → light, `smoke.exposure` → atmosphere, `smoke.thick` → atmosphere, `fires.exposure` → light, `fires.sparks` → particles, `ash.brightness` → particles, `rain.brightness` → particles.

Measured on "Eight, Four, Two, One" (72 BPM, first 253 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| ash | intro | 0.14 | 0.69 / 0.92 | 0.66 / 0.95 | 0.16 / 0.47 | 0.18 / 0.25 | 0.00 / 0.00 | 0.81 / 0.94 | 31.5 |
| eight | verse | 0.32 | 0.51 / 0.71 | 0.57 / 0.75 | 0.26 / 0.56 | 0.33 / 0.35 | 0.00 / 0.00 | 0.73 / 0.87 | 29.2 |
| four | verse | 0.48 | 0.48 / 0.61 | 0.51 / 0.67 | 0.53 / 0.76 | 0.43 / 0.46 | 0.20 / 0.69 | 0.50 / 0.64 | 36 |
| two | build | 0.68 | 0.61 / 0.76 | 0.54 / 0.65 | 0.56 / 0.73 | 0.55 / 0.62 | 0.85 / 1.00 | 0.24 / 0.44 | 49.5 |
| all of it at once | drop | 0.90 | 0.56 / 0.65 | 0.54 / 0.66 | 0.42 / 0.67 | 0.66 / 0.67 | 0.01 / 0.00 | 0.01 / 0.04 | 27 |
| rain | break | 0.22 | 0.48 / 0.66 | 0.45 / 0.76 | 0.38 / 0.66 | 0.38 / 0.54 | 0.20 / 0.69 | 0.65 / 0.72 | 54 |
| the wind turns | build | 0.72 | 0.64 / 0.75 | 0.56 / 0.66 | 0.56 / 0.75 | 0.57 / 0.63 | 0.85 / 1.00 | 0.24 / 0.60 | 47.3 |
| eight, four, two, one | drop | 0.97 | 0.60 / 0.69 | 0.52 / 0.66 | 0.46 / 0.72 | 0.73 / 0.75 | 0.00 / 0.00 | 0.00 / 0.00 | 45 |
| one | outro | 0.20 | 0.34 / 0.70 | 0.38 / 0.68 | 0.29 / 0.54 | 0.27 / 0.36 | 0.00 / 0.00 | 0.85 / 0.99 | 33.8 |
| **whole track** | | | 0.55 / 0.72 | 0.52 / 0.70 | 0.42 / 0.70 | 0.50 / 0.73 | 0.22 / 0.90 | 0.38 / 0.87 | 40.3 |

## The Web (`the-web`)

A meadow at a lens's distance: the bass is the wind in the web and the grass, the middle of the music breathes in fireflies and in what glitters between the stems, the treble trembles in the dew. Her feet pluck the threads at the music's accents, and a drop of the music shakes some of the dew loose.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | web.wind | swell | ×0.55 |
| Large (bass, slow) | meadow.bend | swell | ×0.7 |
| Medium (mids) | web.shine | motion | ×0.12 |
| Medium (mids) | sky.sparks | motion | ×0.4 |
| Fine (treble) | web.glitter | shimmer | ×0.9 |
| Fine (treble) | web.sheen | detail | ×0.5 |
| Song structure | web.shine | intensity | ×0.22 |
| Song structure | sky.sparks | intensity | ×0.3 |
| Song structure | spider.rim | intensity | ×0.5 |

| When | What | Limits |
|---|---|---|
| music accent | spider show {"power":1} | cooldown 3 s |
| music downbeat | spider show {"power":0.5} | chance 0.4, cooldown 6 s |
| music phrase | web pass | cooldown 6 s |
| music drop | web burst {"share":0.4} | cooldown 30 s |
| every 8–19 s | web burst {"share":0.05} | cooldown 4 s |

Class overrides: `web.wind` → motion, `web.glitter` → light, `web.shine` → light, `web.sheen` → light, `meadow.bend` → motion, `sky.sparks` → particles, `spider` → light.

Measured on "Silk and Shadow" (58 BPM, first 281 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| moonlight through the rose window | intro | 0.10 | 0.57 / 0.99 | 0.53 / 0.89 | 0.25 / 0.64 | 0.16 / 0.21 | 0.00 / 0.00 | 0.92 / 1.00 | 0 |
| the first threads | verse | 0.30 | 0.46 / 0.68 | 0.54 / 0.73 | 0.35 / 0.66 | 0.29 / 0.32 | 0.00 / 0.00 | 0.80 / 0.93 | 1.2 |
| across the nave | verse | 0.46 | 0.45 / 0.68 | 0.53 / 0.68 | 0.31 / 0.59 | 0.37 / 0.39 | 0.21 / 0.71 | 0.63 / 0.76 | 0 |
| something stirs above | build | 0.66 | 0.50 / 0.70 | 0.54 / 0.67 | 0.43 / 0.62 | 0.47 / 0.50 | 0.76 / 0.93 | 0.43 / 0.59 | 0 |
| the weaver wakes | drop | 0.84 | 0.50 / 0.64 | 0.50 / 0.69 | 0.34 / 0.59 | 0.60 / 0.62 | 0.00 / 0.00 | 0.12 / 0.23 | 10.9 |
| hanging still | break | 0.20 | 0.47 / 0.70 | 0.25 / 0.66 | 0.16 / 0.54 | 0.27 / 0.48 | 0.00 / 0.00 | 0.83 / 0.99 | 0 |
| deeper into the dark | bridge | 0.56 | 0.48 / 0.71 | 0.57 / 0.83 | 0.41 / 0.64 | 0.42 / 0.45 | 0.21 / 0.71 | 0.55 / 0.87 | 0 |
| crowned in silk | drop | 0.92 | 0.51 / 0.66 | 0.52 / 0.67 | 0.36 / 0.60 | 0.64 / 0.68 | 0.00 / 0.00 | 0.08 / 0.34 | 12.7 |
| back into shadow | outro | 0.26 | 0.38 / 0.65 | 0.42 / 0.61 | 0.23 / 0.54 | 0.35 / 0.57 | 0.00 / 0.00 | 0.69 / 0.85 | 0 |
| **whole track** | | | 0.48 / 0.69 | 0.50 / 0.71 | 0.33 / 0.61 | 0.41 / 0.63 | 0.10 / 0.56 | 0.53 / 0.97 | 3.6 |

## Dark Storm (`dark-storm`)

The Flying Dutchman in the storm: the bass lifts the sea and fills her sails, the middle of the music is in the foam, the spray and the rain, the treble trembles in the cold fire on her mastheads, which leaps up at the music's accents. The storm follows the song's sections by its own director; a drop of the music calls a strike down on the sea, and strong accents light the clouds now and then.

| Role | Layer target | Drive | Amount |
|---|---|---|---|
| Large (bass, slow) | sea.swell | swell | ×0.08 |
| Large (bass, slow) | ship.billow | swell | ×0.7 |
| Medium (mids) | sea.foam | motion | ×0.22 |
| Medium (mids) | ship.fire | motion | ×0.35 |
| Medium (mids) | spray.density | motion | ×0.35 |
| Fine (treble) | sea.rough | detail | ×0.2 |
| Fine (treble) | fire.flicker | shimmer | ×1.4 |
| Fine (treble) | fire.brightness | shimmer | ×0.3 |
| Fine (treble) | rain.brightness | detail | ×0.4 |
| Song structure | sea.swell | intensity | ×0.14 |
| Song structure | sky.flash | intensity | ×0.3 |

| When | What | Limits |
|---|---|---|
| music accent | fire show {"power":0.7} | chance 0.6, cooldown 2 s |
| music drop | lightning burst {"level":3} | cooldown 30 s |
| music peak | lightning burst {"level":2} | cooldown 30 s |
| music accent | lightning burst {"level":1} | chance 0.15, cooldown 14 s |

Class overrides: `sea.swell` → motion, `sea.rough` → motion, `sea.foam` → atmosphere, `sky.flash` → light, `ship.billow` → motion, `ship.fire` → light, `fire.flicker` → light, `fire.brightness` → light, `spray.density` → particles, `rain.brightness` → particles.

Measured on "Black Squall" (68 BPM, first 300 s):

| Section | Kind | Composed | body | motion | detail | intensity | tension | calm | accents/min |
|---|---|---|---|---|---|---|---|---|---|
| the sky closes | intro | 0.12 | 0.57 / 0.97 | 0.51 / 0.90 | 0.05 / 0.17 | 0.17 / 0.22 | 0.00 / 0.00 | 0.92 / 1.00 | 2.1 |
| first rain | verse | 0.30 | 0.51 / 0.73 | 0.53 / 0.74 | 0.11 / 0.42 | 0.28 / 0.30 | 0.00 / 0.00 | 0.82 / 0.94 | 7.4 |
| the front arrives | verse | 0.46 | 0.52 / 0.71 | 0.51 / 0.68 | 0.34 / 0.52 | 0.39 / 0.41 | 0.10 / 0.49 | 0.58 / 0.63 | 4.3 |
| pressure falls | build | 0.70 | 0.57 / 0.71 | 0.54 / 0.68 | 0.34 / 0.53 | 0.51 / 0.55 | 0.86 / 1.00 | 0.34 / 0.54 | 6.4 |
| the storm breaks | drop | 0.88 | 0.53 / 0.72 | 0.55 / 0.68 | 0.34 / 0.53 | 0.64 / 0.66 | 0.00 / 0.00 | 0.04 / 0.11 | 15.9 |
| between flashes | break | 0.20 | 0.45 / 0.67 | 0.44 / 0.76 | 0.04 / 0.12 | 0.28 / 0.49 | 0.00 / 0.00 | 0.83 / 1.00 | 0 |
| the long night | verse | 0.56 | 0.50 / 0.69 | 0.53 / 0.68 | 0.35 / 0.52 | 0.44 / 0.47 | 0.00 / 0.00 | 0.49 / 0.68 | 2.6 |
| **whole track** | | | 0.52 / 0.73 | 0.52 / 0.72 | 0.24 / 0.50 | 0.40 / 0.64 | 0.10 / 0.61 | 0.55 / 0.97 | 6.4 |

## Worlds named in the brief that do not exist yet

The brief also names Tempest, The Simulation and The Arcane Academy. None of them exists in this build, so there is no profile for them. When one is built, it gets a `living.json` like the ones above; the brief's mappings for them are the starting point:

- **Tempest:** bass on the storm clouds, mids on the wind, treble on the rain and the electrical details, major sections calling distant lightning.
- **The Simulation:** bass on the large digital structures, mids on the data streams, treble on fine digital particles, beats on selected streams, transitions calling anomalies.
- **The Arcane Academy:** bass on the large magical structures, mids on the floating objects, treble on magical particles, sections on the magical light and distant lightning.

