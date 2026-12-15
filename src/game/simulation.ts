/**
 * SIMULATION: the rules of the game, with no drawing.
 *
 * `advance` moves the game forward by some seconds, in small steps
 * ("ticks"). Each tick:
 *   1. new passengers walk in while there are tickets left to sell,
 *   2. everyone in the terminal walks, queues or gets served,
 *   3. the plane turns around, boards, flies or lands,
 *   4. everyone in the jet bridge and cabin walks, stows, shuffles or sits.
 *
 * Keeping the rules apart from the graphics means the headless simulator
 * (tools/simulate.ts) and the tests (tests/) can run hours of play in
 * seconds, with no screen at all.
 */
import { balance } from '../data/balance.ts';
import { chance, random } from './rng.ts';
import { computeStats, type Stats } from './stats.ts';
import type { GameState, Manifest, Passenger, Stage } from './state.ts';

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

/** Column of a seat: 0 window, 1 aisle (left) | 2 aisle, 3 window (right). */
export function columnOf(seat: number): number {
  return seat % balance.plane.seatsPerRow;
}

export function isWindow(seat: number): boolean {
  const c = columnOf(seat);
  return c === 0 || c === balance.plane.seatsPerRow - 1;
}

/** The aisle seat next to a window seat. */
export function neighborOf(seat: number): number {
  return columnOf(seat) === 0 ? seat + 1 : seat - 1;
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

/* ---------- 1. Tickets and arrivals ---------- */

/** The flights tickets are on sale for right now: [first, last]. */
function openFlights(state: GameState): [number, number] {
  // Once zone 1 is called the boarding groups are closed, so tickets for
  // this flight stop selling too.
  const closed = state.plane.phase === 'flying' || (state.plane.phase === 'boarding' && state.plane.zonesCalled > 0);
  const first = closed ? state.plane.flight + 1 : state.plane.flight;
  return [first, first + balance.arrivals.bookAheadFlights];
}

function manifestFor(state: GameState, flight: number, seats: number): Manifest {
  let m = state.manifests.find((x) => x.flight === flight);
  if (!m) {
    m = { flight, size: seats, unsold: Array.from({ length: seats }, (_, i) => i) };
    state.manifests.push(m);
  }
  return m;
}

/** A new passenger walks in every few seconds, while there are seats left to sell. */
function spawnPassengers(state: GameState, dt: number, s: Stats): void {
  state.arriveTimer -= dt;
  while (state.arriveTimer <= 0) {
    const [first, last] = openFlights(state);
    const seats = s.planeRows * balance.plane.seatsPerRow;
    let m: Manifest | undefined;
    for (let f = first; f <= last && !m; f++) {
      const candidate = manifestFor(state, f, seats);
      if (candidate.unsold.length > 0) m = candidate;
    }
    if (!m) {
      // Sold out. The next passenger walks in as soon as a ticket goes on sale.
      state.arriveTimer = 0;
      return;
    }
    // Tickets are bought for random seats, which is why boarding starts messy.
    const seat = m.unsold.splice(Math.floor(random(state) * m.unsold.length), 1)[0];
    state.passengers.push({
      id: state.nextId++,
      flight: m.flight,
      seat,
      tier: chance(state, s.greenShare) ? 1 : 0,
      boardingPass: chance(state, s.passShare),
      fastPass: state.features.tags && chance(state, 1 / s.fastPassOneIn),
      carryOn: chance(state, balance.checkin.bagChance),
      stage: 'toCheckin',
      timer: balance.walk.entranceToCheckin,
      duration: balance.walk.entranceToCheckin,
      booth: -1,
      pos: 0,
      cabinPhase: 'walking',
      lineRank: 0,
      zoneKey: random(state),
    });
    state.arriveTimer += s.arrivalSeconds / state.tweaks.arrivals;
  }
}

/* ---------- 2. The terminal ---------- */

function setStage(p: Passenger, stage: Stage, seconds = 0): void {
  p.stage = stage;
  p.timer = seconds;
  p.duration = seconds;
}

/** Count a timer down. True once it reaches zero. */
function countDown(p: Passenger, dt: number): boolean {
  p.timer -= dt;
  return p.timer <= 0;
}

function earn(state: GameState, amount: number, kind: 'landing' | 'bags' | 'waiting'): void {
  state.cash += amount;
  if (kind === 'landing') state.stats.earnedLanding += amount;
  else if (kind === 'bags') state.stats.earnedBags += amount;
  else state.stats.earnedWaiting += amount;
}

function moveThroughTerminal(state: GameState, dt: number, s: Stats, byId: Map<number, Passenger>): void {
  const w = balance.walk;
  for (const p of state.passengers) {
    switch (p.stage) {
      case 'toCheckin':
        if (!countDown(p, dt)) break;
        if (p.boardingPass) {
          setStage(p, 'toSecurity', w.checkinToSecurity); // walk straight past the booths
        } else {
          setStage(p, 'checkinQueue');
          state.checkinQueue.push(p.id);
        }
        break;
      case 'checkin':
        if (!countDown(p, dt)) break;
        if (p.carryOn && chance(state, balance.checkin.checkBagChance)) {
          p.carryOn = false; // the bag disappears onto the belt, never to be seen again
          earn(state, s.bagFee * state.tweaks.income, 'bags');
        }
        setStage(p, 'toSecurity', w.checkinToSecurity);
        break;
      case 'toSecurity':
        if (!countDown(p, dt)) break;
        if (p.fastPass) {
          setStage(p, 'bypass', balance.security.bypassSeconds);
        } else {
          setStage(p, 'securityQueue');
          state.securityQueue.push(p.id);
        }
        break;
      case 'scanning':
      case 'bypass':
        if (countDown(p, dt)) setStage(p, 'toWaiting', w.securityToWaiting);
        break;
      case 'toWaiting':
        if (!countDown(p, dt)) break;
        setStage(p, 'outsideWaiting'); // let in below if there's room
        state.waitingQueue.push(p.id);
        break;
      case 'toZone':
        if (countDown(p, dt)) setStage(p, 'zoneBox');
        break;
      case 'toGate':
        if (countDown(p, dt)) joinGateLine(state, p, s, byId);
        break;
    }
  }

  // Free check-in booths take the next person in line.
  const busy = new Set(state.passengers.filter((p) => p.stage === 'checkin').map((p) => p.booth));
  for (let b = 0; b < s.checkinBooths && state.checkinQueue.length > 0; b++) {
    if (busy.has(b)) continue;
    const p = byId.get(state.checkinQueue.shift()!)!;
    setStage(p, 'checkin', balance.checkin.serviceSeconds);
    p.booth = b;
  }

  // The scanner takes the next person in line.
  if (state.securityQueue.length > 0 && !state.passengers.some((p) => p.stage === 'scanning')) {
    setStage(byId.get(state.securityQueue.shift()!)!, 'scanning', s.scanSeconds);
  }

  // The waiting area is open floor with a room limit. Whoever is outside
  // steps in, first come first served, while there's space.
  let inside = state.passengers.filter((p) => p.stage === 'waiting').length;
  while (inside < s.waitingRoom && state.waitingQueue.length > 0) {
    setStage(byId.get(state.waitingQueue.shift()!)!, 'waiting');
    inside++;
  }

  // Everyone inside spends a little money (drawn as a soft glow, not money pops).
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
 * it, and so on to the front, then the next sweep. Everyone is heading for
 * a row in front of the person ahead of them, so nobody has to climb past a
 * passenger stowing a bag, and several rows can stow at once.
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
    // Random order among people in the same row.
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

function runPlane(state: GameState, dt: number, s: Stats, watching: boolean, byId: Map<number, Passenger>): void {
  const plane = state.plane;

  // As soon as their plane is at the gate, people for this flight leave the
  // waiting area and stand in their zone's box, so every box is full before
  // zone 1 is called. Anyone who arrives later goes straight to their box.
  // Once zone 1 is called, nobody else joins a group: latecomers keep
  // waiting and take the next plane, and their seat on this one flies empty.
  if (plane.phase !== 'flying') {
    const closed = plane.phase === 'boarding' && plane.zonesCalled > 0;
    for (const p of state.passengers) {
      if (p.flight !== plane.flight) continue;
      if (closed) {
        if (p.stage !== 'zoneBox' && !isBoardingOrAboard(p)) rebook(state, p, s);
        continue;
      }
      if (p.stage !== 'waiting' && p.stage !== 'outsideWaiting') continue;
      if (p.stage === 'outsideWaiting') state.waitingQueue = state.waitingQueue.filter((id) => id !== p.id);
      setStage(p, 'toZone', balance.walk.waitingToZone);
    }
  }

  if (plane.phase === 'turnaround') {
    plane.timer -= dt;
    if (plane.timer <= 0) startBoarding(state);
    return;
  }

  if (plane.phase === 'flying') {
    plane.timer -= dt;
    if (plane.timer <= 0) land(state, s);
    return;
  }

  const g = balance.gate;
  const mine = state.passengers.filter((p) => p.flight === plane.flight);
  const inBox = (z: number) => mine.filter((p) => p.stage === 'zoneBox' && zoneOf(p, s) === z);

  // Call zone 1 once everyone who has reached the waiting area is in their
  // box. After that, call the next zone when the current zone's box is down
  // to its last few people.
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
        plane.scheduledDeparture = state.time + scheduleSeconds(s.planeRows * balance.plane.seatsPerRow);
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
      setStage(next, 'toGate', balance.walk.boxToLine);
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
  if (!scanning && state.gateLine.length > 0) {
    // A big crowd pushing at the desk slows the agent down. Smaller zones mean a smaller crowd.
    const g = balance.gate;
    const crowd = Math.max(0, state.gateLine.length - g.crowdFree);
    setStage(byId.get(state.gateLine.shift()!)!, 'gateScan', g.scanSeconds * (1 + g.crowdPenalty * crowd));
  }

  // Doors close once everyone in the boarding groups is in their seat.
  if (plane.zonesCalled > 0) {
    const group = state.passengers.filter((p) => p.flight === plane.flight && (p.stage === 'zoneBox' || isBoardingOrAboard(p)));
    if (group.length > 0 && group.every((p) => p.stage === 'seated')) depart(state, watching);
  }
}

/** Walking from a zone box to the desk, at the desk, or on the plane. */
function isBoardingOrAboard(p: Passenger): boolean {
  return p.stage === 'toZone' || p.stage === 'toGate' || p.stage === 'gateLine' || p.stage === 'gateScan' ||
    p.stage === 'cabin' || p.stage === 'seated';
}

/** Move a latecomer to the next flight with a free seat. Their old seat flies empty. */
function rebook(state: GameState, p: Passenger, s: Stats): void {
  const seats = s.planeRows * balance.plane.seatsPerRow;
  for (let f = p.flight + 1; ; f++) {
    const m = manifestFor(state, f, seats);
    if (m.unsold.length === 0) continue;
    p.seat = m.unsold.splice(Math.floor(random(state) * m.unsold.length), 1)[0];
    p.flight = f;
    p.lineRank = 0;
    state.stats.rebooked += 1;
    return;
  }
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
  plane.phase = 'boarding';
  plane.zonesCalled = 0;
  plane.releaseTimer = 0;
  plane.atGateSince = state.time;
  plane.boardingStartedAt = state.time;
  plane.scheduledDeparture = Number.MAX_SAFE_INTEGER; // set when zone 1 is called
  state.stats.jamThisFlight = 0;
}

function depart(state: GameState, watching: boolean): void {
  const plane = state.plane;
  const onTime = state.time <= plane.scheduledDeparture;
  plane.onTimeBonus = onTime && watching;
  plane.phase = 'flying';
  plane.timer = balance.flight.flightSeconds * state.tweaks.flight;
  const st = state.stats;
  st.lastOnTime = onTime;
  st.boardingTimes = [...st.boardingTimes, state.time - plane.boardingStartedAt].slice(-HISTORY);
  st.jamTimes = [...st.jamTimes, st.jamThisFlight].slice(-HISTORY);
}

/** The plane lands: pay the landing bonus, empty the cabin, get ready for the next flight. */
function land(state: GameState, s: Stats): void {
  const plane = state.plane;
  const aboard = state.passengers.filter((p) => p.flight === plane.flight && p.stage === 'seated');
  // Each passenger pays by tier, plus a fee for the size of the plane.
  let pay = aboard.reduce((sum, p) => sum + balance.tiers[p.tier].landingValue, 0);
  pay += plane.seats.length * balance.flight.feePerSeat;
  if (plane.onTimeBonus) pay *= s.onTimeMult;
  pay *= state.tweaks.income;
  earn(state, pay, 'landing');
  state.stats.lastPayout = pay;
  state.flightsLanded += 1;
  state.passengersServed += aboard.length;

  // No unloading: they're simply done.
  state.passengers = state.passengers.filter((p) => p.flight !== plane.flight);
  state.manifests = state.manifests.filter((m) => m.flight > plane.flight);
  plane.flight += 1;
  plane.seats = Array(s.planeRows * balance.plane.seatsPerRow).fill(null);
  plane.phase = 'turnaround';
  plane.timer = balance.gate.turnaroundSeconds;
}

/* ---------- 4. The jet bridge and cabin ---------- */

/**
 * Everyone on the jet bridge and in the aisle. Nobody can pass anyone:
 * a passenger stowing a bag, waiting for a neighbor or sitting down blocks
 * everyone behind them.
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

/** A window passenger whose aisle neighbor already sat down has to wait for them to stand up. */
function afterStowing(state: GameState, p: Passenger): void {
  const blocked = isWindow(p.seat) && state.plane.seats[neighborOf(p.seat)] != null;
  if (blocked) setCabinPhase(p, 'shuffle', balance.cabin.shuffleSeconds);
  else setCabinPhase(p, 'sitting', balance.cabin.sitSeconds);
}

function nextCabinStep(state: GameState, p: Passenger): void {
  if (p.cabinPhase === 'stowing') afterStowing(state, p);
  else if (p.cabinPhase === 'shuffle') setCabinPhase(p, 'sitting', balance.cabin.sitSeconds);
  else {
    setStage(p, 'seated');
    state.plane.seats[p.seat] = p.id;
  }
}

/* ---------- Plane size changes ---------- */

/**
 * Adding seats sells the new seats on every flight not yet flown. Removing
 * seats (only the dev panel can) sends their ticket holders home.
 */
export function syncPlaneSize(state: GameState, s: Stats): void {
  const seats = s.planeRows * balance.plane.seatsPerRow;
  const plane = state.plane;
  const old = plane.seats.length;
  if (seats === old) return;

  if (seats > old) {
    for (let i = old; i < seats; i++) plane.seats.push(null);
    for (const m of state.manifests) {
      if (m.flight === plane.flight && plane.phase === 'flying') continue; // already in the air
      for (let i = m.size; i < seats; i++) m.unsold.push(i);
      m.size = seats;
    }
    return;
  }

  const gone = new Set(state.passengers.filter((p) => p.seat >= seats).map((p) => p.id));
  state.passengers = state.passengers.filter((p) => !gone.has(p.id));
  state.checkinQueue = state.checkinQueue.filter((id) => !gone.has(id));
  state.securityQueue = state.securityQueue.filter((id) => !gone.has(id));
  state.waitingQueue = state.waitingQueue.filter((id) => !gone.has(id));
  state.gateLine = state.gateLine.filter((id) => !gone.has(id));
  plane.seats = plane.seats.slice(0, seats);
  for (const m of state.manifests) {
    m.size = Math.min(m.size, seats);
    m.unsold = m.unsold.filter((i) => i < seats);
  }
}
