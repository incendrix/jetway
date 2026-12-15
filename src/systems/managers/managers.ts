/**
 * MANAGERS: the rules.
 *
 * Small, plain functions with no screen and no game loop, so they are easy to
 * test and easy to wire in later. Nothing in the game calls them yet.
 *
 * How it will plug in later (not done here):
 *   1. The game keeps a Roster (manager id -> training level) in its save.
 *   2. Each tick it fills in a Snapshot (line lengths, away or watching).
 *   3. computeStats() asks managerEffects(roster, snapshot) for a list of
 *      effects and applies them with applyEffects(), right after upgrades.
 */
import { MANAGERS, SHARED_STRENGTH, SLOT_TO_TAB } from './config.ts';
import type {
  Condition,
  GrowingEffect,
  ManagerDef,
  ManagerEffect,
  ManagerSlot,
  Move,
  Progress,
  Roster,
  Snapshot,
} from './types.ts';

/** Look a manager up by id. Throws on a typo so mistakes show up at once. */
export function managerById(id: string, defs: ManagerDef[] = MANAGERS): ManagerDef {
  const def = defs.find((d) => d.id === id);
  if (!def) throw new Error(`No manager with id "${id}"`);
  return def;
}

/** Training level you own. 0 = not hired. */
export function levelOf(roster: Roster, id: string): number {
  return roster[id] ?? 0;
}

/** Has the running count reached this manager's unlock? */
export function isUnlocked(def: ManagerDef, progress: Progress): boolean {
  return progress[def.unlock.count] >= def.unlock.atLeast;
}

/** Why you can or can't hire right now, in plain words. */
export function canHire(
  def: ManagerDef,
  roster: Roster,
  progress: Progress,
  cash: number,
): { ok: boolean; reason: string } {
  if (levelOf(roster, def.id) > 0) return { ok: false, reason: 'Already hired' };
  if (!isUnlocked(def, progress)) return { ok: false, reason: 'Not unlocked yet' };
  if (cash < def.hireCost) return { ok: false, reason: 'Not enough cash' };
  return { ok: true, reason: '' };
}

/** Hire: returns a NEW roster with the manager at level 1 (the old one is untouched). */
export function hire(roster: Roster, def: ManagerDef): Roster {
  if (levelOf(roster, def.id) > 0) return roster;
  return { ...roster, [def.id]: 1 };
}

/** Cost to train from `level` to `level + 1`. Level 1 -> 2 costs `base`. */
export function trainingCost(def: ManagerDef, level: number): number {
  return Math.round(def.training.base * def.training.growth ** (level - 1));
}

/** Hire plus every training level, all the way to the top. */
export function costToMax(def: ManagerDef): number {
  let total = def.hireCost;
  for (let level = 1; level < def.training.maxLevel; level++) total += trainingCost(def, level);
  return total;
}

/** Train one level: returns a NEW roster. Does nothing if not hired or already at the top. */
export function train(roster: Roster, def: ManagerDef): Roster {
  const level = levelOf(roster, def.id);
  if (level <= 0 || level >= def.training.maxLevel) return roster;
  return { ...roster, [def.id]: level + 1 };
}

/** The line length that sets off a move, after training made the manager react sooner. */
export function threshold(move: Move, level: number): number | undefined {
  const first = move.when[0];
  if (first?.atLeast === undefined) return undefined;
  if (!move.sooner) return first.atLeast;
  const shifted = Math.round(first.atLeast - move.sooner.perLevel * (level - 1));
  return Math.max(move.sooner.floor, shifted);
}

function conditionMet(c: Condition, value: number, atLeast = c.atLeast): boolean {
  if (atLeast !== undefined && value < atLeast) return false;
  if (c.atMost !== undefined && value > c.atMost) return false;
  return true;
}

/** Is this move switched on right now? An empty `when` means always. */
export function moveIsOn(move: Move, level: number, snap: Snapshot): boolean {
  return move.when.every((c, i) =>
    conditionMet(c, snap[c.watch], i === 0 ? (threshold(move, level) ?? c.atLeast) : c.atLeast),
  );
}

/** The size of a growing effect at this training level. */
export function effectAt(e: GrowingEffect, level: number): ManagerEffect {
  let amount = e.amount + (e.perLevel ?? 0) * (level - 1);
  if (e.cap !== undefined) amount = (e.perLevel ?? 0) < 0 ? Math.max(e.cap, amount) : Math.min(e.cap, amount);
  return { stat: e.stat, op: e.op, amount: Math.round(amount * 1e6) / 1e6 };
}

/** The always-on bonus at this level, rolled into one effect (like `level` upgrade levels). */
export function passiveAt(def: ManagerDef, level: number): ManagerEffect {
  const p = def.passive;
  const amount = p.op === 'mul' ? p.amount ** level : p.amount * level;
  return { stat: p.stat, op: p.op, amount };
}

/**
 * Every effect your managers bring at this moment: each hired manager's
 * passive, plus its signature move and mastery trick when they are switched on.
 * An empty roster gives an empty list, so the game is unchanged.
 */
export function managerEffects(roster: Roster, snap: Snapshot, defs: ManagerDef[] = MANAGERS): ManagerEffect[] {
  const out: ManagerEffect[] = [];
  for (const def of defs) {
    const level = Math.min(levelOf(roster, def.id), def.training.maxLevel);
    if (level <= 0) continue;
    out.push(passiveAt(def, level));
    if (moveIsOn(def.signature, level, snap)) for (const e of def.signature.effects) out.push(effectAt(e, level));
    if (level >= def.training.maxLevel && moveIsOn(def.mastery, level, snap))
      for (const e of def.mastery.effects) out.push(effectAt(e, level));
  }
  return out;
}

/**
 * Weaken effects, for a manager helping at a second airport. strength 0.5 =
 * half: an 'add' of +10 becomes +5, a 'mul' of x0.9 (10% faster) becomes x0.95.
 */
export function atStrength(effects: ManagerEffect[], strength: number = SHARED_STRENGTH): ManagerEffect[] {
  return effects.map((e) => ({
    ...e,
    amount: e.op === 'add' ? e.amount * strength : 1 + (e.amount - 1) * strength,
  }));
}

/**
 * Apply effects to a set of stats and return a NEW set (the old one is not
 * changed). A stat that isn't there yet starts at 0 for 'add' and 1 for 'mul'.
 */
export function applyEffects<S extends Record<string, number>>(stats: S, effects: ManagerEffect[]): S {
  const out: Record<string, number> = { ...stats };
  for (const e of effects) {
    const start = out[e.stat] ?? (e.op === 'add' ? 0 : 1);
    out[e.stat] = e.op === 'add' ? start + e.amount : start * e.amount;
  }
  return out as S;
}

/** Which upgrade tab a manager is hired in (see SLOT_TO_TAB in config.ts). */
export function tabFor(slot: ManagerSlot, table: Record<ManagerSlot, string> = SLOT_TO_TAB): string {
  return table[slot];
}

/** A quiet airport, for tests and for "what if" screens. */
export function quietSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    checkinLine: 0,
    securityLine: 0,
    fastLaneLine: 0,
    fastLaneOwned: 0,
    waitingCount: 0,
    gatesBoarding: 0,
    aisleJam: 0,
    away: 0,
    ...overrides,
  };
}
