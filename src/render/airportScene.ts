/**
 * AIRPORT SCENE (placeholder look)
 *
 * Draws the game state with PixiJS. It only reads the state; it never
 * changes the rules. The real look is being designed separately, so this
 * is deliberately plain: it shows where everyone is and when the aisle
 * jams, so the rules can be played and tuned.
 *
 * Layout, left to right (one flow, like the plan's single zoomable map):
 *
 *   entrance ─▶ check-in ─▶ security ─▶ waiting area ─▶ gate ─▶ jet bridge ─▶ plane
 *              (rope lines   (rope lines  (open floor,   (a box per zone,
 *               + booths)     + scanner    room limit,    one line
 *                             + fast pass) line outside)  to the desk)
 *
 * Lines are drawn in the order the rules keep them. Rope lanes open one at
 * a time as a line grows; newcomers walk in through the open end of the
 * bottom lane, and people move up along the lanes, so nobody cuts across a
 * rope or appears to jump to the front.
 *
 * Everything is drawn in a fixed 2060 × 760 "world". The camera scales it
 * to fit the screen; pinch or scroll to zoom, drag to pan, double-tap to
 * see the whole airport again.
 */
import { Container, Graphics, Text, type Application } from 'pixi.js';
import { balance } from '../data/balance';
import { columnOf, rowOf, rowPosition, scheduleSeconds, neighborOf, zoneOf } from '../game/simulation';
import type { GameState, Passenger } from '../game/state';
import { computeStats, type Stats } from '../game/stats';
import { Camera } from './camera';

export const WORLD_W = 2060;
export const WORLD_H = 760;

/** The clean dark schematic palette. */
const C = {
  floor: 0x0f1720,
  panel: 0x111a23,
  line: 0x2f8fa6,
  dimLine: 0x26323d,
  rope: 0x3a4b5a,
  hull: 0x5fd4e6,
  aisle: 0x16222d,
  bag: 0xffd34d,
  ring: 0x5fd4e6,
  cash: 0x5fe08a,
  text: 0xdbe6ef,
  dim: 0x8494a3,
  accent: 0xff7a33,
};

type Point = { x: number; y: number };
const pt = (x: number, y: number): Point => ({ x, y });

/** A point part way along a path of straight pieces (t from 0 to 1). */
function along(path: Point[], t: number): Point {
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    lens.push(l);
    total += l;
  }
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < path.length; i++) {
    if (d <= lens[i - 1] || i === path.length - 1) {
      const k = lens[i - 1] > 0 ? Math.min(1, d / lens[i - 1]) : 1;
      return pt(path[i - 1].x + (path[i].x - path[i - 1].x) * k, path[i - 1].y + (path[i].y - path[i - 1].y) * k);
    }
    d -= lens[i - 1];
  }
  return path[path.length - 1];
}

/* ---------- Queue lanes ---------- */

/**
 * A snaking queue, like the rope lines at a real airport. Slot 0 is the
 * front of the line. The first lane runs left from the front; the next lane
 * comes back the other way underneath it, and so on, so the line is one
 * continuous path and nobody ever appears to jump ahead.
 */
interface Serpent {
  head: Point; // front of the line
  perLane: number; // people in one lane
  spacing: number; // gap between people in a lane
  laneGap: number; // gap between lanes
  lanes: number; // lanes with ropes drawn; extra people keep snaking below
}

function serpentSlot(q: Serpent, k: number): Point {
  const lane = Math.floor(k / q.perLane);
  const i = k % q.perLane;
  const step = lane % 2 === 0 ? i : q.perLane - 1 - i;
  return pt(q.head.x - step * q.spacing, q.head.y + lane * q.laneGap);
}

/**
 * A point part way between two slots, so someone moving up the line follows
 * the lanes and turns at the end of each one instead of cutting across.
 */
