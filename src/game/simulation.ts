/**
 * SIMULATION: the rules of the game, with no drawing.
 *
 * `advance` moves the game forward by some seconds, in small steps
 * ("ticks"). Each tick:
 *   1. new passengers walk in while the next few flights have room for them,
 *   2. everyone in the terminal walks, queues or gets served,
 *   3. the plane taxis, unloads, boards, flies or comes back,
 *   4. everyone in the jet bridge and cabin walks, stows or sits.
 *
 * Keeping the rules apart from the graphics means the headless simulator
 * (tools/simulate.ts) and the tests (tests/) can run hours of play in
 * seconds, with no screen at all.
 */
import { balance, baseStats } from '../data/balance.ts';
import { FAST_LINE, GATE_LINE, KIOSK_LINE, SPACING, securityLine, type Point } from './lines.ts';
import {
  ARRIVALS_EXIT, PASS_LANE, boxSpot, kioskSpot, passLaneRoute, routeLength, scannerSpot, toCheckinRoute,
  toGateRoute, toSecurityRoute, toWaitingRoute, toZoneRoute, waitSpot,
} from './routes.ts';
import { getTune } from '../data/tunes.ts';
import { chance, random } from './rng.ts';
import { computeStats, type Stats } from './stats.ts';
import { checkMilestones, landingMilestoneMult } from './milestones.ts';
import type { Arrival, GameState, Manifest, Passenger, Stage } from './state.ts';

/** The longest slice of time one tick may cover, so fast speeds stay accurate. */
const MAX_STEP_SECONDS = 0.1;
/** How many recent flights the stats remember. */
const HISTORY = 20;

export interface AdvanceOptions {
  /**
   * Is the player looking at the game? The on-time bonus only pays while
   * they are (a locked pick: it rewards watching). Skipping ahead in the dev
   * panel, or time away, passes false.
   */
  watching?: boolean;
}

/** Move the game forward by `seconds` of game time, in small steps. */
export function advance(state: GameState, seconds: number, options: AdvanceOptions = {}): void {
  const watching = options.watching ?? true;
  // Upgrade levels can't change in the middle of one advance, so work the
  // numbers out once instead of every tick.
  const s = computeStats(state);
  syncPlaneSize(state, s);
  let left = seconds;
  while (left > 1e-9) {
    const step = Math.min(left, MAX_STEP_SECONDS);
    tick(state, step, s, watching);
    left -= step;
  }
}

function tick(state: GameState, dt: number, s: Stats, watching: boolean): void {
  if (!state.opened) openTheTerminal(state, s);
  state.time += dt;
  spawnPassengers(state, dt, s);
  const byId = new Map(state.passengers.map((p) => [p.id, p] as const));
  moveThroughTerminal(state, dt, s, byId);
  runPlane(state, dt, s, watching, byId);
  moveThroughCabin(state, dt, s);
}

/* ---------- Seats, rows and zones ---------- */

/** Row of a seat. Row 0 is nearest the door. */
export function rowOf(seat: number): number {
  return Math.floor(seat / balance.plane.seatsPerRow);
}

/** Side of a seat: 0 right of the aisle, 1 left. */
export function sideOf(seat: number): number {
  return seat % balance.plane.seatsPerRow;
}

/**
 * Which boarding zone a passenger is in. Zone 0 is called first.
 * 'rows' style: zones are blocks of rows, back of the plane first.
 * 'mixed' style: each zone is a random mix of seats across the whole plane.
 */
export function zoneOf(p: Passenger, s: Stats): number {
  if (balance.gate.zoneStyle === 'mixed') return Math.min(s.zones - 1, Math.floor(p.zoneKey * s.zones));
  return s.zones - 1 - Math.floor((rowOf(p.seat) * s.zones) / s.planeRows);
}

/** Where a row sits along the aisle. The door is 0 and row 0 is one step in. */
export function rowPosition(row: number): number {
  return row + 1;
}

/** The on-time target for a flight of this many seats, in seconds of boarding. */
export function scheduleSeconds(seats: number): number {
  return balance.flight.scheduleBaseSeconds + balance.flight.schedulePerSeatSeconds * seats;
}

/** Seats on the plane with these stats. */
export function seatsFor(s: Stats): number {
  return s.planeRows * balance.plane.seatsPerRow;
}

/** Has boarding started for the flight at the gate? Then the groups are closed. */
export function groupsClosed(state: GameState): boolean {
  const plane = state.plane;
  return (plane.phase === 'boarding' && plane.zonesCalled > 0) || plane.phase === 'closing' || plane.phase === 'taxiOut';
}

/* ---------- 1. Arrivals and seats ---------- */

