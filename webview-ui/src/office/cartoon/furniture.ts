/**
 * mptl fork (Q11): cartoon drawings for every furniture type, plus the wall
 * tiles. Each drawer paints inside its footprint box (sprite px, origin at the
 * item's top-left), honouring orientation and on/off state. The result is
 * cached per type + colour + zoom as an offscreen canvas, so a frame only
 * blits images — the same cost shape as the pixel sprites.
 */
import {
  CARTOON_BLOCK,
  CARTOON_BOARD,
  CARTOON_BOARD_FRAME,
  CARTOON_BOOK_COLORS,
  CARTOON_CACTUS,
  CARTOON_CHAIR_CUSHION,
  CARTOON_CHAIR_CUSHION_LIGHT,
  CARTOON_CLOCK_FACE,
  CARTOON_CLOCK_RIM,
  CARTOON_COFFEE,
  CARTOON_FURNITURE_CACHE_MAX,
  CARTOON_FURNITURE_PAD,
  CARTOON_INK_BLUE,
  CARTOON_INK_RED,
  CARTOON_LEAF,
  CARTOON_LEAF_LIGHT,
  CARTOON_METAL,
  CARTOON_METAL_DARK,
  CARTOON_MUG,
  CARTOON_OUTLINE,
  CARTOON_PAINT_HILL,
  CARTOON_PAINT_SEA,
  CARTOON_PAINT_SKY,
  CARTOON_PAINT_SUN,
  CARTOON_PAPER,
  CARTOON_POT,
  CARTOON_POT_DARK,
  CARTOON_SCREEN_BODY,
  CARTOON_SCREEN_GLINT,
  CARTOON_SCREEN_OFF,
  CARTOON_SCREEN_ON,
  CARTOON_SHELF,
  CARTOON_SOFA,
  CARTOON_SOFA_CUSHION,
  CARTOON_WALL_BASE_DARKEN,
  CARTOON_WALL_BASEBOARD,
  CARTOON_WALL_CAP,
  CARTOON_WALL_TOP_LIGHTEN,
  CARTOON_WOOD,
  CARTOON_WOOD_DARK,
  CARTOON_WOOD_LIGHT,
} from '../../constants.js';
import type { FurnitureInstance } from '../types.js';
import { TILE_SIZE } from '../types.js';
import { colorKey, shade, type Tint, tintFor } from './colors.js';
import type { CartoonFurnitureKind, CartoonOrientation } from './furnitureKinds.js';
import { parseFurnitureType } from './furnitureKinds.js';
import { beginInk, box, circle, ellipse, flat, line, roundRectPath, shadow } from './shapes.js';
import { CARTOON_WALL_TYPE, wallHex } from './tiles.js';

interface Piece {
  /** Footprint box, sprite px. */
  w: number;
  h: number;
  /** Raw catalog type (variants such as PLANT_2 differ slightly). */
  type: string;
  orientation: CartoonOrientation;
  on: boolean;
  tint: Tint;
}

type Drawer = (ctx: CanvasRenderingContext2D, p: Piece) => void;

// ── Drawers ─────────────────────────────────────────────────────

/** Neutral rounded block: any type without a drawing of its own. */
const drawBlock: Drawer = (ctx, p) => {
  box(ctx, 1, 1, p.w - 2, p.h - 2, 3, p.tint(CARTOON_BLOCK));
  flat(ctx, 3, 3, p.w - 6, 2, 1, p.tint(shade(CARTOON_BLOCK, 0.25)));
};

