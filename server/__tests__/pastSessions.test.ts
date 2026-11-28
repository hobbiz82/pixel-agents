/**
 * mptl fork: the list of ended Claude sessions (server/src/pastSessions.ts) and
 * the transcript title reader it shares with upstream (conversationTitle.ts).
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgentStateStore } from '../src/agentStateStore.js';
import { type ClientMessageContext, handleClientMessage } from '../src/clientMessageHandler.js';
import {
  PastSessionIndex,
  type PastSessionsIO,
  readTranscriptSummary,
  resetPastSessionIndexes,
  summarizeTranscript,
  type TranscriptFile,
  type TranscriptSummary,
} from '../src/pastSessions.js';
import { CONVERSATION_TITLE_SCAN_BYTES } from '../src/providers/hook/claude/constants.js';
import { conversationTitle } from '../src/providers/hook/claude/conversationTitle.js';
import type { ArchiveIO, ArchiveLogEvent } from '../src/sessionArchive.js';
import type { TrashIO } from '../src/sessionTrash.js';
import type { AgentState } from '../src/types.js';

/** The handler answers asynchronously; wait for the answer, not a fixed time. */
const until = (ready: () => boolean) =>
  vi.waitFor(
    () => {
      if (!ready()) throw new Error('still waiting');
    },
    { timeout: 5000, interval: 10 },
  );

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const ID_C = '33333333-3333-4333-8333-333333333333';

const line = (r: Record<string, unknown>) => JSON.stringify(r);
const user = (cwd: string, ts: string) =>
  line({ type: 'user', cwd, timestamp: ts, message: { role: 'user', content: 'hi' } });
const assistant = (ts: string) =>
  line({ type: 'assistant', timestamp: ts, message: { role: 'assistant', content: [] } });

describe('summarizeTranscript', () => {
  it('reads the newest title, the newest last prompt, the first cwd and the last activity', () => {
    const text = [
      user('/Users/seb/my-project/mptl-kho', '2026-11-01T01:00:00.000Z'),
      line({ type: 'custom-title', customTitle: 'Cũ', sessionId: ID_A }),
      line({ type: 'last-prompt', lastPrompt: 'câu đầu', sessionId: ID_A }),
      assistant('2026-11-02T03:04:05.000Z'),
      line({ type: 'custom-title', customTitle: 'Kho · Đơn hàng', sessionId: ID_A }),
      line({ type: 'last-prompt', lastPrompt: 'sửa lỗi tồn kho âm', sessionId: ID_A }),
      line({ type: 'mode', mode: 'x' }),
    ].join('\n');
    const s = summarizeTranscript(text, null);
    expect(s).toEqual({
      title: 'Kho · Đơn hàng',
      lastPrompt: 'sửa lỗi tồn kho âm',
      cwd: '/Users/seb/my-project/mptl-kho',
      lastActivity: Date.parse('2026-11-02T03:04:05.000Z'),
    });
  });

  it('a /rename (custom-title) wins over the generated ai-title', () => {
    const text = [
      line({ type: 'custom-title', customTitle: 'Tên anh đặt' }),
      line({ type: 'ai-title', aiTitle: 'Tên máy đặt' }),
    ].join('\n');
    expect(summarizeTranscript(text, null).title).toBe('Tên anh đặt');
    expect(summarizeTranscript(line({ type: 'ai-title', aiTitle: 'Máy' }), null).title).toBe('Máy');
  });

  it('leaves out what the transcript does not record, and survives junk lines', () => {
    const s = summarizeTranscript('not json\n{"type":"custom-title","customTitle":"   "}\n{', null);
    expect(s).toEqual({});
  });

  it('the title is never the last prompt: they are separate columns', () => {
    const s = summarizeTranscript(line({ type: 'last-prompt', lastPrompt: 'chỉ có prompt' }), null);
    expect(s.title).toBeUndefined();
    expect(s.lastPrompt).toBe('chỉ có prompt');
  });

  it('a title found only in the head still counts; the tail one wins when both exist', () => {
    const head = [
      user('/a/b', '2026-11-01T00:00:00.000Z'),
      line({ type: 'custom-title', customTitle: 'Đầu' }),
    ].join('\n');
    expect(summarizeTranscript('{"type":"mode"}', head).title).toBe('Đầu');
    expect(summarizeTranscript(line({ type: 'custom-title', customTitle: 'Cuối' }), head)).toEqual(
      expect.objectContaining({ title: 'Cuối', cwd: '/a/b' }),
    );
  });

  it('clips a long prompt to one line', () => {
    const s = summarizeTranscript(
      line({ type: 'last-prompt', lastPrompt: `dòng 1\n\ndòng 2 ${'x'.repeat(500)}` }),
      null,
    );
    expect(s.lastPrompt?.startsWith('dòng 1 dòng 2 ')).toBe(true);
    expect(s.lastPrompt!.length).toBeLessThanOrEqual(200);
    expect(s.lastPrompt!.endsWith('…')).toBe(true);
  });
});

