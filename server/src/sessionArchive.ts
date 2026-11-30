/**
 * Archive / restore a session from the office (mptl fork).
 *
 * Unlike sessionMeta.ts this module DOES act on the machine, so every action is
 * single-target, refuses while the session is working, and proves the target's
 * identity right before acting:
 * - Claude: SIGTERM to the session's own pid, only after re-reading
 *   ~/.claude/sessions/<pid>.json (same sessionId), matching the process start
 *   time to the record's procStart (pid not reused) and checking the binary is
 *   claude. Never SIGKILL, never a process group.
 *   Processes the session started that anh ticked in the confirm are re-checked
 *   (sessionInspect.verifyStopTargets: same pid and start time, still in the
 *   session tree or orphaned, never launchd-run) and get SIGTERM first.
 * - Codex: `codex archive <id>` / `codex unarchive <id>` via execFile (no shell).
 *
 * Every successful action is appended to ~/.pixel-agents/session-archive.jsonl;
 * the archived list shown in the office is that log folded.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { LAYOUT_FILE_DIR } from './constants.js';
import {
  defaultInspectIO,
  parseLaunchctl,
  parsePsRows,
  verifyStopTargets,
} from './sessionInspect.js';
import type { SessionMeta } from './types.js';
import { winProcessPath, winProcessStart } from './winProcesses.js';

export type ArchiveProvider = 'claude' | 'codex';

export type ArchiveReason = 'busy' | 'waiting' | 'process_changed' | 'unknown' | 'failed';

export interface ArchiveTarget {
  sessionId: string;
  folder?: string;
  cwd?: string;
  /** Transcript the character watched; lets a restore lift its X-close dismissal. */
  file?: string;
  meta?: SessionMeta;
  /** Processes anh ticked to stop with the session (Claude only). */
  stop?: { pid: number; start: string }[];
}

/** Most processes one archive will try to stop. */
export const MAX_STOP = 40;

/** Fields of ~/.claude/sessions/<pid>.json this module trusts. */
export interface ClaudeRecord {
  pid: number;
  sessionId: string;
  status?: string;
  waitingFor?: string | null;
  procStart?: string;
  entrypoint?: string;
}

export interface ArchivedEntry {
  sessionId: string;
  provider: ArchiveProvider;
  name?: string;
  folder?: string;
  cwd?: string;
  entrypoint?: string;
  file?: string;
  archivedAt: number;
}

export type ArchiveLogEvent =
  | ({ kind: 'archived' } & ArchivedEntry)
  | { kind: 'restored'; sessionId: string; restoredAt: number }
  | { kind: 'deleted'; sessionId: string; deletedAt: number };

export interface ArchiveIO {
  readClaudeRecord(pid: number): Promise<ClaudeRecord | null>;
  processStart(pid: number): Promise<string | null>;
  processName(pid: number): Promise<string | null>;
  signal(pid: number): void;
  runCodex(args: string[]): Promise<void>;
  appendLog(event: ArchiveLogEvent): Promise<void>;
  readLog(): Promise<ArchiveLogEvent[]>;
  now(): number;
  /** The picked processes that still pass the identity checks right now. */
  verifyStops(sessionPid: number, picked: { pid: number; start: string }[]): Promise<number[]>;
}

export type ArchiveOutcome =
  | { ok: true; entry: ArchivedEntry; stopped?: { done: number; skipped: number } }
  | { ok: false; reason: ArchiveReason };
export type RestoreOutcome = { ok: true } | { ok: false; reason: ArchiveReason };

/** Working sessions are never archived: `busy` = running a turn, `waiting` = asking anh. */
function workingReason(status?: string, waitingFor?: string | null): ArchiveReason | null {
  if (status === 'busy') return 'busy';
  if (status === 'waiting' || waitingFor) return 'waiting';
  return null;
}

/** `ps -o lstart` pads single-digit days ("Nov  2"); compare word by word. */
function sameStart(a: string, b: string): boolean {
  return a.trim().split(/\s+/).join(' ') === b.trim().split(/\s+/).join(' ');
}

