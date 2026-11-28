/**
 * mptl fork: ended Claude sessions as rows of the Phiên table's "Đã kết thúc"
 * tab. The server reads them from the transcripts (server/src/pastSessions.ts)
 * and sends them only to a tokened office; this turns them into rows the
 * shared table model (sessionTable.ts) filters, sorts and groups. Pure.
 */
import type { ArchivedSession } from './sessionArchive.js';
import { formatIdle } from './sessionMetaLabels.js';
import type { TableRow } from './sessionTable.js';

/** One ended session as the server sends it; absent = not recorded. */
export interface PastSession {
  sessionId: string;
  title?: string;
  lastPrompt?: string;
  cwd?: string;
  project?: string;
  folder?: string;
  lastActivity?: number;
  updatedAt: number;
  /** What a clean-up frees: the three parts below added. */
  sizeBytes: number;
  transcriptBytes: number;
  sideBytes: number;
  historyBytes: number;
  archived: boolean;
  /** The Claude app lists it; absent = its list could not be read. */
  inClaudeApp?: boolean;
}

export interface PastRow extends TableRow {
  sessionId: string;
  /** Title, or UNKNOWN_TEXT. */
  name: string;
  titleKnown: boolean;
  lastPromptText: string;
  /** Last activity (ms), the transcript mtime when no activity line was found. */
  lastActivity: number;
  ageText: string;
  sizeBytes: number;
  sizeText: string;
  /** The parts of sizeText, for its tooltip. */
  sizeTitle: string;
  archived: boolean;
  /** 'có trong app Claude' when the app lists it, else ''. */
  appText: string;
  /** Bỏ vào Thùng rác is offered only for a session the Claude app does not list. */
  cleanable: boolean;
  /** Why it is not offered; null when it is. */
  cleanBlock: string | null;
  /** Copy-to-resume (the page never resumes: the Mac service runs --no-terminal). */
  command: string;
}

/** Shown where the transcript does not record a value. */
export const UNKNOWN_TEXT = 'chưa rõ';

const KB = 1024;
const MB = 1024 ** 2;
const GB = 1024 ** 3;

const oneDecimal = (n: number) =>
  n.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatSize(bytes: number): string {
  if (bytes >= GB) return `${oneDecimal(bytes / GB)} GB`;
  if (bytes >= MB) return `${oneDecimal(bytes / MB)} MB`;
  if (bytes >= KB) return `${Math.round(bytes / KB).toLocaleString('vi-VN')} KB`;
  return `${bytes} B`;
}

/** A POSIX shell word: single quotes, an inner ' written as '\''. */
function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * `claude --resume` finds a session only from the folder it ran in, so when
 * the folder is known the command goes there first.
 */
export function resumeCommand(sessionId: string, cwd?: string): string {
  const resume = `claude --resume ${sessionId}`;
  return cwd ? `cd ${shellQuote(cwd)} && ${resume}` : resume;
}

function sizeParts(s: PastSession): string {
  const parts = [`Cuộc trò chuyện ${formatSize(s.transcriptBytes)}`];
  if (s.sideBytes > 0) parts.push(`thư mục phụ ${formatSize(s.sideBytes)}`);
  if (s.historyBytes > 0) parts.push(`bản sao file đã sửa ${formatSize(s.historyBytes)}`);
  return parts.join(' · ');
}

function cleanBlock(s: PastSession): string | null {
  if (s.inClaudeApp === false) return null;
  return s.inClaudeApp
    ? 'Có trong app Claude — dọn trong app trước'
    : 'Chưa đọc được danh sách của app Claude — chưa dọn được';
}

