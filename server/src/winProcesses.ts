/**
 * mptl fork (Q25, Surface): the Windows source for the process readings the Mac
 * takes from `ps`, `lsof` and `launchctl`.
 *
 * Every function here renders Windows data in the exact text form the Mac
 * commands print, so the existing parsers and safety checks (sessionInspect,
 * sessionMeta, machineRam, sessionArchive) read it unchanged:
 *
 * - Processes: one PowerShell `Get-CimInstance Win32_Process` (≈ 1 s measured
 *   30/11 on the Surface) → `ps -axo pid=,ppid=,rss=,lstart=,args=` lines, UTC.
 *   Claude Code's `claude.exe` is named `claude` (an engine); the Claude app's
 *   own `claude.exe` (Electron, WindowsApps) is named `Claude`, as on the Mac.
 *   A process whose parent is gone, or whose parent pid now belongs to a newer
 *   process, gets ppid 1: the orphan mark launchd gives on the Mac.
 * - Ports: `netstat -ano` (≈ 60 ms) → `lsof -Fpn` lines.
 * - Managed processes: services.exe stands in for launchd, so a service and
 *   everything under it is never stopped.
 * - Start time of one pid: `Get-Process … StartTime.ToFileTimeUtc()`, the same
 *   FILETIME Claude writes as `procStart` in ~/.claude/sessions/<pid>.json
 *   (measured 30/11: equal to the digit; CIM's CreationDate drops the last one).
 *
 * Command lines are only classified on the server and never sent.
 * Read-only: nothing here writes or signals.
 */
import { execFile } from 'node:child_process';

export interface WinProc {
  pid: number;
  ppid: number;
  /** Working set in bytes (Task Manager's memory column). */
  ws: number;
  /** Creation time as a FILETIME string (100 ns since 1601, UTC); '0' = unknown. */
  created: string;
  exe: string | null;
  name: string;
  cmd: string | null;
}

const FILETIME_UNIX_EPOCH = 116444736000000000n;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function filetime(s: string): bigint | null {
  if (!/^\d+$/.test(s)) return null;
  const ft = BigInt(s);
  return ft > FILETIME_UNIX_EPOCH ? ft : null;
}

