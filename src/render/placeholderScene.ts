/**
 * PLACEHOLDER SCENE
 *
 * Draws the game state on screen with PixiJS. It only reads the state; it
 * never changes the rules. Everything here will be replaced by the real
 * zoomable airport and cabin views, but it proves the whole pipeline works:
 * rules -> state -> drawing -> your screen.
 *
 * We draw in a fixed 900 x 500 "design space" and scale it to fit any
 * screen, so positions below are in those design units.
 */
import { Container, Graphics, Text, type Application } from 'pixi.js';
import { balance, seatCount } from '../data/balance';
import { rowPosition } from '../game/simulation';
import type { GameState } from '../game/state';

const W = 900;
const H = 500;

/** The clean dark schematic palette from the plan. */
const C = {
  panel: 0x111a23,
  line: 0x2f8fa6,
  hull: 0x5fd4e6,
  aisle: 0x16222d,
  waiting: 0x9fb3c4,
  moving: 0x5fd4e6,
  seated: 0x5fd4e6,
  bag: 0xffd34d,
  accent: 0xff7a33,
  cash: 0x5fe08a,
  text: 0xdbe6ef,
  dim: 0x8494a3,
};

/** Layout of the cabin, in design units. */
const AISLE_Y = 270;
const DOOR_X = 300;
const ROW_SPACING = 66;
const SEAT_OFFSET_Y = 40;
const SEAT_SIZE = 24;

/** Where something `pos` rows down the aisle is drawn. */
const aisleX = (pos: number) => DOOR_X + pos * ROW_SPACING;

export class PlaceholderScene {
  private root = new Container();
  private g = new Graphics();
  private title = label('JETWAY', 26, C.text, 'bold');
  private subtitle = label('Placeholder build · the real game starts here', 14, C.dim);
  private cash = label('$0', 26, C.cash, 'bold');
  private flights = label('0 flights landed', 14, C.dim);
  private gateLabel = label('Gate', 15, C.text);
  private status = label('', 16, C.text);
  private speed = label('', 14, C.accent, 'bold');
  private popup = label('', 22, C.cash, 'bold');
  private popupTimer = 0;
  private lastFlights = -1;

  constructor(private app: Application) {
    this.root.addChild(
      this.g,
      this.title,
      this.subtitle,
      this.cash,
      this.flights,
      this.gateLabel,
      this.status,
      this.speed,
      this.popup,
    );
    app.stage.addChild(this.root);

    this.title.position.set(40, 34);
    this.subtitle.position.set(40, 68);
    this.cash.anchor.set(1, 0);
    this.cash.position.set(W - 40, 34);
    this.flights.anchor.set(1, 0);
    this.flights.position.set(W - 40, 68);
    this.gateLabel.position.set(56, AISLE_Y - 74);
    this.status.position.set(40, H - 60);
    this.speed.anchor.set(1, 0);
    this.speed.position.set(W - 40, H - 58);
    this.popup.anchor.set(0.5);

  }

  /** Scale the design space to fit the window, centered. */
  private fit(): void {
    const { width, height } = this.app.screen;
    const s = Math.min(width / W, height / H);
    this.root.scale.set(s);
    this.root.position.set((width - W * s) / 2, (height - H * s) / 2);
  }

