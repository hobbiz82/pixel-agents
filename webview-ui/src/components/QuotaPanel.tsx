import { useEffect, useState } from 'react';

import {
  type ProviderQuota,
  quotaLevel,
  type QuotaView,
  type QuotaWindow,
  readingLabel,
  remainingPercent,
  resetLabel,
  worstPercent,
} from '../office/assistView.js';
import { ToolbarPanel } from './ToolbarPanel.js';
import { Button } from './ui/Button.js';

const TEXT_LEVEL = {
  ok: 'text-status-success',
  warn: 'text-warning',
  high: 'text-danger',
} as const;
const BAR_LEVEL = { ok: 'bg-status-success', warn: 'bg-warning', high: 'bg-danger' } as const;

interface QuotaPanelProps {
  quota: QuotaView;
  readOnly: boolean;
  onSetClaudeReader: (enabled: boolean) => void;
}

function WindowRow({ label, w, now }: { label: string; w: QuotaWindow; now: number }) {
  const level = quotaLevel(w.usedPercent);
  const pct = Math.max(0, Math.min(100, w.usedPercent));
  return (
    <div className="flex flex-col gap-1" data-testid="quota-window">
      <div className="flex justify-between gap-4 text-xs">
        <span className="text-text-muted">{label}</span>
        <span>
          <span className={TEXT_LEVEL[level]}>dùng {Math.round(w.usedPercent)}%</span>
          <span className="text-text-muted">
            {' '}
            · còn {remainingPercent(w.usedPercent)}% · {resetLabel(w.resetsAt, now)}
          </span>
        </span>
      </div>
      <div className="h-6 bg-bg-dark border border-border">
        <div className={`h-full ${BAR_LEVEL[level]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ProviderBlock({
  q,
  now,
  provider,
}: {
  q: ProviderQuota;
  now: number;
  provider: 'claude' | 'codex';
}) {
  return (
    <>
      {q.fiveHour && <WindowRow label="5 giờ" w={q.fiveHour} now={now} />}
      {q.sevenDay && <WindowRow label="7 ngày" w={q.sevenDay} now={now} />}
      <div className="text-xs text-text-muted" data-testid="quota-reading">
        {readingLabel(q, now, provider)}
      </div>
    </>
  );
}

/**
 * mptl fork (Đ3): usage limits of Claude and Codex. The toolbar button shows
 * the highest usage; the panel shows each window with its reset time.
 */
export function QuotaPanel({ quota, readOnly, onSetClaudeReader }: QuotaPanelProps) {
  const worst = worstPercent(quota);
  return (
    <ToolbarPanel
      label={
        <>
          Quota
          {worst !== null && (
            <span className={`ml-4 ${TEXT_LEVEL[quotaLevel(worst)]}`}>{Math.round(worst)}%</span>
          )}
        </>
      }
      title="Hạn mức Claude + Codex"
      buttonTestId="quota-button"
      panelTestId="quota-panel"
    >
      <QuotaBody quota={quota} readOnly={readOnly} onSetClaudeReader={onSetClaudeReader} />
    </ToolbarPanel>
  );
}

/** The open panel; mounted only while open, so its clock ticks only then. */
function QuotaBody({ quota, readOnly, onSetClaudeReader }: QuotaPanelProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <div className="text-text">Claude</div>
      {quota.claude ? (
        <ProviderBlock q={quota.claude} now={now} provider="claude" />
      ) : (
        <div className="text-xs text-text-muted leading-snug" data-testid="quota-claude-empty">
          {
            'Chưa có số liệu. Em hỏi Anthropic 5 phút một lần bằng đăng nhập của Claude Code: anh mở "claude" trong terminal và gõ /login (đăng nhập hết hạn sau khoảng 8 giờ nếu không mở lại). '
          }
          {quota.claudeReader === 'other' &&
            'Anh đang có status line riêng nên em không cài bộ đọc hạn mức Claude (không thay của anh).'}
          {quota.claudeReader === 'ours' &&
            'Đã bật. Số liệu có khi 1 phiên Claude trả lời câu kế tiếp.'}
          {quota.claudeReader === 'none' &&
            'Phiên chạy trong terminal còn báo hạn mức qua "status line": bật để em thêm 1 status line vào ~/.claude/settings.json; nó chỉ ghi % đã dùng + giờ reset vào ~/.pixel-agents. Tắt được ở đây.'}
        </div>
      )}
      {!readOnly && quota.claudeReader === 'none' && (
        <Button size="sm" onClick={() => onSetClaudeReader(true)} data-testid="quota-claude-enable">
          Bật đọc hạn mức Claude
        </Button>
      )}
      {!readOnly && quota.claudeReader === 'ours' && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onSetClaudeReader(false)}
          data-testid="quota-claude-disable"
        >
          Tắt đọc hạn mức Claude
        </Button>
      )}
      <div className="text-text pt-2">Codex</div>
      {quota.codex ? (
        <ProviderBlock q={quota.codex} now={now} provider="codex" />
      ) : (
        <div className="text-xs text-text-muted">Chưa có số liệu Codex.</div>
      )}
    </>
  );
}
