/**
 * TESTS FOR THE GAME RULES
 *
 * Run them with `npm test`. Each test plays the real rules with no screen,
 * usually for some minutes of game time, and checks that something that
 * must always be true really is. If a change to the rules breaks one of
 * these, the test names the rule that broke.
 *
 * They use Node's built-in test runner (node:test), so there's nothing
 * extra to install.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balance, baseStats } from '../src/data/balance.ts';
import { rewards } from '../src/data/rewards.ts';
import { getTune, tuneList } from '../src/data/tunes.ts';
import { passLaneRoute, routeLength, scannerSpot, toCheckinRoute, toWaitingRoute, waitSpot } from '../src/game/routes.ts';
import { upgrades } from '../src/data/upgrades.ts';
import { advance, groupsClosed, isHeld, rowOf, seatsFor, zoneOf } from '../src/game/simulation.ts';
import { KIOSK_LINE, SPACING, securityLine, snakeRopes } from '../src/game/lines.ts';
import { buy, canBuy, isUnlocked, setLevel } from '../src/game/shop.ts';
import { newGame, type GameState, type Passenger } from '../src/game/state.ts';
import { computeStats, upgradeCost } from '../src/game/stats.ts';

const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Play `seconds` of game time in 0.5 second slices, calling `check` after each. */
function play(state: GameState, seconds: number, check?: (s: GameState) => void): void {
  for (let t = 0; t < seconds; t += 0.5) {
    advance(state, 0.5);
    check?.(state);
  }
}

/** Average boarding time over several seeds, with the given upgrade levels. */
function boardingTime(levels: Record<string, number>, minutes = 30): number {
  const times: number[] = [];
  for (let seed = 1; seed <= 5; seed++) {
    const s = newGame(seed);
    for (const [id, level] of Object.entries(levels)) setLevel(s, id, level);
    advance(s, minutes * 60);
    times.push(average(s.stats.boardingTimes.slice(-10)));
  }
  return average(times);
}

test('flights board, fly, land and pay', () => {
  const s = newGame(1);
  const seats = seatsFor(computeStats(s));
  play(s, 600);
  assert.ok(s.flightsLanded >= 5, `only ${s.flightsLanded} flights landed in 10 minutes`);
  assert.ok(s.cash > 0);
  assert.ok(s.stats.earnedLanding > 0 && s.stats.earnedBags > 0 && s.stats.earnedWaiting > 0);
  // Planes fly full unless someone missed the boarding groups and was moved to a later plane.
  assert.ok(s.passengersServed <= s.flightsLanded * seats);
  assert.ok(s.passengersServed >= s.flightsLanded * seats * 0.8, `${s.passengersServed} served on ${s.flightsLanded} flights`);
  assert.equal(s.passengers.filter((p) => p.flight !== 0 && p.flight < s.plane.flight).length, 0, 'someone was left behind on an old flight');
});

test('seats go to whoever has waited longest, whatever their color', () => {
  const s = newGame(15);
  setLevel(s, 'tier', 20);
  setLevel(s, 'arrivals', 30);
  let checked = 0;
  play(s, 900, (st) => {
    if (groupsClosed(st)) return;
    const seated = st.passengers.filter((p) => p.flight === st.plane.flight);
    const unseated = st.passengers.filter((p) => p.stage === 'waiting' && p.flight === 0);
    for (const q of unseated) {
      for (const p of seated) assert.ok(p.since <= q.since, `someone who arrived later got a seat first`);
      checked++;
    }
  });
  assert.ok(checked > 0, 'the waiting area should have people without seats yet');
});

test('nobody is served before they have walked up to the front of their line', () => {
  const s = newGame(16);
  setLevel(s, 'arrivals', 30);
  setLevel(s, 'planeRows', 2);
  let served = 0;
  const wasQueued = new Map<number, number>();
  // Small steps, so the last place we saw them is at most one step of walking from where they were served.
  const oneStep = getTune(s.tune).walkPace * 0.1;
  for (let t = 0; t < 600; t += 0.1) {
    advance(s, 0.1);
    const st = s;
    for (const p of st.passengers) {
      if (['checkinQueue', 'securityQueue', 'fastQueue', 'gateLine'].includes(p.stage)) wasQueued.set(p.id, p.lineDist);
      if ((p.stage === 'checkin' || p.stage === 'scanning' || p.stage === 'gateScan') && wasQueued.has(p.id)) {
        const last = wasQueued.get(p.id)!;
        assert.ok(last <= SPACING + oneStep + 0.01, `served from ${last.toFixed(1)} units back`);
        wasQueued.delete(p.id);
        served++;
      }
    }
  }
  assert.ok(served > 0);
});

