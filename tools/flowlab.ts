/**
 * FLOW LAB: a test bench for how people move through the airport.
 *
 * Lines count only people standing in them, not people still walking up
 * an empty snake to its front.
 *
 * Plays the real rules many times (different random seeds), with the
 * stand-in player buying upgrades, and measures the things Cory asked
 * about on Dec 15 and 16:
 *
 *   The opening (first 3 minutes)
 *     - does the first plane leave full, and when?
 *     - are the kiosk and scanner busy but not swamped?
 *     - how long do the lines get, and how many are in the waiting area?
 *   The first jams (after a couple of rounds of upgrades)
 *     - when does the security line first back up (6+ people for 15 s)?
 *     - when do people first pile up at the kiosk (3+ waiting for 15 s)?
 *     - when does a plane first leave with an empty seat?
 *     - when does the waiting area first fill?
 *     - how many upgrades had been bought by then?
 *
 *   node tools/flowlab.ts                         the default tune, 16 seeds
 *   node tools/flowlab.ts --tune before           a tune from src/data/tunes.ts
 *   node tools/flowlab.ts --set arrivalSeconds=10,kioskSeconds=6
 *                                                 the default tune with changes
 *   node tools/flowlab.ts --seeds 30 --minutes 40 more runs, longer runs
 *   node tools/flowlab.ts --json                  print the summary as JSON
 *
 * tools/flowsweep.ts uses `runLab` to try hundreds of tunes.
 */
import { getTune, registerTune, type FlowTune } from '../src/data/tunes.ts';
import { SPACING } from '../src/game/lines.ts';
import { advance, seatsFor } from '../src/game/simulation.ts';
import { newGame, type GameState } from '../src/game/state.ts';
import { computeStats } from '../src/game/stats.ts';
import { autoBuy } from './autobuy.ts';

/** What one run measured. Times are in minutes; Infinity means "never, in this run". */
export interface RunResult {
  firstPlaneMinute: number;
  firstPlaneFill: number;
  /** Planes that left in the first 3 minutes, and how many were full. */
  openingPlanes: number;
  openingFull: number;
  /** Share of the first 3 minutes each desk was serving someone. */
  kioskBusy: number;
  scannerBusy: number;
  openingMaxCheckin: number;
  openingMaxSecurity: number;
  openingWaitMin: number;
  openingWaitMax: number;
  /** Share of the opening the waiting area stood empty. */
  openingWaitEmpty: number;
  securityJam: number;
  kioskJam: number;
  planeShort: number;
  waitingFull: number;
  /** The first jam of any kind, and upgrades bought by then. */
  firstJamMinute: number;
  firstJamUpgrades: number;
  /** Upgrades bought by the first jam of each kind. */
  securityJamUpgrades: number;
  kioskJamUpgrades: number;
  planeShortUpgrades: number;
  /** Over the whole run. */
  avgCheckin: number;
  avgSecurity: number;
  avgWaiting: number;
  fill: number;
  flightsPerHour: number;
  /** Minute-by-minute averages, for pictures. */
  perMinute: { checkin: number; security: number; waiting: number; fill: number; upgrades: number }[];
}

const SUSTAIN = 15; // seconds a line has to stay long to count as a jam
const OPENING = 180; // seconds

