/**
 * mptl fork: the RAM of all sessions together, against the whole Mac.
 *
 * Built from the `ps` snapshot the session poller already takes every 15 s
 * (sessionMeta.ts), so this never runs `ps` itself. Each session's process tree
 * is classified with the RAM panel's own rules (sessionInspect.sessionTree +
 * breakdownOf); a session started inside another one (`claude -p` from a tool)
 * is counted once, as itself. Only the kind and the byte counts leave the
 * server, never a command line.
 *
 * The Mac's memory is read when a tokened office asks: `vm_stat` (no shell),
 * counted as Activity Monitor counts "Memory Used" — app memory (anonymous
 * pages less purgeable) + wired + compressed. `os.freemem()` on macOS is only
 * the never-used pages (measured 28/11: 0,35 GB free of 48 GB while the
 * machine was fine), so it is shown as "trống hẳn", not as what is left.
 *
 * Codex (Q6, anh 28/11): on this Mac Codex lives inside ChatGPT.app (16
 * processes, 0,88 GB measured 28/11), its chat and Codex sharing the helpers,
 * so every process of a Codex/ChatGPT bundle or a `codex` binary counts as
 * Codex except the ChatGPT main process itself. What Codex started keeps its own
 * kind (an MCP server is still Supabase…); a `codex` a Claude session started
 * stays in that session, as the session RAM panel shows it. The bundle helpers
 * carry "mcp" in their flags, so they are never read with the MCP rule.
 *
 * Memory pressure (Q5) is the kernel's own level, the one Activity Monitor
 * colours its graph with: this Mac sits at ~90 % used with pressure normal.
 *
 * Read-only: nothing here writes or signals.
 */
import { execFile } from 'node:child_process';
import * as os from 'node:os';

import { breakdownOf, type KindTotal, type PsRow, sessionTree } from './sessionInspect.js';

/** Heaviest sessions named in the panel. */
export const MACHINE_RAM_TOP = 5;

export interface SessionRoot {
  pid: number;
  /** What the office calls the session. */
  name: string;
  /** Its character, when it has one. */
  agentId?: number;
}

/** A Codex process, or the ChatGPT main process anh asked to leave out (Q6). */
export type CodexProcess = 'codex' | 'excluded';

export interface MachineSnapshot {
  rows: Map<number, PsRow>;
  /** From the same `ps` (codexProcesses); absent = no Codex counted. */
  codex?: Map<number, CodexProcess>;
  sessions: SessionRoot[];
  /** When `ps` ran (ms). */
  at: number;
}

export interface MachineMemory {
  totalBytes: number;
  /** Activity Monitor's "Memory Used"; absent when vm_stat could not be read. */
  usedBytes?: number;
  /** Pages nobody has used yet. */
  freeBytes?: number;
  /** The kernel's memory pressure level. */
  pressure?: MemoryPressure;
  swapUsedBytes?: number;
}

export type MemoryPressure = 'normal' | 'warn' | 'critical';

export interface SessionRam {
  name: string;
  bytes: number;
  agentId?: number;
  /** Set on the one Codex line. */
  provider?: 'codex';
}

/** The RAM panel's kinds plus Codex's own processes. */
export type MachineKind = KindTotal['kind'] | 'codexApp';

export interface MachineKindTotal {
  kind: MachineKind;
  bytes: number;
  count: number;
}

export interface MachineRamSummary extends MachineMemory {
  /** Every Claude session plus Codex. */
  sessionsBytes: number;
  /** Claude sessions only (Codex is one app, not sessions). */
  sessionCount: number;
  codexBytes: number;
  codexProcessCount: number;
  breakdown: MachineKindTotal[];
  top: SessionRam[];
  measuredAt: number;
}

/** The session-root pid nearest above `pid` (itself included), or undefined. */
function ownerOf(pid: number, roots: Set<number>, rows: Map<number, PsRow>): number | undefined {
  const seen = new Set<number>();
  let p: number | undefined = pid;
  while (p !== undefined && !seen.has(p)) {
    if (roots.has(p)) return p;
    seen.add(p);
    const row = rows.get(p);
    p = row && row.ppid !== row.pid ? row.ppid : undefined;
  }
  return undefined;
}

