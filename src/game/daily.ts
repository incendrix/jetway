/**
 * DAILY LOGIN REWARD: a seven-day calendar.
 *
 *   day:     1     2     3     4     5     6     7
 *           cash  cash  Miles cash  cash  cash  Miles   ──▶ back to day 1
 *
 * - One claim per calendar day, on this device's clock.
 * - It first shows up after about an hour of play.
 * - Missing a day pauses the calendar: you carry on from the next day you
 *   didn't claim, instead of starting over at day 1.
 * - Cash days pay some minutes of what your airport has been earning lately,
 *   so the reward keeps up with your airport.
 *
 * The numbers live in src/data/rewards.ts.
 */
import { rewards } from '../data/rewards.ts';
import { incomePerMinute } from './income.ts';
import type { GameState } from './state.ts';

export interface DailyReward {
  /** 0 is day 1. */
  day: number;
  cash: number;
  miles: number;
}

/** A real clock time (milliseconds) as a calendar date on this device, like "2026-12-15". */
export function localDate(ms: number): string {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Seconds of play left before the daily reward first shows up (0 once it has). */
export function dailyStartsIn(state: GameState): number {
  if (state.daily.claims > 0) return 0;
  return Math.max(0, rewards.daily.startAfterPlaySeconds - state.time);
}

/** What today's reward would pay right now. */
export function todaysReward(state: GameState): DailyReward {
  const cal = rewards.daily.calendar;
  const day = state.daily.nextDay % cal.length;
  const entry = cal[day];
  const cash = entry.cashMinutes > 0 ? Math.max(rewards.daily.minCash, Math.round(incomePerMinute(state) * entry.cashMinutes)) : 0;
  return { day, cash, miles: entry.miles };
}

/** Can today's reward be claimed? `now` is the real clock time in milliseconds. */
export function dailyAvailable(state: GameState, now: number): boolean {
  if (dailyStartsIn(state) > 0) return false;
  // Dates written like "2026-12-15" sort in time order, so a clock turned
  // back doesn't give a second reward for a day already claimed.
  return localDate(now) > state.daily.lastClaimDate;
}

/** Claim today's reward. Returns what was paid, or null if there's nothing to claim yet. */
export function claimDaily(state: GameState, now: number): DailyReward | null {
  if (!dailyAvailable(state, now)) return null;
  const reward = todaysReward(state);
  state.cash += reward.cash;
  state.miles += reward.miles;
  state.daily.nextDay = (reward.day + 1) % rewards.daily.calendar.length;
  state.daily.lastClaimDate = localDate(now);
  state.daily.claims += 1;
  return reward;
}
