/**
 * AIRPORT SCENE (layout version 3)
 *
 * Draws the game state with PixiJS. It only reads the state; it never
 * changes the rules. The map follows the version 3 layout page: a portrait
 * airport with the tarmac at the top and the side entrance at the bottom.
 *
 *   ┌───────────── tarmac: taxiway, Stand 1, Stand 2 ─────────────┐
 *   │      plane ══ jet bridge (bent, with a rotunda)             │
 *   ├── gate room: desk, zone boxes, gate line, Gate 2 (locked) ──┤
 *   │   waiting area (rounded): open floor and the café           │
 *   │   security hall: long roped line ▶ scanner; fast lane       │
 *   │   check-in hall: roped line ▶ kiosks; pass holder lane      │
 *   └─ side entrance (bottom left) ───────────────────────────────┘
 *
 * Every line is a path. Each person has a distance along their line: they
 * join at the back end and walk the path forward to their place, so nobody
 * cuts across a rope or appears to jump ahead.
 *
 * Coordinates below are in "layout units", the same numbers as the layout
 * page (560 × 1000). The map is drawn twice that size in the world, so a dot
 * is about 6 pixels across before zooming.
 */
import { Container, Graphics, Text, type Application } from 'pixi.js';
import { balance } from '../data/balance';
import { isHeld, rowOf, scheduleSeconds, seatsFor, sideOf, zoneOf } from '../game/simulation';
import type { Arrival, GameState, Passenger } from '../game/state';
import { computeStats, type Stats } from '../game/stats';
import { Camera } from './camera';

/** World pixels per layout unit. */
const K = 2;
export const WORLD_W = 560 * K;
export const WORLD_H = 1000 * K;

/** The clean dark schematic palette, from the layout page. */
const C = {
  apron: 0x0c1319,
  floor: 0x15202a,
  wall: 0x4f6679,
  fixture: 0x24384a,
  fixtureLine: 0x86a0b6,
  lane: 0x1d2a35,
  rope: 0x3a5164,
  locked: 0x7d8e9e,
  zone: 0x3f6274,
  taxi: 0xb89a3e,
  hull: 0x5fd4e6,
  hullFill: 0x101a22,
  wing: 0x1a2733,
  seat: 0x566d82,
  bridgeLine: 0x86a0b6,
  bridgeFill: 0x1a2733,
  bag: 0xffd34d,
  ring: 0x5fd4e6,
  cash: 0x5fe08a,
  arrivals: 0xe0b25a,
  text: 0xdbe6ef,
  dim: 0x8494a3,
  accent: 0xff7a33,
};

type Point = { x: number; y: number };
const pt = (x: number, y: number): Point => ({ x, y });

/* ---------- Paths ---------- */