test('every 10 watched landings give a Mile, and a full bar gives a skill point', () => {
  const s = newGame(18);
  play(s, 900);
  const pr = balance.progress;
  assert.ok(s.flightsLanded >= pr.xpPerSkillPoint, 'enough flights to earn a skill point');
  // Milestones reached along the way pay their own Miles on top (see rewards.test.ts).
  const milestoneMiles = [...rewards.milestones.flights.slice(0, s.milestones.flights), ...rewards.milestones.passengers.slice(0, s.milestones.passengers)]
    .reduce((sum, m) => sum + m.miles, 0);
  assert.equal((s.miles - milestoneMiles) * pr.landingsPerMile + s.mileLandings, s.flightsLanded);
  assert.ok(s.mileLandings < pr.landingsPerMile);
  assert.equal(s.skillPoints * pr.xpPerSkillPoint + s.xp, s.flightsLanded * pr.xpPerLanding);
  assert.ok(s.xp < pr.xpPerSkillPoint);
});

test('landings while nobody is watching give no Miles', () => {
  const s = newGame(18);
  advance(s, 900, { watching: false });
  assert.ok(s.flightsLanded > 10);
  // Only milestone Miles (like 10 flights landed), never landing Miles.
  const milestoneMiles = [...rewards.milestones.flights.slice(0, s.milestones.flights), ...rewards.milestones.passengers.slice(0, s.milestones.passengers)]
    .reduce((sum, m) => sum + m.miles, 0);
  assert.equal(s.miles, milestoneMiles);
  assert.equal(s.mileLandings, 0);
  assert.ok(s.skillPoints > 0, 'experience still counts');
});

test('the same seed plays out exactly the same', () => {
  const a = newGame(7);
  const b = newGame(7);
  advance(a, 900);
  advance(b, 900);
  assert.deepEqual(a, b);
});

test('nobody passes anyone on the jet bridge or in the aisle', () => {
  const s = newGame(2);
  setLevel(s, 'planeRows', 4);
  play(s, 900, (st) => {
    const cabin = st.passengers.filter((p) => p.stage === 'cabin').sort((x, y) => y.pos - x.pos);
    for (let i = 1; i < cabin.length; i++) {
      const gap = cabin[i - 1].pos - cabin[i].pos;
      assert.ok(gap >= balance.cabin.gapRows - 1e-6, `two passengers only ${gap.toFixed(2)} rows apart`);
    }
  });
});

test('a passenger keeps one color for the whole trip', () => {
  const s = newGame(3);
  setLevel(s, 'tier', 5);
  const firstSeen = new Map<number, number>();
  play(s, 600, (st) => {
    for (const p of st.passengers) {
      if (!firstSeen.has(p.id)) firstSeen.set(p.id, p.tier);
      assert.equal(p.tier, firstSeen.get(p.id), `passenger ${p.id} changed color`);
    }
  });
  const greens = [...firstSeen.values()].filter((t) => t === 1).length;
  assert.ok(greens > 0, 'tier upgrade should bring in some green passengers');
});

test('boarding-pass holders skip check-in and fast-pass holders use the fast lane once it is built', () => {
  const run = (fastLane: number) => {
    const s = newGame(4);
    setLevel(s, 'boardingPass', 10);
    setLevel(s, 'fastPass', 10);
    setLevel(s, 'fastLane', fastLane);
    let passHolders = 0;
    let inFastLane = 0;
    play(s, 900, (st) => {
      const byId = new Map(st.passengers.map((p) => [p.id, p]));
      for (const id of st.checkinQueue) assert.ok(!byId.get(id)!.boardingPass, 'boarding-pass holder in check-in line');
      for (const id of st.fastQueue) assert.ok(byId.get(id)!.fastPass, 'someone without a fast pass in the fast lane');
      for (const p of st.passengers) {
        if (p.stage === 'checkin') assert.ok(!p.boardingPass, 'boarding-pass holder at a kiosk');
        if (p.stage === 'scanning' && p.booth === 1) assert.ok(p.fastPass, 'fast lane scanner took someone without a pass');
        if (p.boardingPass) passHolders++;
      }
      inFastLane += st.fastQueue.length + st.passengers.filter((p) => p.stage === 'scanning' && p.booth === 1).length;
    });
    return { passHolders, inFastLane };
  };
  const without = run(0);
  const withLane = run(1);
  assert.ok(without.passHolders > 0);
  assert.equal(without.inFastLane, 0, 'nobody uses a fast lane that is not built');
  assert.ok(withLane.inFastLane > 0, 'fast-pass holders should use the fast lane once it is built');
});