export function machineRamSummary(snap: MachineSnapshot, mem: MachineMemory): MachineRamSummary {
  const { rows } = snap;
  const live = new Map<number, SessionRoot>();
  for (const s of snap.sessions) if (rows.has(s.pid) && !live.has(s.pid)) live.set(s.pid, s);
  const roots = new Set(live.keys());

  const all: { kind: KindTotal['kind']; rss?: number }[] = [];
  const top: SessionRam[] = [];
  let sessionsBytes = 0;
  for (const [pid, s] of live) {
    const entries: { kind: KindTotal['kind']; rss?: number }[] = [
      { kind: 'engine', rss: rows.get(pid)?.rss },
      ...sessionTree(pid, rows)
        .filter((e) => ownerOf(e.row.pid, roots, rows) === pid)
        .map((e) => ({ kind: e.kind, rss: e.row.rss })),
    ];
    const bytes = entries.reduce((n, e) => n + (e.rss ?? 0), 0);
    all.push(...entries);
    sessionsBytes += bytes;
    const one: SessionRam = { name: s.name, bytes };
    if (s.agentId !== undefined) one.agentId = s.agentId;
    top.push(one);
  }

  const codex = codexTree(snap, roots);
  all.push(...codex.others);
  const codexApp = codex.app.reduce((n, rss) => n + rss, 0);
  const codexBytes = codexApp + codex.others.reduce((n, e) => n + (e.rss ?? 0), 0);
  const codexProcessCount = codex.app.length + codex.others.length;
  if (codexProcessCount > 0) top.push({ name: 'Codex', bytes: codexBytes, provider: 'codex' });
  top.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));

  const breakdown: MachineKindTotal[] = breakdownOf(all);
  if (codex.app.length > 0) {
    breakdown.push({ kind: 'codexApp', bytes: codexApp, count: codex.app.length });
    breakdown.sort((a, b) => b.bytes - a.bytes); // stable: equal sizes keep the panel's order
  }

  const out: MachineRamSummary = {
    totalBytes: mem.totalBytes,
    sessionsBytes: sessionsBytes + codexBytes,
    sessionCount: live.size,
    codexBytes,
    codexProcessCount,
    breakdown,
    top: top.slice(0, MACHINE_RAM_TOP),
    measuredAt: snap.at,
  };
  if (mem.usedBytes !== undefined) out.usedBytes = mem.usedBytes;
  if (mem.freeBytes !== undefined) out.freeBytes = mem.freeBytes;
  if (mem.pressure !== undefined) out.pressure = mem.pressure;
  if (mem.swapUsedBytes !== undefined) out.swapUsedBytes = mem.swapUsedBytes;
  return out;
}

/**
 * Codex's processes outside every Claude session: each Codex process (RSS in
 * `app`) and what they started (`others`, with their own kind). Each pid once.
 */
function codexTree(
  snap: MachineSnapshot,
  claudeRoots: Set<number>,
): { app: number[]; others: { kind: KindTotal['kind']; rss?: number }[] } {
  const out = { app: [] as number[], others: [] as { kind: KindTotal['kind']; rss?: number }[] };
  const codex = snap.codex;
  if (!codex || codex.size === 0) return out;
  const { rows } = snap;
  const kids = new Map<number, number[]>();
  for (const r of rows.values()) {
    if (r.ppid === r.pid) continue;
    const list = kids.get(r.ppid);
    if (list) list.push(r.pid);
    else kids.set(r.ppid, [r.pid]);
  }
  const counted = new Set<number>();
  for (const [pid, what] of codex) {
    if (what !== 'codex' || counted.has(pid) || !rows.has(pid)) continue;
    if (ownerOf(pid, claudeRoots, rows) !== undefined) continue;
    const stack = [pid];
    while (stack.length > 0) {
      const p = stack.pop() as number;
      if (counted.has(p) || claudeRoots.has(p) || codex.get(p) === 'excluded') continue;
      const row = rows.get(p);
      if (!row) continue;
      counted.add(p);
      if (codex.get(p) === 'codex') out.app.push(row.rss ?? 0);
      else out.others.push({ kind: row.kind, rss: row.rss });
      stack.push(...(kids.get(p) ?? []));
    }
  }
  return out;
}

/** Same columns as sessionInspect's PS_LINE; only pid and the command are taken here. */
const PS_ARGS_LINE = /^\s*(\d+)\s+\d+\s+(?:\d+\s+)?\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4}\s+(.+)$/;
const CODEX_BUNDLE = /\/(?:ChatGPT|Codex[^/]*)\.app\//;
const CHATGPT_MAIN = /\/ChatGPT\.app\/Contents\/MacOS\/ChatGPT(\s|$)/;
const CODEX_BINARY = /^codex([-_.][\w.-]*)?$/i;
const NODE_LIKE = /^(node|bun|deno)$/;

