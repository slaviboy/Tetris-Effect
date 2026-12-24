# Handoff: the ten new tracks

Ten tracks, one for each new world and its default: `content/stages/<world>/music/main.ts`, each with its own `content/stages/<world>/music.test.ts`. Five agents wrote them on 23 December 2026, two each; they were rendered by the real engine and measured on 24 December.

**State: finished, except that nobody has heard them.** All ten pass every check of `e2e/audio-tracks.spec.ts` at the first measurement, the arrangement checks included, and none had to be levelled. The rows and the paragraph about them are in [AUDIO_ASSETS.md](../../AUDIO_ASSETS.md) (second table) and [ASSET_LICENSES.md](../../ASSET_LICENSES.md).

## What is left

**Listening.** How they sound is the owner's to judge, in the game, with the game's own sounds on top. If something is said about a track, the last column names the parts its composer was least sure of, with their gain: turn those first. Then measure it again, two or three tracks a run (memory), about half a minute each:

```sh
AUDIO_TRACKS=1 TRACKS=valley-of-giants-main,sundog-coast-main npx playwright test e2e/audio-tracks.spec.ts
```

Results go to `test-results/audio-tracks.json` (each run overwrites it: copy it away). Keep a track at -22 to -20 LUFS with its peak below -1 dBFS.

## Measured, and the parts to listen to first

| World (`<world>-main`) | Title | Loop | LUFS | Peak dBFS | LU between sections | Least sure of (gain now) |
|---|---|---|---|---|---|---|
| valley-of-giants | Ferns and Thunder | 233.5 s | -21.2 | -4.6 | 7.0 | `comet` 0.34 may nag or vanish; `hind` 0.64 makes the peak (bar 16 of the last drop); `cello` 0.54 carries the tune in the second half of the first drop |
| sundog-coast | Three Suns | 182.5 s | -20.8 | -4.9 | 9.8 | `left` and `right` 0.42: up if they do not read as images of the tune, down if the glitter tires; `arc` 0.4 may cover the tune; `kick` 0.7 with `bass` 0.76 makes the peak |
| star-atlas | Compass and Gold Leaf | 216.8 s | -21.4 | -6.9 | 8.3 | `beast` 0.8 must stand clear of `pen` 0.86 in the last drop (lower `pen`); `gold` 0.27 may ring too brightly |
| event-horizon | Slower Near the Edge | 192.0 s | -20.8 | -4.9 | 9.8 | low end: `depth` 0.33, `bass` 0.5; `grain` is at 1 already, so if the figure is faint lower `mass` 0.36; `clock` 0.46 may nag |
| echo-hollow | What the Dark Says Back | 223.3 s | -21.4 | -6.4 | 8.3 | `cave` reverb 1.3 (down if answers blur); `throat` 0.95 may be too quiet; `drip` 0.8, `farDrip` 0.84; too dark: `spray` and `stone` up; thin lows: `bass` up, not `ground` |
| ink-and-water | One Breath of Ink | 205.7 s | -21.5 | -6.0 | 6.4 | the lows under the plucked water: `deep` 0.42, `bloom` 0.48; is the brush noise heard at all (`bristle` 1); the flute if too far forward (`brush` 0.8) |
| painted-springs | Sulphur and Sky | 197.6 s | -21.0 | -4.4 | 8.1 | `vent` 0.9, the hiss in the builds: down first; `horn` 0.95 sits about 1 dB under `bass`: up if the tune is thin; `fall` 1.05: up if the drop feels empty |
| night-train | Sleeper to the Coast | 176.8 s | -21.4 | -4.8 | 10.5 | `front` and `back` 0.95 against `kick`; `brush` 0.66 runs almost throughout; `voice` 0.92; `ice` 0.34 (its chirps could startle); if the coast's arrival feels small, lower `slap` in the summit |
| monsoon-terraces | Water Steps | 192.0 s | -21.3 | -6.3 | 7.9 | the hands against the tune: `left` 0.92, `right` 0.88, `core` 0.78; the downpour: `hiss` 1, `rain` 0.55; `bass` 0.6 |
| monarch-grove | The Trees Are Breathing | 203.5 s | -20.9 | -3.9 | 10.9 | `voices` 1.5 is high for a choir: lower it if it stands out; `down` 0.74 and `roots` 0.6 carry the weight and the peak of the flights |

## Good to know

- **Monarch Grove breathes with its music**: the world's `breathPeriod` (7.83 s) is four bars of the track. Keep them equal.
- **Original only.** Two tunes were rewritten because their openings came close to known songs (Painted Springs, Night Train). If a tune is changed, look at its first notes again in that light.
- Never put another file into a `music/` folder: everything in it is loaded as a track.