test('the waiting area never holds more than its room, and a full room backs up security', () => {
  const s = newGame(5);
  setLevel(s, 'planeRows', 4);
  setLevel(s, 'arrivals', 40);
  setLevel(s, 'scanner', 30);
  setLevel(s, 'boardingPass', 10);
  const stats = computeStats(s);
  let heldAtScanner = 0;
  play(s, 900, (st) => {
    const inside = st.passengers.filter((p) => p.stage === 'waiting' || p.stage === 'toWaiting').length;
    assert.ok(inside <= stats.waitingRoom, `${inside} inside a room for ${stats.waitingRoom}`);
    const line = st.securityQueue.length + st.passengers.filter((p) => p.stage === 'toSecurity').length;
    assert.ok(line <= stats.securityPlaces, `${line} in a security line that holds ${stats.securityPlaces}`);
    // Nobody stands anywhere outside a line or a room.
    for (const p of st.passengers) assert.ok(!['outsideWaiting', 'bypass'].includes(p.stage as string));
    if (st.passengers.some((p) => p.stage === 'scanning' && isHeld(p))) heldAtScanner++;
  });
  assert.ok(heldAtScanner > 0, 'a busy airport should fill the waiting area and hold people at the scanner');
});

test('the plane unloads before anyone boards, and boarding waits for the boxes', () => {
  const s = newGame(13);
  setLevel(s, 'planeRows', 2);
  let sawUnloading = 0;
  play(s, 900, (st) => {
    if (st.plane.phase === 'unloading') {
      sawUnloading++;
      const boarding = st.passengers.filter((p) => p.flight === st.plane.flight && ['gateLine', 'gateScan', 'cabin', 'seated'].includes(p.stage));
      assert.equal(boarding.length, 0, 'someone boarded while the plane was still unloading');
    }
    if (st.plane.phase === 'boarding') {
      assert.ok(st.plane.arrivals.every((a) => a.phase === 'exit'), 'boarding started before everyone got off');
    }
  });
  assert.ok(sawUnloading > 0);
});

test('zones are called in order, back of the plane first', () => {
  const s = newGame(6);
  setLevel(s, 'planeRows', 4);
  setLevel(s, 'zone2', 1);
  setLevel(s, 'zones', 1);
  const stats = computeStats(s);
  let lastCalled = 0;
  play(s, 900, (st) => {
    if (st.plane.phase !== 'boarding') {
      lastCalled = 0;
      return;
    }
    assert.ok(st.plane.zonesCalled >= lastCalled, 'a zone was un-called');
    lastCalled = st.plane.zonesCalled;
    // Nobody from a zone that hasn't been called is walking to or waiting at the gate.
    for (const p of st.passengers) {
      if (p.flight !== st.plane.flight) continue;
      if (p.stage === 'toGate' || p.stage === 'gateLine') {
        assert.ok(zoneOf(p, stats) < st.plane.zonesCalled, 'someone boarded before their zone');
      }
    }
  });
  // Zone 0 is the back rows.
  const back: Passenger = { ...s.passengers[0], seat: (stats.planeRows - 1) * balance.plane.seatsPerRow };
  assert.equal(zoneOf(back, stats), 0);
});