/** The seats on the next flight, made the first time they're needed. */
function manifestFor(state: GameState, seats: number): Manifest {
  const flight = state.plane.flight;
  let m = state.manifests.find((x) => x.flight === flight);
  if (!m) {
    m = { flight, size: seats, unsold: Array.from({ length: seats }, (_, i) => i) };
    state.manifests.push(m);
  }
  return m;
}

/** People in the check-in line or walking to it. */
function checkinLineCount(state: GameState): number {
  return state.checkinQueue.length + state.passengers.filter((p) => p.stage === 'toCheckin' && !p.boardingPass).length;
}

/**
 * Seats on the next flight go to the people in the waiting area, whoever
 * has waited longest first (Cory's rule: first come, first served). Which
 * seat they get is random, which is why boarding starts messy.
 */
function handOutSeats(state: GameState, s: Stats): void {
  const m = manifestFor(state, seatsFor(s));
  if (m.unsold.length === 0) return;
  const ready = state.passengers
    .filter((p) => p.stage === 'waiting' && p.flight === 0)
    .sort((a, b) => a.since - b.since || a.id - b.id);
  for (const p of ready) {
    if (m.unsold.length === 0) return;
    p.seat = m.unsold.splice(Math.floor(random(state) * m.unsold.length), 1)[0];
    p.flight = m.flight;
  }
}

/** A new traveller, just through the side entrance. */
function newPassenger(state: GameState, s: Stats): Passenger {
  const boardingPass = chance(state, s.passShare);
  const walk = walkSeconds(state, boardingPass ? passLaneRoute() : toCheckinRoute(), s);
  return {
    id: state.nextId++,
    flight: 0,
    seat: -1,
    since: 0,
    // Everyone steps into the check-in snake at its back and walks it to the front.
    lineDist: KIOSK_LINE.length,
    tier: chance(state, s.greenShare) ? 1 : 0,
    boardingPass,
    fastPass: state.features.tags && chance(state, 1 / s.fastPassOneIn),
    carryOn: chance(state, balance.checkin.bagChance),
    pair: 0,
    second: false,
    stage: 'toCheckin',
    timer: walk,
    duration: walk,
    booth: -1,
    pos: 0,
    cabinPhase: 'walking',
    lineRank: 0,
    zoneKey: random(state),
  };
}

/**
 * People walk in at a steady pace, one every so often, with some gaps
 * shorter and some longer, so the flow never comes in batches. Nobody walks
 * in while the check-in line is full to the door. With the "pairs" style
 * some walk in two at a time, close together.
 */
function spawnPassengers(state: GameState, dt: number, s: Stats): void {
  state.arriveTimer -= dt;
  while (state.arriveTimer <= 0) {
    if (checkinLineCount(state) >= balance.checkin.linePlaces) {
      state.arriveTimer = 0; // the line is out the door: wait for room
      return;
    }
    const f = balance.flow;
    const p = newPassenger(state, s);
    state.passengers.push(p);
    let people = 1;
    if (state.flow === 'pairs' && !p.boardingPass && chance(state, f.pairShare)) {
      const q = newPassenger(state, s);
      q.boardingPass = false;
      q.pair = p.id;
      p.pair = q.id;
      q.timer = p.timer + 0.3; // the same walk, a step behind
      q.duration = q.timer;
      state.passengers.push(q);
      people = 2;
    }
    const spread = 1 - f.arrivalSpread + 2 * f.arrivalSpread * random(state);
    state.arriveTimer += (people * spread * s.arrivalSeconds) / state.tweaks.arrivals;
  }
}

/**
 * The opening, set out once at the very start (Cory, Dec 15): enough people
 * in the waiting area to fill the first plane with a couple to spare,
 * someone at the kiosk and someone at the scanner. Balanced, not perfect:
 * after that the steady stream and the wobble take over.
 */
function openTheTerminal(state: GameState, s: Stats): void {
  state.opened = true;
  const o = getTune(state.tune).opening;
  const kiosk = getTune(state.tune).kioskSeconds;
  for (let i = 0; i < o.waiting; i++) {
    const p = newPassenger(state, s);
    setStage(p, 'waiting');
    p.since = state.time - (o.waiting - i); // the first in waited longest
    state.passengers.push(p);
  }
  for (let i = 0; i < o.atKiosk; i++) {
    const p = newPassenger(state, s);
    p.boardingPass = false;
    setStage(p, 'checkin', kiosk);
    p.timer = kiosk * 0.4; // part way through
    p.booth = i;
    state.passengers.push(p);
  }
  for (let i = 0; i < o.atScanner; i++) {
    const p = newPassenger(state, s);
    setStage(p, 'scanning', s.scanSeconds);
    p.timer = s.scanSeconds * 0.5;
    p.booth = 0;
    state.passengers.push(p);
  }
  // People already standing at the front of the lines, one step apart.
  for (let i = 0; i < o.inKioskLine; i++) {
    const p = newPassenger(state, s);
    p.boardingPass = false;
    setStage(p, 'checkinQueue');
    p.lineDist = i * SPACING;
    state.checkinQueue.push(p.id);
    state.passengers.push(p);
  }
  for (let i = 0; i < o.inSecurityLine; i++) {
    const p = newPassenger(state, s);
    setStage(p, 'securityQueue');
    p.lineDist = i * SPACING;
    state.securityQueue.push(p.id);
    state.passengers.push(p);
  }
  state.arriveTimer = o.firstArrivalSeconds;
}

