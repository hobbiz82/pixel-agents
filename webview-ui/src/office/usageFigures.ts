/**
 * mptl fork: what the machine RAM panel and the token figures on the session
 * card menu say, and the one vi-VN number formatter both use (bytes keep the
 * existing formatRam). The server measures (server/src/machineRam.ts,
 * server/src/tokenUsage.ts); this only turns its answers into text.
 */
import type {
  AgentTokenUsage,
  MachineKind,
  MachineKindTotal,
  MachineRam,
  MemoryPressure,
} from '../../../core/src/messages.js';
import { formatRam } from './sessionMetaLabels.js';
import { type BreakdownLine, kindLabel } from './sessionResources.js';

/** What a figure says when the transcript or the machine does not record it. */
export const UNKNOWN = 'chưa rõ';
const PENDING = '…';

const COUNT = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const ONE_DECIMAL = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const PERCENT = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });

export function formatCount(n: number): string {
  return COUNT.format(n);
}

export function formatPercent(ratio: number): string {
  return PERCENT.format(ratio);
}

export function formatRate(tokensPerSecond: number): string {
  return `${formatCount(tokensPerSecond)} token/giây`;
}

/** Below 10 000 the exact count; above, one decimal and the word (nghìn, triệu, tỷ). */
export function formatTokens(n: number): string {
  if (n < 10_000) return formatCount(n);
  if (n < 1e6) return `${ONE_DECIMAL.format(n / 1e3)} nghìn`;
  if (n < 1e9) return `${ONE_DECIMAL.format(n / 1e6)} triệu`;
  return `${ONE_DECIMAL.format(n / 1e9)} tỷ`;
}

export interface FigureLine {
  label: string;
  value: string;
  /** The exact number on hover, when the value is rounded. */
  title?: string;
}

const LABELS = {
  input: 'Đầu vào',
  read: 'Đọc cache',
  write: 'Ghi cache',
  output: 'Đầu ra',
  hit: 'Trúng cache',
  speed: 'Tốc độ lượt mới nhất',
  compactions: 'Số lần nén context',
} as const;

/** The token block of the card menu; `undefined` = no answer yet. */
export function tokenLines(u: AgentTokenUsage | undefined): FigureLine[] {
  const all = (value: string): FigureLine[] =>
    Object.values(LABELS).map((label) => ({ label, value }));
  if (!u) return all(PENDING);
  if (!u.ok) return all(UNKNOWN);

  const suffix =
    u.history === 'reading'
      ? ' (đang đọc lịch sử…)'
      : u.history === 'failed'
        ? ' (từ lúc theo dõi)'
        : '';
  const total = (label: string, n: number | undefined): FigureLine =>
    n === undefined
      ? { label, value: UNKNOWN }
      : { label, value: `${formatTokens(n)}${suffix}`, title: `${formatCount(n)} token` };
  let compactions = UNKNOWN;
  if (u.compactions !== undefined) {
    if (u.history === 'complete') compactions = formatCount(u.compactions);
    else if (u.history === 'failed' && u.compactions > 0) {
      compactions = `ít nhất ${formatCount(u.compactions)}`;
    }
  }
  return [
    total(LABELS.input, u.inputTokens),
    total(LABELS.read, u.cacheReadTokens),
    total(LABELS.write, u.cacheWriteTokens),
    total(LABELS.output, u.outputTokens),
    {
      label: LABELS.hit,
      value: u.cacheHitRate === undefined ? UNKNOWN : formatPercent(u.cacheHitRate),
    },
    {
      label: LABELS.speed,
      value:
        u.tokensPerSecond === undefined
          ? UNKNOWN
          : `${formatRate(u.tokensPerSecond)}${u.speedScope === 'turn' ? ' (cả lượt)' : ''}`,
    },
    { label: LABELS.compactions, value: compactions },
  ];
}

export interface SessionRamLine {
  name: string;
  ramText: string;
  /** Share of all sessions' RAM, whole percent. */
  pct: number;
  agentId?: number;
}

/** A kind line of the machine panel: the session panel's kinds plus Codex (app). */
export interface MachineKindLine extends Omit<BreakdownLine, 'kind'> {
  kind: MachineKind;
}

/** Colour of the RAM button and panel; `unknown` when the kernel level was not read. */
export type PressureLevel = MemoryPressure | 'unknown';

const PRESSURE_TEXT: Record<MemoryPressure, string> = {
  normal: 'bình thường',
  warn: 'cao',
  critical: 'rất cao',
};

function machineKindLines(breakdown: MachineKindTotal[]): MachineKindLine[] {
  const total = breakdown.reduce((n, b) => n + b.bytes, 0);
  return breakdown.map((b) => ({
    kind: b.kind,
    label: b.kind === 'codexApp' ? 'Codex (app)' : kindLabel(b.kind),
    ramText: formatRam(b.bytes),
    count: b.count,
    pct: total > 0 ? Math.round((b.bytes / total) * 100) : 0,
  }));
}

export interface MachineRamView {
  /** What the toolbar button says: "RAM 16,9 GB · máy 90%". */
  buttonText: string;
  level: PressureLevel;
  pressureText: string;
  swapText: string | null;
  sessionsText: string;
  /** Sessions' share of the Mac's total memory. */
  sessionsShare: string;
  countText: string;
  machineText: string;
  freeText: string | null;
  kinds: MachineKindLine[];
  top: SessionRamLine[];
}

/** A ratio as a whole percent, the way the button and the share read. */
function wholePercent(ratio: number): string {
  return formatPercent(Math.round(ratio * 100) / 100);
}

/** The panel's text; null before the server has a `ps` snapshot. */
export function machineRamView(m: MachineRam | undefined): MachineRamView | null {
  if (!m || !m.ok || m.totalBytes === undefined) return null;
  const total = m.totalBytes;
  const sessions = m.sessionsBytes ?? 0;
  const count = m.sessionCount ?? 0;
  const codex = (m.codexProcessCount ?? 0) > 0;
  let countText =
    count > 0 ? `${formatCount(count)} phiên Claude` : 'Chưa có phiên Claude nào chạy';
  if (codex) countText += count > 0 ? ' + Codex' : ' · có Codex';
  const machineShare =
    m.usedBytes === undefined ? '' : ` · máy ${wholePercent(m.usedBytes / Math.max(total, 1))}`;
  const used =
    m.usedBytes === undefined
      ? `đang dùng ${UNKNOWN}`
      : `đang dùng ${formatRam(m.usedBytes)} · còn ${formatRam(Math.max(total - m.usedBytes, 0))}`;
  return {
    buttonText: `RAM ${formatRam(sessions)}${machineShare}`,
    level: m.pressure ?? 'unknown',
    pressureText: `Áp lực bộ nhớ: ${m.pressure ? PRESSURE_TEXT[m.pressure] : UNKNOWN}`,
    swapText: m.swapUsedBytes === undefined ? null : `Swap đang dùng ${formatRam(m.swapUsedBytes)}`,
    sessionsText: formatRam(sessions),
    sessionsShare: wholePercent(sessions / Math.max(total, 1)),
    countText,
    machineText: `Máy ${formatRam(total)} · ${used}`,
    freeText:
      m.freeBytes === undefined
        ? null
        : `Trống hẳn ${formatRam(m.freeBytes)} (macOS giữ phần còn lại làm cache)`,
    kinds: machineKindLines(m.breakdown ?? []),
    top: (m.top ?? []).map((t) => ({
      name: t.name,
      ramText: formatRam(t.bytes),
      pct: sessions > 0 ? Math.round((t.bytes / sessions) * 100) : 0,
      agentId: t.agentId,
    })),
  };
}