const drawDesk: Drawer = (ctx, p) => {
  const wood = p.tint(CARTOON_WOOD);
  const light = p.tint(CARTOON_WOOD_LIGHT);
  const dark = p.tint(CARTOON_WOOD_DARK);
  if (p.orientation === 'front' || p.orientation === 'back') {
    shadow(ctx, p.w / 2, p.h - 2, p.w / 2 - 2, 2);
    box(ctx, 3, p.h - 9, 3, 7, 1, dark);
    box(ctx, p.w - 6, p.h - 9, 3, 7, 1, dark);
    box(ctx, 1, 6, p.w - 2, p.h - 13, 4, wood);
    flat(ctx, 3, 8, p.w - 6, 2.5, 1.2, light);
    box(ctx, 2, p.h - 10, p.w - 4, 4, 2, dark);
  } else {
    shadow(ctx, p.w / 2, p.h - 2, p.w / 2 - 1, 2);
    box(ctx, 2, 2, p.w - 4, p.h - 6, 4, wood);
    flat(ctx, 4, 4, 2.5, p.h - 10, 1.2, light);
    box(ctx, 2, p.h - 6, p.w - 4, 3, 1.5, dark);
  }
};

const drawTable: Drawer = (ctx, p) => {
  const wood = p.tint(CARTOON_WOOD);
  const light = p.tint(CARTOON_WOOD_LIGHT);
  const dark = p.tint(CARTOON_WOOD_DARK);
  const top = p.h > TILE_SIZE * 2 && p.w > TILE_SIZE ? TILE_SIZE / 2 : 4;
  shadow(ctx, p.w / 2, p.h - 2, p.w / 2 - 1, 2);
  box(ctx, 3, p.h - 8, 2.5, 6, 1, dark);
  box(ctx, p.w - 5.5, p.h - 8, 2.5, 6, 1, dark);
  box(ctx, 1, top, p.w - 2, p.h - top - 6, 5, wood);
  flat(ctx, 3, top + 2, p.w - 6, 2.5, 1.2, light);
  // A sheet of paper on the bigger tables, so they read as meeting tables.
  if (p.w >= TILE_SIZE * 3) {
    ctx.save();
    ctx.translate(p.w * 0.35, top + 8);
    ctx.rotate(-0.12);
    box(ctx, 0, 0, 8, 10, 1, CARTOON_PAPER);
    ctx.restore();
  }
};

const drawCoffeeTable: Drawer = (ctx, p) => {
  const wood = p.tint(CARTOON_WOOD);
  shadow(ctx, p.w / 2, p.h - 4, p.w / 2 - 2, 3);
  box(ctx, 4, p.h - 9, 2.5, 5, 1, p.tint(CARTOON_WOOD_DARK));
  box(ctx, p.w - 6.5, p.h - 9, 2.5, 5, 1, p.tint(CARTOON_WOOD_DARK));
  ellipse(ctx, p.w / 2, p.h / 2, p.w / 2 - 2, p.h / 2 - 6, wood);
  ellipse(
    ctx,
    p.w / 2,
    p.h / 2 - 1.5,
    p.w / 2 - 6,
    p.h / 2 - 10,
    p.tint(CARTOON_WOOD_LIGHT),
    false,
  );
};

/** Chair seen from above: seat + backrest on the side the sitter leans on. */
function drawSeat(
  ctx: CanvasRenderingContext2D,
  p: Piece,
  seatFill: string,
  backFill: string,
  legFill: string | null,
): void {
  const w = p.w;
  const seatTop = p.h - TILE_SIZE;
  shadow(ctx, w / 2, p.h - 1.5, w / 2 - 2, 1.6);
  if (legFill) {
    box(ctx, 3, p.h - 5, 2, 4, 1, legFill);
    box(ctx, w - 5, p.h - 5, 2, 4, 1, legFill);
  }
  switch (p.orientation) {
    case 'front': // sitter faces down: backrest behind (above) the seat
      box(ctx, 3, Math.max(1, seatTop - 6), w - 6, 9, 3, backFill);
      box(ctx, 2, seatTop + 3, w - 4, 7, 3, seatFill);
      break;
    case 'back': // sitter faces up: backrest in front (below) the seat
      box(ctx, 2, seatTop + 2, w - 4, 7, 3, seatFill);
      box(ctx, 3, seatTop + 7, w - 6, 6, 2.5, backFill);
      break;
    case 'left':
    case 'right': // drawn facing right; the cache mirrors the left twin
      box(ctx, 3, seatTop + 3, w - 5, 7, 3, seatFill);
      box(ctx, 2, Math.max(1, seatTop - 3), 4, 13, 2, backFill);
      break;
  }
}

