/**
 * TESTS FOR AWAY EARNINGS, THE DAILY REWARD AND MILESTONES
 *
 * Run with `npm test`. Like simulation.test.ts, these play the real rules
 * with no screen. Times are passed in by hand (`now`), so the tests don't
 * depend on today's date or how fast the computer is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balance } from '../src/data/balance.ts';
import { rewards } from '../src/data/rewards.ts';
import { creditAway, markSeen, welcomeBack } from '../src/game/away.ts';
import { claimDaily, dailyAvailable, dailyStartsIn, localDate, todaysReward } from '../src/game/daily.ts';
import { incomePerMinute, trackIncome } from '../src/game/income.ts';
import { checkMilestones, landingMilestoneMult } from '../src/game/milestones.ts';
import { advance } from '../src/game/simulation.ts';
import { fillRewardDefaults, newGame, type GameState } from '../src/game/state.ts';

const HOUR = 3600;
const MS = 1000;
/** Noon on a fixed day, in this computer's time zone, as a real clock time. */
const NOON = new Date(2026, 11, 15, 12, 0, 0).getTime();
const DAY_MS = 24 * HOUR * MS;

/** A game that has been playing for `minutes`, tracking income like the real game loop. */
function warmedUp(seed: number, minutes: number): GameState {
  const s = newGame(seed);
  for (let m = 0; m < minutes; m++) {
    advance(s, 60);
    trackIncome(s);
  }
  return s;
}

/* ---------- Away earnings ---------- */

test('a brand-new game gets no away card', () => {
  const s = newGame(1);
  assert.equal(welcomeBack(s, NOON), null);
  assert.equal(s.away.lastSeen, NOON);
});

test('a reload of a few seconds is ignored', () => {
  const s = warmedUp(2, 5);
  markSeen(s, NOON);
  const cash = s.cash;
  assert.equal(welcomeBack(s, NOON + 2 * MS), null);
  assert.equal(s.cash, cash);
});

test('a clock turned backwards pays nothing', () => {
  const s = warmedUp(3, 5);
  markSeen(s, NOON);
  const cash = s.cash;
  assert.equal(welcomeBack(s, NOON - HOUR * MS), null);
  assert.equal(s.cash, cash);
});

test('time away pays, and short absences are played with the real rules', () => {
  const s = warmedUp(4, 20);
  markSeen(s, NOON);
  const time = s.time;
  const report = welcomeBack(s, NOON + 5 * 60 * MS);
  assert.ok(report);
  assert.equal(report.countedSeconds, 300);
  assert.ok(report.cash > 0, 'five minutes away should earn something');
  assert.ok(report.flights >= 1);
  // Five minutes is under the 10 played for real, so the airport moved on by exactly that much.
  assert.ok(Math.abs(s.time - time - 300) < 1e-6);
  assert.ok(s.away.report, 'over a minute away shows the welcome back card');
});

test('away pay stops at the cap', () => {
  const capSeconds = rewards.away.capHours * HOUR;
  const a = warmedUp(5, 20);
  const b = warmedUp(5, 20);
  const atCap = creditAway(a, capSeconds);
  const overCap = creditAway(b, capSeconds * 4);
  assert.equal(atCap.capped, false);
  assert.equal(overCap.capped, true);
  assert.equal(overCap.countedSeconds, capSeconds);
  // Same seed, same counted time: the same pay.
  assert.ok(Math.abs(atCap.cash - overCap.cash) < 1e-6);
  assert.equal(atCap.flights, overCap.flights);
});

test('long absences pay about what the same time of play would (without the on-time bonus)', () => {
  const away = warmedUp(6, 20);
  const played = warmedUp(6, 20);
  const report = creditAway(away, HOUR);
  const before = played.cash;
  advance(played, HOUR, { watching: false });
  const playedCash = played.cash - before;
  const ratio = report.cash / playedCash;
  assert.ok(ratio > 0.8 && ratio < 1.2, `away paid ${report.cash.toFixed(0)}, an hour of play paid ${playedCash.toFixed(0)}`);
});

test('away flights give experience, and Miles only from milestones', () => {
  const s = warmedUp(7, 20);
  const xp = (st: GameState) => st.skillPoints * balance.progress.xpPerSkillPoint + st.xp;
  const flightsBefore = s.milestones.flights;
  const passengersBefore = s.milestones.passengers;
  const xpBefore = xp(s);
  const report = creditAway(s, HOUR);
  assert.ok(report.flights > 0);
  assert.equal(xp(s) - xpBefore, report.flights * balance.progress.xpPerLanding);
  // Landing Miles need you watching, so every away Mile is from a milestone reached while away.
  const milestoneMiles =
    rewards.milestones.flights.slice(flightsBefore, s.milestones.flights).reduce((sum, m) => sum + m.miles, 0) +
    rewards.milestones.passengers.slice(passengersBefore, s.milestones.passengers).reduce((sum, m) => sum + m.miles, 0);
  assert.equal(report.miles, milestoneMiles);
});

