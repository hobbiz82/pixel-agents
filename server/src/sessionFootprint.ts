/**
 * mptl fork: the footprint of one Claude session — what it made during its
 * life, read from what its transcript records, never guessed. Shown in the
 * session RAM panel and the Lưu trữ confirm so anh can clean up old work.
 *
 * Read-only and on demand: the transcript and its sub-agent transcripts
 * (`<id>/subagents/*.jsonl`, where sub-agents' Write/Edit/commits live) are
 * streamed line by line, capped at FOOTPRINT_MAX_BYTES. Then a LOCAL check of
 * what still exists: `stat` for folders, worktrees and written files, and
 * `git for-each-ref` (no network) for branches. Anything that cannot be told
 * is null ("chưa rõ" on the page).
 *
 * Commands are parsed here and never leave: only the folder paths, branch
 * names and PR links they name reach the page, and only a tokened page
 * (inspectFootprint is privileged like every message but webviewReady).
 */
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as readline from 'node:readline';

import {
  FOOTPRINT_CONCURRENCY,
  FOOTPRINT_MAX_BYTES,
  FOOTPRINT_MAX_GIT_DIRS,
  FOOTPRINT_MAX_LIST,
  FOOTPRINT_MAX_SUBAGENT_FILES,
  FOOTPRINT_MAX_WRITTEN,
  FOOTPRINT_REMEMBERED,
  FOOTPRINT_REVEAL_TIMEOUT_MS,
  FOOTPRINT_TAIL_BYTES,
} from './constants.js';
import { defaultInspectIO } from './sessionInspect.js';

// ── Bash commands ───────────────────────────────────────────

interface Tok {
  text: string;
  /** Holds `$` or a backtick outside single quotes: its value is not known here. */
  dynamic: boolean;
  /** Starts with an unquoted `~`. */
  tilde: boolean;
}

/** Heredoc bodies are data (commit messages), not commands. */
const HEREDOC = /<<-?[ \t]*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g;

/** A small shell lexer: words with quotes resolved; null separates commands. */
function lex(cmd: string): (Tok | null)[] {
  const src = cmd.replace(HEREDOC, '');
  const out: (Tok | null)[] = [];
  let cur: Tok | null = null;
  const word = (): Tok => (cur ??= { text: '', dynamic: false, tilde: false });
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t') {
      flush();
      i++;
    } else if ('\n;&|()'.includes(ch)) {
      flush();
      out.push(null);
      i++;
    } else if (ch === '\\') {
      if (src[i + 1] !== '\n') word().text += src[i + 1] ?? '';
      i += 2;
    } else if (ch === "'") {
      const end = src.indexOf("'", i + 1);
      const stop = end < 0 ? src.length : end;
      word().text += src.slice(i + 1, stop);
      i = stop + 1;
    } else if (ch === '"') {
      const w = word();
      let j = i + 1;
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\' && j + 1 < src.length) {
          w.text += src[j + 1];
          j += 2;
          continue;
        }
        if (src[j] === '$' || src[j] === '`') w.dynamic = true;
        w.text += src[j];
        j++;
      }
      i = j + 1;
    } else if (ch === '#' && !cur) {
      while (i < src.length && src[i] !== '\n') i++;
    } else {
      const w = word();
      if (ch === '$' || ch === '`') w.dynamic = true;
      if (ch === '~' && w.text === '') w.tilde = true;
      w.text += ch;
      i++;
    }
  }
  flush();
  return out;
}

function resolveTok(tok: Tok | undefined, base: string | null, home: string): string | null {
  if (!tok || tok.dynamic || !tok.text) return null;
  let s = tok.text;
  if (tok.tilde) {
    if (s !== '~' && !s.startsWith('~/')) return null; // ~user
    s = home + s.slice(1);
  }
  if (path.isAbsolute(s)) return path.normalize(s);
  return base ? path.resolve(base, s) : null;
}

const BRANCH_NAME = /^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]{1,200}$/;

function branchName(tok: Tok | undefined): string | null {
  if (!tok || tok.dynamic || !BRANCH_NAME.test(tok.text)) return null;
  if (tok.text.endsWith('.lock') || tok.text.endsWith('/')) return null;
  return tok.text;
}

export interface BashFootprint {
  /** Worktree folders added; null = the path is not known (a variable). */
  worktrees: (string | null)[];
  /** Branches created (switch -c, checkout -b, worktree add -b). */
  branches: { name: string; dir: string | null }[];
  commits: number;
  pushes: number;
  prCreates: number;
}

