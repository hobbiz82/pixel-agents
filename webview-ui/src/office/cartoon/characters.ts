/**
 * mptl fork (Q11): chibi characters and pets for the cartoon office — big
 * round head, small body, shirt colour per agent (style 2 of
 * docs/design/phong-cach-game, functions `casual()` + `chibi()`).
 *
 * Drawn every frame as vector paths at screen resolution (they animate, and a
 * dozen of them cost far less than a frame budget). Anchor = bottom-centre at
 * the feet, the same anchor the pixel sprites use, so hit-testing, labels and
 * bubbles line up unchanged.
 */
import {
  CARTOON_ARM_SWING,
  CARTOON_BLUSH,
  CARTOON_BODY_BOTTOM,
  CARTOON_BODY_H,
  CARTOON_BODY_W,
  CARTOON_BOOK,
  CARTOON_EYE,
  CARTOON_HEAD_CENTER_Y,
  CARTOON_HEAD_RADIUS,
  CARTOON_LEG_H,
  CARTOON_PANTS,
  CARTOON_PET_BODY_H,
  CARTOON_PET_BODY_W,
  CARTOON_PET_CAT,
  CARTOON_PET_CAT_LIGHT,
  CARTOON_PET_CLAUDIO,
  CARTOON_PET_CLAUDIO_DARK,
  CARTOON_SELECTION_OUTLINE,
  CARTOON_SELECTION_WIDTH,
  CARTOON_SKIN,
  CARTOON_WALK_BOB,
} from '../../constants.js';
import type { CartoonPose, ChibiLook } from './characterPose.js';
import { cartoonMugShotFrame, MUG_SHOT_POSE } from './characterPose.js';
import { shade } from './colors.js';
import { beginInk, box, circle, ellipse, roundRectPath, shadow } from './shapes.js';

/** Bounding box of a chibi around its anchor, sprite px (for offscreen ghosts). */
const BOX_HALF_W = 10;
const BOX_TOP = CARTOON_HEAD_CENTER_Y + CARTOON_HEAD_RADIUS + 3;
const BOX_BOTTOM = 3;

// ── Chibi ───────────────────────────────────────────────────────