/* ---------- Daily login reward ---------- */

test('the daily reward waits for about an hour of play', () => {
  const s = newGame(8);
  assert.equal(dailyAvailable(s, NOON), false);
  assert.equal(dailyStartsIn(s), rewards.daily.startAfterPlaySeconds);
  s.time = rewards.daily.startAfterPlaySeconds;
  assert.equal(dailyAvailable(s, NOON), true);
});

test('one daily reward per calendar day, and a missed day pauses the calendar', () => {
  const s = warmedUp(9, 61);
  const day1 = claimDaily(s, NOON);
  assert.ok(day1);
  assert.equal(day1.day, 0);
  assert.ok(day1.cash >= rewards.daily.minCash);
  // Not again the same day, even late at night.
  assert.equal(claimDaily(s, NOON + 11 * HOUR * MS), null);
  // Next day: day 2.
  assert.equal(claimDaily(s, NOON + DAY_MS)?.day, 1);
  // Skip three days: still day 3, not back to day 1.
  const day3 = claimDaily(s, NOON + 4 * DAY_MS);
  assert.equal(day3?.day, 2);
  assert.equal(day3?.miles, 5);
  // A clock turned back to an earlier day pays nothing.
  assert.equal(claimDaily(s, NOON + 2 * DAY_MS), null);
});

test('after day 7 the calendar starts again at day 1', () => {
  const s = warmedUp(10, 61);
  const days = rewards.daily.calendar.length;
  let miles = 0;
  for (let d = 0; d < days; d++) miles += claimDaily(s, NOON + d * DAY_MS)?.miles ?? 0;
  assert.equal(miles, 15, 'Miles on day 3 and day 7');
  assert.equal(claimDaily(s, NOON + days * DAY_MS)?.day, 0);
});

test('cash days grow with what the airport earns', () => {
  const s = warmedUp(11, 61);
  const perMinute = incomePerMinute(s);
  assert.ok(perMinute > 0);
  const reward = todaysReward(s);
  assert.equal(reward.cash, Math.max(rewards.daily.minCash, Math.round(perMinute * rewards.daily.calendar[0].cashMinutes)));
});

test('dates are this device\'s calendar day', () => {
  assert.equal(localDate(NOON), '2026-12-15');
  assert.equal(localDate(new Date(2026, 0, 2, 23, 59).getTime()), '2026-01-02');
});

/* ---------- Milestones ---------- */

test('milestones pay their Miles once, in order', () => {
  const s = newGame(12);
  s.flightsLanded = 30;
  const reached = checkMilestones(s);
  assert.deepEqual(reached.map((m) => m.at), [10, 25]);
  assert.equal(s.miles, 5);
  assert.deepEqual(checkMilestones(s), [], 'nothing paid twice');
  assert.equal(s.miles, 5);
  assert.equal(s.milestones.unseen.length, 2, 'the screen has two to announce');
});

test('passengers served milestones count too', () => {
  const s = newGame(13);
  s.passengersServed = 600;
  const reached = checkMilestones(s);
  assert.deepEqual(reached.map((m) => `${m.kind} ${m.at}`), ['passengers 100', 'passengers 500']);
});

test('flight milestones add to landing pay for good', () => {
  const s = newGame(14);
  assert.equal(landingMilestoneMult(s), 1);
  s.flightsLanded = 1000;
  checkMilestones(s);
  assert.ok(Math.abs(landingMilestoneMult(s) - 1.1) < 1e-9, '2% + 3% + 5%');
});

test('the 10 flights milestone arrives in normal play', () => {
  const s = newGame(15);
  advance(s, 30 * 60);
  assert.ok(s.flightsLanded >= 10);
  assert.ok(s.milestones.flights >= 1);
});

test('older saves get the new parts without paying old milestones again', () => {
  const s = newGame(16) as Partial<GameState> & GameState;
  s.flightsLanded = 120;
  s.passengersServed = 700;
  delete (s as Partial<GameState>).away;
  delete (s as Partial<GameState>).daily;
  delete (s as Partial<GameState>).milestones;
  delete (s as Partial<GameState>).income;
  fillRewardDefaults(s);
  assert.equal(s.milestones.flights, 4, '10, 25, 50 and 100 count as reached');
  assert.equal(s.milestones.passengers, 2);
  assert.equal(s.miles, 0, 'no Miles paid for them');
  assert.deepEqual(checkMilestones(s), []);
  assert.equal(s.away.lastSeen, 0);
  assert.equal(s.daily.claims, 0);
});
