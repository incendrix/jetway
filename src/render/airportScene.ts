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
 *                (booths)    (scanner     (open floor,     (agent)
 *                             + bypass)    room limit)
 *
 * Everything is drawn in a fixed 1600 × 700 "world". The camera scales it
 * to fit the screen; pinch or scroll to zoom, drag to pan, double-tap to
 * see the whole airport again.
 */
import { Container, Graphics, Text, type Application } from 'pixi.js';
import { balance } from '../data/balance';
import { columnOf, rowOf, rowPosition, scheduleSeconds, neighborOf } from '../game/simulation';
import type { GameState, Passenger } from '../game/state';
import { computeStats } from '../game/stats';
import { Camera } from './camera';

export const WORLD_W = 1600;
export const WORLD_H = 700;

/** The clean dark schematic palette. */
const C = {
  floor: 0x0f1720,
  panel: 0x111a23,
  line: 0x2f8fa6,
  dimLine: 0x26323d,
  hull: 0x5fd4e6,
  aisle: 0x16222d,
  bag: 0xffd34d,
  ring: 0x5fd4e6,
  pass: 0xffffff,
  cash: 0x5fe08a,
  text: 0xdbe6ef,
  dim: 0x8494a3,
  accent: 0xff7a33,
};

type Point = { x: number; y: number };
const pt = (x: number, y: number): Point => ({ x, y });
const lerp = (a: Point, b: Point, t: number): Point => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);

/* ---------- Where each place is in the world ---------- */
const ENTRANCE = pt(50, 360);
const CHECKIN_ENTRY = pt(140, 360);
const BOOTH_X = 330;
const BOOTH_Y = [290, 360, 430];
const CHECKIN_EXIT = pt(380, 360);
const CHECKIN_QUEUE_HEAD = pt(270, 360);
const SECURITY_ENTRY = pt(430, 350);
const SCANNER = pt(545, 320);
const SECURITY_QUEUE_HEAD = pt(510, 320);
const BYPASS_START = pt(440, 410);
const BYPASS_END = pt(610, 410);
const SECURITY_EXIT = pt(620, 360);
const WAITING = { x: 700, y: 190, w: 250, h: 330 };
const OUTSIDE_WAITING = pt(670, 470);
const GATE_DESK = pt(1010, 300);
const GATE_LINE_HEAD = pt(1010, 330);
const JETWAY_START_X = 1030;
const DOOR_X = 1140;
const ROW_PX = 48;
const AISLE_Y = 300;
const SEAT_Y = [252, 276, 324, 348]; // window, aisle | aisle, window

/** Where a cabin position (in rows) is drawn. Negative is the jet bridge. */
function cabinX(pos: number): number {
  if (pos < 0) return DOOR_X + (pos / balance.cabin.jetwayRows) * (DOOR_X - JETWAY_START_X);
  return DOOR_X + pos * ROW_PX;
}

function seatPoint(seat: number): Point {
  return pt(cabinX(rowPosition(rowOf(seat))), SEAT_Y[columnOf(seat)]);
}