describe('readTranscriptSummary (reads only the head and the tail)', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'past-sessions-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('finds the cwd and title at the start and the prompt at the end of a big file', async () => {
    const file = path.join(dir, `${ID_A}.jsonl`);
    const filler = line({ type: 'attachment', data: 'y'.repeat(1000) });
    const middle = Array.from(
      { length: Math.ceil((3 * CONVERSATION_TITLE_SCAN_BYTES) / filler.length) },
      () => filler,
    );
    fs.writeFileSync(
      file,
      [
        user('/Users/seb/my-project/pixel-agents', '2026-10-01T00:00:00.000Z'),
        line({ type: 'custom-title', customTitle: 'Pixel · RAM' }),
        // a title in the middle is past both windows: not seen
        ...middle.slice(0, middle.length / 2),
        line({ type: 'custom-title', customTitle: 'Giữa' }),
        ...middle.slice(middle.length / 2),
        assistant('2026-10-05T00:00:00.000Z'),
        line({ type: 'last-prompt', lastPrompt: 'thêm bảng phiên cũ' }),
        '',
      ].join('\n'),
    );
    expect(fs.statSync(file).size).toBeGreaterThan(3 * CONVERSATION_TITLE_SCAN_BYTES);
    expect(await readTranscriptSummary(file)).toEqual({
      title: 'Pixel · RAM',
      lastPrompt: 'thêm bảng phiên cũ',
      cwd: '/Users/seb/my-project/pixel-agents',
      lastActivity: Date.parse('2026-10-05T00:00:00.000Z'),
    });
  });

  it('a missing file reads as nothing recorded', async () => {
    expect(await readTranscriptSummary(path.join(dir, 'nope.jsonl'))).toEqual({});
  });

  it('conversationTitle keeps upstream naming: rename, then ai title, then last prompt', () => {
    const file = path.join(dir, `${ID_B}.jsonl`);
    fs.writeFileSync(file, line({ type: 'last-prompt', lastPrompt: 'chỉ prompt' }) + '\n');
    expect(conversationTitle(file)).toBe('chỉ prompt');
    fs.appendFileSync(file, line({ type: 'custom-title', customTitle: 'Đã đặt tên' }) + '\n');
    expect(conversationTitle(file)).toBe('Đã đặt tên');
  });
});

