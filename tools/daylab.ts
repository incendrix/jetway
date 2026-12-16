/**
 * DAY LAB: the flow tunes over the first hour and the first day.
 *
 * The flow lab (flowlab.ts) looks closely at the opening and the first jam.
 * This one plays much longer, with a stand-in player who buys what fixes
 * the jam in front of them, and asks the next questions:
 *
 *   - Where is the jam, minute by minute? (kiosk, security, gate, short plane)
 *   - Does it hand off from one area to the next as upgrades land?
 *   - Does anything ever go backwards? (a 10-minute stretch that boards
 *     clearly fewer people than an earlier stretch did)
 *
 * Two upgrade layouts can be tried:
 *   now     the game's own unlock rules (src/data/upgrades.ts)
 *   zones4  a stand-in for the 4-zone pilot from the upgrade work (Dec 16):
 *           Arrive, Terminal, Board and Fly, each opened a tier at a time
 *           with a tier key. It only changes which upgrades are open and
 *           how many levels; the upgrades themselves are the game's.
 *
 *   node tools/daylab.ts --tune security --minutes 60 --seeds 8
 *   node tools/daylab.ts --tune kiosk --minutes 1440 --layout zones4
 *   node tools/daylab.ts --buyer curious      the old stand-in (no jam sense)
 *   node tools/daylab.ts --json               summary as JSON
 */
import { getTune, registerTune, type FlowTune } from '../src/data/tunes.ts';
import { upgrades, upgradeById } from '../src/data/upgrades.ts';
import { SPACING } from '../src/game/lines.ts';
import { buy, canBuy } from '../src/game/shop.ts';
import { advance, seatsFor } from '../src/game/simulation.ts';
import { newGame, type GameState } from '../src/game/state.ts';
import { computeStats, upgradeCost } from '../src/game/stats.ts';
import { autoBuy } from './autobuy.ts';

/* ------------------------------------------------------------------ */
/* Where the jam is                                                    */
/* ------------------------------------------------------------------ */

/** The place people pile up. 'gate' means the waiting area is full: the plane's seats are the limit. */
export type Jam = 'calm' | 'kiosk' | 'security' | 'gate' | 'short';
export const JAMS: Jam[] = ['calm', 'kiosk', 'security', 'gate', 'short'];

/** What helps with each jam, best first. 'calm' and 'short' want more people. */
const FIXES: Record<Jam, string[]> = {
  kiosk: ['checkinBooth', 'boardingPass'],
  security: ['scanner2', 'scanner', 'fastLane', 'fastPass', 'securityLine'],
  gate: ['planeRows', 'stowSpeed', 'walkSpeed', 'zone2', 'zones', 'backToFront', 'waitingRoom'],
  short: ['arrivals'],
  calm: ['arrivals'],
};

/* ------------------------------------------------------------------ */
/* The 4-zone layout (a stand-in for the Dec 16 upgrade pilot B)       */
/* ------------------------------------------------------------------ */

type Zone = 'Arrive' | 'Terminal' | 'Board' | 'Fly';

/**
 * Which zone each game upgrade sits in, and the zone tier that shows it.
 * Taken from the pilot's own list where the game has the same upgrade
 * (kiosks at tier 3, security lines at 3, fast pass 4, line room 5,
 * boarding zones 2, seats 5); the rest go where they fit best.
 */
const ZONE4: Record<string, { zone: Zone; show: number }> = {
  arrivals: { zone: 'Arrive', show: 1 },
  bagFee: { zone: 'Arrive', show: 1 },
  boardingPass: { zone: 'Arrive', show: 2 },
  checkinBooth: { zone: 'Arrive', show: 3 },
  scanner: { zone: 'Terminal', show: 1 },
  waitingRoom: { zone: 'Terminal', show: 1 },
  foodStall: { zone: 'Terminal', show: 1 },
  fastLane: { zone: 'Terminal', show: 3 },
  fastPass: { zone: 'Terminal', show: 4 },
  scanner2: { zone: 'Terminal', show: 3 },
  securityLine: { zone: 'Terminal', show: 5 },
  walkSpeed: { zone: 'Board', show: 1 },
  stowSpeed: { zone: 'Board', show: 1 },
  zone2: { zone: 'Board', show: 2 },
  zones: { zone: 'Board', show: 3 },
  backToFront: { zone: 'Board', show: 4 },
  planeRows: { zone: 'Board', show: 5 },
  onTime: { zone: 'Fly', show: 2 },
  tier: { zone: 'Fly', show: 3 },
};

