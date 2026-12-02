# GeoGuessr Puzzle Reveal

A userscript that turns each GeoGuessr round into a jigsaw "puzzle reveal". When a round loads, the Street View image is hidden and cut into jigsaw pieces. The pieces drift around the screen scrambled, then snap into place one at a time until the full picture is back. Guess whenever you think you know where it is.

It's made for **NMPZ** (no moving, panning or zooming), where the view is static, so one snapshot of the round covers the whole round.

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Open [the script's raw file](https://raw.githubusercontent.com/HussainMirZ/geoguessr-puzzle-reveal/main/geoguessr-puzzle-reveal.user.js). Tampermonkey will offer to install it.
3. Start a GeoGuessr game or challenge with NMPZ on.

Tampermonkey checks this repository for updates on its own.

## Hotkeys

| Key | Action |
|---|---|
| `P` | Pause or resume placing pieces |
| `R` | Finish the puzzle now |
| `H` | Hide or show the puzzle (peek at the real view) |
| `N` | Take a new snapshot and restart the puzzle |
| `[` / `]` | Slow down or speed up |

## Settings

Edit the `CONFIG` block at the top of the script (Tampermonkey dashboard → the script → editor).

| Setting | Default | What it does |
|---|---|---|
| `COLS` / `ROWS` | `6` / `4` | Grid size (24 pieces) |
| `REVEAL_SECONDS` | `60` | Time from the first piece to the last |
| `START_DELAY_SECONDS` | `2` | Pause before the first piece snaps in |
| `LOOSE_PIECES` | `'float'` | `'float'` shows unplaced pieces drifting around scrambled; `'hidden'` shows only placed pieces (harder) |
| `LOOSE_SCALE` | `0.55` | Size of the drifting pieces |
| `LOOSE_SPEED` | `45` | Drift speed in px/second |
| `LOOSE_ROTATION` | `true` | Drifting pieces spin |
| `FADE_TO_LIVE_WHEN_DONE` | `false` | Fade back to the real view once complete |
| `SHOW_HUD` | `true` | Show the piece counter and progress bar |

Note: if you edit the settings in Tampermonkey, an automatic update will overwrite your changes. Turn off updates for the script if you customise it.

## How it works

- WebGL canvases are created with `preserveDrawingBuffer` so the Street View frame can be copied.
- When a new round starts, an overlay covers the panorama right away. The script waits until the image has finished loading and is different from the last round, then takes the snapshot.
- Each piece is its own canvas, clipped to a jigsaw shape. Neighbouring pieces share matching tabs.

## Troubleshooting

The script finds the Street View image by guessing at GeoGuessr's page layout, and that layout can change. If the puzzle doesn't appear, or covers the wrong thing (such as the results map), open an issue with what you see when you right-click the Street View image and choose **Inspect**. If a snapshot comes out half-loaded, press `N` to retake it.
