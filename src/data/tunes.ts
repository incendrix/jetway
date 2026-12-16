/**
 * FLOW TUNES (pilots, Dec 16)
 *
 * A flow tune is a set of starting numbers for how people move through the
 * airport: how often they walk in, how long the kiosk and scanner take, how
 * fast everyone walks, how big the waiting area is, and who is already in
 * the terminal when it opens. Upgrades build on top of these.
 *
 * Each tune was picked from many test runs (tools/flowlab.ts for the opening,
 * tools/daylab.ts for the first hour and day) so the first few minutes are
 * calm but not perfect, the first real jam shows up after a couple of rounds
 * of upgrades, and it clears once the player buys the fix. They differ in WHICH jam shows up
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
  /**
   * Who is already in the terminal when it opens: in the waiting area, at
   * the kiosk, at the scanner, standing at the front of the check-in and
   * security lines, and how soon the first new traveller walks in.
   */
  opening: {
    waiting: number;
    atKiosk: number;
    atScanner: number;
    inKioskLine: number;
    inSecurityLine: number;
    firstArrivalSeconds: number;
  };
}

/** The tunes the developer panel offers, in order. */
export const tuneList: FlowTune[] = [
  {
    id: 'security',
    label: '1: Security backs up',
    blurb:
      'Busy scanner from the start. Around minute 15 to 20 the waiting area fills and the security line backs up. Security stays the jam for 2 to 3 hours of upgrades, then clears. Some people tap through the kiosk in a moment.',
    flow: 'quick',
    arrivalSeconds: 8.5,
    kioskSeconds: 9,
    scanSeconds: 8,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 5, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 1, firstArrivalSeconds: 3 },
  },
  {
    id: 'kiosk',
    label: '2: Kiosk line builds',
    blurb:
      'The kiosk is the slow desk. A line starts building at check-in within the first 5 minutes and grows for about 2 hours, until a second kiosk opens. Some people arrive in pairs.',
    flow: 'pairs',
    arrivalSeconds: 9,
    kioskSeconds: 11.5,
    scanSeconds: 7,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 6, atKiosk: 1, atScanner: 1, inKioskLine: 0, inSecurityLine: 0, firstArrivalSeconds: 2 },
  },
  {
    id: 'mix',
    label: '1+2 mix: kiosk, then security',
    blurb:
      'Both desks are busy. A small kiosk line from about minute 7, then the security line backs up around minute 20 to 35. Both clear in about 2 hours. Some people arrive in pairs.',
    flow: 'pairs',
    arrivalSeconds: 8.5,
    kioskSeconds: 10,
    scanSeconds: 7,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 5, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 1, firstArrivalSeconds: 3 },
  },
  {
    id: 'plane',
    label: '3: Plane leaves short',
    blurb:
      'A quiet terminal. Now and then a plane leaves with an empty seat, but no line builds in the first hour, so there is little to fix. Some people arrive in pairs.',
    flow: 'pairs',
    arrivalSeconds: 14,
    kioskSeconds: 9,
    scanSeconds: 5,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 7, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 0, firstArrivalSeconds: 3 },
  },
  {
    id: 'before',
    label: 'Dec 15 numbers',
    blurb: 'Last round\'s numbers with the new walking, for comparison: desks mostly idle, and the waiting area fills around minute 18.',
    flow: 'quick',
    arrivalSeconds: 9,
    kioskSeconds: 5,
    scanSeconds: 2,
    walkPace: 45,
    waitingRoom: 30,
    opening: { waiting: 6, atKiosk: 1, atScanner: 1, inKioskLine: 0, inSecurityLine: 0, firstArrivalSeconds: 2 },
  },
];

/** My pick (Dec 16, still): the jam Cory named first, and it clears once the scanner is upgraded. */
export const DEFAULT_TUNE = 'security';

const tunes = new Map<string, FlowTune>(tuneList.map((t) => [t.id, t]));

/** The tune with this id, or the default one. */
export function getTune(id: string | undefined): FlowTune {
  return tunes.get(id ?? DEFAULT_TUNE) ?? tunes.get(DEFAULT_TUNE)!;
}

/** Add a tune by hand (the test bench uses this to try many). */
export function registerTune(t: FlowTune): void {
  tunes.set(t.id, t);
}
