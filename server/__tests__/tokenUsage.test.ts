import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  foldTokenRecord,
  newTokenTally,
  readTokenHistory,
  tokenTallyFor,
  tokenUsageSummary,
} from '../src/tokenUsage.js';
import type { AgentState } from '../src/types.js';

/** Shaped like Claude Code's records (measured 28/11 on 40 real transcripts, counts only). */
function assistant(
  id: string,
  at: string,
  u: { input?: number; read?: number; write?: number; output?: number } = {},
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: 'assistant',
    isSidechain: false,
    timestamp: at,
    message: {
      id,
      model: 'claude-opus-5',
      usage: {
        input_tokens: u.input ?? 0,
        cache_read_input_tokens: u.read ?? 0,
        cache_creation_input_tokens: u.write ?? 0,
        output_tokens: u.output ?? 0,
        service_tier: 'standard',
      },
    },
    ...extra,
  };
}

function user(at: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'user', isSidechain: false, timestamp: at, message: { content: 'x' }, ...extra };
}

const compact = {
  type: 'system',
  subtype: 'compact_boundary',
  compactMetadata: { trigger: 'auto' },
};

describe('foldTokenRecord', () => {
  it('sums the four counters once per message, however many records repeat its usage', () => {
    const t = newTokenTally();
    // One message is written as one record per content block, all with the same usage.
    const rec = assistant('m1', '2026-11-28T10:00:05.000Z', {
      input: 3,
      read: 90_000,
      write: 2_000,
      output: 400,
    });
    foldTokenRecord(t, rec, 'live');
    foldTokenRecord(t, rec, 'live');
    foldTokenRecord(
      t,
      assistant('m2', '2026-11-28T10:00:09.000Z', { input: 1, read: 92_000, output: 100 }),
      'live',
    );
    const s = tokenUsageSummary(t);
    expect(s.inputTokens).toBe(4);
    expect(s.cacheReadTokens).toBe(182_000);
    expect(s.cacheWriteTokens).toBe(2_000);
    expect(s.outputTokens).toBe(500);
    expect(s.turns).toBe(2);
  });

  it('cache-hit rate is cache read over every prompt token', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:05.000Z', { input: 10, read: 80, write: 10 }),
      'live',
    );
    expect(tokenUsageSummary(t).cacheHitRate).toBeCloseTo(0.8);
  });

  it('leaves the rate and speed unknown before any turn', () => {
    const s = tokenUsageSummary(newTokenTally());
    expect(s.turns).toBe(0);
    expect(s.cacheHitRate).toBeUndefined();
    expect(s.tokensPerSecond).toBeUndefined();
  });

  it('ignores all-zero usage (API errors, interrupts)', () => {
    const t = newTokenTally();
    foldTokenRecord(t, assistant('err', '2026-11-28T10:00:05.000Z'), 'live');
    expect(tokenUsageSummary(t).turns).toBe(0);
  });

  it('speed of the newest message: its output over the time since the record that asked for it', () => {
    const t = newTokenTally();
    foldTokenRecord(t, user('2026-11-28T10:00:00.000Z'), 'live');
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:02.000Z', { read: 10, output: 400 }),
      'live',
    );
    // Same message, its last block written at 4 s: 400 tokens in 4 s.
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:04.000Z', { read: 10, output: 400 }),
      'live',
    );
    expect(tokenUsageSummary(t).tokensPerSecond).toBeCloseTo(100);
  });

  it('has no speed when nothing before the message says when it was asked for', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:02.000Z', { read: 10, output: 400 }),
      'live',
    );
    expect(tokenUsageSummary(t).tokensPerSecond).toBeUndefined();
  });

  it('counts compactions', () => {
    const t = newTokenTally();
    foldTokenRecord(t, compact, 'live');
    foldTokenRecord(t, compact, 'live');
    expect(tokenUsageSummary(t).compactions).toBe(2);
  });

  it("a lead's sidechain records are its sub-agents' turns and are not counted", () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:02.000Z', { read: 10, output: 5 }),
      'live',
    );
    foldTokenRecord(
      t,
      assistant(
        's1',
        '2026-11-28T10:00:03.000Z',
        { read: 999, output: 999 },
        { isSidechain: true },
      ),
      'live',
    );
    expect(tokenUsageSummary(t).outputTokens).toBe(5);
  });

  it("a teammate's own transcript is sidechain top to bottom and is counted", () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      assistant('s1', '2026-11-28T10:00:03.000Z', { read: 10, output: 7 }, { isSidechain: true }),
      'live',
    );
    expect(tokenUsageSummary(t).outputTokens).toBe(7);
  });

  it('a message read by both the history scan and the live stream is counted once, in either order', () => {
    const rec = assistant('m1', '2026-11-28T10:00:02.000Z', { read: 10, output: 5 });
    const a = newTokenTally();
    foldTokenRecord(a, rec, 'history');
    foldTokenRecord(a, rec, 'live');
    const b = newTokenTally();
    foldTokenRecord(b, rec, 'live');
    foldTokenRecord(b, rec, 'history');
    expect(tokenUsageSummary(a).outputTokens).toBe(5);
    expect(tokenUsageSummary(b).outputTokens).toBe(5);
  });

  it('a live speed wins over one the history scan finds later', () => {
    const t = newTokenTally();
    foldTokenRecord(t, user('2026-11-28T10:10:00.000Z'), 'live');
    foldTokenRecord(
      t,
      assistant('new', '2026-11-28T10:10:02.000Z', { read: 1, output: 100 }),
      'live',
    );
    foldTokenRecord(t, user('2026-11-28T10:00:00.000Z'), 'history');
    foldTokenRecord(
      t,
      assistant('old', '2026-11-28T10:00:10.000Z', { read: 1, output: 100 }),
      'history',
    );
    expect(tokenUsageSummary(t).tokensPerSecond).toBeCloseTo(50);
  });
});