/** A path of straight pieces. `at(d)` is the point d units along it. */
class Path {
  readonly length: number;
  private lens: number[] = [];
  constructor(readonly pts: Point[]) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      this.lens.push(l);
      total += l;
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

const P = (pairs: number[][]) => new Path(pairs.map(([x, y]) => pt(x, y)));
/** A point part way along a path (t from 0 to 1). */
const along = (pts: Point[], t: number) => {
  const p = new Path(pts);
  return p.at(Math.max(0, Math.min(1, t)) * p.length);
};

/** Space between people standing in a line. */
const SPACING = 9;

/* ---------- Where each place is (layout units) ---------- */

const ENTRANCE = pt(10, 958);
/** The check-in line, front (by the kiosk) first. */
const KIOSK_LINE = P([[128, 860], [128, 874], [50, 874], [50, 892], [320, 892], [320, 910], [50, 910], [50, 928], [320, 928], [320, 944]]);
const KIOSK_X = [128, 218, 308];
const KIOSK_SERVE_Y = 853;
/** Pass holders walk this lane along the wall, then wait at its top end if security is full. */
const PASS_LANE = [pt(30, 972), pt(380, 972), pt(380, 872)];
/** From check-in to the back of the security line. */
const TO_SECURITY = [pt(400, 852), pt(420, 844), pt(420, 830)];
const MAIN_SCANNER = pt(250, 684);
const FAST_SCANNER = pt(470, 684);
const FAST_LINE = P([[470, 700], [470, 822]]);
/** Mill area inside the rounded waiting area. */
const WAIT_AREA = { x0: 72, x1: 396, y0: 512, y1: 646 };
/** The one line to the gate desk, front first. The front spot is where the agent scans. */
const GATE_LINE = P([[205, 352], [205, 446], [186, 446]]);
const GATE_SCAN = pt(205, 352);
const BOX_Y = 370;
const PRIORITY_X = 170;
/** Zone z's box: zone 1 (called first, back rows) next to the priority box, then zone 2, and so on. */
const boxX = (zone: number) => 138 - zone * 32;
/** The jet bridge, from the gate room end to the plane door. */
const BRIDGE = new Path([pt(205, 346), pt(205, 318), pt(216, 294), pt(163, 236)]);
/** Arriving passengers walk out of the bridge, through the gate room, to the arrivals exit. */
const ARRIVALS_EXIT = [pt(205, 346), pt(205, 336), pt(250, 342), pt(250, 458), pt(538, 458)];

/** The plane parked at Stand 1, nose down; and its taxi routes (x, y, angle). */
const STAND = { x: 150, y: 190, a: 0 };
const TAXI_IN = [[-90, 60, -90], [90, 60, -90], [138, 72, -45], [150, 110, 0], [150, 190, 0]];
const TAXI_IN_T = [0, 0.45, 0.62, 0.8, 1];
const TAXI_OUT = [[150, 190, 0], [150, 96, 0], [156, 70, -45], [200, 60, -90], [660, 60, -90]];
const TAXI_OUT_T = [0, 0.35, 0.5, 0.62, 1];

/** Inside the plane (its own coordinates, nose pointing down the screen). */
const rowY = (row: number) => 36 - row * 14;
const seatX = (side: number) => (side === 0 ? 6.5 : -6.5);
const DOOR = pt(12, 46);

interface Pose {
  x: number;
  y: number;
  a: number; // degrees
}

function keyframes(frames: number[][], times: number[], t: number): Pose {
  let i = 0;
  while (i < times.length - 2 && t > times[i + 1]) i++;
  const u = (t - times[i]) / (times[i + 1] - times[i]);
  const e = u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
  const lerp = (a: number, b: number) => a + (b - a) * e;
  return { x: lerp(frames[i][0], frames[i + 1][0]), y: lerp(frames[i][1], frames[i + 1][1]), a: lerp(frames[i][2], frames[i + 1][2]) };
}

/** Where the plane is right now, or null while it's away. */
function planePose(state: GameState): Pose | null {
  const plane = state.plane;
  const done = plane.duration > 0 ? 1 - Math.max(0, plane.timer) / plane.duration : 1;
  if (plane.phase === 'flying') return null;
  if (plane.phase === 'taxiIn') return keyframes(TAXI_IN, TAXI_IN_T, done);
  if (plane.phase === 'taxiOut') return keyframes(TAXI_OUT, TAXI_OUT_T, done);
  return STAND;
}

/** A point inside the plane, turned into map coordinates. */
function toMap(pose: Pose, lx: number, ly: number): Point {
  const a = (pose.a * Math.PI) / 180;
  return pt(pose.x + lx * Math.cos(a) - ly * Math.sin(a), pose.y + lx * Math.sin(a) + ly * Math.cos(a));
}

/**
 * Where a position along the jet bridge and aisle is. Positions are in rows:
 * negative is the bridge (−jetwayRows is the gate end), 0 the door, row r
 * sits at r + 1.
 */
function cabinPoint(pos: number, pose: Pose): Point {
  const J = balance.cabin.jetwayRows;
  if (pos <= 0) return BRIDGE.at(((pos + J) / J) * BRIDGE.length);
  if (pos < 1) return toMap(pose, DOOR.x * (1 - pos), DOOR.y - 10 * pos);
  return toMap(pose, 0, rowY(pos - 1));
}

function seatPoint(seat: number, pose: Pose): Point {
  return toMap(pose, seatX(sideOf(seat)), rowY(rowOf(seat)));
}

/* ---------- The security line: its ropes get longer as it holds more people ---------- */

/**
 * The security line snakes up from the back (bottom right) to the scanner.
 * Five lanes always; holding more people makes every lane longer, so the
 * whole line grows to the left.
 */
function securityLine(places: number): Path {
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

/** Ropes between the lanes of a snaking line, with a gap where the line turns. */
function drawRopes(f: Graphics, line: Path, x0: number, x1: number): void {
  const pts = line.pts;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.x !== b.x || Math.abs(b.y - a.y) < 12) continue; // only the turns between full lanes
    const y = (a.y + b.y) / 2;
    const turnLeft = Math.abs(a.x - x0) < Math.abs(a.x - x1);
    const from = turnLeft ? x0 + 7 : x0;
    const to = turnLeft ? x1 : x1 - 7;
    f.moveTo(from, y).lineTo(to, y).stroke({ width: 1, color: C.rope });
    f.circle(from, y, 1.6).circle(to, y, 1.6).fill(C.rope);
  }
}

/** Draw a line along a path as a dark lane, like the floor markings on the layout page. */
function drawLane(f: Graphics, line: Path, width = 13): void {
  const [first, ...rest] = line.pts;
  f.moveTo(first.x, first.y);
  for (const p of rest) f.lineTo(p.x, p.y);
  f.stroke({ width, color: C.lane, join: 'round', cap: 'round' });
}