/** What one Bash command makes, from its words (run in `cwd`). */
export function bashFootprint(cmd: string, cwd: string | null, home: string): BashFootprint {
  const out: BashFootprint = { worktrees: [], branches: [], commits: 0, pushes: 0, prCreates: 0 };
  let base = cwd;
  const segments: Tok[][] = [[]];
  for (const t of lex(cmd)) {
    if (t) segments[segments.length - 1].push(t);
    else segments.push([]);
  }
  for (const seg of segments) {
    if (seg.length === 0) continue;
    if (seg[0].text === 'cd') {
      base = seg[1] ? resolveTok(seg[1], base, home) : home;
      continue;
    }
    const gi = seg.findIndex((t) => !t.dynamic && (t.text === 'git' || t.text.endsWith('/git')));
    const hi = seg.findIndex((t) => !t.dynamic && t.text === 'gh');
    if (hi >= 0 && seg[hi + 1]?.text === 'pr' && seg[hi + 2]?.text === 'create') out.prCreates++;
    if (gi < 0) continue;
    let dir = base;
    let k = gi + 1;
    while (k < seg.length) {
      const t = seg[k].text;
      if (t === '-C') {
        dir = resolveTok(seg[k + 1], dir, home);
        k += 2;
      } else if (t === '-c') k += 2;
      else if (t.startsWith('-')) k++;
      else break;
    }
    const sub = seg[k]?.text;
    const args = seg.slice(k + 1);
    if (sub === 'commit') out.commits++;
    else if (sub === 'push') out.pushes++;
    else if (sub === 'worktree' && args[0]?.text === 'add') {
      let wtPath: string | null | undefined;
      for (let j = 1; j < args.length; j++) {
        const a = args[j].text;
        if (a === '-b' || a === '-B') {
          const name = branchName(args[j + 1]);
          if (name) out.branches.push({ name, dir });
          j++;
        } else if (a === '--reason') j++;
        else if (a.startsWith('-')) continue;
        else if (wtPath === undefined) wtPath = resolveTok(args[j], dir, home);
      }
      if (wtPath !== undefined) out.worktrees.push(wtPath);
    } else if (sub === 'switch' || sub === 'checkout') {
      const flags = sub === 'switch' ? ['-c', '-C', '--create', '--force-create'] : ['-b', '-B'];
      for (let j = 0; j < args.length; j++) {
        if (!flags.includes(args[j].text)) continue;
        const name = branchName(args[j + 1]);
        if (name) out.branches.push({ name, dir });
        break;
      }
    }
  }
  return out;
}

const PR_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;

export function prUrlFrom(text: string): string | undefined {
  return text.match(PR_URL)?.[0];
}

// ── Transcript records ──────────────────────────────────────

export interface Tally {
  ok: number;
  /** The command reported an error (a chain counts as a whole). */
  failed: number;
  /** No result was recorded (the session stopped mid-command). */
  unknown: number;
}

interface Pending {
  bash?: BashFootprint;
  write?: string;
  edit?: string;
  cwd: string | null;
}

interface RawBranch {
  name: string;
  made: boolean;
  dirs: string[];
}

export interface RawFootprint {
  firstAt?: string;
  lastAt?: string;
  folders: { path: string }[];
  worktrees: { path: string }[];
  branches: RawBranch[];
  commits: Tally;
  pushes: Tally;
  prs: { url: string | null }[];
  written: { path: string }[];
  edits: number;
  editedFiles: number;
  /** A list reached its cap: there were more. */
  capped: boolean;
}

/** `/x/.claude/worktrees/<name>/sub` → `/x/.claude/worktrees/<name>`. */
function worktreeRoot(dir: string): string | null {
  const m = /^(.*\/\.claude\/worktrees\/[^/]+)/.exec(dir);
  return m ? m[1] : null;
}

const tally = (): Tally => ({ ok: 0, failed: 0, unknown: 0 });

function resultText(block: Record<string, unknown>, rec: Record<string, unknown>): string {
  const parts: string[] = [];
  const c = block.content;
  if (typeof c === 'string') parts.push(c);
  else if (Array.isArray(c)) {
    for (const x of c) {
      const t = (x as { text?: unknown } | null)?.text;
      if (typeof t === 'string') parts.push(t);
    }
  }
  const tur = rec.toolUseResult as { stdout?: unknown } | undefined;
  if (tur && typeof tur === 'object' && typeof tur.stdout === 'string') parts.push(tur.stdout);
  return parts.join('\n');
}

