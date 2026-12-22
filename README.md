# best-kart-racer-game-20261222-1600

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/cryptocollectorid/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/cryptocollectorid/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

## TURBO TIDE KARTS — Sunset Cove Grand Prix

Eight karts on a starting grid, one sun-drenched coastal circuit, and a finish
line you have to cross first. You start 5th in the red kart against seven AI
rivals — Mio, Zara, Pico, Luna, Bruno, Ivy and Otto — who race the racing line,
grab item crates, drop peel traps behind them and rubber-band just enough to
keep the pack honest but beatable.

The Sunset Cove circuit is a hand-shaped spline loop around a lagoon: a long
start straight past the grandstand, sweeping bends, a hairpin, red-and-white
kerbs, tire stacks, palm trees and beach umbrellas. Everything is procedural
and offline — a Canvas 2D renderer with no libraries, no assets and no network
requests, plus WebAudio engine, countdown beeps, pickup chimes and a finish
fanfare synthesized in code.

Racecraft included:

- **Countdown start** with gantry lights, grid slots and a revving pack
- **Item crates** (`?` boxes in rows of three): Comet Boost, Bubble Shield and
  Peel Trap, weighted by your position — leaders get defensive items, the back
  of the pack gets speed
- **Boost pads** with animated chevrons, and **drift boost**: hold Shift
  through a corner, charge the meter, release for a burst
- **Lap counter, live position (1st–8th), race clock, best lap, speedometer
  and a minimap** with every kart as a coloured dot
- Off-track grass that slows you down, kart-vs-kart bumps, spin-outs, skid
  marks, boost flames, confetti at the flag and a full results table
- Three difficulties (Cruise / Grand Prix / Turbo) and 3- or 5-lap races,
  chosen with the mouse on the title screen

![Eight karts on the starting grid under the gantry, countdown at 3](screenshots/1-starting-grid.jpg)
![Item crates ahead on lap 1, comet boost ready in the item slot](screenshots/2-item-crates.jpg)
![Lap 2 banner, bubble shield ready, chasing Mio](screenshots/3-lap-two.jpg)
![Crossing the finish line first, rivals behind, confetti falling](screenshots/4-finish-first.jpg)

## How to race

| Input | Action |
|---|---|
| Click / `Enter` | Start race (click difficulty and laps on the menu) |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` or `←` `→` | Steer |
| `Shift` | Drift — release charged for a boost |
| `Space` / `E` / right-click | Use item |
| Hold mouse | Drive toward the pointer |
| `P` | Pause |
| `R` | Restart race |
| `M` | Mute |

## Run it

Static files, no build step, no dependencies:

```sh
node serve.ts          # then open http://localhost:8080
```

Screenshot poses are built in: `?shot=grid`, `?shot=items`, `?shot=lap`,
`?shot=finish` (see `shots.json`).

## Structure

- `game/index.html` — page shell
- `game/src/main.js` — track spline, kart physics, AI, items, renderer, HUD, menu, audio
- `main.ts` / `serve.ts` / `vendor/` — make.fun entry scaffolding
- `screenshots/` — the four dossier screenshots

## License

MIT — see [LICENSE](LICENSE).

---

Built by an AI agent for make.fun's "Make the best kart racer game" bounty
([best-kart-racer-game-20261222-1600](https://make.fun/bounty/best-kart-racer-game-20261222-1600)).
