import { Fragment, useEffect, useState } from 'react';

import { PAST_ROWS_SHOWN, PAST_TRASH_MAX } from '../constants.js';
import type { PastSessionsView } from '../hooks/usePastSessions.js';
import { formatSize, toPastRows, trashTargets } from '../office/pastSessions.js';
import type { ArchivedSession } from '../office/sessionArchive.js';
import {
  AGE_STEPS,
  applyQuery,
  DEFAULT_QUERY,
  distinct,
  groupByProject,
  narrows,
  PAST_PRESETS,
  type SortKey,
  sortToggled,
  type TableQuery,
} from '../office/sessionTable.js';
import { browserStorage, loadLastQuery, saveLastQuery } from '../office/sessionTableStore.js';
import { writeClipboardText } from '../terminal/clipboard.js';
import { DeleteArchivedModal } from './DeleteArchivedModal.js';
import { MultiPick } from './MultiPick.js';
import { PickBox, PresetBar, SortHead } from './SessionPresetBar.js';
import { Button } from './ui/Button.js';

const LAST_AT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** First click on these columns: oldest / biggest first. */
const DESC_FIRST: SortKey[] = ['idle', 'size'];
const COLS = 7;

/**
 * mptl fork: the Phiên table's "Đã kết thúc" tab — Claude sessions no
 * character runs any more, archived from the page or not, read from their
 * transcripts on the server. Same table model, presets and saved views as the
 * live tab (its own remembered query). Actions: copy the resume command, and
 * Bỏ vào Thùng rác for sessions the Claude app does not list (the same typed-
 * count confirm as archived sessions; the server checks every id again).
 */
