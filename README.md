# Jetway

An original idle game about running airports. Passengers book online, check in, flow through security, wait at the gate, board, find their seats and land. Boarding starts messy and gets smoother as you upgrade, over months of play.

It's built as a web game first, so it plays in any browser, and will later be wrapped into an iPhone app with Capacitor.

**Status:** first playtest build, on layout version 3. One airport, one gate, a 4-seat plane you can stretch to 12 seats, the whole passenger trip from the side entrance to their seat in a steady stream through closed roped lines at one walking pace, three pilot flow tunes to switch between, a plane that unloads before it boards, aisle jams, and 17 upgrades. The look is a plain placeholder while the real one is designed.

## How the pieces fit

```
 index.html ──loads──▶ src/main.ts  (starts everything, runs the game loop)
                           │
          ┌────────────────┼──────────────────┬─────────────────┐
          ▼                ▼                  ▼                 ▼
   src/game/          src/render/         src/ui/           src/dev/
   the rules          the drawing         upgrade list      developer panel
   (no graphics)      (PixiJS, camera)    (placeholder)     (speed, levels, tweaks)
          │
          ▼
   src/data/balance.ts    ◀── every tuning number
   src/data/upgrades.ts   ◀── every upgrade: cost, effect, max level
   src/data/tunes.ts      ◀── flow tunes: how people move at the start

   tests/   and   tools/simulate.ts   run src/game with no screen at all
```

Each frame: the rules move forward a little, then the drawing reads the result. The rules never draw and the drawing never changes the rules. That's what will let us run months of play in seconds to test the balance.

## Folders and files

| Path | What it is |
| --- | --- |
| `index.html` | The page the browser opens. |
| `src/main.ts` | Starting point: starts PixiJS, loads the save, runs the loop. |
| `src/data/balance.ts` | All the balance numbers. Start experimenting here. |
| `src/data/upgrades.ts` | Every upgrade as plain data: cost curve, effect, max level, humps. |
| `src/data/tunes.ts` | Flow tunes: starting numbers for arrivals, desks, walking and the opening crowd. |
| `src/game/state.ts` | What the game remembers (every passenger's stage), plus save and load. |
| `src/game/simulation.ts` | The rules: arrivals, queues, zones, the aisle, flights, landing pay. |
| `src/game/lines.ts` | The roped queue lines, as paths on the floor. |
| `src/game/routes.ts` | Every walk between two places, as paths on the floor. One walking pace on all of them. |
| `src/game/stats.ts` | Works out the numbers in effect from the upgrades you own. |
| `src/game/shop.ts` | Buying upgrade levels. |
| `src/game/rng.ts` | The game's own seeded random numbers, so a run can be replayed. |
| `src/render/airportScene.ts` | Draws the airport, the plane and every passenger. |
| `src/render/camera.ts` | Zoom and pan: scroll or pinch to zoom, drag to move, double-tap to reset. |
| `src/ui/upgradePanel.ts` | The placeholder upgrade list. |
| `src/dev/devPanel.ts` | The hidden developer panel (sandbox). |
| `tests/` | Rule tests. `npm test` runs them. |
| `tools/simulate.ts` | Headless simulator. `npm run simulate` runs it. |
| `tools/flowlab.ts` | Flow lab: plays a flow tune many times and measures the opening and the first jams. |
| `tools/flowsweep.ts` | Tries hundreds of flow tunes in the flow lab and lists the best. |
| `tools/daylab.ts` | Day lab: plays a tune for an hour or a day with a player who buys what fixes the current jam, and shows where the jam is, hour by hour. |
| `tools/daysweep.ts` | Tries many tunes in the day lab and lists the ones whose jams hand off best. |
| `public/` | Files copied as-is into the build, like the icon. |
| `.github/workflows/build.yml` | The robot that builds (and can publish) the game on every push. |
| `package.json` | The project's ID card: name, packages, commands. |
| `CHANGELOG.md` | A plain-English list of what changed and when. |

## Run it on your computer

One-time setup:

1. Install **Node.js 22** (LTS) from nodejs.org. It's the program that runs the build tools.
2. Install **git**, or use GitHub Desktop.
3. Download the code: `git clone https://github.com/incendrix/jetway.git`
4. In a terminal, inside the `jetway` folder: `npm install`

Then, each time:

```
npm run dev
```

Open the link it prints (usually http://localhost:5173). Edit a file, save, and the game reloads by itself.

## Play it on your phone

**Option A, same Wi-Fi (free, works now):** run `npm run dev:phone` on your computer. It prints a "Network" link like `http://192.168.1.20:5173`. Open that on your phone while both are on the same Wi-Fi.

**Option B, a permanent link (GitHub Pages):** the workflow can publish every update to the `main` branch at `https://incendrix.github.io/jetway/`. GitHub Pages is free for public repositories. This repository is private, so Pages needs either a paid GitHub plan or the repository made public. That choice is yours. To switch it on:

1. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables → New repository variable**: name `PAGES_ENABLED`, value `true`.
3. Push to `main` (or use **Actions → Build and publish → Run workflow**).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server that reloads when you save. |
| `npm run dev:phone` | Same, reachable from a phone on your Wi-Fi. |
| `npm run build` | Checks the code, then packs the game into `dist/`. |
| `npm run preview` | Serves the packed `dist/` build, to test it before publishing. |
| `npm run typecheck` | Only checks the code for mistakes. |
| `npm test` | Plays the rules with no screen and checks nothing broke. |
| `npm run simulate` | Runs 30 minutes of play in a second and prints the results. Add `-- --minutes 120 --buy` to auto-buy upgrades. |

## The developer panel

Tap **DEV** in the bottom-right corner (or press the <kbd>`</kbd> key). You can run at ×1, ×3, ×10 or ×60 speed, skip ahead as if you'd been away, give yourself cash, set any upgrade's level for free, nudge the balance numbers with sliders (this run only), see recent boarding times, flip feature switches, and reset the run.

## How changes get in

```
 main ●───────●───────────────●   (the game as it stands)
        \                    /
 branch  ●───●───●───────────     (work in progress)
                     │
               pull request: read it, play it, approve, merge
```

New work happens on a branch. A pull request proposes merging it into `main`, with a plain-English note on what changed and why. Nothing reaches `main` until you approve it.

## Originality

Jetway is inspired by the mechanics of idle and boarding games, but its name, art, look and systems are its own. Don't copy names, art or layouts from other games into this repository.