function serpentAt(q: Serpent, d: number): Point {
  const k = Math.max(0, d);
  const a = serpentSlot(q, Math.floor(k));
  const b = serpentSlot(q, Math.floor(k) + 1);
  const t = k - Math.floor(k);
  return pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
}

/** How many lanes are roped open: just enough for everyone in or heading to the line. */
function openLanes(q: Serpent, people: number): number {
  return Math.max(1, Math.min(q.lanes, Math.floor(people / q.perLane) + 1));
}

/**
 * The way into the line for someone joining at slot k: up from below the
 * ropes, into the open end of the bottom lane, then along it to their spot.
 */
function joinRoute(q: Serpent, k: number): Point[] {
  const lane = Math.floor(k / q.perLane);
  const end = serpentSlot(q, lane * q.perLane + q.perLane - 1);
  return [pt(end.x, end.y + q.laneGap), end, serpentSlot(q, k)];
}

/** Draws the ropes for the open lanes of a snaking queue, with the way in left open at the bottom. */
function drawRopes(f: Graphics, q: Serpent, open: number): void {
  const right = q.head.x + q.spacing * 0.7;
  const left = q.head.x - (q.perLane - 1) * q.spacing - q.spacing * 0.7;
  const top = q.head.y - q.laneGap / 2;
  const gap = q.spacing * 1.2;
  const rope = { width: 1.2, color: C.rope };
  f.moveTo(left, top).lineTo(right, top).stroke(rope);
  for (let lane = 0; lane < open; lane++) {
    const y = top + (lane + 1) * q.laneGap;
    // Below each lane, the rope is open at that lane's far end: a turn into
    // the next lane, or for the bottom lane, the way in.
    if (lane % 2 === 0) f.moveTo(left + gap, y).lineTo(right, y);
    else f.moveTo(left, y).lineTo(right - gap, y);
    f.stroke(rope);
  }
  for (let lane = 0; lane <= open; lane++) {
    const y = top + lane * q.laneGap;
    f.circle(left, y, 2).circle(right, y, 2).fill(C.rope);
  }
}

/* ---------- Where each place is in the world ---------- */
const MID_Y = 380; // the main walkway through the building
const ENTRANCE = pt(30, MID_Y);
const CHECKIN = { x: 90, y: 220, w: 340, h: 340 };
const CHECKIN_DOOR = pt(CHECKIN.x + 20, MID_Y);
const CHECKIN_LINE: Serpent = { head: pt(330, 280), perLane: 11, spacing: 16, laneGap: 24, lanes: 6 };
const BOOTH_X = 385;
const BOOTH_Y = [280, 340, 400];
/** Online boarding-pass holders walk this side path, past the check-in lines. */
const PASS_PATH_Y = 525;
const SECURITY = { x: 460, y: 220, w: 270, h: 340 };
const SECURITY_LINE: Serpent = { head: pt(640, 290), perLane: 9, spacing: 15, laneGap: 22, lanes: 6 };
const SCANNER = pt(690, 290);
const BYPASS_Y = 525;
const BYPASS_START = pt(480, BYPASS_Y);
const BYPASS_END = pt(712, BYPASS_Y);
const SECURITY_EXIT = pt(722, 330);
const WAITING = { x: 790, y: 190, w: 270, h: 400 };
const WAITING_DOOR = pt(WAITING.x + 6, MID_Y);
/** People who find the waiting area full wait in a column beside its door. */
const OUTSIDE_LINE: Serpent = { head: pt(762, 360), perLane: 1, spacing: 0, laneGap: 0, lanes: 0 };
const GATE = { x: 1090, y: 170, w: 360, h: 420 };
const GATE_DESK = pt(1425, MID_Y);
/** The one line to the desk runs left from here. */
const DESK_LINE_HEAD = pt(1398, MID_Y);
const DESK_LINE_PER_ROW = 11;
const BOX_CELL = 13;
const BOX_COLUMNS = 4;
const BOX_TOP = GATE.y + 44;
const JETWAY_START_X = 1445;
const DOOR_X = 1570;
const ROW_PX = 48;
const AISLE_Y = MID_Y;
const SEAT_Y = [332, 356, 404, 428]; // window, aisle | aisle, window

