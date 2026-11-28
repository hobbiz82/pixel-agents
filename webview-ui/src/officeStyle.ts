/**
 * mptl fork (Q10/Q11): how the office scene is drawn — the original pixel art
 * (default) or the code-drawn cartoon office (style 2 of
 * docs/design/phong-cach-game). Only the drawing changes: layout, seats,
 * pathfinding, hit-testing and overlays are the same in both. The choice lives
 * in this browser's localStorage (a per-viewer convenience, no server or
 * protocol change), the same shape as uiFont.ts.
 */
import { OFFICE_STYLE_STORAGE_KEY } from './constants.js';

export type OfficeStyle = 'pixel' | 'cartoon';

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseOfficeStyle(raw: string | null): OfficeStyle {
  return raw === 'cartoon' ? 'cartoon' : 'pixel';
}

function browserStorage(): KeyValueStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readOfficeStyle(
  storage: KeyValueStore | undefined = browserStorage(),
): OfficeStyle {
  try {
    return parseOfficeStyle(storage?.getItem(OFFICE_STYLE_STORAGE_KEY) ?? null);
  } catch {
    return 'pixel';
  }
}

export function saveOfficeStyle(
  style: OfficeStyle,
  storage: KeyValueStore | undefined = browserStorage(),
): void {
  try {
    storage?.setItem(OFFICE_STYLE_STORAGE_KEY, style);
  } catch {
    // Private window or blocked site data: the choice lasts this page load only.
  }
}

let currentStyle: OfficeStyle = 'pixel';
const listeners = new Set<() => void>();

/** The style the renderer reads every frame. */
export function getOfficeStyle(): OfficeStyle {
  return currentStyle;
}

export function setOfficeStyle(style: OfficeStyle): void {
  if (style === currentStyle) return;
  currentStyle = style;
  for (const listener of listeners) listener();
}

/** Be told when the style changes (React UI outside the canvas — the agent
 *  cards' mug shots, Q12). The canvas needs no subscription: it reads
 *  getOfficeStyle() every frame. Returns the unsubscribe. */
export function subscribeOfficeStyle(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Switch the office drawing style now and remember the choice. */
export function applyOfficeStyle(
  style: OfficeStyle,
  storage: KeyValueStore | undefined = browserStorage(),
): void {
  setOfficeStyle(style);
  saveOfficeStyle(style, storage);
}

/** The style a frame is actually drawn in. While the layout editor is open the
 *  office shows pixel art: the ghost of the item being placed is a pixel
 *  sprite, and mixing the two would mislead (design decision, 28/11). */
export function sceneStyleFor(style: OfficeStyle, editing: boolean): OfficeStyle {
  return editing ? 'pixel' : style;
}