/** How long a desk takes this time: the average, give or take a little (the wobble). */
function wobble(state: GameState, seconds: number, amount: number): number {
  return seconds * (1 - amount + 2 * amount * random(state));
}

/** How long the kiosk takes for this person (or pair). */
function kioskSeconds(state: GameState, pair: boolean): number {
  const f = balance.flow;
  if (state.flow === 'quick' && chance(state, f.quickShare)) return f.quickSeconds; // instant check-in
  const t = wobble(state, getTune(state.tune).kioskSeconds, f.serviceWobble);
  return pair ? t * f.pairServiceMult : t;
}

/* ---------- 2. The terminal ---------- */

function setStage(p: Passenger, stage: Stage, seconds = 0): void {
  p.stage = stage;
  p.timer = seconds;
  p.duration = seconds;
}

/** Count a timer down. True once it reaches zero. Held people keep a timer of 0. */
function countDown(p: Passenger, dt: number): boolean {
  p.timer = Math.max(0, p.timer - dt);
  return p.timer <= 0;
}

/** Is this person standing still because the next room is full? (Done being served, nowhere to go.) */
export function isHeld(p: Passenger): boolean {
  return p.timer <= 0 && (p.stage === 'checkin' || p.stage === 'scanning' || (p.stage === 'toCheckin' && p.boardingPass));
}

function earn(state: GameState, amount: number, kind: 'landing' | 'bags' | 'waiting'): void {
  state.cash += amount;
  if (kind === 'landing') state.stats.earnedLanding += amount;
  else if (kind === 'bags') state.stats.earnedBags += amount;
  else state.stats.earnedWaiting += amount;
}

/** Is there room for one more at the back of the security line? */
function securityHasRoom(state: GameState, s: Stats): boolean {
  const heading = state.passengers.filter((p) => p.stage === 'toSecurity').length;
  return state.securityQueue.length + heading < s.securityPlaces;
}

/** Is there room for one more in the waiting area? */
function waitingHasRoom(state: GameState, s: Stats): boolean {
  const inside = state.passengers.filter((p) => p.stage === 'waiting' || p.stage === 'toWaiting').length;
  return inside < s.waitingRoom;
}

/** Head for the security line. Everyone steps in at the back of the snake and walks it. */
function goToSecurity(state: GameState, p: Passenger, s: Stats): void {
  // From the kiosk, or from the top of the pass holders' lane.
  const from = p.stage === 'checkin' ? kioskSpot(p.booth) : PASS_LANE[PASS_LANE.length - 1];
  const fast = p.fastPass && s.fastLane >= 1;
  p.lineDist = securityLine(s.securityPlaces).length;
  p.second = false;
  setStage(p, 'toSecurity', walkSeconds(state, toSecurityRoute(from, s.securityPlaces, fast), s));
}

/** Walking pace in layout units a second: one pace for everyone, sped up by the walking speed upgrade. */
export function walkPace(state: GameState, s: Stats): number {
  return getTune(state.tune).walkPace * (s.walkRowsPerSecond / baseStats.walkRowsPerSecond);
}

/** Seconds to walk a route at the walking pace. */
function walkSeconds(state: GameState, route: Point[], s: Stats): number {
  return routeLength(route) / walkPace(state, s);
}

/**
 * Everyone in a line walks forward along the ropes toward their place:
 * the front spot for the first person, one step behind for the next, and so
 * on. Nobody is served until they've actually walked up to the front.
 */
function walkLines(state: GameState, dt: number, s: Stats, byId: Map<number, Passenger>): void {
  const speed = walkPace(state, s);
  const lines: [number[], number][] = [[state.checkinQueue, 0], [state.securityQueue, 0], [state.fastQueue, 0], [state.gateLine, SPACING]];
  for (const [ids, front] of lines) {
    ids.forEach((id, i) => {
      const p = byId.get(id);
      if (p) p.lineDist = Math.max(front + i * SPACING, p.lineDist - speed * dt);
    });
  }
}