/** A steady pseudo-random number from 0 to 1 for an id, so each person mills in their own spot. */
function hash(id: number, salt: number): number {
  const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** What the drawing needs to know about every line this frame. */
interface Lines {
  index: Map<number, number>; // each person's place in their own line
  cell: Map<number, number>; // each person's spot in their zone's box
  held: Map<number, number>; // pass holders waiting at the end of their lane, in order
  stats: Stats;
  security: Path;
  pose: Pose | null;
}

export class AirportScene {
  readonly world = new Container();
  private map = new Container();
  private hud = new Container();
  private floor = new Graphics(); // things that don't move
  private labels = new Container();
  private planeBox = new Container(); // the plane, turned and moved as it taxis
  private planeG = new Graphics();
  private g = new Graphics(); // things that move, redrawn every frame
  private camera: Camera;
  /** Where each passenger is drawn. They glide toward where the rules say they are. */
  private shown = new Map<number, Point>();
  private clock = 0;
  private floorKey = '';
  /** Where each passenger's current walk began. */
  private walk = new Map<number, { stage: Passenger['stage']; from: Point }>();
  /** Each person's distance along their line, moving up toward their place. */
  private queueAt = new Map<number, number>();

  private cash = label('$0', 26, C.cash, 'bold');
  private flights = label('', 13, C.dim);
  private status = label('', 15, C.text);
  private detail = label('', 13, C.dim);
  private speed = label('', 13, C.accent, 'bold');

  constructor(private app: Application) {
    this.map.scale.set(K);
    this.planeBox.addChild(this.planeG);
    this.map.addChild(this.floor, this.labels, this.planeBox, this.g);
    this.world.addChild(this.map);
    this.hud.addChild(this.cash, this.flights, this.status, this.detail, this.speed);
    app.stage.addChild(this.world, this.hud);
    this.camera = new Camera(app, this.world, WORLD_W, WORLD_H);
  }

  /** Redraw everything from the current state. Called every frame. */
  draw(state: GameState, frameSeconds: number): void {
    this.clock += frameSeconds;
    this.camera.update();
    const s = computeStats(state);
    const key = [s.checkinBooths, s.securityPlaces, s.fastLane, s.zones, s.planeRows].join(',');
    if (key !== this.floorKey) {
      this.drawFloor(s);
      this.floorKey = key;
    }
    const pose = planePose(state);
    this.drawPlane(s, pose);
    this.g.clear();
    this.drawBridge(pose);
    this.drawPassengers(state, frameSeconds, s, pose);
    this.drawHud(state, s);
  }

  /* ---------- The airport: drawn only when it changes ---------- */

  private drawFloor(s: Stats): void {
    const f = this.floor;
    f.clear();
    this.labels.removeChildren().forEach((c) => c.destroy());
    const text = (t: string, x: number, y: number, size = 6, color = C.dim, anchor = 0, weight: 'normal' | 'bold' = 'normal') => {
      const l = label(t, size, color, weight, true);
      l.anchor.set(anchor, 0.5);
      l.position.set(x, y);
      this.labels.addChild(l);
      return l;
    };
    const fixture = (x: number, y: number, w: number, h: number) =>
      f.rect(x, y, w, h).fill(C.fixture).stroke({ width: 1.1, color: C.fixtureLine });
    const lockedBox = (x: number, y: number, w: number, h: number, r = 4) => dashedRect(f, x, y, w, h, r, C.locked);

    // Tarmac: the taxiway along the top and lead-in lines to the two stands.
    f.rect(0, 0, 560, 332).fill(C.apron);
    const taxi = { width: 1.4, color: C.taxi, alpha: 0.45 };
    dashedLine(f, [pt(0, 60), pt(560, 60)], taxi);
    dashedLine(f, [pt(110, 60), pt(140, 62), pt(150, 90), pt(150, 240)], taxi);
    dashedLine(f, [pt(360, 60), pt(390, 62), pt(400, 90), pt(400, 240)], taxi);
    text('Taxiway', 8, 50);
    text('Stand 1', 84, 304, 6, C.dim, 0.5);
    text('Stand 2', 334, 304, 6, C.dim, 0.5);
    // A dim plane parked at Stand 2 (Gate 2 isn't open yet).
    this.planeShape(f, { x: 400, y: 190, a: 0 }, 6, 0.25);

    // The terminal: four rooms joined into one outline (walls first, floors on top).
    for (const shape of [
      () => f.roundRect(14, 340, 532, 140, 16),
      () => f.poly(atriumPath()),
      () => f.poly([190, 668, 546, 668, 546, 832, 130, 832]),
      () => f.roundRect(14, 828, 532, 160, 14),
    ]) {
      shape();
      f.stroke({ width: 3, color: C.wall });
    }
    for (const shape of [
      () => f.roundRect(14, 340, 532, 140, 16),
      () => f.poly(atriumPath()),
      () => f.poly([190, 668, 546, 668, 546, 832, 130, 832]),
      () => f.roundRect(14, 828, 532, 160, 14),
    ]) {
      shape();
      f.fill(C.floor);
    }

    // Gate room: desk, zone boxes, the gate line, Gate 2 and the arrivals exit.
    fixture(218, 344, 24, 9);
    text('Gate 1', 248, 349, 6.2, C.text, 0, 'bold');
    f.rect(195, 333, 20, 7).fill(0x2c4256); // the door to the jet bridge
    drawLane(f, GATE_LINE, 11);
    lockedBox(PRIORITY_X, BOX_Y, 26, 48);
    text('Priority', PRIORITY_X + 13, BOX_Y - 6, 5.2, C.locked, 0.5);
    text('first class,', PRIORITY_X + 13, BOX_Y + 20, 4.2, C.locked, 0.5);
    text('later', PRIORITY_X + 13, BOX_Y + 27, 4.2, C.locked, 0.5);
    const capacity = Math.ceil(seatsFor(s) / s.zones);
    for (let z = 0; z < s.zones; z++) {
      const h = boxHeight(capacity);
      f.roundRect(boxX(z), BOX_Y, 26, h, 4).fill({ color: C.hull, alpha: 0.05 });
      dashedRect(f, boxX(z), BOX_Y, 26, h, 4, C.zone);
      text(`Zone ${z + 1}`, boxX(z) + 13, BOX_Y - 6, 5.2, C.text, 0.5);
    }
    text('Boarding zones, priority nearest the gate', 40, 463, 5.5);
    lockedBox(330, 350, 170, 80, 8);
    text('Gate 2 locked', 415, 382, 6.2, C.text, 0.5, 'bold');
    text('50 green passengers and $25K', 415, 400, 5.5, C.dim, 0.5);
    f.rect(540, 448, 6, 20).fill(0x2c4256);
    text('Arrivals exit', 534, 440, 5.5, C.arrivals, 1);

    // Waiting area: open floor and the café.
    text('Waiting area', 62, 538, 7.5, C.text, 0, 'bold');
    f.roundRect(412, 594, 88, 34, 6).fill(C.fixture).stroke({ width: 1.1, color: C.fixtureLine });
    text('Café', 456, 611, 6.2, C.text, 0.5, 'bold');

    // Security: the long roped line, the scanner, the fast lane and the skip lane (later).
    text('Security', 330, 696, 7.5, C.text, 0, 'bold');
    const line = securityLine(s.securityPlaces);
    drawLane(f, new Path(line.pts.slice(2)));
    const left = line.pts[2].x;
    drawRopes(f, line, left, 420);
    text(`holds ${s.securityPlaces}`, 300, 828, 5, C.dim, 0.5);
    fixture(230, 678, 40, 12);
    text('Scanner', 276, 684, 5.5);
    if (s.fastLane >= 1) {
      f.rect(458, 706, 24, 120).fill(0x0f1820).stroke({ width: 1.1, color: C.ring, alpha: 0.6 });
      fixture(450, 678, 40, 12);
      text('Fast lane', 494, 766, 5.5, C.ring, 0.5).rotation = -Math.PI / 2;
    } else {
      lockedBox(458, 706, 24, 120);
      lockedBox(450, 678, 40, 12, 2);
      text('Fast lane, locked', 494, 766, 5.5, C.locked, 0.5).rotation = -Math.PI / 2;
    }
    lockedBox(506, 684, 30, 142);
    text('Skip lane, later', 521, 755, 5.5, C.locked, 0.5).rotation = -Math.PI / 2;

    // Check-in: the roped line, the kiosks (owned ones solid), and the pass holder lane by the wall.
    text('Check-in', 22, 852, 7.5, C.text, 0, 'bold');
    KIOSK_X.forEach((x, i) => {
      if (i < s.checkinBooths) {
        fixture(x - 18, 832, 36, 14);
        text('Kiosk', x, 839, 4.5, C.text, 0.5);
      } else {
        lockedBox(x - 18, 832, 36, 14, 2);
        text('locked', x, 839, 4.5, C.locked, 0.5);
      }
    });
    drawLane(f, new Path(KIOSK_LINE.pts.slice(2)));
    drawRopes(f, KIOSK_LINE, 50, 320);
    f.moveTo(18, 972).lineTo(380, 972).lineTo(380, 856).stroke({ width: 15, color: 0x1a2b37, join: 'round' });
    for (let x = 60; x < 360; x += 40) f.moveTo(x, 968).lineTo(x + 5, 972).lineTo(x, 976).stroke({ width: 1.2, color: 0x6f8aa0 });
    for (let y = 940; y > 870; y -= 30) f.moveTo(376, y).lineTo(380, y - 5).lineTo(384, y).stroke({ width: 1.2, color: 0x6f8aa0 });
    f.moveTo(18, 963).lineTo(371, 963).lineTo(371, 860).stroke({ width: 1, color: C.rope });
    text('Pass holders', 390, 920, 5.5);
    f.rect(8, 936, 8, 44).fill(0x2c4256);
    text('Entrance', 14, 992, 6.2, C.text, 0, 'bold');
  }

  /** The plane's outline: hull, wings and tail, stretched to its number of rows. */
  private planeShape(g: Graphics, pose: Pose, rows: number, alpha: number): void {
    const tail = rowY(rows - 1) - 40;
    const wing = (36 + rowY(rows - 1)) / 2 - 10;
    const local = (pts: number[][]) => pts.flatMap(([x, y]) => {
      const p = toMap(pose, x, y);
      return [p.x, p.y];
    });
    for (const side of [1, -1]) {
      g.poly(local([[11 * side, wing + 15], [60 * side, wing - 7], [60 * side, wing - 15], [11 * side, wing - 3]]))
        .fill({ color: C.wing, alpha }).stroke({ width: 1, color: C.hull, alpha: alpha * 0.6 });
      g.poly(local([[9 * side, tail + 22], [28 * side, tail + 8], [28 * side, tail + 3], [7 * side, tail + 12]]))
        .fill({ color: C.wing, alpha }).stroke({ width: 1, color: C.hull, alpha: alpha * 0.6 });
    }
    // The hull: a rounded nose at the bottom, sides, and a rounded tail. Curves are traced as short straight pieces.
    const outline: number[][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = (i / 8) * Math.PI;
      outline.push([12 * Math.cos(t), 46 + 20 * Math.sin(t)]);
    }
    for (let i = 0; i <= 8; i++) {
      const t = Math.PI + (i / 8) * Math.PI;
      outline.push([12 * Math.cos(t), tail + 26 + 26 * Math.sin(t)]);
    }
    g.poly(local(outline)).fill({ color: C.hullFill, alpha: Math.min(1, alpha * 2) }).stroke({ width: 1.4, color: C.hull, alpha });
  }

  /* ---------- The plane and the jet bridge ---------- */

  private drawPlane(s: Stats, pose: Pose | null): void {
    const g = this.planeG;
    g.clear();
    if (!pose) return;
    this.planeShape(g, pose, s.planeRows, 1);
    // Seats: outlines that a seated passenger fills in their own color (drawn with the passengers).
    for (let seat = 0; seat < seatsFor(s); seat++) {
      const c = seatPoint(seat, pose);
      g.poly(square(c, 3.5, pose.a)).stroke({ width: 0.7, color: C.seat });
    }
    // The door.
    const d1 = toMap(pose, 10.6, 41);
    const d2 = toMap(pose, 13.4, 50);
    g.moveTo(d1.x, d1.y).lineTo(d2.x, d2.y).stroke({ width: 2, color: 0x0a0f14 });
  }

  private drawBridge(pose: Pose | null): void {
    const g = this.g;
    const parked = pose === STAND;
    // The bridge reaches the plane only while it's parked; otherwise it stops at the rotunda.
    const pts = parked ? BRIDGE.pts : BRIDGE.pts.slice(0, 3);
    for (const [width, color] of [[12, C.bridgeLine], [9.5, C.bridgeFill]] as const) {
      g.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
      g.stroke({ width, color, join: 'round', cap: 'round' });
    }
    g.circle(216, 294, 9).fill(C.bridgeFill).stroke({ width: 1.3, color: C.bridgeLine });
  }

  /* ---------- Passengers ---------- */

  /** Where the rules say a passenger is, in layout units. */
  private target(p: Passenger, at: Lines, from: Point, frameSeconds: number): Point {
    const progress = p.duration > 0 ? 1 - Math.max(0, p.timer) / p.duration : 1;
    const k = at.index.get(p.id) ?? 0;
    // Served people step up to the kiosk, scanner or desk in the first moments of being served.
    const quick = Math.min(1, progress * 4);
    switch (p.stage) {
      case 'toCheckin':
        if (p.boardingPass) {
          if (p.timer <= 0) return pt(380, 872 + 9 * (at.held.get(p.id) ?? 0)); // waiting for room in security
          return along([ENTRANCE, ...PASS_LANE], progress);
        }
        return along([ENTRANCE, pt(30, 956), pt(320, 956), pt(320, 946)], progress);
      case 'checkinQueue':
        return KIOSK_LINE.at(this.queueSpot(p.id, k * SPACING, KIOSK_LINE.length, frameSeconds));
      case 'checkin': {
        const x = KIOSK_X[p.booth] ?? KIOSK_X[0];
        return along([from, pt(x, KIOSK_SERVE_Y)], quick);
      }
      case 'toSecurity': {
        const fast = p.fastPass && at.stats.fastLane >= 1;
        const end = fast ? [pt(470, 834), FAST_LINE.at(FAST_LINE.length)] : [at.security.at(at.security.length)];
        return along([from, pt(from.x, 852), ...TO_SECURITY, ...end], progress);
      }
      case 'securityQueue':
        return at.security.at(this.queueSpot(p.id, k * SPACING, at.security.length, frameSeconds));
      case 'fastQueue':
        return FAST_LINE.at(this.queueSpot(p.id, k * SPACING, FAST_LINE.length, frameSeconds));
      case 'scanning':
        return along([from, p.booth === 1 ? FAST_SCANNER : MAIN_SCANNER], quick);
      case 'toWaiting': {
        const exit = p.booth === 1 ? pt(470, 652) : pt(250, 652);
        return along([from, exit, this.millSpot(p.id)], progress);
      }
      case 'waiting':
        return this.millSpot(p.id);
      case 'toZone':
      case 'zoneBox': {
        const spot = boxSpot(zoneOf(p, at.stats), at.cell.get(p.id) ?? 0);
        return p.stage === 'toZone' ? along([from, pt(from.x, 476), pt(spot.x, 452), spot], progress) : spot;
      }
      case 'toGate':
        return along([from, pt(from.x, 440), GATE_LINE.at(GATE_LINE.length)], progress);
      case 'gateLine':
        return GATE_LINE.at(this.queueSpot(p.id, (k + 1) * SPACING, GATE_LINE.length, frameSeconds));
      case 'gateScan':
        return along([from, GATE_SCAN], quick);
      case 'cabin': {
        const pose = at.pose ?? STAND;
        if (p.cabinPhase === 'sitting') {
          const a = cabinPoint(p.pos, pose);
          const b = seatPoint(p.seat, pose);
          return pt(a.x + (b.x - a.x) * progress, a.y + (b.y - a.y) * progress);
        }
        return cabinPoint(p.pos, pose);
      }
      case 'seated':
        return seatPoint(p.seat, at.pose ?? STAND);
    }
  }

  /**
   * Someone's distance along their line, moved a little each frame toward
   * the place the rules give them. New people start at the back end.
   */
  private queueSpot(id: number, d: number, back: number, frameSeconds: number): number {
    const now = this.queueAt.get(id) ?? Math.max(d, back);
    const next = now > d ? Math.max(d, now - 60 * frameSeconds) : d;
    this.queueAt.set(id, next);
    return next;
  }

  /** A spot on the waiting area's open floor that drifts slowly, so people mill about. */
  private millSpot(id: number): Point {
    const x = WAIT_AREA.x0 + hash(id, 1) * (WAIT_AREA.x1 - WAIT_AREA.x0);
    const y = WAIT_AREA.y0 + hash(id, 2) * (WAIT_AREA.y1 - WAIT_AREA.y0);
    const t = this.clock * (0.3 + hash(id, 3) * 0.4);
    return pt(x + Math.sin(t + id) * 4, y + Math.cos(t * 0.8 + id) * 3);
  }

  private drawPassengers(state: GameState, frameSeconds: number, stats: Stats, pose: Pose | null): void {
    const index = new Map<number, number>();
    for (const q of [state.checkinQueue, state.securityQueue, state.fastQueue, state.gateLine]) q.forEach((id, i) => index.set(id, i));

    // Every seat in a zone has its own spot in that zone's box.
    const cell = new Map<number, number>();
    const flight = state.passengers.filter((p) => p.flight === state.plane.flight).sort((a, b) => a.seat - b.seat);
    const used: number[] = [];
    for (const p of flight) {
      const z = zoneOf(p, stats);
      cell.set(p.id, used[z] ?? 0);
      used[z] = (used[z] ?? 0) + 1;
    }
    const held = new Map<number, number>();
    state.passengers.filter((p) => p.stage === 'toCheckin' && p.boardingPass && p.timer <= 0).forEach((p, i) => held.set(p.id, i));
    const lines: Lines = { index, cell, held, stats, security: securityLine(stats.securityPlaces), pose };

    const ease = 1 - Math.exp(-14 * frameSeconds);
    const alive = new Set<number>();
    const away = state.plane.phase === 'flying';

    // People getting off, drawn a little dimmer so the two flows are easy to tell apart.
    for (const a of state.plane.arrivals) this.drawArrival(a, pose);

    for (const p of state.passengers) {
      alive.add(p.id);
      const was = this.walk.get(p.id);
      const shownNow = this.shown.get(p.id);
      if (!was || was.stage !== p.stage) this.walk.set(p.id, { stage: p.stage, from: shownNow ? { ...shownNow } : ENTRANCE });
      const from = this.walk.get(p.id)!.from;

      const to = this.target(p, lines, from, frameSeconds);
      const at = shownNow ?? { ...to };
      // Seats, the aisle, lines and walks follow their paths exactly; the open floor glides.
      const exact = p.stage === 'cabin' || p.stage === 'seated' || p.stage.endsWith('Queue') || p.stage === 'gateLine' || p.stage.startsWith('to');
      const e = exact ? 1 : ease;
      at.x += (to.x - at.x) * e;
      at.y += (to.y - at.y) * e;
      this.shown.set(p.id, at);
      if (away && p.stage === 'seated') continue;
      this.drawDot(p, at);
    }

    for (const id of this.shown.keys()) if (!alive.has(id)) this.shown.delete(id);
    for (const id of this.walk.keys()) if (!alive.has(id)) this.walk.delete(id);
    const inLine = new Set([...state.checkinQueue, ...state.securityQueue, ...state.fastQueue, ...state.gateLine]);
    for (const id of this.queueAt.keys()) if (!inLine.has(id)) this.queueAt.delete(id);
  }

  private drawDot(p: Passenger, at: Point): void {
    const g = this.g;
    const color = balance.tiers[p.tier].color;
    // Spending at the café: a soft glow, not money pops.
    if (p.stage === 'waiting') {
      const pulse = 0.12 + 0.08 * Math.sin(this.clock * 2 + p.id);
      g.circle(at.x, at.y, 6).fill({ color, alpha: pulse });
    }
    g.circle(at.x, at.y, 3).fill(color);
    // Fast pass: a ring around the dot that slowly fades in and out.
    if (p.fastPass) {
      const fade = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(this.clock * 1.6 + p.id));
      g.circle(at.x, at.y, 4.8).stroke({ width: 0.8, color: C.ring, alpha: fade });
    }
    // Being served (kiosk, scanner, desk, stowing a bag): a small bar beside the dot fills up.
    const served =
      ((p.stage === 'checkin' || p.stage === 'scanning') && !isHeld(p)) || p.stage === 'gateScan' ||
      (p.stage === 'cabin' && p.cabinPhase === 'stowing');
    if (served && p.duration > 0) this.bar(at, 1 - p.timer / p.duration);
    // A carry-on bag is the only marker: a yellow square at their side, lifted overhead while stowing.
    if (p.carryOn && p.stage !== 'seated') {
      if (p.stage === 'cabin' && p.cabinPhase === 'stowing') {
        const lift = p.duration > 0 ? 1 - p.timer / p.duration : 1;
        g.roundRect(at.x - 3, at.y - 8 - lift * 4, 6, 4, 1).fill(C.bag);
      } else {
        g.rect(at.x + 2, at.y + 1.5, 2, 2).fill(C.bag);
      }
    }
  }

  private drawArrival(a: Arrival, pose: Pose | null): void {
    const color = balance.tiers[a.tier].color;
    let at: Point;
    if (a.phase === 'exit') {
      at = along(ARRIVALS_EXIT, 1 - Math.max(0, a.timer) / a.duration);
    } else {
      if (!pose) return;
      at = a.phase === 'aisle' ? cabinPoint(a.pos, pose) : seatPoint(a.seat, pose);
    }
    this.g.circle(at.x, at.y, 3).fill({ color, alpha: 0.55 });
    if (a.phase === 'standing' && a.duration > 0) this.bar(at, 1 - a.timer / a.duration);
    if (a.carryOn && a.phase !== 'seated') this.g.rect(at.x + 2, at.y + 1.5, 2, 2).fill({ color: C.bag, alpha: 0.7 });
  }

  /** A small bar beside a dot that fills while they're being served. */
  private bar(at: Point, done: number): void {
    const d = Math.max(0, Math.min(1, done));
    this.g.rect(at.x + 5, at.y - 3.5, 1.5, 7).fill(C.lane);
    this.g.rect(at.x + 5, at.y + 3.5 - 7 * d, 1.5, 7 * d).fill(C.cash);
  }

  /* ---------- Text on top of the screen (doesn't zoom) ---------- */

  private drawHud(state: GameState, s: Stats): void {
    const { width, height } = this.app.screen;
    const k = Math.min(1, width / 700);
    this.hud.scale.set(k);
    const w = width / k;
    const h = height / k;

    this.cash.text = '$' + Math.floor(state.cash).toLocaleString('en-US');
    this.cash.position.set(16, 12);
    this.flights.text = `${state.flightsLanded} flights · ${state.passengersServed} passengers`;
    this.flights.position.set(16, 44);
    this.speed.text = state.speed === 1 ? '' : 'Speed ×' + state.speed;
    this.speed.anchor.set(1, 0);
    this.speed.position.set(w - 16, 16);

    const plane = state.plane;
    const seats = seatsFor(s);
    const mine = state.passengers.filter((p) => p.flight === plane.flight);
    const boxed = mine.filter((p) => p.stage === 'zoneBox').length;
    switch (plane.phase) {
      case 'flying':
        this.status.text = `Flight ${plane.flight - 1} in the air · back in ${Math.ceil(plane.timer)}s · flight ${plane.flight}: ${boxed} of ${seats} in their zone boxes`;
        break;
      case 'taxiIn':
        this.status.text = `The plane is taxiing in · flight ${plane.flight}: ${boxed} of ${seats} in their zone boxes`;
        break;
      case 'unloading': {
        const left = plane.arrivals.filter((a) => a.phase !== 'exit').length;
        this.status.text = `Unloading: ${left} still getting off · flight ${plane.flight}: ${boxed} of ${seats} in their zone boxes`;
        break;
      }
      case 'boarding': {
        if (plane.zonesCalled === 0) {
          this.status.text = `Flight ${plane.flight}: filling the zone boxes · ${boxed} of ${seats} ready`;
        } else {
          const seated = mine.filter((p) => p.stage === 'seated').length;
          const left = plane.scheduledDeparture - state.time;
          const zoneText = s.zones > 1 ? ` · zone ${Math.min(plane.zonesCalled, s.zones)} of ${s.zones} called` : '';
          const clock = left >= 0 ? `${Math.ceil(left)}s to stay on time` : 'running late';
          this.status.text = `Boarding flight ${plane.flight}${zoneText} · ${seated} of ${seats} seated · ${clock}`;
        }
        break;
      }
      case 'closing':
      case 'taxiOut':
        this.status.text = `Flight ${plane.flight} is pushing back`;
        break;
    }
    this.status.anchor.set(0.5, 1);
    this.status.position.set(w / 2, h - 38);

    const st = state.stats;
    const last = st.boardingTimes[st.boardingTimes.length - 1];
    const jam = st.jamTimes[st.jamTimes.length - 1];
    this.detail.text =
      last === undefined
        ? `On-time target: ${scheduleSeconds(seats)}s of boarding`
        : `Last boarding ${last.toFixed(0)}s (${st.lastOnTime ? 'on time' : 'late'}) · aisle hold-ups ${jam.toFixed(0)}s · last flight paid $${st.lastPayout.toFixed(0)}`;
    this.detail.anchor.set(0.5, 1);
    this.detail.position.set(w / 2, h - 18);
  }

  /** Point the camera at the whole airport, or at the plane and the gate. */
  focus(on: 'airport' | 'plane'): void {
    if (on === 'airport') this.camera.reset();
    else this.camera.lookAt(185 * K, 300 * K, 3);
  }
}

