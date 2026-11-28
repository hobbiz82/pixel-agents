/**
 * mptl fork: "Hiện trong Finder" for a path of the session footprint. The
 * server reveals ONLY a path its own last footprint of that transcript listed,
 * that still exists, on macOS — never a path the page made up. Revealing
 * selects the item in Finder; it does not open, move or delete it.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { rememberFootprint, type RevealIO, revealReply } from '../src/sessionFootprint.js';

const FILE = '/h/.claude/projects/-r-app/abc.jsonl';
const CLAUDE = { provider: 'claude', file: FILE };

function io(over: Partial<RevealIO> = {}): RevealIO & { opened: string[] } {
  const opened: string[] = [];
  return {
    platform: 'darwin',
    exists: async () => true,
    open: async (p: string) => {
      opened.push(p);
    },
    opened,
    ...over,
  };
}

describe('revealReply', () => {
  beforeEach(() =>
    rememberFootprint(FILE, {
      folders: [{ path: '/r/app', exists: true }],
      worktrees: [{ path: '/r/app/.claude/worktrees/w1', exists: true }],
      written: [{ path: '/r/app/a.md', exists: false }],
    }),
  );

  it('reveals a folder, worktree or written file the footprint listed', async () => {
    const fake = io();
    for (const p of ['/r/app', '/r/app/.claude/worktrees/w1', '/r/app/a.md']) {
      expect(await revealReply(5, CLAUDE, p, fake)).toEqual({
        type: 'footprintPathRevealed',
        id: 5,
        path: p,
        ok: true,
      });
    }
    expect(fake.opened).toEqual(['/r/app', '/r/app/.claude/worktrees/w1', '/r/app/a.md']);
  });

  it('refuses a path the footprint did not list, or one that is not absolute', async () => {
    const fake = io();
    for (const p of ['/etc/passwd', '/r/app/../etc', 'r/app', '-R', 42]) {
      expect(await revealReply(5, CLAUDE, p, fake)).toMatchObject({
        ok: false,
        reason: 'not_allowed',
      });
    }
    expect(fake.opened).toEqual([]);
  });

  it('asks for a read first when this transcript has no footprint yet', async () => {
    const fake = io();
    expect(
      await revealReply(5, { provider: 'claude', file: '/h/other.jsonl' }, '/r/app', fake),
    ).toMatchObject({ ok: false, reason: 'not_read' });
    expect(fake.opened).toEqual([]);
  });

  it('a path that is gone now, or cannot be checked, is not revealed', async () => {
    const gone = io({ exists: async () => false });
    expect(await revealReply(5, CLAUDE, '/r/app', gone)).toMatchObject({
      ok: false,
      reason: 'gone',
    });
    const unknown = io({ exists: async () => null });
    expect(await revealReply(5, CLAUDE, '/r/app', unknown)).toMatchObject({
      ok: false,
      reason: 'failed',
    });
    expect([...gone.opened, ...unknown.opened]).toEqual([]);
  });

  it('only on macOS; a failed open is reported', async () => {
    const linux = io({ platform: 'linux' });
    expect(await revealReply(5, CLAUDE, '/r/app', linux)).toMatchObject({
      ok: false,
      reason: 'unsupported',
    });
    expect(linux.opened).toEqual([]);
    const broken = io({
      open: async () => {
        throw new Error('no Finder');
      },
    });
    expect(await revealReply(5, CLAUDE, '/r/app', broken)).toMatchObject({
      ok: false,
      reason: 'failed',
    });
  });

  it('a Codex session or an agent without a transcript is refused', async () => {
    const fake = io();
    expect(await revealReply(5, { provider: 'codex', file: FILE }, '/r/app', fake)).toMatchObject({
      ok: false,
      reason: 'not_allowed',
    });
    expect(await revealReply(5, { provider: 'claude' }, '/r/app', fake)).toMatchObject({
      ok: false,
      reason: 'not_allowed',
    });
    expect(fake.opened).toEqual([]);
  });
});