/** Has the first person in this line reached the front? */
function atFront(ids: number[], front: number, byId: Map<number, Passenger>): boolean {
  const p = ids.length > 0 ? byId.get(ids[0]) : undefined;
  return !!p && p.lineDist <= front + 0.01;
}

function moveThroughTerminal(state: GameState, dt: number, s: Stats, byId: Map<number, Passenger>): void {
  for (const p of state.passengers) {
    switch (p.stage) {
      case 'toCheckin':
        if (!countDown(p, dt)) break;
        if (!p.boardingPass) {
          setStage(p, 'checkinQueue');
          state.checkinQueue.push(p.id);
        } else if (securityHasRoom(state, s)) {
          goToSecurity(state, p, s); // along the roped lane by the wall
        } // else: wait at the end of the lane until the security line has room
        break;
      case 'checkin':
        // Done at the kiosk, but the kiosk holds them until the security line has room.
        if (!countDown(p, dt) || !securityHasRoom(state, s)) break;
        if (p.carryOn && chance(state, balance.checkin.checkBagChance)) {
          p.carryOn = false; // the bag disappears onto the belt, never to be seen again
          earn(state, s.bagFee * state.tweaks.income, 'bags');
        }
        goToSecurity(state, p, s);
        break;
      case 'toSecurity':
        if (!countDown(p, dt)) break;
        if (p.fastPass && s.fastLane >= 1 && state.fastQueue.length < balance.security.fastLanePlaces) {
          p.lineDist = FAST_LINE.length;
          setStage(p, 'fastQueue');
          state.fastQueue.push(p.id);
        } else {
          setStage(p, 'securityQueue');
          state.securityQueue.push(p.id);
        }
        break;
      case 'scanning':
        // Scanned, but the scanner holds them until the waiting area has room.
        if (countDown(p, dt) && waitingHasRoom(state, s))
          setStage(p, 'toWaiting', walkSeconds(state, toWaitingRoute(scannerSpot(p.booth), p.booth, waitSpot(p.id)), s));
        break;
      case 'toWaiting':
        if (countDown(p, dt)) {
          setStage(p, 'waiting');
          p.since = state.time;
        }
        break;
      case 'toZone':
        if (countDown(p, dt)) setStage(p, 'zoneBox');
        break;
      case 'toGate':
        if (countDown(p, dt)) joinGateLine(state, p, s, byId);
        break;
    }
  }

  walkLines(state, dt, s, byId);

  // Free kiosks take the person at the front of the line, once they've walked up to it.
  // A pair standing together at the front is served together (the "pairs" style).
  const busy = new Set(state.passengers.filter((p) => p.stage === 'checkin').map((p) => p.booth));
  for (let b = 0; b < s.checkinBooths && atFront(state.checkinQueue, 0, byId); b++) {
    if (busy.has(b)) continue;
    const first = byId.get(state.checkinQueue[0])!;
    const partner = first.pair ? byId.get(state.checkinQueue[1] ?? -1) : undefined;
    const together = !!partner && partner.id === first.pair;
    // The first of a pair waits at the front for their partner to catch up.
    if (together && partner.lineDist > SPACING + 0.01) break;
    const p = byId.get(state.checkinQueue.shift()!)!;
    const seconds = kioskSeconds(state, together);
    setStage(p, 'checkin', seconds);
    p.booth = b;
    if (together && partner) {
      state.checkinQueue.shift();
      setStage(partner, 'checkin', seconds);
      partner.booth = b;
      partner.second = true;
    }
  }

  // Each scanner takes the next person in its line: 0 is the main scanner, 1 the fast lane's.
  const scanning = new Set(state.passengers.filter((p) => p.stage === 'scanning').map((p) => p.booth));
  if (!scanning.has(0) && atFront(state.securityQueue, 0, byId)) {
    const p = byId.get(state.securityQueue.shift()!)!;
    setStage(p, 'scanning', wobble(state, s.scanSeconds, balance.flow.serviceWobble));
    p.booth = 0;
  }
  if (!scanning.has(1) && atFront(state.fastQueue, 0, byId)) {
    const p = byId.get(state.fastQueue.shift()!)!;
    setStage(p, 'scanning', wobble(state, s.scanSeconds * balance.security.fastScanMult, balance.flow.serviceWobble));
    p.booth = 1;
  }

  // Everyone waiting spends a little money at the café (drawn as a soft glow, not money pops).
  let income = 0;
  for (const p of state.passengers) {
    if (p.stage === 'waiting' || p.stage === 'zoneBox') income += balance.tiers[p.tier].waitingPerSecond * dt;
  }
  if (income > 0) earn(state, income * s.waitingIncomeMult * state.tweaks.income, 'waiting');
}

