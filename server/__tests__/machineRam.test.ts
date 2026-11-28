import { describe, expect, it } from 'vitest';

import {
  MachineRamBoard,
  machineRamSummary,
  parseVmStat,
  type SessionRoot,
} from '../src/machineRam.js';
import { parsePsRows } from '../src/sessionInspect.js';

const START = 'Fri Nov 28 08:00:00 2026';
const KB = 1024;
const MB = 1024 * KB;

/** One `ps -axo pid=,ppid=,rss=,lstart=,args=` line; rss in KiB. */
function ps(pid: number, ppid: number, rssKb: number, args: string): string {
  return `${pid} ${ppid} ${rssKb} ${START} ${args}`;
}

const TABLE = [
  ps(1, 0, 10_000, '/sbin/launchd'),
  // Session A: engine 300 MB, Supabase MCP 100 MB (with a node child counted as Supabase), dev server 200 MB.
  ps(100, 1, 300 * KB, '/Users/x/.local/bin/claude --resume'),
  ps(101, 100, 60 * KB, 'npm exec @supabase/mcp-server-supabase'),
  ps(102, 101, 40 * KB, 'node /x/mcp-server-supabase/dist/index.js'),
  ps(103, 100, 10 * KB, 'npm run dev'),
  ps(104, 103, 190 * KB, 'node /x/node_modules/.bin/next dev'),
  // Session B: engine 50 MB, and a nested session C (a `claude` it started) with 70 MB.
  ps(200, 1, 50 * KB, 'claude'),
  ps(201, 200, 70 * KB, 'claude -p hi'),
  ps(202, 201, 5 * KB, 'node tool.js'),
  // Not a session: never counted.
  ps(300, 1, 900 * KB, '/Applications/Safari.app/Contents/MacOS/Safari'),
].join('\n');

const SESSIONS: SessionRoot[] = [
  { pid: 100, name: 'Kho', agentId: 1 },
  { pid: 200, name: 'Lớn' },
  { pid: 201, name: 'Con', agentId: 3 },
];

describe('machineRamSummary', () => {
  const sum = machineRamSummary(
    { rows: parsePsRows(TABLE), sessions: SESSIONS, at: 5 },
    { totalBytes: 16 * 1024 * MB, usedBytes: 9 * 1024 * MB, freeBytes: 512 * MB },
  );

  it('adds every session tree once, a nested session counted as its own', () => {
    expect(sum.sessionCount).toBe(3);
    expect(sum.sessionsBytes).toBe((300 + 60 + 40 + 10 + 190 + 50 + 70 + 5) * MB);
  });

  it('splits by the kinds the per-session panel uses', () => {
    const by = Object.fromEntries(sum.breakdown.map((b) => [b.kind, b.bytes]));
    expect(by.engine).toBe((300 + 50 + 70) * MB);
    expect(by.supabase).toBe(100 * MB);
    expect(by.devServer).toBe(200 * MB);
    expect(by.node).toBe(5 * MB);
    expect(sum.breakdown[0].kind).toBe('engine'); // largest first
  });

  it('names the heaviest sessions, largest first, each with only its own tree', () => {
    expect(sum.top.map((t) => [t.name, t.bytes / MB])).toEqual([
      ['Kho', 600],
      ['Con', 75],
      ['Lớn', 50],
    ]);
    expect(sum.top[0].agentId).toBe(1);
    expect(sum.top[2].agentId).toBeUndefined();
  });

  it('carries the machine figures as measured', () => {
    expect(sum.totalBytes).toBe(16 * 1024 * MB);
    expect(sum.usedBytes).toBe(9 * 1024 * MB);
    expect(sum.freeBytes).toBe(512 * MB);
    expect(sum.measuredAt).toBe(5);
  });

  it('a session whose process is gone adds nothing', () => {
    const s = machineRamSummary(
      { rows: parsePsRows(TABLE), sessions: [{ pid: 999, name: 'x' }], at: 0 },
      { totalBytes: 1 },
    );
    expect(s.sessionCount).toBe(0);
    expect(s.sessionsBytes).toBe(0);
    expect(s.top).toEqual([]);
  });

  it('keeps at most five sessions in the top list', () => {
    const rows = parsePsRows(
      Array.from({ length: 8 }, (_, i) => ps(10 + i, 1, (i + 1) * KB, 'claude')).join('\n'),
    );
    const sessions = Array.from({ length: 8 }, (_, i) => ({ pid: 10 + i, name: `s${i}` }));
    const s = machineRamSummary({ rows, sessions, at: 0 }, { totalBytes: 1 });
    expect(s.top).toHaveLength(5);
    expect(s.top[0].name).toBe('s7');
    expect(s.sessionCount).toBe(8);
  });
});

describe('parseVmStat', () => {
  // Shape of macOS 26 `vm_stat` (measured 28/11 on the Mac mini; numbers made up).
  const OUT = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                                    1000.',
    'Pages active:                                 5000.',
    'Pages inactive:                               4000.',
    'Pages wired down:                             2000.',
    'Pages purgeable:                               100.',
    'File-backed pages:                            3000.',
    'Anonymous pages:                              6100.',
    'Pages occupied by compressor:                 500.',
  ].join('\n');

  it('used = app memory (anonymous − purgeable) + wired + compressed, as Activity Monitor counts', () => {
    expect(parseVmStat(OUT)).toEqual({
      usedBytes: (6000 + 2000 + 500) * 16384,
      freeBytes: 1000 * 16384,
    });
  });

  it('answers nothing for output it cannot read', () => {
    expect(parseVmStat('garbage')).toBeNull();
    expect(parseVmStat('Mach Virtual Memory Statistics: (page size of 16384 bytes)')).toBeNull();
  });
});

describe('MachineRamBoard', () => {
  it('has nothing before the first snapshot', async () => {
    const board = new MachineRamBoard(async () => ({ totalBytes: 1 }));
    expect(await board.summary()).toBeNull();
  });

  it('summarises the newest snapshot with memory read at ask time', async () => {
    let reads = 0;
    const board = new MachineRamBoard(async () => {
      reads++;
      return { totalBytes: 8 * MB, freeBytes: MB };
    });
    board.note({ rows: parsePsRows(TABLE), sessions: [SESSIONS[0]], at: 1 });
    const s = await board.summary();
    expect(reads).toBe(1);
    expect(s?.sessionsBytes).toBe(600 * MB);
    expect(s?.totalBytes).toBe(8 * MB);
  });

  it('a failed memory read still gives the session figures', async () => {
    const board = new MachineRamBoard(
      async () => {
        throw new Error('no vm_stat');
      },
      () => 4 * MB,
    );
    board.note({ rows: parsePsRows(TABLE), sessions: [SESSIONS[0]], at: 1 });
    const s = await board.summary();
    expect(s?.totalBytes).toBe(4 * MB);
    expect(s?.usedBytes).toBeUndefined();
    expect(s?.sessionsBytes).toBe(600 * MB);
  });
});