/** A slot in a line that runs left from its head, wrapping into rows. */
function lineSlot(head: Point, k: number, perRow: number, spacing: number): Point {
  return pt(head.x - (k % perRow) * spacing, head.y + Math.floor(k / perRow) * spacing);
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
    if (s.checkinBooths !== this.lastBooths || s.planeRows !== this.lastRows) {
      this.drawFloor(s.checkinBooths, s.planeRows);
      this.lastBooths = s.checkinBooths;
      this.lastRows = s.planeRows;
    }
    this.drawPlaneAndSeats(state, s.planeRows);
    this.drawPassengers(state, frameSeconds);
    this.drawHud(state, s.planeRows);
  }

  /* ---------- The building: drawn only when it changes ---------- */

  private drawFloor(booths: number, rows: number): void {
    const f = this.floor;
    f.clear();
    this.labels.removeChildren().forEach((c) => c.destroy());
    const area = (x: number, y: number, w: number, h: number, name: string, color: number = C.line) => {
      f.roundRect(x, y, w, h, 14).fill(C.panel).stroke({ width: 1.2, color, alpha: 0.7 });
      const t = label(name, 15, C.dim);
      t.position.set(x + 12, y + 8);
      this.labels.addChild(t);
    };

    // Entrance arrow.
    f.moveTo(20, ENTRANCE.y).lineTo(ENTRANCE.x + 30, ENTRANCE.y).stroke({ width: 2, color: C.dimLine });
    area(110, 230, 280, 260, 'Check-in');
    area(415, 230, 215, 260, 'Security');
    area(WAITING.x, WAITING.y, WAITING.w, WAITING.h, 'Waiting area');
    area(975, 220, 60, 160, 'Gate 1');

    // Check-in booths: owned ones solid, the rest as outlines.
    BOOTH_Y.forEach((y, i) => {
      const owned = i < booths;
      f.roundRect(BOOTH_X, y - 14, 26, 28, 5)
        .fill({ color: owned ? 0x1d2c38 : C.panel })
        .stroke({ width: 1.3, color: owned ? C.line : C.dimLine });
    });

    // Security: the scanner and the bypass lane.
    f.roundRect(SCANNER.x - 16, SCANNER.y - 22, 32, 44, 6).fill(0x1d2c38).stroke({ width: 1.3, color: C.line });
    f.moveTo(BYPASS_START.x, BYPASS_START.y - 14)
      .lineTo(BYPASS_END.x, BYPASS_END.y - 14)
      .moveTo(BYPASS_START.x, BYPASS_START.y + 14)
      .lineTo(BYPASS_END.x, BYPASS_END.y + 14)
      .stroke({ width: 1, color: C.ring, alpha: 0.5 });
    const bypass = label('bypass', 11, C.ring);
    bypass.position.set(BYPASS_START.x + 4, BYPASS_START.y + 16);
    this.labels.addChild(bypass);

    // Gate desk and jet bridge.
    f.roundRect(GATE_DESK.x - 12, GATE_DESK.y - 30, 24, 16, 4).fill(0x1d2c38).stroke({ width: 1.2, color: C.line });
    f.rect(JETWAY_START_X, AISLE_Y - 12, DOOR_X - JETWAY_START_X, 24).fill(C.panel).stroke({ width: 1.2, color: C.line });

    // Gate 2: still being built.
    f.roundRect(975, 470, 560, 150, 14).stroke({ width: 1.2, color: C.dimLine });
    for (let x = 995; x < 1515; x += 28) f.moveTo(x, 600).lineTo(x + 14, 490).stroke({ width: 1, color: C.dimLine, alpha: 0.6 });
    const g2 = label('Gate 2 · being built', 15, C.dim);
    g2.position.set(990, 478);
    this.labels.addChild(g2);

    // Rows label under the plane.
    const plane = label(`Plane · ${rows * balance.plane.seatsPerRow} seats`, 13, C.dim);
    plane.position.set(DOOR_X - 10, 380);
    this.labels.addChild(plane);
  }

  /* ---------- The plane and its seats ---------- */

  private drawPlaneAndSeats(state: GameState, rows: number): void {
    const g = this.g;
    g.clear();
    const flying = state.plane.phase === 'flying';
    const alpha = flying ? 0.3 : 1;
    const nose = DOOR_X - 60;
    const tail = cabinX(rowPosition(rows - 1)) + 50;
    g.moveTo(nose + 40, 228)
      .lineTo(tail, 228)
      .lineTo(tail + 34, AISLE_Y)
      .lineTo(tail, 372)
      .lineTo(nose + 40, 372)
      .quadraticCurveTo(nose - 30, AISLE_Y, nose + 40, 228)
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
  private target(p: Passenger, state: GameState, lineIndex: Map<number, number>): Point {
    const progress = p.duration > 0 ? 1 - Math.max(0, p.timer) / p.duration : 1;
    const k = lineIndex.get(p.id) ?? 0;
    switch (p.stage) {
      case 'toCheckin':
        return lerp(ENTRANCE, CHECKIN_ENTRY, progress);
      case 'checkinQueue':
        return lineSlot(CHECKIN_QUEUE_HEAD, k, 9, 15);
      case 'checkin':
        return pt(BOOTH_X - 14, BOOTH_Y[p.booth] ?? BOOTH_Y[0]);
      case 'toSecurity':
        return lerp(p.boardingPass ? CHECKIN_ENTRY : CHECKIN_EXIT, SECURITY_ENTRY, progress);
      case 'securityQueue':
        return lineSlot(SECURITY_QUEUE_HEAD, k, 6, 14);
      case 'scanning':
        return SCANNER;
      case 'bypass':
        return lerp(BYPASS_START, BYPASS_END, progress);
      case 'toWaiting':
        return lerp(SECURITY_EXIT, pt(WAITING.x + 20, 360), progress);
      case 'waiting':
        return this.millSpot(p.id);
      case 'outsideWaiting':
        return lineSlot(OUTSIDE_WAITING, k, 4, 13);
      case 'toGate':
        return lerp(this.millSpot(p.id), lineSlot(GATE_LINE_HEAD, 6, 1, 14), progress);
      case 'gateLine':
        return pt(GATE_LINE_HEAD.x - Math.floor(k / 12) * 14, GATE_LINE_HEAD.y + (k % 12) * 14);
      case 'gateScan':
        return GATE_DESK;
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

  /** A spot on the waiting area's open floor that drifts slowly, so people mill about. */
  private millSpot(id: number): Point {
    const pad = 28;
    const x = WAITING.x + pad + hash(id, 1) * (WAITING.w - pad * 2);
    const y = WAITING.y + 40 + hash(id, 2) * (WAITING.h - 60);
    const t = this.clock * (0.3 + hash(id, 3) * 0.4);
    return pt(x + Math.sin(t + id) * 7, y + Math.cos(t * 0.8 + id) * 6);
  }

  private drawPassengers(state: GameState, frameSeconds: number): void {
    const g = this.g;
    const lineIndex = new Map<number, number>();
    state.checkinQueue.forEach((id, i) => lineIndex.set(id, i));
    state.securityQueue.forEach((id, i) => lineIndex.set(id, i));
    state.gateLine.forEach((id, i) => lineIndex.set(id, i));
    let outside = 0;
    for (const p of state.passengers) if (p.stage === 'outsideWaiting') lineIndex.set(p.id, outside++);

    const ease = 1 - Math.exp(-14 * frameSeconds);
    const alive = new Set<number>();
    const flying = state.plane.phase === 'flying';

    for (const p of state.passengers) {
      alive.add(p.id);
      const to = this.target(p, state, lineIndex);
      const at = this.shown.get(p.id) ?? { ...to };
      // Seats and the aisle snap closer so jams read exactly; the terminal glides.
      const e = p.stage === 'cabin' ? Math.max(ease, 0.5) : ease;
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

      // Fast pass: a ring that sits on top of the dot and spins while it's working.
      if (p.fastPass) {
        g.circle(at.x, at.y, 9.5).stroke({ width: 1.3, color: C.ring, alpha: 0.6 * alpha });
        if (p.stage === 'bypass' || p.stage === 'toSecurity') {
          const a = this.clock * 6;
          g.arc(at.x, at.y, 9.5, a, a + 1.6).stroke({ width: 2.4, color: C.ring, alpha });
        }
      }
      // Boarding pass from the website: a small white card, until they're on the plane.
      if (p.boardingPass && p.stage !== 'seated' && p.stage !== 'cabin') {
        g.rect(at.x + 5, at.y - 9, 6, 4).fill({ color: C.pass, alpha: 0.85 });
      }
      // A carry-on bag: a yellow square at their side, lifted overhead while stowing.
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
      const left = plane.scheduledDeparture - state.time;
      const zones = computeStats(state).zones;
      const zoneText = zones > 1 ? ` · zone ${Math.min(plane.zonesCalled, zones)} of ${zones} called` : '';
      const clock = left >= 0 ? `${Math.ceil(left)}s to stay on time` : 'running late';
      this.status.text = `Boarding flight ${plane.flight}${zoneText} · ${seated} of ${seats} seated · ${clock}`;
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
    else this.camera.lookAt(1300, 320, 2.2);
  }
}

/** A small helper for making text. */
function label(text: string, size: number, color: number, weight: 'normal' | 'bold' = 'normal'): Text {
  return new Text({
    text,
    style: { fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontSize: size, fill: color, fontWeight: weight },
  });
}