/** Feeds on transcript lines (any order of files); `result()` sums them up. */
export class FootprintCollector {
  private firstMs = Infinity;
  private lastMs = -Infinity;
  private firstAt?: string;
  private lastAt?: string;
  private readonly folders = new Set<string>();
  private readonly worktrees = new Set<string>();
  private readonly branches = new Map<string, RawBranch>();
  private readonly pending = new Map<string, Pending>();
  private readonly written = new Set<string>();
  private readonly edited = new Set<string>();
  private edits = 0;
  private readonly commits = tally();
  private readonly pushes = tally();
  private readonly prs: { url: string | null }[] = [];
  private capped = false;

  constructor(private readonly home: string) {}

  private add<T>(set: Set<T>, v: T, max = FOOTPRINT_MAX_LIST): void {
    if (set.has(v)) return;
    if (set.size >= max) this.capped = true;
    else set.add(v);
  }

  private branch(name: string, made: boolean, dir: string | null): void {
    let b = this.branches.get(name);
    if (!b) {
      if (this.branches.size >= FOOTPRINT_MAX_LIST) {
        this.capped = true;
        return;
      }
      b = { name, made, dirs: [] };
      this.branches.set(name, b);
    }
    if (made) b.made = true;
    if (dir && !b.dirs.includes(dir) && b.dirs.length < 5) b.dirs.push(dir);
  }

  /** Only the record's time (the end of a capped file). */
  time(line: string): void {
    const m = /"timestamp":"([^"]+)"/.exec(line);
    if (m) this.noteTime(m[1]);
  }

  private noteTime(ts: unknown): void {
    if (typeof ts !== 'string') return;
    const ms = Date.parse(ts);
    if (!Number.isFinite(ms)) return;
    if (ms < this.firstMs) {
      this.firstMs = ms;
      this.firstAt = ts;
    }
    if (ms > this.lastMs) {
      this.lastMs = ms;
      this.lastAt = ts;
    }
  }

  line(text: string): void {
    if (!text.trim()) return;
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return; // a cut last line, or junk
    }
    if (!e || typeof e !== 'object') return;
    this.noteTime(e.timestamp);
    const cwd = typeof e.cwd === 'string' && path.isAbsolute(e.cwd) ? e.cwd : null;
    if (cwd) {
      this.add(this.folders, cwd);
      const root = worktreeRoot(cwd);
      if (root) this.add(this.worktrees, root);
    }
    if (typeof e.gitBranch === 'string' && e.gitBranch && e.gitBranch !== 'HEAD') {
      this.branch(e.gitBranch, false, cwd);
    }
    const content = (e.message as { content?: unknown } | undefined)?.content;
    if (!Array.isArray(content)) return;
    for (const b of content) {
      if (!b || typeof b !== 'object') continue;
      const block = b as Record<string, unknown>;
      if (e.type === 'assistant' && block.type === 'tool_use' && typeof block.id === 'string') {
        this.toolUse(block, cwd);
      } else if (
        e.type === 'user' &&
        block.type === 'tool_result' &&
        typeof block.tool_use_id === 'string'
      ) {
        const p = this.pending.get(block.tool_use_id);
        if (!p) continue;
        this.pending.delete(block.tool_use_id);
        this.settle(p, block.is_error === true ? 'failed' : 'ok', resultText(block, e));
      }
    }
  }

  private toolUse(block: Record<string, unknown>, cwd: string | null): void {
    const input = (block.input ?? {}) as Record<string, unknown>;
    const p: Pending = { cwd };
    if (block.name === 'Bash' && typeof input.command === 'string') {
      p.bash = bashFootprint(input.command, cwd, this.home);
      const f = p.bash;
      const any = f.worktrees.length + f.branches.length + f.commits + f.pushes + f.prCreates > 0;
      if (!any) return;
    } else if (block.name === 'Write' && typeof input.file_path === 'string') {
      p.write = input.file_path;
    } else if (
      (block.name === 'Edit' || block.name === 'MultiEdit') &&
      typeof input.file_path === 'string'
    ) {
      p.edit = input.file_path;
    } else if (block.name === 'NotebookEdit' && typeof input.notebook_path === 'string') {
      p.edit = input.notebook_path;
    } else return;
    this.pending.set(block.id as string, p);
  }

  private settle(p: Pending, outcome: keyof Tally, text: string): void {
    if (p.write !== undefined) {
      if (outcome !== 'failed') this.add(this.written, p.write, FOOTPRINT_MAX_WRITTEN);
      return;
    }
    if (p.edit !== undefined) {
      if (outcome !== 'failed') {
        this.edits++;
        this.edited.add(p.edit);
      }
      return;
    }
    const f = p.bash;
    if (!f) return;
    this.commits[outcome] += f.commits;
    this.pushes[outcome] += f.pushes;
    if (outcome === 'failed') return;
    for (const w of f.worktrees) if (w) this.add(this.worktrees, w);
    for (const b of f.branches) this.branch(b.name, true, b.dir ?? p.cwd);
    const urls = [...new Set(text.match(PR_URL) ?? [])];
    for (let i = 0; i < f.prCreates; i++) {
      if (this.prs.length >= FOOTPRINT_MAX_LIST) {
        this.capped = true;
        break;
      }
      this.prs.push({ url: urls[i] ?? null });
    }
  }

  result(): RawFootprint {
    // Commands that never got a result: their claims stay, checked on disk later.
    for (const p of this.pending.values()) this.settle(p, 'unknown', '');
    this.pending.clear();
    const out: RawFootprint = {
      folders: [...this.folders].map((p) => ({ path: p })),
      worktrees: [...this.worktrees].map((p) => ({ path: p })),
      branches: [...this.branches.values()],
      commits: { ...this.commits },
      pushes: { ...this.pushes },
      prs: [...this.prs],
      written: [...this.written].map((p) => ({ path: p })),
      edits: this.edits,
      editedFiles: this.edited.size,
      capped: this.capped,
    };
    if (this.firstAt) out.firstAt = this.firstAt;
    if (this.lastAt) out.lastAt = this.lastAt;
    return out;
  }
}

