# verdigris-basin

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/jianlu359/verdigris-basin/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/jianlu359/verdigris-basin/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**VERDIGRIS BASIN — The Acoustic Cartographer** is an original offline open-world exploration game rendered entirely with pure Canvas 2D software-3D perspective, zero external assets, and procedural WebAudio. Explore five chromatic biomes on foot or by mountable Wind-Sail Rig, trigger acoustic echo pings to resonate eight towering skyline megastructures, follow 3D route ribbons across chalk roads and mirror salt flats, haul fragile seismic cores, and plot routes on a 1:1 interactive topographic contour atlas.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

To play the game locally in desktop Chrome, serve `game/` with any static HTTP server (for example `python3 -m http.server 8080 --directory game`) and open `http://localhost:8080`.

### Controls
- `WASD` / Arrow keys: Move on foot or drive the Wind-Sail Rig
- `E`: Mount / dismount the Wind-Sail Rig (stays parked in the world)
- `Shift`: Sprint on foot or trim sail to catch tailwind currents
- `Q`: Emit an Acoustic Echo Ping to reveal strata caches and resonate monuments
- `R`: Toggle between Road Route and Tailwind Line navigation
- `M`: Open the 1:1 Topographic Survey Atlas & Route Planner
- `N`: Toggle procedural WebAudio sound
- Mouse drag / wheel: Orbit camera and zoom

---

<sub>Entered on [make.fun](https://make.fun/?ref=makefun&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
