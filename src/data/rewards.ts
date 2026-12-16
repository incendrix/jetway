/**
 * REWARD NUMBERS: away earnings, the daily login reward and milestones.
 *
 * Plain data, like balance.ts. Change a number here and the game, the tests
 * and the simulator all pick it up. The rules that use these numbers live in
 * src/game/away.ts, src/game/daily.ts and src/game/milestones.ts.
 */

export const rewards = {
  /**
   * AWAY EARNINGS: the airport keeps flying at regular pay while you're
   * away (no on-time bonus, which only pays while you watch).
   *
   *   you leave ──▶ come back ──▶ the real rules play the first few minutes
   *                               ──▶ the rest is worked out from that rate
   *                               ──▶ "Welcome back" card shows what you earned
   */
  away: {
    /** The airport earns for at most this many hours while you're away. Lounge upgrades and Miles will raise it later. */
    capHours: 2,
    /** The first stretch of time away is played with the real rules, so the airport you come back to has moved on. Seconds. */
    simulateSeconds: 10 * 60,
    /** Shorter absences than this are simply played, with no card. Seconds. */
    cardAfterSeconds: 60,
    /** Time away shorter than this is ignored (a page reload). Seconds. */
    ignoreUnderSeconds: 5,
  },

  /**
   * DAILY LOGIN REWARD: a seven-day calendar (the Miles plan). Cash most
   * days, Miles on day 3 and day 7. Missing a day pauses the calendar
   * instead of starting it over. After day 7 it starts again at day 1.
   */
  daily: {
    /** It first shows up after about an hour of play (Cory's pick, a working draft for balancing). Game seconds. */
    startAfterPlaySeconds: 60 * 60,
    /**
     * One entry per day. `cashMinutes` pays that many minutes of what your
     * airport has been earning lately, so the reward grows with you.
     */
    calendar: [
      { cashMinutes: 10, miles: 0 },
      { cashMinutes: 15, miles: 0 },
      { cashMinutes: 0, miles: 5 },
      { cashMinutes: 20, miles: 0 },
      { cashMinutes: 25, miles: 0 },
      { cashMinutes: 30, miles: 0 },
      { cashMinutes: 0, miles: 10 },
    ],
    /** Cash days never pay less than this, even before the airport earns much. */
    minCash: 25,
  },

  /** How lately "lately" is for income: the last this many minutes of play. */
  incomeWindowMinutes: 10,

  /**
   * MILESTONES: flights flown and passengers served (locked pick; no level
   * doublings). Each pays Miles once. Some flight milestones also add a
   * permanent bit to the landing pay (the plan: every 100, 500 and 1,000
   * flights from a gate). With one gate for now, it counts the whole airport.
   */
  milestones: {
    flights: [
      { at: 10, miles: 2, landingBonus: 0 },
      { at: 25, miles: 3, landingBonus: 0 },
      { at: 50, miles: 4, landingBonus: 0 },
      { at: 100, miles: 5, landingBonus: 0.02 },
      { at: 250, miles: 5, landingBonus: 0 },
      { at: 500, miles: 10, landingBonus: 0.03 },
      { at: 1000, miles: 15, landingBonus: 0.05 },
      { at: 2500, miles: 20, landingBonus: 0 },
      { at: 5000, miles: 25, landingBonus: 0.05 },
      { at: 10000, miles: 30, landingBonus: 0.05 },
    ],
    passengers: [
      { at: 100, miles: 2 },
      { at: 500, miles: 3 },
      { at: 1000, miles: 5 },
      { at: 2500, miles: 5 },
      { at: 5000, miles: 8 },
      { at: 10000, miles: 10 },
      { at: 25000, miles: 15 },
      { at: 50000, miles: 20 },
      { at: 100000, miles: 30 },
    ],
  },
};