  /** Redraw everything from the current state. Called every frame. */
  draw(state: GameState, frameSeconds: number): void {
    this.fit(); // cheap, and keeps up when the window or phone rotates
    const g = this.g;
    g.clear();

    // --- Top bar text ---
    this.cash.text = '$' + state.cash.toLocaleString('en-US');
    this.flights.text = state.flightsLanded + (state.flightsLanded === 1 ? ' flight' : ' flights') + ' landed';
    this.speed.text = state.speed === 1 ? '' : 'Speed ×' + state.speed;

    // --- Gate: a box with the waiting passengers in it ---
    g.roundRect(40, AISLE_Y - 84, 180, 168, 12).fill(C.panel).stroke({ width: 1.3, color: C.line });
    for (let i = 0; i < state.gateQueue; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      g.circle(70 + col * 24, AISLE_Y - 30 + row * 24, 7).fill(C.waiting);
    }

    // --- Jet bridge from the gate to the plane's door ---
    g.rect(220, AISLE_Y - 13, DOOR_X - 220, 26).fill(C.panel).stroke({ width: 1.3, color: C.line });

    // --- The plane ---
    const flying = state.phase === 'flying';
    const lift = flying ? -18 : 0; // the plane rises a little when in the air
    const alpha = flying ? 0.55 : 1;
    const noseX = DOOR_X - 40;
    const tailX = aisleX(rowPosition(balance.plane.rows - 1)) + 70;
    const top = AISLE_Y - 72 + lift;
    const bottom = AISLE_Y + 72 + lift;
    g.moveTo(noseX + 50, top)
      .lineTo(tailX, top)
      .lineTo(tailX + 30, AISLE_Y + lift)
      .lineTo(tailX, bottom)
      .lineTo(noseX + 50, bottom)
      .quadraticCurveTo(noseX - 20, AISLE_Y + lift, noseX + 50, top)
      .fill({ color: 0x0f1720, alpha })
      .stroke({ width: 1.8, color: C.hull, alpha });
    g.rect(DOOR_X - 8, AISLE_Y - 11 + lift, tailX - DOOR_X, 22).fill({ color: C.aisle, alpha });

    // Seats: an empty seat is a square, a seated passenger is a circle.
    for (let seat = 0; seat < seatCount; seat++) {
      const row = Math.floor(seat / balance.plane.seatsPerRow);
      const side = seat % balance.plane.seatsPerRow === 0 ? -1 : 1;
      const x = aisleX(rowPosition(row));
      const y = AISLE_Y + side * SEAT_OFFSET_Y + lift;
      if (state.seated[seat]) {
        g.circle(x, y, 10).fill({ color: C.seated, alpha });
      } else {
        g.roundRect(x - SEAT_SIZE / 2, y - SEAT_SIZE / 2, SEAT_SIZE, SEAT_SIZE, 4).stroke({
          width: 1.5,
          color: C.hull,
          alpha: 0.85 * alpha,
        });
      }
    }

    // Passengers in the aisle. Someone stowing has a bag above their head.
    for (const p of state.aisle) {
      const x = aisleX(p.pos);
      g.circle(x, AISLE_Y, 8).fill(C.moving);
      if (p.phase === 'stowing') {
        g.roundRect(x - 8, AISLE_Y - 26, 16, 11, 2).fill(C.bag);
      }
    }

    // --- Status line at the bottom ---
    if (flying) {
      const secs = Math.ceil(state.flightTimer);
      this.status.text = 'In the air · lands in ' + secs + 's and pays $' + balance.flight.landingBonus;
      const done = 1 - state.flightTimer / balance.flight.flightSeconds;
      g.roundRect(40, H - 30, 320, 8, 4).fill(0x2f3d4a);
      g.roundRect(40, H - 30, 320 * done, 8, 4).fill(C.accent);
    } else {
      const seated = state.seated.filter(Boolean).length;
      const jammed = state.aisle.some((p) => p.phase === 'stowing') && state.aisle.length > 1;
      this.status.text =
        'Boarding · ' + seated + ' of ' + seatCount + ' seated' + (jammed ? ' · a bag is holding up the aisle' : '');
    }

    // --- "+$20" popup when a plane lands ---
    if (this.lastFlights >= 0 && state.flightsLanded > this.lastFlights) {
      this.popup.text = '+$' + balance.flight.landingBonus * (state.flightsLanded - this.lastFlights);
      this.popupTimer = 1.5;
    }
    this.lastFlights = state.flightsLanded;
    this.popupTimer = Math.max(0, this.popupTimer - frameSeconds);
    this.popup.alpha = Math.min(1, this.popupTimer);
    this.popup.position.set(W - 90, 120 - (1.5 - this.popupTimer) * 20);
  }
}

/** A small helper for making text. */
function label(text: string, size: number, color: number, weight: 'normal' | 'bold' = 'normal'): Text {
  return new Text({
    text,
    style: { fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontSize: size, fill: color, fontWeight: weight },
  });
}