const drawChair: Drawer = (ctx, p) => {
  drawSeat(ctx, p, p.tint(CARTOON_WOOD_LIGHT), p.tint(CARTOON_WOOD), p.tint(CARTOON_WOOD_DARK));
};

const drawCushionedChair: Drawer = (ctx, p) => {
  drawSeat(
    ctx,
    p,
    p.tint(CARTOON_CHAIR_CUSHION_LIGHT),
    p.tint(CARTOON_CHAIR_CUSHION),
    p.tint(CARTOON_METAL_DARK),
  );
};

const drawBench: Drawer = (ctx, p) => {
  shadow(ctx, p.w / 2, p.h - 1.5, p.w / 2 - 1, 1.6);
  box(ctx, 2, p.h - 6, 2, 5, 1, p.tint(CARTOON_WOOD_DARK));
  box(ctx, p.w - 4, p.h - 6, 2, 5, 1, p.tint(CARTOON_WOOD_DARK));
  box(ctx, 1, 4, p.w - 2, 8, 2.5, p.tint(CARTOON_WOOD));
  ctx.save();
  ctx.strokeStyle = p.tint(CARTOON_WOOD_DARK);
  line(ctx, 3, 8, p.w - 3, 8);
  ctx.restore();
};

const drawCushionedBench: Drawer = (ctx, p) => {
  shadow(ctx, p.w / 2, p.h - 1.5, p.w / 2 - 1, 1.6);
  box(ctx, 2, p.h - 6, 2, 5, 1, p.tint(CARTOON_METAL_DARK));
  box(ctx, p.w - 4, p.h - 6, 2, 5, 1, p.tint(CARTOON_METAL_DARK));
  box(ctx, 1, 4, p.w - 2, 8, 3, p.tint(CARTOON_CHAIR_CUSHION));
  flat(ctx, 3, 5.5, p.w - 6, 2, 1, p.tint(CARTOON_CHAIR_CUSHION_LIGHT));
};

const drawSofa: Drawer = (ctx, p) => {
  const body = p.tint(CARTOON_SOFA);
  const cushion = p.tint(CARTOON_SOFA_CUSHION);
  if (p.orientation === 'front' || p.orientation === 'back') {
    const backY = p.orientation === 'front' ? 1 : p.h - 7;
    const seatY = p.orientation === 'front' ? 5 : 2;
    shadow(ctx, p.w / 2, p.h - 1, p.w / 2 - 1, 1.5);
    box(ctx, 1, backY, p.w - 2, 6, 3, body);
    box(ctx, 4, seatY, p.w / 2 - 4.5, 8, 3, cushion);
    box(ctx, p.w / 2 + 0.5, seatY, p.w / 2 - 4.5, 8, 3, cushion);
    box(ctx, 0.5, 2, 4, p.h - 3.5, 2, body);
    box(ctx, p.w - 4.5, 2, 4, p.h - 3.5, 2, body);
  } else {
    shadow(ctx, p.w / 2, p.h - 1, p.w / 2 - 1, 1.5);
    box(ctx, 1, 1, 6, p.h - 2, 3, body);
    box(ctx, 5, 4, 9, p.h / 2 - 4.5, 3, cushion);
    box(ctx, 5, p.h / 2 + 0.5, 9, p.h / 2 - 4.5, 3, cushion);
    box(ctx, 2, 0.5, p.w - 3, 4, 2, body);
    box(ctx, 2, p.h - 4.5, p.w - 3, 4, 2, body);
  }
};