// ── Reading + local existence check ─────────────────────────

export type StatKind = 'dir' | 'file' | null | 'unknown';

export interface FootprintIO {
  home: string;
  /** Lines of the first `maxBytes` of a file; throws when the file is missing. */
  readLines(
    file: string,
    maxBytes: number,
  ): Promise<{
    lines: AsyncIterable<string> | Iterable<string>;
    truncated: boolean;
    bytes?: number;
  }>;
  /** Sub-agent transcripts of this session, sorted. */
  subagentFiles(file: string): Promise<string[]>;
  tail(file: string, bytes: number): Promise<string>;
  /** null = gone; 'unknown' = not allowed to look (macOS privacy) or another error. */
  stat(p: string): Promise<StatKind>;
  git(cwd: string, args: string[]): Promise<string>;
}

export interface Place {
  path: string;
  /** null = could not tell. */
  exists: boolean | null;
}

export interface FootprintBranch {
  name: string;
  /** Created by this session (not only worked on). */
  made: boolean;
  exists: boolean | null;
}

export interface SessionFootprint {
  transcript: string;
  firstAt?: string;
  lastAt?: string;
  folders: Place[];
  worktrees: Place[];
  branches: FootprintBranch[];
  commits: Tally;
  pushes: Tally;
  prs: { url: string | null }[];
  written: Place[];
  edits: number;
  editedFiles: number;
  subagentFiles: number;
  /** The read stopped at FOOTPRINT_MAX_BYTES: counts are a floor. */
  truncated: boolean;
  capped: boolean;
}

async function inChunks<T, R>(items: T[], fn: (t: T) => Promise<R>, size = 50): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

async function places(list: { path: string }[], want: 'dir' | 'file', io: FootprintIO) {
  return inChunks(list, async ({ path: p }): Promise<Place> => {
    const k = await io.stat(p).catch((): StatKind => 'unknown');
    return { path: p, exists: k === 'unknown' ? null : k === want };
  });
}