/** Play one run of `minutes` with this tune and seed. */
export function runOnce(tuneId: string, seed: number, minutes: number): RunResult {
  const state: GameState = newGame(seed);
  state.tune = tuneId;
  state.flow = getTune(tuneId).flow;

  const r: RunResult = {
    firstPlaneMinute: Infinity, firstPlaneFill: 0, openingPlanes: 0, openingFull: 0,
    kioskBusy: 0, scannerBusy: 0, openingMaxCheckin: 0, openingMaxSecurity: 0,
    openingWaitMin: Infinity, openingWaitMax: 0, openingWaitEmpty: 0,
    securityJam: Infinity, kioskJam: Infinity, planeShort: Infinity, waitingFull: Infinity,
    firstJamMinute: Infinity, firstJamUpgrades: NaN,
    securityJamUpgrades: NaN, kioskJamUpgrades: NaN, planeShortUpgrades: NaN,
    avgCheckin: 0, avgSecurity: 0, avgWaiting: 0, fill: 0, flightsPerHour: 0, perMinute: [],
  };
  let secLong = 0;
  let kioskLong = 0;
  let lastFlights = 0;
  let lastServed = 0;
  let seatsTotal = 0;
  let peopleTotal = 0;
  let upgrades = 0;
  let minute = { checkin: 0, security: 0, waiting: 0, seats: 0, people: 0, n: 0 };
  const total = { checkin: 0, security: 0, waiting: 0, n: 0 };

  for (let t = 1; t <= minutes * 60; t++) {
    const seatsBefore = seatsFor(computeStats(state));
    advance(state, 1);
    const now = t / 60;
    const s = computeStats(state);
    let checkin = 0, security = 0, waiting = 0, kiosk = false, scanner = false;
    for (const p of state.passengers) {
      if (p.stage === 'waiting') waiting++;
      else if (p.stage === 'checkin') kiosk = true;
      else if (p.stage === 'scanning' && p.booth === 0) scanner = true;
    }
    // Count people standing in line, not those still walking up the empty snake.
    const byId = new Map(state.passengers.map((p) => [p.id, p] as const));
    const standing = (ids: number[], front = 0) =>
      ids.filter((id, i) => (byId.get(id)?.lineDist ?? Infinity) <= front + i * SPACING + 0.5).length;
    checkin = standing(state.checkinQueue);
    security = standing(state.securityQueue) + standing(state.fastQueue);

    if (state.flightsLanded > lastFlights) {
      const people = state.passengersServed - lastServed;
      const seats = (state.flightsLanded - lastFlights) * seatsBefore;
      const fill = seats > 0 ? people / seats : 1;
      if (lastFlights === 0) {
        r.firstPlaneMinute = now;
        r.firstPlaneFill = fill;
      }
      if (t <= OPENING) {
        r.openingPlanes += state.flightsLanded - lastFlights;
        if (fill >= 0.999) r.openingFull += state.flightsLanded - lastFlights;
      }
      if (t > 60 && fill < 0.999 && r.planeShort === Infinity) {
        r.planeShort = now;
        r.planeShortUpgrades = upgrades;
      }
      seatsTotal += seats;
      peopleTotal += people;
      minute.seats += seats;
      minute.people += people;
      lastFlights = state.flightsLanded;
      lastServed = state.passengersServed;
    }

    if (t <= OPENING) {
      if (kiosk) r.kioskBusy += 1 / OPENING;
      if (scanner) r.scannerBusy += 1 / OPENING;
      r.openingMaxCheckin = Math.max(r.openingMaxCheckin, checkin);
      r.openingMaxSecurity = Math.max(r.openingMaxSecurity, security);
      if (t > 20) {
        r.openingWaitMin = Math.min(r.openingWaitMin, waiting);
        r.openingWaitMax = Math.max(r.openingWaitMax, waiting);
        if (waiting === 0) r.openingWaitEmpty += 1 / (OPENING - 20);
      }
    }
    secLong = security >= 6 ? secLong + 1 : 0;
    kioskLong = checkin >= 3 ? kioskLong + 1 : 0;
    if (secLong >= SUSTAIN && r.securityJam === Infinity) {
      r.securityJam = now;
      r.securityJamUpgrades = upgrades;
    }
    if (kioskLong >= SUSTAIN && r.kioskJam === Infinity) {
      r.kioskJam = now;
      r.kioskJamUpgrades = upgrades;
    }
    if (waiting >= s.waitingRoom && r.waitingFull === Infinity) r.waitingFull = now;

    total.checkin += checkin;
    total.security += security;
    total.waiting += waiting;
    total.n++;
    minute.checkin += checkin;
    minute.security += security;
    minute.waiting += waiting;
    minute.n++;
    if (t % 60 === 0) {
      r.perMinute.push({
        checkin: minute.checkin / minute.n,
        security: minute.security / minute.n,
        waiting: minute.waiting / minute.n,
        fill: minute.seats ? minute.people / minute.seats : NaN,
        upgrades,
      });
      minute = { checkin: 0, security: 0, waiting: 0, seats: 0, people: 0, n: 0 };
    }

    if (autoBuy(state)) upgrades++;
  }
  r.firstJamMinute = Math.min(r.securityJam, r.kioskJam, r.planeShort);
  r.firstJamUpgrades =
    r.firstJamMinute === r.securityJam ? r.securityJamUpgrades : r.firstJamMinute === r.kioskJam ? r.kioskJamUpgrades : r.planeShortUpgrades;
  r.avgCheckin = total.checkin / total.n;
  r.avgSecurity = total.security / total.n;
  r.avgWaiting = total.waiting / total.n;
  r.fill = seatsTotal ? peopleTotal / seatsTotal : 1;
  r.flightsPerHour = (state.flightsLanded * 60) / minutes;
  return r;
}

