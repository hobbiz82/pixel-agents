import { describe, expect, it } from 'vitest';

import { parseLaunchctl, parseLsofPorts, parsePsRows } from '../src/sessionInspect.js';
import { parsePsTree } from '../src/sessionMeta.js';
import {
  filetimeToLstart,
  netstatToLsof,
  parseWinProcs,
  servicesAsLaunchctl,
  type WinProc,
  winProcsToPs,
} from '../src/winProcesses.js';

// FILETIME of a Claude session measured on the Surface 30/11 (= 16:42:38 UTC).
const FT_SESSION = '134405305588158656';
const FT_LATER = '134405305688158656'; // 10 s later
const FT_EARLIER = '134405305488158656'; // 10 s earlier

const ENGINE =
  'C:\\Users\\anh\\AppData\\Local\\Claude-Data\\claude_x\\claude-code\\2.1.330\\abc\\claude.exe';
const APP = 'C:\\Program Files\\WindowsApps\\Claude_6.2_x64__x\\app\\claude.exe';

function proc(p: Partial<WinProc> & Pick<WinProc, 'pid' | 'ppid'>): WinProc {
  return { ws: 1024 * 1024, created: FT_SESSION, exe: null, name: 'x.exe', cmd: null, ...p };
}

describe('filetimeToLstart', () => {
  it('formats a FILETIME as ps lstart in UTC, C locale', () => {
    expect(filetimeToLstart(FT_SESSION)).toBe('Mon Nov 30 16:42:38 2026');
  });
  it('pads a single-digit day like ps does', () => {
    // 2026-11-02 00:00:00 UTC
    const ms = Date.UTC(2026, 10, 2);
    const ft = (BigInt(ms) * 10000n + 116444736000000000n).toString();
    expect(filetimeToLstart(ft)).toBe('Mon Nov  2 00:00:00 2026');
  });
  it('gives null for a missing or zero time', () => {
    expect(filetimeToLstart('0')).toBeNull();
    expect(filetimeToLstart('')).toBeNull();
  });
});

describe('winProcsToPs', () => {
  const procs: WinProc[] = [
    proc({
      pid: 2376,
      ppid: 13320,
      exe: APP,
      name: 'claude.exe',
      cmd: `"${APP}"`,
      created: FT_EARLIER,
    }),
    proc({
      pid: 42520,
      ppid: 2376,
      exe: ENGINE,
      name: 'claude.exe',
      cmd: `${ENGINE} --output-format stream-json`,
      ws: 300 * 1024 * 1024,
      created: FT_EARLIER,
    }),
    proc({
      pid: 11140,
      ppid: 42520,
      exe: 'C:\\Windows\\System32\\cmd.exe',
      name: 'cmd.exe',
      cmd: 'cmd.exe /d /s /c "node gitnexus mcp"',
    }),
    proc({
      pid: 10284,
      ppid: 11140,
      exe: 'C:\\Program Files\\nodejs\\node.exe',
      name: 'node.exe',
      cmd: '"node"   "C:\\Users\\anh\\AppData\\Roaming\\npm\\\\node_modules\\gitnexus\\dist\\cli\\index.js" "mcp"',
      ws: 100 * 1024 * 1024,
    }),
  ];

  it('keeps pid, ppid, RSS (KiB) and start, readable by parsePsRows', () => {
    const rows = parsePsRows(winProcsToPs(procs));
    expect(rows.get(42520)).toMatchObject({
      pid: 42520,
      ppid: 2376,
      start: 'Mon Nov 30 16:42:28 2026',
    });
    expect(rows.get(42520)?.rss).toBe(300 * 1024 * 1024);
  });

  it('names Claude Code "claude" (engine) and the Claude app "Claude" (not an engine)', () => {
    const rows = parsePsRows(winProcsToPs(procs));
    expect(rows.get(42520)).toMatchObject({ name: 'claude', kind: 'engine' });
    expect(rows.get(2376)?.name).toBe('Claude');
    expect(rows.get(2376)?.kind).not.toBe('engine');
  });

  it('reads an MCP server under cmd.exe as GitNexus, named node, even with spaces in its folder', () => {
    const rows = parsePsRows(winProcsToPs(procs));
    expect(rows.get(10284)).toMatchObject({ name: 'node', kind: 'gitnexus', mcp: true });
  });

  it('sums the session tree RAM through cmd.exe', () => {
    const tree = parsePsTree(winProcsToPs(procs));
    expect(tree.get(42520)).toBe((300 + 1 + 100) * 1024 * 1024);
  });

  it('marks a process whose parent is gone as an orphan (ppid 1, as launchd re-parents)', () => {
    const rows = parsePsRows(
      winProcsToPs([proc({ pid: 500, ppid: 999, name: 'node.exe', cmd: 'node x.js' })]),
    );
    expect(rows.get(500)?.ppid).toBe(1);
  });

  it('marks a process whose parent pid was reused by a newer process as an orphan', () => {
    const rows = parsePsRows(
      winProcsToPs([
        proc({ pid: 700, ppid: 2, name: 'cmd.exe', cmd: 'cmd.exe', created: FT_LATER }),
        proc({ pid: 701, ppid: 700, name: 'node.exe', cmd: 'node x.js', created: FT_SESSION }),
      ]),
    );
    expect(rows.get(701)?.ppid).toBe(1);
  });

  it('skips the System Idle Process (pid 0) and rows without a start time', () => {
    const out = winProcsToPs([
      proc({ pid: 0, ppid: 0, name: 'System Idle Process' }),
      proc({ pid: 4, ppid: 0, name: 'System', created: '0' }),
    ]);
    expect(parsePsRows(out).size).toBe(0);
  });
});

