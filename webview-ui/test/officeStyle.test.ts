/**
 * mptl fork (Q10/Q11): the office drawing-style switch. Pixel art stays the
 * default; the cartoon office is one checkbox away in Settings. Pure parts
 * only, so the test runs without a DOM.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import { OFFICE_STYLE_STORAGE_KEY } from '../src/constants.js';
import {
  applyOfficeStyle,
  getOfficeStyle,
  parseOfficeStyle,
  readOfficeStyle,
  saveOfficeStyle,
  sceneStyleFor,
  setOfficeStyle,
  subscribeOfficeStyle,
} from '../src/officeStyle.js';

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

describe('parseOfficeStyle', () => {
  it('reads pixel art as the default', () => {
    expect(parseOfficeStyle(null)).toBe('pixel');
    expect(parseOfficeStyle('')).toBe('pixel');
    expect(parseOfficeStyle('junk')).toBe('pixel');
  });

  it('reads the cartoon office only when it was chosen', () => {
    expect(parseOfficeStyle('cartoon')).toBe('cartoon');
    expect(parseOfficeStyle('pixel')).toBe('pixel');
  });
});

describe('readOfficeStyle / saveOfficeStyle', () => {
  it('round-trips the choice through the store', () => {
    const store = memoryStore();
    expect(readOfficeStyle(store)).toBe('pixel');
    saveOfficeStyle('cartoon', store);
    expect(store.data.get(OFFICE_STYLE_STORAGE_KEY)).toBe('cartoon');
    expect(readOfficeStyle(store)).toBe('cartoon');
  });

  it('falls back to pixel when storage is missing or blocked', () => {
    expect(readOfficeStyle(undefined)).toBe('pixel');
    expect(readOfficeStyle(throwingStore)).toBe('pixel');
    expect(() => saveOfficeStyle('cartoon', throwingStore)).not.toThrow();
  });
});

describe('getOfficeStyle / setOfficeStyle', () => {
  it('records the style the renderer reads', () => {
    setOfficeStyle('cartoon');
    expect(getOfficeStyle()).toBe('cartoon');
    setOfficeStyle('pixel');
    expect(getOfficeStyle()).toBe('pixel');
  });
});

describe('sceneStyleFor', () => {
  it('draws cartoon when chosen and the layout editor is closed', () => {
    expect(sceneStyleFor('cartoon', false)).toBe('cartoon');
  });

  it('draws pixel art while the layout editor is open (ghosts are pixel sprites)', () => {
    expect(sceneStyleFor('cartoon', true)).toBe('pixel');
  });

  it('keeps pixel art when pixel is chosen', () => {
    expect(sceneStyleFor('pixel', false)).toBe('pixel');
    expect(sceneStyleFor('pixel', true)).toBe('pixel');
  });
});

// Q12: the agent cards' mug shots follow the chosen style live, so the React
// side is told when Settings flips it.
describe('subscribeOfficeStyle', () => {
  it('tells subscribers about a change, once, and stops after unsubscribe', () => {
    setOfficeStyle('pixel');
    const seen: string[] = [];
    const stop = subscribeOfficeStyle(() => seen.push(getOfficeStyle()));
    setOfficeStyle('cartoon');
    setOfficeStyle('cartoon'); // no change, no call
    setOfficeStyle('pixel');
    stop();
    setOfficeStyle('cartoon');
    expect(seen).toEqual(['cartoon', 'pixel']);
    setOfficeStyle('pixel');
  });

  it('notifies on applyOfficeStyle too (the Settings checkbox path)', () => {
    setOfficeStyle('pixel');
    let calls = 0;
    const stop = subscribeOfficeStyle(() => calls++);
    applyOfficeStyle('cartoon', memoryStore());
    stop();
    expect(calls).toBe(1);
    expect(getOfficeStyle()).toBe('cartoon');
    setOfficeStyle('pixel');
  });
});
