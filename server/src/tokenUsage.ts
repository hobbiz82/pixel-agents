/**
 * mptl fork: running token use of one session, from the `usage` its transcript
 * records on assistant turns — beside the context gauge (contextUsage.ts), which
 * is only a snapshot of the newest turn.
 *
 * Measured 28/11 on the 40 newest real transcripts (counts only): every
 * assistant record carries `message.usage`; one message is written as one
 * record per content block, each repeating the SAME usage (5 538 repeats of
 * 5 037 messages), so a message counts once, by `message.id`. Compactions are
 * `system` records with `subtype: "compact_boundary"`. Nothing records how long
 * a reply took: its speed is its output over the time from the `user` record
 * that asked for it (prompt or tool result) to its last record (median 84
 * token/s on those files).
 *
 * The sidechain rule is contextUsage's: once a file has produced a main-chain
 * record, later sidechain records are a sub-agent's turns, not this session's.
 *
 * Codex rollouts (measured 28/11 on 15 real rollouts, counts only) carry
 * `event_msg` / `token_count` records whose `info.total_token_usage` is the
 * thread's running total (in 970 of 970 rises the rise equals that request's
 * own count), so the newest one IS the total. There `cached_input_tokens` is
 * part of `input_tokens` (never larger). Compactions are `compacted` records.
 * Codex records no per-reply time, but `task_complete` carries the turn's
 * `duration_ms`: the speed is the turn's output over it, tools included
 * (anh chose this, Q7; median 34 token/s), and is marked as a whole-turn figure.
 *
 * Read-only. Tallies live in a WeakMap beside the agent, so AgentState is untouched.
 */
import * as fs from 'node:fs';
import * as readline from 'node:readline';

import type { AgentState } from './types.js';

/** Message ids remembered per source to drop repeats; repeats sit next to each other. */
const SEEN_IDS_MAX = 256;

export type TokenHistory = 'reading' | 'complete' | 'failed';

interface Speed {
  output: number;
  ms: number;
}

interface SourceState {
  sawMainChain: boolean;
  /** Codex: the running output total last seen, and where the open turn started. */
  codexOutput: number | undefined;
  turnStartOutput: number | undefined;
  /** Codex: whether a turn completed here, and its average speed. */
  turnDone: boolean;
  turnSpeed: Speed | undefined;
  lastAskAt: number | undefined;
  /** The newest message seen by this source and its speed so far. */
  newestId: string | undefined;
  newestSpeed: Speed | undefined;
  seen: Set<string>;
}

interface CodexTotal {
  input: number;
  cached: number;
  write: number;
  output: number;
}

export type TranscriptFormat = 'claude' | 'codex';

export interface TokenTally {
  /** Which transcript shape produced the figures; absent before any. */
  format: TranscriptFormat | undefined;
  /** Codex: the newest running total and who read it (the stream's is newer). */
  codexTotal: CodexTotal | undefined;
  codexTotalFrom: 'live' | 'history' | undefined;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  turns: number;
  compactions: number;
  history: TokenHistory;
  live: SourceState;
  past: SourceState;
}

export interface TokenUsageSummary {
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  /** Messages counted. */
  turns: number;
  compactions: number;
  /** Cache read over every prompt token, 0..1; absent before any prompt token. */
  cacheHitRate?: number;
  /** Output tokens per second of the newest message (Claude) or whole turn (Codex);
   *  absent when the transcript does not say. */
  tokensPerSecond?: number;
  speedScope?: 'message' | 'turn';
  format?: TranscriptFormat;
  /** Whether the transcript before watching began has been read: totals are whole only when complete. */
  history: TokenHistory;
}

function sourceState(): SourceState {
  return {
    sawMainChain: false,
    codexOutput: undefined,
    turnStartOutput: undefined,
    turnDone: false,
    turnSpeed: undefined,
    lastAskAt: undefined,
    newestId: undefined,
    newestSpeed: undefined,
    seen: new Set(),
  };
}

export function newTokenTally(history: TokenHistory = 'reading'): TokenTally {
  return {
    format: undefined,
    codexTotal: undefined,
    codexTotalFrom: undefined,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    turns: 0,
    compactions: 0,
    history,
    live: sourceState(),
    past: sourceState(),
  };
}