/**
 * Zone boxes sit in a row above the desk line, zone 1 nearest the desk.
 * Each box has a spot for every seat in its zone.
 */
function boxRect(zone: number, capacity: number): { x: number; y: number; w: number; h: number } {
  const w = BOX_COLUMNS * BOX_CELL + 12;
  const h = Math.ceil(capacity / BOX_COLUMNS) * BOX_CELL + 12;
  return { x: GATE_DESK.x - 18 - (zone + 1) * (w + 16), y: BOX_TOP, w, h };
}

function boxSpot(zone: number, capacity: number, cell: number): Point {
  const r = boxRect(zone, capacity);
  return pt(r.x + 6 + BOX_CELL / 2 + (cell % BOX_COLUMNS) * BOX_CELL, r.y + 6 + BOX_CELL / 2 + Math.floor(cell / BOX_COLUMNS) * BOX_CELL);
}

/** A spot in the one line to the desk. It folds back in a second row if it gets long. */
function deskSlot(k: number): Point {
  const row = Math.floor(k / DESK_LINE_PER_ROW);
  const i = k % DESK_LINE_PER_ROW;
  const step = row % 2 === 0 ? i : DESK_LINE_PER_ROW - 1 - i;
  return pt(DESK_LINE_HEAD.x - step * 14, DESK_LINE_HEAD.y + row * 16);
}

/** A slot in the column of people waiting outside the waiting area. */
function outsideSlot(k: number): Point {
  const perColumn = 14;
  return pt(OUTSIDE_LINE.head.x - Math.floor(k / perColumn) * 13, OUTSIDE_LINE.head.y + (k % perColumn) * 14);
}

/** Where a cabin position (in rows) is drawn. Negative is the jet bridge. */
function cabinX(pos: number): number {
  if (pos < 0) return DOOR_X + (pos / balance.cabin.jetwayRows) * (DOOR_X - JETWAY_START_X);
  return DOOR_X + pos * ROW_PX;
}

function seatPoint(seat: number): Point {
  return pt(cabinX(rowPosition(rowOf(seat))), SEAT_Y[columnOf(seat)]);
}

/** What the drawing needs to know about every line this frame. */
interface Lines {
  index: Map<number, number>; // each person's place in their own line
  cell: Map<number, number>; // each person's spot in their zone's box
  capacity: number; // spots in each zone box
  stats: Stats;
  checkin: number; // people in the check-in line
  security: number; // people in the security line
  deskLine: number; // people in the line to the gate desk
}

