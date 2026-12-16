/**
 * THE WALKING ROUTES
 *
 * Every walk between two places in the terminal is a path on the floor.
 * Both the rules and the drawing use these same paths, so a walk takes
 * as long as its path is long: everyone walks at one pace (set in
 * balance.ts, sped up by the walking speed upgrade), and a long corridor
 * really is a longer walk than a short one.
 *
 *   entrance ──► back of the check-in snake          (to check-in)
 *   kiosk ─────► back of the security snake          (to security)
 *   scanner ───► a spot in the waiting area          (to waiting)
 *   waiting ───► their zone box at the gate          (to their zone)
 *   zone box ──► back of the line at the desk        (to the gate)
 *   jet bridge ► the arrivals exit                   (people getting off)
 *
 * Numbers are layout units (560 × 1000). Nothing here draws anything.
 */
import { FAST_LINE, GATE_LINE, KIOSK_LINE, Path, pt, securityLine, type Point } from './lines.ts';

export const ENTRANCE = pt(10, 958);
export const KIOSK_X = [128, 218, 308];
export const KIOSK_SERVE_Y = 853;
/** Pass holders walk this lane along the wall, then wait at its top end if security is full. */
export const PASS_LANE = [pt(30, 972), pt(380, 972), pt(380, 872)];
export const MAIN_SCANNER = pt(250, 684);
export const FAST_SCANNER = pt(470, 684);
/** The open floor of the rounded waiting area, where people mill about. */
export const WAIT_AREA = { x0: 72, x1: 396, y0: 512, y1: 646 };
export const BOX_Y = 370;
/** Zone z's box: zone 1 (called first, back rows) next to the priority box, then zone 2, and so on. */
export const boxX = (zone: number) => 138 - zone * 32;
/** Arriving passengers walk out of the bridge, through the gate room, to the arrivals exit. */
export const ARRIVALS_EXIT = [pt(205, 346), pt(205, 336), pt(250, 342), pt(250, 458), pt(538, 458)];

/** A steady number from 0 to 1 for a person, so their spot never jumps about. */
export function hash(id: number, salt: number): number {
  const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Where a person stands in the waiting area (the drawing adds a slow drift). */
export function waitSpot(id: number): Point {
  return pt(
    WAIT_AREA.x0 + hash(id, 1) * (WAIT_AREA.x1 - WAIT_AREA.x0),
    WAIT_AREA.y0 + hash(id, 2) * (WAIT_AREA.y1 - WAIT_AREA.y0),
  );
}

/** Spot k inside zone z's box (two across, rows going down). */
export function boxSpot(zone: number, k: number): Point {
  return pt(boxX(zone) + 7 + (k % 2) * 12, BOX_Y + 11 + Math.floor(k / 2) * 13);
}

export const kioskSpot = (booth: number) => pt(KIOSK_X[booth] ?? KIOSK_X[0], KIOSK_SERVE_Y);
export const scannerSpot = (booth: number) => (booth === 1 ? FAST_SCANNER : MAIN_SCANNER);

/* ---------- The routes, each starting where the walk starts ---------- */

/** From the entrance along the bottom wall to the back of the check-in snake. */
export const toCheckinRoute = (): Point[] => [ENTRANCE, pt(30, 956), pt(320, 956), KIOSK_LINE.at(KIOSK_LINE.length)];

/** Pass holders skip check-in: along the wall lane to its top end. */
export const passLaneRoute = (): Point[] => [ENTRANCE, ...PASS_LANE];

/** Across the check-in hall to the back of the security snake (or the fast lane). */
export function toSecurityRoute(from: Point, securityPlaces: number, fast: boolean): Point[] {
  if (fast) return [from, pt(from.x, 852), pt(400, 852), pt(470, 834), FAST_LINE.at(FAST_LINE.length)];
  const line = securityLine(securityPlaces);
  const back = line.at(line.length);
  return [from, pt(from.x, 852), pt(400, 852), pt(back.x, 838), back];
}

/** Out of the scanner, up through the exit, to a spot in the waiting area. */
export function toWaitingRoute(from: Point, booth: number, spot: Point): Point[] {
  const exit = booth === 1 ? pt(470, 652) : pt(250, 652);
  return [from, exit, spot];
}

/** From the waiting area up to a zone box. */
export const toZoneRoute = (from: Point, spot: Point): Point[] => [from, pt(from.x, 476), pt(spot.x, 452), spot];

/** From a zone box to the back of the line at the desk. */
export const toGateRoute = (from: Point): Point[] => [from, pt(from.x, 440), GATE_LINE.at(GATE_LINE.length)];

/** How long a route is, in layout units. */
export const routeLength = (pts: Point[]) => new Path(pts).length;