interface UsageRecord {
  type?: unknown;
  payload?: {
    type?: unknown;
    duration_ms?: unknown;
    info?: {
      total_token_usage?: {
        input_tokens?: unknown;
        cached_input_tokens?: unknown;
        cache_write_input_tokens?: unknown;
        output_tokens?: unknown;
      } | null;
    } | null;
  };
  subtype?: unknown;
  isSidechain?: unknown;
  timestamp?: unknown;
  message?: {
    id?: unknown;
    usage?: {
      input_tokens?: unknown;
      cache_read_input_tokens?: unknown;
      cache_creation_input_tokens?: unknown;
      output_tokens?: unknown;
    };
  };
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

function remember(seen: Set<string>, id: string): void {
  seen.add(id);
  if (seen.size > SEEN_IDS_MAX) seen.delete(seen.values().next().value as string);
}

/** A Codex rollout record; true when it was one (whether or not it counted). */
function foldCodexRecord(
  t: TokenTally,
  r: UsageRecord,
  own: SourceState,
  source: 'live' | 'history',
): boolean {
  if (r.type === 'compacted') {
    t.compactions++;
    return true;
  }
  if (r.type !== 'event_msg') return false;
  const kind = r.payload?.type;
  if (kind === 'token_count') {
    const u = r.payload?.info?.total_token_usage;
    if (!u || typeof u !== 'object') return true;
    const total: CodexTotal = {
      input: count(u.input_tokens),
      cached: count(u.cached_input_tokens),
      write: count(u.cache_write_input_tokens),
      output: count(u.output_tokens),
    };
    t.format = 'codex';
    own.codexOutput = total.output;
    if (source === 'live' || t.codexTotalFrom !== 'live') {
      if (t.codexTotal?.output !== total.output || t.codexTotal.input !== total.input) t.turns++;
      t.codexTotal = total;
      t.codexTotalFrom = source;
    }
    return true;
  }
  if (kind === 'task_started') {
    own.turnStartOutput = own.codexOutput ?? 0;
    return true;
  }
  if (kind === 'task_complete') {
    const ms = r.payload?.duration_ms;
    const start = own.turnStartOutput;
    own.turnStartOutput = undefined;
    if (start === undefined || own.codexOutput === undefined) return true;
    const output = own.codexOutput - start;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0 || output <= 0) return true;
    own.turnDone = true;
    own.turnSpeed = { output, ms };
    return true;
  }
  return false;
}

/** Fold one transcript record in. `history` = read by the back-scan, `live` = the stream. */
export function foldTokenRecord(t: TokenTally, raw: unknown, source: 'live' | 'history'): void {
  if (!raw || typeof raw !== 'object') return;
  const r = raw as UsageRecord;
  const own = source === 'live' ? t.live : t.past;
  if (foldCodexRecord(t, r, own, source)) return;
  const sidechain = r.isSidechain === true;
  if (sidechain && own.sawMainChain) return;

  if (r.type === 'system' && r.subtype === 'compact_boundary') {
    t.compactions++;
    return;
  }
  const at = typeof r.timestamp === 'string' ? Date.parse(r.timestamp) : NaN;
  if (r.type === 'user') {
    if (!sidechain) own.sawMainChain = true;
    if (Number.isFinite(at)) own.lastAskAt = at;
    return;
  }
  if (r.type !== 'assistant') return;
  const u = r.message?.usage;
  const id = r.message?.id;
  if (!u || typeof u !== 'object' || typeof id !== 'string' || !id) return;
  const input = count(u.input_tokens);
  const read = count(u.cache_read_input_tokens);
  const write = count(u.cache_creation_input_tokens);
  const output = count(u.output_tokens);
  if (input + read + write + output === 0) return; // synthetic: API error, interrupt
  if (!sidechain) own.sawMainChain = true;
  t.format = 'claude';

  const other = source === 'live' ? t.past : t.live;
  if (!own.seen.has(id) && !other.seen.has(id)) {
    t.input += input;
    t.cacheRead += read;
    t.cacheWrite += write;
    t.output += output;
    t.turns++;
  }
  remember(own.seen, id);

  if (own.newestId !== id) {
    own.newestId = id;
    own.newestSpeed = undefined;
  }
  if (own.lastAskAt !== undefined && Number.isFinite(at) && at > own.lastAskAt && output > 0) {
    own.newestSpeed = { output, ms: at - own.lastAskAt };
  }
}

