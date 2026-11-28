/**
 * mptl fork (Q11): colour helpers of the cartoon office — the mean colour of a
 * pixel tile (so cartoon floors/walls match the pixel office's colours) and
 * the shade used for seams, caps and baseboards. Colours come from the shared
 * constants (the lint rule keeps literals out of everything else).
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import { CARTOON_OUTLINE, CARTOON_SKIN } from '../src/constants.js';
import { averageColor, medianColor, shade } from '../src/office/cartoon/colors.js';

const black = shade(CARTOON_SKIN, -1);
const white = shade(CARTOON_SKIN, 1);

describe('shade', () => {
  it('lightens all the way to white and darkens all the way to black', () => {
    expect(shade(CARTOON_OUTLINE, 1)).toBe(white);
    expect(shade(CARTOON_OUTLINE, -1)).toBe(black);
    expect(black).not.toBe(white);
  });

  it('leaves the colour alone at zero', () => {
    expect(shade(CARTOON_SKIN, 0)).toBe(CARTOON_SKIN);
  });
});

describe('medianColor', () => {
  it('picks the pixel of median brightness, ignoring thin dark lines', () => {
    const grey = shade(black, 0.5);
    expect(medianColor([[black, CARTOON_SKIN, CARTOON_SKIN, grey, CARTOON_SKIN]])).toBe(
      CARTOON_SKIN,
    );
    expect(medianColor([['', '']])).toBeNull();
  });
});

describe('averageColor', () => {
  it('averages the opaque pixels and skips transparent ones', () => {
    expect(averageColor([[black, white, '']])).toBe(shade(black, 0.5));
    expect(averageColor([[CARTOON_SKIN, CARTOON_SKIN]])).toBe(CARTOON_SKIN);
  });

  it('skips mostly transparent pixels', () => {
    expect(averageColor([[CARTOON_SKIN, `${CARTOON_OUTLINE}10`]])).toBe(CARTOON_SKIN);
  });

  it('returns null for an empty sprite', () => {
    expect(averageColor([])).toBeNull();
    expect(averageColor([['', '']])).toBeNull();
  });
});