const drawPc: Drawer = (ctx, p) => {
  const bodyFill = p.tint(CARTOON_SCREEN_BODY);
  const screen = p.on ? CARTOON_SCREEN_ON : CARTOON_SCREEN_OFF;
  const cx = p.w / 2;
  const baseY = p.h - 9;
  switch (p.orientation) {
    case 'front': {
      box(ctx, cx - 4, baseY + 2, 8, 2.5, 1, bodyFill);
      box(ctx, cx - 1.2, baseY - 2, 2.4, 5, 0.8, bodyFill);
      box(ctx, 1, baseY - 13, p.w - 2, 12, 2.5, bodyFill);
      flat(ctx, 2.6, baseY - 11.4, p.w - 5.2, 8.6, 1.5, screen);
      if (p.on) flat(ctx, 3.6, baseY - 10.4, 3, 1.2, 0.6, CARTOON_SCREEN_GLINT);
      // keyboard in front of the screen
      box(ctx, 2, baseY + 5, p.w - 4, 3, 1, p.tint(CARTOON_METAL));
      break;
    }
    case 'back': {
      box(ctx, cx - 4, baseY + 2, 8, 2.5, 1, bodyFill);
      box(ctx, 1, baseY - 13, p.w - 2, 12, 2.5, bodyFill);
      flat(ctx, cx - 2, baseY - 9, 4, 4, 1.5, shade(bodyFill, 0.18));
      break;
    }
    default: {
      // The side asset stands to the right of a right-facing sitter, so its
      // screen faces LEFT; the cache mirrors this for the `:left` twin.
      box(ctx, cx - 1, baseY - 4, 5, 7, 1.5, bodyFill);
      box(ctx, cx - 2.5, baseY - 14, 3.5, 15, 1.5, bodyFill);
      flat(ctx, cx - 1.9, baseY - 12.5, 1.3, 11, 0.6, screen);
      box(ctx, cx - 7, baseY - 9, 3, 9, 1, p.tint(CARTOON_METAL));
      break;
    }
  }
};

const drawBookshelf: Drawer = (ctx, p) => {
  const wood = p.tint(CARTOON_SHELF);
  const shelves = Math.max(1, Math.round(p.h / TILE_SIZE));
  box(ctx, 1, 0.5, p.w - 2, p.h - 1.5, 2.5, wood);
  const innerH = (p.h - 4) / shelves;
  for (let s = 0; s < shelves; s++) {
    const y0 = 2 + s * innerH;
    flat(ctx, 3, y0, p.w - 6, innerH - 2, 1, shade(wood, -0.25));
    // Books: varied widths and heights, stable per shelf.
    let x = 3.5;
    let i = s * 2;
    while (x < p.w - 5) {
      const bw = 2.2 + ((i * 7) % 3) * 0.6;
      const bh = innerH - 3 - ((i * 5) % 3);
      const color = CARTOON_BOOK_COLORS[i % CARTOON_BOOK_COLORS.length];
      flat(ctx, x, y0 + innerH - 2 - bh, Math.min(bw, p.w - 3.5 - x), bh, 0.6, color);
      x += bw + 0.7;
      i++;
    }
  }
};

function drawPot(
  ctx: CanvasRenderingContext2D,
  p: Piece,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  box(ctx, x, y, w, h, 2, p.tint(CARTOON_POT));
  box(ctx, x - 1, y - 1, w + 2, 3, 1.2, p.tint(CARTOON_POT_DARK));
}

