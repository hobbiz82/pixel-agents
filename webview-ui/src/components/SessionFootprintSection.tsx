import { useEffect, useState } from 'react';

import {
  type Footprint,
  footprintFailText,
  footprintNotes,
  footprintSections,
  leftBehindText,
  lifeSpanText,
  revealFailText,
  summaryText,
} from '../office/sessionFootprint.js';
import { gitLine, type Inspection } from '../office/sessionInspection.js';
import { writeClipboardText } from '../terminal/clipboard.js';
import { transport } from '../transport/index.js';
import { Button } from './ui/Button.js';

interface SessionFootprintSectionProps {
  /** undefined while the server reads the transcript. */
  footprint: Footprint | undefined;
  /** Shown in the RAM panel: current branch state, last ask and reply (the
   *  Lưu trữ confirm already shows them above). */
  inspection?: Inspection;
}

const STATUS_CLASS: Record<string, string> = {
  còn: 'text-text',
  'không còn': 'text-text-muted',
  'chưa rõ': 'text-warning',
};

/**
 * mptl fork: what this Claude session made during its life — life span, the
 * folders, worktrees and branches it used or made, commits, pushes, PRs and
 * written files — and whether each is still on the machine. A list only: no
 * button here removes anything. Chép copies a path or branch name; Finder
 * selects a path that is still there in Finder on the server's Mac (the
 * server shows only a path its own footprint listed).
 */
export function SessionFootprintSection({ footprint, inspection }: SessionFootprintSectionProps) {
  const git = inspection ? gitLine(inspection.git, inspection.gitError) : null;
  const agentId = footprint?.id;
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => setNote(null), [agentId]);
  useEffect(
    () =>
      transport.onMessage((raw) => {
        const msg = raw as unknown as Record<string, unknown>;
        if (msg.type !== 'footprintPathRevealed' || msg.id !== agentId) return;
        setNote(
          msg.ok === true
            ? { ok: true, text: 'Đã chọn sẵn trong Finder trên máy Mac.' }
            : {
                ok: false,
                text: revealFailText(typeof msg.reason === 'string' ? msg.reason : undefined),
              },
        );
      }),
    [agentId],
  );

  const copy = (text: string) => {
    // Called inside the click: the plain-http fallback needs the user gesture.
    void writeClipboardText(text).then((ok) =>
      setNote(
        ok
          ? { ok: true, text: `Đã chép: ${text}` }
          : { ok: false, text: 'Không chép được, anh chọn chữ rồi chép tay giúp em.' },
      ),
    );
  };
  const reveal = (p: string) => {
    if (agentId === undefined) return;
    setNote(null);
    transport.send({ type: 'revealFootprintPath', id: agentId, path: p });
  };

  return (
    <div className="flex flex-col gap-2 text-xs" data-testid="session-footprint">
      <div className="text-sm text-text">Phiên đã tạo gì</div>
      {!footprint && <div className="text-text-muted">Đang đọc lịch sử phiên…</div>}
      {footprint && !footprint.ok && (
        <div className="text-text-muted" data-testid="footprint-fail">
          {footprintFailText(footprint.reason)}
        </div>
      )}
      {footprint?.ok && (
        <>
          <div className="text-text" data-testid="footprint-summary">
            {summaryText(footprint)}
          </div>
          <div className="text-warning" data-testid="footprint-left">
            {leftBehindText(footprint)}
          </div>
          <div className="text-text-muted">Thời gian: {lifeSpanText(footprint)}</div>
          {footprint.transcript && (
            <div className="text-text-muted break-all">Transcript: {footprint.transcript}</div>
          )}
        </>
      )}
      {git && (
        <div className={git.warn ? 'text-warning' : 'text-text-muted'}>Bây giờ: {git.text}</div>
      )}
      {inspection?.lastPrompt && (
        <div className="text-text-muted line-clamp-2">Anh hỏi cuối: {inspection.lastPrompt}</div>
      )}
      {inspection?.lastReply && (
        <div className="text-text-muted line-clamp-2">Trả lời cuối: {inspection.lastReply}</div>
      )}
      {footprint?.ok &&
        footprintSections(footprint).map((s) => (
          <details key={s.key} data-testid="footprint-list">
            <summary className="cursor-pointer text-text">
              {s.title} ({s.items.length + s.more})
            </summary>
            <ul className="m-0 mt-1 pl-4 flex flex-col gap-1 list-none">
              {s.items.map((it, i) => (
                <li key={`${s.key}-${i}`} className="flex justify-between gap-4">
                  {it.link ? (
                    <a
                      href={it.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent break-all"
                    >
                      {it.text}
                    </a>
                  ) : (
                    <span className="text-text-muted break-all">{it.text}</span>
                  )}
                  <span className="shrink-0 flex items-center gap-2">
                    {it.status && (
                      <span className={STATUS_CLASS[it.status] ?? 'text-text-muted'}>
                        {it.status}
                      </span>
                    )}
                    {it.copy !== undefined && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Chép vào clipboard"
                        data-testid="footprint-copy"
                        onClick={() => copy(it.copy as string)}
                      >
                        Chép
                      </Button>
                    )}
                    {it.reveal !== undefined && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Chọn sẵn trong Finder trên máy Mac (không mở, không xoá)"
                        data-testid="footprint-reveal"
                        onClick={() => reveal(it.reveal as string)}
                      >
                        Finder
                      </Button>
                    )}
                  </span>
                </li>
              ))}
              {s.more > 0 && <li className="text-text-muted">… và {s.more} mục nữa</li>}
            </ul>
          </details>
        ))}
      {note && (
        <div
          className={`break-all ${note.ok ? 'text-text-muted' : 'text-warning'}`}
          data-testid="footprint-action-note"
        >
          {note.text}
        </div>
      )}
      {footprint?.ok &&
        footprintNotes(footprint).map((n) => (
          <div key={n} className="text-text-muted">
            {n}
          </div>
        ))}
    </div>
  );
}
