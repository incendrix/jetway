/**
 * MILESTONES: flights flown and passengers served.
 *
 * Each milestone pays Miles once, the moment you reach it. Some flight
 * milestones also add a little to every landing's pay, for good.
 *
 *   flights  ──10──25──50──100──250──500──1,000── ...
 *                          +2%       +3%  +5%      (landing pay, for good)
 *
 * Milestones are reached in order, so the game only has to remember how
 * many of each list you've passed. The numbers live in src/data/rewards.ts.
 */
import { rewards } from '../data/rewards.ts';
import type { MilestoneNews } from './rewardState.ts';
import type { GameState } from './state.ts';

/**
 * Check for newly reached milestones and pay their Miles. Called after
 * every landing, so it works the same while you watch, skip ahead or are away.
 * Returns what was reached (also added to `state.milestones.unseen` for the screen).
 */
export function checkMilestones(state: GameState): MilestoneNews[] {
  const ms = state.milestones;
  const reached: MilestoneNews[] = [];
  const flights = rewards.milestones.flights;
  while (ms.flights < flights.length && state.flightsLanded >= flights[ms.flights].at) {
    const m = flights[ms.flights];
    reached.push({ kind: 'flights', at: m.at, miles: m.miles, landingBonus: m.landingBonus });
    ms.flights += 1;
  }
  const passengers = rewards.milestones.passengers;
  while (ms.passengers < passengers.length && state.passengersServed >= passengers[ms.passengers].at) {
    const m = passengers[ms.passengers];
    reached.push({ kind: 'passengers', at: m.at, miles: m.miles, landingBonus: 0 });
    ms.passengers += 1;
  }
  for (const r of reached) state.miles += r.miles;
  // Keep only the last few for the screen, in case nobody is looking for a long time.
  ms.unseen = [...ms.unseen, ...reached].slice(-5);
  return reached;
}

/** Landing pay is multiplied by this: 1 plus every landing bonus from milestones reached so far. */
export function landingMilestoneMult(state: GameState): number {
  const reached = rewards.milestones.flights.slice(0, state.milestones?.flights ?? 0);
  return 1 + reached.reduce((sum, m) => sum + m.landingBonus, 0);
}

/** The next milestone of each kind, for a progress line. Undefined once the list is finished. */
export function nextMilestones(state: GameState): { flights?: number; passengers?: number } {
  return {
    flights: rewards.milestones.flights[state.milestones.flights]?.at,
    passengers: rewards.milestones.passengers[state.milestones.passengers]?.at,
  };
}

/** Words for one milestone, like "10 flights landed". */
export function milestoneTitle(m: MilestoneNews): string {
  const n = m.at.toLocaleString('en-US');
  return m.kind === 'flights' ? `${n} flights landed` : `${n} passengers flown`;
}
