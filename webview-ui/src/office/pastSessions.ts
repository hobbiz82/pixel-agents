/**
 * mptl fork: ended Claude sessions as rows of the Phiên table's "Đã kết thúc"
 * tab. The server reads them from the transcripts (server/src/pastSessions.ts)
 * and sends them only to a tokened office; this turns them into rows the
 * shared table model (sessionTable.ts) filters, sorts and groups. Pure.
 */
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
  sizeBytes: number;
  archived: boolean;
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
  archived: boolean;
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
      archived: s.archived,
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
    const s: PastSession = {
      sessionId: r.sessionId,
      updatedAt: r.updatedAt,
      sizeBytes: r.sizeBytes,
      archived: r.archived === true,
    };
    for (const key of OPTIONAL_TEXT) {
      const value = r[key];
      if (typeof value === 'string' && value) s[key] = value;
    }
    if (typeof r.lastActivity === 'number') s.lastActivity = r.lastActivity;
    out.push(s);
  }
  return out;
}
