/**
 * mptl fork (Q11): colour helpers for the cartoon office. Pure (no DOM).
 */
import type { ColorValue } from '../../components/ui/types.js';
import { adjustSprite, colorizeSprite } from '../colorize.js';
import type { SpriteData } from '../types.js';
import { wallColorToHex } from '../wallTiles.js';

function clamp255(v: number): number {
  return Math.round(Math.max(0, Math.min(255, v)));
}

/** Lighten (amount > 0) or darken (amount < 0) a `#rrggbb` colour toward white/black. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    amount >= 0 ? v + (255 - v) * amount : v * (1 + amount),
  );
  return `#${ch.map((v) => clamp255(v).toString(16).padStart(2, '0')).join('')}`;
}

/** A floor/wall/carpet tile's flat colour: the layout's own colour when it has
 *  one (same Colorize maths as the pixel tiles), else the cartoon default. */
export function tileColorHex(color: ColorValue | null | undefined, fallback: string): string {
  return color ? wallColorToHex(color) : fallback;
}

/** Mean colour of a sprite's opaque pixels (`''` = transparent), or null. */
export function averageColor(sprite: SpriteData): string | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const row of sprite) {
    for (const px of row) {
      if (px === '') continue;
      if (px.length === 9 && parseInt(px.slice(7, 9), 16) < 128) continue;
      r += parseInt(px.slice(1, 3), 16);
      g += parseInt(px.slice(3, 5), 16);
      b += parseInt(px.slice(5, 7), 16);
      n++;
    }
  }
  if (n === 0) return null;
  const hex = (v: number) =>
    clamp255(v / n)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** The opaque pixel of median brightness: a tile's body colour, not pulled
 *  dark by thin grout/mortar lines the way the mean is. Null when empty. */
export function medianColor(sprite: SpriteData): string | null {
  const px: Array<[number, string]> = [];
  for (const row of sprite) {
    for (const p of row) {
      if (p === '') continue;
      if (p.length === 9 && parseInt(p.slice(7, 9), 16) < 128) continue;
      const r = parseInt(p.slice(1, 3), 16);
      const g = parseInt(p.slice(3, 5), 16);
      const b = parseInt(p.slice(5, 7), 16);
      px.push([r * 299 + g * 587 + b * 114, p.slice(0, 7).toLowerCase()]);
    }
  }
  if (px.length === 0) return null;
  px.sort((a, b) => a[0] - b[0]);
  return px[Math.floor(px.length / 2)][1];
}

export type Tint = (hex: string) => string;

const identity: Tint = (hex) => hex;
const tintCache = new Map<string, Tint>();

export function colorKey(color: ColorValue | undefined): string {
  if (!color) return '-';
  return `${color.h},${color.s},${color.b},${color.c},${color.colorize ? 1 : 0}`;
}

/** Map the drawing's palette colours through an item's colour override, the
 *  same Adjust / Colorize maths the pixel sprite gets — so a sofa recoloured
 *  in the editor is recoloured in the cartoon office too. */
export function tintFor(color: ColorValue | undefined): Tint {
  if (!color) return identity;
  const key = colorKey(color);
  const hit = tintCache.get(key);
  if (hit) return hit;
  const memo = new Map<string, string>();
  const tint: Tint = (hex) => {
    const done = memo.get(hex);
    if (done) return done;
    const src = [[hex.slice(0, 7)]];
    const out = (color.colorize ? colorizeSprite(src, color) : adjustSprite(src, color))[0][0];
    const value = out.slice(0, 7) || hex;
    memo.set(hex, value);
    return value;
  };
  tintCache.set(key, tint);
  return tint;
}