/** Branch existence from the local refs of every repo the session's folders belong to. */
async function checkBranches(
  branches: RawBranch[],
  existingDirs: string[],
  io: FootprintIO,
): Promise<FootprintBranch[]> {
  const extra = branches.flatMap((b) => b.dirs).filter((d) => !existingDirs.includes(d));
  const extraKinds = await inChunks([...new Set(extra)], (d) =>
    io.stat(d).catch((): StatKind => 'unknown'),
  );
  const dirs = [
    ...existingDirs,
    ...[...new Set(extra)].filter((_, i) => extraKinds[i] === 'dir'),
  ].slice(0, FOOTPRINT_MAX_GIT_DIRS);
  const repoOf = new Map<string, string>();
  await Promise.all(
    dirs.map(async (d) => {
      const out = await io
        .git(d, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
        .catch(() => '');
      if (out.trim()) repoOf.set(d, out.trim());
    }),
  );
  const refs = new Map<string, Set<string>>();
  const reps = new Map<string, string>();
  for (const [d, repo] of repoOf) if (!reps.has(repo)) reps.set(repo, d);
  await Promise.all(
    [...reps].map(async ([repo, d]) => {
      const out = await io
        .git(d, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'])
        .catch(() => null);
      if (out !== null) refs.set(repo, new Set(out.split('\n').map((s) => s.trim())));
    }),
  );
  return branches.map((b) => {
    let exists: boolean | null = null;
    if ([...refs.values()].some((s) => s.has(b.name))) exists = true;
    else if (b.dirs.some((d) => refs.has(repoOf.get(d) ?? ''))) exists = false;
    return { name: b.name, made: b.made, exists };
  });
}

/** Stream a Claude transcript (and its sub-agents), then check what still exists. */
export async function scanSessionFootprint(
  file: string,
  io: FootprintIO,
): Promise<SessionFootprint> {
  const c = new FootprintCollector(io.home);
  let budget = FOOTPRINT_MAX_BYTES;
  const main = await io.readLines(file, budget);
  for await (const l of main.lines) c.line(l);
  budget -= main.bytes ?? 0;
  let truncated = main.truncated;
  if (main.truncated) {
    const tail = await io.tail(file, FOOTPRINT_TAIL_BYTES).catch(() => '');
    for (const l of tail.split('\n')) c.time(l);
  }
  const subs = (await io.subagentFiles(file).catch(() => [])).slice(
    0,
    FOOTPRINT_MAX_SUBAGENT_FILES,
  );
  let read = 0;
  for (const s of subs) {
    if (budget <= 0) {
      truncated = true;
      break;
    }
    const r = await io.readLines(s, budget).catch(() => null);
    if (!r) continue;
    read++;
    for await (const l of r.lines) c.line(l);
    budget -= r.bytes ?? 0;
    if (r.truncated) truncated = true;
  }
  const raw = c.result();
  const [folders, worktrees, written] = await Promise.all([
    places(raw.folders, 'dir', io),
    places(raw.worktrees, 'dir', io),
    places(raw.written, 'file', io),
  ]);
  const existing = [...folders, ...worktrees].filter((p) => p.exists).map((p) => p.path);
  const branches = await checkBranches(raw.branches, [...new Set(existing)], io);
  const out: SessionFootprint = {
    transcript: file,
    folders,
    worktrees,
    branches,
    commits: raw.commits,
    pushes: raw.pushes,
    prs: raw.prs,
    written,
    edits: raw.edits,
    editedFiles: raw.editedFiles,
    subagentFiles: read,
    truncated,
    capped: raw.capped,
  };
  if (raw.firstAt) out.firstAt = raw.firstAt;
  if (raw.lastAt) out.lastAt = raw.lastAt;
  return out;
}

export function defaultFootprintIO(): FootprintIO {
  const inspect = defaultInspectIO();
  return {
    home: os.homedir(),
    readLines: async (file, maxBytes) => {
      const { size } = await stat(file);
      const bytes = Math.min(size, Math.max(maxBytes, 0));
      if (bytes === 0) return { lines: [], truncated: size > 0, bytes: 0 };
      const input = createReadStream(file, { start: 0, end: bytes - 1 });
      return {
        lines: readline.createInterface({ input, crlfDelay: Infinity }),
        truncated: size > bytes,
        bytes,
      };
    },
    subagentFiles: async (file) => {
      const dir = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
      const names = await readdir(dir).catch(() => [] as string[]);
      return names
        .filter((n) => n.endsWith('.jsonl'))
        .sort()
        .map((n) => path.join(dir, n));
    },
    tail: inspect.tail,
    stat: async (p) => {
      try {
        const s = await stat(p);
        if (s.isDirectory()) return 'dir';
        return s.isFile() ? 'file' : 'unknown';
      } catch (err) {
        const code = (err as { code?: unknown }).code;
        return code === 'ENOENT' || code === 'ENOTDIR' ? null : 'unknown';
      }
    },
    git: inspect.git,
  };
}

// ── Reply to the office ─────────────────────────────────────

let running = 0;
const queue: (() => void)[] = [];
const inFlight = new Map<string, Promise<SessionFootprint>>();

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= FOOTPRINT_CONCURRENCY) await new Promise<void>((r) => queue.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    queue.shift()?.();
  }
}

