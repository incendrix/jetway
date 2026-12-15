/**
 * STATS: the numbers in effect right now.
 *
 * Start from `baseStats` (balance.ts), apply every upgrade level you own
 * (upgrades.ts), then the dev panel's tweaks. The rules always ask this
 * file for numbers, never the upgrade levels directly, so there is exactly
 * one place where "what does level 3 do?" is worked out.
 */
import { balance, baseStats, type StatKey } from '../data/balance.ts';
import { upgrades, type Effect, type UpgradeDef } from '../data/upgrades.ts';
import type { GameState } from './state.ts';

export type Stats = Record<StatKey, number>;

function apply(value: number, effect: Effect, times: number): number {
  return effect.op === 'add' ? value + effect.amount * times : value * effect.amount ** times;
}

/** Work out every stat from upgrade levels. Pass `levelsOverride` to ask "what if". */
export function computeStats(state: GameState, levelsOverride?: Record<string, number>): Stats {
  const levels = levelsOverride ?? state.levels;
  const s: Stats = { ...baseStats };
  for (const u of upgrades) {
    const level = levels[u.id] ?? 0;
    if (level <= 0) continue;
    for (const e of u.effects) s[e.stat] = apply(s[e.stat], e, level);
    if (u.hump && level >= u.hump.level) s[u.hump.effect.stat] = apply(s[u.hump.effect.stat], u.hump.effect, 1);
  }

  // Dev panel tweaks.
  s.walkRowsPerSecond *= state.tweaks.walk;
  s.stowSeconds *= state.tweaks.stow;

  // Keep everything in a sensible range.
  s.passShare = clamp(s.passShare, 0, 1);
  s.greenShare = clamp(s.greenShare, 0, 1);
  s.fastPassOneIn = Math.max(2, s.fastPassOneIn);
  s.checkinBooths = Math.max(1, Math.round(s.checkinBooths));
  s.planeRows = Math.max(1, Math.round(s.planeRows));
  s.zones = clamp(Math.round(s.zones), 1, s.planeRows);
  return s;
}

/** Seats on the plane with the current upgrades. */
export function seatCount(state: GameState): number {
  return computeStats(state).planeRows * balance.plane.seatsPerRow;
}

/** What the next level of an upgrade costs. */
export function upgradeCost(def: UpgradeDef, level: number): number {
  return Math.round(def.cost.base * def.cost.growth ** level);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