test('every zone box is filled before zone 1 is called, and boxes empty one at a time', () => {
  const s = newGame(12);
  setLevel(s, 'planeRows', 4);
  setLevel(s, 'zone2', 1);
  setLevel(s, 'zones', 1);
  const stats = computeStats(s);
  let called = 0;
  let checked = 0;
  play(s, 900, (st) => {
    const mine = st.passengers.filter((p) => p.flight === st.plane.flight);
    if (st.plane.phase === 'boarding' && called === 0 && st.plane.zonesCalled === 1) {
      // When zone 1 is called, zone 2's people are already standing in their box.
      const zone2 = mine.filter((p) => zoneOf(p, stats) === 1);
      const boxed = zone2.filter((p) => ['zoneBox', 'toZone'].includes(p.stage));
      const reachedWaiting = zone2.filter((p) => ['waiting', 'toZone', 'zoneBox'].includes(p.stage));
      assert.equal(boxed.length, reachedWaiting.length, 'someone in zone 2 was still milling in the waiting area');
      if (boxed.length > 0) checked++;
    }
    called = st.plane.phase === 'boarding' ? st.plane.zonesCalled : 0;
    // Nobody leaves a box before their zone is called.
    for (const p of mine) {
      if (p.stage === 'toGate') assert.ok(zoneOf(p, stats) < st.plane.zonesCalled, 'left the box too early');
    }
  });
  assert.ok(checked > 0, 'zone 2 should have people waiting in its box when zone 1 is called');
});

test('back to front: each passenger heads for a row in front of the one ahead, within a sweep', () => {
  const s = newGame(8);
  setLevel(s, 'planeRows', 4);
  setLevel(s, 'zone2', 1);
  setLevel(s, 'zones', 1);
  setLevel(s, 'backToFront', 1);
  const stats = computeStats(s);
  play(s, 900, (st) => {
    const byId = new Map(st.passengers.map((p) => [p.id, p]));
    const line = st.gateLine.map((id) => byId.get(id)!);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      // The line is always sorted: earlier zone first, then by place in line.
      assert.ok(
        zoneOf(a, stats) < zoneOf(b, stats) || (zoneOf(a, stats) === zoneOf(b, stats) && a.lineRank <= b.lineRank),
        'gate line out of order',
      );
    }
  });
});

test('every upgrade on the path to the hump makes boarding faster, never slower', () => {
  // The order a player can buy them in: the third zone needs the second and a 6-row plane, and
  // back to front needs zones. Level 20 of stowing speed is the hump.
  const base = { planeRows: 4, zone2: 1, scanner: 30, boardingPass: 20, arrivals: 30, stowSpeed: 8, waitingRoom: 10 };
  const path = [
    base,
    { ...base, zones: 1 },
    { ...base, zones: 1, backToFront: 1 },
    { ...base, zones: 1, backToFront: 1, stowSpeed: 20 },
    { ...base, zones: 1, backToFront: 1, stowSpeed: 20, walkSpeed: 20 },
  ];
  let previous = Infinity;
  for (const levels of path) {
    const t = boardingTime(levels);
    // 2% of room for chance: on a 6-row plane with 3 zones, back to front inside a zone
    // only sorts 2 rows, so it barely changes anything yet (noted for balancing).
    assert.ok(t < previous * 1.02, `boarding got slower (${previous.toFixed(1)}s to ${t.toFixed(1)}s) at ${JSON.stringify(levels)}`);
    previous = t;
  }
});

test('adding seats makes the jam worse, as the plan intends', () => {
  const jam = (rows: number) => {
    const s = newGame(9);
    setLevel(s, 'planeRows', rows);
    setLevel(s, 'checkinBooth', 2);
    advance(s, 1800);
    return average(s.stats.jamTimes.slice(-10));
  };
  assert.ok(jam(4) > jam(0) * 2);
});

test('buying takes the cost, respects the max level and the requirements', () => {
  const s = newGame(10);
  assert.equal(buy(s, 'scanner'), false, 'bought with no cash');
  s.cash = 1e15;
  assert.equal(canBuy(s, 'backToFront').ok, false, 'back to front needs zones first');
  assert.equal(canBuy(s, 'bagFee').ok, false, 'bag fee needs the scanner and walking speed first');
  const def = upgrades.find((u) => u.id === 'scanner')!;
  const cost = upgradeCost(def, 0);
  assert.ok(buy(s, 'scanner'));
  assert.equal(s.cash, 1e15 - cost);
  assert.ok(buy(s, 'walkSpeed'));
  assert.ok(buy(s, 'bagFee'));
  assert.ok(buy(s, 'stowSpeed'));
  assert.ok(buy(s, 'arrivals'));
  assert.ok(buy(s, 'boardingPass'));
  const stretch = upgrades.find((u) => u.id === 'planeRows')!;
  for (let i = 0; i < 10; i++) buy(s, 'planeRows');
  assert.equal(s.levels.planeRows, stretch.maxLevel);
  assert.equal(canBuy(s, 'zones').ok, false, 'the third zone needs the second first');
  assert.ok(buy(s, 'zone2'));
  assert.ok(buy(s, 'zones'));
  assert.ok(buy(s, 'backToFront'));
});