describe('parseWinProcs', () => {
  it('reads the PowerShell JSON, one object or many, and drops malformed rows', () => {
    const one = parseWinProcs(
      JSON.stringify({ p: 5, pp: 4, ws: 10, c: FT_SESSION, exe: null, n: 'a.exe', cmd: null }),
    );
    expect(one).toEqual([
      { pid: 5, ppid: 4, ws: 10, created: FT_SESSION, exe: null, name: 'a.exe', cmd: null },
    ]);
    const many = parseWinProcs(
      JSON.stringify([
        { p: 5, pp: 4, ws: 10, c: FT_SESSION, n: 'a.exe' },
        { p: 'x', pp: 4 },
      ]),
    );
    expect(many).toHaveLength(1);
    expect(parseWinProcs('')).toEqual([]);
    expect(parseWinProcs('not json')).toEqual([]);
  });
});

describe('netstatToLsof', () => {
  const NETSTAT = [
    '',
    'Active Connections',
    '',
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    127.0.0.1:3300         0.0.0.0:0              LISTENING       45548',
    '  TCP    [::1]:5173             [::]:0                 LISTENING       600',
    '  TCP    127.0.0.1:3300         127.0.0.1:50000        ESTABLISHED     45548',
    '  TCP    127.0.0.1:50000        127.0.0.1:3300         ESTABLISHED     900',
    '  TCP    127.0.0.1:50001        127.0.0.1:3300         TIME_WAIT       0',
    '  UDP    0.0.0.0:500            *:*                                    1000',
  ].join('\r\n');

  it('gives listening ports per pid in lsof -F form', () => {
    const ports = parseLsofPorts(netstatToLsof(NETSTAT, 'LISTENING'));
    expect(ports.get(45548)).toEqual([3300]);
    expect(ports.get(600)).toEqual([5173]);
    expect(ports.has(900)).toBe(false);
  });

  it('gives established connections as a->b lines (no listening port)', () => {
    const out = netstatToLsof(NETSTAT, 'ESTABLISHED');
    expect(out).toContain('p45548\nn127.0.0.1:3300->127.0.0.1:50000');
    expect(parseLsofPorts(out).get(45548)).toEqual([]);
    expect(out).not.toContain('p0\n');
  });
});

describe('servicesAsLaunchctl', () => {
  it('lists services.exe as the manager whose tree is never touched', () => {
    const out = servicesAsLaunchctl([
      proc({ pid: 1100, ppid: 900, name: 'services.exe' }),
      proc({ pid: 1200, ppid: 1100, name: 'svchost.exe' }),
    ]);
    expect([...parseLaunchctl(out)]).toEqual([1100]);
  });
});
