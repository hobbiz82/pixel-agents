/**
 * mptl fork (Q11): cartoon floor, carpets and wall tiles. The floor is a flat
 * colour with light wood planks (or big tiles, by floor pattern); colours come
 * from the layout's own tile colours, so whatever was painted in the editor
 * shows here too. Walls join the z-sorted scene as furniture-like instances
 * (same zY as the pixel wall sprites) and are drawn by the furniture drawer.
 */
import type { ColorValue } from '../../components/ui/types.js';
import {
  CARPET_DEFAULT_ACCENT_COLOR,
  CARPET_DEFAULT_COLOR,
  CARTOON_FLOOR_DEFAULT,
  CARTOON_FLOOR_SEAM_DARKEN,
  CARTOON_OUTLINE,
  CARTOON_WALL_DEFAULT,
  CARTOON_WALL_RISE,
} from '../../constants.js';
import { colorizeSprite } from '../colorize.js';
import { getColorizedFloorSprite, hasFloorSprites } from '../floorTiles.js';
import type {
  CarpetTile,
  FurnitureInstance,
  SpriteData,
  TileType as TileTypeVal,
} from '../types.js';
import { TILE_SIZE, TileType } from '../types.js';
import { getWallSetPreviewSprite } from '../wallTiles.js';
import { averageColor, colorKey, medianColor, shade, tileColorHex } from './colors.js';

/** Catalog-free type id the furniture drawer reads as "wall tile". */
export const CARTOON_WALL_TYPE = '__cartoon_wall__';

/** Cartoon wall instances carry no sprite: only the cartoon drawer sees them. */
const NO_SPRITE: SpriteData = [];

/** Plank height in sprite px: two planks per tile. */
const PLANK_H = TILE_SIZE / 2;
/** How far each plank's butt joint moves along from the plank above. */
const PLANK_JOINT_STEP = 5;

const toneCache = new Map<string, string>();

/** A floor tile's cartoon colour: the body colour (median brightness) of the
 *  pixel floor sprite in the layout's colour, so the cartoon floor reads as the
 *  colour the pixel office shows (a flat Colorize of mid-grey is far darker). */
export function floorHex(tile: number, color: ColorValue | null | undefined): string {
  if (!color) return CARTOON_FLOOR_DEFAULT;
  if (!hasFloorSprites()) return tileColorHex(color, CARTOON_FLOOR_DEFAULT);
  const key = `f${tile}|${colorKey(color)}`;
  let hex = toneCache.get(key);
  if (!hex) {
    hex =
      medianColor(getColorizedFloorSprite(tile, color)) ??
      tileColorHex(color, CARTOON_FLOOR_DEFAULT);
    toneCache.set(key, hex);
  }
  return hex;
}

/** A wall tile's cartoon face colour, the same way (mean of the wall sprite). */
export function wallHex(color: ColorValue | null | undefined): string {
  if (!color) return CARTOON_WALL_DEFAULT;
  const preview = getWallSetPreviewSprite(0);
  if (!preview) return tileColorHex(color, CARTOON_WALL_DEFAULT);
  const key = `w|${colorKey(color)}`;
  let hex = toneCache.get(key);
  if (!hex) {
    hex =
      averageColor(colorizeSprite(preview, { ...color, colorize: true })) ??
      tileColorHex(color, CARTOON_WALL_DEFAULT);
    toneCache.set(key, hex);
  }
  return hex;
}

function seamPx(zoom: number): number {
  return Math.max(1, Math.round(zoom / 2));
}

/** @internal */
export function renderCartoonTileGrid(
  ctx: CanvasRenderingContext2D,
  tileMap: TileTypeVal[][],
  offsetX: number,
  offsetY: number,
  zoom: number,
  tileColors?: Array<ColorValue | null>,
  cols?: number,
): void {
  const s = TILE_SIZE * zoom;
  const rows = tileMap.length;
  const tmCols = rows > 0 ? tileMap[0].length : 0;
  const layoutCols = cols ?? tmCols;
  const seam = seamPx(zoom);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < tmCols; c++) {
      const tile = tileMap[r][c];
      if (tile === TileType.VOID) continue;
      const x = offsetX + c * s;
      const y = offsetY + r * s;
      const color = tileColors?.[r * layoutCols + c];

      if (tile === TileType.WALL) {
        ctx.fillStyle = wallHex(color);
        ctx.fillRect(x, y, s, s);
        continue;
      }

      const base = floorHex(tile, color);
      const seamColor = shade(base, -CARTOON_FLOOR_SEAM_DARKEN * 1.6);
      const pattern = (tile - 1) % 3;

      if (pattern === 0) {
        // Wood planks, 2 per tile, butt joints staggered row by row.
        for (let p = 0; p < 2; p++) {
          const plank = r * 2 + p;
          const py = y + p * PLANK_H * zoom;
          ctx.fillStyle = plank % 2 === 0 ? base : shade(base, -CARTOON_FLOOR_SEAM_DARKEN);
          ctx.fillRect(x, py, s, PLANK_H * zoom);
          ctx.fillStyle = seamColor;
          ctx.fillRect(x, py, s, seam);
          const joint = (plank * PLANK_JOINT_STEP * 3) % (TILE_SIZE * 3);
          const jx = joint - c * TILE_SIZE;
          if (jx >= 0 && jx < TILE_SIZE) {
            ctx.fillRect(x + Math.round(jx * zoom), py, seam, PLANK_H * zoom);
          }
        }
      } else if (pattern === 1) {
        // Big square tiles with a soft grout line and a light checker.
        ctx.fillStyle = (r + c) % 2 === 0 ? base : shade(base, -CARTOON_FLOOR_SEAM_DARKEN * 0.7);
        ctx.fillRect(x, y, s, s);
        ctx.fillStyle = seamColor;
        ctx.fillRect(x, y, s, seam);
        ctx.fillRect(x, y, seam, s);
      } else {
        // Plain floor with a very soft checker.
        ctx.fillStyle = (r + c) % 2 === 0 ? base : shade(base, -CARTOON_FLOOR_SEAM_DARKEN * 0.4);
        ctx.fillRect(x, y, s, s);
      }
    }
  }
}

