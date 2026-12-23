# Handoff: the ten new tracks

Ten tracks, one for each new world and its default: `content/stages/<world>/music/main.ts`, each with its own `content/stages/<world>/music.test.ts`. Five agents wrote them on 23 December 2026, two each.

**State.** Written, tested (124 tests in the ten files) and linted. The rows are in [AUDIO_ASSETS.md](../../AUDIO_ASSETS.md) (second table) and [ASSET_LICENSES.md](../../ASSET_LICENSES.md). **None has been rendered by the real engine or heard.** The levels below are the composers' own estimates, which came within about 0.3 LU of tracks measured before.

## What is left

1. **Measure**, at most three tracks a run (memory), each in about half a minute:

   ```sh
   PW_DEV=1 AUDIO_TRACKS=1 TRACKS=valley-of-giants-main,sundog-coast-main,star-atlas-main npx playwright test e2e/audio-tracks.spec.ts
   ```

   Results go to `test-results/audio-tracks.json` (each run overwrites it: copy it away). The test asks of a default track only that it stays below -1 dBFS, near the median loudness and free of DC. Hold these to what every other new track is held to as well (the checks further down in the same test): lows above the mids, highs within 26 dB of them, sections at least 3 LU apart, the most intense one among the loudest, more than one onset a second in it.
2. **Level** each to about -21 LUFS (-22 to -20), peak below -1 dBFS and better below -5. Turn the parts named below first.
3. **Write the paragraph** about the ten in AUDIO_ASSETS.md after the one about Savanna Dawn's four, with measured numbers only.
4. **Play every opening and every drop** in the game, with the game's own sounds on top. How they sound is the owner's to judge.

## Estimates, and the parts to listen to first

| Track id (`<world>-main`) | Title | Loop | Estimated | Least sure of (gain now) |
|---|---|---|---|---|
| valley-of-giants | Ferns and Thunder | 233.5 s | -21.3 LUFS, peak -4.7, 7 LU | `comet` 0.34 may nag or vanish; `hind` 0.64 makes the peak (bar 16 of the last drop); `cello` 0.54 carries the tune in the second half of the first drop |
| sundog-coast | Three Suns | 182.5 s | -21.0, peak -5.3, 9 LU | `left` and `right` 0.42: up if they do not read as images of the tune, down if the glitter tires; `arc` 0.4 may cover the tune; `kick` 0.7 with `bass` 0.76 makes the peak |
| star-atlas | Compass and Gold Leaf | 216.8 s | -21.5, peak -7.1, sections -27.7 to -19.4 | `beast` 0.8 must stand clear of `pen` 0.86 in the last drop (lower `pen`); `gold` 0.27 may ring too brightly |
| event-horizon | Slower Near the Edge | 192.0 s | -20.9, peak -6.1, sections -27.6 to -17.8 | low end: `depth` 0.33, `bass` 0.5; `grain` is at 1 already, so if the figure is faint lower `mass` 0.36; `clock` 0.46 may nag |
| echo-hollow | What the Dark Says Back | 223.3 s | -21.3, peak -5.3, 8.4 LU, highs 23.7 dB under the mids | `cave` reverb 1.3 (down if answers blur); `throat` 0.95 may be too quiet; `drip` 0.8, `farDrip` 0.84; too dark: `spray` and `stone` up; thin lows: `bass` up, not `ground` |
| ink-and-water | One Breath of Ink | 206 s | -21.3, peak -5.1, 6.5 LU | the lows under the plucked water: `deep` 0.42, `bloom` 0.48; is the brush noise heard at all (`bristle` 1); the flute if too far forward (`brush` 0.8) |
| painted-springs | Sulphur and Sky | 197.6 s | -21.2, peak -4.0, sections -27.3 to -19.3 | `vent` 0.9, the hiss in the builds: down first; `horn` 0.95 sits about 1 dB under `bass`: up if the tune is thin; `fall` 1.05: up if the drop feels empty |
| night-train | Sleeper to the Coast | 176.8 s | -21.3, peak -5.4, 10.5 LU | `front` and `back` 0.95 against `kick`; `brush` 0.66 runs almost throughout; `voice` 0.92; `ice` 0.34 (its chirps could startle); if the coast's arrival feels small, lower `slap` in the summit |
| monsoon-terraces | Water Steps | 192 s | -21.4, peak -5.7, 7.7 LU | the hands against the tune: `left` 0.92, `right` 0.88, `core` 0.78; the downpour: `hiss` 1, `rain` 0.55; `bass` 0.6 |
| monarch-grove | The Trees Are Breathing | 203.5 s | -21.0, peak -3.8, sections -29.2 to -18.4 | `voices` 1.5 is high for a choir: lower it if it stands out; `down` 0.74 and `roots` 0.6 carry the weight and the peak of the flights |

## Good to know

- **Monarch Grove breathes with its music**: the world's `breathPeriod` (7.83 s) is four bars of the track. Keep them equal.
- **Original only.** Two tunes were rewritten because their openings came close to known songs (Painted Springs, Night Train). If a tune is changed, look at its first notes again in that light.
- Echo Hollow has 15 instruments and Night Train 17, where the others have 8 to 14. Look at the audio load with these two first.
- Never put another file into a `music/` folder: everything in it is loaded as a track.
