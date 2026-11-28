import { describe, expect, it } from 'vitest';

import { createAgentState } from '../src/agentState.js';
import { AgentStateStore } from '../src/agentStateStore.js';
import { type ClientMessageContext, handleClientMessage } from '../src/clientMessageHandler.js';
import { MachineRamBoard } from '../src/machineRam.js';
import { parsePsRows } from '../src/sessionInspect.js';
import { foldTokenRecord, tokenTallyFor } from '../src/tokenUsage.js';

const KB = 1024;

function setup(privileged: boolean) {
  const store = new AgentStateStore();
  const claude = createAgentState({
    id: 1,
    sessionId: 's1',
    projectDir: '/p',
    jsonlFile: '/p/s1.jsonl',
    isExternal: true,
  });
  const codex = createAgentState({
    id: 2,
    sessionId: 'c1',
    projectDir: '/p',
    jsonlFile: '/p/rollout.jsonl',
    isExternal: true,
    providerId: 'codex',
  });
  store.set(1, claude);
  store.set(2, codex);
  const board = new MachineRamBoard(async () => ({ totalBytes: 64 * KB }));
  const sent: Record<string, unknown>[] = [];
  const ctx: ClientMessageContext = { store, cache: null, privileged, machineRam: board };
  const ask = async (msg: Record<string, unknown>) => {
    handleClientMessage(msg, (m) => sent.push(m), ctx);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { claude, codex, board, sent, ask };
}

describe('machine RAM + token use requests (mptl fork)', () => {
  it('a read-only office gets neither: both are refused at the gate', async () => {
    const { sent, ask, board } = setup(false);
    board.note({ rows: parsePsRows(''), sessions: [], at: 1 });
    await ask({ type: 'requestMachineRam' });
    await ask({ type: 'requestTokenUsage', id: 1 });
    expect(sent.some((m) => m.type === 'machineRam' || m.type === 'agentTokenUsage')).toBe(false);
  });

  it('answers machine RAM to a tokened office, not-ready before the first snapshot', async () => {
    const { sent, ask, board } = setup(true);
    await ask({ type: 'requestMachineRam' });
    expect(sent.at(-1)).toEqual({ type: 'machineRam', ok: false });
    board.note({
      rows: parsePsRows('10 1 100 Fri Nov 28 08:00:00 2026 claude'),
      sessions: [{ pid: 10, name: 'Kho', agentId: 1 }],
      at: 7,
    });
    await ask({ type: 'requestMachineRam' });
    expect(sent.at(-1)).toMatchObject({
      type: 'machineRam',
      ok: true,
      totalBytes: 64 * KB,
      sessionsBytes: 100 * KB,
      sessionCount: 1,
      top: [{ name: 'Kho', bytes: 100 * KB, agentId: 1 }],
      measuredAt: 7,
    });
  });

  it("answers a Claude agent's token totals", async () => {
    const { sent, ask, claude } = setup(true);
    foldTokenRecord(
      tokenTallyFor(claude),
      {
        type: 'assistant',
        timestamp: '2026-11-28T10:00:00.000Z',
        message: {
          id: 'm1',
          usage: { input_tokens: 2, cache_read_input_tokens: 8, output_tokens: 5 },
        },
      },
      'live',
    );
    await ask({ type: 'requestTokenUsage', id: 1 });
    expect(sent.at(-1)).toMatchObject({
      type: 'agentTokenUsage',
      id: 1,
      ok: true,
      inputTokens: 2,
      cacheReadTokens: 8,
      cacheWriteTokens: 0,
      outputTokens: 5,
      turns: 1,
      compactions: 0,
      cacheHitRate: 0.8,
    });
    expect(sent.at(-1)).not.toHaveProperty('tokensPerSecond');
  });

  it("answers a Codex agent's totals once its rollout recorded a token count", async () => {
    const { sent, ask, codex } = setup(true);
    foldTokenRecord(
      tokenTallyFor(codex),
      {
        timestamp: '2026-11-28T10:00:00.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 },
          },
        },
      },
      'live',
    );
    await ask({ type: 'requestTokenUsage', id: 2 });
    expect(sent.at(-1)).toMatchObject({
      type: 'agentTokenUsage',
      id: 2,
      ok: true,
      inputTokens: 6,
      cacheReadTokens: 4,
      outputTokens: 3,
      format: 'codex',
      speedScope: 'turn',
    });
  });

  it('a Codex agent with no token count yet, or an unknown id, is answered "not known", never with zeros', async () => {
    const { sent, ask } = setup(true);
    await ask({ type: 'requestTokenUsage', id: 2 });
    expect(sent.at(-1)).toEqual({ type: 'agentTokenUsage', id: 2, ok: false });
    await ask({ type: 'requestTokenUsage', id: 99 });
    expect(sent.at(-1)).toEqual({ type: 'agentTokenUsage', id: 99, ok: false });
  });
});
