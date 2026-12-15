/**
 * MAIN: the starting point.
 *
 * The browser runs this file first (index.html points to it). It:
 *   1. starts PixiJS, which gives us a canvas to draw on,
 *   2. loads your saved game (or starts a new one),
 *   3. runs the game loop: every frame, move the rules forward, then redraw,
 *   4. saves every few seconds and whenever you leave the page,
 *   5. pays for time away when you come back (see game/away.ts),
 *   6. adds the upgrade list, reward cards and the developer panel.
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
import { markSeen, welcomeBack } from './game/away';
import { trackIncome } from './game/income';
import { createRewardCards } from './ui/rewardCards';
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
  // Pay for the time since you last had the game open (away earnings).
  welcomeBack(holder.state, Date.now());
  const scene = new AirportScene(app);

  // The game loop. PixiJS calls this about 60 times a second.
  app.ticker.add((ticker) => {
    const realSeconds = Math.min(ticker.deltaMS / 1000, 0.25); // ignore huge gaps (a hidden tab)
    // "Watching" means the page is on screen. The on-time bonus needs it.
    const watching = document.visibilityState === 'visible';
    advance(holder.state, realSeconds * holder.state.speed, { watching });
    trackIncome(holder.state);
    scene.draw(holder.state, realSeconds);
  });

  // Save every 5 seconds while you're looking, and when the page is hidden
  // or closed. Each save also notes "last seen", so the time away can be
  // worked out when you come back. While the page is hidden the game is
  // paused, so there's nothing new to save (and "last seen" must stay put).
  const save = () => {
    markSeen(holder.state, Date.now());
    saveGame(holder.state);
  };
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    // A computer that slept with the game on screen comes back without the
    // page ever being hidden. A long gap since "last seen" means time away.
    if (Date.now() - holder.state.away.lastSeen > 30_000) welcomeBack(holder.state, Date.now());
    save();
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
    else {
      // Back from another tab or app: pay for the time away.
      welcomeBack(holder.state, Date.now());
      saveGame(holder.state);
    }
  });
  // iPhone Safari sometimes closes a page without "hidden" first.
  window.addEventListener('pagehide', save);

  createUpgradePanel(holder, (on) => scene.focus(on));
  createRewardCards(holder);
  createDevPanel(holder);
}

start();