/** pid → Codex process, from the poller's `ps` output. The command lines stay here. */
export function codexProcesses(psOut: string): Map<number, CodexProcess> {
  const out = new Map<number, CodexProcess>();
  for (const line of psOut.split('\n')) {
    const m = PS_ARGS_LINE.exec(line);
    if (!m) continue;
    const args = m[2].trim();
    const pid = Number(m[1]);
    if (CHATGPT_MAIN.test(args)) {
      out.set(pid, 'excluded');
      continue;
    }
    const words = args.split(/\s+/);
    const exe = words[0].split('/').pop() ?? '';
    const script = (words[1] ?? '').split('/');
    const viaNode =
      NODE_LIKE.test(exe) &&
      (script.includes('codex') || CODEX_BINARY.test(script[script.length - 1] ?? ''));
    if (CODEX_BUNDLE.test(args) || CODEX_BINARY.test(exe) || viaNode) out.set(pid, 'codex');
  }
  return out;
}

/** `vm_stat` → used (Activity Monitor's formula) and never-used bytes; null when unreadable. */
export function parseVmStat(out: string): { usedBytes: number; freeBytes: number } | null {
  const size = /page size of (\d+) bytes/.exec(out);
  if (!size) return null;
  const page = Number(size[1]);
  const pages = (label: string): number | undefined => {
    const m = new RegExp(`^${label}:\\s+(\\d+)\\.?\\s*$`, 'm').exec(out);
    return m ? Number(m[1]) : undefined;
  };
  const free = pages('Pages free');
  const anon = pages('Anonymous pages');
  const purgeable = pages('Pages purgeable') ?? 0;
  const wired = pages('Pages wired down');
  const compressed = pages('Pages occupied by compressor') ?? 0;
  if (free === undefined || anon === undefined || wired === undefined) return null;
  return {
    usedBytes: (Math.max(anon - purgeable, 0) + wired + compressed) * page,
    freeBytes: free * page,
  };
}

const PRESSURE: Record<string, MemoryPressure> = { '1': 'normal', '2': 'warn', '4': 'critical' };
const UNIT: Record<string, number> = { K: 1024, M: 1024 ** 2, G: 1024 ** 3 };

/** `sysctl kern.memorystatus_vm_pressure_level vm.swapusage` → pressure and swap in use. */
export function parseSysctl(out: string): Pick<MachineMemory, 'pressure' | 'swapUsedBytes'> {
  const res: Pick<MachineMemory, 'pressure' | 'swapUsedBytes'> = {};
  const level = /kern\.memorystatus_vm_pressure_level:\s*(\d+)/.exec(out)?.[1];
  if (level && PRESSURE[level]) res.pressure = PRESSURE[level];
  const swap = /vm\.swapusage:.*?used = ([\d.]+)([KMG])/.exec(out);
  if (swap) res.swapUsedBytes = Math.round(Number(swap[1]) * UNIT[swap[2]]);
  return res;
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 3000 }, (err, stdout) => resolve(err ? '' : stdout));
  });
}

/** The Mac's memory right now: vm_stat + sysctl (no shell), else what Node knows. */
export async function readMachineMemory(): Promise<MachineMemory> {
  const totalBytes = os.totalmem();
  if (process.platform === 'win32') {
    // Windows (Q25): os.freemem() is the "Available" figure, so total − available
    // is Task Manager's "In use". No pressure level or swap reading here.
    const freeBytes = os.freemem();
    return { totalBytes, usedBytes: totalBytes - freeBytes, freeBytes };
  }
  const [vmOut, sysOut] = await Promise.all([
    run('vm_stat', []),
    run('sysctl', ['kern.memorystatus_vm_pressure_level', 'vm.swapusage']),
  ]);
  const vm = parseVmStat(vmOut);
  const base: MachineMemory = vm ? { totalBytes, ...vm } : { totalBytes, freeBytes: os.freemem() };
  return { ...base, ...parseSysctl(sysOut) };
}

/**
 * Holds the poller's newest snapshot; a tokened office's request summarises it.
 * The memory read failing still answers with the session figures.
 */
export class MachineRamBoard {
  private snap: MachineSnapshot | null = null;

  constructor(
    private readonly readMemory: () => Promise<MachineMemory> = readMachineMemory,
    private readonly totalMem: () => number = () => os.totalmem(),
  ) {}

  note(snap: MachineSnapshot): void {
    this.snap = snap;
  }

  async summary(): Promise<MachineRamSummary | null> {
    const snap = this.snap;
    if (!snap) return null;
    let mem: MachineMemory;
    try {
      mem = await this.readMemory();
    } catch {
      mem = { totalBytes: this.totalMem() };
    }
    return machineRamSummary(snap, mem);
  }
}

/** The board the running server's poller feeds and its message handler reads. */
export const machineRamBoard = new MachineRamBoard();

/** The `machineRam` reply to a tokened office (the read-only gate refuses the request before this). */
export async function machineRamReply(
  board: MachineRamBoard = machineRamBoard,
): Promise<Record<string, unknown>> {
  const s = await board.summary();
  return s ? { type: 'machineRam', ok: true, ...s } : { type: 'machineRam', ok: false };
}