/** Tier key prices from the pilot (version B), tiers 2 to 5. */
const KEY_PRICES: Record<Zone, number[]> = {
  Arrive: [108, 119, 369, 58074],
  Terminal: [111, 230, 878, 57904],
  Board: [92, 215, 353, 54758],
  Fly: [155, 226, 524, 60623],
};
const LEVELS_PER_TIER = 10;

export interface Layout {
  name: 'now' | 'zones4';
  /** zones4 only: move an upgrade to another tier, e.g. planeRows to 2. */
  showOverride?: Record<string, number>;
}

interface Shop {
  /** Ids open to buy now with their cost, cash aside. */
  options(state: GameState): { id: string; cost: number; isNew: boolean; isKey?: boolean }[];
  buy(state: GameState, id: string): boolean;
}

function nowShop(): Shop {
  return {
    options(state) {
      const out: { id: string; cost: number; isNew: boolean }[] = [];
      for (const u of upgrades) {
        const c = canBuy(state, u.id);
        if (c.ok || c.reason === 'cash') out.push({ id: u.id, cost: c.cost, isNew: (state.levels[u.id] ?? 0) === 0 });
      }
      return out;
    },
    buy: (state, id) => buy(state, id),
  };
}

function zoneShop(layout: Layout): Shop {
  const tiers: Record<Zone, number> = { Arrive: 1, Terminal: 1, Board: 1, Fly: 1 };
  const show = (id: string) => layout.showOverride?.[id] ?? ZONE4[id]?.show ?? 99;
  // Physical limits stay: a third zone needs a long plane, back-to-front needs zones.
  const physical: Record<string, [string, number][]> = {
    zones: [['zone2', 1], ['planeRows', 4]],
    backToFront: [['zones', 1]],
    fastPass: [['fastLane', 1]],
  };
  const cap = (id: string) => {
    const def = upgradeById(id)!;
    const z = ZONE4[id].zone;
    if (def.maxLevel <= 4) return def.maxLevel; // one-off unlocks and short tracks aren't capped by tier
    return Math.min(def.maxLevel, LEVELS_PER_TIER * (tiers[z] - show(id) + 1));
  };
  return {
    options(state) {
      const out: { id: string; cost: number; isNew: boolean; isKey?: boolean }[] = [];
      for (const u of upgrades) {
        const zz = ZONE4[u.id];
        if (!zz || tiers[zz.zone] < show(u.id)) continue;
        if ((physical[u.id] ?? []).some(([id, lv]) => (state.levels[id] ?? 0) < lv)) continue;
        const level = state.levels[u.id] ?? 0;
        if (level >= cap(u.id)) continue;
        out.push({ id: u.id, cost: upgradeCost(u, level), isNew: level === 0 });
      }
      for (const z of Object.keys(tiers) as Zone[]) {
        const price = KEY_PRICES[z][tiers[z] - 1];
        if (price !== undefined) out.push({ id: `key:${z}`, cost: price, isNew: true, isKey: true });
      }
      return out;
    },
    buy(state, id) {
      const opt = this.options(state).find((o) => o.id === id);
      if (!opt || state.cash < opt.cost) return false;
      state.cash -= opt.cost;
      if (opt.isKey) tiers[id.slice(4) as Zone]++;
      else state.levels[id] = (state.levels[id] ?? 0) + 1;
      return true;
    },
  };
}

/** Which zone a tier key or upgrade belongs to, for the jam-aware buyer. */
function zoneOfId(id: string): Zone | undefined {
  return id.startsWith('key:') ? (id.slice(4) as Zone) : ZONE4[id]?.zone;
}

/* ------------------------------------------------------------------ */
/* The jam-aware stand-in player                                       */
/* ------------------------------------------------------------------ */