describe('PastSessionIndex', () => {
  let files: TranscriptFile[];
  let summaries: Record<string, TranscriptSummary>;
  let reads: string[];
  let io: PastSessionsIO;
  let appIds: Set<string> | null;

  beforeEach(() => {
    files = [
      { path: `/p/-a/${ID_A}.jsonl`, size: 1000, mtimeMs: 3_000 },
      { path: `/p/-b/${ID_B}.jsonl`, size: 5000, mtimeMs: 1_000 },
      { path: `/p/-c/${ID_C}.jsonl`, size: 200, mtimeMs: 2_000 },
    ];
    summaries = {
      [`/p/-a/${ID_A}.jsonl`]: { title: 'A', cwd: '/w/repo-a', lastActivity: 2_500 },
      [`/p/-b/${ID_B}.jsonl`]: { lastPrompt: 'b prompt', cwd: '/w/repo-b/.claude/worktrees/x' },
      [`/p/-c/${ID_C}.jsonl`]: {},
    };
    reads = [];
    appIds = new Set([ID_A]);
    io = {
      listTranscripts: async () => files,
      readSummary: async (p) => {
        reads.push(p);
        return summaries[p] ?? {};
      },
      sideBytes: async (p) => (p === `/p/-a/${ID_A}.jsonl` ? 70 : 0),
      historyBytes: async (id) => (id === ID_A ? 30 : id === ID_B ? 5 : 0),
      claudeAppIds: async () => appIds,
    };
  });

  it('size is what a clean-up frees: transcript, side folder and file history', async () => {
    const out = await new PastSessionIndex(io).list({ liveIds: new Set(), archivedIds: new Set() });
    expect(out.sessions[0]).toEqual(
      expect.objectContaining({
        sizeBytes: 1100,
        transcriptBytes: 1000,
        sideBytes: 70,
        historyBytes: 30,
      }),
    );
  });

  it('marks whether the Claude app lists the session; unreadable list = not known', async () => {
    const index = new PastSessionIndex(io);
    let out = await index.list({ liveIds: new Set(), archivedIds: new Set() });
    const inApp = (id: string) => out.sessions.find((x) => x.sessionId === id)?.inClaudeApp;
    expect(inApp(ID_A)).toBe(true);
    expect(inApp(ID_B)).toBe(false);
    appIds = null;
    out = await index.list({ liveIds: new Set(), archivedIds: new Set() });
    expect(inApp(ID_A)).toBeUndefined();
    expect(inApp(ID_B)).toBeUndefined();
  });

  it('file history is counted once for a session filed twice', async () => {
    files.push({ path: `/p/-z/${ID_B}.jsonl`, size: 300, mtimeMs: 4_000 });
    const out = await new PastSessionIndex(io).list({ liveIds: new Set(), archivedIds: new Set() });
    const b = out.sessions.find((s) => s.sessionId === ID_B);
    expect(b).toEqual(
      expect.objectContaining({ transcriptBytes: 5300, historyBytes: 5, sizeBytes: 5305 }),
    );
  });

  it('files() names every copy of a session from the last scan', async () => {
    files.push({ path: `/p/-z/${ID_B}.jsonl`, size: 300, mtimeMs: 4_000 });
    const index = new PastSessionIndex(io);
    await index.list({ liveIds: new Set(), archivedIds: new Set() });
    expect(index.files(ID_B).sort()).toEqual([`/p/-b/${ID_B}.jsonl`, `/p/-z/${ID_B}.jsonl`]);
    expect(index.files('nope')).toEqual([]);
  });

  it('lists ended sessions newest activity first, with project, folder and size', async () => {
    const index = new PastSessionIndex(io);
    const out = await index.list({ liveIds: new Set(), archivedIds: new Set([ID_C]) });
    expect(out.total).toBe(3);
    expect(out.sessions.map((s) => s.sessionId)).toEqual([ID_A, ID_C, ID_B]);
    expect(out.sessions[0]).toEqual({
      sessionId: ID_A,
      title: 'A',
      cwd: '/w/repo-a',
      project: 'repo-a',
      folder: 'repo-a',
      lastActivity: 2_500,
      updatedAt: 3_000,
      sizeBytes: 1100,
      transcriptBytes: 1000,
      sideBytes: 70,
      historyBytes: 30,
      archived: false,
      inClaudeApp: true,
    });
    expect(out.sessions[2]).toEqual(
      expect.objectContaining({ project: 'repo-b', folder: 'x', lastPrompt: 'b prompt' }),
    );
    expect(out.sessions[1].archived).toBe(true);
  });

  it('leaves out sessions a character in the office is running', async () => {
    const index = new PastSessionIndex(io);
    const out = await index.list({ liveIds: new Set([ID_A]), archivedIds: new Set() });
    expect(out.sessions.map((s) => s.sessionId)).toEqual([ID_C, ID_B]);
    expect(out.total).toBe(2);
  });

  it('re-reads only transcripts whose size or mtime changed, and forgets removed ones', async () => {
    const index = new PastSessionIndex(io);
    await index.list({ liveIds: new Set(), archivedIds: new Set() });
    expect(reads).toHaveLength(3);
    reads = [];
    await index.list({ liveIds: new Set(), archivedIds: new Set() });
    expect(reads).toEqual([]);
    files = [{ ...files[0], size: 1200 }, files[1]];
    const out = await index.list({ liveIds: new Set(), archivedIds: new Set() });
    expect(reads).toEqual([`/p/-a/${ID_A}.jsonl`]);
    expect(out.sessions.map((s) => s.sessionId)).toEqual([ID_A, ID_B]);
    expect(index.cachedCount()).toBe(2);
  });

  it('one session filed under two project dirs is one row: newest copy, sizes added', async () => {
    files.push({ path: `/p/-z/${ID_B}.jsonl`, size: 300, mtimeMs: 4_000 });
    summaries[`/p/-z/${ID_B}.jsonl`] = { title: 'B mới' };
    const out = await new PastSessionIndex(io).list({ liveIds: new Set(), archivedIds: new Set() });
    const b = out.sessions.find((s) => s.sessionId === ID_B);
    expect(out.sessions).toHaveLength(3);
    expect(b).toEqual(
      expect.objectContaining({ title: 'B mới', transcriptBytes: 5300, updatedAt: 4_000 }),
    );
  });

  it('skips files whose name is not a session id', async () => {
    files.push({ path: '/p/-a/notes.jsonl', size: 10, mtimeMs: 9_000 });
    const out = await new PastSessionIndex(io).list({ liveIds: new Set(), archivedIds: new Set() });
    expect(out.sessions.map((s) => s.sessionId)).not.toContain('notes');
    expect(reads).not.toContain('/p/-a/notes.jsonl');
  });

  it('caps the list at `max` but reports the full total', async () => {
    const out = await new PastSessionIndex(io).list({
      liveIds: new Set(),
      archivedIds: new Set(),
      max: 2,
    });
    expect(out.sessions).toHaveLength(2);
    expect(out.total).toBe(3);
  });

  it('a summary that fails to read still lists the session with nothing recorded', async () => {
    io.readSummary = async () => {
      throw new Error('EACCES');
    };
    const out = await new PastSessionIndex(io).list({ liveIds: new Set(), archivedIds: new Set() });
    expect(out.sessions).toHaveLength(3);
    expect(out.sessions[0].title).toBeUndefined();
  });

  it('two requests at once share one scan', async () => {
    const index = new PastSessionIndex(io);
    await Promise.all([
      index.list({ liveIds: new Set(), archivedIds: new Set() }),
      index.list({ liveIds: new Set(), archivedIds: new Set() }),
    ]);
    expect(reads).toHaveLength(3);
  });
});

