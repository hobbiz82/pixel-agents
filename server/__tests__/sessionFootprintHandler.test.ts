import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AgentRuntime } from '../src/agentRuntime.js';
import { AgentStateStore } from '../src/agentStateStore.js';
import { type ClientMessageContext, handleClientMessage } from '../src/clientMessageHandler.js';
import { FileStateAdapter } from '../src/fileStateAdapter.js';
import { claudeProvider } from '../src/providers/hook/claude/claude.js';
import type { AgentState, SessionMeta } from '../src/types.js';

function agent(id: number, jsonlFile: string, meta: SessionMeta): AgentState {
  return {
    id,
    sessionId: `s${id}`,
    isExternal: true,
    projectDir: path.dirname(jsonlFile),
    jsonlFile,
    fileOffset: 0,
    lineBuffer: '',
    activeToolIds: new Set(),
    activeToolStatuses: new Map(),
    activeToolNames: new Map(),
    activeSubagentToolIds: new Map(),
    activeSubagentToolNames: new Map(),
    backgroundAgentToolIds: new Set(),
    isWaiting: false,
    permissionSent: false,
    hadToolsInTurn: false,
    lastDataAt: 0,
    linesProcessed: 0,
    seenUnknownRecordTypes: new Set(),
    hookDelivered: false,
    contextTokens: 0,
    maxContextTokens: 200_000,
    sessionMeta: meta,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

/** The reply streams a real file (and runs git): wait for it rather than a fixed time. */
async function replyFor(sent: Array<Record<string, unknown>>, id: number) {
  for (let i = 0; i < 100; i++) {
    const m = sent.find((x) => x.type === 'sessionFootprint' && x.id === id);
    if (m) return m;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return undefined;
}

describe('inspectFootprint message', () => {
  let tempHome: string;
  let originalHome: string | undefined;
  let store: AgentStateStore;
  let runtime: AgentRuntime;
  let sent: Array<Record<string, unknown>>;

  function ctx(overrides: Partial<ClientMessageContext> = {}): ClientMessageContext {
    return { store, runtime, cache: null, privileged: true, ...overrides };
  }
  const dispatch = (msg: Record<string, unknown>, context = ctx()) =>
    handleClientMessage(msg, (m) => sent.push(m), context);

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-footprint-test-'));
    originalHome = process.env.HOME;
    process.env.HOME = tempHome;
    store = new AgentStateStore();
    store.setAdapter(new FileStateAdapter({ namespace: 'standalone' }));
    runtime = new AgentRuntime(store, claudeProvider);
    sent = [];
  });

  afterEach(() => {
    process.env.HOME = originalHome;
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('answers a tokened office with the footprint; a read-only office gets nothing', async () => {
    const file = path.join(tempHome, 'abc.jsonl');
    fs.writeFileSync(
      file,
      `${JSON.stringify({ type: 'user', timestamp: '2026-11-20T01:00:00.000Z', cwd: tempHome })}\n`,
    );
    store.set(5, agent(5, file, { provider: 'claude', pid: 4242, cwd: tempHome }));

    dispatch({ type: 'inspectFootprint', id: 5 }, ctx({ privileged: false }));
    await settle();
    expect(sent.some((m) => m.type === 'sessionFootprint')).toBe(false);

    dispatch({ type: 'inspectFootprint', id: 5 });
    expect(await replyFor(sent, 5)).toEqual(
      expect.objectContaining({
        type: 'sessionFootprint',
        id: 5,
        ok: true,
        transcript: file,
        firstAt: '2026-11-20T01:00:00.000Z',
        folders: [{ path: tempHome, exists: true }],
      }),
    );
  });

  it('Hiện trong Finder: a read-only office gets nothing; an unread transcript is refused', async () => {
    const file = path.join(tempHome, 'abc.jsonl');
    store.set(5, agent(5, file, { provider: 'claude', pid: 4242, cwd: tempHome }));

    dispatch({ type: 'revealFootprintPath', id: 5, path: tempHome }, ctx({ privileged: false }));
    await settle();
    expect(sent.some((m) => m.type === 'footprintPathRevealed')).toBe(false);

    // No footprint of this transcript was read in this process: nothing opens.
    dispatch({ type: 'revealFootprintPath', id: 5, path: tempHome });
    await settle();
    expect(sent).toContainEqual({
      type: 'footprintPathRevealed',
      id: 5,
      path: tempHome,
      ok: false,
      reason: 'not_read',
    });
  });

  it('an unknown agent or a Codex session is refused', async () => {
    store.set(6, agent(6, '/p/x.jsonl', { provider: 'codex' }));
    dispatch({ type: 'inspectFootprint', id: 77 });
    dispatch({ type: 'inspectFootprint', id: 6 });
    await settle();
    expect(sent).toContainEqual({ type: 'sessionFootprint', id: 77, ok: false });
    expect(sent).toContainEqual({ type: 'sessionFootprint', id: 6, ok: false });
  });
});
