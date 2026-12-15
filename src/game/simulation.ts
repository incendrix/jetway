/**
 * SIMULATION
 *
 * The rules of the game, with no drawing. `tick` moves the game forward by
 * a small slice of time. Keeping the rules apart from the graphics means
 * we can later run months of play in seconds to test the balance.
 *
 * This placeholder only does one loop:
 *   passengers arrive at the gate -> walk the aisle -> stow a bag -> sit
 *   -> the full plane flies -> it lands and pays the landing bonus.
 * Because a stowing passenger blocks the aisle, small jams already happen.
 */
import { balance, seatCount } from '../data/balance';
import { newBoardingOrder, type GameState, type Passenger } from './state';

/** The longest slice of time one step may cover, so fast speeds stay accurate. */
const MAX_STEP_SECONDS = 0.1;

/** Move the game forward by `seconds` of game time, in small steps. */
export function advance(state: GameState, seconds: number): void {
  let left = seconds;
  while (left > 0) {
    const step = Math.min(left, MAX_STEP_SECONDS);
    tick(state, step);
    left -= step;
  }
}

/** One small step of game time. */
function tick(state: GameState, dt: number): void {
  if (state.phase === 'flying') {
    state.flightTimer -= dt;
    if (state.flightTimer <= 0) land(state);
    return;
  }

  arrivePassengers(state, dt);
  letNextPassengerOn(state);
  moveAisle(state, dt);

  const everyoneSeated = state.seated.every(Boolean);
  if (everyoneSeated) {
    state.phase = 'flying';
    state.flightTimer = balance.flight.flightSeconds;
  }
}

/** New passengers show up at the gate on a timer until the flight is full. */
function arrivePassengers(state: GameState, dt: number): void {
  if (state.arrived >= seatCount) return;
  state.arriveTimer -= dt;
  if (state.arriveTimer <= 0) {
    state.gateQueue += 1;
    state.arrived += 1;
    state.arriveTimer += balance.boarding.arriveEverySeconds;
  }
}

/** The next person at the gate steps on if the doorway is clear. */
function letNextPassengerOn(state: GameState): void {
  if (state.gateQueue === 0) return;
  const doorwayBusy = state.aisle.some((p) => p.pos < balance.boarding.gapRows);
  if (doorwayBusy) return;

  const seat = state.boardingOrder.shift();
  if (seat === undefined) return;
  state.gateQueue -= 1;
  state.aisle.push({
    id: state.nextId++,
    seat,
    row: Math.floor(seat / balance.plane.seatsPerRow),
    pos: 0,
    phase: 'walking',
    timer: 0,
  });
}

/** Everyone in the aisle walks, stows or sits. Nobody can pass anyone else. */
function moveAisle(state: GameState, dt: number): void {
  // Handle whoever is furthest down the aisle first, so the people behind
  // them can see where they ended up.
  const ordered = [...state.aisle].sort((a, b) => b.pos - a.pos);
  const sat: Passenger[] = [];

  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    const ahead = ordered[i - 1]; // the person directly in front, if any

    if (p.phase === 'stowing') {
      p.timer -= dt;
      if (p.timer <= 0) sat.push(p);
      continue;
    }

    // Walk toward your row, but stop short of the person in front.
    const target = rowPosition(p.row);
    let next = Math.min(p.pos + balance.boarding.walkRowsPerSecond * dt, target);
    if (ahead && !sat.includes(ahead)) {
      next = Math.min(next, ahead.pos - balance.boarding.gapRows);
    }
    p.pos = Math.max(p.pos, next);

    if (p.pos >= target) {
      p.phase = 'stowing';
      p.timer = balance.boarding.stowSeconds;
    }
  }

  for (const p of sat) state.seated[p.seat] = true;
  state.aisle = state.aisle.filter((p) => !sat.includes(p));
}

/** Where a row sits along the aisle. Row 0 is one step in from the door. */
export function rowPosition(row: number): number {
  return row + 1;
}

/** The plane lands: pay out, empty the cabin, start boarding the next flight. */
function land(state: GameState): void {
  state.cash += balance.flight.landingBonus;
  state.flightsLanded += 1;
  state.phase = 'boarding';
  state.seated = Array(seatCount).fill(false);
  state.boardingOrder = newBoardingOrder();
  state.arrived = 0;
  state.arriveTimer = 0;
}
