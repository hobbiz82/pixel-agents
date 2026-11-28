import {
  type Footprint,
  footprintFailText,
  footprintNotes,
  footprintSections,
  leftBehindText,
  lifeSpanText,
  summaryText,
} from '../office/sessionFootprint.js';
import { gitLine, type Inspection } from '../office/sessionInspection.js';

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
 * button here removes anything.
 */
export function SessionFootprintSection({ footprint, inspection }: SessionFootprintSectionProps) {
  const git = inspection ? gitLine(inspection.git, inspection.gitError) : null;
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
                  {it.status && (
                    <span className={`shrink-0 ${STATUS_CLASS[it.status] ?? 'text-text-muted'}`}>
                      {it.status}
                    </span>
                  )}
                </li>
              ))}
              {s.more > 0 && <li className="text-text-muted">… và {s.more} mục nữa</li>}
            </ul>
          </details>
        ))}
      {footprint?.ok &&
        footprintNotes(footprint).map((n) => (
          <div key={n} className="text-text-muted">
            {n}
          </div>
        ))}
    </div>
  );
}
