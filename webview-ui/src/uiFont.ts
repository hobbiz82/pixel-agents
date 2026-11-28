/**
 * mptl fork (Q8, option A): which font the UI text uses — clear system text
 * (default) or the original pixel font. The office scene stays pixel art in
 * both modes; only text changes. The choice lives in this browser's
 * localStorage (a per-viewer convenience, no server or protocol change).
 *
 * CSS reads it from `<html data-ui-font="…">` (set by uiFontDom.ts; index.css
 * swaps the font and size tokens); the canvas renderer reads `getUiFontMode()`.
 */
import {
  CLEAR_FONT_CANVAS_MIN_PX,
  CLEAR_FONT_CANVAS_SCALE,
  CLEAR_FONT_STACK,
  UI_FONT_STORAGE_KEY,
} from './constants.js';

export type UiFontMode = 'pixel' | 'clear';

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseUiFontMode(raw: string | null): UiFontMode {
  return raw === 'pixel' ? 'pixel' : 'clear';
}

function browserStorage(): KeyValueStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readUiFontMode(storage: KeyValueStore | undefined = browserStorage()): UiFontMode {
  try {
    return parseUiFontMode(storage?.getItem(UI_FONT_STORAGE_KEY) ?? null);
  } catch {
    return 'clear';
  }
}

export function saveUiFontMode(
  mode: UiFontMode,
  storage: KeyValueStore | undefined = browserStorage(),
): void {
  try {
    storage?.setItem(UI_FONT_STORAGE_KEY, mode);
  } catch {
    // Private window or blocked site data: the choice lasts this page load only.
  }
}

let currentMode: UiFontMode = 'clear';

export function getUiFontMode(): UiFontMode {
  return currentMode;
}

/** Record the mode the canvas reads. The page switch is `applyUiFontMode`
 *  (uiFontDom.ts), kept apart because the Node test build has no DOM types. */
export function setUiFontMode(mode: UiFontMode): void {
  currentMode = mode;
}

/** The canvas `font` string and its effective px size for a pixel-font size. */
export function canvasUiFont(pixelPx: number, mode: UiFontMode): { font: string; size: number } {
  if (mode === 'pixel') return { font: `bold ${pixelPx}px 'FS Pixel Sans'`, size: pixelPx };
  const size = Math.max(Math.round(pixelPx * CLEAR_FONT_CANVAS_SCALE), CLEAR_FONT_CANVAS_MIN_PX);
  return { font: `600 ${size}px ${CLEAR_FONT_STACK}`, size };
}
