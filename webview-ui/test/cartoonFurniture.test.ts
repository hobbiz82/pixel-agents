/**
 * mptl fork (Q11): which cartoon drawing each furniture type gets. Every
 * bundled furniture asset must map to its own drawing (never the neutral
 * block); an unknown type falls back to the block.
 *
 * Run with: npm test
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  CARTOON_FURNITURE_KINDS,
  parseFurnitureType,
} from '../src/office/cartoon/furnitureKinds.js';

const FURNITURE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../public/assets/furniture',
);

interface ManifestNode {
  type?: string;
  id?: string;
  orientation?: string;
  state?: string;
  mirrorSide?: boolean;
  members?: ManifestNode[];
}

interface AssetInfo {
  id: string;
  orientation?: string;
  state?: string;
  mirrorSide?: boolean;
}

/** Walk a manifest and collect every asset with the orientation/state it inherits. */
function collectAssets(node: ManifestNode, inherited: Partial<AssetInfo> = {}): AssetInfo[] {
  const here: Partial<AssetInfo> = {
    ...inherited,
    ...(node.orientation ? { orientation: node.orientation } : {}),
    ...(node.state ? { state: node.state } : {}),
    ...(node.mirrorSide ? { mirrorSide: true } : {}),
  };
  if (node.type === 'asset' && node.id) return [{ id: node.id, ...here }];
  return (node.members ?? []).flatMap((m) => collectAssets(m, here));
}

const folders = fs.readdirSync(FURNITURE_DIR).filter((d) => {
  return fs.existsSync(path.join(FURNITURE_DIR, d, 'manifest.json'));
});

const assets = folders.flatMap((d) => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(FURNITURE_DIR, d, 'manifest.json'), 'utf8'),
  ) as ManifestNode;
  return collectAssets(manifest).map((a) => ({ folder: d, ...a }));
});

describe('bundled furniture', () => {
  it('has the 25 furniture folders the design counted', () => {
    expect(folders).toHaveLength(25);
  });

  it('gives every furniture folder its own cartoon drawing', () => {
    for (const folder of folders) {
      expect(CARTOON_FURNITURE_KINDS[folder], folder).toBeDefined();
    }
  });

  it('maps every asset id to its folder drawing, orientation and on/off state', () => {
    for (const a of assets) {
      const parsed = parseFurnitureType(a.id);
      expect(parsed.kind, a.id).toBe(CARTOON_FURNITURE_KINDS[a.folder]);
      expect(parsed.kind, a.id).not.toBe('block');
      const want = a.orientation === 'side' ? 'right' : (a.orientation ?? 'front');
      expect(parsed.orientation, a.id).toBe(want);
      expect(parsed.on, a.id).toBe(a.state === 'on');
    }
  });

  it('reads the virtual ":left" ids of mirrored side assets as facing left', () => {
    const mirrored = assets.filter((a) => a.mirrorSide);
    expect(mirrored.length).toBeGreaterThan(0);
    for (const a of mirrored) {
      const parsed = parseFurnitureType(`${a.id}:left`);
      expect(parsed.orientation, a.id).toBe('left');
      expect(parsed.kind, a.id).toBe(CARTOON_FURNITURE_KINDS[a.folder]);
    }
  });
});

describe('parseFurnitureType', () => {
  it('reads a lit PC animation frame as an on PC facing front', () => {
    expect(parseFurnitureType('PC_FRONT_ON_2')).toEqual({
      kind: 'pc',
      orientation: 'front',
      on: true,
    });
  });

  it('reads an off PC and the sideways desk', () => {
    expect(parseFurnitureType('PC_FRONT_OFF')).toEqual({
      kind: 'pc',
      orientation: 'front',
      on: false,
    });
    expect(parseFurnitureType('DESK_SIDE')).toEqual({
      kind: 'desk',
      orientation: 'right',
      on: false,
    });
  });

  it('keeps names that only look like a suffix (PLANT_2, SMALL_PAINTING_2)', () => {
    expect(parseFurnitureType('PLANT_2').kind).toBe('plant');
    expect(parseFurnitureType('SMALL_PAINTING_2').kind).toBe('painting');
  });

  it('falls back to the neutral block for an unknown type', () => {
    expect(parseFurnitureType('SPACESHIP_FRONT')).toEqual({
      kind: 'block',
      orientation: 'front',
      on: false,
    });
    expect(parseFurnitureType('').kind).toBe('block');
  });
});