test('the plane starts with one boarding zone; the second opens after the first stretch', () => {
  const s = newGame(17);
  s.cash = 1e15;
  assert.equal(computeStats(s).zones, 1);
  const zone2 = upgrades.find((u) => u.id === 'zone2')!;
  assert.equal(isUnlocked(s, zone2), false);
  setLevel(s, 'planeRows', 1);
  assert.equal(isUnlocked(s, zone2), true, 'stretching the plane opens the second zone');
  assert.equal(computeStats(s).zones, 1, 'opening it is not owning it');
  assert.ok(buy(s, 'zone2'));
  assert.equal(computeStats(s).zones, 2);
});

test('only a few upgrades are open at the start, and buying opens more', () => {
  const s = newGame(14);
  s.cash = 1e15;
  const open = () => upgrades.filter((u) => isUnlocked(s, u)).map((u) => u.id);
  const start = open();
  assert.ok(start.length >= 2 && start.length <= 4, `start with a few open, got ${start.join(', ')}`);
  assert.ok(!start.includes('bagFee'));
  buy(s, 'scanner');
  buy(s, 'walkSpeed');
  assert.ok(open().includes('bagFee'), 'the scanner and walking speed open the bag fee');
  // Every upgrade can be reached by buying from what's open.
  for (let round = 0; round < 200; round++) for (const id of open()) buy(s, id);
  assert.equal(open().length, upgrades.length, 'every upgrade can eventually be unlocked');
});

test('changing the plane size mid-run keeps seats and tickets consistent', () => {
  const s = newGame(11);
  const per = balance.plane.seatsPerRow;
  play(s, 120);
  setLevel(s, 'planeRows', 4);
  play(s, 300);
  assert.equal(s.plane.seats.length, 6 * per);
  setLevel(s, 'planeRows', 0);
  play(s, 300, (st) => {
    assert.equal(st.plane.seats.length, 2 * per);
    for (const p of st.passengers) assert.ok(p.seat < 2 * per && rowOf(p.seat) < 2);
    for (const a of st.plane.arrivals) assert.ok(a.seat < 2 * per);
  });
  assert.ok(s.flightsLanded > 3);
});

test('the on-time bonus only pays while watching', () => {
  const run = (watching: boolean) => {
    const s = newGame(12);
    setLevel(s, 'onTime', 40);
    for (let t = 0; t < 1200; t++) advance(s, 0.5, { watching });
    return s.stats.earnedLanding;
  };
  assert.ok(run(true) > run(false) * 1.5);
});

test('the game opens balanced: a full first plane, someone at each desk, a couple to spare', () => {
  const s = newGame(4);
  advance(s, 0.2);
  const at = (stage: string) => s.passengers.filter((p) => p.stage === stage).length;
  assert.equal(at('waiting') + at('toZone'), getTune(s.tune).opening.waiting);
  assert.equal(at('checkin'), getTune(s.tune).opening.atKiosk);
  assert.equal(at('scanning'), getTune(s.tune).opening.atScanner);
  const seats = seatsFor(computeStats(s));
  while (s.flightsLanded < 1) advance(s, 0.5);
  assert.equal(s.passengersServed, seats, 'the first plane leaves full');
});

test('people walk in steadily, not in batches', () => {
  const s = newGame(6);
  const seen = new Set(s.passengers.map((p) => p.id));
  advance(s, 0.2); // the opening crowd
  for (const p of s.passengers) seen.add(p.id);
  const perTenSeconds: number[] = [];
  for (let w = 0; w < 18; w++) {
    let n = 0;
    for (let t = 0; t < 10; t += 0.5) {
      advance(s, 0.5);
      for (const p of s.passengers) if (!seen.has(p.id)) (seen.add(p.id), n++);
    }
    perTenSeconds.push(n);
  }
  const total = perTenSeconds.reduce((a, b) => a + b, 0);
  const expected = 180 / getTune(s.tune).arrivalSeconds;
  assert.ok(total > expected * 0.6 && total < expected * 1.4, `${total} walked in over 3 minutes`);
  assert.ok(Math.max(...perTenSeconds) <= 4, `a batch: ${perTenSeconds.join(' ')}`);
});

