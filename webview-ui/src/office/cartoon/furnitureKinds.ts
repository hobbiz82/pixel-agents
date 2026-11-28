/**
 * mptl fork (Q11): which cartoon drawing a furniture type gets. Pure — no DOM —
 * so the Node test can check every bundled asset id.
 *
 * Catalog ids follow `{BASE}[_{ORIENTATION}][_{STATE}][_{FRAME}]`, plus the
 * virtual `:left` suffix for mirrored side assets (furnitureCatalog.ts), e.g.
 * `PC_FRONT_ON_2`, `WOODEN_CHAIR_SIDE:left`, `DESK_SIDE`.
 */

export type CartoonFurnitureKind =
  | 'desk'
  | 'table'
  | 'coffeeTable'
  | 'chair'
  | 'cushionedChair'
  | 'bench'
  | 'cushionedBench'
  | 'sofa'
  | 'pc'
  | 'bookshelf'
  | 'plant'
  | 'largePlant'
  | 'hangingPlant'
  | 'cactus'
  | 'pot'
  | 'bin'
  | 'coffee'
  | 'clock'
  | 'painting'
  | 'largePainting'
  | 'whiteboard'
  | 'block';

export type CartoonOrientation = 'front' | 'back' | 'left' | 'right';

export interface ParsedFurnitureType {
  kind: CartoonFurnitureKind;
  orientation: CartoonOrientation;
  /** Electronics state: true for the `_ON` variants (PC screen lit). */
  on: boolean;
}

/** Furniture folder (base id) → drawing. One entry per bundled furniture type. */
export const CARTOON_FURNITURE_KINDS: Readonly<Record<string, CartoonFurnitureKind>> = {
  BIN: 'bin',
  BOOKSHELF: 'bookshelf',
  CACTUS: 'cactus',
  CLOCK: 'clock',
  COFFEE: 'coffee',
  COFFEE_TABLE: 'coffeeTable',
  CUSHIONED_BENCH: 'cushionedBench',
  CUSHIONED_CHAIR: 'cushionedChair',
  DESK: 'desk',
  DOUBLE_BOOKSHELF: 'bookshelf',
  HANGING_PLANT: 'hangingPlant',
  LARGE_PAINTING: 'largePainting',
  LARGE_PLANT: 'largePlant',
  PC: 'pc',
  PLANT: 'plant',
  PLANT_2: 'plant',
  POT: 'pot',
  SMALL_PAINTING: 'painting',
  SMALL_PAINTING_2: 'painting',
  SMALL_TABLE: 'table',
  SOFA: 'sofa',
  TABLE_FRONT: 'table',
  WHITEBOARD: 'whiteboard',
  WOODEN_BENCH: 'bench',
  WOODEN_CHAIR: 'chair',
};

const ORIENTATION_WORDS: Readonly<Record<string, CartoonOrientation>> = {
  FRONT: 'front',
  BACK: 'back',
  LEFT: 'left',
  RIGHT: 'right',
  // A side asset faces right; its mirrored `:left` twin faces left.
  SIDE: 'right',
};

export function parseFurnitureType(type: string): ParsedFurnitureType {
  const mirroredLeft = type.endsWith(':left');
  const id = mirroredLeft ? type.slice(0, -':left'.length) : type;

  // Longest known base that is the whole id or a `_`-prefix of it, so
  // PLANT_2 stays PLANT_2 (not PLANT + frame 2) and TABLE_FRONT stays a table.
  let base = '';
  for (const known of Object.keys(CARTOON_FURNITURE_KINDS)) {
    if ((id === known || id.startsWith(`${known}_`)) && known.length > base.length) {
      base = known;
    }
  }

  const rest = base && id.length > base.length ? id.slice(base.length + 1).split('_') : [];
  let orientation: CartoonOrientation = 'front';
  let on = false;
  for (const word of rest) {
    const o = ORIENTATION_WORDS[word];
    if (o) orientation = o;
    else if (word === 'ON') on = true;
  }
  if (mirroredLeft) orientation = 'left';

  return { kind: base ? CARTOON_FURNITURE_KINDS[base] : 'block', orientation, on };
}