export function tokenUsageSummary(t: TokenTally): TokenUsageSummary {
  if (t.format === 'codex') return codexSummary(t);
  const s: TokenUsageSummary = {
    inputTokens: t.input,
    cacheReadTokens: t.cacheRead,
    cacheWriteTokens: t.cacheWrite,
    outputTokens: t.output,
    turns: t.turns,
    compactions: t.compactions,
    history: t.history,
  };
  const prompt = t.input + t.cacheRead + t.cacheWrite;
  if (prompt > 0) s.cacheHitRate = t.cacheRead / prompt;
  // The stream's newest message is newer than anything behind it.
  const speed = t.live.newestId !== undefined ? t.live.newestSpeed : t.past.newestSpeed;
  if (speed) s.tokensPerSecond = speed.output / (speed.ms / 1000);
  if (t.format) {
    s.format = t.format;
    s.speedScope = 'message';
  }
  return s;
}

function codexSummary(t: TokenTally): TokenUsageSummary {
  const c = t.codexTotal ?? { input: 0, cached: 0, write: 0, output: 0 };
  const s: TokenUsageSummary = {
    inputTokens: Math.max(c.input - c.cached, 0),
    cacheReadTokens: c.cached,
    cacheWriteTokens: c.write,
    outputTokens: c.output,
    turns: t.turns,
    compactions: t.compactions,
    history: t.history,
    format: 'codex',
    speedScope: 'turn',
  };
  if (c.input > 0) s.cacheHitRate = Math.min(c.cached / c.input, 1);
  const speed = t.live.turnDone ? t.live.turnSpeed : t.past.turnSpeed;
  if (speed) s.tokensPerSecond = speed.output / (speed.ms / 1000);
  return s;
}

/** Only these lines can change a tally; the rest (tool output, attachments) are not parsed. */
function mayCount(line: string): boolean {
  return (
    line.includes('"type":"assistant"') ||
    line.includes('"type":"user"') ||
    line.includes('compact_boundary') ||
    // Codex rollouts
    line.includes('"token_count"') ||
    line.includes('"task_started"') ||
    line.includes('"task_complete"') ||
    line.includes('"type":"compacted"')
  );
}

/**
 * Read `file` from its start up to `upTo` (where live reading began) into the
 * tally, as a stream so a 250 MB transcript never sits in memory or blocks.
 */
export async function readTokenHistory(file: string, upTo: number, t: TokenTally): Promise<void> {
  if (upTo <= 0) {
    t.history = 'complete';
    return;
  }
  try {
    const stream = fs.createReadStream(file, { start: 0, end: upTo - 1, encoding: 'utf8' });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line || !mayCount(line)) continue;
      let record: unknown;
      try {
        record = JSON.parse(line);
      } catch {
        continue; // the cut at upTo, or a malformed line
      }
      foldTokenRecord(t, record, 'history');
    }
    t.history = 'complete';
  } catch {
    t.history = 'failed';
  }
}

const tallies = new WeakMap<AgentState, { file: string; tally: TokenTally }>();

/** The agent's tally; a new transcript (/clear) starts a new one, read from its start. */
export function tokenTallyFor(agent: AgentState): TokenTally {
  const hit = tallies.get(agent);
  if (hit && hit.file === agent.jsonlFile) return hit.tally;
  const tally = newTokenTally(hit ? 'complete' : 'reading');
  tallies.set(agent, { file: agent.jsonlFile, tally });
  return tally;
}

/**
 * The `agentTokenUsage` reply for one agent. A Claude session's zeros are true
 * (no turn yet); any other session is answered only once its transcript showed
 * a shape we read (Codex token_count), else "not known" (ok: false), never zeros.
 */
export function tokenUsageReply(
  id: number,
  agent: AgentState | undefined,
): Record<string, unknown> {
  if (!agent) return { type: 'agentTokenUsage', id, ok: false };
  const tally = tokenTallyFor(agent);
  const isClaude = (agent.providerId ?? 'claude') === 'claude';
  if (!isClaude && tally.format !== 'codex') return { type: 'agentTokenUsage', id, ok: false };
  return { type: 'agentTokenUsage', id, ok: true, ...tokenUsageSummary(tally) };
}
