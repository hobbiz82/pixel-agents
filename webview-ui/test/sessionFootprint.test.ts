/**
 * mptl fork: the session footprint — what a Claude session made, as text for
 * the RAM panel and the Lưu trữ confirm. Pure, so testable without React.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import {
  existsText,
  footprintFailText,
  footprintNotes,
  footprintSections,
  leftBehindText,
  lifeSpanText,
  parseFootprint,
  revealFailText,
  summaryText,
} from '../src/office/sessionFootprint.js';

const MSG = {
  type: 'sessionFootprint',
  id: 5,
  ok: true,
  transcript: '/Users/x/.claude/projects/-r-app/abc.jsonl',
  firstAt: '2026-11-20T01:00:00.000Z',
  lastAt: '2026-11-20T05:30:00.000Z',
  folders: [
    { path: '/r/app', exists: true },
    { path: '/r/app-x', exists: false },
  ],
  worktrees: [
    { path: '/r/app-x', exists: false },
    { path: '/r/app/.claude/worktrees/w9', exists: true },
  ],
  branches: [
    { name: 'main', made: false, exists: true },
    { name: 'feat/x', made: true, exists: true },
    { name: 'old', made: true, exists: null },
  ],
  commits: { ok: 5, failed: 1, unknown: 0 },
  pushes: { ok: 2, failed: 0, unknown: 0 },
  prs: [{ url: 'https://github.com/o/r/pull/7' }, { url: null }],
  written: [
    { path: '/r/app/a.md', exists: true },
    { path: '/tmp/b.txt', exists: false },
  ],
  edits: 30,
  editedFiles: 12,
  subagentFiles: 3,
  truncated: false,
  capped: false,
};

describe('parseFootprint', () => {
  it('reads a footprint and drops malformed items', () => {
    const fp = parseFootprint({
      ...MSG,
      folders: [...MSG.folders, { path: 3 }, 'x'],
      branches: [...MSG.branches, { name: 'y' }],
    });
    expect(fp?.folders).toHaveLength(2);
    expect(fp?.branches).toHaveLength(3);
    expect(fp?.commits).toEqual({ ok: 5, failed: 1, unknown: 0 });
  });

  it('a refusal keeps its reason; other types are ignored', () => {
    expect(
      parseFootprint({ type: 'sessionFootprint', id: 2, ok: false, reason: 'no_transcript' }),
    ).toMatchObject({ id: 2, ok: false, reason: 'no_transcript' });
    expect(parseFootprint({ type: 'sessionInspection', id: 2, ok: true })).toBeNull();
  });
});

describe('footprint text', () => {
  const fp = parseFootprint(MSG)!;

  it('says whether something is still on the machine, or that it cannot tell', () => {
    expect(existsText(true)).toBe('còn');
    expect(existsText(false)).toBe('không còn');
    expect(existsText(null)).toBe('chưa rõ');
  });

  it('gives the life span in Vietnam time with its length', () => {
    expect(lifeSpanText(fp)).toBe('20/11/2026 08:00 → 20/11/2026 12:30 (4 giờ)');
    expect(lifeSpanText({ ...fp, firstAt: undefined })).toBe('chưa rõ');
  });

  it('sums up what it made in one sentence, failed commands apart', () => {
    expect(summaryText(fp)).toBe(
      'Phiên đã tạo 2 worktree, 2 nhánh, 5 commit (1 lệnh lỗi), 2 lần push, 2 PR, viết 2 file và sửa 12 file (30 lần sửa).',
    );
    const empty = parseFootprint({ type: 'sessionFootprint', id: 1, ok: true })!;
    expect(summaryText(empty)).toBe(
      'Phiên chưa tạo gì đáng kể: không có worktree, nhánh, commit hay file nào được ghi lại.',
    );
  });

  it('says what is still left on the machine', () => {
    expect(leftBehindText(fp)).toBe(
      'Còn trên máy: 1 worktree, 1 nhánh do phiên tạo (1 nhánh chưa rõ), 1 file do phiên viết.',
    );
    expect(
      leftBehindText({
        ...fp,
        worktrees: [],
        branches: [],
        written: [{ path: '/a', exists: false }],
      }),
    ).toBe('Không còn worktree, nhánh hay file nào do phiên tạo trên máy.');
  });

  it('lists each kind with its status, capped, PR without a link as chưa rõ', () => {
    const s = footprintSections(fp, 1);
    expect(s.map((x) => x.title)).toEqual([
      'Thư mục đã làm việc',
      'Worktree',
      'Nhánh git',
      'PR đã mở',
      'File đã viết',
    ]);
    const branches = s[2];
    expect(branches.items).toEqual([{ text: 'main', status: 'còn', copy: 'main' }]);
    expect(branches.more).toBe(2);
    const all = footprintSections(fp);
    expect(all[2].items[1]).toEqual({
      text: 'feat/x · do phiên tạo',
      status: 'còn',
      copy: 'feat/x',
    });
    expect(all[3].items).toEqual([
      { text: 'https://github.com/o/r/pull/7', link: 'https://github.com/o/r/pull/7' },
      { text: 'Chưa rõ link (kết quả lệnh không ghi lại)' },
    ]);
  });

  it('a path can be copied; only one still on the machine can be shown in Finder', () => {
    const [folders, , , , written] = footprintSections(fp);
    expect(folders.items).toEqual([
      { text: '/r/app', status: 'còn', copy: '/r/app', reveal: '/r/app' },
      { text: '/r/app-x', status: 'không còn', copy: '/r/app-x' },
    ]);
    expect(written.items[1]).toEqual({
      text: '/tmp/b.txt',
      status: 'không còn',
      copy: '/tmp/b.txt',
    });
  });

  it('explains why Finder could not show a path', () => {
    expect(revealFailText('gone')).toBe('Không mở được Finder: đường dẫn này không còn trên máy.');
    expect(revealFailText('not_read')).toBe(
      'Không mở được Finder: anh bấm Làm mới để em đọc lại lịch sử phiên rồi thử lại.',
    );
    expect(revealFailText('unsupported')).toBe('Chỉ mở được Finder khi server chạy trên máy Mac.');
    expect(revealFailText('not_allowed')).toBe(
      'Không mở được Finder: đường dẫn này không có trong lịch sử phiên.',
    );
    expect(revealFailText(undefined)).toBe('Không mở được Finder cho đường dẫn này.');
  });

  it('notes a capped read and cut lists', () => {
    expect(footprintNotes(fp)).toEqual(['Đã đọc thêm 3 transcript của sub-agent.']);
    expect(footprintNotes({ ...fp, truncated: true, capped: true, subagentFiles: 0 })).toEqual([
      'Transcript quá lớn nên chỉ đọc 256 MB đầu: các con số là mức tối thiểu.',
      'Danh sách dài nên đã cắt bớt.',
    ]);
  });

  it('explains a footprint that could not be read', () => {
    expect(footprintFailText('no_transcript')).toBe(
      'Không thấy transcript ở chỗ phiên ghi lại (có thể đã bị chuyển đi), nên chưa rõ phiên đã tạo gì.',
    );
    expect(footprintFailText(undefined)).toBe('Chưa đọc được lịch sử của phiên này.');
  });
});
