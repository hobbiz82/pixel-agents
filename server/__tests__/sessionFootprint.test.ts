import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  bashFootprint,
  defaultFootprintIO,
  FootprintCollector,
  type FootprintIO,
  footprintReply,
  prUrlFrom,
  scanSessionFootprint,
} from '../src/sessionFootprint.js';

const HOME = '/Users/x';

function rec(fields: Record<string, unknown>): string {
  return JSON.stringify({ cwd: '/r/app', gitBranch: 'main', ...fields });
}
function toolUse(id: string, name: string, input: Record<string, unknown>, extra = {}): string {
  return rec({
    type: 'assistant',
    timestamp: '2026-11-20T02:00:00.000Z',
    message: { content: [{ type: 'tool_use', id, name, input }] },
    ...extra,
  });
}
function toolResult(id: string, content: string, isError = false, extra = {}): string {
  return rec({
    type: 'user',
    timestamp: '2026-11-20T02:00:01.000Z',
    message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] },
    ...extra,
  });
}

describe('bashFootprint', () => {
  it('reads worktree adds with -b before or after the path, relative to the folder', () => {
    const a = bashFootprint('git worktree add -b feat/x ../app-x', '/r/app', HOME);
    expect(a.worktrees).toEqual(['/r/app-x']);
    expect(a.branches).toEqual([{ name: 'feat/x', dir: '/r/app' }]);
    const b = bashFootprint(
      'git worktree add .claude/worktrees/w1 -b w1 origin/main',
      '/r/app',
      HOME,
    );
    expect(b.worktrees).toEqual(['/r/app/.claude/worktrees/w1']);
    expect(b.branches.map((x) => x.name)).toEqual(['w1']);
  });

  it('follows git -C, a leading cd, quotes and ~; a $VAR path is unknown (null)', () => {
    expect(bashFootprint('git -C /r/other worktree add wt', '/r/app', HOME).worktrees).toEqual([
      '/r/other/wt',
    ]);
    expect(bashFootprint('cd /r/b && git worktree add ../c', '/r/app', HOME).worktrees).toEqual([
      '/r/c',
    ]);
    expect(bashFootprint('git worktree add "/r/w t"', '/r/app', HOME).worktrees).toEqual([
      '/r/w t',
    ]);
    expect(bashFootprint('git worktree add ~/w', '/r/app', HOME).worktrees).toEqual(['/Users/x/w']);
    expect(bashFootprint('git worktree add "$HOME/w"', '/r/app', HOME).worktrees).toEqual([null]);
  });

  it('reads branch creation by switch -c / checkout -b, keeps only safe names', () => {
    const made = bashFootprint(
      'cd /r/x && git switch -c fix/a && git -C /r/y checkout -b b2',
      '/r',
      HOME,
    );
    expect(made.branches).toEqual([
      { name: 'fix/a', dir: '/r/x' },
      { name: 'b2', dir: '/r/y' },
    ]);
    expect(bashFootprint('git checkout -b "$NAME"', '/r', HOME).branches).toEqual([]);
  });

  it('counts commits, pushes and PR creations, not words inside a heredoc or -m message', () => {
    const cmd = [
      'git add -A && git commit -m "docs: say git push later" && git push origin feat',
      "git commit -F - <<'EOF'",
      'fix: git push and gh pr create are words here',
      'EOF',
      'gh pr create --title t --body b',
    ].join('\n');
    const f = bashFootprint(cmd, '/r', HOME);
    expect(f.commits).toBe(2);
    expect(f.pushes).toBe(1);
    expect(f.prCreates).toBe(1);
  });
});

describe('prUrlFrom', () => {
  it('finds the PR link in a result, or nothing', () => {
    expect(prUrlFrom('Creating…\nhttps://github.com/o/r/pull/12\n')).toBe(
      'https://github.com/o/r/pull/12',
    );
    expect(prUrlFrom('no link')).toBeUndefined();
  });
});

