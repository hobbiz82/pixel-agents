/**
 * mptl fork: what a Claude session made during its life — worktrees, branches,
 * commits, pushes, PRs, written files — and whether each is still on the
 * machine, as text for the RAM panel and the Lưu trữ confirm. The server reads
 * the transcript and checks the disk (server/src/sessionFootprint.ts); this
 * only turns its answer into Vietnamese. Lists only: nothing here removes
 * anything — a path can be copied, or shown in Finder on the server's Mac.
 */
import { FOOTPRINT_LIST_SHOWN, FOOTPRINT_MAX_MB, FOOTPRINT_TIME_ZONE } from '../constants.js';
import { formatIdle } from './sessionMetaLabels.js';

export interface FootprintPlace {
  path: string;
  /** null = the server could not tell. */
  exists: boolean | null;
}

export interface FootprintBranch {
  name: string;
  made: boolean;
  exists: boolean | null;
}

export interface FootprintTally {
  ok: number;
  failed: number;
  unknown: number;
}

export interface Footprint {
  id: number;
  ok: boolean;
  reason?: string;
  transcript?: string;
  firstAt?: string;
  lastAt?: string;
  folders: FootprintPlace[];
  worktrees: FootprintPlace[];
  branches: FootprintBranch[];
  commits: FootprintTally;
  pushes: FootprintTally;
  prs: { url: string | null }[];
  written: FootprintPlace[];
  edits: number;
  editedFiles: number;
  subagentFiles: number;
  truncated: boolean;
  capped: boolean;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const existsOf = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

function list<T>(v: unknown, one: (r: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const item = one(x as Record<string, unknown>);
    if (item) out.push(item);
  }
  return out;
}

const place = (r: Record<string, unknown>): FootprintPlace | null =>
  typeof r.path === 'string' ? { path: r.path, exists: existsOf(r.exists) } : null;

function tallyOf(v: unknown): FootprintTally {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    ok: isNum(r.ok) ? r.ok : 0,
    failed: isNum(r.failed) ? r.failed : 0,
    unknown: isNum(r.unknown) ? r.unknown : 0,
  };
}

export function parseFootprint(msg: Record<string, unknown>): Footprint | null {
  if (msg.type !== 'sessionFootprint' || !isNum(msg.id)) return null;
  const fp: Footprint = {
    id: msg.id,
    ok: msg.ok === true,
    folders: list(msg.folders, place),
    worktrees: list(msg.worktrees, place),
    branches: list(msg.branches, (r) =>
      typeof r.name === 'string' && typeof r.made === 'boolean'
        ? { name: r.name, made: r.made, exists: existsOf(r.exists) }
        : null,
    ),
    commits: tallyOf(msg.commits),
    pushes: tallyOf(msg.pushes),
    prs: list(msg.prs, (r) => ({ url: typeof r.url === 'string' ? r.url : null })),
    written: list(msg.written, place),
    edits: isNum(msg.edits) ? msg.edits : 0,
    editedFiles: isNum(msg.editedFiles) ? msg.editedFiles : 0,
    subagentFiles: isNum(msg.subagentFiles) ? msg.subagentFiles : 0,
    truncated: msg.truncated === true,
    capped: msg.capped === true,
  };
  for (const k of ['reason', 'transcript', 'firstAt', 'lastAt'] as const) {
    if (typeof msg[k] === 'string') fp[k] = msg[k];
  }
  return fp;
}

export function existsText(exists: boolean | null): string {
  if (exists === null) return 'chưa rõ';
  return exists ? 'còn' : 'không còn';
}

/** "20/11/2026 08:00" in the business time zone. */
function timeText(ms: number): string {
  const p: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-GB', {
    timeZone: FOOTPRINT_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms)) {
    p[part.type] = part.value;
  }
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** First and last record time, and how long that is. */
export function lifeSpanText(fp: Pick<Footprint, 'firstAt' | 'lastAt'>): string {
  const a = fp.firstAt ? Date.parse(fp.firstAt) : NaN;
  const b = fp.lastAt ? Date.parse(fp.lastAt) : NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 'chưa rõ';
  return `${timeText(a)} → ${timeText(b)} (${formatIdle(b - a)})`;
}

