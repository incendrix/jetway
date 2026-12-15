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
 *   node tools/simulate.ts --flow pairs          try a flow style: wobble, quick or pairs
 *   node tools/simulate.ts --buy                 buy upgrades like a player might: anything new
 *                                                first (when it costs no more than twice the
 *                                                cheapest), otherwise the cheapest level
 *
 * Each row also shows how crowded each area was on average since the last
 * row (people at check-in, in the security line, in the waiting area) and
 * how full the planes left.
 *
 * With --buy it also prints the minute each upgrade was first bought, to
 * compare with the first-hour board.
 *
 * It needs Node 22 or newer, which runs TypeScript files directly.
 */
import { upgrades } from '../src/data/upgrades.ts';
import { advance, seatsFor } from '../src/game/simulation.ts';
import { buy, canBuy, setLevel } from '../src/game/shop.ts';
import { newGame, type FlowStyle } from '../src/game/state.ts';
import { computeStats } from '../src/game/stats.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? undefined : args[i + 1];
};

const minutes = Number(option('minutes') ?? 30);
const seed = Number(option('seed') ?? 1);
const autoBuy = args.includes('--buy');
const state = newGame(seed);
const flow = option('flow');
if (flow) state.flow = flow as FlowStyle;
args.forEach((a, i) => {
  if (a !== '--level') return;
  const [id, level] = args[i + 1].split('=');
  setLevel(state, id, Number(level));
});

const firstBought: Record<string, number> = {};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const money = (n: number) => '$' + n.toFixed(0);

console.log(`Simulating ${minutes} minutes (seed ${seed}${autoBuy ? ', auto-buying upgrades' : ''})\n`);
console.log('minute  flights  cash      board(s)  jam(s)  on-time  levels  check-in  security  waiting  planes full');
const crowd = { checkin: 0, security: 0, waiting: 0, samples: 0, flights: 0, people: 0, seats: 0 };
let lastFlights = 0;
let lastServed = 0;
for (let m = 1; m <= minutes; m++) {
  for (let s = 0; s < 60; s++) {
    advance(state, 1);
    const count = (...stages: string[]) => state.passengers.filter((p) => stages.includes(p.stage)).length;
    crowd.checkin += count('checkinQueue', 'checkin');
    crowd.security += count('securityQueue', 'fastQueue', 'scanning');
    crowd.waiting += count('waiting');
    crowd.samples += 1;
    if (state.flightsLanded > lastFlights) {
      crowd.seats += (state.flightsLanded - lastFlights) * seatsFor(computeStats(state));
      crowd.people += state.passengersServed - lastServed;
      lastFlights = state.flightsLanded;
      lastServed = state.passengersServed;
    }
    if (autoBuy) {
      // A new upgrade counts as half price when choosing: players like to try new things.
      const weight = (id: string, cost: number) => ((state.levels[id] ?? 0) === 0 ? cost / 2 : cost);
      const pick = upgrades
        .map((u) => ({ u, check: canBuy(state, u.id) }))
        .filter((x) => x.check.ok)
        .sort((a, b) => weight(a.u.id, a.check.cost) - weight(b.u.id, b.check.cost))[0];
      // Save up for something new that's almost affordable instead of buying another cheap level.
      const saving = upgrades.some(
        (u) => (state.levels[u.id] ?? 0) === 0 && canBuy(state, u.id).reason === 'cash' &&
          pick && canBuy(state, u.id).cost <= pick.check.cost * 2 && (state.levels[pick.u.id] ?? 0) > 0,
      );
      if (pick && !saving) {
        if ((state.levels[pick.u.id] ?? 0) === 0) firstBought[pick.u.id] = m - 1 + (s + 1) / 60;
        buy(state, pick.u.id);
      }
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
        String(owned).padStart(8) +
        (crowd.checkin / crowd.samples).toFixed(1).padStart(10) +
        (crowd.security / crowd.samples).toFixed(1).padStart(10) +
        (crowd.waiting / crowd.samples).toFixed(1).padStart(9) +
        (crowd.seats ? ((100 * crowd.people) / crowd.seats).toFixed(0) + '%' : '-').padStart(13),
    );
    Object.assign(crowd, { checkin: 0, security: 0, waiting: 0, samples: 0, people: 0, seats: 0 });
  }
}

const st = state.stats;
console.log('\nEarned: landing ' + money(st.earnedLanding) + ', bag fees ' + money(st.earnedBags) + ', waiting ' + money(st.earnedWaiting));
console.log(`Miles: ${state.miles} · skill points: ${state.skillPoints} (experience ${state.xp})`);
console.log('Passengers served: ' + state.passengersServed);
console.log('Levels: ' + JSON.stringify(state.levels));
if (autoBuy) {
  console.log('\nFirst bought (minute):');
  for (const [id, minute] of Object.entries(firstBought).sort((a, b) => a[1] - b[1])) {
    console.log('  ' + minute.toFixed(1).padStart(6) + '  ' + id);
  }
}