/* ---------- Small drawing helpers ---------- */

function boxHeight(capacity: number): number {
  return Math.max(48, 9 + Math.ceil(capacity / 2) * 13);
}

/** Spot k in zone z's box: two columns, filling down. */
function boxSpot(zone: number, k: number): Point {
  return pt(boxX(zone) + 7 + (k % 2) * 12, BOX_Y + 11 + Math.floor(k / 2) * 13);
}

/** The rounded waiting area's outline as points (the layout page's curve, traced in short pieces). */
let atriumCache: number[] | undefined;
function atriumPath(): number[] {
  if (atriumCache) return atriumCache;
  const out: number[] = [];
  const bez = (p0: number[], p1: number[], p2: number[], p3: number[]) => {
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const u = 1 - t;
      out.push(
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      );
    }
  };
  out.push(30, 560);
  bez([30, 560], [30, 490], [120, 470], [280, 470]);
  bez([280, 470], [440, 470], [530, 490], [530, 560]);
  out.push(530, 672, 190, 672);
  bez([190, 672], [110, 672], [30, 630], [30, 560]);
  atriumCache = out;
  return out;
}

/** The four corners of a small square seat, turned with the plane. */
function square(c: Point, half: number, angleDeg: number): number[] {
  const a = (angleDeg * Math.PI) / 180;
  const out: number[] = [];
  for (const [dx, dy] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
    out.push(c.x + dx * Math.cos(a) - dy * Math.sin(a), c.y + dx * Math.sin(a) + dy * Math.cos(a));
  }
  return out;
}

function dashedLine(g: Graphics, pts: Point[], style: { width: number; color: number; alpha?: number }, dash = 8, gap = 6): void {
  const path = new Path(pts);
  for (let d = 0; d < path.length; d += dash + gap) {
    const a = path.at(d);
    const b = path.at(Math.min(path.length, d + dash));
    g.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  g.stroke(style);
}

function dashedRect(g: Graphics, x: number, y: number, w: number, h: number, _r: number, color: number): void {
  dashedLine(g, [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h), pt(x, y)], { width: 1.1, color }, 3, 3);
}

/**
 * A small helper for making text. `onMap` text is drawn inside the zoomable
 * map, so it's made big and scaled down to stay sharp when you zoom in.
 */
function label(text: string, size: number, color: number, weight: 'normal' | 'bold' = 'normal', onMap = false): Text {
  const t = new Text({
    text,
    style: {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: onMap ? size * 6 : size,
      fill: color,
      fontWeight: weight,
    },
  });
  if (onMap) t.scale.set(1 / 6);
  return t;
}