export function toPastRows(sessions: PastSession[], now: number): PastRow[] {
  return sessions.map((s) => {
    const lastActivity = s.lastActivity ?? s.updatedAt;
    const idleMs = Math.max(0, now - lastActivity);
    return {
      sessionId: s.sessionId,
      name: s.title || UNKNOWN_TEXT,
      titleKnown: Boolean(s.title),
      lastPromptText: s.lastPrompt || UNKNOWN_TEXT,
      project: s.project ?? '',
      folder: s.folder ?? '',
      providerId: 'claude',
      status: 'idle',
      idleMs,
      rssBytes: null,
      searchText: s.lastPrompt ?? '',
      lastActivity,
      ageText: formatIdle(idleMs),
      sizeBytes: s.sizeBytes,
      sizeText: formatSize(s.sizeBytes),
      sizeTitle: sizeParts(s),
      archived: s.archived,
      appText: s.inClaudeApp ? 'có trong app Claude' : '',
      cleanable: s.inClaudeApp === false,
      cleanBlock: cleanBlock(s),
      command: resumeCommand(s.sessionId, s.cwd),
    };
  });
}

const OPTIONAL_TEXT = ['title', 'lastPrompt', 'cwd', 'project', 'folder'] as const;

/** The `sessions` of a pastSessions message; malformed entries and fields dropped. */
export function parsePastSessions(raw: unknown): PastSession[] {
  if (!Array.isArray(raw)) return [];
  const out: PastSession[] = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    if (typeof r.sessionId !== 'string' || !r.sessionId) continue;
    if (typeof r.updatedAt !== 'number' || typeof r.sizeBytes !== 'number') continue;
    const bytes = (v: unknown) => (typeof v === 'number' && v >= 0 ? v : 0);
    const s: PastSession = {
      sessionId: r.sessionId,
      updatedAt: r.updatedAt,
      sizeBytes: r.sizeBytes,
      transcriptBytes: bytes(r.transcriptBytes),
      sideBytes: bytes(r.sideBytes),
      historyBytes: bytes(r.historyBytes),
      archived: r.archived === true,
    };
    if (typeof r.inClaudeApp === 'boolean') s.inClaudeApp = r.inClaudeApp;
    for (const key of OPTIONAL_TEXT) {
      const value = r[key];
      if (typeof value === 'string' && value) s[key] = value;
    }
    if (typeof r.lastActivity === 'number') s.lastActivity = r.lastActivity;
    out.push(s);
  }
  return out;
}

/** Picked rows as the Bỏ vào Thùng rác confirm (DeleteArchivedModal) lists them. */
export function trashTargets(rows: PastRow[]): ArchivedSession[] {
  return rows
    .filter((r) => r.cleanable)
    .map((r) => ({
      sessionId: r.sessionId,
      provider: 'claude' as const,
      name: r.titleKnown ? r.name : r.folder || r.sessionId,
      folder: r.folder,
      archivedAt: 0,
    }));
}

const TRASH_REFUSAL: Record<string, string> = {
  in_app: 'có trong app Claude nên em không đụng',
  live: 'đang chạy lại nên không xóa',
  unknown: 'không còn trong danh sách',
  failed: 'lỗi khi bỏ vào Thùng rác',
};

/** The reply to trashPastSessions, said plainly. */
export function pastTrashResultText(r: {
  total: number;
  ok: number;
  items: number;
  refused: Record<string, number>;
}): string {
  const entries = Object.entries(r.refused).filter(([, n]) => n > 0);
  const reasons = entries.map(([k, n]) => `${n} phiên ${TRASH_REFUSAL[k] ?? 'lỗi khác'}`);
  if (r.ok === 0) {
    return entries.every(([k]) => k === 'failed')
      ? `Không xóa được ${r.total} phiên, anh thử lại sau.`
      : `Không xóa phiên nào: ${reasons.join('; ')}.`;
  }
  if (reasons.length === 0) {
    return `Đã bỏ ${r.ok} phiên vào Thùng rác (${r.items} mục). Mở Thùng rác để lấy lại nếu cần.`;
  }
  return `Đã bỏ ${r.ok}/${r.total} phiên vào Thùng rác (${r.items} mục). ${reasons.join('; ')}.`;
}