test('everyone steps in at the back of a snake and walks it to the front', () => {
  const s = newGame(8);
  let checked = 0;
  play(s, 300, (st) => {
    for (const p of st.passengers) {
      if (p.stage === 'toCheckin' && !p.boardingPass) {
        assert.equal(p.lineDist, KIOSK_LINE.length);
        checked++;
      }
    }
  });
  assert.ok(checked > 0);
});

test('the ropes close each snake and never cut across its path', () => {
  for (const line of [KIOSK_LINE, securityLine(96), securityLine(144)]) {
    const ropes = snakeRopes(line);
    assert.ok(ropes.length >= 5);
    // Walk the path and check no rope comes closer than a step to it.
    for (let d = 0; d <= line.length; d += 1) {
      const p = line.at(d);
      for (const [x1, y1, x2, y2] of ropes) {
        const len2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
        const k = Math.max(0, Math.min(1, ((p.x - x1) * (x2 - x1) + (p.y - y1) * (y2 - y1)) / len2));
        const dist = Math.hypot(p.x - (x1 + k * (x2 - x1)), p.y - (y1 + k * (y2 - y1)));
        assert.ok(dist > 3, `a rope at ${x1},${y1}-${x2},${y2} cuts the path at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
      }
    }
    // Every lane has a rope above and below it.
    const ys = new Set(line.pts.map((q) => q.y));
    for (const y of ys) {
      if (![...line.pts].some((q, i) => i > 0 && line.pts[i - 1].y === y && q.y === y)) continue;
      assert.ok(ropes.some(([, a, , b]) => a === b && Math.abs(a - (y - 9)) < 0.01), `no rope above lane ${y}`);
      assert.ok(ropes.some(([, a, , b]) => a === b && Math.abs(a - (y + 9)) < 0.01), `no rope below lane ${y}`);
    }
  }
});

test('with the pairs style, a pair at the front checks in together', () => {
  const s = newGame(10);
  s.flow = 'pairs';
  let together = 0;
  play(s, 600, (st) => {
    for (const p of st.passengers) {
      if (p.stage === 'checkin' && p.second) {
        const partner = st.passengers.find((q) => q.id === p.pair)!;
        assert.equal(partner.stage, 'checkin');
        assert.equal(partner.booth, p.booth);
        together++;
      }
    }
  });
  assert.ok(together > 0, 'no pair was served together');
});

test('every walk takes as long as its route at one walking pace', () => {
  const s = newGame(21);
  const pace = getTune(s.tune).walkPace;
  const seen = new Map<number, string>();
  let checked = 0;
  for (let t = 0; t < 400; t += 0.1) {
    advance(s, 0.1);
    for (const p of s.passengers) {
      if (seen.get(p.id) === p.stage) continue;
      seen.set(p.id, p.stage);
      if (p.stage === 'toCheckin' && !p.pair) {
        const route = p.boardingPass ? passLaneRoute() : toCheckinRoute();
        assert.ok(Math.abs(p.duration - routeLength(route) / pace) < 0.01, 'walk to check-in');
        checked++;
      }
      if (p.stage === 'toWaiting') {
        const route = toWaitingRoute(scannerSpot(p.booth), p.booth, waitSpot(p.id));
        assert.ok(Math.abs(p.duration - routeLength(route) / pace) < 0.01, 'walk to the waiting area');
        checked++;
      }
    }
  }
  assert.ok(checked > 10);
});

test('every flow tune opens with its own crowd and fills the first plane', () => {
  for (const t of tuneList) {
    const s = newGame(5);
    s.tune = t.id;
    s.flow = t.flow;
    advance(s, 0.2);
    const at = (stage: string) => s.passengers.filter((p) => p.stage === stage).length;
    assert.equal(at('waiting') + at('toZone'), t.opening.waiting, t.id);
    assert.equal(at('checkin'), t.opening.atKiosk, t.id);
    assert.equal(at('checkinQueue'), t.opening.inKioskLine, t.id);
    assert.equal(at('securityQueue'), t.opening.inSecurityLine, t.id);
    assert.equal(computeStats(s).arrivalSeconds, t.arrivalSeconds, t.id);
    const seats = seatsFor(computeStats(s));
    while (s.flightsLanded < 1) advance(s, 0.5);
    assert.equal(s.passengersServed, seats, `${t.id}: the first plane leaves full`);
  }
});
