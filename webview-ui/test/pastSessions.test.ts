/**
 * mptl fork: the "Đã kết thúc" tab of the Phiên table — ended Claude sessions
 * as rows of the same table model (sessionTable.ts), plus its own presets and
 * its own remembered query.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import {
  formatSize,
  parsePastSessions,
  type PastSession,
  pastTrashResultText,
  resumeCommand,
  toPastRows,
  trashTargets,
  UNKNOWN_TEXT,
} from '../src/office/pastSessions.js';
import {
  AGE_STEPS,
  applyQuery,
  DEFAULT_QUERY,
  groupByProject,
  narrows,
  parseQuery,
  PAST_PRESETS,
  sameQuery,
  sortToggled,
  type TableQuery,
} from '../src/office/sessionTable.js';
import {
  loadLastQuery,
  loadViews,
  saveLastQuery,
  saveView,
  type StorageLike,
} from '../src/office/sessionTableStore.js';

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.UTC(2026, 10, 28, 5, 0, 0);
const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const ID_C = '33333333-3333-4333-8333-333333333333';

const sessions: PastSession[] = [
  {
    sessionId: ID_A,
    title: 'Kho · Đơn hàng',
    lastPrompt: 'sửa lỗi tồn kho âm',
    cwd: '/Users/seb/my-project/mptl-kho',
    project: 'mptl-kho',
    folder: 'mptl-kho',
    lastActivity: NOW - 2 * D,
    updatedAt: NOW - 2 * D + 60_000,
    sizeBytes: 3_670_016,
    transcriptBytes: 3_000_000,
    sideBytes: 600_000,
    historyBytes: 70_016,
    archived: false,
    inClaudeApp: true,
  },
  {
    sessionId: ID_B,
    lastPrompt: 'thêm cột Dòng tiền',
    project: 'mptl-acc-hr',
    folder: 'mptl-acc-hr',
    updatedAt: NOW - 40 * D,
    sizeBytes: 90_000_000,
    transcriptBytes: 90_000_000,
    sideBytes: 0,
    historyBytes: 0,
    archived: true,
    inClaudeApp: false,
  },
  {
    sessionId: ID_C,
    updatedAt: NOW - 100 * D,
    sizeBytes: 800,
    transcriptBytes: 800,
    sideBytes: 0,
    historyBytes: 0,
    archived: false,
  },
];

const rows = toPastRows(sessions, NOW);
const keys = (r: { sessionId: string }[]) => r.map((x) => x.sessionId);
const q = (over: Partial<TableQuery>): TableQuery => ({ ...DEFAULT_QUERY, ...over });

describe('toPastRows', () => {
  it('shows what the transcript records and "chưa rõ" for what it does not', () => {
    expect(rows[0]).toEqual(
      expect.objectContaining({
        sessionId: ID_A,
        name: 'Kho · Đơn hàng',
        titleKnown: true,
        lastPromptText: 'sửa lỗi tồn kho âm',
        project: 'mptl-kho',
        folder: 'mptl-kho',
        providerId: 'claude',
        idleMs: 2 * D,
        ageText: '2 ngày',
        sizeBytes: 3_670_016,
        sizeText: '3,5 MB',
        archived: false,
      }),
    );
    expect(rows[2]).toEqual(
      expect.objectContaining({
        name: UNKNOWN_TEXT,
        titleKnown: false,
        lastPromptText: UNKNOWN_TEXT,
        project: '',
        folder: '',
        sizeText: '800 B',
      }),
    );
    expect(UNKNOWN_TEXT).toBe('chưa rõ');
  });

  it('age falls back to the transcript mtime when no activity line was found', () => {
    expect(rows[1].idleMs).toBe(40 * D);
    expect(rows[1].lastActivity).toBe(NOW - 40 * D);
  });

  it('the resume command goes to the session folder first, quoted', () => {
    expect(rows[0].command).toBe(`cd '/Users/seb/my-project/mptl-kho' && claude --resume ${ID_A}`);
    expect(resumeCommand(ID_A, "/Users/seb/anh's repo")).toBe(
      `cd '/Users/seb/anh'\\''s repo' && claude --resume ${ID_A}`,
    );
    expect(rows[2].command).toBe(`claude --resume ${ID_C}`);
  });
});

describe('formatSize', () => {
  it('uses B, KB, MB and GB with a Vietnamese decimal comma', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(3_670_016)).toBe('3,5 MB');
    expect(formatSize(2.5 * 1024 ** 3)).toBe('2,5 GB');
  });
});

describe('parsePastSessions', () => {
  it('keeps well-formed entries and drops junk fields and entries', () => {
    const out = parsePastSessions([
      {
        sessionId: ID_A,
        updatedAt: 5,
        sizeBytes: 10,
        transcriptBytes: 6,
        sideBytes: 3,
        historyBytes: 1,
        archived: false,
        inClaudeApp: 'yes',
        title: 7,
        cwd: '/x',
      },
      { sessionId: '', updatedAt: 5, sizeBytes: 10, archived: false },
      { sessionId: ID_B, updatedAt: 'x', sizeBytes: 10, archived: false },
      null,
      'junk',
    ]);
    expect(out).toEqual([
      {
        sessionId: ID_A,
        updatedAt: 5,
        sizeBytes: 10,
        transcriptBytes: 6,
        sideBytes: 3,
        historyBytes: 1,
        archived: false,
        cwd: '/x',
      },
    ]);
    const inApp = parsePastSessions([
      { sessionId: ID_B, updatedAt: 1, sizeBytes: 1, archived: false, inClaudeApp: false },
    ]);
    expect(inApp[0]).toEqual(
      expect.objectContaining({ inClaudeApp: false, transcriptBytes: 0, sideBytes: 0 }),
    );
    expect(parsePastSessions({})).toEqual([]);
  });
});

describe('the shared table model on ended sessions', () => {
  it('search matches the last prompt too, ignoring case and marks', () => {
    expect(keys(applyQuery(rows, q({ search: 'TON KHO' })))).toEqual([ID_A]);
    expect(keys(applyQuery(rows, q({ search: 'dong tien' })))).toEqual([ID_B]);
    expect(keys(applyQuery(rows, q({ search: 'acc-hr' })))).toEqual([ID_B]);
  });

  it('sorts by size, biggest first, and by age, oldest first', () => {
    expect(keys(applyQuery(rows, q({ sort: 'size', dir: 'desc' })))).toEqual([ID_B, ID_A, ID_C]);
    expect(keys(applyQuery(rows, q({ sort: 'idle', dir: 'desc' })))).toEqual([ID_C, ID_B, ID_A]);
  });

  it('the age steps filter on how long ago the session last did anything', () => {
    const d30 = AGE_STEPS.find((s) => s.ms === 30 * D);
    expect(d30?.label).toBe('Cũ ≥ 30 ngày');
    expect(keys(applyQuery(rows, q({ idleAtLeastMs: 30 * D })))).toEqual([ID_B, ID_C]);
  });

  it('groups by project, sessions without one last', () => {
    expect(groupByProject(rows).map((g) => g.label)).toEqual([
      'mptl-acc-hr',
      'mptl-kho',
      'Không rõ project',
    ]);
  });

  it('presets: everything, old ≥ 30 days oldest first, heaviest first', () => {
    expect(PAST_PRESETS.map((p) => p.id)).toEqual(['all', 'old30', 'big']);
    const old = PAST_PRESETS.find((p) => p.id === 'old30')!.query;
    expect(keys(applyQuery(rows, old))).toEqual([ID_C, ID_B]);
    const big = PAST_PRESETS.find((p) => p.id === 'big')!.query;
    expect(keys(applyQuery(rows, big))[0]).toBe(ID_B);
  });

  it('a stored size sort survives parseQuery', () => {
    expect(parseQuery({ sort: 'size', dir: 'desc' })).toEqual(
      expect.objectContaining({ sort: 'size', dir: 'desc' }),
    );
  });
});

describe('the ended tab remembers its own query and views', () => {
  function memory(): StorageLike {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }

  it('saving the past query leaves the live one alone, and back', () => {
    const s = memory();
    saveLastQuery(s, q({ search: 'kho' }), 'past');
    expect(loadLastQuery(s, 'past').search).toBe('kho');
    expect(loadLastQuery(s).search).toBe('');
    saveLastQuery(s, q({ search: 'live' }));
    expect(loadLastQuery(s, 'past').search).toBe('kho');
  });

  it('views are kept per tab', () => {
    const s = memory();
    saveView(s, 'Cũ to', q({ sort: 'size' }), 'past');
    expect(loadViews(s, 'past').map((v) => v.name)).toEqual(['Cũ to']);
    expect(loadViews(s)).toEqual([]);
  });
});

describe('shared query helpers (both tabs)', () => {
  it('sortToggled: a new column starts ascending or biggest first, the same one flips', () => {
    expect(sortToggled(DEFAULT_QUERY, 'size', ['size'])).toEqual(
      expect.objectContaining({ sort: 'size', dir: 'desc' }),
    );
    expect(sortToggled(DEFAULT_QUERY, 'name', ['size'])).toEqual(
      expect.objectContaining({ sort: 'name', dir: 'asc' }),
    );
    expect(sortToggled(q({ sort: 'size', dir: 'desc' }), 'size', ['size']).dir).toBe('asc');
  });

  it('narrows ignores sort and grouping; sameQuery compares every field', () => {
    expect(narrows(q({ sort: 'size', dir: 'desc', group: true }))).toBe(false);
    expect(narrows(q({ search: 'kho' }))).toBe(true);
    expect(sameQuery(q({}), DEFAULT_QUERY)).toBe(true);
    expect(sameQuery(q({ sort: 'size' }), DEFAULT_QUERY)).toBe(false);
  });
});

describe('clean-up of ended sessions (only ones the Claude app does not list)', () => {
  it('only a session the Claude app does not list can be picked', () => {
    expect(rows.map((r) => r.cleanable)).toEqual([false, true, false]);
    expect(rows[0].cleanBlock).toBe('Có trong app Claude — dọn trong app trước');
    expect(rows[1].cleanBlock).toBeNull();
    expect(rows[2].cleanBlock).toBe('Chưa đọc được danh sách của app Claude — chưa dọn được');
    expect(rows[0].appText).toBe('có trong app Claude');
    expect(rows[1].appText).toBe('');
  });

  it('the size tooltip splits what a clean-up frees', () => {
    expect(rows[0].sizeTitle).toBe(
      'Cuộc trò chuyện 2,9 MB · thư mục phụ 586 KB · bản sao file đã sửa 68 KB',
    );
    expect(rows[2].sizeTitle).toBe('Cuộc trò chuyện 800 B');
  });

  it('targets for the Bỏ vào Thùng rác confirm: cleanable rows only, named', () => {
    expect(trashTargets(rows)).toEqual([
      {
        sessionId: ID_B,
        provider: 'claude',
        name: 'mptl-acc-hr',
        folder: 'mptl-acc-hr',
        archivedAt: 0,
      },
    ]);
    expect(trashTargets([rows[0]])).toEqual([]);
  });

  it('says what happened, in plain words', () => {
    expect(pastTrashResultText({ total: 2, ok: 2, items: 5, refused: {} })).toBe(
      'Đã bỏ 2 phiên vào Thùng rác (5 mục). Mở Thùng rác để lấy lại nếu cần.',
    );
    expect(
      pastTrashResultText({ total: 3, ok: 1, items: 3, refused: { in_app: 1, live: 1 } }),
    ).toBe(
      'Đã bỏ 1/3 phiên vào Thùng rác (3 mục). 1 phiên có trong app Claude nên em không đụng; 1 phiên đang chạy lại nên không xóa.',
    );
    expect(pastTrashResultText({ total: 1, ok: 0, items: 0, refused: { in_app: 1 } })).toBe(
      'Không xóa phiên nào: 1 phiên có trong app Claude nên em không đụng.',
    );
    expect(pastTrashResultText({ total: 2, ok: 0, items: 0, refused: { failed: 2 } })).toBe(
      'Không xóa được 2 phiên, anh thử lại sau.',
    );
  });
});
