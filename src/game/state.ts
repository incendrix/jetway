/**
 * GAME STATE
 *
 * The "state" is everything the game needs to remember: cash, upgrade
 * levels, where every passenger is, which seats are full. It is plain data
 * with no drawing code, so it can be saved, loaded and run in the headless
 * simulator without any graphics.
 *
 * A passenger's trip, one stage at a time:
 *
 *   toCheckin ─▶ checkinQueue ─▶ checkin ─┐        (boarding-pass holders skip
 *        └──────────── (boarding pass) ───┴▶ toSecurity    the line and kiosk)
 *   toSecurity ─▶ securityQueue ─▶ scanning ─┐
 *        └── (fast pass + fast lane) ─▶ fastQueue ─▶ scanning (fast scanner)
 *   scanning ─(room in the waiting area)▶ toWaiting ─▶ waiting
 *   waiting ─(gets a seat on the next flight, longest waiting first)▶ toZone ─▶ zoneBox
 *   zoneBox ─(zone called, one at a time)▶ toGate ─▶ gateLine ─▶ gateScan ─▶ cabin ─▶ seated
 *
 * Nobody ever waits outside a room. If the waiting area is full, the
 * scanner holds the person it just scanned, so the security line backs up.
 * If the security line is full, the kiosk holds its person, so the check-in
 * line backs up. If that's full too, nobody new walks in.
 *
 * Lines are walked for real: everyone steps in at the back of the roped
 * snake and walks it to the front (see lines.ts). Only the person who has
 * reached the front is served.
 *
 * People walk in at a steady, slightly uneven pace, not in batches, and
 * how long each desk takes varies a little from person to person (see
 * FlowStyle), so lines come and go on their own.
 *
 * Inside the cabin a passenger walks, stows a bag, then sits and buckles.
 * While they do that they block the aisle, and nobody can pass them. That
 * is the jam.
 *
 * The plane has its own trip (see Plane below): it taxis in, its arriving
 * passengers walk off, the next flight boards, it pushes back, flies, and
 * comes back.
 */
import { balance, baseStats } from '../data/balance.ts';
import { rewards } from '../data/rewards.ts';
import { upgrades } from '../data/upgrades.ts';
import { newSeed } from './rng.ts';
import {
  newAwayState,
  newDailyState,
  newIncomeState,
  newMilestoneState,
  type AwayState,
  type DailyState,
  type IncomeState,
  type MilestoneState,
} from './rewardState.ts';
import { DEFAULT_TUNE, getTune } from '../data/tunes.ts';

export type Stage =
  | 'toCheckin'
  | 'checkinQueue'
  | 'checkin'
  | 'toSecurity'
  | 'securityQueue'
  | 'fastQueue'
  | 'scanning'
  | 'toWaiting'
  | 'waiting'
  | 'toZone'
  | 'zoneBox'
  | 'toGate'
  | 'gateLine'
  | 'gateScan'
  | 'cabin'
  | 'seated';

/** What a passenger in the cabin is doing right now. */
export type CabinPhase = 'walking' | 'stowing' | 'sitting';

export interface Passenger {
  id: number;
  /**
   * Which flight they're on. 0 until they get a seat: seats are handed out
   * in the waiting area, to whoever has waited longest (Cory's rule: first
   * come, first served).
   */
  flight: number;
  /** Seat number: row × 2 + side. Row 0 is nearest the door; side 0 is right of the aisle, 1 left. -1 until they get a seat. */
  seat: number;
  /** When they stepped into the waiting area (game seconds). Longest waiting gets the next seat. */
  since: number;
  /** In a line: how far they are from its front, in layout units, along the ropes (see lines.ts). */
  lineDist: number;
  /** 0 is grey, 1 is green. Set once when they walk in and never changes. */
  tier: number;
  /** Checked in online, so they skip the booths (and keep any bag). */
  boardingPass: boolean;
  /** A tag (a ring around the dot): they use the fast lane at security once it's open. */
  fastPass: boolean;
  /** Carrying a bag onto the plane, which they'll need to stow. */
  carryOn: boolean;
  /** Travelling as a pair: the partner's id, or 0. Only with the "pairs" flow style. */
  pair: number;
  /** The second of a pair being served together at a kiosk (drawn beside the first). */
  second: boolean;
  stage: Stage;
  /** Seconds left in the current timed stage (walking, being served, stowing...). */
  timer: number;
  /** How long the current timed stage lasts in total, so drawing can show progress. */
  duration: number;
  /** Which kiosk they're at while stage is 'checkin', or which scanner (0 main, 1 fast) while 'scanning'. */
  booth: number;
  /** Position along the jet bridge and aisle, in rows. Negative is the jet bridge, 0 is the plane door. */
  pos: number;
  cabinPhase: CabinPhase;
  /** Place in the gate line given by "back to front inside a zone". Lower goes first. */
  lineRank: number;
  /** A random number from 0 to 1 that sorts them into a zone when zones are mixed groups. */
  zoneKey: number;
}

