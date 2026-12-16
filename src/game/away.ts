/**
 * AWAY EARNINGS: your airport keeps flying while you're gone.
 *
 * When you come back, the game works out how long you were away and pays
 * what the airport would have earned at regular pay. (The on-time bonus
 * only pays while you watch, so it's left out.)
 *
 *   gone 2 h 30 min
 *     │
 *     ├─ cap: count at most 2 hours ─────────────────────▶ 2 h counts
 *     │
 *     ├─ the first 10 minutes are played with the real rules,
 *     │  so people and planes have really moved on ─────────▶ 10 min
 *     │
 *     └─ the other 1 h 50 min pay at the rate those 10 minutes
 *        earned (cash, flights, passengers, experience)
 *
 * Playing all 2 hours with the real rules would be exact but slow on a
 * phone. Ten minutes is enough to measure how fast this airport earns.
 *
 * The numbers live in src/data/rewards.ts.
 */
import { balance } from '../data/balance.ts';
import { rewards } from '../data/rewards.ts';
import { trackIncome } from './income.ts';
import { checkMilestones } from './milestones.ts';
import type { AwayReport } from './rewardState.ts';
import { advance } from './simulation.ts';
import type { GameState } from './state.ts';

/** Call while you're looking at the game (and just before saving), with the real clock time in milliseconds. */
export function markSeen(state: GameState, now: number): void {
  state.away.lastSeen = now;
}

/**
 * Call when the game opens or the page comes back into view. Pays for the
 * time since you were last seen. Returns the report, or null if you weren't
 * gone long enough to count (or the clock went backwards).
 */
export function welcomeBack(state: GameState, now: number): AwayReport | null {
  const last = state.away.lastSeen;
  state.away.lastSeen = now;
  if (!last) return null; // a brand-new game
  const awaySeconds = (now - last) / 1000;
  if (!(awaySeconds >= rewards.away.ignoreUnderSeconds)) return null;
  return creditAway(state, awaySeconds);
}

/** Pay for `awaySeconds` of time away. The dev panel uses this to test the card. */
export function creditAway(state: GameState, awaySeconds: number): AwayReport {
  const cfg = rewards.away;
  const cap = cfg.capHours * 3600;
  const counted = Math.min(awaySeconds, cap);
  const before = snapshot(state);

  // 1. Play the first stretch with the real rules (no on-time bonus).
  const played = Math.min(counted, cfg.simulateSeconds);
  advance(state, played, { watching: false });
  trackIncome(state);

  // 2. Pay the rest at the rate the airport just earned.
  const rest = counted - played;
  if (rest > 0 && played > 0) {
    const mid = snapshot(state);
    const scale = rest / played;
    const flights = Math.round((mid.flights - before.flights) * scale);
    state.cash += (mid.cash - before.cash) * scale;
    state.flightsLanded += flights;
    state.passengersServed += Math.round((mid.passengers - before.passengers) * scale);
    // Landings while away give experience but no landing Miles (those need
    // you watching). Milestones reached while away still pay their Miles.
    const pr = balance.progress;
    state.xp += flights * pr.xpPerLanding;
    while (state.xp >= pr.xpPerSkillPoint) {
      state.xp -= pr.xpPerSkillPoint;
      state.skillPoints += 1;
    }
    checkMilestones(state);
  }

  const after = snapshot(state);
  const report: AwayReport = {
    awaySeconds,
    countedSeconds: counted,
    capped: awaySeconds > cap,
    cash: after.cash - before.cash,
    flights: after.flights - before.flights,
    passengers: after.passengers - before.passengers,
    miles: after.miles - before.miles,
    skillPoints: after.skillPoints - before.skillPoints,
  };
  state.away.totalSeconds += counted;
  // Short absences are just played; only longer ones get the welcome back card.
  if (awaySeconds >= cfg.cardAfterSeconds) state.away.report = report;
  return report;
}

/** Close the welcome back card. */
export function dismissAwayReport(state: GameState): void {
  state.away.report = null;
}

function snapshot(state: GameState) {
  return {
    cash: state.cash,
    flights: state.flightsLanded,
    passengers: state.passengersServed,
    miles: state.miles,
    skillPoints: state.skillPoints,
  };
}
