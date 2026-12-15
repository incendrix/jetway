/**
 * HEADLESS SIMULATOR
 *
 * Runs the real game rules with no screen, as fast as the computer can,
 * and prints what happened. This is what background balancing will use.
 *
 *   node tools/simulate.ts                       30 minutes, no upgrades
 *   node tools/simulate.ts --minutes 120         a longer run
 *   node tools/simulate.ts --level planeRows=5   start with upgrades
 *   node tools/simulate.ts --seed 42             repeat an exact run
 *   node tools/simulate.ts --buy                 buy the cheapest upgrade whenever affordable
 *
 * It needs Node 22 or newer, which runs TypeScript files directly.
 */
import { upgrades } from '../src/data/upgrades.ts';
import { advance } from '../src/game/simulation.ts';
import { buy, canBuy, setLevel } from '../src/game/shop.ts';
import { newGame } from '../src/game/state.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? undefined : args[i + 1];
};

const minutes = Number(option('minutes') ?? 30);
const seed = Number(option('seed') ?? 1);
const autoBuy = args.includes('--buy');
const state = newGame(seed);
args.forEach((a, i) => {
  if (a !== '--level') return;
  const [id, level] = args[i + 1].split('=');
  setLevel(state, id, Number(level));
});

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const money = (n: number) => '$' + n.toFixed(0);

console.log(`Simulating ${minutes} minutes (seed ${seed}${autoBuy ? ', auto-buying upgrades' : ''})\n`);
console.log('minute  flights  cash      board(s)  jam(s)  on-time  levels bought');
for (let m = 1; m <= minutes; m++) {
  for (let s = 0; s < 60; s++) {
    advance(state, 1);
    if (autoBuy) {
      const cheapest = upgrades
        .map((u) => ({ u, check: canBuy(state, u.id) }))
        .filter((x) => x.check.ok)
        .sort((a, b) => a.check.cost - b.check.cost)[0];
      if (cheapest) buy(state, cheapest.u.id);
    }
  }
  if (m % Math.max(1, Math.round(minutes / 15)) === 0 || m === minutes) {
    const st = state.stats;
    const owned = Object.values(state.levels).reduce((a, b) => a + b, 0);
    console.log(
      String(m).padStart(6) +
        String(state.flightsLanded).padStart(9) +
        '  ' +
        money(state.cash).padEnd(9) +
        avg(st.boardingTimes.slice(-5)).toFixed(1).padStart(9) +
        avg(st.jamTimes.slice(-5)).toFixed(1).padStart(8) +
        '  ' +
        String(st.lastOnTime ?? '-').padEnd(7) +
        String(owned).padStart(8),
    );
  }
}

const st = state.stats;
console.log('\nEarned: landing ' + money(st.earnedLanding) + ', bag fees ' + money(st.earnedBags) + ', waiting ' + money(st.earnedWaiting));
console.log('Passengers served: ' + state.passengersServed);
console.log('Levels: ' + JSON.stringify(state.levels));