/**
 * The `sessionFootprint` message for one agent. Two offices (or the panel and
 * the confirm) asking for the same transcript at once share one read.
 */
export async function footprintReply(
  id: number,
  target: { provider?: string; file?: string },
  io: FootprintIO = defaultFootprintIO(),
): Promise<Record<string, unknown>> {
  const { provider, file } = target;
  if (provider !== 'claude' || !file) return { type: 'sessionFootprint', id, ok: false };
  let work = inFlight.get(file);
  if (!work) {
    work = limited(() => scanSessionFootprint(file, io));
    inFlight.set(file, work);
    const done = () => {
      if (inFlight.get(file) === work) inFlight.delete(file);
    };
    work.then(done, done);
  }
  try {
    const fp = await work;
    rememberFootprint(file, fp);
    return { type: 'sessionFootprint', id, ok: true, ...fp };
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (code === 'ENOENT')
      return { type: 'sessionFootprint', id, ok: false, reason: 'no_transcript' };
    console.error('[Pixel Agents] sessionFootprint failed:', err);
    return { type: 'sessionFootprint', id, ok: false, reason: 'failed' };
  }
}

// ── Hiện trong Finder ───────────────────────────────────────

/** Paths the last footprint of each transcript listed: the only ones Finder may show. */
const remembered = new Map<string, Set<string>>();

export function rememberFootprint(
  file: string,
  fp: Pick<SessionFootprint, 'folders' | 'worktrees' | 'written'>,
): void {
  remembered.delete(file);
  remembered.set(file, new Set([...fp.folders, ...fp.worktrees, ...fp.written].map((p) => p.path)));
  while (remembered.size > FOOTPRINT_REMEMBERED) {
    const oldest = remembered.keys().next().value;
    if (oldest === undefined) break;
    remembered.delete(oldest);
  }
}

export interface RevealIO {
  platform: NodeJS.Platform;
  /** null = could not tell. */
  exists: (p: string) => Promise<boolean | null>;
  /** Select the path in Finder (it is not opened, moved or changed). */
  open: (p: string) => Promise<void>;
}

export function defaultRevealIO(): RevealIO {
  const footprintIO = defaultFootprintIO();
  return {
    platform: process.platform,
    exists: async (p) => {
      const kind = await footprintIO.stat(p);
      return kind === 'unknown' ? null : kind !== null;
    },
    open: (p) =>
      new Promise((resolve, reject) => {
        // No shell; the path is absolute, so it can never read as an option.
        execFile('/usr/bin/open', ['-R', p], { timeout: FOOTPRINT_REVEAL_TIMEOUT_MS }, (err) =>
          err ? reject(err) : resolve(),
        );
      }),
  };
}

/**
 * The `footprintPathRevealed` reply. Finder shows a path only when the last
 * footprint of this agent's transcript listed it and it still exists: the page
 * cannot name a path of its own.
 */
export async function revealReply(
  id: number,
  target: { provider?: string; file?: string },
  requested: unknown,
  io: RevealIO = defaultRevealIO(),
): Promise<Record<string, unknown>> {
  const p = typeof requested === 'string' ? requested : '';
  const reply = (ok: boolean, reason?: string) => ({
    type: 'footprintPathRevealed',
    id,
    path: p,
    ok,
    ...(reason ? { reason } : {}),
  });
  const { provider, file } = target;
  if (provider !== 'claude' || !file || !path.isAbsolute(p)) return reply(false, 'not_allowed');
  const listed = remembered.get(file);
  if (!listed) return reply(false, 'not_read');
  if (!listed.has(p)) return reply(false, 'not_allowed');
  if (io.platform !== 'darwin') return reply(false, 'unsupported');
  const exists = await io.exists(p);
  if (exists === false) return reply(false, 'gone');
  if (exists === null) return reply(false, 'failed');
  try {
    await io.open(p);
    return reply(true);
  } catch (err) {
    console.error('[Pixel Agents] Hiện trong Finder failed:', err);
    return reply(false, 'failed');
  }
}
