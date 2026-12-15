# Jetway

An original idle game about running airports. Passengers book online, check in, flow through security, wait at the gate, board, find their seats and land. Boarding starts messy and gets smoother as you upgrade, over months of play.

It's built as a web game first, so it plays in any browser, and will later be wrapped into an iPhone app with Capacitor.

**Status:** starter project. What runs today is a placeholder: one gate, one tiny 12-seat plane, passengers who stop to stow bags, and a $20 landing bonus. The real game is built on top of this.

## How the pieces fit

```
 index.html ──loads──▶ src/main.ts  (starts everything, runs the game loop)
                           │
          ┌────────────────┼──────────────────┐
          ▼                ▼                  ▼
   src/game/          src/render/         src/dev/
   the rules          the drawing         the developer panel
   (no graphics)      (PixiJS)            (speed, skip, cash, reset)
          │
          ▼
   src/data/balance.ts   ◀── every tuning number lives here
```

Each frame: the rules move forward a little, then the drawing reads the result. The rules never draw and the drawing never changes the rules. That's what will let us run months of play in seconds to test the balance.

## Folders and files

| Path | What it is |
| --- | --- |
| `index.html` | The page the browser opens. |
| `src/main.ts` | Starting point: starts PixiJS, loads the save, runs the loop. |
| `src/data/balance.ts` | All the balance numbers. Start experimenting here. |
| `src/game/state.ts` | What the game remembers, plus save and load. |
| `src/game/simulation.ts` | The rules of the game. |
| `src/render/placeholderScene.ts` | Draws the gate, plane and passengers. |
| `src/dev/devPanel.ts` | The hidden developer panel (sandbox). |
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

## The developer panel

Tap **DEV** in the bottom-right corner (or press the <kbd>`</kbd> key). You can run at ×1, ×10 or ×60 speed, skip ahead as if you'd been away, give yourself cash, flip feature switches for systems that don't exist yet, and reset the run.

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