export interface LabSummary {
  tune: FlowTune;
  seeds: number;
  minutes: number;
  /** Medians over the seeds (jam times: median, Infinity if most runs never jam). */
  median: Record<string, number>;
  /** Share of seeds where the first plane left full, and where each jam happened at all. */
  share: { firstPlaneFull: number; securityJam: number; kioskJam: number; planeShort: number };
  /** Which jam came first, counted over seeds. */
  firstJam: { security: number; kiosk: number; plane: number; none: number };
  /** Averages per minute over the seeds, for pictures. */
  perMinute: RunResult['perMinute'];
  score: number;
  notes: string[];
}

function median(xs: number[]): number {
  const v = xs.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (v.length === 0) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Play `seeds` runs and sum them up, with a score (higher is better) against Cory's targets. */
export function runLab(tune: FlowTune, seeds = 16, minutes = 40, firstSeed = 1): LabSummary {
  registerTune(tune);
  const runs: RunResult[] = [];
  for (let i = 0; i < seeds; i++) runs.push(runOnce(tune.id, firstSeed + i * 7919, minutes));

  const keys = Object.keys(runs[0]).filter((k) => k !== 'perMinute') as (keyof RunResult)[];
  const med: Record<string, number> = {};
  for (const k of keys) med[k] = median(runs.map((r) => r[k] as number));

  const firstJam = { security: 0, kiosk: 0, plane: 0, none: 0 };
  for (const r of runs) {
    const m = Math.min(r.securityJam, r.kioskJam, r.planeShort);
    if (m === Infinity) firstJam.none++;
    else if (m === r.securityJam) firstJam.security++;
    else if (m === r.kioskJam) firstJam.kiosk++;
    else firstJam.plane++;
  }
  const perMinute = runs[0].perMinute.map((_, i) => {
    const at = runs.map((r) => r.perMinute[i]);
    const avg = (f: (x: RunResult['perMinute'][number]) => number) => {
      const v = at.map(f).filter((x) => !Number.isNaN(x));
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
    };
    return { checkin: avg((x) => x.checkin), security: avg((x) => x.security), waiting: avg((x) => x.waiting), fill: avg((x) => x.fill), upgrades: avg((x) => x.upgrades) };
  });
  const share = {
    firstPlaneFull: runs.filter((r) => r.firstPlaneFill >= 0.999).length / seeds,
    securityJam: runs.filter((r) => r.securityJam < Infinity).length / seeds,
    kioskJam: runs.filter((r) => r.kioskJam < Infinity).length / seeds,
    planeShort: runs.filter((r) => r.planeShort < Infinity).length / seeds,
  };
  const { score, notes } = scoreIt(med, share, firstJam, seeds);
  return { tune, seeds, minutes, median: med, share, firstJam, perMinute, score, notes };
}

/**
 * Cory's targets, turned into points. Each miss costs points; the notes
 * say what missed. (Dec 15: "balanced at the very beginning ... not a
 * perfect fill of every system immediately ... after a couple rounds of
 * upgrades, the initial blockages.")
 */
function scoreIt(m: Record<string, number>, share: LabSummary['share'], firstJam: LabSummary['firstJam'], seeds: number): { score: number; notes: string[] } {
  let score = 100;
  const notes: string[] = [];
  const miss = (points: number, note: string) => {
    if (points <= 0.05) return;
    score -= points;
    notes.push(note);
  };
  /** How far x is outside [lo, hi]. */
  const out = (x: number, lo: number, hi: number) => (x < lo ? lo - x : x > hi ? x - hi : 0);

  // The first plane leaves full, and soon.
  miss(30 * (1 - share.firstPlaneFull), 'first plane not always full');
  miss(10 * out(m.firstPlaneMinute, 0, 1.2), 'first plane slow');
  // Desks busy but not flat out in the opening: kiosk about two thirds, scanner about half.
  miss(40 * out(m.kioskBusy, 0.5, 0.82), m.kioskBusy < 0.5 ? 'kiosk idle in the opening' : 'kiosk flat out in the opening');
  miss(30 * out(m.scannerBusy, 0.3, 0.7), m.scannerBusy < 0.3 ? 'scanner idle in the opening' : 'scanner flat out in the opening');
  // Short lines in the opening: someone waiting now and then, nobody piling up.
  miss(5 * out(m.openingMaxCheckin, 1, 3), 'kiosk line in the opening: ' + m.openingMaxCheckin);
  miss(6 * out(m.openingMaxSecurity, 0, 3), 'security line long in the opening');
  // A couple ready in the waiting area, never empty, never swelling.
  miss(30 * out(m.openingWaitEmpty, 0, 0.1), 'waiting area often empty in the opening');
  miss(3 * out(m.openingWaitMax, 0, 9), 'waiting area swells in the opening');
  // The first jam comes after a couple of rounds of upgrades: about minute 9 to 14, 4 to 9 upgrades in.
  const first = m.firstJamMinute;
  if (first === Infinity || Number.isNaN(first)) miss(40, 'no jam');
  else miss(2.5 * out(first, 9, 14), first < 9 ? 'first jam early' : 'first jam late');
  miss(3 * out(m.firstJamUpgrades, 4, 9), 'upgrades by the first jam: ' + m.firstJamUpgrades);
  // The same kind of jam comes first in most runs, so the tune has a clear character.
  const modal = Math.max(firstJam.security, firstJam.kiosk, firstJam.plane) / seeds;
  miss(25 * out(modal, 0.7, 1), 'first jam varies');
  // The jam is a jam, not a collapse: lines stay sane and planes mostly full over the run.
  miss(out(m.avgSecurity, 0, 20), 'security line huge');
  miss(2 * out(m.avgCheckin, 0, 8), 'kiosk line huge');
  miss(60 * out(m.fill, 0.85, 1), 'planes often leave half empty');
  return { score: Math.round(score * 10) / 10, notes };
}

/* ---------- Command line ---------- */

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const option = (name: string) => {
    const i = args.indexOf('--' + name);
    return i === -1 ? undefined : args[i + 1];
  };
  const base = getTune(option('tune'));
  const tune: FlowTune = { ...base, opening: { ...base.opening }, id: base.id + '*' };
  for (const pair of (option('set') ?? '').split(',').filter(Boolean)) {
    const [k, v] = pair.split('=');
    if (k.startsWith('opening.')) (tune.opening as Record<string, number>)[k.slice(8)] = Number(v);
    else if (k === 'flow') tune.flow = v as FlowTune['flow'];
    else (tune as unknown as Record<string, number>)[k] = Number(v);
  }
  const sum = runLab(tune, Number(option('seeds') ?? 16), Number(option('minutes') ?? 40), Number(option('first-seed') ?? 1));
  if (args.includes('--json')) {
    console.log(JSON.stringify(sum));
  } else {
    printSummary(sum);
  }
}

