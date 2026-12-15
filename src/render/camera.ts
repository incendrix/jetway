/**
 * CAMERA: zoom and pan around the airport.
 *
 *   - Scroll wheel or pinch with two fingers: zoom in and out.
 *   - Drag with a mouse or one finger: move around.
 *   - Double-click or double-tap: back to the whole airport.
 *
 * It listens to the browser's own pointer events on the canvas, and moves
 * the `world` container that everything in the airport is drawn into.
 */
import type { Application, Container } from 'pixi.js';

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

export class Camera {
  /** 1 shows the whole airport. 2 is twice as close. */
  private zoom = 1;
  /** The point in the world that sits in the middle of the screen. */
  private cx: number;
  private cy: number;
  private pointers = new Map<number, { x: number; y: number }>();
  private lastTap = 0;

  constructor(
    private app: Application,
    private world: Container,
    private worldW: number,
    private worldH: number,
  ) {
    this.cx = worldW / 2;
    this.cy = worldH / 2;
    const el = app.canvas;
    el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.pointers.delete(e.pointerId));
    el.addEventListener('pointercancel', (e) => this.pointers.delete(e.pointerId));
    el.addEventListener('pointerleave', (e) => this.pointers.delete(e.pointerId));
  }

  /** The scale that fits the whole world on screen at zoom 1. */
  private fitScale(): number {
    const { width, height } = this.app.screen;
    return Math.min(width / this.worldW, height / this.worldH) * 0.96;
  }

  private scale(): number {
    return this.fitScale() * this.zoom;
  }

  /** Apply the camera to the world container. Called every frame. */
  update(): void {
    const { width, height } = this.app.screen;
    const s = this.scale();
    // Keep the view from drifting off the airport.
    const halfW = width / s / 2;
    const halfH = height / s / 2;
    this.cx = halfW * 2 >= this.worldW ? this.worldW / 2 : clamp(this.cx, halfW, this.worldW - halfW);
    this.cy = halfH * 2 >= this.worldH ? this.worldH / 2 : clamp(this.cy, halfH, this.worldH - halfH);
    this.world.scale.set(s);
    this.world.position.set(width / 2 - this.cx * s, height / 2 - this.cy * s);
  }

  reset(): void {
    this.zoom = 1;
    this.cx = this.worldW / 2;
    this.cy = this.worldH / 2;
  }

  lookAt(x: number, y: number, zoom: number): void {
    this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    this.cx = x;
    this.cy = y;
  }

  /** Zoom by `factor`, keeping the world point under the screen point (sx, sy) still. */
  private zoomAt(sx: number, sy: number, factor: number): void {
    const { width, height } = this.app.screen;
    const before = this.scale();
    const wx = this.cx + (sx - width / 2) / before;
    const wy = this.cy + (sy - height / 2) / before;
    this.zoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const after = this.scale();
    this.cx = wx - (sx - width / 2) / after;
    this.cy = wy - (sy - height / 2) / after;
  }

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  }

  private onDown(e: PointerEvent): void {
    this.pointers.set(e.pointerId, this.local(e));
    const now = performance.now();
    if (this.pointers.size === 1 && now - this.lastTap < 300) this.reset();
    this.lastTap = now;
  }

  private onMove(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const next = this.local(e);
    if (this.pointers.size === 1) {
      // Drag: move the view the opposite way to the finger.
      const s = this.scale();
      this.cx -= (next.x - prev.x) / s;
      this.cy -= (next.y - prev.y) / s;
    } else if (this.pointers.size === 2) {
      // Pinch: zoom by how much the distance between the two fingers changed.
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) this.zoomAt((next.x + other.x) / 2, (next.y + other.y) / 2, after / before);
    }
    this.pointers.set(e.pointerId, next);
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
