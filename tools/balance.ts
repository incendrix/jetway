/**
 * BALANCE CHECK (long runs)
 *
 * Plays the real game rules forward for a day, a week or a month, with a
 * pretend player who checks in a few times a day and buys upgrades, and
 * prints a JSON report: when each milestone happened, money per minute by
 * source, where people pile up, and how much each upgrade is worth.
 *
 *   node tools/balance.ts --days 7                      a week, "curious" player
 *   node tools/balance.ts --days 30 --player planner    a month, a player who saves for big unlocks
 *   node tools/balance.ts --days 7 --awayCap 8          time away only counts up to 8 hours
 *   node tools/balance.ts --set planeRows.cost.base=60  try a different number (upgrade field)
 *   node tools/balance.ts --set balance.flight.flightSeconds=3   (or a balance.ts number)
 *
 * The airport keeps running while the player is away (no on-time bonus then),
 * unless --awayCap limits how many hours of each absence count.
 *
 * Gate 2 is not in the playtest build yet, so this pretends it is a $5,000
 * purchase that opens after 50 green passengers have flown (from the upgrade
 * list on the plan). Buying it changes nothing in the game; it only marks the
 * moment a player could afford it.
 */
import { balance, baseStats } from '../src/data/balance.ts';
import { upgrades } from '../src/data/upgrades.ts';
import { advance } from '../src/game/simulation.ts';
import { buy, canBuy, setLevel } from '../src/game/shop.ts';
import { newGame, type GameState } from '../src/game/state.ts';

const args = process.argv.slice(2);
const opt = (name: string, dflt?: string) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? dflt : args[i + 1];
};
const days = Number(opt('days', '1'));
const seed = Number(opt('seed', '1'));
const player = opt('player', 'curious') as 'curious' | 'planner';
const awayCapHours = Number(opt('awayCap', '0'));
const valueAt = (opt('valueAt', '') ?? '').split(',').filter(Boolean).map(Number); // minutes
const quiet = args.includes('--quiet');

/* ---------- number overrides ---------- */
args.forEach((a, i) => {
  if (a !== '--set') return;
  const [path, raw] = args[i + 1].split('=');
  const value = Number(raw);
  const parts = path.split('.');
  let target: any;
  if (parts[0] === 'balance') { target = balance; parts.shift(); }
  else if (parts[0] === 'base') { target = baseStats; parts.shift(); }
  else { target = upgrades.find((u) => u.id === parts[0]); parts.shift(); }
  if (!target) throw new Error('unknown target ' + path);
  for (let k = 0; k < parts.length - 1; k++) target = target[parts[k]];
  if (parts[parts.length - 1] === 'requires') target.requires = raw ? JSON.parse(raw) : undefined;
  else target[parts[parts.length - 1]] = value;
});

/* ---------- the player's day ---------- */
// Day 1 starts at 6 PM: one hour of play, then quick check-ins at 9 PM and 10:30 PM.
// Every day after: check-ins at 7:30 AM, 12:15 PM, 6 PM and 10:30 PM (the Miles plan's sample day).
// Each check-in is 10 minutes of watching and buying.
interface Session { start: number; end: number } // game minutes from the start
function sessions(totalDays: number): Session[] {
  const out: Session[] = [{ start: 0, end: 60 }, { start: 180, end: 190 }, { start: 270, end: 280 }];
  const dayStart = (d: number) => d * 1440 - 18 * 60; // minute of midnight on day d (d=1 is the next morning)
  for (let d = 1; d < totalDays + 1; d++) {
    for (const t of [7.5, 12.25, 18, 22.5]) {
      const start = dayStart(d) + t * 60;
      if (start < totalDays * 1440) out.push({ start, end: start + 10 });
    }
  }
  return out;
}

/* ---------- bookkeeping ---------- */
const GATE2 = { cost: 5000, greens: 50 };
const state: GameState = newGame(seed);
let gate2At: number | null = null;
let greensFlown = 0;
const greenSeen = new Set<number>();
const firstBought: Record<string, number> = {};
const levelAt: Record<string, number[]> = {}; // minute each level was bought
const buyMinutes: number[] = [];
const flightMilestones: Record<number, number> = {};
const FLIGHT_MARKS = [1, 10, 100, 500, 1000, 2500, 5000, 10000, 25000];

interface Window { name: string; from: number; to: number }
const windows: Window[] = [
  { name: 'hour 1', from: 0, to: 60 },
  { name: 'rest of day 1', from: 60, to: 1440 },
  { name: 'days 2-7', from: 1440, to: 7 * 1440 },
  { name: 'week 2', from: 7 * 1440, to: 14 * 1440 },
  { name: 'weeks 3-4', from: 14 * 1440, to: 30 * 1440 },
].filter((w) => w.from < days * 1440);
type Sample = { n: number; sum: Record<string, number>; max: Record<string, number> };
const crowd: Record<string, Sample> = {};
const money: Record<string, { landing: number; bags: number; waiting: number; minutes: number; flights: number; miles: number; sp: number }> = {};
const hourly: { minute: number; cash: number; earned: number; flights: number; levels: number }[] = [];