/**
 * Buys like a player who looks at the airport: if something is jammed,
 * buy what fixes it when it's within reach, else save a little for it;
 * with no fix in reach, buy the cheapest thing (new things count as half
 * price). A tier key counts as a fix when it opens or uncaps a fix.
 */
function jamBuy(state: GameState, shop: Shop, jam: Jam, layout: Layout): string | undefined {
  const opts = shop.options(state);
  if (!opts.length) return undefined;
  const fixes = FIXES[jam];
  const fixZones = new Set(fixes.map((f) => ZONE4[f]?.zone));
  const isFix = (o: { id: string; isKey?: boolean }) =>
    fixes.includes(o.id) || (layout.name === 'zones4' && o.isKey && fixZones.has(zoneOfId(o.id)) && !opts.some((x) => !x.isKey && fixes.includes(x.id)));
  const weight = (o: { cost: number; isNew: boolean }) => (o.isNew ? o.cost / 2 : o.cost);
  const sorted = [...opts].sort((a, b) => weight(a) - weight(b));
  const cheapest = sorted[0];
  const fix = opts.filter(isFix).sort((a, b) => fixes.indexOf(a.id) - fixes.indexOf(b.id) || a.cost - b.cost);
  // The best fix that isn't wildly dearer than the cheapest thing on offer.
  const target = fix.find((o) => o.cost <= Math.max(4 * cheapest.cost, 60));
  if (target) {
    if (state.cash >= target.cost) return shop.buy(state, target.id) ? target.id : undefined;
    return undefined; // save up for it
  }
  const pick = sorted.find((o) => state.cash >= o.cost);
  if (!pick || pick !== cheapest) return undefined; // save for the cheapest
  return shop.buy(state, pick.id) ? pick.id : undefined;
}

/* ------------------------------------------------------------------ */
/* One run                                                             */
/* ------------------------------------------------------------------ */

export interface DayRun {
  /** Jam for each minute. */
  jams: Jam[];
  /** People boarded in each minute, and money earned. */
  boarded: number[];
  earned: number[];
  /** Minute of each purchase, and what. */
  buys: { minute: number; id: string }[];
  /** Phases: the jam after smoothing, with start minute and upgrades owned then. */
  phases: { jam: Jam; from: number; to: number; upgrades: number }[];
  /** Stretches that boarded 10%+ fewer people than the best earlier one (10 minutes in hour 1, then hours). */
  stepsBack: { minute: number; drop: number; after: string }[];
  minutesBySeat: { seats: number; minute: number }[];
}

