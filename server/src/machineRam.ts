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

export interface MachineSnapshot {
  rows: Map<number, PsRow>;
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
}

export interface SessionRam {
  name: string;
  bytes: number;
  agentId?: number;
}

export interface MachineRamSummary extends MachineMemory {
  sessionsBytes: number;
  sessionCount: number;
  breakdown: KindTotal[];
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
  top.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));

  const out: MachineRamSummary = {
    totalBytes: mem.totalBytes,
    sessionsBytes,
    sessionCount: live.size,
    breakdown: breakdownOf(all),
    top: top.slice(0, MACHINE_RAM_TOP),
    measuredAt: snap.at,
  };
  if (mem.usedBytes !== undefined) out.usedBytes = mem.usedBytes;
  if (mem.freeBytes !== undefined) out.freeBytes = mem.freeBytes;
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

/** The Mac's memory right now: vm_stat, else what Node knows. */
export async function readMachineMemory(): Promise<MachineMemory> {
  const totalBytes = os.totalmem();
  const out = await new Promise<string>((resolve) => {
    execFile('vm_stat', [], { timeout: 3000 }, (err, stdout) => resolve(err ? '' : stdout));
  });
  const vm = parseVmStat(out);
  return vm ? { totalBytes, ...vm } : { totalBytes, freeBytes: os.freemem() };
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
