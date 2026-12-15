/**
 * THE QUEUE LINES
 *
 * Every line in the airport is a path on the floor, front first. Both the
 * rules and the drawing use these same paths, so a person's place in a line
 * is a real distance along the ropes, the same in both.
 *
 *   ┏━━━━━━ front ●━━━━━━━━━━━━━━━┓   ropes (━) close the whole snake:
 *   ┃   ┌──────────┘                 ┃   people walk forward along the path
 *   ┃━━━│━━━━━━━━━━━━━━━━━━━━━━━━━  ┃   (─), never across a rope
 *   ┃   └──────────────────────────┐ ┃
 *   ┃  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━│━┃
 *   ┃   ┌──────────────────────────┘ ┃
 *   ┗━━━│━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
 *       ● back: everyone steps in here and walks the whole snake
 *
 * Numbers are in "layout units", the same as the layout page (560 × 1000).
 * Nothing here draws anything; the airport scene does that.
 */

export type Point = { x: number; y: number };
export const pt = (x: number, y: number): Point => ({ x, y });

/** A path of straight pieces. `at(d)` is the point d units along it. */
export class Path {
  readonly length: number;
  /** Distance along the path to each corner. */
  readonly dists: number[] = [0];
  readonly pts: Point[];
  private lens: number[] = [];
  constructor(pts: Point[]) {
    this.pts = pts;
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      this.lens.push(l);
      total += l;
      this.dists.push(total);
    }
    this.length = total;
  }
  at(d: number): Point {
    let left = Math.max(0, Math.min(this.length, d));
    for (let i = 1; i < this.pts.length; i++) {
      const l = this.lens[i - 1];
      if (left <= l || i === this.pts.length - 1) {
        const k = l > 0 ? Math.min(1, left / l) : 1;
        const a = this.pts[i - 1];
        const b = this.pts[i];
        return pt(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
      }
      left -= l;
    }
    return this.pts[this.pts.length - 1];
  }
}

export const P = (pairs: number[][]) => new Path(pairs.map(([x, y]) => pt(x, y)));

/** Space between people standing in a line. */
export const SPACING = 9;

/** The check-in line, front (by the kiosk) first. Everyone steps in at its back, bottom right. */
export const KIOSK_LINE = P([[128, 860], [128, 874], [50, 874], [50, 892], [320, 892], [320, 910], [50, 910], [50, 928], [320, 928], [320, 944]]);

/** The fast lane at security: one straight lane, front at the scanner. */
export const FAST_LINE = P([[470, 700], [470, 822]]);

/** The one line to the gate desk, front first. The front spot is where the agent scans. */
export const GATE_LINE = P([[205, 352], [205, 446], [186, 446]]);

/**
 * The security snake, sized to hold `places` people: five lanes whose left
 * turns move out as the line gets longer ("Longer security line").
 */
export function securityLine(places: number): Path {
  const want = places * SPACING;
  // Where the lanes turn on the left, so the whole snake is `want` long.
  // The turns and the short bits between lanes add 174, the five lanes the rest.
  // Left of the scanner (x 250) the first lane gets longer too; right of it, shorter.
  let left = (2104 - want) / 5;
  if (left > 250) left = (1604 - want) / 3;
  left = Math.max(150, Math.min(390, left)); // 150 fits about 150 people
  return P([[250, 700], [250, 714], [left, 714], [left, 732], [420, 732], [420, 750], [left, 750], [left, 768], [420, 768],
    [420, 786], [left, 786], [left, 804], [420, 804], [420, 820]]);
}

/** Half a lane's width: ropes run this far either side of a lane's middle. */
const HALF_LANE = 9;
/** How much a rope stops short of a turn, leaving a gap to walk through. */
const TURN_GAP = 7;

/**
 * The ropes around a snaking line, as straight pieces [x1, y1, x2, y2].
 * There's a rope between every two lanes with a gap where the line turns,
 * and an outer rope all the way round, open only where people step in (the
 * back, bottom right) and where they step out (the front, at the top).
 */
export function snakeRopes(line: Path): number[][] {
  const pts = line.pts;
  const lanes: { y: number; a: number; b: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].y === pts[i - 1].y && pts[i].x !== pts[i - 1].x) lanes.push({ y: pts[i].y, a: pts[i - 1].x, b: pts[i].x });
  }
  if (lanes.length === 0) return [];
  const h = HALF_LANE;
  const xs = lanes.flatMap((l) => [l.a, l.b]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const first = lanes[0];
  const last = lanes[lanes.length - 1];
  const exitX = first.a; // the front: the first lane starts below the desk
  const out: number[][] = [];
  // Between lanes, with a gap at the turn.
  for (let i = 0; i + 1 < lanes.length; i++) {
    const y = (lanes[i].y + lanes[i + 1].y) / 2;
    const turnX = lanes[i].b;
    if (Math.abs(turnX - x0) < Math.abs(turnX - x1)) out.push([x0 + TURN_GAP, y, x1 + h, y]);
    else out.push([x0 - h, y, x1 - TURN_GAP, y]);
  }
  // The outside: top (open where people step out to the desk), both sides, bottom (open where they step in).
  out.push([x0 - h, first.y - h, exitX - h, first.y - h]);
  out.push([exitX + h, first.y - h, exitX + h, first.y + h]);
  out.push([x0 - h, first.y - h, x0 - h, last.y + h]);
  out.push([x1 + h, first.y + h, x1 + h, last.y + h]);
  out.push([x0 - h, last.y + h, x1 - h, last.y + h]);
  return out;
}