export function printSummary(sum: LabSummary): void {
  const m = sum.median;
  const f = (n: number, d = 1) => (n === Infinity ? 'never' : Number.isNaN(n) ? '-' : n.toFixed(d));
  const t = sum.tune;
  console.log(`Tune ${t.id}: arrivals every ${t.arrivalSeconds}s, kiosk ${t.kioskSeconds}s, scanner ${t.scanSeconds}s, walk ${t.walkPace}, waiting ${t.waitingRoom}, flow ${t.flow}, opening ${JSON.stringify(t.opening)}`);
  console.log(`${sum.seeds} runs of ${sum.minutes} min. Score ${sum.score}${sum.notes.length ? ' (' + sum.notes.join('; ') + ')' : ''}`);
  console.log(`  Opening: first plane at ${f(m.firstPlaneMinute, 2)} min, full in ${(sum.share.firstPlaneFull * 100).toFixed(0)}% of runs; kiosk busy ${(m.kioskBusy * 100).toFixed(0)}%, scanner busy ${(m.scannerBusy * 100).toFixed(0)}%`);
  console.log(`           longest kiosk line ${f(m.openingMaxCheckin, 0)}, security line ${f(m.openingMaxSecurity, 0)}, waiting area ${f(m.openingWaitMin, 0)} to ${f(m.openingWaitMax, 0)}`);
  console.log(`  First jams (minute, upgrades bought): security ${f(m.securityJam)} (${f(m.securityJamUpgrades, 0)}), kiosk ${f(m.kioskJam)} (${f(m.kioskJamUpgrades, 0)}), plane short ${f(m.planeShort)} (${f(m.planeShortUpgrades, 0)}), waiting full ${f(m.waitingFull)}`);
  console.log(`  First to jam: security ${sum.firstJam.security}, kiosk ${sum.firstJam.kiosk}, plane ${sum.firstJam.plane}, none ${sum.firstJam.none}`);
  console.log(`  Whole run: kiosk line ${f(m.avgCheckin)}, security line ${f(m.avgSecurity)}, waiting ${f(m.avgWaiting)}, planes ${(m.fill * 100).toFixed(0)}% full, ${f(m.flightsPerHour, 0)} flights an hour`);
}
