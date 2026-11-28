/**
 * mptl fork: the session RAM panel — RAM by kind, the child list, the stop
 * confirm and its result. Pure, so testable without React.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import { parseInspection } from '../src/office/sessionInspection.js';
import {
  breakdownLines,
  kindLabel,
  processLines,
  stopConfirmText,
  stopResultText,
} from '../src/office/sessionResources.js';

const MB = 1024 ** 2;
const HOUR = 3_600_000;

const msg = {
  type: 'sessionInspection',
  id: 7,
  ok: true,
  processes: [
    {
      pid: 151,
      start: 'S',
      name: 'node',
      ports: [],
      inbound: 0,
      orphan: false,
      suggest: true,
      rss: 80 * MB,
      kind: 'playwright',
      elapsedMs: 6.5 * HOUR,
      longRunning: true,
    },
    {
      pid: 162,
      start: 'S',
      name: 'next-server',
      ports: [3000],
      inbound: 1,
      orphan: false,
      suggest: false,
      note: 'Đang có kết nối',
      rss: 400 * MB,
      kind: 'devServer',
      elapsedMs: 2 * HOUR,
      longRunning: false,
    },
  ],
  mcpProcesses: [
    {
      pid: 111,
      start: 'S',
      name: 'node',
      ports: [],
      inbound: 0,
      orphan: false,
      suggest: false,
      rss: 120 * MB,
      kind: 'supabase',
      elapsedMs: 9 * HOUR,
      longRunning: false,
    },
  ],
  breakdown: [
    { kind: 'devServer', bytes: 400 * MB, count: 1 },
    { kind: 'engine', bytes: 250 * MB, count: 1 },
    { kind: 'supabase', bytes: 120 * MB, count: 1 },
    { kind: 'playwright', bytes: 80 * MB, count: 1 },
    { kind: 'bogus', bytes: 1, count: 1 },
  ],
  mcpCount: 1,
};

describe('parseInspection (RAM fields)', () => {
  it('reads RAM, kind, run time and the MCP list; unknown kinds become Khác', () => {
    const got = parseInspection(msg);
    expect(got?.processes[0]).toMatchObject({
      rss: 80 * MB,
      kind: 'playwright',
      longRunning: true,
    });
    expect(got?.mcpProcesses.map((p) => p.pid)).toEqual([111]);
    expect(got?.breakdown.map((b) => b.kind)).toEqual([
      'devServer',
      'engine',
      'supabase',
      'playwright',
      'other',
    ]);
  });

  it('an old server without the RAM fields still parses', () => {
    const got = parseInspection({ type: 'sessionInspection', id: 1, ok: true, processes: [] });
    expect(got?.breakdown).toEqual([]);
    expect(got?.mcpProcesses).toEqual([]);
  });
});

describe('breakdownLines', () => {
  it('one line per kind with RAM, process count and share of the total', () => {
    const lines = breakdownLines(parseInspection(msg)?.breakdown ?? []);
    expect(lines[0]).toEqual({
      kind: 'devServer',
      label: 'Dev server (next, vite)',
      ramText: '400 MB',
      count: 1,
      pct: 47,
    });
    expect(lines.find((l) => l.kind === 'engine')?.label).toBe('Claude (engine)');
  });
});

describe('processLines', () => {
  it('long runs first, then by RAM; MCP rows cannot be stopped', () => {
    const lines = processLines(parseInspection(msg));
    expect(lines.map((l) => l.pid)).toEqual([151, 162, 111]);
    expect(lines[0]).toMatchObject({
      kindText: 'Playwright / Chrome test',
      ramText: '80 MB',
      ageText: '6 giờ',
      long: true,
      canStop: true,
    });
    expect(lines[1].detail).toBe('next-server · cổng 3000 · Đang có kết nối');
    expect(lines[2]).toMatchObject({ kindText: 'Supabase MCP', canStop: false });
  });
});

describe('stop wording', () => {
  it('says what stops, that the session keeps running, and warns when it is busy', () => {
    const line = processLines(parseInspection(msg))[0];
    expect(stopConfirmText(line, false)).toBe(
      'Dừng Playwright / Chrome test (pid 151, 80 MB, chạy 6 giờ)? Em gửi lệnh tắt êm (SIGTERM); phiên Claude vẫn chạy.',
    );
    expect(stopConfirmText(line, true)).toContain('Phiên đang làm việc');
  });

  it('turns each server result into one sentence', () => {
    expect(stopResultText('stopped', 151)).toBe('Đã gửi lệnh dừng tiến trình 151.');
    expect(stopResultText('gone', 151)).toContain('không còn');
    expect(stopResultText('refused', 151)).toContain('Không được dừng');
    expect(stopResultText('failed', 151)).toContain('Không gửi được');
  });

  it('every kind has a label', () => {
    expect(kindLabel('mcpOther')).toBe('MCP khác');
    expect(kindLabel('node')).toBe('Node khác');
  });
});