/** @internal Flat carpet tiles, edged where the carpet ends. */
export function renderCartoonCarpets(
  ctx: CanvasRenderingContext2D,
  carpetTiles: Array<CarpetTile | null>,
  cols: number,
  rows: number,
  offsetX: number,
  offsetY: number,
  zoom: number,
): void {
  const s = TILE_SIZE * zoom;
  const seam = seamPx(zoom);
  const at = (c: number, r: number): CarpetTile | null =>
    c < 0 || r < 0 || c >= cols || r >= rows ? null : (carpetTiles[r * cols + c] ?? null);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = at(c, r);
      if (!tile) continue;
      const x = offsetX + c * s;
      const y = offsetY + r * s;
      ctx.fillStyle = tileColorHex(tile.color ?? CARPET_DEFAULT_COLOR, CARTOON_FLOOR_DEFAULT);
      ctx.fillRect(x, y, s, s);

      // Accent band just inside the carpet's outer edge, outline on the edge.
      const accent = tileColorHex(
        tile.accentColor ?? CARPET_DEFAULT_ACCENT_COLOR,
        CARTOON_FLOOR_DEFAULT,
      );
      const band = Math.max(1, Math.round(zoom * 1.5));
      const inset = Math.max(1, Math.round(zoom));
      const edges: Array<
        [boolean, number, number, number, number, number, number, number, number]
      > = [
        [!at(c, r - 1), x, y + inset, s, band, x, y, s, seam],
        [!at(c, r + 1), x, y + s - inset - band, s, band, x, y + s - seam, s, seam],
        [!at(c - 1, r), x + inset, y, band, s, x, y, seam, s],
        [!at(c + 1, r), x + s - inset - band, y, band, s, x + s - seam, y, seam, s],
      ];
      for (const [open, ax, ay, aw, ah, ox, oy, ow, oh] of edges) {
        if (!open) continue;
        ctx.fillStyle = accent;
        ctx.fillRect(ax, ay, aw, ah);
        ctx.fillStyle = CARTOON_OUTLINE;
        ctx.fillRect(ox, oy, ow, oh);
      }
    }
  }
}

/** Wall tiles as z-sortable instances: same box and zY as the pixel wall
 *  sprites (16 × 32, rising one tile above their own row). */
export function cartoonWallInstances(
  tileMap: TileTypeVal[][],
  tileColors?: Array<ColorValue | null>,
  cols?: number,
): FurnitureInstance[] {
  const rows = tileMap.length;
  const tmCols = rows > 0 ? tileMap[0].length : 0;
  const layoutCols = cols ?? tmCols;
  const isWall = (c: number, r: number) =>
    r >= 0 && r < rows && c >= 0 && c < tmCols && tileMap[r][c] === TileType.WALL;
  const out: FurnitureInstance[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < tmCols; c++) {
      if (!isWall(c, r)) continue;
      const mask =
        (isWall(c, r - 1) ? 1 : 0) |
        (isWall(c + 1, r) ? 2 : 0) |
        (isWall(c, r + 1) ? 4 : 0) |
        (isWall(c - 1, r) ? 8 : 0);
      const color = tileColors?.[r * layoutCols + c];
      out.push({
        sprite: NO_SPRITE,
        x: c * TILE_SIZE,
        y: r * TILE_SIZE - CARTOON_WALL_RISE,
        zY: (r + 1) * TILE_SIZE,
        look: {
          type: CARTOON_WALL_TYPE,
          footprintW: 1,
          footprintH: (TILE_SIZE + CARTOON_WALL_RISE) / TILE_SIZE,
          wallMask: mask,
          ...(color ? { color } : {}),
        },
      });
    }
  }
  return out;
}
