/**
 * FLOW TUNES (pilots, Dec 16)
 *
 * A flow tune is a set of starting numbers for how people move through the
 * airport: how often they walk in, how long the kiosk and scanner take, how
 * fast everyone walks, how big the waiting area is, and who is already in
 * the terminal when it opens. Upgrades build on top of these.
 *
 * Each tune was picked from many test runs (tools/flowlab.ts) so the first
 * few minutes are calm but not perfect, and the first real jam shows up
 * after a couple of rounds of upgrades. They differ in WHICH jam shows up
 * first, so you can feel which start you like. Switch between them in the
 * developer panel; switching starts the run again.
 *
 * Plain data: change a number, save, and the game reloads.
 */
import type { FlowStyle } from '../game/state.ts';

export interface FlowTune {
  id: string;
  /** Shown on the developer panel's button. */
  label: string;
  /** One line about what this start feels like. */
  blurb: string;
  /** How uneven serving is: see FlowStyle in state.ts. */
  flow: FlowStyle;
  /** On average a new traveller walks in every this many seconds. */
  arrivalSeconds: number;
  /** Seconds a kiosk takes per passenger, on average. */
  kioskSeconds: number;
  /** Seconds the security scanner takes per passenger, on average. */
  scanSeconds: number;
  /** Walking pace in layout units a second (the walking speed upgrade speeds it up). */
  walkPace: number;
  /** People the waiting area holds at the start. */
  waitingRoom: number;
  /** Who is already in the terminal when it opens. */
  opening: { waiting: number; atKiosk: number; atScanner: number; firstArrivalSeconds: number };
}

/** The tunes the developer panel offers, in order. */
export const tuneList: FlowTune[] = [
  {
    id: 'before',
    label: 'Before tonight',
    blurb: 'The Dec 15 numbers with the new walking: security backs up around minute 25.',
    flow: 'quick',
    arrivalSeconds: 9,
    kioskSeconds: 5,
    scanSeconds: 2,
    walkPace: 45,
    waitingRoom: 30,
    opening: { waiting: 6, atKiosk: 1, atScanner: 1, firstArrivalSeconds: 2 },
  },
];

export const DEFAULT_TUNE = 'before';

const tunes = new Map<string, FlowTune>(tuneList.map((t) => [t.id, t]));

/** The tune with this id, or the default one. */
export function getTune(id: string | undefined): FlowTune {
  return tunes.get(id ?? DEFAULT_TUNE) ?? tunes.get(DEFAULT_TUNE)!;
}

/** Add a tune by hand (the test bench uses this to try many). */
export function registerTune(t: FlowTune): void {
  tunes.set(t.id, t);
}
