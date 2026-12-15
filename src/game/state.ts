/**
 * GAME STATE
 *
 * The "state" is everything the game needs to remember: cash, where every
 * passenger is, which seats are full. It is plain data with no drawing
 * code, so it can be saved, loaded and (later) run in the balance
 * simulator without any graphics.
 */
import { seatCount } from '../data/balance';

/** A passenger who is inside the plane but not seated yet. */
export interface Passenger {
  id: number;
  /** Which seat they're heading for (0 is the first seat by the door). */
  seat: number;
  /** The row that seat is in. */
  row: number;
  /** How far down the aisle they are, in rows. 0 is the door. */
  pos: number;
  /** Walking down the aisle, or stopped at their row stowing a bag. */
  phase: 'walking' | 'stowing';
  /** Seconds left stowing, while phase is 'stowing'. */
  timer: number;
}

/** Switches for systems that don't exist yet. The dev panel flips these. */
export interface Features {
  pilots: boolean;
  managers: boolean;
  research: boolean;
  tags: boolean;
}

export interface GameState {
  /** Bumped whenever the shape of this data changes, so old saves can be handled. */
  version: 1;
  cash: number;
  flightsLanded: number;
  /** Is the plane at the gate boarding, or in the air? */
  phase: 'boarding' | 'flying';
  /** Seconds left in the air, while phase is 'flying'. */
  flightTimer: number;
  /** Passengers waiting at the gate who haven't stepped on yet. */
  gateQueue: number;
  /** How many passengers have arrived for this flight so far. */
  arrived: number;
  /** Counts down to the next passenger arriving at the gate. */
  arriveTimer: number;
  /** Passengers in the aisle, walking or stowing. */
  aisle: Passenger[];
  /** One entry per seat: true once someone is sitting there. */
  seated: boolean[];
  /** Seats not handed out yet, in the (random) order people will board. */
  boardingOrder: number[];
  nextId: number;
  /** Game speed multiplier. The dev panel sets this; 1 is normal. */
  speed: number;
  features: Features;
}

/** Shuffle a list into random order (the Fisher-Yates shuffle). */
function shuffled(list: number[]): number[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A fresh random boarding order for an empty plane. */
export function newBoardingOrder(): number[] {
  return shuffled(Array.from({ length: seatCount }, (_, i) => i));
}

/** The state of a brand-new game. "Reset run" in the dev panel uses this. */
export function newGame(): GameState {
  return {
    version: 1,
    cash: 0,
    flightsLanded: 0,
    phase: 'boarding',
    flightTimer: 0,
    gateQueue: 0,
    arrived: 0,
    arriveTimer: 0,
    aisle: [],
    seated: Array(seatCount).fill(false),
    boardingOrder: newBoardingOrder(),
    nextId: 1,
    speed: 1,
    features: { pilots: false, managers: false, research: false, tags: false },
  };
}

/* ---------- Saving and loading ---------- */

const SAVE_KEY = 'jetway-save-v1';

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
    // If the plane's size changed since this save, the seat lists no longer
    // fit. Keep the money but start the current flight over.
    if (data.version !== 1 || data.seated?.length !== seatCount) {
      return { ...newGame(), cash: data.cash ?? 0, flightsLanded: data.flightsLanded ?? 0 };
    }
    return data;
  } catch {
    return newGame();
  }
}

export function deleteSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Nothing saved, or storage is switched off. Either way, nothing to delete.
  }
}