function drawHead(
  ctx: CanvasRenderingContext2D,
  look: ChibiLook,
  pose: CartoonPose,
  hy: number,
): void {
  const r = CARTOON_HEAD_RADIUS;
  circle(ctx, 0, hy, r, CARTOON_SKIN);
  ctx.fillStyle = look.hair;
  switch (pose.facing) {
    case 'back':
      circle(ctx, 0, hy, r, look.hair);
      ctx.save();
      ctx.strokeStyle = shade(look.hair, 0.25);
      ctx.beginPath();
      ctx.arc(0, hy - 1, r * 0.55, Math.PI * 1.1, Math.PI * 1.6);
      ctx.stroke();
      ctx.restore();
      break;
    case 'front': {
      // Hair cap over the top half with a side-swept fringe (as in chibi()).
      ctx.beginPath();
      ctx.moveTo(-r, hy - 0.4);
      ctx.arc(0, hy, r, Math.PI, 0);
      ctx.quadraticCurveTo(r * 0.35, hy - r * 0.55, -r * 0.25, hy - r * 0.35);
      ctx.quadraticCurveTo(-r * 0.7, hy - r * 0.18, -r, hy - 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      circle(ctx, -2.3, hy + 1, 0.85, CARTOON_EYE, false);
      circle(ctx, 2.3, hy + 1, 0.85, CARTOON_EYE, false);
      circle(ctx, -3.8, hy + 2.9, 1, CARTOON_BLUSH, false);
      circle(ctx, 3.8, hy + 2.9, 1, CARTOON_BLUSH, false);
      break;
    }
    default: {
      // Profile facing right (left is mirrored by the caller): hair over the
      // top and the back of the head, one eye and a blush toward the front.
      ctx.beginPath();
      ctx.arc(0, hy, r, Math.PI * 0.62, Math.PI * 1.92);
      ctx.quadraticCurveTo(r * 0.2, hy - r * 0.3, -r * 0.15, hy + r * 0.1);
      ctx.quadraticCurveTo(
        -r * 0.4,
        hy + r * 0.5,
        Math.cos(Math.PI * 0.62) * r,
        hy + Math.sin(Math.PI * 0.62) * r,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      circle(ctx, 3.2, hy + 1, 0.85, CARTOON_EYE, false);
      circle(ctx, 3.4, hy + 2.9, 1, CARTOON_BLUSH, false);
      break;
    }
  }
}

function drawArms(
  ctx: CanvasRenderingContext2D,
  look: ChibiLook,
  pose: CartoonPose,
  by: number,
): void {
  const swing = pose.arm * CARTOON_ARM_SWING;
  const armFill = shade(look.shirt, -0.08);
  const half = CARTOON_BODY_W / 2;
  if (pose.facing === 'left' || pose.facing === 'right') {
    // One arm visible at the side, reaching forward when typing/reading.
    const reach = pose.action === 'type' || pose.action === 'read' ? 2 : 0;
    // A swinging sleeve with the hand at its end (no separate ring of outline).
    const s = swing * 0.5;
    ctx.save();
    ctx.translate(reach * 0.3, by + 1.5 + s);
    ctx.rotate(reach > 0 ? -0.7 : 0);
    box(ctx, -1.6, 0, 3.2, 5.2, 1.6, armFill);
    circle(ctx, 0, 5.4, 1.2, CARTOON_SKIN);
    ctx.restore();
    return;
  }
  const lift = pose.action === 'type' ? 1 : 0;
  box(ctx, -half - 1.6, by + 1.5 + swing - lift, 2.6, 5, 1.3, armFill);
  box(ctx, half - 1, by + 1.5 - swing - lift, 2.6, 5, 1.3, armFill);
  if (pose.facing === 'front') {
    circle(ctx, -half - 0.3, by + 6.6 + swing - lift, 1.1, CARTOON_SKIN);
    circle(ctx, half + 0.3, by + 6.6 - swing - lift, 1.1, CARTOON_SKIN);
  }
}

function drawLegs(ctx: CanvasRenderingContext2D, pose: CartoonPose): void {
  const lift = pose.action === 'walk' ? 0.9 : 0;
  const a = pose.step === 0 ? lift : 0;
  const b = pose.step === 1 ? lift : 0;
  if (pose.facing === 'left' || pose.facing === 'right') {
    box(ctx, -2.6 - a, -CARTOON_LEG_H - a, 3, CARTOON_LEG_H, 1.2, CARTOON_PANTS);
    box(ctx, -0.4 + b, -CARTOON_LEG_H - b, 3, CARTOON_LEG_H, 1.2, CARTOON_PANTS);
    return;
  }
  box(ctx, -4, -CARTOON_LEG_H - a, 3.3, CARTOON_LEG_H, 1.2, CARTOON_PANTS);
  box(ctx, 0.7, -CARTOON_LEG_H - b, 3.3, CARTOON_LEG_H, 1.2, CARTOON_PANTS);
}

function drawBook(ctx: CanvasRenderingContext2D, pose: CartoonPose, by: number): void {
  if (pose.facing === 'back') return; // held in front, hidden by the body
  const x = pose.facing === 'front' ? -3.5 : 2;
  box(ctx, x, by + 2.5, 7 - (pose.facing === 'front' ? 0 : 2.5), 4.5, 0.6, CARTOON_BOOK);
}

/** The chibi itself, in sprite px around (0, 0) = feet. */
function drawChibiShapes(ctx: CanvasRenderingContext2D, look: ChibiLook, pose: CartoonPose): void {
  const bob = -pose.bob * CARTOON_WALK_BOB;
  if (!pose.seated) shadow(ctx, 0, 0.3, 6, 1.7);
  ctx.save();
  ctx.translate(0, bob);
  if (pose.facing === 'left') ctx.scale(-1, 1);
  if (!pose.seated) drawLegs(ctx, pose);
  const by = -CARTOON_BODY_BOTTOM - CARTOON_BODY_H;
  const facingBack = pose.facing === 'back';
  // Back view: arms behind the body only when not typing (typing arms reach the desk).
  if (facingBack) drawArms(ctx, look, pose, by);
  box(ctx, -CARTOON_BODY_W / 2, by, CARTOON_BODY_W, CARTOON_BODY_H, 3.2, look.shirt);
  if (!facingBack) drawArms(ctx, look, pose, by);
  if (pose.action === 'read') drawBook(ctx, pose, by);
  drawHead(ctx, look, pose, -CARTOON_HEAD_CENTER_Y);
  ctx.restore();
}

/** Selection / hover ring: the silhouette stroked thick in white. */
function drawChibiOutline(ctx: CanvasRenderingContext2D, pose: CartoonPose): void {
  const bob = -pose.bob * CARTOON_WALK_BOB;
  ctx.save();
  ctx.translate(0, bob);
  ctx.lineWidth = CARTOON_SELECTION_WIDTH * 2;
  ctx.strokeStyle = CARTOON_SELECTION_OUTLINE;
  ctx.fillStyle = CARTOON_SELECTION_OUTLINE;
  ctx.beginPath();
  ctx.arc(0, -CARTOON_HEAD_CENTER_Y, CARTOON_HEAD_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const by = -CARTOON_BODY_BOTTOM - CARTOON_BODY_H;
  const bottom = pose.seated ? -CARTOON_BODY_BOTTOM : 0;
  roundRectPath(ctx, -CARTOON_BODY_W / 2 - 1.5, by, CARTOON_BODY_W + 3, bottom - by, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export interface ChibiDraw {
  look: ChibiLook;
  pose: CartoonPose;
  /** Device px of the anchor (feet). */
  x: number;
  y: number;
  zoom: number;
  /** Spawn / despawn scale (1 = full size). */
  scale: number;
  alpha: number;
}

let scratch: HTMLCanvasElement | null = null;

/** Draw `paint` (sprite px around the anchor) at `alpha` as ONE layer, so the
 *  head over the body doesn't show through on a translucent ghost. */
function withLayerAlpha(
  ctx: CanvasRenderingContext2D,
  d: { x: number; y: number; zoom: number; scale: number; alpha: number },
  paint: (c: CanvasRenderingContext2D) => void,
): void {
  const k = d.zoom * d.scale;
  if (d.alpha >= 1) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(k, k);
    beginInk(ctx, k);
    paint(ctx);
    ctx.restore();
    return;
  }
  const w = Math.ceil(BOX_HALF_W * 2 * k) + 2;
  const h = Math.ceil((BOX_TOP + BOX_BOTTOM) * k) + 2;
  if (!scratch) scratch = document.createElement('canvas');
  if (scratch.width < w) scratch.width = w;
  if (scratch.height < h) scratch.height = h;
  const sc = scratch.getContext('2d');
  if (!sc) return;
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.clearRect(0, 0, w, h);
  sc.translate(w / 2, BOX_TOP * k + 1);
  sc.scale(k, k);
  beginInk(sc, k);
  paint(sc);
  ctx.save();
  ctx.globalAlpha = d.alpha;
  ctx.drawImage(
    scratch,
    0,
    0,
    w,
    h,
    Math.round(d.x - w / 2),
    Math.round(d.y - BOX_TOP * k - 1),
    w,
    h,
  );
  ctx.restore();
}

export function drawCartoonCharacter(ctx: CanvasRenderingContext2D, d: ChibiDraw): void {
  if (d.scale <= 0) return;
  withLayerAlpha(ctx, d, (c) => drawChibiShapes(c, d.look, d.pose));
}

/** A card's mug shot (Q12): the same chibi as in the office, standing and
 *  facing front, cropped to head and shoulders on a square canvas. */
export function drawCartoonMugShot(
  ctx: CanvasRenderingContext2D,
  look: ChibiLook,
  sidePx: number,
): void {
  const { x, y, scale } = cartoonMugShotFrame(sidePx);
  ctx.clearRect(0, 0, sidePx, sidePx);
  withLayerAlpha(ctx, { x, y, zoom: scale, scale: 1, alpha: 1 }, (c) =>
    drawChibiShapes(c, look, MUG_SHOT_POSE),
  );
}

export function drawCartoonSelection(
  ctx: CanvasRenderingContext2D,
  d: Omit<ChibiDraw, 'look'>,
): void {
  if (d.scale <= 0) return;
  withLayerAlpha(ctx, d, (c) => drawChibiOutline(c, d.pose));
}

// ── Pets ────────────────────────────────────────────────────────

export interface PetDraw {
  /** Lower-case display name, picks the drawing ("cat" → cat, else Claudio). */
  name: string;
  facing: CartoonPose['facing'];
  walking: boolean;
  frame: number;
  x: number;
  y: number;
  zoom: number;
}

export function drawCartoonPet(ctx: CanvasRenderingContext2D, d: PetDraw): void {
  const k = d.zoom;
  const bob = d.walking && d.frame % 2 === 1 ? -0.8 : 0;
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.scale(k, k);
  beginInk(ctx, k);
  shadow(ctx, 0, 0.3, CARTOON_PET_BODY_W / 2 + 0.5, 1.4);
  ctx.translate(0, bob);
  if (d.facing === 'left') ctx.scale(-1, 1);
  const w = CARTOON_PET_BODY_W;
  const h = CARTOON_PET_BODY_H;
  const side = d.facing === 'left' || d.facing === 'right';
  if (d.name.includes('cat')) {
    const fur = CARTOON_PET_CAT;
    const light = CARTOON_PET_CAT_LIGHT;
    // Tail curling up behind.
    ctx.save();
    ctx.lineWidth *= 2.2;
    ctx.strokeStyle = fur;
    ctx.beginPath();
    ctx.moveTo(side ? -w / 2 + 1 : w / 2 - 2, -h + 1);
    ctx.quadraticCurveTo(side ? -w / 2 - 3 : w / 2 + 2, -h - 3, side ? -w / 2 - 1 : w / 2, -h - 6);
    ctx.stroke();
    ctx.restore();
    box(ctx, -w / 2, -h, w, h, 3, fur);
    if (d.facing !== 'back') {
      const hx = side ? w / 2 - 2 : 0;
      ctx.fillStyle = fur;
      ctx.beginPath();
      ctx.moveTo(hx - 3.6, -h - 3);
      ctx.lineTo(hx - 2.6, -h - 7.4);
      ctx.lineTo(hx - 0.6, -h - 4.6);
      ctx.moveTo(hx + 3.6, -h - 3);
      ctx.lineTo(hx + 2.6, -h - 7.4);
      ctx.lineTo(hx + 0.6, -h - 4.6);
      ctx.fill();
      ctx.stroke();
      circle(ctx, hx, -h - 2.4, 3.8, fur);
      circle(ctx, hx - (side ? -1 : 1.4), -h - 2.6, 0.6, light, false);
      if (!side) circle(ctx, hx + 1.4, -h - 2.6, 0.6, light, false);
    } else {
      circle(ctx, 0, -h - 2.4, 3.8, fur);
    }
  } else {
    // Claudio: a round orange buddy with stubby legs.
    const body = CARTOON_PET_CLAUDIO;
    const dark = CARTOON_PET_CLAUDIO_DARK;
    const step = d.walking ? d.frame % 2 : 0;
    box(ctx, -w / 2 + 1, -2 - step * 0.6, 1.8, 2.4, 0.8, dark);
    box(ctx, w / 2 - 2.8, -2 - (1 - step) * 0.6, 1.8, 2.4, 0.8, dark);
    ellipse(ctx, 0, -h + 1, w / 2 + 0.5, h / 2 + 1.2, body);
    if (d.facing !== 'back') {
      const ex = side ? 2.5 : 0;
      circle(ctx, ex - 1.6, -h + 0.6, 0.7, CARTOON_EYE, false);
      circle(ctx, ex + 1.6, -h + 0.6, 0.7, CARTOON_EYE, false);
    }
  }
  ctx.restore();
}
