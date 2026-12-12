# Emberwick Atlas — The Sunken Conservatory

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/rren7975-cell/best-maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/rren7975-cell/best-maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entry for the make.fun bounty [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

Dusk floods the old glasshouse, and its hedge-maze has forgotten the way out.
You are the lantern-keeper's apprentice: chart the maze as you walk, gather
the **3 Atlas Shards**, unseal the **Sun Gate** and escape — through three
depths, against the clock, while the wisps drift between the hedges.

## How to play

Open `game/index.html` in a desktop browser (or serve the repo root with any
static file server). No build step, no network, no dependencies.

- **WASD / arrow keys** — walk (smooth movement, wall sliding)
- **Shift** — sprint
- **Mouse** — hover any corridor to preview the route; click to walk there
  automatically (any key press or another click cancels)
- **H** — lantern hint: lights the way to the next shard (or the open gate)
  for 2.5 s, costing +3 s on the clock
- **P / Esc** — pause · **R** — retry depth · **N** — new seed · **M** — mute
  · **?** — help

## The game

- **Seeded procedural mazes** — recursive backtracker with braiding for
  loops; the seed is shown in the header, so every run is reproducible and
  shareable. Three depths (23×17, 27×19, 31×21) grow larger and faster.
- **A chart that fills as you go** — the Apprentice's Chart (right panel)
  starts as dark glass and is inked in by your lantern light, with an
  explored-% counter and progress bar. Shards, motes, wisps and the Sun Gate
  beacon are marked on it.
- **A timed, counted run** — big TIME and STEPS counters, a par computed
  from the optimal shard tour (BFS over all orders), par/chart/heart bonuses
  and an S/A/B/C grade per depth.
- **Wisps** — 2–4 per depth patrol the corridors, wander by BFS, and chase
  when you come close. A sting costs a heart and +5 s; lose all hearts and
  the lantern gutters out.
- **Collectibles** — 3 Atlas Shards unseal the chained Sun Gate (watch it
  flare open with its beacon beam), ember motes for bonus score, and a heart
  pickup in the deeper vaults.
- **Presentation** — Canvas 2D dusk conservatory: hedge walls with orchids,
  flooded puddles, braziers, fireflies, a hooded apprentice with a swinging
  lantern, and fully synthesized WebAudio sound (chimes, stings, win
  arpeggio, ambient pad and water drips). Best score persists in
  `localStorage`.

## Structure

```
game/index.html        page shell (canvas + status line)
game/src/config.js     depths, palette, scoring and timing constants
game/src/rng.js        seeded RNG (mulberry32) and helpers
game/src/maze.js       maze generation, BFS pathfinding, feature placement, par
game/src/state.js      game state and simulation (player, wisps, pickups, score)
game/src/render.js     all Canvas 2D drawing: maze, HUD, chart, overlays
game/src/input.js      keyboard and mouse intentions
game/src/audio.js      synthesized WebAudio sound bank
game/src/shots.js      deterministic screenshot scenes (?shot=cover|title|chase|win)
game/src/main.js       entry point and frame loop
main.ts                hands the entry in (copies game/ + screenshots/, writes dossier.json)
vendor/makefun-game.ts vendored make.fun library (unmodified)
screenshots/           1280×800 renders of the game (first is the cover)
shots.json             which scene each screenshot shows
```

Screenshot scenes are staged through the game's own state functions and hold
their moment still, e.g. `game/index.html?shot=cover&seed=7`.

## License

MIT — see [LICENSE](LICENSE).