/**
 * Step into the line at the gate. Normally that's the back of the line, so
 * the order is whoever got there first: random.
 * With "back to front inside a zone", the gate agent slots each person in by
 * the place in line they were given when their zone was called (see
 * `lineUpBackToFront`), keeping earlier zones ahead of later ones.
 */
function joinGateLine(state: GameState, p: Passenger, s: Stats, byId: Map<number, Passenger>): void {
  setStage(p, 'gateLine');
  p.lineDist = GATE_LINE.length;
  if (s.backToFront < 1) {
    state.gateLine.push(p.id);
    return;
  }
  const zone = (q: Passenger) => zoneOf(q, s);
  const z = zone(p);
  let at = state.gateLine.findIndex((id) => {
    const q = byId.get(id)!;
    return zone(q) > z || (zone(q) === z && q.lineRank > p.lineRank);
  });
  if (at === -1) at = state.gateLine.length;
  state.gateLine.splice(at, 0, p.id);
}

/**
 * Give everyone just called a place in line, back to front. The agent
 * works in sweeps: one person for the back row, one for the row in front of
 * it, and so on to the front, then the next sweep.
 */
function lineUpBackToFront(state: GameState, called: Passenger[], rows: number): void {
  const byRow = new Map<number, Passenger[]>();
  for (const p of called) {
    const r = rowOf(p.seat);
    if (!byRow.has(r)) byRow.set(r, []);
    byRow.get(r)!.push(p);
  }
  let sweeps = 0;
  for (const [row, group] of byRow) {
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(random(state) * (i + 1));
      [group[i], group[j]] = [group[j], group[i]];
    }
    group.forEach((p, k) => (p.lineRank = state.nextLineRank + k * rows + (rows - 1 - row)));
    sweeps = Math.max(sweeps, group.length);
  }
  state.nextLineRank += sweeps * rows;
}

/* ---------- 3. The plane ---------- */

function setPhase(plane: GameState['plane'], phase: GameState['plane']['phase'], seconds = 0): void {
  plane.phase = phase;
  plane.timer = seconds;
  plane.duration = seconds;
}

function runPlane(state: GameState, dt: number, s: Stats, watching: boolean, byId: Map<number, Passenger>): void {
  const plane = state.plane;

  // As soon as a flight is next, its passengers leave the waiting area and
  // take a place in their zone's box, so the boxes are full by the time the
  // plane has finished unloading. Once zone 1 is called the groups close:
  // anyone late takes the next plane, and their seat on this one flies empty.
  const closed = groupsClosed(state);
  if (!closed) handOutSeats(state, s);
  for (const p of state.passengers) {
    if (p.flight !== plane.flight) continue;
    if (closed) {
      if (p.stage !== 'zoneBox' && !isBoardingOrAboard(p)) rebook(state, p);
    } else if (p.stage === 'waiting') {
      setStage(p, 'toZone', walkSeconds(state, toZoneRoute(waitSpot(p.id), boxSpot(zoneOf(p, s), 0)), s));
    }
  }

  // People who got off walk out through the gate room to the arrivals exit.
  for (const a of plane.arrivals) if (a.phase === 'exit') a.timer -= dt;
  plane.arrivals = plane.arrivals.filter((a) => a.phase !== 'exit' || a.timer > 0);

  switch (plane.phase) {
    case 'taxiIn':
      plane.timer -= dt;
      if (plane.timer <= 0) setPhase(plane, 'unloading');
      return;
    case 'unloading':
      unload(state, dt, s);
      if (plane.arrivals.every((a) => a.phase === 'exit')) startBoarding(state);
      return;
    case 'boarding':
      board(state, dt, s, watching, byId);
      return;
    case 'closing':
      plane.timer -= dt;
      if (plane.timer <= 0) setPhase(plane, 'taxiOut', balance.plane.taxiSeconds);
      return;
    case 'taxiOut':
      plane.timer -= dt;
      if (plane.timer <= 0) takeOff(state, s);
      return;
    case 'flying':
      plane.timer -= dt;
      if (plane.timer <= 0) comeBack(state, s, watching);
      return;
  }
}