describe('readTokenHistory', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-tokens-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads the transcript up to where live reading starts and marks the history complete', async () => {
    const file = path.join(dir, 's.jsonl');
    const before = [
      user('2026-11-28T10:00:00.000Z'),
      assistant('m1', '2026-11-28T10:00:04.000Z', { read: 100, output: 40 }),
      compact,
      { type: 'attachment', big: 'y'.repeat(1000) },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n');
    const after = JSON.stringify(
      assistant('m2', '2026-11-28T10:01:00.000Z', { read: 100, output: 999 }),
    );
    fs.writeFileSync(file, `${before}\n${after}\n`);
    const t = newTokenTally();
    expect(tokenUsageSummary(t).history).toBe('reading');
    await readTokenHistory(file, Buffer.byteLength(`${before}\n`), t);
    const s = tokenUsageSummary(t);
    expect(s.history).toBe('complete');
    expect(s.outputTokens).toBe(40);
    expect(s.compactions).toBe(1);
    expect(s.tokensPerSecond).toBeCloseTo(10);
  });

  it('an unreadable transcript leaves the totals counted from when watching began', async () => {
    const t = newTokenTally();
    await readTokenHistory(path.join(dir, 'missing.jsonl'), 100, t);
    expect(tokenUsageSummary(t).history).toBe('failed');
  });

  it('nothing before the start offset: complete at once', async () => {
    const t = newTokenTally();
    await readTokenHistory(path.join(dir, 'missing.jsonl'), 0, t);
    expect(tokenUsageSummary(t).history).toBe('complete');
  });
});

describe('tokenTallyFor', () => {
  it('starts over when the agent moves to a new transcript (/clear)', () => {
    const agent = { jsonlFile: '/a.jsonl' } as AgentState;
    const t = tokenTallyFor(agent);
    foldTokenRecord(t, compact, 'live');
    expect(tokenTallyFor(agent)).toBe(t);
    agent.jsonlFile = '/b.jsonl';
    expect(tokenUsageSummary(tokenTallyFor(agent)).compactions).toBe(0);
  });
});

