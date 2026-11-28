/**
 * mptl fork: the wording of the machine RAM panel and of the token figures on
 * the session card menu, and the one vi-VN number formatter behind both.
 * Pure, so testable without React.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import {
  formatCount,
  formatPercent,
  formatRate,
  formatTokens,
  machineRamView,
  tokenLines,
  UNKNOWN,
} from '../src/office/usageFigures.js';

const MB = 1024 ** 2;
const GB = 1024 ** 3;

describe('number formatter (vi-VN)', () => {
  it('groups thousands with dots and decimals with a comma', () => {
    expect(formatCount(1234567)).toBe('1.234.567');
    expect(formatPercent(0.9843)).toBe('98,4%');
    expect(formatRate(83.6)).toBe('84 token/giây');
  });

  it('writes large token counts in words anh reads at a glance', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(9_999)).toBe('9.999');
    expect(formatTokens(12_345)).toBe('12,3 nghìn');
    expect(formatTokens(4_459_618)).toBe('4,5 triệu');
    expect(formatTokens(1_240_993_222)).toBe('1,2 tỷ');
  });
});

describe('tokenLines', () => {
  it('shows every figure the transcript recorded', () => {
    const lines = tokenLines({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      inputTokens: 1_200,
      cacheReadTokens: 7_108_820,
      cacheWriteTokens: 150_000,
      outputTokens: 36_449,
      turns: 38,
      compactions: 2,
      cacheHitRate: 0.976,
      tokensPerSecond: 49.6,
      history: 'complete',
    });
    expect(lines.map((l) => [l.label, l.value])).toEqual([
      ['Đầu vào', '1.200'],
      ['Đọc cache', '7,1 triệu'],
      ['Ghi cache', '150 nghìn'],
      ['Đầu ra', '36,4 nghìn'],
      ['Trúng cache', '97,6%'],
      ['Tốc độ lượt mới nhất', '50 token/giây'],
      ['Số lần nén context', '2'],
    ]);
    expect(lines[0].title).toBe('1.200 token');
  });

  it('says "chưa rõ" for what the transcript does not record', () => {
    const lines = tokenLines({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      turns: 0,
      compactions: 0,
      history: 'complete',
    });
    expect(lines.find((l) => l.label === 'Trúng cache')?.value).toBe(UNKNOWN);
    expect(lines.find((l) => l.label === 'Tốc độ lượt mới nhất')?.value).toBe(UNKNOWN);
    expect(UNKNOWN).toBe('chưa rõ');
  });

  it('a session whose transcript records no usage (Codex) is "chưa rõ" throughout, not zeros', () => {
    const lines = tokenLines({ type: 'agentTokenUsage', id: 2, ok: false });
    expect(lines.every((l) => l.value === UNKNOWN)).toBe(true);
  });

  it('while the history is still being read, totals and compactions are not final', () => {
    const lines = tokenLines({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      inputTokens: 5,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 5,
      turns: 1,
      compactions: 0,
      history: 'reading',
    });
    expect(lines.find((l) => l.label === 'Đầu ra')?.value).toBe('5 (đang đọc lịch sử…)');
    expect(lines.find((l) => l.label === 'Số lần nén context')?.value).toBe(UNKNOWN);
  });

  it('a history that could not be read says the totals start when watching began', () => {
    const lines = tokenLines({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      inputTokens: 5,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 5,
      turns: 1,
      compactions: 1,
      history: 'failed',
    });
    expect(lines.find((l) => l.label === 'Đầu ra')?.value).toBe('5 (từ lúc theo dõi)');
    expect(lines.find((l) => l.label === 'Số lần nén context')?.value).toBe('ít nhất 1');
  });

  it('before an answer arrives every figure is pending', () => {
    expect(tokenLines(undefined).every((l) => l.value === '…')).toBe(true);
  });
});

describe('machineRamView', () => {
  const v = machineRamView({
    type: 'machineRam',
    ok: true,
    totalBytes: 48 * GB,
    usedBytes: 44 * GB,
    freeBytes: 350 * MB,
    sessionsBytes: 12 * GB,
    sessionCount: 9,
    breakdown: [
      { kind: 'engine', bytes: 8 * GB, count: 9 },
      { kind: 'supabase', bytes: 4 * GB, count: 18 },
    ],
    top: [
      { name: 'Kho', bytes: 3 * GB, agentId: 1 },
      { name: 'Lớn', bytes: 600 * MB },
    ],
    measuredAt: 0,
  });

  it('sets the sessions against the whole Mac', () => {
    expect(v?.sessionsText).toBe('12,0 GB');
    expect(v?.sessionsShare).toBe('25%');
    expect(v?.machineText).toBe('Máy 48,0 GB · đang dùng 44,0 GB · còn 4,0 GB');
    expect(v?.freeText).toBe('Trống hẳn 350 MB (macOS giữ phần còn lại làm cache)');
    expect(v?.countText).toBe('9 phiên Claude');
  });

  it('splits by kind and names the heaviest sessions with their share of all sessions', () => {
    expect(v?.kinds.map((k) => [k.label, k.ramText, k.pct])).toEqual([
      ['Claude (engine)', '8,0 GB', 67],
      ['Supabase MCP', '4,0 GB', 33],
    ]);
    expect(v?.top.map((t) => [t.name, t.ramText, t.pct, t.agentId])).toEqual([
      ['Kho', '3,0 GB', 25, 1],
      ['Lớn', '600 MB', 5, undefined],
    ]);
  });

  it('without vm_stat the machine line says what is not known', () => {
    const w = machineRamView({
      type: 'machineRam',
      ok: true,
      totalBytes: 48 * GB,
      sessionsBytes: 0,
      sessionCount: 0,
      breakdown: [],
      top: [],
      measuredAt: 0,
    });
    expect(w?.machineText).toBe(`Máy 48,0 GB · đang dùng ${UNKNOWN}`);
    expect(w?.freeText).toBeNull();
    expect(w?.countText).toBe('Chưa có phiên Claude nào chạy');
  });

  it('nothing to show before the server has a snapshot', () => {
    expect(machineRamView({ type: 'machineRam', ok: false })).toBeNull();
    expect(machineRamView(undefined)).toBeNull();
  });

  it('the button carries the figure itself: sessions, then the share of the Mac in use (Q1, Q4)', () => {
    expect(v?.buttonText).toBe('RAM 12,0 GB · máy 92%');
    const w = machineRamView({
      type: 'machineRam',
      ok: true,
      totalBytes: 48 * GB,
      sessionsBytes: GB,
    });
    expect(w?.buttonText).toBe('RAM 1,0 GB');
  });
});

describe('machineRamView with Codex and memory pressure (Q3, Q5, Q6)', () => {
  const base = {
    type: 'machineRam' as const,
    ok: true,
    totalBytes: 48 * GB,
    usedBytes: 43 * GB,
    sessionsBytes: 13 * GB,
    sessionCount: 2,
    codexBytes: GB,
    codexProcessCount: 5,
    breakdown: [
      { kind: 'engine' as const, bytes: 8 * GB, count: 2 },
      { kind: 'codexApp' as const, bytes: GB, count: 4 },
    ],
    top: [
      { name: 'Kho', bytes: 6 * GB, agentId: 1 },
      { name: 'Codex', bytes: GB, provider: 'codex' as const },
    ],
  };

  it('counts Codex beside the Claude sessions and labels its own processes', () => {
    const v = machineRamView(base);
    expect(v?.countText).toBe('2 phiên Claude + Codex');
    expect(v?.kinds.map((k) => k.label)).toEqual(['Claude (engine)', 'Codex (app)']);
    expect(v?.top.map((t) => t.name)).toEqual(['Kho', 'Codex']);
    expect(machineRamView({ ...base, sessionCount: 0 })?.countText).toBe(
      'Chưa có phiên Claude nào chạy · có Codex',
    );
  });

  it("colours by the kernel's memory pressure, not by how full RAM looks", () => {
    const at = (pressure?: 'normal' | 'warn' | 'critical') => machineRamView({ ...base, pressure });
    expect(at('normal')?.level).toBe('normal');
    expect(at('normal')?.pressureText).toBe('Áp lực bộ nhớ: bình thường');
    expect(at('warn')?.pressureText).toBe('Áp lực bộ nhớ: cao');
    expect(at('critical')?.level).toBe('critical');
    expect(at('critical')?.pressureText).toBe('Áp lực bộ nhớ: rất cao');
    expect(at(undefined)?.level).toBe('unknown');
    expect(at(undefined)?.pressureText).toBe(`Áp lực bộ nhớ: ${UNKNOWN}`);
  });

  it('says how much swap is in use when the machine reports it', () => {
    expect(machineRamView({ ...base, swapUsedBytes: 4.4 * GB })?.swapText).toBe(
      'Swap đang dùng 4,4 GB',
    );
    expect(machineRamView(base)?.swapText).toBeNull();
  });
});

describe('tokenLines speed scope (Q7)', () => {
  it("a Codex speed is the whole turn's average and says so", () => {
    const lines = tokenLines({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      tokensPerSecond: 34,
      speedScope: 'turn',
      history: 'complete',
    });
    expect(lines.find((l) => l.label === 'Tốc độ lượt mới nhất')?.value).toBe(
      '34 token/giây (cả lượt)',
    );
  });
});
