import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  claudeQuotaFromUsage,
  fetchClaudeUsage,
  makeCodexQuotaReader,
  readClaudeAccessToken,
} from '../src/quota.js';

/** mptl fork (Q31): Claude limits asked from Anthropic with Claude Code's login. */

// Shape measured 01/12 on the Surface (values from that answer).
const USAGE = {
  five_hour: {
    utilization: 27,
    resets_at: '2026-11-30T21:30:00.269042+00:00',
    limit_dollars: null,
    used_dollars: null,
  },
  seven_day: { utilization: 61, resets_at: '2026-12-04T05:00:00.269072+00:00' },
  seven_day_opus: null,
};
const NOW = Date.parse('2026-11-30T18:05:00Z');

describe('claudeQuotaFromUsage', () => {
  it('reads both windows as percent + reset time, marked live', () => {
    expect(claudeQuotaFromUsage(USAGE, NOW)).toEqual({
      fiveHour: { usedPercent: 27, resetsAt: Date.parse('2026-11-30T21:30:00.269Z') },
      sevenDay: { usedPercent: 61, resetsAt: Date.parse('2026-12-04T05:00:00.269Z') },
      updatedAt: NOW,
      source: 'live',
    });
  });

  it('keeps one window when the other is missing or malformed', () => {
    const q = claudeQuotaFromUsage(
      { five_hour: { utilization: 5, resets_at: 'not a date' }, seven_day: USAGE.seven_day },
      NOW,
    );
    expect(q?.fiveHour).toBeUndefined();
    expect(q?.sevenDay?.usedPercent).toBe(61);
  });

  it('gives null for an error answer or junk', () => {
    expect(claudeQuotaFromUsage({ type: 'error', error: {} }, NOW)).toBeNull();
    expect(claudeQuotaFromUsage(null, NOW)).toBeNull();
    expect(claudeQuotaFromUsage('x', NOW)).toBeNull();
  });
});

describe('readClaudeAccessToken', () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-claude-usage-'));
    file = path.join(dir, '.credentials.json');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('returns the login access token while it has not expired', async () => {
    fs.writeFileSync(
      file,
      JSON.stringify({
        mcpOAuth: {},
        claudeAiOauth: { accessToken: 'tok-1', expiresAt: NOW + 60_000 },
      }),
    );
    expect(await readClaudeAccessToken(file, NOW)).toBe('tok-1');
  });

  it('returns null for an expired token: it is never refreshed here', async () => {
    fs.writeFileSync(
      file,
      JSON.stringify({ claudeAiOauth: { accessToken: 'tok-1', expiresAt: NOW - 1 } }),
    );
    expect(await readClaudeAccessToken(file, NOW)).toBeNull();
  });

  it('returns null without a Claude login (only MCP tokens, as before /login), or no file', async () => {
    fs.writeFileSync(file, JSON.stringify({ mcpOAuth: { x: {} } }));
    expect(await readClaudeAccessToken(file, NOW)).toBeNull();
    expect(await readClaudeAccessToken(path.join(dir, 'missing.json'), NOW)).toBeNull();
  });
});

describe('fetchClaudeUsage', () => {
  it('asks the usage endpoint with the token and the OAuth beta header, nothing else', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(USAGE), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await fetchClaudeUsage(async () => 'tok-1', fake)).toEqual(USAGE);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.anthropic.com/api/oauth/usage');
    expect(calls[0].init.method ?? 'GET').toBe('GET');
    expect(calls[0].init.headers).toEqual({
      Authorization: 'Bearer tok-1',
      'anthropic-beta': 'oauth-2025-04-20',
    });
  });

  it('makes no request without a token', async () => {
    let called = false;
    const fake = (async () => {
      called = true;
      return new Response('{}');
    }) as unknown as typeof fetch;
    expect(await fetchClaudeUsage(async () => null, fake)).toBeNull();
    expect(called).toBe(false);
  });

  it('throws on a refused answer, so the last good reading is kept', async () => {
    const fake = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    await expect(fetchClaudeUsage(async () => 'tok-1', fake)).rejects.toThrow('401');
  });
});

describe('Claude reader (makeCodexQuotaReader with the Claude parser)', () => {
  it('asks at most every 5 minutes and prefers the newer of live and the status line file', async () => {
    let now = NOW;
    let asks = 0;
    const read = makeCodexQuotaReader({
      fetchLive: async () => {
        asks++;
        return USAGE;
      },
      readLog: async () => ({
        fiveHour: { usedPercent: 1, resetsAt: NOW + 1 },
        updatedAt: NOW - 1,
      }),
      parse: claudeQuotaFromUsage,
      tagLog: false,
      now: () => now,
    });
    expect((await read())?.fiveHour?.usedPercent).toBe(27);
    now += 60_000;
    await read();
    expect(asks).toBe(1);
    now += 5 * 60_000;
    await read();
    expect(asks).toBe(2);
  });

  it('shows the status line file, untagged, when nothing live came back', async () => {
    const file = { fiveHour: { usedPercent: 9, resetsAt: NOW + 1 }, updatedAt: NOW };
    const read = makeCodexQuotaReader({
      fetchLive: async () => null,
      readLog: async () => file,
      parse: claudeQuotaFromUsage,
      tagLog: false,
      now: () => NOW,
    });
    expect(await read()).toEqual(file);
  });
});
