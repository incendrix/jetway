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
import { balance } from '../src/data/balance.ts';
import { upgrades } from '../src/data/upgrades.ts';
import { advance, rowOf, zoneOf } from '../src/game/simulation.ts';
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
  play(s, 600);
  assert.ok(s.flightsLanded >= 5, `only ${s.flightsLanded} flights landed in 10 minutes`);
  assert.ok(s.cash > 0);
  assert.ok(s.stats.earnedLanding > 0 && s.stats.earnedBags > 0 && s.stats.earnedWaiting > 0);
  // Planes fly full unless someone missed the boarding groups and was moved to a later plane.
  assert.ok(s.passengersServed <= s.flightsLanded * 12);
  assert.ok(s.passengersServed >= s.flightsLanded * 12 * 0.8, `${s.passengersServed} served on ${s.flightsLanded} flights`);
  assert.equal(s.passengers.filter((p) => p.flight < s.plane.flight).length, 0, 'someone was left behind on an old flight');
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
  setLevel(s, 'planeRows', 5);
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

test('boarding-pass holders skip check-in and fast-pass holders skip the scanner line', () => {
  const s = newGame(4);
  setLevel(s, 'boardingPass', 10);
  setLevel(s, 'fastPass', 10);
  let passHolders = 0;
  let fastPasses = 0;
  play(s, 900, (st) => {
    const byId = new Map(st.passengers.map((p) => [p.id, p]));
    for (const id of st.checkinQueue) assert.ok(!byId.get(id)!.boardingPass, 'boarding-pass holder in check-in line');
    for (const p of st.passengers) {
      if (p.stage === 'checkin') assert.ok(!p.boardingPass, 'boarding-pass holder at a booth');
      if (p.stage === 'scanning') assert.ok(!p.fastPass, 'fast-pass holder in the scanner');
      if (p.stage === 'bypass') fastPasses++;
      if (p.boardingPass) passHolders++;
    }
    for (const id of st.securityQueue) assert.ok(!byId.get(id)!.fastPass, 'fast-pass holder in the scanner line');
  });
  assert.ok(passHolders > 0 && fastPasses > 0);
});

test('the waiting area never holds more people than its room limit', () => {
  const s = newGame(5);
  setLevel(s, 'planeRows', 5);
  const room = computeStats(s).waitingRoom;
  let sawOverflow = false;
  play(s, 900, (st) => {
    const inside = st.passengers.filter((p) => p.stage === 'waiting').length;
    assert.ok(inside <= room, `${inside} inside a room for ${room}`);
    if (st.passengers.some((p) => p.stage === 'outsideWaiting')) sawOverflow = true;
  });
  assert.ok(sawOverflow, 'a 32-seat plane should fill the starter waiting area');
});

test('zones are called in order, back of the plane first', () => {
  const s = newGame(6);
  setLevel(s, 'planeRows', 5);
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
  const back: Passenger = { ...s.passengers[0], seat: (stats.planeRows - 1) * 4 };
  assert.equal(zoneOf(back, stats), 0);
});

test('every zone box is filled before zone 1 is called, and boxes empty one at a time', () => {
  const s = newGame(12);
  setLevel(s, 'planeRows', 5);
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
      const reachedWaiting = zone2.filter((p) => ['waiting', 'outsideWaiting', 'toZone', 'zoneBox'].includes(p.stage));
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
  setLevel(s, 'planeRows', 5);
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
  // The order a player can buy them in: zones need stowing speed 8, and
  // back to front needs zones. Level 20 of stowing speed is the hump.
  const base = { planeRows: 5, checkinBooth: 2, scanner: 30, boardingPass: 20, arrivals: 30, stowSpeed: 8 };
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
    assert.ok(t < previous, `boarding got slower (${previous.toFixed(1)}s to ${t.toFixed(1)}s) at ${JSON.stringify(levels)}`);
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
  assert.ok(jam(5) > jam(0) * 2);
});

test('buying takes the cost, respects the max level and the requirements', () => {
  const s = newGame(10);
  assert.equal(buy(s, 'bagFee'), false, 'bought with no cash');
  s.cash = 1e15;
  assert.equal(canBuy(s, 'backToFront').ok, false, 'back to front needs zones first');
  const def = upgrades.find((u) => u.id === 'bagFee')!;
  const cost = upgradeCost(def, 0);
  assert.ok(buy(s, 'bagFee'));
  assert.equal(s.cash, 1e15 - cost);
  for (let i = 0; i < 50; i++) buy(s, 'bagFee');
  assert.equal(s.levels.bagFee, def.maxLevel);
  assert.equal(canBuy(s, 'zones').ok, false, 'zones need stowing speed first');
  for (let i = 0; i < 8; i++) assert.ok(buy(s, 'stowSpeed'));
  assert.ok(buy(s, 'zones'));
  assert.ok(buy(s, 'backToFront'));
});

test('only a few upgrades are open at the start, and buying opens more', () => {
  const s = newGame(14);
  s.cash = 1e15;
  const open = () => upgrades.filter((u) => isUnlocked(s, u)).map((u) => u.id);
  const start = open();
  assert.ok(start.length >= 2 && start.length <= 4, `start with a few open, got ${start.join(', ')}`);
  for (let i = 0; i < 3; i++) buy(s, 'bagFee');
  assert.ok(open().includes('arrivals'), 'three bag fee levels open the website');
  // Every upgrade can be reached by buying from what's open.
  for (let round = 0; round < 200; round++) for (const id of open()) buy(s, id);
  assert.equal(open().length, upgrades.length, 'every upgrade can eventually be unlocked');
});

test('changing the plane size mid-run keeps seats and tickets consistent', () => {
  const s = newGame(11);
  play(s, 120);
  setLevel(s, 'planeRows', 5);
  play(s, 300);
  assert.equal(s.plane.seats.length, 32);
  setLevel(s, 'planeRows', 0);
  play(s, 300, (st) => {
    assert.equal(st.plane.seats.length, 12);
    for (const p of st.passengers) assert.ok(p.seat < 12 && rowOf(p.seat) < 3);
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
