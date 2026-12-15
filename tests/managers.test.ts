/**
 * TESTS FOR THE MANAGERS GROUNDWORK
 *
 * Run them with `node --test tests/managers.test.ts` (Node 22 runs .ts
 * files directly, so there's nothing extra to install).
 *
 * They check the RULES of managers (hiring, training, when a move switches
 * on), not the placeholder numbers, so balancing config.ts won't break them.
 * The last test checks that the game itself doesn't use managers yet.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LAUNCH_SLOTS, MANAGERS, SLOT_TO_TAB, SLOT_TO_TOGGLE } from '../src/systems/managers/config.ts';
import {
  applyEffects,
  atStrength,
  canHire,
  costToMax,
  effectAt,
  hire,
  isUnlocked,
  managerById,
  managerEffects,
  moveIsOn,
  passiveAt,
  quietSnapshot,
  tabFor,
  threshold,
  train,
  trainingCost,
} from '../src/systems/managers/managers.ts';

const checkin = managerById('checkinMgr');
const security = managerById('securityMgr');
const waiting = managerById('waitingMgr');
const lots = { flightsFlown: 1e9, passengersServed: 1e9 };

test('every manager has its own id and its own slot', () => {
  assert.equal(new Set(MANAGERS.map((m) => m.id)).size, MANAGERS.length);
  assert.equal(new Set(MANAGERS.map((m) => m.slot)).size, MANAGERS.length, 'one manager per area');
});

test('every slot maps to an upgrade tab, and the table can be swapped', () => {
  for (const m of MANAGERS) assert.ok(tabFor(m.slot), `${m.id} has a tab`);
  for (const m of MANAGERS) assert.ok(SLOT_TO_TOGGLE[m.slot], `${m.id} has a toggle`);
  for (const s of LAUNCH_SLOTS) assert.ok(MANAGERS.some((m) => m.slot === s), `launch slot ${s} has a manager`);
  const merged = { ...SLOT_TO_TAB, checkin: 'terminal', security: 'terminal' };
  assert.equal(tabFor('checkin', merged), 'terminal');
  assert.equal(tabFor('security', merged), 'terminal');
});

test('an empty roster changes nothing', () => {
  const stats = { scanSeconds: 2, waitingIncomeMult: 1, stowSeconds: 4.5 };
  const busy = quietSnapshot({ checkinLine: 50, securityLine: 50, away: 1, gatesBoarding: 2, aisleJam: 5 });
  assert.deepEqual(managerEffects({}, busy), []);
  assert.deepEqual(applyEffects(stats, []), stats);
});

test('you hire once a manager is unlocked and you have the cash', () => {
  const early = { flightsFlown: checkin.unlock.atLeast - 1, passengersServed: 0 };
  assert.equal(isUnlocked(checkin, early), false);
  assert.equal(canHire(checkin, {}, early, 1e9).reason, 'Not unlocked yet');
  assert.equal(canHire(checkin, {}, lots, checkin.hireCost - 1).reason, 'Not enough cash');
  assert.equal(canHire(checkin, {}, lots, checkin.hireCost).ok, true);
  const roster = hire({}, checkin);
  assert.equal(roster.checkinMgr, 1);
  assert.equal(canHire(checkin, roster, lots, 1e9).reason, 'Already hired');
});

test('training goes up one level at a time and stops at the top', () => {
  let roster = train({}, checkin);
  assert.deepEqual(roster, {}, "can't train someone you haven't hired");
  roster = hire(roster, checkin);
  for (let i = 0; i < 50; i++) roster = train(roster, checkin);
  assert.equal(roster.checkinMgr, checkin.training.maxLevel);
});

test('each training level costs more than the one before', () => {
  for (const m of MANAGERS) {
    for (let level = 2; level < m.training.maxLevel; level++)
      assert.ok(trainingCost(m, level) > trainingCost(m, level - 1), `${m.id} level ${level}`);
    assert.ok(costToMax(m) > m.hireCost);
  }
});

test('the passive bonus grows with training', () => {
  // scanSeconds x0.97 a level: lower is faster.
  assert.ok(passiveAt(security, 5).amount < passiveAt(security, 1).amount);
  assert.ok(passiveAt(waiting, 5).amount > passiveAt(waiting, 1).amount);
});

test('the check-in manager opens a spare kiosk only when the line is long', () => {
  const roster = hire({}, checkin);
  const short = managerEffects(roster, quietSnapshot({ checkinLine: 2 }));
  const long = managerEffects(roster, quietSnapshot({ checkinLine: 20 }));
  assert.equal(short.some((e) => e.stat === 'spareKiosks'), false);
  assert.equal(long.some((e) => e.stat === 'spareKiosks'), true);
});

test('training makes a manager react sooner, but never below the floor', () => {
  const t1 = threshold(checkin.signature, 1)!;
  const t5 = threshold(checkin.signature, 5)!;
  const t10 = threshold(checkin.signature, 10)!;
  assert.ok(t5 < t1);
  assert.ok(t10 >= checkin.signature.sooner!.floor);
  assert.equal(moveIsOn(checkin.signature, 1, quietSnapshot({ checkinLine: t5 })), false);
  assert.equal(moveIsOn(checkin.signature, 5, quietSnapshot({ checkinLine: t5 })), true);
});

test('the security manager needs the fast lane, and an empty one', () => {
  const lvl = 3;
  const s = security.signature;
  assert.equal(moveIsOn(s, lvl, quietSnapshot({ securityLine: 30, fastLaneOwned: 0 })), false, 'no fast lane yet');
  assert.equal(moveIsOn(s, lvl, quietSnapshot({ securityLine: 30, fastLaneOwned: 1, fastLaneLine: 2 })), false, 'busy');
  assert.equal(moveIsOn(s, lvl, quietSnapshot({ securityLine: 30, fastLaneOwned: 1, fastLaneLine: 0 })), true);
});

test('away-only moves switch on only while away, and grow to their cap', () => {
  let roster = hire({}, waiting);
  const keep = (snap: ReturnType<typeof quietSnapshot>) =>
    managerEffects(roster, snap).find((e) => e.stat === 'awayWaitingKeep')?.amount;
  assert.equal(keep(quietSnapshot({ away: 0 })), undefined);
  assert.equal(keep(quietSnapshot({ away: 1 })), 0.5);
  for (let i = 0; i < 20; i++) roster = train(roster, waiting);
  assert.equal(keep(quietSnapshot({ away: 1 })), 0.95);
  // A shrinking effect (cabin bag help) stops at its cap from below.
  const bag = managerById('cabinMgr').signature.effects[0];
  assert.equal(effectAt(bag, 100).amount, bag.cap);
});

test('the mastery trick waits for the top training level', () => {
  let roster = hire({}, checkin);
  const rush = quietSnapshot({ gatesBoarding: 2 });
  const count = () => managerEffects(roster, rush).filter((e) => e.stat === 'checkinServiceSeconds').length;
  assert.equal(count(), 1, 'passive only');
  while (roster.checkinMgr < checkin.training.maxLevel) roster = train(roster, checkin);
  assert.equal(count(), 2, 'passive plus Rush hour');
});

test('a shared manager helps at half strength', () => {
  const [half] = atStrength([{ stat: 'scanSeconds', op: 'mul', amount: 0.9 }], 0.5);
  assert.ok(Math.abs(half.amount - 0.95) < 1e-9);
  const [halfAdd] = atStrength([{ stat: 'spareKiosks', op: 'add', amount: 1 }], 0.5);
  assert.equal(halfAdd.amount, 0.5);
});

test('applyEffects multiplies and adds, and leaves the original alone', () => {
  const before = { scanSeconds: 2 };
  const after = applyEffects(before, [
    { stat: 'scanSeconds', op: 'mul', amount: 0.5 },
    { stat: 'spareKiosks', op: 'add', amount: 1 },
  ]);
  assert.equal(before.scanSeconds, 2);
  assert.equal(after.scanSeconds, 1);
  assert.equal((after as Record<string, number>).spareKiosks, 1);
});

test('the game does not use managers yet (groundwork only)', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.ts')) files.push(p);
    }
  };
  walk('src');
  const outside = files.filter((f) => !f.includes(join('systems', 'managers')));
  for (const f of outside)
    assert.equal(readFileSync(f, 'utf8').includes('systems/managers'), false, `${f} imports managers`);
});