/** Seats on the next flight. */
export interface Manifest {
  flight: number;
  /** Seats not yet handed out. */
  unsold: number[];
  /** Total seats on this flight. */
  size: number;
}

/**
 * The plane's trip, round and round:
 *
 *   taxiIn ─▶ unloading ─▶ boarding ─▶ closing ─▶ taxiOut ─▶ flying ─▶ taxiIn ...
 *
 * While it unloads, the next flight's passengers fill their zone boxes.
 * It pays when it comes back from the flight.
 */
export type PlanePhase = 'taxiIn' | 'unloading' | 'boarding' | 'closing' | 'taxiOut' | 'flying';

/** Someone getting off the plane at this airport. They only walk out to the exit. */
export interface Arrival {
  id: number;
  seat: number;
  tier: number;
  carryOn: boolean;
  /** seated ─▶ standing (getting a bag down) ─▶ aisle ─▶ exit (walking out of the gate room). */
  phase: 'seated' | 'standing' | 'aisle' | 'exit';
  /** Position in the aisle and jet bridge, in rows, like a boarding passenger's. */
  pos: number;
  timer: number;
  duration: number;
}

export interface Plane {
  phase: PlanePhase;
  /** The flight number boarding next or now. While flying, the one after the plane that just left. */
  flight: number;
  /** Seconds left in a timed phase (taxiing, closing, flying). */
  timer: number;
  /** Seconds that phase lasts, so drawing can show how far the taxi has got. */
  duration: number;
  /** Passengers getting off at this airport. */
  arrivals: Arrival[];
  /** What the flight in the air will pay when it comes back. */
  pendingPay: number;
  /** Passengers aboard the flight in the air. */
  pendingPassengers: number;
  /** How many zones have been called so far this boarding. */
  zonesCalled: number;
  /** Seconds until the gate agent lets the next person out of a zone box. */
  releaseTimer: number;
  /** Passenger id in each seat, or null while it's empty. */
  seats: (number | null)[];
  /** Game time when the plane was ready at the gate and the zone boxes started filling. */
  atGateSince: number;
  /** Game time when zone 1 was called, and when boarding should finish to be on time. */
  boardingStartedAt: number;
  scheduledDeparture: number;
  /** Set when the doors close: did this flight leave on time while you watched? */
  onTimeBonus: boolean;
}

/** Numbers kept for the stats line and the dev panel. */
export interface Stats {
  /** Seconds from boarding starting to the doors closing, for recent flights (newest last). */
  boardingTimes: number[];
  /** Passenger-seconds spent standing still in the aisle behind someone, for recent flights. */
  jamTimes: number[];
  /** Jam time building up for the flight boarding now. */
  jamThisFlight: number;
  lastOnTime: boolean | null;
  lastPayout: number;
  earnedLanding: number;
  earnedBags: number;
  earnedWaiting: number;
  /** People who reached the gate after their boarding groups closed and took a later plane. */
  rebooked: number;
}

/** Switches for systems. The dev panel flips these. */
export interface Features {
  pilots: boolean;
  managers: boolean;
  research: boolean;
  tags: boolean;
}

/**
 * How uneven the flow is. Every style varies how long each desk takes (a
 * wobble). On top of that:
 *   quick: some people tap through the kiosk in a moment (instant check-in),
 *   pairs: some people walk in as a pair, and a kiosk serves a pair together.
 * The dev panel switches between them so Cory can try each.
 */
export type FlowStyle = 'wobble' | 'quick' | 'pairs';

/** Dev panel multipliers on top of the balance numbers, for quick experiments. 1 = unchanged. */
export interface Tweaks {
  walk: number;
  stow: number;
  arrivals: number;
  flight: number;
  income: number;
}

export interface GameState {
  /** Bumped whenever the shape of this data changes, so old saves can be handled. */
  version: 8;
  /** Seed for the game's own random numbers (see rng.ts). */
  rng: number;
  /** Total game seconds played. */
  time: number;
  cash: number;
  flightsLanded: number;
  passengersServed: number;
  /** Miles, the premium currency. 1 Mile for every 10 landings you watch (Cory's rule). */
  miles: number;
  /** Watched landings toward the next Mile. */
  mileLandings: number;
  /** Experience toward the next skill point. Each landing gives some. */
  xp: number;
  /** Skill points earned and not yet spent (the skill tree comes later). */
  skillPoints: number;
  /** Levels owned of each upgrade, by upgrade id. */
  levels: Record<string, number>;
  passengers: Passenger[];
  nextId: number;
  /** Counts down to the next passenger walking in. */
  arriveTimer: number;
  manifests: Manifest[];
  /** Passenger ids, front of the line first. */
  checkinQueue: number[];
  securityQueue: number[];
  /** The fast lane at security, front first. */
  fastQueue: number[];
  gateLine: number[];
  /** The next free place-in-line number for "back to front" (see simulation.ts). */
  nextLineRank: number;
  plane: Plane;
  stats: Stats;
  /** Game speed multiplier. The dev panel sets this; 1 is normal. */
  speed: number;
  features: Features;
  tweaks: Tweaks;
  /** Away earnings: when you were last here, and what the welcome back card shows (see away.ts). */
  away: AwayState;
  /** The seven-day daily login calendar (see daily.ts). */
  daily: DailyState;
  /** Flights flown and passengers served milestones reached (see milestones.ts). */
  milestones: MilestoneState;
  /** Money earned per minute lately (see income.ts). */
  income: IncomeState;
  /** Which flow tune the run started from (src/data/tunes.ts). */
  tune: string;
  /** How uneven the flow is (see FlowStyle). Set by the tune. */
  flow: FlowStyle;
  /** False until the first moment of play sets out the opening crowd (see simulation.ts). */
  opened: boolean;
}