/** A steady pseudo-random number from 0 to 1 for a passenger id, so each one mills in its own spot. */
function hash(id: number, salt: number): number {
  const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export class AirportScene {
  readonly world = new Container();
  private hud = new Container();
  private floor = new Graphics(); // things that don't move
  private g = new Graphics(); // things that move, redrawn every frame
  private camera: Camera;
  /** Where each passenger is drawn. They glide toward where the rules say they are. */
  private shown = new Map<number, Point>();
  private clock = 0;
  private lastBooths = -1;
  private lastRows = -1;
  private lastZones = -1;
  /** Where each passenger's current walk began. */
  private walk = new Map<number, { stage: Passenger['stage']; from: Point }>();
  /** Each person's place along a snaking line, moving up toward the front. */
  private queueAt = new Map<number, number>();

  private cash = label('$0', 26, C.cash, 'bold');
  private flights = label('', 13, C.dim);
  private status = label('', 15, C.text);
  private detail = label('', 13, C.dim);
  private speed = label('', 13, C.accent, 'bold');
  private labels = new Container();

  constructor(private app: Application) {
    this.world.addChild(this.floor, this.labels, this.g);
    this.hud.addChild(this.cash, this.flights, this.status, this.detail, this.speed);
    app.stage.addChild(this.world, this.hud);
    this.camera = new Camera(app, this.world, WORLD_W, WORLD_H);
  }

  /** Redraw everything from the current state. Called every frame. */
  draw(state: GameState, frameSeconds: number): void {
    this.clock += frameSeconds;
    this.camera.update();
    const s = computeStats(state);
    if (s.checkinBooths !== this.lastBooths || s.planeRows !== this.lastRows || s.zones !== this.lastZones) {
      this.drawFloor(s.checkinBooths, s.planeRows, s.zones);
      this.lastBooths = s.checkinBooths;
      this.lastRows = s.planeRows;
      this.lastZones = s.zones;
    }
    this.drawPlaneAndSeats(state, s.planeRows);
    this.drawPassengers(state, frameSeconds, s);
    this.drawHud(state, s.planeRows);
  }

  /* ---------- The building: drawn only when it changes ---------- */

  private drawFloor(booths: number, rows: number, zones: number): void {
    const f = this.floor;
    f.clear();
    this.labels.removeChildren().forEach((c) => c.destroy());
    const text = (t: string, x: number, y: number, size = 15, color = C.dim) => {
      const l = label(t, size, color);
      l.position.set(x, y);
      this.labels.addChild(l);
    };
    const area = (r: { x: number; y: number; w: number; h: number }, name: string) => {
      f.roundRect(r.x, r.y, r.w, r.h, 14).fill(C.panel).stroke({ width: 1.2, color: C.line, alpha: 0.7 });
      text(name, r.x + 12, r.y + 8);
    };

    // Entrance arrow.
    f.moveTo(4, MID_Y).lineTo(CHECKIN.x, MID_Y).stroke({ width: 2, color: C.dimLine });
    area(CHECKIN, 'Check-in');
    area(SECURITY, 'Security');
    area(WAITING, 'Waiting area');
    area(GATE, 'Gate 1');

    // Check-in booths: owned ones solid, the rest as outlines. (The rope lines are drawn each frame.)
    BOOTH_Y.forEach((y, i) => {
      const owned = i < booths;
      f.roundRect(BOOTH_X - 13, y - 14, 26, 28, 5)
        .fill({ color: owned ? 0x1d2c38 : C.panel })
        .stroke({ width: 1.3, color: owned ? C.line : C.dimLine });
    });
    // A roped lane along the wall for people who checked in online.
    f.moveTo(CHECKIN.x + 14, PASS_PATH_Y - 11).lineTo(CHECKIN.x + CHECKIN.w, PASS_PATH_Y - 11)
      .moveTo(CHECKIN.x + 34, PASS_PATH_Y + 11).lineTo(CHECKIN.x + CHECKIN.w, PASS_PATH_Y + 11)
      .stroke({ width: 1.2, color: C.rope });
    text('checked in online', CHECKIN.x + 40, PASS_PATH_Y + 14, 11);

    // Security: the scanner and the fast-pass lane.
    f.roundRect(SCANNER.x - 16, SCANNER.y - 22, 32, 44, 6).fill(0x1d2c38).stroke({ width: 1.3, color: C.line });
    f.moveTo(BYPASS_START.x, BYPASS_Y - 13).lineTo(BYPASS_END.x, BYPASS_Y - 13)
      .moveTo(BYPASS_START.x, BYPASS_Y + 13).lineTo(BYPASS_END.x, BYPASS_Y + 13)
      .stroke({ width: 1, color: C.ring, alpha: 0.5 });
    text('fast pass', BYPASS_START.x + 4, BYPASS_Y + 16, 11, C.ring);

    // The waiting area's door, with room for a line outside it.
    f.moveTo(WAITING.x, MID_Y - 18).lineTo(WAITING.x, MID_Y + 18).stroke({ width: 4, color: C.floor });

    // Gate: a box for each boarding zone (zone 1 nearest the desk), then one line to the desk.
    const capacity = Math.ceil((rows * balance.plane.seatsPerRow) / zones);
    for (let z = 0; z < zones; z++) {
      const r = boxRect(z, capacity);
      f.roundRect(r.x, r.y, r.w, r.h, 6).stroke({ width: 1.2, color: C.rope });
      text(zones > 1 ? `Zone ${z + 1}` : 'Boarding', r.x, r.y - 18, 12);
    }
    const lineEnd = deskSlot(DESK_LINE_PER_ROW - 1);
    // A rope along the bottom of the desk line; people step in from the boxes above.
    f.moveTo(lineEnd.x - 10, MID_Y + 10).lineTo(DESK_LINE_HEAD.x + 10, MID_Y + 10).stroke({ width: 1, color: C.rope });
    f.roundRect(GATE_DESK.x - 12, GATE_DESK.y - 34, 24, 18, 4).fill(0x1d2c38).stroke({ width: 1.2, color: C.line });
    text('desk', GATE_DESK.x - 13, GATE_DESK.y - 52, 11);

    // Jet bridge.
    f.rect(JETWAY_START_X, AISLE_Y - 12, DOOR_X - JETWAY_START_X, 24).fill(C.panel).stroke({ width: 1.2, color: C.line });

    // Gate 2: still being built.
    const g2 = { x: GATE.x, y: 615, w: 560, h: 120 };
    f.roundRect(g2.x, g2.y, g2.w, g2.h, 14).stroke({ width: 1.2, color: C.dimLine });
    for (let x = g2.x + 20; x < g2.x + g2.w - 20; x += 28)
      f.moveTo(x, g2.y + g2.h - 16).lineTo(x + 14, g2.y + 30).stroke({ width: 1, color: C.dimLine, alpha: 0.6 });
    text('Gate 2 · being built', g2.x + 14, g2.y + 8);

    // Seats label under the plane.
    text(`Plane · ${rows * balance.plane.seatsPerRow} seats`, DOOR_X - 10, AISLE_Y + 84, 13);
  }

  /* ---------- The plane and its seats ---------- */

  private drawPlaneAndSeats(state: GameState, rows: number): void {
    const g = this.g;
    g.clear();
    const flying = state.plane.phase === 'flying';
    const alpha = flying ? 0.3 : 1;
    const nose = DOOR_X - 60;
    const tail = cabinX(rowPosition(rows - 1)) + 50;
    const top = AISLE_Y - 72;
    const bottom = AISLE_Y + 72;
    g.moveTo(nose + 40, top)
      .lineTo(tail, top)
      .lineTo(tail + 34, AISLE_Y)
      .lineTo(tail, bottom)
      .lineTo(nose + 40, bottom)
      .quadraticCurveTo(nose - 30, AISLE_Y, nose + 40, top)
      .fill({ color: C.floor, alpha })
      .stroke({ width: 1.8, color: C.hull, alpha });
    g.rect(DOOR_X - 6, AISLE_Y - 10, tail - DOOR_X, 20).fill({ color: C.aisle, alpha });

    // Empty seats are dim outlines; a seated passenger fills one in their own color.
    for (let seat = 0; seat < state.plane.seats.length; seat++) {
      const p = seatPoint(seat);
      g.roundRect(p.x - 10, p.y - 10, 20, 20, 4).stroke({ width: 1.2, color: C.hull, alpha: 0.45 * alpha });
    }
  }

  /* ---------- Passengers ---------- */

  /** Where the rules say a passenger is, in world coordinates. */
  private target(p: Passenger, state: GameState, at: Lines, from: Point, frameSeconds: number): Point {
    const progress = p.duration > 0 ? 1 - Math.max(0, p.timer) / p.duration : 1;
    const k = at.index.get(p.id) ?? 0;
    // Served people step up to the booth, scanner or desk in the first moments of being served.
    const quick = Math.min(1, progress * 4);
    switch (p.stage) {
      case 'toCheckin':
        // Online boarding-pass holders head for their roped lane; everyone else joins the back of the line.
        return p.boardingPass
          ? along([ENTRANCE, CHECKIN_DOOR, pt(CHECKIN_DOOR.x, PASS_PATH_Y)], progress)
          : along([ENTRANCE, CHECKIN_DOOR, ...joinRoute(CHECKIN_LINE, at.checkin)], progress);
      case 'checkinQueue':
        return serpentAt(CHECKIN_LINE, this.queueSpot(p.id, k, frameSeconds));
      case 'checkin': {
        const booth = pt(BOOTH_X - 22, BOOTH_Y[p.booth] ?? BOOTH_Y[0]);
        return along([from, pt(CHECKIN_LINE.head.x + 18, CHECKIN_LINE.head.y), booth], quick);
      }
      case 'toSecurity': {
        const join = p.fastPass ? [BYPASS_START] : joinRoute(SECURITY_LINE, at.security);
        const below = pt(SECURITY.x + 12, p.fastPass ? BYPASS_Y : join[0].y);
        const route = p.boardingPass
          ? [from, pt(SECURITY.x - 10, PASS_PATH_Y), below]
          : [from, pt(BOOTH_X + 30, from.y), pt(BOOTH_X + 30, below.y), below];
        return along([...route, ...join], progress);
      }
      case 'securityQueue':
        return serpentAt(SECURITY_LINE, this.queueSpot(p.id, k, frameSeconds));
      case 'scanning':
        return along([from, SCANNER], quick);
      case 'bypass':
        return along([BYPASS_START, BYPASS_END], progress);
      case 'toWaiting':
        return along([from, SECURITY_EXIT, pt(SECURITY_EXIT.x + 20, MID_Y), WAITING_DOOR], progress);
      case 'waiting':
        return this.millSpot(p.id);
      case 'outsideWaiting':
        return outsideSlot(k);
      case 'toZone':
      case 'zoneBox': {
        const spot = boxSpot(zoneOf(p, at.stats), at.capacity, at.cell.get(p.id) ?? 0);
        return p.stage === 'toZone' ? along([from, spot], progress) : spot;
      }
      case 'toGate': {
        const tail = deskSlot(at.deskLine);
        return along([from, pt(from.x, tail.y - 22), pt(tail.x, tail.y - 22), tail], progress);
      }
      case 'gateLine':
        return deskSlot(k);
      case 'gateScan':
        return along([from, GATE_DESK], quick);
      case 'cabin':
        return pt(cabinX(p.pos), AISLE_Y);
      case 'seated': {
        // An aisle passenger who stood up to let their window neighbor in steps into the aisle.
        const shuffler = state.passengers.find(
          (q) => q.stage === 'cabin' && q.cabinPhase === 'shuffle' && neighborOf(q.seat) === p.seat,
        );
        if (shuffler) return pt(cabinX(shuffler.pos) - 0.55 * ROW_PX, AISLE_Y);
        return seatPoint(p.seat);
      }
    }
  }

  /**
   * Someone's place along a snaking line, moved up a little each frame
   * toward the spot the rules give them, so they walk the lanes in order.
   */
  private queueSpot(id: number, k: number, frameSeconds: number): number {
    const d = this.queueAt.get(id) ?? k;
    const next = d > k ? Math.max(k, d - 7 * frameSeconds) : k;
    this.queueAt.set(id, next);
    return next;
  }

  /** A spot on the waiting area's open floor that drifts slowly, so people mill about. */
  private millSpot(id: number): Point {
    const pad = 28;
    const x = WAITING.x + pad + hash(id, 1) * (WAITING.w - pad * 2);
    const y = WAITING.y + 40 + hash(id, 2) * (WAITING.h - 60);
    const t = this.clock * (0.3 + hash(id, 3) * 0.4);
    return pt(x + Math.sin(t + id) * 7, y + Math.cos(t * 0.8 + id) * 6);
  }

  private drawPassengers(state: GameState, frameSeconds: number, stats: Stats): void {
    const g = this.g;
    // Each person's place in their line, so the line is drawn in the order the rules keep.
    const index = new Map<number, number>();
    state.checkinQueue.forEach((id, i) => index.set(id, i));
    state.securityQueue.forEach((id, i) => index.set(id, i));
    state.waitingQueue.forEach((id, i) => index.set(id, i));
    state.gateLine.forEach((id, i) => index.set(id, i));

    // Every seat in a zone has its own spot in that zone's box.
    const cell = new Map<number, number>();
    const capacity = Math.ceil((stats.planeRows * balance.plane.seatsPerRow) / stats.zones);
    const flight = state.passengers
      .filter((p) => p.flight === state.plane.flight)
      .sort((a, b) => a.seat - b.seat);
    const used: number[] = [];
    for (const p of flight) {
      const z = zoneOf(p, stats);
      cell.set(p.id, used[z] ?? 0);
      used[z] = (used[z] ?? 0) + 1;
    }

    const heading = (stage: Passenger['stage'], skip: (p: Passenger) => boolean) =>
      state.passengers.filter((p) => p.stage === stage && !skip(p)).length;
    const lines: Lines = {
      index,
      cell,
      capacity,
      stats,
      checkin: state.checkinQueue.length,
      security: state.securityQueue.length,
      deskLine: state.gateLine.length,
    };

    // The rope lines open lane by lane as the line grows.
    drawRopes(g, CHECKIN_LINE, openLanes(CHECKIN_LINE, lines.checkin + heading('toCheckin', (p) => p.boardingPass)));
    drawRopes(g, SECURITY_LINE, openLanes(SECURITY_LINE, lines.security + heading('toSecurity', (p) => p.fastPass)));

    const byIdStage = new Map(state.passengers.map((p) => [p.id, p.stage]));
    const ease = 1 - Math.exp(-14 * frameSeconds);
    const alive = new Set<number>();
    const flying = state.plane.phase === 'flying';

    for (const p of state.passengers) {
      alive.add(p.id);
      // Remember where each walk started, so the walk follows the paths from there.
      const was = this.walk.get(p.id);
      const shownNow = this.shown.get(p.id);
      if (!was || was.stage !== p.stage) this.walk.set(p.id, { stage: p.stage, from: shownNow ? { ...shownNow } : ENTRANCE });
      const from = this.walk.get(p.id)!.from;

      const to = this.target(p, state, lines, from, frameSeconds);
      const at = shownNow ?? { ...to };
      // Seats, the aisle and the lines snap closer so jams and queues read
      // exactly (nobody cuts across a rope); the open floor glides.
      const exact = p.stage === 'cabin' || p.stage === 'checkinQueue' || p.stage === 'securityQueue' || p.stage.startsWith('to');
      const e = exact ? Math.max(ease, 0.6) : ease;
      at.x += (to.x - at.x) * e;
      at.y += (to.y - at.y) * e;
      this.shown.set(p.id, at);

      const color = balance.tiers[p.tier].color;
      const alpha = flying && p.stage === 'seated' ? 0.3 : 1;

      // Spending in the waiting area: a soft glow, not money pops.
      if (p.stage === 'waiting') {
        const pulse = 0.12 + 0.08 * Math.sin(this.clock * 2 + p.id);
        g.circle(at.x, at.y, 12).fill({ color, alpha: pulse });
      }

      g.circle(at.x, at.y, 6).fill({ color, alpha });

      // Fast pass: a ring around the dot that slowly fades in and out.
      if (p.fastPass) {
        const fade = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(this.clock * 1.6 + p.id));
        g.circle(at.x, at.y, 9.5).stroke({ width: 1.4, color: C.ring, alpha: fade * alpha });
      }
      // Being served (booth, scanner, desk, stowing a bag): a small bar beside the dot fills up.
      const served =
        p.stage === 'checkin' || p.stage === 'scanning' || p.stage === 'gateScan' ||
        (p.stage === 'cabin' && p.cabinPhase === 'stowing');
      if (served && p.duration > 0) {
        const done = Math.min(1, 1 - p.timer / p.duration);
        g.rect(at.x + 10, at.y - 7, 3, 14).fill({ color: C.dimLine });
        g.rect(at.x + 10, at.y + 7 - 14 * done, 3, 14 * done).fill({ color: C.cash });
      }
      // A carry-on bag is the only marker: a yellow square at their side, lifted overhead while stowing.
      if (p.carryOn && p.stage !== 'seated') {
        if (p.stage === 'cabin' && p.cabinPhase === 'stowing') {
          const lift = p.duration > 0 ? 1 - p.timer / p.duration : 1;
          g.roundRect(at.x - 6, at.y - 16 - lift * 8, 12, 8, 2).fill(C.bag);
        } else {
          g.rect(at.x + 4, at.y + 3, 4, 4).fill(C.bag);
        }
      }
    }

    for (const id of this.shown.keys()) if (!alive.has(id)) this.shown.delete(id);
    for (const id of this.walk.keys()) if (!alive.has(id)) this.walk.delete(id);
    for (const [id, d] of this.queueAt) {
      const p = byIdStage.get(id);
      if (p !== 'checkinQueue' && p !== 'securityQueue') this.queueAt.delete(id);
      else if (d < 0) this.queueAt.delete(id);
    }
  }

  /* ---------- Text on top of the screen (doesn't zoom) ---------- */

  private drawHud(state: GameState, rows: number): void {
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
    const seats = rows * balance.plane.seatsPerRow;
    if (plane.phase === 'flying') {
      this.status.text = `Flight ${plane.flight} in the air · lands in ${Math.ceil(plane.timer)}s`;
    } else if (plane.phase === 'turnaround') {
      this.status.text = `Getting the plane ready for flight ${plane.flight}`;
    } else {
      const seated = state.passengers.filter((p) => p.flight === plane.flight && p.stage === 'seated').length;
      const zones = computeStats(state).zones;
      if (plane.zonesCalled === 0) {
        const boxed = state.passengers.filter((p) => p.flight === plane.flight && p.stage === 'zoneBox').length;
        this.status.text = `Flight ${plane.flight}: filling the zone boxes · ${boxed} of ${seats} ready`;
      } else {
        const left = plane.scheduledDeparture - state.time;
        const zoneText = zones > 1 ? ` · zone ${Math.min(plane.zonesCalled, zones)} of ${zones} called` : '';
        const clock = left >= 0 ? `${Math.ceil(left)}s to stay on time` : 'running late';
        this.status.text = `Boarding flight ${plane.flight}${zoneText} · ${seated} of ${seats} seated · ${clock}`;
      }
    }
    this.status.anchor.set(0.5, 1);
    this.status.position.set(w / 2, h - 38);

    const st = state.stats;
    const last = st.boardingTimes[st.boardingTimes.length - 1];
    const jam = st.jamTimes[st.jamTimes.length - 1];
    this.detail.text =
      last === undefined
        ? `On-time target: ${scheduleSeconds(seats)}s of boarding`
        : `Last boarding ${last.toFixed(0)}s (${st.lastOnTime ? 'on time' : 'late'}) · aisle hold-ups ${jam.toFixed(0)}s · landing paid $${st.lastPayout.toFixed(0)}`;
    this.detail.anchor.set(0.5, 1);
    this.detail.position.set(w / 2, h - 18);
  }

  /** Point the camera at the whole airport, or just the plane. */
  focus(on: 'airport' | 'plane'): void {
    if (on === 'airport') this.camera.reset();
    else this.camera.lookAt(1720, AISLE_Y, 2.0);
  }
}

/** A small helper for making text. */
function label(text: string, size: number, color: number, weight: 'normal' | 'bold' = 'normal'): Text {
  return new Text({
    text,
    style: { fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontSize: size, fill: color, fontWeight: weight },
  });
}
