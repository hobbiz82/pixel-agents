/**
 * mptl fork (Q11): how a cartoon character stands — facing, action, bob,
 * arm swing — plus its shirt colour and the spawn/despawn scale that replaces
 * the matrix rain. Pure parts only.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import { CARTOON_SHIRT_COLORS, MATRIX_EFFECT_DURATION_SEC } from '../src/constants.js';
import { cartoonPose, shirtColorFor, spawnScale } from '../src/office/cartoon/characterPose.js';
import { CharacterState, Direction } from '../src/office/types.js';

const base = { state: CharacterState.IDLE, dir: Direction.DOWN, frame: 0, reading: false };

describe('cartoonPose facing', () => {
  it('maps the four directions to front, back and the two profiles', () => {
    expect(cartoonPose({ ...base, dir: Direction.DOWN }).facing).toBe('front');
    expect(cartoonPose({ ...base, dir: Direction.UP }).facing).toBe('back');
    expect(cartoonPose({ ...base, dir: Direction.LEFT }).facing).toBe('left');
    expect(cartoonPose({ ...base, dir: Direction.RIGHT }).facing).toBe('right');
  });
});

describe('cartoonPose action', () => {
  it('stands still when idle', () => {
    const p = cartoonPose(base);
    expect(p.action).toBe('idle');
    expect(p.bob).toBe(0);
    expect(p.seated).toBe(false);
  });

  it('bobs while walking, up on every other frame', () => {
    const bobs = [0, 1, 2, 3].map((f) => {
      return cartoonPose({ ...base, state: CharacterState.WALK, frame: f }).bob;
    });
    expect(bobs[0]).not.toBe(bobs[1]);
    expect(bobs[0]).toBe(bobs[2]);
    expect(bobs[1]).toBe(bobs[3]);
    expect(Math.min(...bobs)).toBe(0);
    expect(cartoonPose({ ...base, state: CharacterState.WALK }).step).toBeDefined();
  });

  it('swings the arms while typing and sits down', () => {
    const a = cartoonPose({ ...base, state: CharacterState.TYPE, frame: 0 });
    const b = cartoonPose({ ...base, state: CharacterState.TYPE, frame: 1 });
    expect(a.action).toBe('type');
    expect(a.seated).toBe(true);
    expect(a.arm).not.toBe(b.arm);
  });

  it('holds a book for reading tools', () => {
    const p = cartoonPose({ ...base, state: CharacterState.TYPE, reading: true });
    expect(p.action).toBe('read');
    expect(p.seated).toBe(true);
  });
});

describe('shirtColorFor', () => {
  it('gives each of the six palettes its own shirt colour', () => {
    const colours = [0, 1, 2, 3, 4, 5].map((p) => shirtColorFor(p, 0));
    expect(new Set(colours).size).toBe(6);
    expect(colours[0]).toBe(CARTOON_SHIRT_COLORS[0]);
  });

  it('wraps out-of-range palettes', () => {
    expect(shirtColorFor(6, 0)).toBe(shirtColorFor(0, 0));
    expect(shirtColorFor(-1, 0)).toBe(shirtColorFor(5, 0));
  });

  it('turns the hue for repeated palettes, keeping the same colour for the same shift', () => {
    const shifted = shirtColorFor(0, 180);
    expect(shifted).not.toBe(shirtColorFor(0, 0));
    expect(shifted).toBe(shirtColorFor(0, 180));
    expect(shifted).toMatch(/^#[0-9a-f]{6}$/);
    expect(shirtColorFor(0, 360)).toBe(shirtColorFor(0, 0));
  });
});

describe('spawnScale', () => {
  const T = MATRIX_EFFECT_DURATION_SEC;

  it('is full size with no effect running', () => {
    expect(spawnScale(null, 0)).toBe(1);
  });

  it('grows from nothing to full size on spawn', () => {
    expect(spawnScale('spawn', 0)).toBe(0);
    expect(spawnScale('spawn', T)).toBe(1);
    expect(spawnScale('spawn', T * 2)).toBe(1);
    const mid = spawnScale('spawn', T / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  it('shrinks from full size to nothing on despawn', () => {
    expect(spawnScale('despawn', 0)).toBe(1);
    expect(spawnScale('despawn', T)).toBe(0);
    expect(spawnScale('despawn', T / 2)).toBeLessThan(1);
  });
});
