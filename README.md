# Velocity Drift — 5-track arcade racer: 6 cars, 7 AI rivals, championship + time trial, nitro + drift

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/breejosua09/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/breejosua09/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Referral: https://make.fun/r/dt03mapj

**Velocity Drift** is a top-down 2D arcade racer that runs entirely offline
from static files — no network requests, no libraries, all art and sound
synthesized in code.

## What it is

- **5 tracks, each with its own shape**: Ember Oval (speedway), Serpent Pass
  (flowing S-curves), Hairpin Ridge (tight hairpins), Harbor Loop (docks
  chicane + long straight), Canyon Rush (straights into blind hairpins).
- **6 cars with different stats** — top speed, acceleration, handling and
  nitro gain all trade off, so the car choice changes how each track is driven.
- **7 AI rivals** that follow the racing line, brake for corners, and get a
  light rubber-band so the pack stays close for the whole race.
- **Championship mode** (3 races, points 10-8-6-5-4-3-2-1, standings table),
  **Time Trial** (solo, best-lap chase) and **Single Race**.
- **Nitro boost** with a meter that refills as you drift, **drift physics**
  with smoke and a sliding tail, grass that slows you off the racing line,
  wall scrapes, and car-to-car collisions.
- **Full HUD**: lap counter, race position, race/lap/best times, speedometer,
  nitro bar, live minimap, countdown start, wrong-way warning.
- **Sound**: WebAudio engine hum, skid, nitro whoosh, collision thud,
  countdown beeps and a small bass loop. `M` mutes.
- **Deterministic**: a seeded RNG drives rival placement and every
  screenshot scene, so the same seed always renders the same race.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W, ↓ / S | Accelerate / brake |
| ← → / A D | Steer |
| Space | Nitro |
| P / Esc | Pause |
| M | Mute |
| Enter | Start / continue |
| R | Restart race |
| Q | Quit to menu |

Mouse works in the menus: pick a mode, a track and a car, then hit START.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No build step, no install.

## Structure

- `game/index.html` — page shell, loads the scripts in order.
- `game/src/random.js` — seeded RNG (mulberry32).
- `game/src/tracks.js` — the five circuits: Catmull-Rom centrelines,
  curvature, nearest-point and distance helpers.
- `game/src/cars.js` — the six cars, the seven rivals, championship points.
- `game/src/audio.js` — synthesized WebAudio SFX and music.
- `game/src/physics.js` — driving, walls, off-track grip, collisions,
  checkpoint and lap detection.
- `game/src/ai.js` — rival racing line, corner braking, rubber-banding.
- `game/src/render.js` — track, cars, particles, HUD, menus, results.
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=…&seed=…`).
- `game/src/main.js` — state machine, input, fixed-step loop, championship.
- `main.ts` — hands the game in: copies `game/` + `screenshots/` and
  writes `dossier.json` with the kit's `vendor/makefun-game.ts`.

## License

MIT — see `LICENSE`.
