import { useState } from 'react';

import { archiveAction } from '../office/sessionArchive.js';
import type { Footprint } from '../office/sessionFootprint.js';
import type { Inspection } from '../office/sessionInspection.js';
import { formatRam } from '../office/sessionMetaLabels.js';
import {
  breakdownLines,
  type ProcessLine,
  processLines,
  stopConfirmText,
} from '../office/sessionResources.js';
import { SessionFootprintSection } from './SessionFootprintSection.js';
import { Button } from './ui/Button.js';

interface SessionResourcesPanelProps {
  name: string;
  /** Session status ('busy' warns in the Dừng confirm). */
  status?: string;
  /** Latest inspection of this agent; undefined while it is on its way. */
  inspection: Inspection | undefined;
  /** What the session made; undefined while it is read. */
  footprint: Footprint | undefined;
  /** Last Dừng outcome for this agent, as one sentence. */
  notice: { ok: boolean; text: string } | null;
  /** pids a Dừng was sent for and that are still listed. */
  stopping: number[];
  onRefresh: () => void;
  onStop: (pid: number, start: string) => void;
  onClose: () => void;
  /** Tắt phiên: opens the same confirm as the character menu (Q22). */
  onArchive: () => void;
  /** Why Tắt phiên is off right now (busy, waiting…); null = offered. */
  archiveBlock: string | null;
}

/**
 * mptl fork: the selected Claude session's RAM — split by kind (engine, each
 * MCP server, Playwright, dev server, node), its child processes with pid,
 * RAM and run time (too-long runs marked), and Dừng for one child after a
 * confirm. Nothing is stopped without anh's click; the server re-checks each
 * stop (MCP servers and the engine are refused: archive the session instead).
 * Below: what the session made during its life (SessionFootprintSection).
 */
