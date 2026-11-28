/**
 * mptl fork (Q11): pure rules for a cartoon character — which way it faces,
 * what it is doing, its walking bob and arm swing, its shirt colour, and the
 * spawn/despawn scale that replaces the matrix rain. No DOM, so the Node test
 * imports it directly.
 */
import {
  CARTOON_HAIR_COLORS,
  CARTOON_MUGSHOT_SIDE_PX,
  CARTOON_MUGSHOT_TOP_PX,
  CARTOON_SHIRT_COLORS,
  MATRIX_EFFECT_DURATION_SEC,
} from '../../constants.js';
import type { CharacterState as CharacterStateVal, Direction as DirectionVal } from '../types.js';
import { CharacterState, Direction } from '../types.js';

export type CartoonFacing = 'front' | 'back' | 'left' | 'right';
export type CartoonAction = 'idle' | 'walk' | 'type' | 'read';

export interface CartoonPoseInput {
  state: CharacterStateVal;
  dir: DirectionVal;
  frame: number;
  /** The current tool is a reading tool (Read, Grep…). */
  reading: boolean;
}

export interface CartoonPose {
  facing: CartoonFacing;
  action: CartoonAction;
  /** Sitting at a desk (no legs drawn, body lower). */
  seated: boolean;
  /** 0 or 1: lifted this many bob units while walking. */
  bob: number;
  /** Walking stride: which leg is forward (0 or 1). */
  step: number;
  /** Typing arm swing: -1 or 1 (0 when not typing). */
  arm: number;
}

export function facingFor(dir: DirectionVal): CartoonFacing {
  switch (dir) {
    case Direction.UP:
      return 'back';
    case Direction.LEFT:
      return 'left';
    case Direction.RIGHT:
      return 'right';
    default:
      return 'front';
  }
}

export function cartoonPose(input: CartoonPoseInput): CartoonPose {
  const facing = facingFor(input.dir);
  const frame = Math.max(0, Math.floor(input.frame));
  switch (input.state) {
    case CharacterState.WALK:
      return {
        facing,
        action: 'walk',
        seated: false,
        bob: frame % 2 === 1 ? 1 : 0,
        step: Math.floor(frame / 2) % 2,
        arm: 0,
      };
    case CharacterState.TYPE:
      return {
        facing,
        action: input.reading ? 'read' : 'type',
        seated: true,
        bob: 0,
        step: 0,
        arm: frame % 2 === 0 ? -1 : 1,
      };
    default:
      return { facing, action: 'idle', seated: false, bob: 0, step: 0, arm: 0 };
  }
}

// ── Shirt colour ────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Turn a hex colour's hue by `degrees`, keeping saturation and lightness. */
export function rotateHue(hex: string, degrees: number): string {
  const turn = ((degrees % 360) + 360) % 360;
  if (turn === 0) return hex.toLowerCase();
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return hex.toLowerCase();
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + turn + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return toHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

/** Palette index → shirt colour, turned by the character's hue shift. Sub-agents
 *  share their parent's palette + hue, so they wear the same shirt. */
export function shirtColorFor(palette: number, hueShift: number): string {
  const n = CARTOON_SHIRT_COLORS.length;
  const base = CARTOON_SHIRT_COLORS[((Math.floor(palette) % n) + n) % n];
  return rotateHue(base, hueShift);
}

export function hairColorFor(palette: number): string {
  const n = CARTOON_HAIR_COLORS.length;
  return CARTOON_HAIR_COLORS[((Math.floor(palette) % n) + n) % n];
}

/** A chibi's colours. */
export interface ChibiLook {
  shirt: string;
  hair: string;
}

/** The one palette + hueShift → colours rule, shared by the office character
 *  and its card mug shot (Q12), so both always wear the same shirt and hair. */
export function chibiLookFor(palette: number, hueShift: number): ChibiLook {
  return { shirt: shirtColorFor(palette, hueShift), hair: hairColorFor(palette) };
}

// ── Card mug shot ───────────────────────────────────────────────

/** The pose a card mug shot shows: standing, facing the viewer, still. */
export const MUG_SHOT_POSE: CartoonPose = {
  facing: 'front',
  action: 'idle',
  seated: false,
  bob: 0,
  step: 0,
  arm: 0,
};

/** Where the chibi's feet go and how big it is drawn, for a square canvas of
 *  `sidePx` device px holding the head-and-shoulders crop. */
export function cartoonMugShotFrame(sidePx: number): { x: number; y: number; scale: number } {
  const scale = sidePx / CARTOON_MUGSHOT_SIDE_PX;
  return { x: sidePx / 2, y: CARTOON_MUGSHOT_TOP_PX * scale, scale };
}

// ── Spawn / despawn ─────────────────────────────────────────────

/** Scale of a character during its 0.3 s spawn (grow) or despawn (shrink). */
export function spawnScale(effect: 'spawn' | 'despawn' | null, timer: number): number {
  if (!effect) return 1;
  const t = Math.max(0, Math.min(1, timer / MATRIX_EFFECT_DURATION_SEC));
  // Ease out on the way in, ease in on the way out: a quick pop either way.
  return effect === 'spawn' ? 1 - (1 - t) * (1 - t) : 1 - t * t;
}