function windowOf(minute: number) {
  return windows.find((w) => minute >= w.from && minute < w.to)?.name;
}

function sampleCrowd(minute: number) {
  const w = windowOf(minute);
  if (!w) return;
  const c: Record<string, number> = {
    checkinLine: state.checkinQueue.length,
    securityLine: state.securityQueue.length + state.fastQueue.length,
    waiting: 0,
    zoneBoxes: 0,
    gateLine: state.gateLine.length,
    heldAtKiosk: 0,
    heldAtScanner: 0,
  };
  for (const p of state.passengers) {
    if (p.stage === 'waiting') c.waiting++;
    else if (p.stage === 'zoneBox') c.zoneBoxes++;
    else if (p.stage === 'checkin' && p.timer <= 0) c.heldAtKiosk++;
    else if (p.stage === 'scanning' && p.timer <= 0) c.heldAtScanner++;
    if (p.tier === 1 && p.stage === 'seated' && !greenSeen.has(p.id)) { greenSeen.add(p.id); greensFlown++; }
  }
  const smp = (crowd[w] ??= { n: 0, sum: {}, max: {} });
  smp.n++;
  for (const [k, v] of Object.entries(c)) {
    smp.sum[k] = (smp.sum[k] ?? 0) + v;
    smp.max[k] = Math.max(smp.max[k] ?? 0, v);
  }
}

function owned() { return Object.values(state.levels).reduce((a, b) => a + b, 0); }

/* ---------- the pretend player ---------- */
const KEY = new Set(['planeRows', 'zone2', 'zones', 'fastLane', 'checkinBooth', 'backToFront']);
function shop(minute: number) {
  for (let guard = 0; guard < 50; guard++) {
    // Gate 2 (pretend): once 50 greens have flown, both players save for it.
    const gate2Open = gate2At === null && greensFlown >= GATE2.greens;
    if (gate2Open && state.cash >= GATE2.cost) {
      state.cash -= GATE2.cost; gate2At = minute; continue;
    }
    const options = upgrades
      .map((u) => ({ u, check: canBuy(state, u.id), level: state.levels[u.id] ?? 0 }))
      .filter((x) => x.check.reason !== 'maxed' && x.check.reason !== 'locked' && x.check.reason !== 'unknown');
    if (!options.length) return;
    const weight = (x: (typeof options)[number]) => (x.level === 0 ? x.check.cost / 2 : x.check.cost);
    options.sort((a, b) => weight(a) - weight(b));
    let target = options[0];
    if (player === 'planner') {
      const key = options.filter((x) => KEY.has(x.u.id)).sort((a, b) => a.check.cost - b.check.cost)[0];
      // Save for the next big unlock when it's within reach (about 20 minutes of income).
      if (key && key.check.cost <= Math.max(400, incomePerMinute() * 20)) target = key;
    } else {
      // Curious: save for something new that's almost affordable rather than another cheap level.
      const fresh = options.filter((x) => x.level === 0 && x.check.cost <= target.check.cost * 2);
      if (fresh.length && target.level > 0) target = fresh[0];
    }
    // Saving for Gate 2: only buy things that cost under 5% of the gap.
    if (gate2Open && target.check.cost > (GATE2.cost - state.cash) * 0.05) return;
    if (state.cash < target.check.cost) return;
    buy(state, target.u.id);
    const id = target.u.id;
    if (target.level === 0) firstBought[id] = minute;
    (levelAt[id] ??= []).push(minute);
    buyMinutes.push(minute);
  }
}

let lastEarned = 0; const recent: number[] = [];
function earnedTotal() { const s = state.stats; return s.earnedLanding + s.earnedBags + s.earnedWaiting; }
function incomePerMinute() { return recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0; }

/* ---------- worth of each upgrade ---------- */
function clone(s: GameState): GameState { return structuredClone(s); }
function runFor(s: GameState, minutes: number, watching: boolean) {
  const start = s.stats.earnedLanding + s.stats.earnedBags + s.stats.earnedWaiting;
  for (let i = 0; i < minutes * 60; i++) advance(s, 1, { watching });
  return (s.stats.earnedLanding + s.stats.earnedBags + s.stats.earnedWaiting - start) / minutes;
}
function upgradeValues() {
  const base = [0, 1].map((k) => { const c = clone(state); c.rng = (c.rng + 7919 * k) >>> 0; return runFor(c, 40, true); });
  const baseRate = (base[0] + base[1]) / 2;
  const rows: any[] = [];
  for (const u of upgrades) {
    const level = state.levels[u.id] ?? 0;
    if (level >= u.maxLevel) continue;
    const cost = canBuy(state, u.id).cost;
    const rates = [0, 1].map((k) => {
      const c = clone(state); c.rng = (c.rng + 7919 * k) >>> 0;
      setLevel(c, u.id, level + 1);
      return runFor(c, 40, true);
    });
    const gain = (rates[0] + rates[1]) / 2 - baseRate;
    rows.push({ id: u.id, level, cost, locked: canBuy(state, u.id).reason === 'locked', gainPerMin: +gain.toFixed(2), gainPct: +((gain / baseRate) * 100).toFixed(1), paybackMin: gain > 0.05 ? Math.round(cost / gain) : null });
  }
  return { baseRate: +baseRate.toFixed(2), rows };
}
const values: Record<string, any> = {};
const snap: Record<string, any> = {};