export function dayRun(tuneId: string, seed: number, minutes: number, buyer: 'jam' | 'curious', layout: Layout): DayRun {
  const state: GameState = newGame(seed);
  state.tune = tuneId;
  state.flow = getTune(tuneId).flow;
  const shop = layout.name === 'zones4' ? zoneShop(layout) : nowShop();
  const out: DayRun = { jams: [], boarded: [], earned: [], buys: [], phases: [], stepsBack: [], minutesBySeat: [] };
  let lastFlights = 0, lastServed = 0, lastSeats = 4;
  let spent = 0, lastTotal = 0;
  const m = { kiosk: 0, security: 0, full: 0, seats: 0, people: 0, n: 0 };
  let recent: Jam = 'calm';

  for (let t = 1; t <= minutes * 60; t++) {
    const seatsBefore = seatsFor(computeStats(state));
    advance(state, 1);
    const s = computeStats(state);
    let waiting = 0;
    for (const p of state.passengers) if (p.stage === 'waiting') waiting++;
    const byId = new Map(state.passengers.map((p) => [p.id, p] as const));
    const standing = (ids: number[]) => ids.filter((id, i) => (byId.get(id)?.lineDist ?? Infinity) <= i * SPACING + 0.5).length;
    const checkin = standing(state.checkinQueue);
    const security = standing(state.securityQueue) + standing(state.fastQueue);
    if (checkin >= 3) m.kiosk++;
    if (security >= 6) m.security++;
    if (waiting >= s.waitingRoom) m.full++;
    m.n++;
    if (state.flightsLanded > lastFlights) {
      m.seats += (state.flightsLanded - lastFlights) * seatsBefore;
      m.people += state.passengersServed - lastServed;
      lastFlights = state.flightsLanded;
      lastServed = state.passengersServed;
    }
    // The jam over the last 20 seconds or so, for the buyer to react to.
    if (t % 20 === 0) {
      recent = waiting >= s.waitingRoom ? 'gate' : security >= 6 ? 'security' : checkin >= 3 ? 'kiosk' : 'calm';
    }
    if (t % 60 === 0) {
      const fill = m.seats ? m.people / m.seats : 1;
      const jam: Jam =
        m.full >= 30 ? 'gate' : m.security >= 30 ? 'security' : m.kiosk >= 30 ? 'kiosk' : fill < 0.95 ? 'short' : 'calm';
      out.jams.push(jam);
      out.boarded.push(m.people);
      const total = state.cash + spent;
      out.earned.push(total - lastTotal);
      lastTotal = total;
      Object.assign(m, { kiosk: 0, security: 0, full: 0, seats: 0, people: 0, n: 0 });
      if (recent === 'calm' && fill < 0.95) recent = 'short';
      const seats = seatsFor(s);
      if (seats !== lastSeats) {
        out.minutesBySeat.push({ seats, minute: t / 60 });
        lastSeats = seats;
      }
    }
    const cashBefore = state.cash;
    const id = buyer === 'jam' ? jamBuy(state, shop, recent, layout) : layout.name === 'now' ? autoBuy(state) : curiousZone(state, shop);
    if (id) {
      spent += cashBefore - state.cash;
      out.buys.push({ minute: t / 60, id });
    }
  }
  out.phases = phasesOf(out.jams, out.buys);
  out.stepsBack = stepsBackOf(out.boarded, out.buys);
  return out;
}

/** The old stand-in, on the 4-zone shop: cheapest first, new things half price. */
function curiousZone(state: GameState, shop: Shop): string | undefined {
  const opts = shop.options(state).sort((a, b) => (a.isNew ? a.cost / 2 : a.cost) - (b.isNew ? b.cost / 2 : b.cost));
  const pick = opts[0];
  if (!pick || state.cash < pick.cost) return undefined;
  return shop.buy(state, pick.id) ? pick.id : undefined;
}

/** Smooth the minute-by-minute jams (most common in a 5-minute window), then merge runs. */
function phasesOf(jams: Jam[], buys: { minute: number }[]): DayRun['phases'] {
  const smooth = jams.map((_, i) => {
    const w = jams.slice(Math.max(0, i - 2), i + 3);
    const count = new Map<Jam, number>();
    for (const j of w) count.set(j, (count.get(j) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1] || JAMS.indexOf(b[0]) - JAMS.indexOf(a[0]))[0][0];
  });
  const phases: DayRun['phases'] = [];
  smooth.forEach((j, i) => {
    const last = phases[phases.length - 1];
    if (last && last.jam === j) last.to = i + 1;
    else phases.push({ jam: j, from: i, to: i + 1, upgrades: buys.filter((b) => b.minute <= i).length });
  });
  // Fold short blips (under 3 minutes) into the phase before them.
  const merged: DayRun['phases'] = [];
  for (const p of phases) {
    const last = merged[merged.length - 1];
    if (last && p.to - p.from < 3) last.to = p.to;
    else if (last && last.jam === p.jam) last.to = p.to;
    else merged.push({ ...p });
  }
  return merged;
}

/**
 * Stretches boarding 10%+ fewer people than the best earlier stretch, and
 * the buy just before. Stretches are 10 minutes in the first hour, then an
 * hour (shorter stretches later on are mostly the dice, not the upgrades).
 */