function board(state: GameState, dt: number, s: Stats, watching: boolean, byId: Map<number, Passenger>): void {
  const plane = state.plane;
  const g = balance.gate;
  const mine = state.passengers.filter((p) => p.flight === plane.flight);
  const inBox = (z: number) => mine.filter((p) => p.stage === 'zoneBox' && zoneOf(p, s) === z);

  // Call zone 1 once every ticket holder is in their box. After that, call
  // the next zone when the current zone's box is down to its last two.
  if (plane.zonesCalled < s.zones) {
    if (plane.zonesCalled === 0) {
      const m = state.manifests.find((x) => x.flight === plane.flight);
      const allSold = !m || m.unsold.length === 0;
      const allBoxed = allSold && mine.length > 0 && mine.every((p) => p.stage === 'zoneBox');
      const waitedLongEnough =
        state.time - plane.atGateSince >= g.maxBoxWaitSeconds && mine.some((p) => p.stage === 'zoneBox') &&
        !mine.some((p) => p.stage === 'toZone');
      if (allBoxed || waitedLongEnough) {
        callZone(state, s, plane, mine);
        // The on-time clock starts when boarding really starts.
        plane.boardingStartedAt = state.time;
        plane.scheduledDeparture = state.time + scheduleSeconds(seatsFor(s));
      }
    } else if (inBox(plane.zonesCalled - 1).length <= g.nextZoneWhenBoxDownTo) {
      callZone(state, s, plane, mine);
    }
  }

  // The agent lets people out of the called zones' boxes one at a time,
  // earliest zone first. Inside a zone the order is random, unless
  // "back to front inside a zone" gave everyone a place in line.
  plane.releaseTimer -= dt;
  if (plane.releaseTimer <= 0) {
    for (let z = 0; z < plane.zonesCalled; z++) {
      const box = inBox(z);
      if (box.length === 0) continue;
      const next =
        s.backToFront >= 1
          ? box.reduce((a, b) => (b.lineRank < a.lineRank ? b : a))
          : box[Math.floor(random(state) * box.length)];
      setStage(next, 'toGate', walkSeconds(state, toGateRoute(boxSpot(zoneOf(next, s), 0)), s));
      plane.releaseTimer = g.releaseSeconds;
      break;
    }
  }

  // The gate agent scans one boarding pass at a time. The passenger steps
  // onto the jet bridge once there's room at its start.
  let scanning = state.passengers.find((p) => p.stage === 'gateScan');
  if (scanning) {
    scanning.timer -= dt;
    if (scanning.timer <= 0 && jetwayStartIsClear(state)) {
      setStage(scanning, 'cabin');
      scanning.pos = -balance.cabin.jetwayRows;
      scanning.cabinPhase = 'walking';
      scanning = undefined;
    }
  }
  if (!scanning && atFront(state.gateLine, SPACING, byId)) {
    // A big crowd pushing at the desk slows the agent down. Smaller zones mean a smaller crowd.
    const crowd = Math.max(0, state.gateLine.length - g.crowdFree);
    setStage(byId.get(state.gateLine.shift()!)!, 'gateScan', wobble(state, g.scanSeconds * (1 + g.crowdPenalty * crowd), balance.flow.gateWobble));
  }

  // Doors close once everyone in the boarding groups is in their seat.
  if (plane.zonesCalled > 0) {
    const group = mine.filter((p) => p.stage === 'zoneBox' || isBoardingOrAboard(p));
    if (group.length > 0 && group.every((p) => p.stage === 'seated')) closeDoors(state, watching);
  }
}

/** Walking from a zone box to the desk, at the desk, or on the plane. */
function isBoardingOrAboard(p: Passenger): boolean {
  return p.stage === 'toZone' || p.stage === 'toGate' || p.stage === 'gateLine' || p.stage === 'gateScan' ||
    p.stage === 'cabin' || p.stage === 'seated';
}

/** A latecomer misses the plane. Their seat flies empty. */
function rebook(state: GameState, p: Passenger): void {
  // They lose their seat and go back to the waiting area, still first in line for the next plane.
  p.flight = 0;
  p.seat = -1;
  p.lineRank = 0;
  if (p.stage === 'toZone') setStage(p, 'waiting');
  state.stats.rebooked += 1;
}

/** Call the next zone. With "back to front", everyone in it gets a place in line. */
function callZone(state: GameState, s: Stats, plane: GameState['plane'], mine: Passenger[]): void {
  const z = plane.zonesCalled;
  plane.zonesCalled += 1;
  if (s.backToFront >= 1) {
    const zone = mine.filter((p) => zoneOf(p, s) === z && (p.stage === 'zoneBox' || p.stage === 'toZone'));
    lineUpBackToFront(state, zone, s.planeRows);
  }
}

function jetwayStartIsClear(state: GameState): boolean {
  const start = -balance.cabin.jetwayRows;
  return !state.passengers.some((p) => p.stage === 'cabin' && p.pos < start + balance.cabin.gapRows);
}

function startBoarding(state: GameState): void {
  const plane = state.plane;
  setPhase(plane, 'boarding');
  plane.zonesCalled = 0;
  plane.releaseTimer = 0;
  plane.atGateSince = state.time;
  plane.boardingStartedAt = state.time;
  plane.scheduledDeparture = Number.MAX_SAFE_INTEGER; // set when zone 1 is called
  state.stats.jamThisFlight = 0;
}