const drawPlant: Drawer = (ctx, p) => {
  const leaf = p.tint(CARTOON_LEAF);
  const leafLight = p.tint(CARTOON_LEAF_LIGHT);
  const cx = p.w / 2;
  shadow(ctx, cx, p.h - 1.5, 5, 1.5);
  if (p.type.startsWith('PLANT_2')) {
    // Tall leafy plant: pointed leaves fanning up.
    for (const [ang, len] of [
      [-0.5, 13],
      [0.5, 13],
      [-0.15, 16],
      [0.2, 15],
    ] as const) {
      ctx.save();
      ctx.translate(cx, p.h - 8);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, -len / 2, 2.6, len / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = ang < 0 ? leaf : leafLight;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    circle(ctx, cx - 3, p.h - 13, 4.2, leaf);
    circle(ctx, cx + 3, p.h - 14, 4.4, leafLight);
    circle(ctx, cx, p.h - 18, 4.6, leaf);
  }
  drawPot(ctx, p, cx - 4, p.h - 9, 8, 7);
};

const drawLargePlant: Drawer = (ctx, p) => {
  const leaf = p.tint(CARTOON_LEAF);
  const leafLight = p.tint(CARTOON_LEAF_LIGHT);
  const cx = p.w / 2;
  shadow(ctx, cx, p.h - 2, 9, 2.5);
  circle(ctx, cx - 7, p.h - 20, 7, leaf);
  circle(ctx, cx + 7, p.h - 21, 7.5, leafLight);
  circle(ctx, cx - 3, p.h - 30, 7.5, leafLight);
  circle(ctx, cx + 4, p.h - 33, 7, leaf);
  circle(ctx, cx, p.h - 24, 6, leaf);
  drawPot(ctx, p, cx - 7, p.h - 13, 14, 11);
};

const drawHangingPlant: Drawer = (ctx, p) => {
  const cx = p.w / 2;
  ctx.save();
  ctx.strokeStyle = CARTOON_OUTLINE;
  line(ctx, cx - 3, 1, cx, 6);
  line(ctx, cx + 3, 1, cx, 6);
  ctx.restore();
  const leaf = p.tint(CARTOON_LEAF);
  const leafLight = p.tint(CARTOON_LEAF_LIGHT);
  // Trailing vines below the pot.
  ellipse(ctx, cx - 4, 18, 2.4, 6, leaf);
  ellipse(ctx, cx + 4, 19, 2.4, 7, leafLight);
  ellipse(ctx, cx, 21, 2.4, 7, leaf);
  box(ctx, cx - 5, 6, 10, 7, 3, p.tint(CARTOON_POT));
  circle(ctx, cx - 3, 6, 2.8, leafLight);
  circle(ctx, cx + 3, 6, 2.8, leaf);
};

const drawCactus: Drawer = (ctx, p) => {
  const green = p.tint(CARTOON_CACTUS);
  const cx = p.w / 2;
  shadow(ctx, cx, p.h - 1.5, 5, 1.5);
  box(ctx, cx - 7, p.h - 18, 3.5, 7, 1.75, green);
  box(ctx, cx + 3.5, p.h - 21, 3.5, 7, 1.75, green);
  box(ctx, cx - 3, p.h - 26, 6, 19, 3, green);
  ctx.save();
  ctx.strokeStyle = shade(green, -0.3);
  line(ctx, cx, p.h - 23, cx, p.h - 10);
  ctx.restore();
  drawPot(ctx, p, cx - 4.5, p.h - 9, 9, 7);
};

const drawPotOnly: Drawer = (ctx, p) => {
  const cx = p.w / 2;
  shadow(ctx, cx, p.h - 1.5, 5, 1.5);
  drawPot(ctx, p, cx - 5, p.h - 11, 10, 9);
  flat(ctx, cx - 4, p.h - 11, 8, 2, 1, p.tint(CARTOON_COFFEE));
};

const drawBin: Drawer = (ctx, p) => {
  const cx = p.w / 2;
  shadow(ctx, cx, p.h - 1.5, 5, 1.5);
  box(ctx, cx - 5, p.h - 12, 10, 10, 2.5, p.tint(CARTOON_METAL));
  ellipse(ctx, cx, p.h - 12, 5.5, 2, p.tint(CARTOON_METAL_DARK));
  circle(ctx, cx + 1, p.h - 13, 1.6, CARTOON_PAPER);
};

const drawCoffee: Drawer = (ctx, p) => {
  const cx = p.w / 2;
  ctx.beginPath();
  ctx.arc(cx + 3.2, 10, 1.8, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  box(ctx, cx - 3, 7, 6, 6, 1.5, CARTOON_MUG);
  ellipse(ctx, cx, 7.5, 2.6, 1, p.tint(CARTOON_COFFEE), false);
};

const drawClock: Drawer = (ctx, p) => {
  const cx = p.w / 2;
  const cy = p.h / 2 - 1;
  circle(ctx, cx, cy, 6, p.tint(CARTOON_CLOCK_RIM));
  circle(ctx, cx, cy, 4.4, CARTOON_CLOCK_FACE);
  ctx.save();
  ctx.strokeStyle = CARTOON_OUTLINE;
  line(ctx, cx, cy, cx, cy - 3);
  line(ctx, cx, cy, cx + 2.2, cy + 0.8);
  ctx.restore();
};

function drawFramedPicture(
  ctx: CanvasRenderingContext2D,
  p: Piece,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  box(ctx, x, y, w, h, 2, p.tint(CARTOON_SHELF));
  const ix = x + 2;
  const iy = y + 2;
  const iw = w - 4;
  const ih = h - 4;
  ctx.save();
  roundRectPath(ctx, ix, iy, iw, ih, 1);
  ctx.clip();
  ctx.fillStyle = CARTOON_PAINT_SKY;
  ctx.fillRect(ix, iy, iw, ih);
  if (p.type.endsWith('_2')) {
    ctx.fillStyle = CARTOON_PAINT_SEA;
    ctx.fillRect(ix, iy + ih * 0.6, iw, ih * 0.4);
    circle(ctx, ix + iw * 0.3, iy + ih * 0.35, Math.min(iw, ih) * 0.14, CARTOON_PAINT_SUN, false);
  } else {
    ctx.fillStyle = CARTOON_PAINT_HILL;
    ctx.beginPath();
    ctx.ellipse(ix + iw * 0.3, iy + ih, iw * 0.55, ih * 0.45, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ix + iw * 0.85, iy + ih, iw * 0.45, ih * 0.32, 0, Math.PI, 0);
    ctx.fill();
    circle(ctx, ix + iw * 0.72, iy + ih * 0.28, Math.min(iw, ih) * 0.14, CARTOON_PAINT_SUN, false);
  }
  ctx.restore();
}

const drawPainting: Drawer = (ctx, p) => {
  drawFramedPicture(ctx, p, 2, 5, p.w - 4, p.h - 14);
};

const drawLargePainting: Drawer = (ctx, p) => {
  drawFramedPicture(ctx, p, 2, 3, p.w - 4, p.h - 10);
};

const drawWhiteboard: Drawer = (ctx, p) => {
  box(ctx, 1, 2, p.w - 2, p.h - 9, 2.5, p.tint(CARTOON_BOARD_FRAME));
  flat(ctx, 3, 4, p.w - 6, p.h - 13, 1.5, CARTOON_BOARD);
  ctx.save();
  ctx.lineWidth *= 1.2;
  ctx.strokeStyle = CARTOON_INK_BLUE;
  line(ctx, 6, 8, p.w * 0.55, 8);
  line(ctx, 6, 12, p.w * 0.4, 12);
  ctx.strokeStyle = CARTOON_INK_RED;
  ctx.beginPath();
  ctx.moveTo(p.w * 0.6, 15);
  ctx.lineTo(p.w * 0.7, 10);
  ctx.lineTo(p.w * 0.8, 13);
  ctx.lineTo(p.w - 6, 7);
  ctx.stroke();
  ctx.restore();
  box(ctx, 4, p.h - 8, p.w - 8, 2, 1, p.tint(CARTOON_METAL));
};

const DRAWERS: Record<CartoonFurnitureKind, Drawer> = {
  desk: drawDesk,
  table: drawTable,
  coffeeTable: drawCoffeeTable,
  chair: drawChair,
  cushionedChair: drawCushionedChair,
  bench: drawBench,
  cushionedBench: drawCushionedBench,
  sofa: drawSofa,
  pc: drawPc,
  bookshelf: drawBookshelf,
  plant: drawPlant,
  largePlant: drawLargePlant,
  hangingPlant: drawHangingPlant,
  cactus: drawCactus,
  pot: drawPotOnly,
  bin: drawBin,
  coffee: drawCoffee,
  clock: drawClock,
  painting: drawPainting,
  largePainting: drawLargePainting,
  whiteboard: drawWhiteboard,
  block: drawBlock,
};

/** Wall tile: face in the wall colour, lighter cap where the wall ends above,
 *  baseboard where floor starts below, outline only on open sides so wall
 *  runs join without seams. */
function drawWall(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hex: string,
  mask: number,
): void {
  const n = (mask & 1) !== 0;
  const e = (mask & 2) !== 0;
  const s = (mask & 4) !== 0;
  const wSide = (mask & 8) !== 0;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, w, h);
  if (!n) {
    ctx.fillStyle = shade(hex, CARTOON_WALL_TOP_LIGHTEN);
    ctx.fillRect(0, 0, w, CARTOON_WALL_CAP);
  }
  if (!s) {
    ctx.fillStyle = shade(hex, -CARTOON_WALL_BASE_DARKEN);
    ctx.fillRect(0, h - CARTOON_WALL_BASEBOARD, w, CARTOON_WALL_BASEBOARD);
  }
  const half = ctx.lineWidth / 2;
  if (!n) line(ctx, 0, half, w, half);
  if (!s) line(ctx, 0, h - half, w, h - half);
  if (!wSide) line(ctx, half, 0, half, h);
  if (!e) line(ctx, w - half, 0, w - half, h);
}

// ── Cache + entry point ─────────────────────────────────────────

const cache = new Map<string, HTMLCanvasElement>();

function renderToCanvas(f: FurnitureInstance, zoom: number): HTMLCanvasElement {
  const look = f.look;
  const w = look ? look.footprintW * TILE_SIZE : (f.sprite[0]?.length ?? TILE_SIZE);
  const h = look ? look.footprintH * TILE_SIZE : f.sprite.length || TILE_SIZE;
  const pad = CARTOON_FURNITURE_PAD;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((w + pad * 2) * zoom);
  canvas.height = Math.ceil((h + pad * 2) * zoom);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(zoom, zoom);
  ctx.translate(pad, pad);
  beginInk(ctx, zoom);

  if (look?.type === CARTOON_WALL_TYPE) {
    drawWall(ctx, w, h, wallHex(look.color), look.wallMask ?? 0);
    return canvas;
  }

  const parsed = parseFurnitureType(look?.type ?? '');
  const piece: Piece = {
    w,
    h,
    type: look?.type ?? '',
    orientation: parsed.orientation,
    on: parsed.on,
    tint: tintFor(look?.color),
  };
  if (parsed.orientation === 'left') {
    // Left twins are the right-facing drawing, mirrored (like the pixel art).
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  DRAWERS[parsed.kind](ctx, piece);
  return canvas;
}

function cacheKey(f: FurnitureInstance, zoom: number): string {
  const look = f.look;
  if (!look) return `?|${f.sprite[0]?.length ?? 0}x${f.sprite.length}|${zoom}`;
  return `${look.type}|${look.footprintW}x${look.footprintH}|${colorKey(look.color)}|${look.wallMask ?? ''}|${zoom}`;
}

/** Draw one furniture instance (or cartoon wall tile) at device px (x, y) =
 *  the item's top-left. Never draws a pixel sprite. */
export function drawCartoonFurniture(
  ctx: CanvasRenderingContext2D,
  f: FurnitureInstance,
  x: number,
  y: number,
  zoom: number,
): void {
  const key = cacheKey(f, zoom);
  let canvas = cache.get(key);
  if (!canvas) {
    if (cache.size >= CARTOON_FURNITURE_CACHE_MAX) cache.clear();
    canvas = renderToCanvas(f, zoom);
    cache.set(key, canvas);
  }
  const pad = CARTOON_FURNITURE_PAD * zoom;
  ctx.drawImage(canvas, Math.round(x - pad), Math.round(y - pad));
}