function stepsBackOf(boarded: number[], buys: { minute: number; id: string }[]): DayRun['stepsBack'] {
  const out: DayRun['stepsBack'] = [];
  const windows: [number, number][] = [];
  for (let i = 10; i + 10 <= Math.min(60, boarded.length); i += 10) windows.push([i, 10]);
  for (let i = 60; i + 60 <= boarded.length; i += 60) windows.push([i, 60]);
  let best = 0;
  let bestLen = 10;
  for (const [i, w] of windows) {
    if (w !== bestLen) {
      // Switching from 10-minute to hour stretches: start the hour comparison afresh.
      best = 0;
      bestLen = w;
    }
    const rate = boarded.slice(i, i + w).reduce((a, b) => a + b, 0) / w;
    if (best > 0 && rate < 0.9 * best) {
      const before = buys.filter((b) => b.minute <= i + w).slice(-1)[0];
      out.push({ minute: i, drop: 1 - rate / best, after: before?.id ?? '-' });
    }
    best = Math.max(best, rate);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Many runs                                                           */
/* ------------------------------------------------------------------ */

export interface DaySummary {
  tune: string;
  label: string;
  layout: string;
  buyer: string;
  seeds: number;
  minutes: number;
  /** Share of minutes in each jam, per hour of play (hour 1 first). */
  byHour: Record<Jam, number>[];
  /** Share of all minutes in each jam over the first hour, minute by minute. */
  firstHour: Record<Jam, number>[];
  /** The most common order of phases in the first hour, and how many runs had it. */
  order: string;
  orderShare: number;
  /** Median minute each jam first shows as a phase. */
  firstPhase: Partial<Record<Jam, number>>;
  /** Steps back per run (median and worst), and the worst drop seen. */
  stepsBack: number;
  stepsBackWorst: number;
  worstDrop: number;
  stepBackAfter: Record<string, number>;
  /** People boarded per minute, median run, by hour. */
  boardedPerMinute: number[];
  earnedPerMinute: number[];
  upgradesByHour: number[];
  seatsByMinute: { seats: number; minute: number }[];
}

function median(xs: number[]): number {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return Infinity;
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
}

export function dayLab(tune: FlowTune, seeds: number, minutes: number, buyer: 'jam' | 'curious', layout: Layout, firstSeed = 1): DaySummary {
  registerTune(tune);
  const runs = Array.from({ length: seeds }, (_, k) => dayRun(tune.id, firstSeed + k, minutes, buyer, layout));
  const hours = Math.ceil(minutes / 60);
  const shareOf = (js: Jam[]) => Object.fromEntries(JAMS.map((j) => [j, js.filter((x) => x === j).length / Math.max(1, js.length)])) as Record<Jam, number>;
  const byHour = Array.from({ length: hours }, (_, h) => shareOf(runs.flatMap((r) => r.jams.slice(h * 60, h * 60 + 60))));
  const firstHour = Array.from({ length: Math.min(60, minutes) }, (_, i) => shareOf(runs.map((r) => r.jams[i])));
  const orders = runs.map((r) => r.phases.filter((p) => p.from < 60).map((p) => p.jam).filter((j, i, a) => j !== a[i - 1]).join(' > '));
  const counts = new Map<string, number>();
  for (const o of orders) counts.set(o, (counts.get(o) ?? 0) + 1);
  const [order, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const firstPhase: Partial<Record<Jam, number>> = {};
  for (const j of JAMS) if (j !== 'calm') firstPhase[j] = median(runs.map((r) => r.phases.find((p) => p.jam === j)?.from ?? Infinity));
  const after: Record<string, number> = {};
  for (const r of runs) for (const sb of r.stepsBack) after[sb.after] = (after[sb.after] ?? 0) + 1;
  const perHour = (f: (r: DayRun) => number[]) =>
    Array.from({ length: hours }, (_, h) => median(runs.map((r) => f(r).slice(h * 60, h * 60 + 60).reduce((a, b) => a + b, 0) / 60)));
  return {
    tune: tune.id,
    label: tune.label,
    layout: layout.name + (layout.showOverride ? '+' + Object.entries(layout.showOverride).map(([k, v]) => `${k}@${v}`).join(',') : ''),
    buyer,
    seeds,
    minutes,
    byHour,
    firstHour,
    order,
    orderShare: n / seeds,
    firstPhase,
    stepsBack: median(runs.map((r) => r.stepsBack.length)),
    stepsBackWorst: Math.max(...runs.map((r) => r.stepsBack.length)),
    worstDrop: Math.max(0, ...runs.flatMap((r) => r.stepsBack.map((s) => s.drop))),
    stepBackAfter: after,
    boardedPerMinute: perHour((r) => r.boarded),
    earnedPerMinute: perHour((r) => r.earned),
    upgradesByHour: Array.from({ length: hours }, (_, h) => median(runs.map((r) => r.buys.filter((b) => b.minute <= (h + 1) * 60).length))),
    seatsByMinute: runs[0].minutesBySeat,
  };
}

/**
 * A lab-only experiment (not in the game yet): a second main scanner, the
 * "big step" fix that security lacks. Modelled as the scanner taking half
 * as long, which is what two scanners side by side would do.
 */
export function addExtraScanner(): void {
  if (upgradeById('scanner2')) return;
  upgrades.push({
    id: 'scanner2',
    area: 'security',
    name: 'Second scanner (lab only)',
    description: 'Opens a second main scanner.',
    maxLevel: 1,
    cost: { base: 700, growth: 4 },
    effects: [{ stat: 'scanSeconds', op: 'mul', amount: 0.5 }],
    unit: 'count',
    requires: [{ id: 'scanner', level: 5 }],
  });
}

/* ------------------------------------------------------------------ */
/* Command line                                                        */
/* ------------------------------------------------------------------ */

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const arg = (name: string, fallback: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : fallback;
  };
  const tune = { ...getTune(arg('tune', 'security')) };
  const set = arg('set', '');
  if (set) {
    tune.id = `${tune.id}*`;
    tune.opening = { ...tune.opening };
    for (const kv of set.split(',')) {
      const [k, v] = kv.split('=');
      if (k === 'flow') (tune as unknown as Record<string, unknown>).flow = v;
      else if (k.startsWith('opening.')) (tune.opening as unknown as Record<string, number>)[k.slice(8)] = Number(v);
      else (tune as unknown as Record<string, number>)[k] = Number(v);
    }
  }
  if (process.argv.includes('--extra-scanner')) addExtraScanner();
  const showOverride = arg('show', '')
    ? Object.fromEntries(arg('show', '').split(',').map((kv) => [kv.split('=')[0], Number(kv.split('=')[1])]))
    : undefined;
  const layout: Layout = { name: arg('layout', 'now') as Layout['name'], showOverride };
  const sum = dayLab(tune, Number(arg('seeds', '8')), Number(arg('minutes', '60')), arg('buyer', 'jam') as 'jam' | 'curious', layout, Number(arg('first-seed', '1')));
  if (process.argv.includes('--json')) console.log(JSON.stringify(sum));
  else printDay(sum);
}

export function printDay(s: DaySummary): void {
  const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
  console.log(`${s.label} (${s.tune}), layout ${s.layout}, buyer ${s.buyer}, ${s.seeds} runs of ${s.minutes} min`);
  console.log(`  first hour order: ${s.order}  (${pct(s.orderShare)} of runs)`);
  console.log(`  first phase (median minute): ${Object.entries(s.firstPhase).map(([k, v]) => `${k} ${Number.isFinite(v) ? v : '-'}`).join(', ')}`);
  console.log(`  steps back per run: median ${s.stepsBack}, worst ${s.stepsBackWorst}, worst drop ${pct(s.worstDrop)}  after: ${JSON.stringify(s.stepBackAfter)}`);
  console.log('  hour  calm kiosk secur  gate short  board/min  $/min  upgrades');
  s.byHour.forEach((h, i) => {
    if (s.byHour.length > 8 && i > 3 && i % 4 !== 3) return;
    console.log(`  ${String(i + 1).padStart(4)}  ${JAMS.map((j) => pct(h[j])).join('  ')}  ${s.boardedPerMinute[i].toFixed(2).padStart(8)}  ${s.earnedPerMinute[i].toFixed(1).padStart(6)}  ${String(s.upgradesByHour[i]).padStart(7)}`);
  });
  console.log(`  seats: ${s.seatsByMinute.map((x) => `${x.seats} at ${Math.round(x.minute)}m`).join(', ')}`);
}