export function SessionResourcesPanel({
  name,
  status,
  inspection,
  footprint,
  notice,
  stopping,
  onRefresh,
  onStop,
  onClose,
  onArchive,
  archiveBlock,
}: SessionResourcesPanelProps) {
  // The panel only opens for Claude sessions.
  const archive = archiveAction('claude');
  const [confirming, setConfirming] = useState<ProcessLine | null>(null);
  const kinds = breakdownLines(inspection?.breakdown ?? []);
  const lines = processLines(inspection);
  const total = (inspection?.breakdown ?? []).reduce((s, b) => s + b.bytes, 0);
  const totalText = kinds.length > 0 ? formatRam(total) : null;
  const longCount = lines.filter((l) => l.long).length;

  return (
    <div
      className="fixed left-10 top-10 z-50 w-[460px] max-w-[calc(100vw-32px)] max-h-[75vh] overflow-y-auto flex flex-col gap-4 p-6 bg-bg border-2 border-border shadow-pixel text-sm break-words"
      data-testid="session-resources"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-text">RAM của phiên</div>
          <div className="text-xs text-text-muted truncate" title={name}>
            {name}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button size="sm" onClick={onRefresh} title="Đo lại ngay" data-testid="resources-refresh">
            Làm mới
          </Button>
          <Button
            size="sm"
            variant={archiveBlock ? 'disabled' : 'default'}
            aria-disabled={archiveBlock !== null}
            title={archiveBlock ?? archive.hint}
            onClick={() => {
              if (!archiveBlock) onArchive();
            }}
            data-testid="resources-archive"
          >
            {archive.label}…
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            title="Đóng khung RAM"
            aria-label="Đóng khung RAM"
            data-testid="resources-close"
          >
            ×
          </Button>
        </div>
      </div>

      {archiveBlock && (
        <div className="text-xs text-text-muted" data-testid="resources-archive-reason">
          {archiveBlock}
        </div>
      )}

      {!inspection && <div className="text-text-muted">Đang đo…</div>}
      {inspection && !inspection.ok && (
        <div className="text-danger">Không đọc được tiến trình của phiên này.</div>
      )}

      {inspection?.ok && (
        <>
          <div className="text-text" data-testid="resources-total">
            Tổng {totalText ?? '—'} · {lines.length} tiến trình con
            {longCount > 0 && (
              <span className="text-warning"> · {longCount} chạy lâu bất thường</span>
            )}
          </div>

          <div className="flex flex-col gap-2" data-testid="resources-breakdown">
            {kinds.map((k) => (
              <div key={k.kind} className="flex flex-col gap-1" data-testid="resources-kind">
                <div className="flex justify-between gap-4 text-xs">
                  <span className="text-text">
                    {k.label}
                    <span className="text-text-muted"> · {k.count} tiến trình</span>
                  </span>
                  <span className="text-text whitespace-nowrap">
                    {k.ramText} <span className="text-text-muted">({k.pct}%)</span>
                  </span>
                </div>
                <div className="h-4 bg-bg-dark border border-border">
                  <div className="h-full bg-accent" style={{ width: `${k.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          {lines.length > 0 && (
            <table className="w-full text-xs" data-testid="resources-processes">
              <thead>
                <tr className="text-text-muted text-left">
                  <th className="py-1 pr-4 font-normal">Loại</th>
                  <th className="py-1 pr-4 font-normal">pid</th>
                  <th className="py-1 pr-4 font-normal text-right">RAM</th>
                  <th className="py-1 pr-4 font-normal">Đã chạy</th>
                  <th className="py-1 font-normal" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const isStopping = stopping.includes(l.pid);
                  return (
                    <tr
                      key={l.pid}
                      className="border-t border-border align-top"
                      data-testid="resources-process"
                    >
                      <td className="py-2 pr-4">
                        <div className={l.long ? 'text-warning' : 'text-text'}>{l.kindText}</div>
                        <div className="text-text-muted">{l.detail}</div>
                      </td>
                      <td className="py-2 pr-4 text-text-muted">{l.pid}</td>
                      <td className="py-2 pr-4 text-right whitespace-nowrap text-text">
                        {l.ramText}
                      </td>
                      <td
                        className={`py-2 pr-4 whitespace-nowrap ${l.long ? 'text-warning' : 'text-text-muted'}`}
                        title={l.long ? 'Chạy lâu bất thường' : undefined}
                      >
                        {l.ageText}
                        {l.long && ' ⚠'}
                      </td>
                      <td className="py-1 whitespace-nowrap text-right">
                        {l.canStop ? (
                          <Button
                            size="sm"
                            variant={isStopping ? 'disabled' : 'default'}
                            aria-disabled={isStopping}
                            title="Dừng tiến trình này (có hỏi lại)"
                            data-testid="resources-stop"
                            onClick={() => {
                              if (!isStopping) setConfirming(l);
                            }}
                          >
                            {isStopping ? 'Đang dừng…' : 'Dừng'}
                          </Button>
                        ) : (
                          <span
                            className="text-text-muted"
                            title="Tắt cùng phiên: bấm Tắt phiên… ở đầu khung để lấy lại RAM này"
                          >
                            theo phiên
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {confirming && (
            <div
              className="flex flex-col gap-3 p-4 border-2 border-danger"
              data-testid="resources-confirm"
            >
              <div className="text-text">{stopConfirmText(confirming, status === 'busy')}</div>
              <div className="flex gap-3 justify-end">
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                  Thôi
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  data-testid="resources-confirm-stop"
                  onClick={() => {
                    onStop(confirming.pid, confirming.start);
                    setConfirming(null);
                  }}
                >
                  Dừng
                </Button>
              </div>
            </div>
          )}

          {notice && (
            <div className={notice.ok ? 'text-text' : 'text-danger'} data-testid="resources-notice">
              {notice.text}
            </div>
          )}

          <div className="text-xs text-text-muted">
            MCP và engine tắt cùng phiên, nên muốn lấy lại phần RAM đó thì anh bấm Tắt phiên… ở đầu
            khung này. Phiên vẫn còn trong app Claude.
          </div>
        </>
      )}

      <div className="border-t-2 border-border pt-4">
        <SessionFootprintSection footprint={footprint} inspection={inspection} />
      </div>
    </div>
  );
}
