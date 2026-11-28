import { useEffect, useRef } from 'react';

import {
  MUGSHOT_CROP_LEFT_COL,
  MUGSHOT_CROP_SIDE_PX,
  MUGSHOT_CROP_TOP_ROW,
  MUGSHOT_DISPLAY_PX,
  MUGSHOT_RENDER_ZOOM,
} from '../constants.js';
import { useOfficeStyle } from '../hooks/useOfficeStyle.js';
import { chibiLookFor } from '../office/cartoon/characterPose.js';
import { drawCartoonMugShot } from '../office/cartoon/characters.js';
import { getCachedSprite } from '../office/sprites/spriteCache.js';
import { getCharacterSprites } from '../office/sprites/spriteData.js';
import { Direction } from '../office/types.js';

interface CharacterMugShotProps {
  palette: number;
  hueShift: number;
  /** On-screen side length in CSS px. Defaults to MUGSHOT_DISPLAY_PX. */
  size?: number;
}

const PIXEL_SIDE = MUGSHOT_CROP_SIDE_PX * MUGSHOT_RENDER_ZOOM;

/**
 * A square "mug shot" — the head region of an agent's front-facing character,
 * used as the card's identity in place of a label. It follows the office style
 * chosen in Settings (Q12) and redraws the moment it flips:
 *
 * - pixel: reuses the office sprite cache — the full front sprite is rendered
 *   once per palette:hueShift, and we blit just the head square out of it;
 * - cartoon: draws the office's own chibi (same palette + hueShift → same
 *   shirt and hair) as vector paths at the screen's resolution.
 */
export function CharacterMugShot({
  palette,
  hueShift,
  size = MUGSHOT_DISPLAY_PX,
}: CharacterMugShotProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const style = useOfficeStyle();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (style === 'cartoon') {
      const side = Math.round(size * (window.devicePixelRatio || 1));
      canvas.width = side;
      canvas.height = side;
      drawCartoonMugShot(ctx, chibiLookFor(palette, hueShift), side);
      return;
    }

    const front = getCharacterSprites(palette, hueShift).walk[Direction.DOWN][0];
    const full = getCachedSprite(front, MUGSHOT_RENDER_ZOOM);

    canvas.width = PIXEL_SIDE;
    canvas.height = PIXEL_SIDE;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, PIXEL_SIDE, PIXEL_SIDE);
    ctx.drawImage(
      full,
      MUGSHOT_CROP_LEFT_COL * MUGSHOT_RENDER_ZOOM,
      MUGSHOT_CROP_TOP_ROW * MUGSHOT_RENDER_ZOOM,
      PIXEL_SIDE,
      PIXEL_SIDE,
      0,
      0,
      PIXEL_SIDE,
      PIXEL_SIDE,
    );
  }, [palette, hueShift, style, size]);

  return (
    <canvas
      ref={canvasRef}
      width={PIXEL_SIDE}
      height={PIXEL_SIDE}
      data-mugshot-style={style}
      style={{
        width: size,
        height: size,
        imageRendering: style === 'pixel' ? 'pixelated' : 'auto',
      }}
    />
  );
}
