<div align="center">

# Aigues-Mortes

[Français](README.md) · **English**

**A medieval tile-laying game for the browser: 3D table, AI opponents, online multiplayer and five expansions.**

Lay tiles, extend roads, raise city walls and place your pieces where they will score the most.

### [▶ Try the game](https://aigues-mortes.vercel.app)
<sub>The game is in French.</sub>

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r172-000000?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ecf8e?logo=supabase&logoColor=white)
[![CI](https://github.com/TitouanHaut/aigues-mortes/actions/workflows/ci.yml/badge.svg)](https://github.com/TitouanHaut/aigues-mortes/actions/workflows/ci.yml)
![Vitest](https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white)

<img src="docs/captures/plateau-zoom.jpg" alt="A game in progress on the 3D table: river, walled cities, the three players' pieces and the score track" width="900">

</div>

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Technical highlights](#technical-highlights)
- [Getting started](#getting-started)
- [Repository layout](#repository-layout)
- [License](#license)

## Overview

Aigues-Mortes is a tile-laying board game played in the browser by 2 to 6 players, human or computer, on the same screen or online. Its mechanics follow those of a classic of the genre; its name, setting, artwork and interface are entirely original. The game itself is in French.

I built it on my own, from the specification to the 3D rendering:

| | |
|---|---|
| **~10,000 lines** of TypeScript | **66 tests** covering the engine, the AI and networking |
| **5 expansions**, playable in any combination | **95 tile types** described as data (12 edge segments per tile) |
| **3 AI levels**, including a Monte Carlo search in a Web Worker | **Online multiplayer** with no dedicated game server |

## Features

**Gameplay**
- Complete rules: roads, cities and coats of arms, monasteries, fields and farmers, with scoring during the game and at the end.
- Placement help: legal spots highlighted, tile preview, rotation with the keyboard (`R`) or right-click, and the tile can be taken back until the turn is confirmed.
- Automatic save after every move: close the tab, come back, and the game picks up where it left off.
- End screen with a per-feature score breakdown and a short closing animation.

**Expansions** (each with its own tiles, rules and tests)
- **Le Rhône** (the Rhône river): 12 river tiles laid at the start of the game.
- **Le prieur** (the prior): a special piece for monasteries and gardens, which can be recalled to score right away.
- **Tavernes et collégiales** (taverns and collegiate churches): 18 tiles and a large piece that counts double.
- **Sel et négoce** (salt and trade): goods to collect, the builder and the pig.
- **Les ornithoptères** (the ornithopters): a flying machine and a 3D die to place a piece at a distance.

**Players**
- Easy, medium and hard AI, chosen per seat, with adjustable animation speed.
- Several humans on the same screen.
- Online with friends: a room shared by code or link, live presence, reconnection, an AI that stands in for an absent friend, and a one-click rematch.
- Optional accounts: game history, XP, levels and 16 achievements.

**Presentation**
- 3D table by default (board, draw pile, score track on a rampart, extruded pieces), with an optional 2D view that is also the fallback without WebGL.
- Playable with mouse, keyboard or touch (drag, pinch, rotate).
- Table sounds synthesized live with Web Audio, with no audio files at all.
- Light and dark themes, and built-in rules in tabs with worked examples.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/captures/accueil.jpg" alt="Home screen with the game in progress, new game and online play"></td>
    <td width="50%"><img src="docs/captures/partie-2d.jpg" alt="The same game in 2D view, with the 3D score track as an inset"></td>
  </tr>
  <tr>
    <td align="center"><sub>Home: game in progress, new game, online room</sub></td>
    <td align="center"><sub>2D view, with the score track as an inset</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/captures/regle.jpg" alt="Built-in rules, with one tab per expansion"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Built-in rules, one tab per expansion, with examples computed by the engine</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/captures/tuiles.jpg" alt="Eight illustrated tiles: city, monastery, lake, collegiate church, city with coat of arms, ornithopter, garden, river" width="900"><br>
  <sub>A few illustrated tiles from the base game and the expansions</sub>
</p>

## Architecture

The code is split into layers that only depend on the ones below them. The engine knows nothing about React or the DOM, so the interface, the AI, the tests, the tournament script and online play all share exactly the same rules code.

```mermaid
flowchart TD
    UI["ui/ — React, 2D board (SVG) and 3D (react-three-fiber)"]
    AI["ai/ — easy, medium, hard AI (Web Worker)"]
    NET["online/ — rooms and moves via Supabase"]
    ACC["account/ — accounts, XP, achievements"]
    ENG["engine/ — pure, deterministic rules engine"]
    DATA[("design/tiles/*/tuiles.json<br>tile descriptions")]

    UI --> AI
    UI --> NET
    UI --> ACC
    UI --> ENG
    AI --> ENG
    NET --> ENG
    ENG --> DATA
```

**The engine** (`src/engine/`) is a pure function: `apply(state, action) → new state`.
- **Deterministic**: the draw pile is shuffled from a seed. The same seed and the same sequence of actions always produce the same game. This is what makes saving, testing, replay and online play possible.
- **Legal moves**: the engine lists the possible placements and the zones where a piece can go. The interface and the AI both use them, so no rule is duplicated.
- **Zones**: each tile edge is split into 3 segments (12 per tile), which separates the fields on either side of a road. Zones are merged across tiles with a **union-find** that tracks each zone's tiles, coats of arms, open edges and pieces.
- **Data-driven**: tiles are not hard-coded. Each expansion is a `tuiles.json` file (edges, zones, number of copies) that the engine loads as is.

## Technical highlights

<details>
<summary><b>Hard AI: Monte Carlo with successive elimination</b></summary>

- The medium AI scores each move with a heuristic: immediate points, likely value of open zones, pieces left.
- The hard AI keeps the 10 best moves according to that heuristic, then simulates the next few turns for each one, with reshuffled draw piles.
- All moves are evaluated on **the same draws** (*common random numbers*). This makes the comparison far more reliable for the same budget, and the weakest moves are dropped round after round.
- It thinks for about 0.9 s, inside a **Web Worker** so the interface never freezes.
- It does not cheat: it knows what is left in the draw pile, never its order.
- Levels are tuned with a command-line AI-versus-AI tournament:
  ```bash
  npm run tournoi -- medium hard 16 400
  ```
</details>

<details>
<summary><b>Online multiplayer without a game server</b></summary>

- Supabase (Postgres) only stores a room's **sequence of moves**. Each browser replays it with the deterministic engine and reaches the same state.
- An out-of-turn or illegal move is discarded the same way by every browser, so no referee is needed.
- Every write goes through Postgres functions (`create_room`, `join_room`, `play_moves`…) that check a per-player secret. The secrets live in a table the browser cannot read.
- Reconnection: after any disconnect, or any gap in the move numbering, the client reloads every move.
- The Supabase client is only loaded for the first online game, which keeps solo play lightweight.
</details>

<details>
<summary><b>3D rendering</b></summary>

- `three` and `@react-three/fiber`, loaded on demand: the 2D view does not pay for the 3D bundle.
- 3D board, draw pile and score track. Pieces are extruded from their silhouette. Textures (tiles, goods) are generated on a canvas.
- Orbit camera (mouse, keyboard, two fingers) and a compass.
- Sounds are synchronized with the end of each animation.
</details>

<details>
<summary><b>Artwork pipeline</b></summary>

- **SVG tiles**: a Python generator (`design/tiles/generateur.py`) draws each tile from its description and writes the engine's `tuiles.json`. A single source drives both the artwork and the rules.
- **Illustrated tiles**: `scripts/tuiles-png.py` prepares the tile artwork as WebP. It measures where each road and river leaves the tile, then **locally warps the image** (mesh transform, `Image.MESH`) so the exit lands exactly in the middle of the edge. Roads therefore line up from one tile to the next, to within 0.5 %.
- **Piece positions**: they are computed automatically in each field from the grass pixels of the artwork. A built-in editor (`?ancres`) lets you adjust them by hand, and a Vite plugin writes the corrections back to the repository.
</details>

<details>
<summary><b>Tests</b></summary>

Vitest covers:
- the engine: placements, zone merging, every scoring rule, ties, fields;
- every expansion;
- the worked examples from the rules;
- full AI-versus-AI games, to check that none crashes and that the per-category points add up to the total score;
- network synchronization;
- XP calculation.

```bash
npm test
```
</details>

## Getting started

Requirements: Node.js 18 or later.

```bash
npm install
```

```bash
npm run dev
```

The showcase site opens at <http://127.0.0.1:5173> and the game at <http://127.0.0.1:5173/jouer/>. Solo and same-screen play work with no configuration.

**Online play and accounts (optional)**: they need a Supabase project. Copy `.env.example` to `.env` and fill it in:

```bash
cp .env.example .env
```

**Deployment**: a single Vercel project serves both domains. [`vercel.json`](vercel.json) serves the game at the root of `app.aiguesmortes.fr` and redirects `aiguesmortes.fr/jouer/` to that subdomain. The showcase's "Play" buttons follow the `VITE_APP_URL` variable (`/jouer/` by default, `https://app.aiguesmortes.fr/` in production). On any other address (Vercel previews, local), the game stays under `/jouer/`.

**Other commands**

| Command | Purpose |
|---|---|
| `npm test` | Runs all tests |
| `npm run typecheck` | Checks TypeScript types |
| `npm run build` | Checks types and builds the production version into `dist/` |
| `npm run tournoi -- medium hard 16 400` | Pits two AI levels against each other (levels, number of games, thinking time in ms) |
| `python3 scripts/tuiles-png.py` | Prepares the illustrated tiles for the game (Python 3 and Pillow) |
| `npx vite-node scripts/plateau-vitrine.ts -- 5 34` | Replays an AI game and rewrites the showcase board (seed, number of turns) |

## Repository layout

```
src/
  engine/     Pure rules engine: tiles, board, zones (union-find), game, seeded randomness
  ai/         AI (heuristic, Monte Carlo) and Web Worker
  online/     Rooms, move synchronization, presence (Supabase)
  account/    Accounts, history, XP and achievements
  vitrine/    Showcase site (home page): board built on scroll, GSAP
  ui/         React interface: 2D board, menus, rules, sounds
    three/    3D table: board, draw pile, score track, pieces
design/
  tiles/      One folder per expansion: tuiles.json, SVG, illustrations
scripts/      Artwork preparation, AI tournament
SPEC.md       Functional and technical specification (French)
DESIGN.md     Art direction: colours, typography, tile style (French)
```

## License

The code is under the [MIT licence](LICENSE). The game's artwork (tile and goods images) is all rights reserved: see [design/LICENSE.md](design/LICENSE.md).

---

<sub>Aigues-Mortes is a personal project. Its name, setting and artwork are original; only the game mechanics are inspired by classic tile-laying games. It is not affiliated with any publisher.<br>Built with the help of <a href="https://claude.com/claude-code">Claude Code</a> as a coding assistant.</sub>
