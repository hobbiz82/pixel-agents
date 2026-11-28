/**
 * mptl fork: ended Claude sessions found on disk, for the "Đã kết thúc" tab of
 * the Phiên table — whether or not the page archived them — so anh can review
 * old work and decide what to clean up. Read-only: nothing here writes, moves
 * or stops anything.
 *
 * A transcript is ~/.claude/projects/<dir>/<sessionId>.jsonl. Only its head and
 * tail are read (CONVERSATION_TITLE_SCAN_BYTES each, the windows upstream's
 * conversationTitle uses): measured 2026-11-28 on 287 transcripts (2.8 GB),
 * the two windows found every title, last prompt and cwd that a full read
 * found, in 0.6 s instead of 9.5 s. The index keeps each summary with the size
 * and mtime it was read at, so a later listing re-reads only changed files.
 *
 * The list carries folder paths (the cwd, for the resume command), so it goes
 * only to the connection that asked, and only a tokened one asks: the
 * read-only gate in handleClientMessage refuses `requestPastSessions` first.
 */
import { type FileHandle, open, readdir, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import type { AgentStateStore } from './agentStateStore.js';
import { PAST_SESSION_PROMPT_MAX_CHARS, PAST_SESSIONS_MAX } from './constants.js';
import { CONVERSATION_TITLE_SCAN_BYTES } from './providers/hook/claude/constants.js';
import { clip, titlesIn } from './providers/hook/claude/conversationTitle.js';
import { type ArchiveIO, defaultArchiveIO, foldArchiveLog } from './sessionArchive.js';
import { lastActivityFromText } from './sessionMeta.js';
import { projectOfCwd } from './sessionProject.js';

/** What a transcript records about its session; a field is absent when not recorded. */
export interface TranscriptSummary {
  /** `custom-title` (anh's /rename), else `ai-title`. Never the prompt. */
  title?: string;
  /** Newest `last-prompt` record, one line, clipped. */
  lastPrompt?: string;
  /** Folder the session ran in: where `claude --resume` finds it. */
  cwd?: string;
  /** Time of the last user/assistant line (ms). */
  lastActivity?: number;
}

export interface TranscriptFile {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface PastSession extends TranscriptSummary {
  sessionId: string;
  /** Repo name (a worktree folds into its repo), from the cwd. */
  project?: string;
  /** Last part of the cwd. */
  folder?: string;
  /** Newest transcript mtime (ms). */
  updatedAt: number;
  /** Transcript bytes on disk (every copy, when one session is filed twice). */
  sizeBytes: number;
  /** In the page's archive log. */
  archived: boolean;
}

export interface PastSessionsIO {
  listTranscripts(): Promise<TranscriptFile[]>;
  readSummary(file: string): Promise<TranscriptSummary>;
}

/** A Claude session id: a UUID (anything else in a project dir is not a session). */
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function firstCwd(chunk: string): string | undefined {
  for (const line of chunk.split('\n')) {
    if (!line.includes('"cwd"')) continue;
    try {
      const r = JSON.parse(line) as { cwd?: unknown };
      if (typeof r.cwd === 'string' && r.cwd) return r.cwd;
    } catch {
      // a line cut by the window's edge
    }
  }
  return undefined;
}

/**
 * Summary of a transcript from its tail and (for a file bigger than one
 * window) its head. Newest wins for title and prompt, so the tail is asked
 * first; the cwd is the session's first one (the dir Claude filed it under).
 */
export function summarizeTranscript(tail: string, head: string | null): TranscriptSummary {
  const late = titlesIn(tail);
  const early = head ? titlesIn(head) : {};
  const out: TranscriptSummary = {};
  const title = late.custom ?? early.custom ?? late.ai ?? early.ai;
  if (title) out.title = clip(title);
  const prompt = late.prompt ?? early.prompt;
  if (prompt) out.lastPrompt = clip(prompt, PAST_SESSION_PROMPT_MAX_CHARS);
  const cwd = (head ? firstCwd(head) : undefined) ?? firstCwd(tail);
  if (cwd) out.cwd = cwd;
  const at = lastActivityFromText(tail) ?? (head ? lastActivityFromText(head) : undefined);
  if (at !== undefined) out.lastActivity = at;
  return out;
}

async function readAt(fh: FileHandle, start: number, end: number): Promise<string> {
  const buf = Buffer.alloc(end - start);
  const { bytesRead } = await fh.read(buf, 0, buf.length, start);
  return buf.toString('utf8', 0, bytesRead);
}

/** Reads at most two windows of the file; an unreadable file records nothing. */
export async function readTranscriptSummary(file: string): Promise<TranscriptSummary> {
  let fh: FileHandle;
  try {
    fh = await open(file, 'r');
  } catch {
    return {};
  }
  try {
    const { size } = await fh.stat();
    const w = CONVERSATION_TITLE_SCAN_BYTES;
    const tail = await readAt(fh, Math.max(0, size - w), size);
    const head = size > w ? await readAt(fh, 0, w) : null;
    return summarizeTranscript(tail, head);
  } catch {
    return {};
  } finally {
    await fh.close();
  }
}

interface Indexed {
  sessionId: string;
  file: TranscriptFile;
  summary: TranscriptSummary;
}

export class PastSessionIndex {
  private readonly cache = new Map<
    string,
    { size: number; mtimeMs: number; summary: TranscriptSummary }
  >();
  private inflight: Promise<Indexed[]> | null = null;

  constructor(private readonly io: PastSessionsIO) {}

  /** Transcripts whose summary is remembered (for tests and diagnostics). */
  cachedCount(): number {
    return this.cache.size;
  }

  /** One scan at a time: a second request while one runs gets the same result. */
  private refresh(): Promise<Indexed[]> {
    this.inflight ??= this.scan().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async scan(): Promise<Indexed[]> {
    const files = await this.io.listTranscripts();
    const seen = new Set<string>();
    const out: Indexed[] = [];
    for (const file of files) {
      const sessionId = path.basename(file.path, '.jsonl');
      if (!SESSION_ID_PATTERN.test(sessionId)) continue;
      seen.add(file.path);
      const hit = this.cache.get(file.path);
      let summary: TranscriptSummary;
      if (hit && hit.size === file.size && hit.mtimeMs === file.mtimeMs) {
        summary = hit.summary;
      } else {
        // Sequential on purpose: one transcript's windows in memory at a time.
        summary = await this.io.readSummary(file.path).catch(() => ({}));
        this.cache.set(file.path, { size: file.size, mtimeMs: file.mtimeMs, summary });
      }
      out.push({ sessionId, file, summary });
    }
    for (const p of this.cache.keys()) if (!seen.has(p)) this.cache.delete(p);
    return out;
  }

  /**
   * Ended sessions, latest activity first, at most `max`; `total` counts every
   * one. A session a character is running (`liveIds`) is left out. One session
   * filed under two project dirs is one row: the newest copy's summary, the
   * sizes of all copies added.
   */
  async list(opts: {
    liveIds: ReadonlySet<string>;
    archivedIds: ReadonlySet<string>;
    max?: number;
  }): Promise<{ sessions: PastSession[]; total: number }> {
    const byId = new Map<string, PastSession>();
    for (const { sessionId, file, summary } of await this.refresh()) {
      if (opts.liveIds.has(sessionId)) continue;
      const prev = byId.get(sessionId);
      if (prev && prev.updatedAt >= file.mtimeMs) {
        prev.sizeBytes += file.size;
        continue;
      }
      const row: PastSession = {
        sessionId,
        ...summary,
        updatedAt: file.mtimeMs,
        sizeBytes: file.size + (prev?.sizeBytes ?? 0),
        archived: opts.archivedIds.has(sessionId),
      };
      const project = projectOfCwd(summary.cwd);
      if (project) row.project = project;
      const folder = summary.cwd ? path.basename(summary.cwd.replace(/\/+$/, '')) : '';
      if (folder) row.folder = folder;
      byId.set(sessionId, row);
    }
    const all = [...byId.values()].sort(
      (a, b) => (b.lastActivity ?? b.updatedAt) - (a.lastActivity ?? a.updatedAt),
    );
    return { sessions: all.slice(0, opts.max ?? PAST_SESSIONS_MAX), total: all.length };
  }
}

/** Every `<home>/.claude/projects/<dir>/*.jsonl` (side folders of sub-agents are not entered). */
export function defaultPastSessionsIO(home: string = os.homedir()): PastSessionsIO {
  const root = path.join(home, '.claude', 'projects');
  return {
    listTranscripts: async () => {
      const out: TranscriptFile[] = [];
      let dirs: string[];
      try {
        dirs = await readdir(root);
      } catch {
        return out;
      }
      for (const dir of dirs) {
        let names: string[];
        try {
          names = await readdir(path.join(root, dir));
        } catch {
          continue; // a file, or removed between the two readdirs
        }
        for (const name of names) {
          if (!name.endsWith('.jsonl')) continue;
          const file = path.join(root, dir, name);
          try {
            const st = await stat(file);
            if (st.isFile()) out.push({ path: file, size: st.size, mtimeMs: st.mtimeMs });
          } catch {
            // gone between the listing and the stat
          }
        }
      }
      return out;
    },
    readSummary: readTranscriptSummary,
  };
}

/** One index per home, shared by every office connected to this server. */
const indexes = new Map<string, PastSessionIndex>();

export function pastSessionIndexFor(home: string = os.homedir()): PastSessionIndex {
  let index = indexes.get(home);
  if (!index) {
    index = new PastSessionIndex(defaultPastSessionsIO(home));
    indexes.set(home, index);
  }
  return index;
}

/** Tests only: forget every index. */
export function resetPastSessionIndexes(): void {
  indexes.clear();
}

/**
 * Answer `requestPastSessions` to the connection that asked (never a
 * broadcast: read-only offices must not get folder paths).
 */
export async function sendPastSessions(
  send: (msg: Record<string, unknown>) => void,
  store: AgentStateStore,
  archiveIO: ArchiveIO = defaultArchiveIO(),
): Promise<void> {
  try {
    const liveIds = new Set<string>();
    for (const agent of store.values()) if (agent.sessionId) liveIds.add(agent.sessionId);
    const archived = foldArchiveLog(await archiveIO.readLog().catch(() => []));
    const archivedIds = new Set(archived.map((e) => e.sessionId));
    const { sessions, total } = await pastSessionIndexFor().list({ liveIds, archivedIds });
    send({ type: 'pastSessions', sessions, total });
  } catch (err) {
    console.error('[Pixel Agents] pastSessions failed:', err);
    send({ type: 'pastSessions', sessions: [], total: 0, failed: true });
  }
}