async function stopClaude(target: ArchiveTarget, io: ArchiveIO): Promise<ArchiveOutcome> {
  const pid = target.meta?.pid;
  if (!pid) return { ok: false, reason: 'unknown' };
  const rec = await io.readClaudeRecord(pid);
  if (!rec || rec.sessionId !== target.sessionId || !rec.procStart) {
    return { ok: false, reason: 'process_changed' };
  }
  const working = workingReason(rec.status, rec.waitingFor);
  if (working) return { ok: false, reason: working };
  const start = await io.processStart(pid);
  const name = await io.processName(pid);
  if (!start || !sameStart(start, rec.procStart) || !name || !/claude/i.test(path.basename(name))) {
    return { ok: false, reason: 'process_changed' };
  }
  let stopped: { done: number; skipped: number } | undefined;
  if (target.stop && target.stop.length > 0) {
    const picked = target.stop.slice(0, MAX_STOP);
    const ok = await io.verifyStops(pid, picked).catch(() => [] as number[]);
    let done = 0;
    for (const child of ok) {
      try {
        io.signal(child);
        done++;
      } catch {
        // already gone or not ours to signal: counted as skipped
      }
    }
    stopped = { done, skipped: target.stop.length - done };
  }
  try {
    io.signal(pid);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  const out: ArchiveOutcome = {
    ok: true,
    entry: entryFor(target, 'claude', io.now(), rec.entrypoint),
  };
  if (stopped) out.stopped = stopped;
  return out;
}

function entryFor(
  target: ArchiveTarget,
  provider: ArchiveProvider,
  archivedAt: number,
  entrypoint?: string,
): ArchivedEntry {
  return {
    sessionId: target.sessionId,
    provider,
    name: target.meta?.name,
    folder: target.folder,
    cwd: target.cwd,
    entrypoint,
    file: target.file,
    archivedAt,
  };
}

export async function archiveSession(
  target: ArchiveTarget,
  io: ArchiveIO,
): Promise<ArchiveOutcome> {
  const provider = target.meta?.provider;
  if (provider !== 'claude' && provider !== 'codex') return { ok: false, reason: 'unknown' };
  const cached = workingReason(target.meta?.status);
  if (cached) return { ok: false, reason: cached };

  let out: ArchiveOutcome;
  if (provider === 'claude') {
    out = await stopClaude(target, io);
  } else {
    try {
      await io.runCodex(['archive', target.sessionId]);
    } catch {
      return { ok: false, reason: 'failed' };
    }
    out = { ok: true, entry: entryFor(target, 'codex', io.now()) };
  }
  if (out.ok) await io.appendLog({ kind: 'archived', ...out.entry });
  return out;
}

/**
 * Codex threads are unarchived by the CLI. A stopped Claude session cannot be
 * restarted from here (it belongs to the Claude app); restoring only drops it
 * from the archived list and the office shows how to reopen it.
 */
export async function restoreSession(
  target: { sessionId: string; provider: ArchiveProvider },
  io: ArchiveIO,
): Promise<RestoreOutcome> {
  if (target.provider === 'codex') {
    try {
      await io.runCodex(['unarchive', target.sessionId]);
    } catch {
      return { ok: false, reason: 'failed' };
    }
  }
  await io.appendLog({ kind: 'restored', sessionId: target.sessionId, restoredAt: io.now() });
  return { ok: true };
}

/** Currently archived sessions, newest first. Malformed lines are skipped. */
export function foldArchiveLog(events: ArchiveLogEvent[]): ArchivedEntry[] {
  const current = new Map<string, ArchivedEntry>();
  for (const e of events) {
    if (!e || typeof e !== 'object' || typeof e.sessionId !== 'string' || !e.sessionId) continue;
    if (e.kind === 'archived') {
      if ((e.provider !== 'claude' && e.provider !== 'codex') || typeof e.archivedAt !== 'number') {
        continue;
      }
      const { kind: _kind, ...entry } = e;
      current.delete(e.sessionId);
      current.set(e.sessionId, entry);
    } else if (e.kind === 'restored' || e.kind === 'deleted') {
      current.delete(e.sessionId);
    }
  }
  return [...current.values()].sort((a, b) => b.archivedAt - a.archivedAt);
}

/** launchd starts the server without the user's PATH, so look in ~/.local/bin too. */
export function codexBinary(
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
  exists: (p: string) => boolean = existsSync,
  platform: NodeJS.Platform = process.platform,
): string {
  if (env.PIXEL_AGENTS_CODEX_BIN) return env.PIXEL_AGENTS_CODEX_BIN;
  if (platform === 'win32') {
    // Windows (Q25): npm installs `codex` as codex.cmd, which Node cannot run
    // without a shell, so run the native codex.exe the npm package ships
    // (measured 01/12 on the Surface, @openai/codex 0.130.0).
    const appData = env.APPDATA || path.win32.join(home, 'AppData', 'Roaming');
    const pkg = path.win32.join(appData, 'npm', 'node_modules', '@openai', 'codex', 'node_modules');
    const candidates = [
      path.win32.join(pkg, '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc'),
      path.win32.join(pkg, '@openai', 'codex-win32-arm64', 'vendor', 'aarch64-pc-windows-msvc'),
    ].map((dir) => path.win32.join(dir, 'codex', 'codex.exe'));
    candidates.push(path.win32.join(home, '.local', 'bin', 'codex.exe'));
    return candidates.find((p) => exists(p)) ?? 'codex';
  }
  const local = path.join(home, '.local', 'bin', 'codex');
  return exists(local) ? local : 'codex';
}

function run(file: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      // English month names, UTC: the form Claude writes procStart in.
      { timeout: timeoutMs, env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

function parseClaudeRecord(raw: unknown): ClaudeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.pid !== 'number' || typeof r.sessionId !== 'string') return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return {
    pid: r.pid,
    sessionId: r.sessionId,
    status: str(r.status),
    waitingFor: str(r.waitingFor) ?? null,
    procStart: str(r.procStart),
    entrypoint: str(r.entrypoint),
  };
}

export function defaultArchiveIO(home: string = os.homedir()): ArchiveIO {
  const sessionsDir = path.join(home, '.claude', 'sessions');
  const logDir = path.join(home, LAYOUT_FILE_DIR);
  const logFile = path.join(logDir, 'session-archive.jsonl');
  const codex = codexBinary(process.env, home);
  return {
    readClaudeRecord: async (pid) => {
      try {
        const rec = parseClaudeRecord(
          JSON.parse(await readFile(path.join(sessionsDir, `${pid}.json`), 'utf8')),
        );
        return rec && rec.pid === pid ? rec : null;
      } catch {
        return null;
      }
    },
    processStart: async (pid) => {
      // Windows (Q25, Q26): Claude writes procStart as a FILETIME; read the same.
      if (process.platform === 'win32') return winProcessStart(pid);
      try {
        return (await run('ps', ['-o', 'lstart=', '-p', String(pid)], 5000)).trim() || null;
      } catch {
        return null;
      }
    },
    processName: async (pid) => {
      if (process.platform === 'win32') return winProcessPath(pid);
      try {
        return (await run('ps', ['-o', 'comm=', '-p', String(pid)], 5000)).trim() || null;
      } catch {
        return null;
      }
    },
    signal: (pid) => {
      process.kill(pid, 'SIGTERM');
    },
    runCodex: async (args) => {
      await run(codex, args, 30_000);
    },
    appendLog: async (event) => {
      await mkdir(logDir, { recursive: true });
      await appendFile(logFile, JSON.stringify(event) + '\n', 'utf8');
    },
    readLog: async () => {
      let text: string;
      try {
        text = await readFile(logFile, 'utf8');
      } catch {
        return [];
      }
      const out: ArchiveLogEvent[] = [];
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
          out.push(JSON.parse(line) as ArchiveLogEvent);
        } catch {
          // torn last line; fold skips it
        }
      }
      return out;
    },
    now: () => Date.now(),
    verifyStops: async (sessionPid, picked) => {
      const inspect = defaultInspectIO();
      const [ps, launchd] = await Promise.all([inspect.ps(), inspect.launchdPids()]);
      return verifyStopTargets(picked, {
        sessionPid,
        rows: parsePsRows(ps),
        launchd: parseLaunchctl(launchd),
      });
    },
  };
}
