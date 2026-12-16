/**
 * INCOME: how much your airport has been earning lately.
 *
 * Some rewards grow with your airport (the daily reward pays "15 minutes of
 * what you've been earning"). To know that, we write down the money earned
 * in each minute of play and keep the last few minutes.
 *
 *   minute:    1     2     3   ...  10
 *   earned:   $12   $15   $14  ...  $19   ──▶ average $15 a minute
 */
import { rewards } from '../data/rewards.ts';
import type { GameState } from './state.ts';

/** Everything the airport has earned so far: landings, bag fees and the waiting area. */
export function totalEarned(state: GameState): number {
  const st = state.stats;
  return st.earnedLanding + st.earnedBags + st.earnedWaiting;
}

/** Call after each advance. Closes off any minutes of game time that have finished. */
export function trackIncome(state: GameState): void {
  const inc = state.income;
  const elapsed = state.time - inc.minuteStartedAt;
  if (elapsed < 60) return;
  const now = totalEarned(state);
  // Usually exactly one minute has passed. After a skip ahead it can be
  // hours, so spread what was earned evenly over those minutes.
  const perMinute = Math.max(0, now - inc.earnedAtMinuteStart) / (elapsed / 60);
  const minutes = Math.min(Math.floor(elapsed / 60), rewards.incomeWindowMinutes);
  for (let i = 0; i < minutes; i++) inc.perMinute.push(perMinute);
  inc.perMinute = inc.perMinute.slice(-rewards.incomeWindowMinutes);
  inc.earnedAtMinuteStart = now;
  inc.minuteStartedAt = state.time;
}

/** Average money earned per minute lately, or 0 before the first minute is over. */
export function incomePerMinute(state: GameState): number {
  const xs = state.income.perMinute;
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
