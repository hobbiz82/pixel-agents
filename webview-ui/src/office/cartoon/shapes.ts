/**
 * mptl fork (Q11): drawing primitives for the cartoon office. Every drawer
 * works in sprite pixels on a context already scaled by the zoom, so shapes
 * are crisp vector paths at the screen's own resolution.
 */
import {
  CARTOON_OUTLINE,
  CARTOON_OUTLINE_MIN_DEVICE_PX,
  CARTOON_OUTLINE_WIDTH,
  CARTOON_SHADOW,
} from '../../constants.js';

/** Outline width in sprite px for a context scaled by `scale` device px per sprite px. */
export function outlineWidth(scale: number): number {
  return Math.max(CARTOON_OUTLINE_WIDTH, CARTOON_OUTLINE_MIN_DEVICE_PX / scale);
}

/** Set the shared outline style; call once after scaling the context. */
export function beginInk(ctx: CanvasRenderingContext2D, scale: number): void {
  ctx.lineWidth = outlineWidth(scale);
  ctx.strokeStyle = CARTOON_OUTLINE;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Filled + outlined rounded box. */
export function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke = true,
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

/** Flat rounded box with no outline (highlights, inner panels). */
export function flat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
): void {
  box(ctx, x, y, w, h, r, fill, false);
}

export function circle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke = true,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

export function ellipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  stroke = true,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

/** Soft contact shadow on the floor. */
export function shadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  ellipse(ctx, cx, cy, rx, ry, CARTOON_SHADOW, false);
}

export function line(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
