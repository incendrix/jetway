/**
 * REWARD STATE: what the game remembers for away earnings, the daily login
 * reward, milestones and recent income.
 *
 * These are parts of the saved game (see GameState in state.ts). They live
 * in their own file so the reward rules can grow without crowding state.ts.
 */

export interface AwayState {
  /**
   * The last moment you were looking at the game, as a real clock time in
   * milliseconds (Date.now()). 0 means never. When you come back, the time
   * since then is your time away.
   */
  lastSeen: number;
  /** Total seconds counted as away, all time (after the cap). */
  totalSeconds: number;
  /** What the last "Welcome back" card showed, so the card can be drawn again after a reload. Null once you've closed it. */
  report: AwayReport | null;
}

/** What you earned while away. The "Welcome back" card shows this. */
export interface AwayReport {
  /** Seconds you were really gone. */
  awaySeconds: number;
  /** Seconds that counted (no more than the cap). */
  countedSeconds: number;
  /** True if you were gone longer than the cap. */
  capped: boolean;
  cash: number;
  flights: number;
  passengers: number;
  miles: number;
  skillPoints: number;
}

export interface DailyState {
  /** Which day of the seven-day calendar comes next: 0 is day 1. */
  nextDay: number;
  /** The calendar date of the last claim on this device, like "2026-12-15". Empty if never. */
  lastClaimDate: string;
  /** Rewards claimed, all time. */
  claims: number;
}

export interface MilestoneState {
  /** How many flight milestones have been reached (they're reached in order). */
  flights: number;
  /** How many passengers-served milestones have been reached. */
  passengers: number;
  /** Milestones reached that the screen hasn't announced yet, oldest first. */
  unseen: MilestoneNews[];
}

export interface MilestoneNews {
  kind: 'flights' | 'passengers';
  at: number;
  miles: number;
  landingBonus: number;
}

/**
 * Recent income, for rewards that scale with how your airport is doing.
 * Every minute of game time, the money earned that minute is added to
 * `perMinute` (newest last).
 */
export interface IncomeState {
  perMinute: number[];
  /** Game time when the current minute started. */
  minuteStartedAt: number;
  /** Total earned (landings, bags, waiting area) when the current minute started. */
  earnedAtMinuteStart: number;
}

export function newAwayState(): AwayState {
  return { lastSeen: 0, totalSeconds: 0, report: null };
}

export function newDailyState(): DailyState {
  return { nextDay: 0, lastClaimDate: '', claims: 0 };
}

export function newMilestoneState(): MilestoneState {
  return { flights: 0, passengers: 0, unseen: [] };
}

export function newIncomeState(): IncomeState {
  return { perMinute: [], minuteStartedAt: 0, earnedAtMinuteStart: 0 };
}