/** Everyone's in: close the doors, note whether it's on time, and push back shortly. */
function closeDoors(state: GameState, watching: boolean): void {
  const plane = state.plane;
  const onTime = state.time <= plane.scheduledDeparture;
  plane.onTimeBonus = onTime && watching;
  setPhase(plane, 'closing', balance.plane.closeSeconds);
  const st = state.stats;
  st.lastOnTime = onTime;
  st.boardingTimes = [...st.boardingTimes, state.time - plane.boardingStartedAt].slice(-HISTORY);
  st.jamTimes = [...st.jamTimes, st.jamThisFlight].slice(-HISTORY);
}

/** The plane reaches the runway and takes off. What it will pay is worked out now and paid when it comes back. */
function takeOff(state: GameState, s: Stats): void {
  const plane = state.plane;
  const aboard = state.passengers.filter((p) => p.flight === plane.flight && p.stage === 'seated');
  // Each passenger pays by tier, plus a fee for the size of the plane.
  let pay = aboard.reduce((sum, p) => sum + balance.tiers[p.tier].landingValue, 0);
  pay += plane.seats.length * balance.flight.feePerSeat;
  if (plane.onTimeBonus) pay *= s.onTimeMult;
  // Flight milestones add a little to every landing, for good (see milestones.ts).
  pay *= landingMilestoneMult(state);
  plane.pendingPay = pay * state.tweaks.income;
  plane.pendingPassengers = aboard.length;

  state.passengers = state.passengers.filter((p) => p.flight !== plane.flight);
  state.manifests = state.manifests.filter((m) => m.flight > plane.flight);
  plane.flight += 1;
  plane.seats = Array(seatsFor(s)).fill(null);
  setPhase(plane, 'flying', balance.flight.flightSeconds * state.tweaks.flight);
}

/** The plane comes back: the flight pays, and it taxis in with a new load of people getting off here. */
function comeBack(state: GameState, s: Stats, watching: boolean): void {
  const plane = state.plane;
  earn(state, plane.pendingPay, 'landing');
  state.stats.lastPayout = plane.pendingPay;
  state.flightsLanded += 1;
  state.passengersServed += plane.pendingPassengers;
  // Landings you watch count toward Miles (1 per 10 for now). Every landing
  // gives experience, and a full experience bar gives a skill point.
  const pr = balance.progress;
  if (watching) {
    state.mileLandings += 1;
    while (state.mileLandings >= pr.landingsPerMile) {
      state.mileLandings -= pr.landingsPerMile;
      state.miles += 1;
    }
  }
  state.xp += pr.xpPerLanding;
  while (state.xp >= pr.xpPerSkillPoint) {
    state.xp -= pr.xpPerSkillPoint;
    state.skillPoints += 1;
  }
  checkMilestones(state);
  plane.pendingPay = 0;
  plane.pendingPassengers = 0;

  // Most seats come back full of people getting off at this airport.
  plane.arrivals = [];
  for (let seat = 0; seat < seatsFor(s); seat++) {
    if (!chance(state, 0.9)) continue;
    plane.arrivals.push({
      id: state.nextId++,
      seat,
      tier: chance(state, s.greenShare) ? 1 : 0,
      carryOn: chance(state, balance.checkin.bagChance * 0.6),
      phase: 'seated',
      pos: 0,
      timer: 0,
      duration: 0,
    });
  }
  setPhase(plane, 'taxiIn', balance.plane.taxiSeconds);
}

/**
 * Unloading: people get off front row first. Each stands up (and gets a bag
 * down if they have one) once the person in front of them has moved, steps
 * into the aisle when it's clear, and walks out along the jet bridge. Nobody
 * passes anyone.
 */
function unload(state: GameState, dt: number, s: Stats): void {
  const c = balance.cabin;
  const order = [...state.plane.arrivals].sort((a, b) => a.seat - b.seat);
  const inAisle = (a: Arrival) => a.phase === 'aisle';
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    const before = order[i - 1];
    const myPos = rowPosition(rowOf(a.seat));
    if (a.phase === 'seated') {
      if (!before || before.phase !== 'seated') {
        const t = a.carryOn ? s.stowSeconds * c.unstowShare : c.standSeconds;
        a.phase = 'standing';
        a.timer = t;
        a.duration = t;
      }
    } else if (a.phase === 'standing') {
      a.timer -= dt;
      const clear = !order.some((b) => b !== a && inAisle(b) && Math.abs(b.pos - myPos) < c.gapRows);
      if (a.timer <= 0 && clear) {
        a.phase = 'aisle';
        a.pos = myPos;
      }
    } else if (a.phase === 'aisle') {
      // Walk toward the door and up the jet bridge, behind whoever is ahead.
      const ahead = order.filter((b) => inAisle(b) && b.pos < a.pos).reduce<Arrival | undefined>(
        (best, b) => (!best || b.pos > best.pos ? b : best),
        undefined,
      );
      let next = a.pos - s.walkRowsPerSecond * dt;
      if (ahead) next = Math.max(next, ahead.pos + c.gapRows);
      a.pos = Math.min(a.pos, next);
      if (a.pos <= -c.jetwayRows) {
        a.phase = 'exit';
        a.timer = walkSeconds(state, ARRIVALS_EXIT, s);
        a.duration = a.timer;
      }
    }
  }
}

