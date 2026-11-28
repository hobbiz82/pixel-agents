import { describe, expect, it } from 'vitest';

import {
  type InspectIO,
  inspectSession,
  processKind,
  type StopIO,
  stopSessionProcess,
} from '../src/sessionInspect.js';

// One idle Claude app session as measured on 28/11 (engine + its MCP servers),
// plus a Playwright run left going for 6.5 h and a dev server.
const SESSION = 'Thu Nov 26 08:00:00 2026';
const MCP_AT = 'Thu Nov 26 08:01:00 2026';
const RUN_AT = 'Thu Nov 26 10:00:00 2026';
const NOW = Date.parse('Thu Nov 26 16:30:00 2026 GMT');
const ENGINE =
  '/Users/x/Library/Application Support/Claude/claude-code/2.1.330/abc/claude.app/Contents/MacOS/claude --output-format stream-json --allowedTools=mcp__computer-use';

function ps(pid: number, ppid: number, rssKb: number, start: string, args: string): string {
  return `${String(pid).padStart(5)} ${String(ppid).padStart(5)} ${String(rssKb).padStart(8)} ${start} ${args}`;
}

const TABLE = [
  ps(90, 1, 9000, SESSION, '/Applications/Claude.app/Contents/Helpers/disclaimer -- ' + ENGINE),
  ps(100, 90, 250_000, SESSION, ENGINE),
  ps(110, 100, 60_000, MCP_AT, 'npm exec @supabase/mcp-server-supabase@latest --read-only'),
  ps(111, 110, 120_000, MCP_AT, 'node /Users/x/.npm/_npx/1/node_modules/.bin/mcp-server-supabase'),
  ps(120, 100, 50_000, MCP_AT, 'npm exec chrome-devtools-mcp@latest'),
  ps(121, 120, 70_000, MCP_AT, 'node /Users/x/.npm/_npx/2/node_modules/.bin/chrome-devtools-mcp'),
  ps(122, 121, 200_000, MCP_AT, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  ps(130, 100, 90_000, MCP_AT, 'node /Users/x/.local/lib/node_modules/gitnexus/dist/cli.js mcp'),
  ps(
    140,
    100,
    55_000,
    MCP_AT,
    'node /Users/x/.local/lib/node_modules/@larksuite/lark-mcp/bin/lark-mcp',
  ),
  ps(150, 100, 3_000, RUN_AT, '/bin/zsh -c npx playwright test'),
  ps(151, 150, 80_000, RUN_AT, 'node /u/kho/node_modules/.bin/playwright test'),
  ps(
    152,
    151,
    300_000,
    RUN_AT,
    '/Users/x/Library/Caches/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell',
  ),
  ps(160, 100, 2_000, RUN_AT, 'npm run dev'),
  ps(161, 160, 150_000, RUN_AT, 'node /u/kho/node_modules/.bin/next dev'),
  ps(162, 161, 400_000, RUN_AT, 'next-server (v15.1.0)'),
  ps(170, 100, 1_000, RUN_AT, 'ps -axo pid='),
  ps(180, 100, 40_000, RUN_AT, 'node /u/kho/scripts/sync.mjs'),
].join('\n');

function io(over: Partial<InspectIO> = {}): InspectIO {
  return {
    ps: async () => TABLE,
    listening: async () => '',
    established: async () => '',
    launchdPids: async () => 'PID\tStatus\tLabel\n',
    cwds: async () => '',
    git: async () => '# branch.head main\n',
    tail: async () => '',
    now: () => NOW,
    ...over,
  };
}

const target = {
  provider: 'claude' as const,
  pid: 100,
  cwd: '/u/kho',
  file: '/t.jsonl',
  otherCwds: [] as string[],
};

const KB = 1024;

describe('processKind', () => {
  it('names each kind from the command line', () => {
    expect(processKind(ENGINE)).toBe('engine');
    expect(processKind('npm exec @supabase/mcp-server-supabase@latest')).toBe('supabase');
    expect(processKind('node /x/bin/chrome-devtools-mcp')).toBe('chromeDevtools');
    expect(processKind('node /x/gitnexus/dist/cli.js mcp')).toBe('gitnexus');
    expect(processKind('node /x/@larksuite/lark-mcp/bin/lark-mcp')).toBe('mcpOther');
    expect(processKind('node /u/node_modules/.bin/playwright test')).toBe('playwright');
    expect(processKind('/x/ms-playwright/chromium-1200/chrome-headless-shell')).toBe('playwright');
    expect(processKind('node /u/node_modules/.bin/next dev')).toBe('devServer');
    expect(processKind('next-server (v15.1.0)')).toBe('devServer');
    expect(processKind('node /u/node_modules/.bin/vite --port 5173')).toBe('devServer');
    expect(processKind('node /u/scripts/sync.mjs')).toBe('node');
    expect(processKind('npm run dev')).toBe('node');
    expect(processKind('/bin/zsh -c ls')).toBe('other');
  });
});

describe('inspectSession: RAM by kind', () => {
  it('splits the session tree into engine, each MCP server, Playwright, dev server and node', async () => {
    const r = await inspectSession(target, io());
    const by = Object.fromEntries(r.breakdown.map((b) => [b.kind, b]));
    expect(by.engine).toEqual({ kind: 'engine', bytes: 250_000 * KB, count: 1 });
    expect(by.supabase).toEqual({ kind: 'supabase', bytes: 180_000 * KB, count: 2 });
    // Chrome started by chrome-devtools-mcp counts as that MCP server
    expect(by.chromeDevtools).toEqual({ kind: 'chromeDevtools', bytes: 320_000 * KB, count: 3 });
    expect(by.gitnexus).toEqual({ kind: 'gitnexus', bytes: 90_000 * KB, count: 1 });
    expect(by.mcpOther).toEqual({ kind: 'mcpOther', bytes: 55_000 * KB, count: 1 });
    // the shell running the test and the browser it opened go with Playwright
    expect(by.playwright).toEqual({ kind: 'playwright', bytes: 383_000 * KB, count: 3 });
    // `npm run dev` goes with the dev server it started
    expect(by.devServer).toEqual({ kind: 'devServer', bytes: 552_000 * KB, count: 3 });
    expect(by.node).toEqual({ kind: 'node', bytes: 40_000 * KB, count: 1 });
    // the wrapper above the engine is not the session's: no double count
    const total = r.breakdown.reduce((s, b) => s + b.bytes, 0);
    expect(total).toBe(1_870_000 * KB);
  });

  it('is largest first', async () => {
    const r = await inspectSession(target, io());
    const sizes = r.breakdown.map((b) => b.bytes);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it('lists every child with pid, kind, RAM and run time; MCP rows apart', async () => {
    const r = await inspectSession(target, io());
    expect(r.processes.map((p) => p.pid)).toEqual([150, 151, 152, 160, 161, 162, 180]);
    expect(r.processes.find((p) => p.pid === 152)).toMatchObject({
      kind: 'playwright',
      rss: 300_000 * KB,
      elapsedMs: 6.5 * 3_600_000,
    });
    expect(r.mcpProcesses.map((p) => p.pid)).toEqual([110, 111, 120, 121, 122, 130, 140]);
    expect(r.mcpCount).toBe(4);
  });

  it('marks a run that is far too long; MCP servers and young dev servers are not', async () => {
    const r = await inspectSession(target, io());
    const long = r.processes.filter((p) => p.longRunning).map((p) => p.pid);
    expect(long).toEqual([150, 151, 152, 180]);
    expect(r.mcpProcesses.some((p) => p.longRunning)).toBe(false);
  });

  it('a dev server is marked only after a day', async () => {
    const r = await inspectSession(target, io({ now: () => NOW + 24 * 3_600_000 }));
    expect(r.processes.find((p) => p.pid === 162)?.longRunning).toBe(true);
  });
});

function stopIO(over: Partial<StopIO> = {}): StopIO & { sent: number[] } {
  const sent: number[] = [];
  return {
    sent,
    ps: async () => TABLE,
    launchdPids: async () => 'PID\tStatus\tLabel\n',
    signal: (pid) => {
      sent.push(pid);
    },
    ...over,
  };
}

describe('stopSessionProcess', () => {
  it('sends SIGTERM to a child that is still the one anh saw', async () => {
    const s = stopIO();
    expect(await stopSessionProcess(100, { pid: 152, start: RUN_AT }, s)).toBe('stopped');
    expect(s.sent).toEqual([152]);
  });

  it('a gone or reused pid is not touched', async () => {
    const s = stopIO();
    expect(await stopSessionProcess(100, { pid: 152, start: SESSION }, s)).toBe('gone');
    expect(await stopSessionProcess(100, { pid: 999, start: RUN_AT }, s)).toBe('gone');
    expect(s.sent).toEqual([]);
  });

  it('refuses MCP servers and what they started, the engine, and processes outside the session', async () => {
    const s = stopIO();
    for (const t of [
      { pid: 111, start: MCP_AT },
      { pid: 122, start: MCP_AT },
      { pid: 100, start: SESSION },
      { pid: 90, start: SESSION },
    ]) {
      expect(await stopSessionProcess(100, t, s)).toBe('refused');
    }
    // an engine below another one, though its first word is "Application"
    expect(await stopSessionProcess(90, { pid: 100, start: SESSION }, s)).toBe('refused');
    expect(s.sent).toEqual([]);
  });

  it('refuses a process launchd runs', async () => {
    const s = stopIO({ launchdPids: async () => 'PID\tStatus\tLabel\n160\t0\tcom.x.dev\n' });
    expect(await stopSessionProcess(100, { pid: 162, start: RUN_AT }, s)).toBe('refused');
    expect(s.sent).toEqual([]);
  });

  it('a failed signal is reported, not thrown', async () => {
    const s = stopIO({
      signal: () => {
        throw new Error('EPERM');
      },
    });
    expect(await stopSessionProcess(100, { pid: 152, start: RUN_AT }, s)).toBe('failed');
  });
});
