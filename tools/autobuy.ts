/**
 * A STAND-IN PLAYER for the simulator and the flow lab.
 *
 * Buys upgrades like a player might: anything new first (when it costs no
 * more than twice the cheapest), otherwise the cheapest level, and saves up
 * for something new that's almost affordable. It's a rough guide to how
 * fast upgrades come, not a perfect player.
 */
import { upgrades } from '../src/data/upgrades.ts';
import { buy, canBuy } from '../src/game/shop.ts';
import type { GameState } from '../src/game/state.ts';

/** Buy at most one upgrade now. Returns its id if something was bought. */
export function autoBuy(state: GameState): string | undefined {
  // A new upgrade counts as half price when choosing: players like to try new things.
  const weight = (id: string, cost: number) => ((state.levels[id] ?? 0) === 0 ? cost / 2 : cost);
  const pick = upgrades
    .map((u) => ({ u, check: canBuy(state, u.id) }))
    .filter((x) => x.check.ok)
    .sort((a, b) => weight(a.u.id, a.check.cost) - weight(b.u.id, b.check.cost))[0];
  if (!pick) return undefined;
  // Save up for something new that's almost affordable instead of buying another cheap level.
  const saving = upgrades.some(
    (u) =>
      (state.levels[u.id] ?? 0) === 0 &&
      canBuy(state, u.id).reason === 'cash' &&
      canBuy(state, u.id).cost <= pick.check.cost * 2 &&
      (state.levels[pick.u.id] ?? 0) > 0,
  );
  if (saving) return undefined;
  buy(state, pick.u.id);
  return pick.u.id;
}
