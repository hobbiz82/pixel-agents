/**
 * mptl fork (Q8, option A): the readable-text switch. Clear text is the
 * default; the pixel font stays one click away in Settings. Pure parts only,
 * so the test runs without a DOM.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import {
  CLEAR_FONT_CANVAS_MIN_PX,
  CLEAR_FONT_CANVAS_SCALE,
  CLEAR_FONT_STACK,
  UI_FONT_STORAGE_KEY,
} from '../src/constants.js';
import { canvasUiFont, parseUiFontMode, readUiFontMode, saveUiFontMode } from '../src/uiFont.js';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    data,
  };
}

const throwingStore = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('blocked');
  },
};

describe('parseUiFontMode', () => {
  it('reads clear text as the default', () => {
    expect(parseUiFontMode(null)).toBe('clear');
    expect(parseUiFontMode('')).toBe('clear');
    expect(parseUiFontMode('something-else')).toBe('clear');
  });

  it('keeps the pixel font when it was chosen', () => {
    expect(parseUiFontMode('pixel')).toBe('pixel');
  });
});

describe('readUiFontMode / saveUiFontMode', () => {
  it('remembers the choice across reloads', () => {
    const store = memoryStore();
    saveUiFontMode('pixel', store);
    expect(store.data.get(UI_FONT_STORAGE_KEY)).toBe('pixel');
    expect(readUiFontMode(store)).toBe('pixel');
  });

  it('falls back to clear text when storage is blocked or missing', () => {
    expect(readUiFontMode(throwingStore)).toBe('clear');
    expect(readUiFontMode(undefined)).toBe('clear');
    expect(() => saveUiFontMode('pixel', throwingStore)).not.toThrow();
  });
});

describe('canvasUiFont', () => {
  it('draws the pixel font unchanged in pixel mode', () => {
    expect(canvasUiFont(28, 'pixel')).toEqual({ font: "bold 28px 'FS Pixel Sans'", size: 28 });
  });

  it('scales the clear font, since its letters are larger at the same size', () => {
    const size = Math.round(40 * CLEAR_FONT_CANVAS_SCALE);
    expect(canvasUiFont(40, 'clear')).toEqual({ font: `600 ${size}px ${CLEAR_FONT_STACK}`, size });
  });

  it('never draws the clear font below the minimum', () => {
    expect(canvasUiFont(12, 'clear').size).toBe(CLEAR_FONT_CANVAS_MIN_PX);
  });
});