/** FILETIME → `ps -o lstart` with TZ=UTC LC_ALL=C ("Mon Nov  2 00:00:00 2026"). */
export function filetimeToLstart(s: string): string | null {
  const ft = filetime(s);
  if (ft === null) return null;
  const d = new Date(Number((ft - FILETIME_UNIX_EPOCH) / 10000n));
  const two = (n: number) => String(n).padStart(2, '0');
  const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
  const day = String(d.getUTCDate()).padStart(2, ' ');
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${day} ${time} ${d.getUTCFullYear()}`;
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() ?? p;
}

/** Claude Code's binary (Claude app bundle or the CLI install), not the Claude app itself. */
function isClaudeCode(exe: string): boolean {
  return /[\\/]claude-code[\\/]|[\\/]\.local[\\/]bin[\\/]/i.test(exe);
}

/** The first word ps would show: the program's name without folder or `.exe`. */
function programWord(p: WinProc): string {
  const file = baseName(p.exe ?? p.name);
  if (file.toLowerCase() === 'claude.exe')
    return p.exe && isClaudeCode(p.exe) ? 'claude' : 'Claude';
  return file.replace(/\.exe$/i, '').replace(/\s+/g, '_') || 'unknown';
}

/** The arguments after the program, quotes dropped, `\` as `/`, so the Mac rules match. */
function argsAfterProgram(p: WinProc): string {
  const cmd = (p.cmd ?? '').trim();
  if (!cmd) return '';
  let rest: string;
  if (p.exe && cmd.toLowerCase().startsWith(p.exe.toLowerCase())) rest = cmd.slice(p.exe.length);
  else if (cmd.startsWith('"')) {
    const end = cmd.indexOf('"', 1);
    rest = end < 0 ? '' : cmd.slice(end + 1);
  } else rest = cmd.replace(/^\S+/, '');
  return rest.replace(/"/g, '').replace(/\\+/g, '/').trim();
}

/** Win32_Process rows → `ps -axo pid=,ppid=,rss=,lstart=,args=` text. */
export function winProcsToPs(procs: WinProc[]): string {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const lines: string[] = [];
  for (const p of procs) {
    if (p.pid <= 0) continue;
    const lstart = filetimeToLstart(p.created);
    if (!lstart) continue;
    const parent = byPid.get(p.ppid);
    const parentFt = parent ? filetime(parent.created) : null;
    const ownFt = filetime(p.created) as bigint;
    const orphan = !parent || p.ppid <= 0 || (parentFt !== null && parentFt > ownFt);
    const ppid = orphan ? 1 : p.ppid;
    const args = argsAfterProgram(p);
    const command = args ? `${programWord(p)} ${args}` : programWord(p);
    lines.push(`${p.pid} ${ppid} ${Math.floor(p.ws / 1024)} ${lstart} ${command}`);
  }
  return lines.join('\n') + '\n';
}

/** The PowerShell JSON (one object or an array) → rows; malformed rows are dropped. */
export function parseWinProcs(text: string): WinProc[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : [raw];
  const out: WinProc[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (!Number.isInteger(r.p) || !Number.isInteger(r.pp)) continue;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    out.push({
      pid: r.p as number,
      ppid: r.pp as number,
      ws: typeof r.ws === 'number' && r.ws >= 0 ? r.ws : 0,
      created: typeof r.c === 'string' ? r.c : '0',
      exe: str(r.exe),
      name: str(r.n) ?? '',
      cmd: str(r.cmd),
    });
  }
  return out;
}

const NETSTAT_TCP = /^\s*TCP\s+(\S+)\s+(\S+)\s+(\S+)\s+(\d+)\s*$/;

/** `netstat -ano` → `lsof -Fpn` text for one TCP state (LISTENING or ESTABLISHED). */
export function netstatToLsof(out: string, state: 'LISTENING' | 'ESTABLISHED'): string {
  const byPid = new Map<number, string[]>();
  for (const line of out.split(/\r?\n/)) {
    const m = NETSTAT_TCP.exec(line);
    if (!m || m[3] !== state) continue;
    const pid = Number(m[4]);
    if (pid <= 0) continue;
    const name = state === 'LISTENING' ? m[1] : `${m[1]}->${m[2]}`;
    const list = byPid.get(pid);
    if (list) list.push(name);
    else byPid.set(pid, [name]);
  }
  let text = '';
  for (const [pid, names] of byPid) {
    text += `p${pid}\n${names.map((n) => `n${n}\n`).join('')}`;
  }
  return text;
}

/** services.exe as `launchctl list` rows: its tree is the service manager's. */
export function servicesAsLaunchctl(procs: WinProc[]): string {
  const rows = procs
    .filter((p) => p.name.toLowerCase() === 'services.exe')
    .map((p) => `${p.pid}\t0\tservices.exe`);
  return ['PID\tStatus\tLabel', ...rows].join('\n') + '\n';
}

const PROCESS_SCRIPT = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  'Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{',
  ' p = $_.ProcessId; pp = $_.ParentProcessId; ws = $_.WorkingSetSize;',
  " c = $(if ($_.CreationDate) { [string]$_.CreationDate.ToFileTimeUtc() } else { '0' });",
  ' exe = $_.ExecutablePath; n = $_.Name; cmd = $_.CommandLine } } | ConvertTo-Json -Compress',
].join('\n');

function run(file: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

function powershell(script: string, timeoutMs: number): Promise<string> {
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], timeoutMs);
}

const PROCS_TTL_MS = 2000;
let procsAt = -Infinity;
let procsValue: Promise<WinProc[]> | null = null;

/** One process snapshot shared by the readers asking within 2 s (ps + services). */
export function readWinProcs(now: () => number = Date.now): Promise<WinProc[]> {
  if (procsValue && now() - procsAt <= PROCS_TTL_MS) return procsValue;
  procsAt = now();
  const p = powershell(PROCESS_SCRIPT, 15_000).then(parseWinProcs);
  procsValue = p;
  p.catch(() => {
    if (procsValue === p) procsValue = null;
  });
  return p;
}

export async function winPs(): Promise<string> {
  return winProcsToPs(await readWinProcs());
}

export async function winServices(): Promise<string> {
  return servicesAsLaunchctl(await readWinProcs());
}

export async function winPorts(state: 'LISTENING' | 'ESTABLISHED'): Promise<string> {
  return netstatToLsof(await run('netstat', ['-ano'], 10_000), state);
}

/** FILETIME of one process's start, the form of `procStart`; null when it is gone. */
export async function winProcessStart(pid: number): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const out = await powershell(
      `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToFileTimeUtc()`,
      10_000,
    );
    return /^\d+$/.test(out.trim()) ? out.trim() : null;
  } catch {
    return null;
  }
}

/** Full path of one process's program; null when it is gone or unreadable. */
export async function winProcessPath(pid: number): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    return (
      (await powershell(`(Get-Process -Id ${pid} -ErrorAction Stop).Path`, 10_000)).trim() || null
    );
  } catch {
    return null;
  }
}
