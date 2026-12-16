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
      'Busy desks from the start. Around minute 14, after about 7 upgrades, the waiting area fills and the security line backs up. Some people tap through the kiosk in a moment.',
    flow: 'quick',
    arrivalSeconds: 8,
    kioskSeconds: 7,
    scanSeconds: 6,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 5, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 1, firstArrivalSeconds: 3 },
  },
  {
    id: 'kiosk',
    label: '2: Kiosk line builds',
    blurb:
      'The kiosk is the busy desk. Between minutes 9 and 16, after 5 to 8 upgrades, a line builds at check-in (in about 1 run in 4, security backs up first). Desk times vary a little.',
    flow: 'wobble',
    arrivalSeconds: 8.5,
    kioskSeconds: 8.75,
    scanSeconds: 5,
    walkPace: 60,
    waitingRoom: 30,
    opening: { waiting: 6, atKiosk: 1, atScanner: 1, inKioskLine: 0, inSecurityLine: 0, firstArrivalSeconds: 2 },
  },
  {
    id: 'plane',
    label: '3: Plane leaves short',
    blurb:
      'A quieter terminal with few lines. Between minutes 10 and 14, after about 5 upgrades, planes start leaving with an empty seat. Some people arrive in pairs.',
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
    blurb: 'Last round\'s numbers with the new walking, for comparison: desks mostly idle, security backs up around minute 22.',
    flow: 'quick',
    arrivalSeconds: 9,
    kioskSeconds: 5,
    scanSeconds: 2,
    walkPace: 45,
    waitingRoom: 30,
    opening: { waiting: 6, atKiosk: 1, atScanner: 1, inKioskLine: 0, inSecurityLine: 0, firstArrivalSeconds: 2 },
  },
];

/** My pick (Dec 16): the steadiest of the three, and the jam Cory named first. */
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