/* ---------- run ---------- */
const plan = sessions(days);
const total = days * 1440;
const t0 = Date.now();
let sIdx = 0;
let minute = 0;
while (minute < total) {
  const sess = plan[sIdx];
  const watching = !!sess && minute >= sess.start && minute < sess.end;
  if (!watching && sess && minute >= sess.end) { sIdx++; continue; }
  // Away: skip ahead to the next session (counting only awayCap hours if set).
  const nextStop = Math.min(sess ? (watching ? sess.end : sess.start) : total, total);
  const mins = Math.max(1, Math.ceil(nextStop - minute));
  const capMins = !watching && awayCapHours > 0 ? Math.min(mins, awayCapHours * 60) : mins;
  for (let m = 0; m < mins; m++) {
    const simulate = watching || m < capMins;
    if (simulate) {
      for (let s = 0; s < 60; s++) {
        advance(state, 1, { watching });
        if (watching) shop(minute + (s + 1) / 60);
        if (s % 5 === 0) sampleCrowd(minute);
      }
    }
    // money by window
    const w = windowOf(minute);
    const e = earnedTotal();
    recent.push(e - lastEarned); if (recent.length > 10) recent.shift();
    lastEarned = e;
    if (w) {
      const mm = (money[w] ??= { landing: 0, bags: 0, waiting: 0, minutes: 0, flights: 0, miles: 0, sp: 0 });
      mm.minutes++;
    }
    for (const mark of FLIGHT_MARKS) if (flightMilestones[mark] === undefined && state.flightsLanded >= mark) flightMilestones[mark] = minute + 1;
    minute++;
    if (minute % 60 === 0) hourly.push({ minute, cash: Math.round(state.cash), earned: Math.round(earnedTotal()), flights: state.flightsLanded, levels: owned() });
    for (const at of valueAt) if (minute === at) values[String(at)] = upgradeValues();
    // per-window money snapshot at window ends
    for (const win of windows) if (minute === win.to || (minute === total && win.to > total)) snap[win.name] = { ...state.stats, flights: state.flightsLanded, miles: state.miles, sp: state.skillPoints } as any;
  }
}

/* ---------- report ---------- */
let prev = { earnedLanding: 0, earnedBags: 0, earnedWaiting: 0, flights: 0, miles: 0, sp: 0 };
const income: any[] = [];
for (const w of windows) {
  const s = snap[w.name]; if (!s) continue;
  const mins = Math.min(w.to, total) - w.from;
  income.push({
    window: w.name,
    perMin: { landing: +((s.earnedLanding - prev.earnedLanding) / mins).toFixed(1), bags: +((s.earnedBags - prev.earnedBags) / mins).toFixed(1), waiting: +((s.earnedWaiting - prev.earnedWaiting) / mins).toFixed(1) },
    flightsPerHour: +(((s.flights - prev.flights) / mins) * 60).toFixed(1),
    milesPerDay: +(((s.miles - prev.miles) / mins) * 1440).toFixed(0),
    skillPointsPerDay: +(((s.sp - prev.sp) / mins) * 1440).toFixed(1),
  });
  prev = s;
}
const crowdOut: any = {};
for (const [w, smp] of Object.entries(crowd)) {
  crowdOut[w] = Object.fromEntries(Object.keys(smp.sum).map((k) => [k, { avg: +(smp.sum[k] / smp.n).toFixed(1), max: smp.max[k] }]));
}
const report = {
  settings: { days, seed, player, awayCapHours, overrides: args.filter((_, i) => args[i - 1] === '--set') },
  runSeconds: (Date.now() - t0) / 1000,
  buysInFirstHour: buyMinutes.filter((m) => m < 60).length,
  buysByDay: Array.from({ length: days }, (_, d) => buyMinutes.filter((m) => m >= d * 1440 && m < (d + 1) * 1440).length),
  firstBought,
  levelMinutes: Object.fromEntries(Object.entries(levelAt).map(([k, v]) => [k, v.slice(0, 8).map((x) => +x.toFixed(1))])),
  flightMilestones,
  gate2: { minute: gate2At, greensFlown },
  income,
  crowd: crowdOut,
  end: { cash: Math.round(state.cash), flights: state.flightsLanded, miles: state.miles, skillPoints: state.skillPoints, levels: state.levels, earned: Math.round(earnedTotal()) },
  hourly,
  values,
};
if (!quiet) console.log(JSON.stringify(report, null, 1));
else console.log(JSON.stringify({ buysInFirstHour: report.buysInFirstHour, firstBought, gate2: report.gate2, end: report.end }, null, 1));