describe('requestPastSessions message', () => {
  let tempHome: string;
  let originalHome: string | undefined;
  let store: AgentStateStore;
  let sent: Array<Record<string, unknown>>;
  const archiveIO = {
    readLog: async (): Promise<ArchiveLogEvent[]> => [
      { kind: 'archived', sessionId: ID_B, provider: 'claude', archivedAt: 1 },
    ],
  } as unknown as ArchiveIO;

  function ctx(over: Partial<ClientMessageContext> = {}): ClientMessageContext {
    return { store, cache: null, privileged: true, archiveIO, ...over };
  }
  const settle = () => new Promise((r) => setTimeout(r, 50));

  beforeEach(() => {
    originalHome = process.env.HOME;
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'past-home-'));
    process.env.HOME = tempHome;
    resetPastSessionIndexes();
    const projects = path.join(tempHome, '.claude', 'projects', '-w-repo-a');
    fs.mkdirSync(projects, { recursive: true });
    for (const [id, title] of [
      [ID_A, 'Đang chạy'],
      [ID_B, 'Đã lưu trữ'],
      [ID_C, 'Đã tắt'],
    ]) {
      fs.writeFileSync(
        path.join(projects, `${id}.jsonl`),
        [
          user('/w/repo-a', '2026-11-01T00:00:00.000Z'),
          line({ type: 'custom-title', customTitle: title }),
          '',
        ].join('\n'),
      );
    }
    // a side folder (sub-agents) is not a session
    fs.mkdirSync(path.join(projects, ID_C, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(projects, ID_C, 'subagents', `${ID_A}.jsonl`), '{}\n');
    store = new AgentStateStore();
    store.set(1, { id: 1, sessionId: ID_A } as unknown as AgentState);
    sent = [];
  });

  afterEach(() => {
    process.env.HOME = originalHome;
    resetPastSessionIndexes();
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('answers a tokened office with the ended sessions, archived ones marked', async () => {
    handleClientMessage({ type: 'requestPastSessions' }, (m) => sent.push(m), ctx());
    await until(() => sent.length > 0);
    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe('pastSessions');
    const sessions = sent[0].sessions as Array<Record<string, unknown>>;
    expect(sessions.map((s) => [s.sessionId, s.title, s.archived])).toEqual(
      expect.arrayContaining([
        [ID_B, 'Đã lưu trữ', true],
        [ID_C, 'Đã tắt', false],
      ]),
    );
    expect(sessions).toHaveLength(2);
    expect(sent[0].total).toBe(2);
  });

  it('a read-only office gets nothing (folder paths are for tokened offices only)', async () => {
    handleClientMessage(
      { type: 'requestPastSessions' },
      (m) => sent.push(m),
      ctx({ privileged: false }),
    );
    await settle();
    expect(sent.some((m) => m.type === 'pastSessions')).toBe(false);
  });
});

describe('trashPastSessions message (clean up ended sessions the Claude app does not list)', () => {
  let tempHome: string;
  let originalHome: string | undefined;
  let store: AgentStateStore;
  let sent: Array<Record<string, unknown>>;
  let broadcasts: Array<Record<string, unknown>>;
  let trashed: string[][];
  let logged: ArchiveLogEvent[];
  let liveAgain: Set<string>;
  let projects: string;
  const archiveIO = {
    readLog: async (): Promise<ArchiveLogEvent[]> => logged,
  } as unknown as ArchiveIO;
  const ID_D = '44444444-4444-4444-8444-444444444444';

  function trashIO(): TrashIO {
    return {
      kind: async (p) => {
        try {
          const st = fs.lstatSync(p);
          return st.isSymbolicLink() ? null : st.isDirectory() ? 'dir' : 'file';
        } catch {
          return null;
        }
      },
      list: async (d) => fs.readdirSync(d),
      isLive: async (id) => liveAgain.has(id),
      trash: async (paths) => {
        trashed.push(paths);
      },
      appendLog: async (e) => {
        logged.push(e);
      },
      now: () => 9,
    };
  }
  function ctx(over: Partial<ClientMessageContext> = {}): ClientMessageContext {
    return { store, cache: null, privileged: true, archiveIO, trashIO: trashIO(), ...over };
  }
  const settle = () => new Promise((r) => setTimeout(r, 80));
  const result = () => sent.find((m) => m.type === 'pastSessionsTrashed');

  beforeEach(() => {
    originalHome = process.env.HOME;
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'past-trash-'));
    process.env.HOME = tempHome;
    resetPastSessionIndexes();
    projects = path.join(tempHome, '.claude', 'projects', '-w-repo');
    fs.mkdirSync(projects, { recursive: true });
    for (const id of [ID_A, ID_B, ID_C, ID_D]) {
      fs.writeFileSync(path.join(projects, `${id}.jsonl`), user('/w/repo', '2026-11-01T00:00:00Z'));
    }
    fs.mkdirSync(path.join(projects, ID_C, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(projects, ID_C, 'subagents', 'a.jsonl'), 'x'.repeat(40));
    fs.mkdirSync(path.join(tempHome, '.claude', 'file-history', ID_C), { recursive: true });
    fs.writeFileSync(path.join(tempHome, '.claude', 'file-history', ID_C, 'f@v1'), 'y'.repeat(9));
    // The Claude app lists ID_A (its own record names the transcript as cliSessionId).
    const app = path.join(
      tempHome,
      'Library',
      'Application Support',
      'Claude',
      'claude-code-sessions',
      'u',
      'o',
    );
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(
      path.join(app, 'local_x.json'),
      JSON.stringify({ sessionId: 'local_x', cliSessionId: ID_A, title: 'trong app' }),
    );
    store = new AgentStateStore();
    store.set(1, { id: 1, sessionId: ID_D } as unknown as AgentState);
    sent = [];
    broadcasts = [];
    store.on('broadcast', (m) => broadcasts.push(m));
    trashed = [];
    logged = [];
    liveAgain = new Set();
  });

  afterEach(() => {
    process.env.HOME = originalHome;
    resetPastSessionIndexes();
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('size counts the side folder and the file history', async () => {
    handleClientMessage({ type: 'requestPastSessions' }, (m) => sent.push(m), ctx());
    await until(() => sent.some((m) => m.type === 'pastSessions'));
    const c = (sent[0].sessions as Array<Record<string, unknown>>).find(
      (s) => s.sessionId === ID_C,
    );
    const transcript = fs.statSync(path.join(projects, `${ID_C}.jsonl`)).size;
    expect(c).toEqual(
      expect.objectContaining({
        transcriptBytes: transcript,
        sideBytes: 40,
        historyBytes: 9,
        sizeBytes: transcript + 49,
        inClaudeApp: false,
      }),
    );
    const a = (sent[0].sessions as Array<Record<string, unknown>>).find(
      (s) => s.sessionId === ID_A,
    );
    expect(a?.inClaudeApp).toBe(true);
  });

  it('moves only an ended session outside the Claude app: transcript, side folder, history', async () => {
    handleClientMessage(
      { type: 'trashPastSessions', sessionIds: [ID_C, ID_A, ID_D, 'not-a-uuid', ID_C] },
      (m) => sent.push(m),
      ctx(),
    );
    await until(() => broadcasts.some((m) => m.type === 'archivedSessions'));
    expect(trashed).toEqual([
      [
        path.join(projects, `${ID_C}.jsonl`),
        path.join(projects, ID_C),
        path.join(tempHome, '.claude', 'file-history', ID_C),
      ],
    ]);
    expect(result()).toEqual({
      type: 'pastSessionsTrashed',
      total: 4,
      ok: 1,
      items: 3,
      refused: { in_app: 1, live: 1, unknown: 1 },
    });
    expect(logged).toEqual([{ kind: 'deleted', sessionId: ID_C, deletedAt: 9 }]);
    // the list is sent again, without the moved session
    const again = sent.filter((m) => m.type === 'pastSessions').pop();
    expect(again).toBeDefined();
    expect(broadcasts.some((m) => m.type === 'archivedSessions')).toBe(true);
  });

  it('refuses a session that is running again, and nothing moves', async () => {
    liveAgain.add(ID_C);
    handleClientMessage(
      { type: 'trashPastSessions', sessionIds: [ID_C] },
      (m) => sent.push(m),
      ctx(),
    );
    await until(() => result() !== undefined);
    expect(trashed).toEqual([]);
    expect(result()).toEqual(expect.objectContaining({ ok: 0, refused: { live: 1 } }));
  });

  it('when the Claude app list cannot be read, nothing moves', async () => {
    const appRoot = path.join(
      tempHome,
      'Library',
      'Application Support',
      'Claude',
      'claude-code-sessions',
    );
    fs.rmSync(appRoot, { recursive: true, force: true });
    fs.writeFileSync(appRoot, 'not a folder');
    handleClientMessage(
      { type: 'trashPastSessions', sessionIds: [ID_C] },
      (m) => sent.push(m),
      ctx(),
    );
    await until(() => result() !== undefined);
    expect(trashed).toEqual([]);
    expect(result()).toEqual(expect.objectContaining({ ok: 0, refused: { in_app: 1 } }));
  });

  it('takes at most 50 sessions per request', async () => {
    const many = Array.from(
      { length: 60 },
      (_, i) => `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`,
    );
    handleClientMessage(
      { type: 'trashPastSessions', sessionIds: many },
      (m) => sent.push(m),
      ctx(),
    );
    await until(() => result() !== undefined);
    expect(result()?.total).toBe(50);
  });

  it('a read-only office cannot ask', async () => {
    handleClientMessage(
      { type: 'trashPastSessions', sessionIds: [ID_C] },
      (m) => sent.push(m),
      ctx({ privileged: false }),
    );
    await settle();
    expect(trashed).toEqual([]);
    expect(result()).toBeUndefined();
  });
});