/** The state of a brand-new game. "Reset run" in the dev panel uses this. */
export function newGame(seed = newSeed()): GameState {
  const levels: Record<string, number> = {};
  for (const u of upgrades) levels[u.id] = 0;
  return {
    version: 8,
    rng: seed,
    time: 0,
    cash: 0,
    flightsLanded: 0,
    miles: 0,
    mileLandings: 0,
    xp: 0,
    skillPoints: 0,
    passengersServed: 0,
    levels,
    passengers: [],
    nextId: 5,
    arriveTimer: 0,
    manifests: [],
    checkinQueue: [],
    securityQueue: [],
    fastQueue: [],
    gateLine: [],
    nextLineRank: 0,
    plane: {
      // The game opens with the first plane taxiing in, full of people getting off.
      phase: 'taxiIn',
      flight: 1,
      timer: balance.plane.taxiSeconds,
      duration: balance.plane.taxiSeconds,
      // Four people get off the first plane; ids 1 to 4 are theirs.
      arrivals: [0, 1, 2, 3].map((seat) => ({
        id: seat + 1,
        seat,
        tier: 0,
        carryOn: seat % 2 === 0,
        phase: 'seated' as const,
        pos: 0,
        timer: 0,
        duration: 0,
      })),
      pendingPay: 0,
      pendingPassengers: 0,
      zonesCalled: 0,
      releaseTimer: 0,
      seats: Array(baseStats.planeRows * balance.plane.seatsPerRow).fill(null),
      atGateSince: 0,
      boardingStartedAt: 0,
      scheduledDeparture: 0,
      onTimeBonus: false,
    },
    stats: {
      boardingTimes: [],
      jamTimes: [],
      jamThisFlight: 0,
      lastOnTime: null,
      lastPayout: 0,
      earnedLanding: 0,
      earnedBags: 0,
      earnedWaiting: 0,
      rebooked: 0,
    },
    speed: 1,
    features: { pilots: false, managers: false, research: false, tags: true },
    tweaks: { walk: 1, stow: 1, arrivals: 1, flight: 1, income: 1 },
    away: newAwayState(),
    daily: newDailyState(),
    milestones: newMilestoneState(),
    income: newIncomeState(),
    tune: DEFAULT_TUNE,
    flow: getTune(DEFAULT_TUNE).flow,
    opened: false,
  };
}

/* ---------- Saving and loading ---------- */

const SAVE_KEY = 'jetway-save-v8';

/** Save to the browser's own storage (localStorage), on this device only. */
export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or switched off (private browsing). Not fatal.
  }
}

/** Load the saved game, or start a new one if there isn't a usable save. */
export function loadGame(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return newGame();
    const data = JSON.parse(raw) as GameState;
    // Version 8: flow tunes and one walking pace on every route. Older saves start over.
    if (data.version !== 8) return newGame();
    // Upgrades added since this save start at level 0.
    for (const u of upgrades) data.levels[u.id] ??= 0;
    // Away earnings, the daily reward and milestones (filled in for saves made before them).
    fillRewardDefaults(data);
    return data;
  } catch {
    return newGame();
  }
}

/**
 * Saves from before away earnings, the daily reward and milestones get
 * those parts filled in, so nobody loses their airport. Milestones already
 * passed count as reached quietly, with no Miles paid twice.
 */
export function fillRewardDefaults(data: GameState): void {
  data.away ??= newAwayState();
  data.daily ??= newDailyState();
  data.income ??= newIncomeState();
  if (!data.milestones) {
    data.milestones = newMilestoneState();
    data.milestones.flights = rewards.milestones.flights.filter((m) => data.flightsLanded >= m.at).length;
    data.milestones.passengers = rewards.milestones.passengers.filter((m) => data.passengersServed >= m.at).length;
  }
}

export function deleteSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem('jetway-save-v1'); // older saves
    localStorage.removeItem('jetway-save-v2');
    localStorage.removeItem('jetway-save-v3');
    localStorage.removeItem('jetway-save-v4');
    localStorage.removeItem('jetway-save-v5');
    localStorage.removeItem('jetway-save-v6');
    localStorage.removeItem('jetway-save-v7');
  } catch {
    // Nothing saved, or storage is switched off. Either way, nothing to delete.
  }
}