/** Shaped like Codex rollout records (measured 28/11 on 15 real rollouts, counts only). */
function codexCount(
  at: string,
  total: { input: number; cached: number; write?: number; output: number },
): Record<string, unknown> {
  const usage = {
    input_tokens: total.input,
    cached_input_tokens: total.cached,
    cache_write_input_tokens: total.write ?? 0,
    output_tokens: total.output,
    reasoning_output_tokens: 0,
    total_tokens: total.input + total.output,
  };
  return {
    timestamp: at,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: { total_token_usage: usage, last_token_usage: usage, model_context_window: 258400 },
    },
  };
}
const codexStart = (at: string) => ({
  timestamp: at,
  type: 'event_msg',
  payload: { type: 'task_started', turn_id: 't' },
});
const codexDone = (at: string, durationMs: number) => ({
  timestamp: at,
  type: 'event_msg',
  payload: { type: 'task_complete', turn_id: 't', duration_ms: durationMs },
});
const codexCompacted = { timestamp: '2026-11-28T10:00:00.000Z', type: 'compacted', payload: {} };

describe('Codex rollouts', () => {
  it('totals are the newest cumulative count; cached input is part of input there', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:01.000Z', { input: 100, cached: 60, output: 10 }),
      'live',
    );
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:02.000Z', { input: 300, cached: 240, write: 5, output: 30 }),
      'live',
    );
    const s = tokenUsageSummary(t);
    expect(s.format).toBe('codex');
    expect(s.inputTokens).toBe(60);
    expect(s.cacheReadTokens).toBe(240);
    expect(s.cacheWriteTokens).toBe(5);
    expect(s.outputTokens).toBe(30);
    expect(s.cacheHitRate).toBeCloseTo(0.8);
  });

  it('a count the history scan reads after the stream never replaces the newer one', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:05:00.000Z', { input: 900, cached: 0, output: 90 }),
      'live',
    );
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:00.000Z', { input: 100, cached: 0, output: 10 }),
      'history',
    );
    expect(tokenUsageSummary(t).outputTokens).toBe(90);
  });

  it('counts compactions', () => {
    const t = newTokenTally();
    foldTokenRecord(t, codexCompacted, 'live');
    expect(tokenUsageSummary(t).compactions).toBe(1);
  });

  it('speed is the average of the newest whole turn: its output over its duration', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:00.000Z', { input: 10, cached: 0, output: 100 }),
      'live',
    );
    foldTokenRecord(t, codexStart('2026-11-28T10:00:01.000Z'), 'live');
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:03.000Z', { input: 20, cached: 0, output: 300 }),
      'live',
    );
    foldTokenRecord(t, codexDone('2026-11-28T10:00:05.000Z', 4_000), 'live');
    const s = tokenUsageSummary(t);
    expect(s.tokensPerSecond).toBeCloseTo(50);
    expect(s.speedScope).toBe('turn');
  });

  it('a turn whose start was not seen has no speed', () => {
    const t = newTokenTally();
    foldTokenRecord(
      t,
      codexCount('2026-11-28T10:00:03.000Z', { input: 20, cached: 0, output: 300 }),
      'live',
    );
    foldTokenRecord(t, codexDone('2026-11-28T10:00:05.000Z', 4_000), 'live');
    expect(tokenUsageSummary(t).tokensPerSecond).toBeUndefined();
  });

  it('Claude transcripts say their speed is per message', () => {
    const t = newTokenTally();
    foldTokenRecord(t, user('2026-11-28T10:00:00.000Z'), 'live');
    foldTokenRecord(
      t,
      assistant('m1', '2026-11-28T10:00:02.000Z', { read: 1, output: 20 }),
      'live',
    );
    expect(tokenUsageSummary(t).speedScope).toBe('message');
    expect(tokenUsageSummary(t).format).toBe('claude');
  });

  it('the history scan reads Codex records too', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-codex-'));
    try {
      const file = path.join(dir, 'rollout.jsonl');
      const body =
        [
          codexStart('2026-11-28T10:00:00.000Z'),
          codexCount('2026-11-28T10:00:01.000Z', { input: 50, cached: 25, output: 40 }),
          codexDone('2026-11-28T10:00:02.000Z', 2_000),
          codexCompacted,
        ]
          .map((r) => JSON.stringify(r))
          .join('\n') + '\n';
      fs.writeFileSync(file, body);
      const t = newTokenTally();
      await readTokenHistory(file, Buffer.byteLength(body), t);
      const s = tokenUsageSummary(t);
      expect(s.outputTokens).toBe(40);
      expect(s.compactions).toBe(1);
      expect(s.tokensPerSecond).toBeCloseTo(20);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
