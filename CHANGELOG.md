# Changelog

A plain-English record of what changed in Jetway, newest first. Every change that reaches `main` adds a line here, with the reason.

## 0.2.0 · 2026-12-15 · Passenger flow for the first playtest

- Passengers now take the whole trip: entrance, check-in booths (boarding-pass holders skip them and keep their bags), the security scanner or the bypass lane with a fast pass, an open-floor waiting area with a room limit, the gate, the jet bridge and their seat.
- The cabin jams the way the plan describes: stowing a bag, an aisle neighbor standing up for the window passenger, and sitting down all block the aisle, and nobody can pass.
- Boarding zones are called back of the plane first, with random order inside a zone. "Back to front inside a zone" lines people up in sweeps so several rows stow at once.
- 13 upgrades from the plan's first-playtest list, kept as data in `src/data/upgrades.ts`, with a placeholder upgrade list to buy them.
- Landing pays per passenger by tier (grey $2, green $5). The on-time multiplier only pays while you're watching. Waiting passengers spend a little, shown as a soft glow.
- Zoom and pan the airport. Gate 2 shows as being built.
- Dev panel: ×3 speed, free upgrade levels, balance sliders and boarding stats.
- Rule tests (`npm test`) and a headless simulator (`npm run simulate`). CI runs the tests.
- Why only 2 zones for now: in the simulator a third zone made boarding slower on this plane, and a strict row-by-row back-to-front order was slower than random. Both match real boarding research.

## 0.1.0 · 2026-12-15 · Starter project

- Set up the toolchain: TypeScript (checks the code), Vite (builds it and runs a local server) and PixiJS (draws the graphics).
- Added the game's rules in their own folder, apart from the graphics, so they can later be tested at high speed with no screen.
- Put every balance number in one file, `src/data/balance.ts`.
- Drew a placeholder screen: one gate, a jet bridge and a tiny 12-seat plane. Passengers stop to stow bags, which holds up the aisle. A full plane flies, lands and pays a $20 landing bonus.
- Added the developer panel: game speed, skip ahead, free cash, feature switches and reset.
- Made the game run where browsers block pop-ups and on-the-fly code (needed for some preview links and app wrappers).
- Added a GitHub Actions workflow that builds the game on every push and can publish it to GitHub Pages once Pages is switched on.
