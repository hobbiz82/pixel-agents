/**
 * mptl fork: ended Claude sessions found on disk, for the "Đã kết thúc" tab of
 * the Phiên table — whether or not the page archived them — so anh can review
 * old work and decide what to clean up. Listing is read-only. The one action,
 * trashPastSessions, moves an ended session's history to the macOS Trash
 * through sessionTrash.ts (Finder can put it back), and only for a session the
 * Claude app does not list (anh's choice Q4, 2026-11-28): 234 of 289 transcripts
 * measured that day are in the app's own list under ~/Library/Application
 * Support/Claude/claude-code-sessions, and what the app does with an entry whose
 * transcript is gone was not known.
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
import { type FileHandle, lstat, open, readdir, readFile, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import type { AgentStateStore } from './agentStateStore.js';
import { PAST_SESSION_PROMPT_MAX_CHARS, PAST_SESSIONS_MAX } from './constants.js';
import { CONVERSATION_TITLE_SCAN_BYTES } from './providers/hook/claude/constants.js';
import { clip, titlesIn } from './providers/hook/claude/conversationTitle.js';
import { type ArchiveIO, defaultArchiveIO, foldArchiveLog } from './sessionArchive.js';
import { lastActivityFromText } from './sessionMeta.js';
import { projectOfCwd } from './sessionProject.js';
import { defaultTrashIO, MAX_TRASH, trashArchived, type TrashIO } from './sessionTrash.js';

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
  /** What a clean-up frees: transcriptBytes + sideBytes + historyBytes. */
  sizeBytes: number;
  /** Transcript bytes (every copy, when one session is filed twice). */
  transcriptBytes: number;
  /** The side folder(s) <dir>/<id>/ (sub-agents, tool output). */
  sideBytes: number;
  /** ~/.claude/file-history/<id>/ (backups of files it edited). */
  historyBytes: number;
  /** In the page's archive log. */
  archived: boolean;
  /** The Claude app lists it; absent = its list could not be read. */
  inClaudeApp?: boolean;
}

export interface PastSessionsIO {
  listTranscripts(): Promise<TranscriptFile[]>;
  readSummary(file: string): Promise<TranscriptSummary>;
  /** Bytes under the transcript's side folder (<file without .jsonl>/). */
  sideBytes(file: string): Promise<number>;
  historyBytes(sessionId: string): Promise<number>;
  /** Transcript ids the Claude app lists; null = its list could not be read. */
  claudeAppIds(): Promise<Set<string> | null>;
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

/** One session as the last scan saw it (all its copies folded). */
interface Indexed {
  sessionId: string;
  /** Newest copy. */
  file: TranscriptFile;
  summary: TranscriptSummary;
  files: string[];
  transcriptBytes: number;
  sideBytes: number;
  historyBytes: number;
}

interface Scan {
  sessions: Indexed[];
  appIds: Set<string> | null;
}

export class PastSessionIndex {
  private readonly cache = new Map<
    string,
    { size: number; mtimeMs: number; summary: TranscriptSummary; sideBytes: number }
  >();
  /** File history bytes by session, with the newest copy's stamp they were read at. */
  private readonly history = new Map<string, { stamp: string; bytes: number }>();
  private inflight: Promise<Scan> | null = null;
  private last: Scan = { sessions: [], appIds: null };

  constructor(private readonly io: PastSessionsIO) {}

  /** Transcripts whose summary is remembered (for tests and diagnostics). */
  cachedCount(): number {
    return this.cache.size;
  }

  /** Every transcript copy of a session, as the last scan found them. */
  files(sessionId: string): string[] {
    return this.last.sessions.find((s) => s.sessionId === sessionId)?.files ?? [];
  }

