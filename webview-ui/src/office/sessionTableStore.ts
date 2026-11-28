/**
 * mptl fork: per-browser memory for the "Phiên" table — the last query and
 * anh's named views. Storage can be missing or throw (private window, blocked
 * site data): every access is guarded and falls back to the default.
 */
import { DEFAULT_QUERY, parseQuery, type TableQuery } from './sessionTable.js';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** window.localStorage, or undefined when even reading the property throws
 *  (or there is no window: the Node test runner). */
export function browserStorage(): StorageLike | undefined {
  try {
    return (globalThis as { localStorage?: StorageLike }).localStorage;
  } catch {
    return undefined;
  }
}

export interface SavedView {
  name: string;
  query: TableQuery;
}

export const MAX_VIEWS = 10;

/** Which tab of the Phiên table: live sessions, or ended ones (pastSessions.ts). */
export type TableScope = 'live' | 'past';
const KEYS: Record<TableScope, { query: string; views: string }> = {
  live: { query: 'mptl.sessions.query', views: 'mptl.sessions.views' },
  past: { query: 'mptl.sessions.past.query', views: 'mptl.sessions.past.views' },
};

function read(s: StorageLike | undefined, key: string): unknown {
  try {
    const raw = s?.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function write(s: StorageLike | undefined, key: string, value: unknown): void {
  try {
    s?.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the table still works, it just forgets
  }
}

export function loadLastQuery(s: StorageLike | undefined, scope: TableScope = 'live'): TableQuery {
  const raw = read(s, KEYS[scope].query);
  return raw ? parseQuery(raw) : DEFAULT_QUERY;
}

export function saveLastQuery(
  s: StorageLike | undefined,
  q: TableQuery,
  scope: TableScope = 'live',
): void {
  write(s, KEYS[scope].query, q);
}

export function loadViews(s: StorageLike | undefined, scope: TableScope = 'live'): SavedView[] {
  const raw = read(s, KEYS[scope].views);
  if (!Array.isArray(raw)) return [];
  const out: SavedView[] = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    if (typeof r.name !== 'string' || !r.name.trim()) continue;
    out.push({ name: r.name, query: parseQuery(r.query) });
  }
  return out.slice(-MAX_VIEWS);
}

export function saveView(
  s: StorageLike | undefined,
  name: string,
  q: TableQuery,
  scope: TableScope = 'live',
): void {
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  const views = loadViews(s, scope).filter((v) => v.name !== clean);
  views.push({ name: clean, query: q });
  write(s, KEYS[scope].views, views.slice(-MAX_VIEWS));
}

export function deleteView(
  s: StorageLike | undefined,
  name: string,
  scope: TableScope = 'live',
): void {
  write(
    s,
    KEYS[scope].views,
    loadViews(s, scope).filter((v) => v.name !== name),
  );
}
