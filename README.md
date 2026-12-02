# GeoGuessr Puzzle Reveal

A userscript that turns each GeoGuessr round into a jigsaw "puzzle reveal". When a round loads, the Street View image is hidden and cut into jigsaw pieces. The pieces burst out of a pile, drift around the screen scrambled, then click into place one at a time until the full picture is back. Guess whenever you think you know where it is.

It's made for **NMPZ** (no moving, panning or zooming), where the view is static, so one snapshot of the round covers the whole round.

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Open [the script's raw file](https://raw.githubusercontent.com/HussainMirZ/GeoGuessr-Puzzle-Reveal/main/geoguessr-puzzle-reveal.user.js). Tampermonkey will offer to install it.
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
| `M` | Sound on or off |
| `K` | Hide or show the hotkey list in the corner |

A small list of these keys sits in the bottom-left corner of the puzzle, so you don't need to come back here mid-game. Press `K` to hide it for a cleaner recording. `H` doesn't hide it, so you can always see how to get the puzzle back.

## Settings

Edit the `CONFIG` block at the top of the script (Tampermonkey dashboard → the script → editor).

| Setting | Default | What it does |
|---|---|---|
| `COLS` / `ROWS` | `6` / `4` | Grid size (24 pieces) |
| `REVEAL_SECONDS` | `60` | Time from the first piece to the last |
| `START_DELAY_SECONDS` | `2` | Pause before the first piece snaps in |
| `ORDER` | `'random'` | Order the pieces go in: `'random'`, `'edges-first'` (border first, like a real jigsaw), `'outside-in'` (centre last) or `'inside-out'` (edges last) |
| `LOOSE_PIECES` | `'float'` | `'float'` shows unplaced pieces drifting around scrambled; `'hidden'` shows only placed pieces (harder) |
| `LOOSE_SCALE` | `0.55` | Size of the drifting pieces |
| `LOOSE_SPEED` | `45` | Drift speed in px/second |
| `LOOSE_ROTATION` | `true` | Drifting pieces spin |
| `FADE_TO_LIVE_WHEN_DONE` | `false` | Fade back to the real view once complete |
| `SHOW_HUD` | `true` | Show the piece counter and progress bar |
| `SHOW_KEY_HINTS` | `true` | Show the hotkey list in the bottom-left corner when a puzzle starts |
| `SHOW_TIMER` | `true` | Show how long the puzzle has been up, next to the counter |
| `SOUND` | `true` | Play a scatter sound, a click as each piece lands, and a chime when solved |
| `SOUND_VOLUME` | `0.5` | Sound volume, from 0 to 1 |

Note: if you edit the settings in Tampermonkey, an automatic update will overwrite your changes. Turn off updates for the script if you customise it.

## How it works

- WebGL canvases are created with `preserveDrawingBuffer` so the Street View frame can be copied.
- When a new round starts, an overlay covers the panorama right away. The script waits until the image has finished loading and is different from the last round, then takes the snapshot.
- Each piece is its own canvas, clipped to a jigsaw shape. Neighbouring pieces share matching tabs.

## Troubleshooting

Works in normal games, challenges and duels. In duels there's no round counter, so the script spots a new round when the Street View image changes.

If the puzzle doesn't show up:

1. **Check the script is running.** Press F12, open the **Console** tab and reload the page. You should see a line starting with `[Puzzle Reveal] loaded`. If you don't:
   - In Chrome or Edge, open the extensions page, click **Details** on Tampermonkey and turn on **Allow User Scripts** (newer versions also call this Developer mode). Then reload GeoGuessr.
   - Make sure the script is switched on in the Tampermonkey dashboard.
2. **See what it found.** While you're in a round, type `gprDebug()` in the console and press Enter. It prints a table of every canvas on the page and which one it picked as the Street View image. Open an issue with a screenshot of that table and the `[Puzzle Reveal]` lines.

If a snapshot comes out half-loaded, or a new round doesn't reshuffle, press `N` to take a new snapshot. Set `DEBUG: false` in the settings to turn off the console messages.
