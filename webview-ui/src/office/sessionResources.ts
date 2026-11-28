/**
 * mptl fork: what the session RAM panel says — the session's RAM split by kind,
 * its child processes (pid, kind, RAM, run time, too-long runs first) and the
 * wording of Dừng. The server classifies, measures and re-checks every stop
 * (server/src/sessionInspect.ts); this only turns its answer into text.
 */
import type { InspectedProcess, Inspection, KindTotal, ProcessKind } from './sessionInspection.js';
import { processLabel } from './sessionInspection.js';
import { formatIdle, formatRam } from './sessionMetaLabels.js';

const KIND_LABEL: Record<ProcessKind, string> = {
  engine: 'Claude (engine)',
  supabase: 'Supabase MCP',
  chromeDevtools: 'Chrome DevTools MCP',
  gitnexus: 'GitNexus',
  mcpOther: 'MCP khác',
  playwright: 'Playwright / Chrome test',
  devServer: 'Dev server (next, vite)',
  node: 'Node khác',
  other: 'Khác',
};

export function kindLabel(kind: ProcessKind): string {
  return KIND_LABEL[kind];
}

export interface BreakdownLine {
  kind: ProcessKind;
  label: string;
  ramText: string;
  count: number;
  /** Share of the session's RAM, whole percent. */
  pct: number;
}

export function breakdownLines(breakdown: KindTotal[]): BreakdownLine[] {
  const total = breakdown.reduce((s, b) => s + b.bytes, 0);
  return breakdown.map((b) => ({
    kind: b.kind,
    label: kindLabel(b.kind),
    ramText: formatRam(b.bytes),
    count: b.count,
    pct: total > 0 ? Math.round((b.bytes / total) * 100) : 0,
  }));
}

export interface ProcessLine {
  pid: number;
  start: string;
  kindText: string;
  /** Process name, ports and notes (from the Lưu trữ confirm's wording). */
  detail: string;
  ramText: string;
  ageText: string;
  long: boolean;
  /** MCP servers and the engine end with the session: archive it instead. */
  canStop: boolean;
}

function line(p: InspectedProcess, mcp: boolean): ProcessLine {
  return {
    pid: p.pid,
    start: p.start,
    kindText: kindLabel(p.kind),
    detail: processLabel(p),
    ramText: p.rss !== undefined ? formatRam(p.rss) : '—',
    ageText: p.elapsedMs !== undefined ? formatIdle(p.elapsedMs) : '—',
    long: p.longRunning,
    canStop: !mcp && p.kind !== 'engine',
  };
}

const byWeight = (a: InspectedProcess, b: InspectedProcess) =>
  Number(b.longRunning) - Number(a.longRunning) || (b.rss ?? 0) - (a.rss ?? 0);

/** Children first (too-long runs on top, then by RAM), MCP servers after. */
export function processLines(insp: Inspection | null | undefined): ProcessLine[] {
  if (!insp) return [];
  return [
    ...[...insp.processes].sort(byWeight).map((p) => line(p, false)),
    ...[...insp.mcpProcesses].sort(byWeight).map((p) => line(p, true)),
  ];
}

export function stopConfirmText(l: ProcessLine, sessionBusy: boolean): string {
  const base = `Dừng ${l.kindText} (pid ${l.pid}, ${l.ramText}, chạy ${l.ageText})? Em gửi lệnh tắt êm (SIGTERM); phiên Claude vẫn chạy.`;
  return sessionBusy ? `${base} Phiên đang làm việc, có thể nó đang chờ tiến trình này.` : base;
}

export type StopResult = 'stopped' | 'gone' | 'refused' | 'failed';

export function stopResultText(result: StopResult, pid: number): string {
  switch (result) {
    case 'stopped':
      return `Đã gửi lệnh dừng tiến trình ${pid}.`;
    case 'gone':
      return `Tiến trình ${pid} không còn như lúc anh xem (đã tắt hoặc pid đã đổi), em không dừng gì.`;
    case 'refused':
      return `Không được dừng tiến trình ${pid}: đó là MCP, engine, việc của launchd, hoặc không thuộc phiên này.`;
    case 'failed':
      return `Không gửi được lệnh dừng tới tiến trình ${pid}.`;
  }
}