describe('FootprintCollector', () => {
  it('collects life span, folders, branches and what the session made', () => {
    const c = new FootprintCollector(HOME);
    const lines = [
      rec({ type: 'user', timestamp: '2026-11-20T01:00:00.000Z' }),
      toolUse('t1', 'Bash', { command: 'git worktree add -b feat/x ../app-x' }),
      toolResult('t1', 'Preparing worktree'),
      toolUse('t2', 'Bash', { command: 'git commit -m a && git push' }, { cwd: '/r/app-x' }),
      toolResult('t2', 'ok', false, { cwd: '/r/app-x', gitBranch: 'feat/x' }),
      toolUse('t3', 'Bash', { command: 'git commit -m b' }),
      toolResult('t3', 'nothing to commit', true),
      toolUse('t4', 'Bash', { command: 'gh pr create --fill' }),
      toolResult('t4', 'https://github.com/o/r/pull/7'),
      toolUse('t5', 'Bash', { command: 'gh pr create --fill' }),
      toolUse('w1', 'Write', { file_path: '/r/app/a.md', content: 'x' }),
      toolResult('w1', 'File created'),
      toolUse('w2', 'Write', { file_path: '/r/app/a.md', content: 'y' }),
      toolResult('w2', 'File updated'),
      toolUse('e1', 'Edit', { file_path: '/r/app/b.ts' }),
      toolResult('e1', 'ok'),
      toolUse('e2', 'Edit', { file_path: '/r/app/b.ts' }),
      toolResult('e2', 'ok'),
      toolUse('e3', 'Edit', { file_path: '/r/app/c.ts' }),
      toolResult('e3', 'String not found', true),
      rec({
        type: 'system',
        timestamp: '2026-11-20T05:30:00.000Z',
        cwd: '/r/app/.claude/worktrees/w9/sub',
        gitBranch: 'HEAD',
      }),
      'not json {',
    ];
    for (const l of lines) c.line(l);
    const r = c.result();
    expect(r.firstAt).toBe('2026-11-20T01:00:00.000Z');
    expect(r.lastAt).toBe('2026-11-20T05:30:00.000Z');
    expect(r.folders.map((f) => f.path)).toEqual([
      '/r/app',
      '/r/app-x',
      '/r/app/.claude/worktrees/w9/sub',
    ]);
    // gitBranch HEAD (detached) is not a branch
    expect(r.branches.map((b) => [b.name, b.made])).toEqual([
      ['main', false],
      ['feat/x', true],
    ]);
    expect(r.worktrees.map((w) => w.path)).toEqual(['/r/app-x', '/r/app/.claude/worktrees/w9']);
    expect(r.commits).toEqual({ ok: 1, failed: 1, unknown: 0 });
    expect(r.pushes).toEqual({ ok: 1, failed: 0, unknown: 0 });
    // the second PR never got a result: its link is unknown
    expect(r.prs).toEqual([{ url: 'https://github.com/o/r/pull/7' }, { url: null }]);
    expect(r.written.map((w) => w.path)).toEqual(['/r/app/a.md']);
    expect(r.edits).toBe(2);
    expect(r.editedFiles).toBe(1);
  });

  it('takes a PR link from toolUseResult.stdout when the content has none', () => {
    const c = new FootprintCollector(HOME);
    c.line(toolUse('p', 'Bash', { command: 'gh pr create --fill' }));
    c.line(
      toolResult('p', '', false, {
        toolUseResult: { stdout: 'https://github.com/o/r/pull/9', stderr: '' },
      }),
    );
    expect(c.result().prs).toEqual([{ url: 'https://github.com/o/r/pull/9' }]);
  });
});

