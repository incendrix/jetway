/**
 * MAIN: the starting point.
 *
 * The browser runs this file first (index.html points to it). It:
 *   1. starts PixiJS, which gives us a canvas to draw on,
 *   2. loads your saved game (or starts a new one),
 *   3. runs the game loop: every frame, move the rules forward, then redraw,
 *   4. saves every few seconds and whenever you leave the page,
 *   5. adds the upgrade list and the developer panel.
 */
import { Application } from 'pixi.js';
// Some places that host web pages (and some app wrappers) block a browser
// feature PixiJS normally uses to speed up drawing. This import swaps in a
// version that works everywhere, at a tiny cost in speed. Despite its name,
// it makes the game *safer* to run, not less safe.
import 'pixi.js/unsafe-eval';
import './style.css';
import { loadGame, saveGame } from './game/state';
import { advance } from './game/simulation';
import { AirportScene } from './render/airportScene';
import { createUpgradePanel } from './ui/upgradePanel';
import { createDevPanel } from './dev/devPanel';

async function start(): Promise<void> {
  const app = new Application();
  await app.init({
    background: '#0b1016',
    resizeTo: window,
    antialias: true,
    // Draw sharply on high-resolution screens like an iPhone's.
    resolution: Math.min(window.devicePixelRatio || 1, 3),
    autoDensity: true,
  });
  document.getElementById('game')!.appendChild(app.canvas);

  // `holder.state` is the one live copy of the game. The dev panel can swap
  // it for a fresh one ("Reset run"), which is why it sits in a holder.
  const holder = { state: loadGame() };
  const scene = new AirportScene(app);

  // The game loop. PixiJS calls this about 60 times a second.
  app.ticker.add((ticker) => {
    const realSeconds = Math.min(ticker.deltaMS / 1000, 0.25); // ignore huge gaps (a hidden tab)
    // "Watching" means the page is on screen. The on-time bonus needs it.
    const watching = document.visibilityState === 'visible';
    advance(holder.state, realSeconds * holder.state.speed, { watching });
    scene.draw(holder.state, realSeconds);
  });

  // Save every 5 seconds, and when the page is hidden or closed.
  setInterval(() => saveGame(holder.state), 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveGame(holder.state);
  });

  createUpgradePanel(holder, (on) => scene.focus(on));
  createDevPanel(holder);
}

start();