  /** One scan at a time: a second request while one runs gets the same result. */
  private refresh(): Promise<Scan> {
    this.inflight ??= this.scan().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async scan(): Promise<Scan> {
    const files = await this.io.listTranscripts();
    const seen = new Set<string>();
    const byId = new Map<string, Indexed>();
    for (const file of files) {
      const sessionId = path.basename(file.path, '.jsonl');
      if (!SESSION_ID_PATTERN.test(sessionId)) continue;
      seen.add(file.path);
      let hit = this.cache.get(file.path);
      if (!hit || hit.size !== file.size || hit.mtimeMs !== file.mtimeMs) {
        // Sequential on purpose: one transcript's windows in memory at a time.
        const summary = await this.io.readSummary(file.path).catch(() => ({}));
        const sideBytes = await this.io.sideBytes(file.path).catch(() => 0);
        hit = { size: file.size, mtimeMs: file.mtimeMs, summary, sideBytes };
        this.cache.set(file.path, hit);
      }
      const prev = byId.get(sessionId);
      const newest = !prev || file.mtimeMs > prev.file.mtimeMs;
      byId.set(sessionId, {
        sessionId,
        file: newest ? file : prev.file,
        summary: newest ? hit.summary : prev.summary,
        files: [...(prev?.files ?? []), file.path],
        transcriptBytes: (prev?.transcriptBytes ?? 0) + file.size,
        sideBytes: (prev?.sideBytes ?? 0) + hit.sideBytes,
        historyBytes: 0,
      });
    }
    for (const p of this.cache.keys()) if (!seen.has(p)) this.cache.delete(p);
    for (const s of byId.values()) {
      const stamp = `${s.file.path}:${s.file.size}:${s.file.mtimeMs}`;
      let h = this.history.get(s.sessionId);
      if (!h || h.stamp !== stamp) {
        h = { stamp, bytes: await this.io.historyBytes(s.sessionId).catch(() => 0) };
        this.history.set(s.sessionId, h);
      }
      s.historyBytes = h.bytes;
    }
    for (const id of this.history.keys()) if (!byId.has(id)) this.history.delete(id);
    const appIds = await this.io.claudeAppIds().catch(() => null);
    this.last = { sessions: [...byId.values()], appIds };
    return this.last;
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
    const { sessions, appIds } = await this.refresh();
    const rows: PastSession[] = [];
    for (const s of sessions) {
      if (opts.liveIds.has(s.sessionId)) continue;
      const row: PastSession = {
        sessionId: s.sessionId,
        ...s.summary,
        updatedAt: s.file.mtimeMs,
        sizeBytes: s.transcriptBytes + s.sideBytes + s.historyBytes,
        transcriptBytes: s.transcriptBytes,
        sideBytes: s.sideBytes,
        historyBytes: s.historyBytes,
        archived: opts.archivedIds.has(s.sessionId),
      };
      if (appIds) row.inClaudeApp = appIds.has(s.sessionId);
      const project = projectOfCwd(s.summary.cwd);
      if (project) row.project = project;
      const folder = s.summary.cwd ? path.basename(s.summary.cwd.replace(/\/+$/, '')) : '';
      if (folder) row.folder = folder;
      rows.push(row);
    }
    rows.sort((a, b) => (b.lastActivity ?? b.updatedAt) - (a.lastActivity ?? a.updatedAt));
    return { sessions: rows.slice(0, opts.max ?? PAST_SESSIONS_MAX), total: rows.length };
  }
}

/** Bytes under `p`, symlinks not followed; 0 when missing or unreadable. */
async function treeBytes(p: string): Promise<number> {
  let st;
  try {
    st = await lstat(p);
  } catch {
    return 0;
  }
  if (st.isSymbolicLink()) return 0;
  if (st.isFile()) return st.size;
  if (!st.isDirectory()) return 0;
  let total = 0;
  for (const name of await readdir(p).catch(() => [] as string[])) {
    total += await treeBytes(path.join(p, name));
  }
  return total;
}

const CLI_SESSION_ID = /"cliSessionId"\s*:\s*"([0-9a-fA-F-]{36})"/;

/**
 * The Claude app's own session list: one JSON per session under
 * claude-code-sessions/<account>/<org>/, naming its transcript `cliSessionId`.
 * Each file is read again only when its size or mtime changed. Missing folder =
 * no app, nothing listed. Anything unreadable = null, so a clean-up refuses
 * rather than guessing.
 */
function claudeAppReader(root: string): () => Promise<Set<string> | null> {
  const cache = new Map<string, { size: number; mtimeMs: number; id: string | null }>();
  return async () => {
    try {
      const st = await lstat(root);
      if (!st.isDirectory()) return null;
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === 'ENOENT' ? new Set() : null;
    }
    const ids = new Set<string>();
    const seen = new Set<string>();
    const walk = async (dir: string): Promise<void> => {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
          await walk(p);
          continue;
        }
        if (!e.isFile() || !e.name.endsWith('.json')) continue;
        seen.add(p);
        const st = await stat(p);
        let hit = cache.get(p);
        if (!hit || hit.size !== st.size || hit.mtimeMs !== st.mtimeMs) {
          const id = CLI_SESSION_ID.exec(await readFile(p, 'utf8'))?.[1]?.toLowerCase() ?? null;
          hit = { size: st.size, mtimeMs: st.mtimeMs, id };
          cache.set(p, hit);
        }
        if (hit.id) ids.add(hit.id);
      }
    };
    try {
      await walk(root);
    } catch {
      return null;
    }
    for (const p of cache.keys()) if (!seen.has(p)) cache.delete(p);
    return ids;
  };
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
    sideBytes: (file) => treeBytes(file.replace(/\.jsonl$/, '')),
    historyBytes: (id) => treeBytes(path.join(home, '.claude', 'file-history', id)),
    claudeAppIds: claudeAppReader(
      path.join(home, 'Library', 'Application Support', 'Claude', 'claude-code-sessions'),
    ),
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

/**
 * Move ended sessions the Claude app does not list to the macOS Trash (anh
 * confirmed by typing the count). Each id is checked again on a fresh scan:
 * a UUID, an ended session (no character runs it), and listed by the Claude
 * app = refused (`in_app`; also when the app's list cannot be read). Then
 * sessionTrash.trashArchived does what Bỏ vào Thùng rác does for archived
 * sessions: refuses if it runs again, moves transcript + side folder + file
 * history (exact paths, no symlinks), logs `deleted`. At most MAX_TRASH ids.
 */
export async function trashPastSessions(
  rawIds: unknown,
  send: (msg: Record<string, unknown>) => void,
  store: AgentStateStore,
  archiveIO: ArchiveIO = defaultArchiveIO(),
  trashIO: TrashIO = defaultTrashIO(),
): Promise<void> {
  const ids = Array.isArray(rawIds)
    ? [...new Set(rawIds.filter((x): x is string => typeof x === 'string'))].slice(0, MAX_TRASH)
    : [];
  const home = os.homedir();
  let ok = 0;
  let items = 0;
  const refused: Record<string, number> = {};
  const refuse = (reason: string) => {
    refused[reason] = (refused[reason] ?? 0) + 1;
  };
  try {
    const live = new Set<string>();
    for (const agent of store.values()) if (agent.sessionId) live.add(agent.sessionId);
    const index = pastSessionIndexFor(home);
    const { sessions } = await index.list({
      liveIds: new Set(),
      archivedIds: new Set(),
      max: Infinity,
    });
    const byId = new Map(sessions.map((s) => [s.sessionId, s]));
    for (const id of ids) {
      const row = SESSION_ID_PATTERN.test(id) ? byId.get(id) : undefined;
      if (!row) {
        refuse('unknown');
        continue;
      }
      if (live.has(id)) {
        refuse('live');
        continue;
      }
      if (row.inClaudeApp !== false) {
        refuse('in_app');
        continue;
      }
      let moved = 0;
      let failure: string | null = null;
      for (const file of index.files(id)) {
        const out = await trashArchived(
          { sessionId: id, provider: 'claude', file, cwd: row.cwd, archivedAt: trashIO.now() },
          home,
          trashIO,
        );
        if (out.ok) moved += out.items;
        else failure = out.reason;
      }
      if (failure) {
        refuse(failure);
      } else {
        ok++;
      }
      items += moved;
    }
    console.log(`[Pixel Agents] Trash ended sessions: ${ok}/${ids.length} moved, ${items} items`);
    send({ type: 'pastSessionsTrashed', total: ids.length, ok, items, refused });
  } catch (err) {
    console.error('[Pixel Agents] trashPastSessions failed:', err);
    send({
      type: 'pastSessionsTrashed',
      total: ids.length,
      ok,
      items,
      refused: {
        ...refused,
        failed: ids.length - ok - Object.values(refused).reduce((a, b) => a + b, 0),
      },
    });
  }
  await sendPastSessions(send, store, archiveIO);
  try {
    store.broadcast({
      type: 'archivedSessions',
      sessions: foldArchiveLog(await archiveIO.readLog()),
    });
  } catch {
    // the archived tab refreshes on its next change
  }
}