describe('scanSessionFootprint', () => {
  function io(over: Partial<FootprintIO> = {}): FootprintIO {
    return {
      home: HOME,
      readLines: async (file) => ({
        lines: (file.endsWith('main.jsonl') ? MAIN : SUB)[Symbol.iterator](),
        truncated: false,
      }),
      subagentFiles: async () => ['/p/main/subagents/agent-1.jsonl'],
      tail: async () => '',
      stat: async (p) => (EXISTING[p] ?? null) as 'dir' | 'file' | null,
      git: async (cwd, args) => {
        if (args.includes('--git-common-dir')) {
          if (cwd.startsWith('/r/app')) return '/r/app/.git\n';
          throw new Error('not a git repository');
        }
        if (args[0] === 'for-each-ref') return 'main\nfeat/x\n';
        throw new Error('unexpected');
      },
      ...over,
    };
  }
  const MAIN = [
    rec({ type: 'user', timestamp: '2026-11-20T01:00:00.000Z' }),
    toolUse('t1', 'Bash', { command: 'git switch -c gone-branch' }),
    toolResult('t1', 'Switched'),
  ];
  const SUB = [
    toolUse('s1', 'Write', { file_path: '/r/app/sub.md' }, { isSidechain: true }),
    toolResult('s1', 'File created', false, { isSidechain: true }),
    rec({ type: 'assistant', timestamp: '2026-11-21T00:00:00.000Z', cwd: '/gone' }),
  ];
  const EXISTING: Record<string, string> = { '/r/app': 'dir', '/r/app/sub.md': 'file' };

  it('reads the transcript and its sub-agent transcripts, then checks what still exists', async () => {
    const r = await scanSessionFootprint('/p/main.jsonl', io());
    expect(r.transcript).toBe('/p/main.jsonl');
    expect(r.subagentFiles).toBe(1);
    expect(r.lastAt).toBe('2026-11-21T00:00:00.000Z');
    expect(r.written).toEqual([{ path: '/r/app/sub.md', exists: true }]);
    expect(r.folders).toEqual([
      { path: '/r/app', exists: true },
      { path: '/gone', exists: false },
    ]);
    expect(r.branches).toEqual([
      { name: 'main', made: false, exists: true },
      { name: 'gone-branch', made: true, exists: false },
    ]);
  });

  it('says unknown (null) when no repo of the session can be read', async () => {
    const r = await scanSessionFootprint(
      '/p/main.jsonl',
      io({
        git: async () => {
          throw new Error('Operation not permitted');
        },
      }),
    );
    expect(r.branches.every((b) => b.exists === null)).toBe(true);
  });

  it('a stat it is not allowed to make is unknown, not gone', async () => {
    const r = await scanSessionFootprint(
      '/p/main.jsonl',
      io({ stat: async () => 'unknown' as const }),
    );
    expect(r.folders.every((f) => f.exists === null)).toBe(true);
  });

  it('when the read was capped, the last time comes from the end of the file', async () => {
    const r = await scanSessionFootprint(
      '/p/main.jsonl',
      io({
        readLines: async () => ({ lines: MAIN[Symbol.iterator](), truncated: true }),
        subagentFiles: async () => [],
        tail: async () =>
          `cut line\n${rec({ type: 'assistant', timestamp: '2026-11-25T00:00:00.000Z' })}\n`,
      }),
    );
    expect(r.truncated).toBe(true);
    expect(r.lastAt).toBe('2026-11-25T00:00:00.000Z');
  });
});

describe('footprintReply + default IO on real files', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('streams a real transcript and its subagents folder', { timeout: 15_000 }, async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'fp-'));
    const file = path.join(dir, 'abc.jsonl');
    const written = path.join(dir, 'made.txt');
    writeFileSync(written, 'x');
    writeFileSync(
      file,
      [
        JSON.stringify({ type: 'user', timestamp: '2026-11-20T01:00:00.000Z', cwd: dir }),
        JSON.stringify({
          type: 'assistant',
          cwd: dir,
          message: {
            content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: written } }],
          },
        }),
        JSON.stringify({
          type: 'user',
          cwd: dir,
          message: { content: [{ type: 'tool_result', tool_use_id: 'w', content: 'ok' }] },
        }),
      ].join('\n') + '\n',
    );
    mkdirSync(path.join(dir, 'abc', 'subagents'), { recursive: true });
    writeFileSync(
      path.join(dir, 'abc', 'subagents', 'agent-1.jsonl'),
      JSON.stringify({ type: 'assistant', timestamp: '2026-11-22T00:00:00.000Z', cwd: dir }) + '\n',
    );
    const reply = await footprintReply(7, { provider: 'claude', file }, defaultFootprintIO());
    expect(reply).toMatchObject({
      type: 'sessionFootprint',
      id: 7,
      ok: true,
      transcript: file,
      firstAt: '2026-11-20T01:00:00.000Z',
      lastAt: '2026-11-22T00:00:00.000Z',
      subagentFiles: 1,
      written: [{ path: written, exists: true }],
      folders: [{ path: dir, exists: true }],
    });
  });

  it('a Codex session, or a transcript that moved, is not ok', async () => {
    expect(await footprintReply(1, { provider: 'codex', file: '/x' })).toEqual({
      type: 'sessionFootprint',
      id: 1,
      ok: false,
    });
    const gone = await footprintReply(2, {
      provider: 'claude',
      file: '/definitely/not/here.jsonl',
    });
    expect(gone).toEqual({ type: 'sessionFootprint', id: 2, ok: false, reason: 'no_transcript' });
  });

  it('caps the bytes it reads and says so', async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'fp-'));
    const file = path.join(dir, 'big.jsonl');
    const line = JSON.stringify({
      type: 'user',
      timestamp: '2026-11-20T01:00:00.000Z',
      pad: 'x'.repeat(100),
    });
    writeFileSync(file, `${line}\n`.repeat(50));
    const read = await defaultFootprintIO().readLines(file, 1000);
    let n = 0;
    for await (const l of read.lines) if (l) n++;
    expect(read.truncated).toBe(true);
    expect(n).toBeLessThan(50);
  });
});
