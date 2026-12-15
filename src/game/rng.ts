/**
 * RANDOM NUMBERS
 *
 * Math.random() gives different results every time, which makes bugs hard
 * to repeat and balance tests hard to compare. Instead the game keeps its
 * own "seed" number in the saved state. The same seed always gives the
 * same sequence of random numbers, so the same run can be replayed exactly.
 *
 * This is a small, well-known generator called mulberry32.
 */

export interface HasSeed {
  rng: number;
}

/** A random number from 0 (included) to 1 (not included). Moves the seed on. */
export function random(state: HasSeed): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** True with the given chance (0.25 = a 25% chance). */
export function chance(state: HasSeed, probability: number): boolean {
  return random(state) < probability;
}

/** A fresh seed for a new game. */
export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