/* ---------- 4. The jet bridge and cabin ---------- */

/**
 * Everyone on the jet bridge and in the aisle. Nobody can pass anyone:
 * a passenger stowing a bag or sitting down blocks everyone behind them.
 */
function moveThroughCabin(state: GameState, dt: number, s: Stats): void {
  const gap = balance.cabin.gapRows;
  // Furthest down the aisle first, so the people behind know where they are.
  const aisle = state.passengers.filter((p) => p.stage === 'cabin').sort((a, b) => b.pos - a.pos);
  let ahead: Passenger | undefined;

  for (const p of aisle) {
    if (p.cabinPhase === 'walking') {
      const target = rowPosition(rowOf(p.seat));
      const wanted = Math.min(p.pos + s.walkRowsPerSecond * dt, target);
      let next = wanted;
      if (ahead) next = Math.min(next, ahead.pos - gap);
      if (next < wanted - 1e-9) state.stats.jamThisFlight += dt; // held up by someone in front
      p.pos = Math.max(p.pos, next);
      // At their row, or held up right at its edge but close enough to reach the bins.
      const atRow = p.pos >= target - 1e-9;
      const closeEnough = next < wanted - 1e-9 && p.pos >= target - balance.cabin.reachRows;
      if (atRow || closeEnough) {
        if (atRow) p.pos = target;
        reachRow(state, p, s);
      }
    } else {
      p.timer -= dt;
      if (p.timer <= 0) nextCabinStep(state, p);
    }
    if (p.stage === 'cabin') ahead = p;
  }
}

function setCabinPhase(p: Passenger, phase: Passenger['cabinPhase'], seconds: number): void {
  p.cabinPhase = phase;
  p.timer = seconds;
  p.duration = seconds;
}

/** At their row: stow a bag if they have one, then sit. */
function reachRow(state: GameState, p: Passenger, s: Stats): void {
  if (p.carryOn) setCabinPhase(p, 'stowing', s.stowSeconds);
  else afterStowing(state, p);
}

function afterStowing(_state: GameState, p: Passenger): void {
  setCabinPhase(p, 'sitting', balance.cabin.sitSeconds);
}

function nextCabinStep(state: GameState, p: Passenger): void {
  if (p.cabinPhase === 'stowing') afterStowing(state, p);
  else {
    setStage(p, 'seated');
    state.plane.seats[p.seat] = p.id;
  }
}

/* ---------- Plane size changes ---------- */

/**
 * Adding seats adds them to the next flight (unless its doors are shut).
 * Removing seats (only the dev panel can) sends their holders home.
 */
export function syncPlaneSize(state: GameState, s: Stats): void {
  const seats = seatsFor(s);
  const plane = state.plane;
  const old = plane.seats.length;
  if (seats === old) return;

  if (seats > old) {
    for (let i = old; i < seats; i++) plane.seats.push(null);
    for (const m of state.manifests) {
      if (m.flight === plane.flight && (plane.phase === 'closing' || plane.phase === 'taxiOut')) continue; // doors shut
      for (let i = m.size; i < seats; i++) m.unsold.push(i);
      m.size = seats;
    }
    return;
  }

  const gone = new Set(state.passengers.filter((p) => p.seat >= seats).map((p) => p.id));
  state.passengers = state.passengers.filter((p) => !gone.has(p.id));
  state.checkinQueue = state.checkinQueue.filter((id) => !gone.has(id));
  state.securityQueue = state.securityQueue.filter((id) => !gone.has(id));
  state.fastQueue = state.fastQueue.filter((id) => !gone.has(id));
  state.gateLine = state.gateLine.filter((id) => !gone.has(id));
  plane.seats = plane.seats.slice(0, seats);
  plane.arrivals = plane.arrivals.filter((a) => a.seat < seats);
  for (const m of state.manifests) {
    m.size = Math.min(m.size, seats);
    m.unsold = m.unsold.filter((i) => i < seats);
  }
}