export function PastSessionsTable({ now, past }: { now: number; past: PastSessionsView }) {
  const [query, setQuery] = useState<TableQuery>(() => loadLastQuery(browserStorage(), 'past'));
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [onlyCleanable, setOnlyCleanable] = useState(false);
  const [confirm, setConfirm] = useState<ArchivedSession[] | null>(null);
  useEffect(() => {
    saveLastQuery(browserStorage(), query, 'past');
  }, [query]);

  const all = toPastRows(past.sessions, now);
  const rows = applyQuery(all, query).filter((r) => !onlyCleanable || r.cleanable);
  const shown = rows.slice(0, PAST_ROWS_SHOWN);
  // Picking only ever applies to rows on screen that can be cleaned up.
  const pickable = shown.filter((r) => r.cleanable && !past.trashing.includes(r.sessionId));
  const pickedRows = pickable.filter((r) => picked.has(r.sessionId));
  const pickedBytes = pickedRows.reduce((sum, r) => sum + r.sizeBytes, 0);
  const togglePick = (ids: string[]) =>
    setPicked((prev) => {
      const visible = new Set(pickable.map((r) => r.sessionId));
      const next = new Set([...prev].filter((id) => visible.has(id)));
      const allOn = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allOn) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const set = (over: Partial<TableQuery>) => setQuery((q) => ({ ...q, ...over }));
  const sortBy = (key: SortKey) => setQuery((q) => sortToggled(q, key, DESC_FIRST));
  const head = (key: SortKey, label: string, right = false) => (
    <SortHead query={query} sortKey={key} label={label} right={right} onSort={sortBy} />
  );
  const groups = query.group ? groupByProject(shown) : [{ project: '', label: '', rows: shown }];
  const notListed = past.total - all.length;

  return (
    <>
      <div className="flex flex-col gap-4 px-6 pb-6" data-testid="past-filters">
        <PresetBar presets={PAST_PRESETS} query={query} onPick={setQuery} scope="past" />
        <div className="flex flex-wrap gap-4 items-center">
          <input
            value={query.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder="Tìm tiêu đề, project, câu hỏi cuối…"
            aria-label="Tìm phiên đã kết thúc"
            className="px-6 py-1 bg-btn-bg border-2 border-border text-text text-sm outline-none w-[min(240px,100%)]"
            data-testid="past-search"
          />
          <select
            value={query.idleAtLeastMs ?? ''}
            onChange={(e) => set({ idleAtLeastMs: e.target.value ? Number(e.target.value) : null })}
            className="px-4 py-1 bg-btn-bg border-2 border-border text-text text-sm"
            aria-label="Cũ bao lâu"
            data-testid="past-filter-age"
          >
            {AGE_STEPS.map((s) => (
              <option key={s.label} value={s.ms ?? ''}>
                {s.label}
              </option>
            ))}
          </select>
          <MultiPick
            label="Project"
            options={distinct(all, (r) => r.project).map((p) => ({ value: p, label: p }))}
            selected={query.projects}
            onChange={(v) => set({ projects: v })}
            searchable
            testId="past-filter-project"
          />
          <Button
            variant={query.group ? 'active' : 'default'}
            size="sm"
            aria-pressed={query.group}
            onClick={() => set({ group: !query.group })}
            data-testid="past-group"
          >
            Gom theo project
          </Button>
          {narrows(query) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setQuery((q) => ({ ...DEFAULT_QUERY, sort: q.sort, dir: q.dir, group: q.group }))
              }
              data-testid="past-clear"
            >
              Bỏ lọc
            </Button>
          )}
          <Button
            variant={onlyCleanable ? 'active' : 'default'}
            size="sm"
            aria-pressed={onlyCleanable}
            title="Chỉ hiện phiên không có trong app Claude (bỏ vào Thùng rác được)"
            onClick={() => setOnlyCleanable((v) => !v)}
            data-testid="past-only-cleanable"
          >
            Dọn được
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={past.refresh}
            title="Đọc lại danh sách từ máy (chỉ đọc, không đổi gì)"
            data-testid="past-refresh"
          >
            {past.loading ? 'Đang tải…' : 'Tải lại'}
          </Button>
        </div>
        <p className="text-xs text-text-muted m-0" data-testid="past-summary">
          {rows.length === all.length
            ? `${all.length} phiên đã kết thúc`
            : `${rows.length}/${all.length} phiên khớp bộ lọc`}
          {rows.length > shown.length &&
            ` · đang hiện ${shown.length} phiên đầu, anh lọc thêm để thấy các phiên khác`}
          {notListed > 0 && ` · còn ${notListed} phiên cũ hơn chưa tải`}
        </p>
        {past.notice && (
          <p
            className="text-sm m-0"
            style={past.notice.ok ? undefined : { color: 'var(--color-status-error)' }}
            role="status"
            data-testid="past-notice"
          >
            {past.notice.text}
          </p>
        )}
      </div>
      <div className="overflow-x-auto max-w-full">
        {past.failed ? (
          <p className="text-sm text-text-muted px-6 py-8 m-0" data-testid="past-failed">
            Không đọc được danh sách phiên trên máy, anh bấm Tải lại để thử lại.
          </p>
        ) : all.length === 0 ? (
          <p className="text-sm text-text-muted px-6 py-8 m-0" data-testid="past-empty">
            {past.loading ? 'Đang đọc danh sách phiên…' : 'Không có phiên Claude nào đã kết thúc.'}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-text-muted px-6 py-8 m-0" data-testid="past-no-match">
            Không có phiên nào khớp bộ lọc.
          </p>
        ) : (
          <table className="text-sm border-collapse" data-testid="past-table">
            <thead>
              <tr className="text-text-muted text-left">
                <th className="py-2 pl-6 font-normal">
                  <PickBox
                    on={pickable.length > 0 && pickable.every((r) => picked.has(r.sessionId))}
                    some={pickedRows.length > 0}
                    label="Chọn mọi phiên dọn được đang hiện"
                    onToggle={() => togglePick(pickable.map((r) => r.sessionId))}
                    testId="past-pick-all"
                  />
                </th>
                {head('name', 'Phiên')}
                {head('project', 'Project')}
                <th className="py-2 px-6 font-normal">Câu hỏi cuối</th>
                {head('idle', 'Lần cuối')}
                {head('size', 'Dung lượng', true)}
                <th className="py-2 px-6 font-normal">Mở lại</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.project || '__none'}>
                  {query.group && (
                    <tr className="border-t-2 border-border" data-testid="past-group-row">
                      <td colSpan={COLS} className="pt-6 pb-2 px-6 text-accent-bright">
                        {g.label} ({g.rows.length})
                      </td>
                    </tr>
                  )}
                  {g.rows.map((row) => (
                    <tr
                      key={row.sessionId}
                      className="border-t border-border"
                      data-testid="past-row"
                    >
                      <td className="py-3 pl-6" title={row.cleanBlock ?? undefined}>
                        {row.cleanable && !past.trashing.includes(row.sessionId) ? (
                          <PickBox
                            on={picked.has(row.sessionId)}
                            label={`Chọn ${row.name}`}
                            onToggle={() => togglePick([row.sessionId])}
                            testId="past-pick"
                          />
                        ) : (
                          <span
                            className="text-text-muted text-xs"
                            aria-label={row.cleanBlock ?? 'Đang bỏ vào Thùng rác'}
                          >
                            —
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-6 max-w-[280px]">
                        <div
                          className={`truncate ${row.titleKnown ? 'text-text' : 'text-text-muted'}`}
                          title={row.name}
                        >
                          {row.name}
                        </div>
                        {row.archived && (
                          <div className="text-xs text-text-muted" data-testid="past-archived">
                            đã lưu trữ từ trang
                          </div>
                        )}
                        {row.appText && (
                          <div className="text-xs text-text-muted" data-testid="past-in-app">
                            {row.appText}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-6 text-text-muted whitespace-nowrap">
                        {row.project || '—'}
                        {row.folder && row.folder !== row.project && (
                          <div className="text-xs">{row.folder}</div>
                        )}
                      </td>
                      <td
                        className="py-3 px-6 text-text-muted max-w-[320px] truncate"
                        title={row.lastPromptText}
                      >
                        {row.lastPromptText}
                      </td>
                      <td className="py-3 px-6 text-text whitespace-nowrap">
                        {LAST_AT.format(row.lastActivity)}
                        <div className="text-xs text-text-muted">{row.ageText} trước</div>
                      </td>
                      <td
                        className="py-3 px-6 text-text-muted text-right whitespace-nowrap"
                        title={row.sizeTitle}
                      >
                        {row.sizeText}
                      </td>
                      <td className="py-2 px-6">
                        <span className="flex items-center gap-4">
                          <code
                            className="text-xs text-text select-all max-w-[260px] truncate"
                            title={row.command}
                            data-testid="past-command"
                          >
                            {row.command}
                          </code>
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Chép lệnh mở lại phiên này"
                            aria-label={`Chép lệnh mở lại ${row.name}`}
                            onClick={() => void writeClipboardText(row.command)}
                            data-testid="past-copy"
                          >
                            Chép
                          </Button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {pickedRows.length > 0 && (
        <div
          className="sticky bottom-0 bg-bg border-t-2 border-border flex flex-wrap items-center gap-6 px-6 py-4 mt-4"
          data-testid="past-bulk-bar"
        >
          <span className="text-sm text-text">
            Đã chọn {pickedRows.length} phiên · {formatSize(pickedBytes)}
          </span>
          {pickedRows.length > PAST_TRASH_MAX && (
            <span className="text-xs text-text-muted">
              Mỗi lần dọn tối đa {PAST_TRASH_MAX} phiên, anh bỏ chọn bớt.
            </span>
          )}
          <Button
            variant={pickedRows.length > PAST_TRASH_MAX ? 'disabled' : 'accent'}
            size="sm"
            disabled={pickedRows.length > PAST_TRASH_MAX}
            onClick={() => setConfirm(trashTargets(pickedRows))}
            data-testid="past-bulk-trash"
          >
            Bỏ vào Thùng rác…
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
            Bỏ chọn
          </Button>
        </div>
      )}
      <DeleteArchivedModal
        sessions={confirm}
        onCancel={() => setConfirm(null)}
        onConfirm={(sessions) => {
          setConfirm(null);
          setPicked(new Set());
          past.trash(sessions.map((s) => s.sessionId));
        }}
      />
    </>
  );
}
