# Changelog

A plain-English record of what changed in Jetway, newest first. Every change that reaches `main` adds a line here, with the reason.

## 0.1.0 · 2026-12-15 · Starter project

- Set up the toolchain: TypeScript (checks the code), Vite (builds it and runs a local server) and PixiJS (draws the graphics).
- Added the game's rules in their own folder, apart from the graphics, so they can later be tested at high speed with no screen.
- Put every balance number in one file, `src/data/balance.ts`.
- Drew a placeholder screen: one gate, a jet bridge and a tiny 12-seat plane. Passengers stop to stow bags, which holds up the aisle. A full plane flies, lands and pays a $20 landing bonus.
- Added the developer panel: game speed, skip ahead, free cash, feature switches and reset.
- Made the game run where browsers block pop-ups and on-the-fly code (needed for some preview links and app wrappers).
- Added a GitHub Actions workflow that builds the game on every push and can publish it to GitHub Pages once Pages is switched on.
