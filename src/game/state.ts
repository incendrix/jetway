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
 *        └──────────── (boarding pass) ───┴▶ toSecurity    the queue and booth)
 *   toSecurity ─▶ securityQueue ─▶ scanning ─┐
 *        └──── (fast pass) ─▶ bypass ────────┴▶ toWaiting ─▶ waiting
 *                                     (room full: outsideWaiting until there's space)
 *   waiting ─(their flight is at the gate)▶ toZone ─▶ zoneBox
 *   zoneBox ─(zone called, one at a time)▶ toGate ─▶ gateLine ─▶ gateScan ─▶ cabin ─▶ seated
 *
 * Inside the cabin a passenger walks, stows a bag, waits for a neighbor to
 * stand up, then sits and buckles. While they do any of that they block the
 * aisle, and nobody can pass them. That is the jam.
 */
import { balance, baseStats } from '../data/balance.ts';
import { upgrades } from '../data/upgrades.ts';
import { newSeed } from './rng.ts';

export type Stage =
  | 'toCheckin'
  | 'checkinQueue'
  | 'checkin'
  | 'toSecurity'
  | 'securityQueue'
  | 'scanning'
  | 'bypass'
  | 'toWaiting'
  | 'waiting'
  | 'outsideWaiting'
  | 'toZone'
  | 'zoneBox'
  | 'toGate'
  | 'gateLine'
  | 'gateScan'
  | 'cabin'
  | 'seated';

/** What a passenger in the cabin is doing right now. */
export type CabinPhase = 'walking' | 'stowing' | 'shuffle' | 'sitting';

export interface Passenger {
  id: number;
  /** Which flight they hold a ticket for. */
  flight: number;
  /** Seat number: row × 4 + column. Columns are 0 window, 1 aisle | 2 aisle, 3 window. */
  seat: number;
  /** 0 is grey, 1 is green. Set once when they walk in and never changes. */
  tier: number;
  /** Checked in online, so they skip the booths (and keep any bag). */
  boardingPass: boolean;
  /** A tag: they use the bypass lane at security. */
  fastPass: boolean;
  /** Carrying a bag onto the plane, which they'll need to stow. */
  carryOn: boolean;
  stage: Stage;
  /** Seconds left in the current timed stage (walking, being served, stowing...). */
  timer: number;
  /** How long the current timed stage lasts in total, so drawing can show progress. */
  duration: number;
  /** Which booth they're at, while stage is 'checkin'. */
  booth: number;
  /** Position along the jet bridge and aisle, in rows. Negative is the jet bridge, 0 is the plane door. */
  pos: number;
  cabinPhase: CabinPhase;
  /** Place in the gate line given by "back to front inside a zone". Lower goes first. */
  lineRank: number;
  /** A random number from 0 to 1 that sorts them into a zone when zones are mixed groups. */
  zoneKey: number;
}

/** Tickets for one flight. */
export interface Manifest {
  flight: number;
  /** Seats nobody has bought yet. */
  unsold: number[];
  /** Total seats on this flight. */
  size: number;
}

export interface Plane {
  /** At the gate being cleaned, boarding, or in the air. */
  phase: 'turnaround' | 'boarding' | 'flying';
  /** The flight number boarding now, or in the air. */
  flight: number;
  /** Seconds left in turnaround or in the air. */
  timer: number;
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
  version: 4;
  /** Seed for the game's own random numbers (see rng.ts). */
  rng: number;
  /** Total game seconds played. */
  time: number;
  cash: number;
  flightsLanded: number;
  passengersServed: number;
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
  /** People waiting outside a full waiting area, first to arrive first. */
  waitingQueue: number[];
  gateLine: number[];
  /** The next free place-in-line number for "back to front" (see simulation.ts). */
  nextLineRank: number;
  plane: Plane;
  stats: Stats;
  /** Game speed multiplier. The dev panel sets this; 1 is normal. */
  speed: number;
  features: Features;
  tweaks: Tweaks;
}

/** The state of a brand-new game. "Reset run" in the dev panel uses this. */
export function newGame(seed = newSeed()): GameState {
  const levels: Record<string, number> = {};
  for (const u of upgrades) levels[u.id] = 0;
  return {
    version: 4,
    rng: seed,
    time: 0,
    cash: 0,
    flightsLanded: 0,
    passengersServed: 0,
    levels,
    passengers: [],
    nextId: 1,
    arriveTimer: 0,
    manifests: [],
    checkinQueue: [],
    securityQueue: [],
    waitingQueue: [],
    gateLine: [],
    nextLineRank: 0,
    plane: {
      phase: 'turnaround',
      flight: 1,
      timer: balance.gate.turnaroundSeconds,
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
  };
}

/* ---------- Saving and loading ---------- */

const SAVE_KEY = 'jetway-save-v4';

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
    // Version 4 added zone boxes at the gate, so older saves start over.
    if (data.version !== 4) return newGame();
    // Upgrades added since this save start at level 0.
    for (const u of upgrades) data.levels[u.id] ??= 0;
    return data;
  } catch {
    return newGame();
  }
}

export function deleteSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem('jetway-save-v1'); // older saves
    localStorage.removeItem('jetway-save-v2');
    localStorage.removeItem('jetway-save-v3');
  } catch {
    // Nothing saved, or storage is switched off. Either way, nothing to delete.
  }
}