function joinVi(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} và ${parts[parts.length - 1]}`;
}

function tallyText(t: FootprintTally, noun: string): string | null {
  if (t.ok + t.failed + t.unknown === 0) return null;
  const extra: string[] = [];
  if (t.failed > 0) extra.push(`${t.failed} lệnh lỗi`);
  if (t.unknown > 0) extra.push(`${t.unknown} chưa rõ kết quả`);
  return `${t.ok} ${noun}${extra.length > 0 ? ` (${extra.join(', ')})` : ''}`;
}

/** One sentence: what the session made. */
export function summaryText(fp: Footprint): string {
  const made = fp.branches.filter((b) => b.made).length;
  const parts: string[] = [];
  if (fp.worktrees.length > 0) parts.push(`${fp.worktrees.length} worktree`);
  if (made > 0) parts.push(`${made} nhánh`);
  const commits = tallyText(fp.commits, 'commit');
  if (commits) parts.push(commits);
  const pushes = tallyText(fp.pushes, 'lần push');
  if (pushes) parts.push(pushes);
  if (fp.prs.length > 0) parts.push(`${fp.prs.length} PR`);
  if (fp.written.length > 0) parts.push(`viết ${fp.written.length} file`);
  if (fp.editedFiles > 0) parts.push(`sửa ${fp.editedFiles} file (${fp.edits} lần sửa)`);
  if (parts.length === 0) {
    return 'Phiên chưa tạo gì đáng kể: không có worktree, nhánh, commit hay file nào được ghi lại.';
  }
  return `Phiên đã tạo ${joinVi(parts)}.`;
}

function leftPart(items: { exists: boolean | null }[], noun: string): string | null {
  const still = items.filter((i) => i.exists === true).length;
  const unknown = items.filter((i) => i.exists === null).length;
  if (still === 0 && unknown === 0) return null;
  const unk = unknown > 0 ? `${unknown} ${noun.split(' ')[0]} chưa rõ` : '';
  if (still === 0) return unk;
  return `${still} ${noun}${unk ? ` (${unk})` : ''}`;
}

/** What the session made that is still on the machine (what archiving leaves behind). */
export function leftBehindText(fp: Footprint): string {
  const parts = [
    leftPart(fp.worktrees, 'worktree'),
    leftPart(
      fp.branches.filter((b) => b.made),
      'nhánh do phiên tạo',
    ),
    leftPart(fp.written, 'file do phiên viết'),
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return 'Không còn worktree, nhánh hay file nào do phiên tạo trên máy.';
  return `Còn trên máy: ${parts.join(', ')}.`;
}

export interface FootprintItem {
  text: string;
  /** còn / không còn / chưa rõ; absent for a PR. */
  status?: string;
  link?: string;
  /** Text the Chép button copies (a path or a branch name). */
  copy?: string;
  /** Path the Finder button shows: only one still on the machine. */
  reveal?: string;
}

export interface FootprintSection {
  key: string;
  title: string;
  items: FootprintItem[];
  /** Items not shown. */
  more: number;
}

/** The lists, empty ones left out, each cut to `shown` items. */
export function footprintSections(
  fp: Footprint,
  shown: number = FOOTPRINT_LIST_SHOWN,
): FootprintSection[] {
  const placeItems = (ps: FootprintPlace[]) =>
    ps.map((p) => ({
      text: p.path,
      status: existsText(p.exists),
      copy: p.path,
      ...(p.exists === true ? { reveal: p.path } : {}),
    }));
  const all: { key: string; title: string; items: FootprintItem[] }[] = [
    { key: 'folders', title: 'Thư mục đã làm việc', items: placeItems(fp.folders) },
    { key: 'worktrees', title: 'Worktree', items: placeItems(fp.worktrees) },
    {
      key: 'branches',
      title: 'Nhánh git',
      items: fp.branches.map((b) => ({
        text: b.made ? `${b.name} · do phiên tạo` : b.name,
        status: existsText(b.exists),
        copy: b.name,
      })),
    },
    {
      key: 'prs',
      title: 'PR đã mở',
      items: fp.prs.map((p) =>
        p.url
          ? { text: p.url, link: p.url }
          : { text: 'Chưa rõ link (kết quả lệnh không ghi lại)' },
      ),
    },
    { key: 'written', title: 'File đã viết', items: placeItems(fp.written) },
  ];
  return all
    .filter((s) => s.items.length > 0)
    .map((s) => ({
      ...s,
      items: s.items.slice(0, shown),
      more: Math.max(s.items.length - shown, 0),
    }));
}

/** Notes on how much was read. */
export function footprintNotes(fp: Footprint): string[] {
  const out: string[] = [];
  if (fp.subagentFiles > 0) out.push(`Đã đọc thêm ${fp.subagentFiles} transcript của sub-agent.`);
  if (fp.truncated) {
    out.push(
      `Transcript quá lớn nên chỉ đọc ${FOOTPRINT_MAX_MB} MB đầu: các con số là mức tối thiểu.`,
    );
  }
  if (fp.capped) out.push('Danh sách dài nên đã cắt bớt.');
  return out;
}

export function footprintFailText(reason: string | undefined): string {
  if (reason === 'no_transcript') {
    return 'Không thấy transcript ở chỗ phiên ghi lại (có thể đã bị chuyển đi), nên chưa rõ phiên đã tạo gì.';
  }
  return 'Chưa đọc được lịch sử của phiên này.';
}

/** Why Finder could not show a path (footprintPathRevealed reasons). */
export function revealFailText(reason: string | undefined): string {
  switch (reason) {
    case 'gone':
      return 'Không mở được Finder: đường dẫn này không còn trên máy.';
    case 'not_read':
      return 'Không mở được Finder: anh bấm Làm mới để em đọc lại lịch sử phiên rồi thử lại.';
    case 'unsupported':
      return 'Chỉ mở được Finder khi server chạy trên máy Mac.';
    case 'not_allowed':
      return 'Không mở được Finder: đường dẫn này không có trong lịch sử phiên.';
    default:
      return 'Không mở được Finder cho đường dẫn này.';
  }
}
