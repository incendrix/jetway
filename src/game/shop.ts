/**
 * SHOP: buying upgrades.
 *
 * The upgrade list itself is data (src/data/upgrades.ts). This file only
 * checks you can afford a level, takes the money and records the level.
 * The new numbers take effect on the next tick, because the rules always
 * work them out fresh from the levels (see stats.ts).
 */
import { upgradeById, type Requirement, type UpgradeDef } from '../data/upgrades.ts';
import type { GameState } from './state.ts';
import { upgradeCost } from './stats.ts';

export type BuyCheck =
  | { ok: true; cost: number }
  | { ok: false; reason: 'maxed' | 'cash' | 'locked' | 'unknown'; cost: number };

export function levelOf(state: GameState, def: UpgradeDef): number {
  return state.levels[def.id] ?? 0;
}

/** The first requirement not met yet, or undefined once the upgrade is unlocked. */
export function missingRequirement(state: GameState, def: UpgradeDef): Requirement | undefined {
  return def.requires?.find((r) => (state.levels[r.id] ?? 0) < r.level);
}

export function isUnlocked(state: GameState, def: UpgradeDef): boolean {
  return missingRequirement(state, def) === undefined;
}

export function canBuy(state: GameState, id: string): BuyCheck {
  const def = upgradeById(id);
  if (!def) return { ok: false, reason: 'unknown', cost: 0 };
  const level = levelOf(state, def);
  const cost = upgradeCost(def, level);
  if (level >= def.maxLevel) return { ok: false, reason: 'maxed', cost };
  if (!isUnlocked(state, def)) return { ok: false, reason: 'locked', cost };
  if (state.cash < cost) return { ok: false, reason: 'cash', cost };
  return { ok: true, cost };
}

/** Buy one level. Returns true if it went through. */
export function buy(state: GameState, id: string): boolean {
  const check = canBuy(state, id);
  if (!check.ok) return false;
  state.cash -= check.cost;
  state.levels[id] = (state.levels[id] ?? 0) + 1;
  return true;
}

/** Set a level for free. Only the dev panel and the simulator use this. */
export function setLevel(state: GameState, id: string, level: number): void {
  const def = upgradeById(id);
  if (!def) return;
  state.levels[id] = Math.max(0, Math.min(def.maxLevel, Math.round(level)));
}
