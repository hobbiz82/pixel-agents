import { describe, expect, it } from 'vitest';

import {
  codexProcesses,
  MachineRamBoard,
  machineRamSummary,
  parseSysctl,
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

describe('Codex in the machine figure (Q6: the ChatGPT app minus its main process)', () => {
  // Shapes measured 28/11 on this Mac: Codex lives inside ChatGPT.app; its helpers carry
  // "mcp" in their flags, which the per-session rules would read as an MCP server.
  const CODEX_TABLE = [
    TABLE,
    ps(400, 1, 171 * KB, '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT'),
    ps(
      401,
      400,
      300 * KB,
      '/Applications/ChatGPT.app/Contents/Frameworks/Codex Helper (Renderer).app/Contents/MacOS/Codex Helper (Renderer) --type=renderer --enable-features=mcp',
    ),
    ps(402, 400, 59 * KB, '/Applications/ChatGPT.app/Contents/Resources/codex app-server --mcp'),
    ps(403, 402, 100 * KB, 'node /x/mcp-server-supabase/dist/index.js'),
    ps(
      410,
      400,
      38 * KB,
      '/Applications/ChatGPT.app/Contents/Resources/Codex Computer Use.app/Contents/MacOS/Codex',
    ),
    // codex in a Terminal, installed with npm.
    ps(450, 1, 1 * KB, '-zsh'),
    ps(500, 450, 40 * KB, 'node /opt/homebrew/lib/node_modules/@openai/codex/bin/codex.js'),
    // codex started by a Claude session belongs to that session.
    ps(600, 100, 20 * KB, 'codex exec hi'),
  ].join('\n');

  const sum = machineRamSummary(
    {
      rows: parsePsRows(CODEX_TABLE),
      codex: codexProcesses(CODEX_TABLE),
      sessions: [SESSIONS[0]],
      at: 0,
    },
    { totalBytes: 16 * 1024 * MB },
  );

  it('counts every Codex process except the ChatGPT main process, and what they started', () => {
    expect(sum.codexBytes).toBe((300 + 59 + 100 + 38 + 40) * MB);
    expect(sum.codexProcessCount).toBe(5);
  });

  it('Codex processes are one kind; what Codex started keeps its own kind', () => {
    const by = Object.fromEntries(sum.breakdown.map((b) => [b.kind, b.bytes]));
    expect(by.codexApp).toBe((300 + 59 + 38 + 40) * MB);
    expect(by.supabase).toBe((100 + 100) * MB); // Codex's + session A's
    expect(by.mcpOther).toBeUndefined();
  });

  it('a codex started by a Claude session stays in that session', () => {
    expect(sum.top.find((t) => t.name === 'Kho')?.bytes).toBe((600 + 20) * MB);
  });

  it('Codex is one line among the heaviest, and part of the total', () => {
    expect(sum.top.map((t) => [t.name, t.provider])).toEqual([
      ['Kho', undefined],
      ['Codex', 'codex'],
    ]);
    expect(sum.sessionsBytes).toBe((620 + 537) * MB);
    expect(sum.sessionCount).toBe(1);
  });

  it('no Codex running: no Codex line', () => {
    const s = machineRamSummary(
      { rows: parsePsRows(TABLE), codex: codexProcesses(TABLE), sessions: [SESSIONS[0]], at: 0 },
      { totalBytes: 1 },
    );
    expect(s.codexProcessCount).toBe(0);
    expect(s.top.some((t) => t.provider === 'codex')).toBe(false);
  });
});

describe('parseSysctl', () => {
  it('reads memory pressure (as Activity Monitor colours it) and swap in use', () => {
    const out =
      'kern.memorystatus_vm_pressure_level: 2\nvm.swapusage: total = 5120.00M  used = 4459.12M  free = 660.88M  (encrypted)';
    expect(parseSysctl(out)).toEqual({
      pressure: 'warn',
      swapUsedBytes: Math.round(4459.12 * MB),
    });
    expect(parseSysctl('kern.memorystatus_vm_pressure_level: 1').pressure).toBe('normal');
    expect(parseSysctl('kern.memorystatus_vm_pressure_level: 4').pressure).toBe('critical');
    expect(
      parseSysctl('vm.swapusage: total = 1.00G  used = 1.50G  free = 0.00M').swapUsedBytes,
    ).toBe(Math.round(1.5 * 1024 * MB));
  });

  it('answers nothing it cannot read', () => {
    expect(parseSysctl('')).toEqual({});
    expect(parseSysctl('kern.memorystatus_vm_pressure_level: 9')).toEqual({});
  });
});
