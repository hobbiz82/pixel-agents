import { useState } from 'react';

import { type Preset, sameQuery, type SortKey, type TableQuery } from '../office/sessionTable.js';
import {
  browserStorage,
  deleteView,
  loadViews,
  type SavedView,
  saveView,
  type TableScope,
} from '../office/sessionTableStore.js';
import { Button } from './ui/Button.js';

/*
 * mptl fork: pieces both tabs of the Phiên table share (live sessions in
 * SessionsModal, ended ones in PastSessionsTable): presets + saved views,
 * and sortable column heads. Their pure rules live in sessionTable.ts.
 */

export function SortHead({
  query,
  sortKey,
  label,
  right = false,
  onSort,
}: {
  query: TableQuery;
  sortKey: SortKey;
  label: string;
  right?: boolean;
  onSort: (key: SortKey) => void;
}) {
  const on = query.sort === sortKey;
  return (
    <th
      className={`py-2 px-6 font-normal ${right ? 'text-right' : ''}`}
      aria-sort={on ? (query.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        className="bg-transparent border-none p-0 cursor-pointer text-text-muted hover:text-text"
        onClick={() => onSort(sortKey)}
        data-testid={`sessions-sort-${sortKey}`}
      >
        {label}
        {on ? (query.dir === 'asc' ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  );
}

/** Preset buttons, anh's saved views (per tab) and "+ Lưu bộ lọc này". */
export function PresetBar({
  presets,
  query,
  onPick,
  scope,
}: {
  presets: Preset[];
  query: TableQuery;
  onPick: (q: TableQuery) => void;
  scope: TableScope;
}) {
  const [views, setViews] = useState<SavedView[]>(() => loadViews(browserStorage(), scope));
  const [naming, setNaming] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-4 items-center">
      {presets.map((p) => (
        <Button
          key={p.id}
          variant={sameQuery(query, p.query) ? 'active' : 'default'}
          size="sm"
          onClick={() => onPick(p.query)}
          data-testid={`sessions-preset-${p.id}`}
        >
          {p.label}
        </Button>
      ))}
      {views.map((v) => (
        <span key={v.name} className="flex items-center">
          <Button
            variant={sameQuery(query, v.query) ? 'active' : 'default'}
            size="sm"
            onClick={() => onPick(v.query)}
            data-testid="sessions-view"
          >
            {v.name}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            title={`Bỏ bộ lọc "${v.name}"`}
            onClick={() => {
              deleteView(browserStorage(), v.name, scope);
              setViews(loadViews(browserStorage(), scope));
            }}
          >
            ×
          </Button>
        </span>
      ))}
      {naming === null ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setNaming('')}
          data-testid="sessions-save-view"
        >
          + Lưu bộ lọc này
        </Button>
      ) : (
        <form
          className="flex gap-2 items-center"
          onSubmit={(e) => {
            e.preventDefault();
            saveView(browserStorage(), naming, query, scope);
            setViews(loadViews(browserStorage(), scope));
            setNaming(null);
          }}
        >
          <input
            autoFocus
            value={naming}
            maxLength={40}
            onChange={(e) => setNaming(e.target.value)}
            placeholder="Tên bộ lọc"
            aria-label="Tên bộ lọc"
            className="px-6 py-1 bg-btn-bg border-2 border-border text-text text-sm outline-none w-[140px]"
          />
          <Button
            variant={naming.trim() ? 'default' : 'disabled'}
            size="sm"
            type="submit"
            disabled={!naming.trim()}
          >
            Lưu
          </Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setNaming(null)}>
            Hủy
          </Button>
        </form>
      )}
    </div>
  );
}

/** A pixel checkbox for picking rows (`some` = part of a group is picked). */
export function PickBox({
  on,
  some = false,
  label,
  onToggle,
  testId,
}: {
  on: boolean;
  some?: boolean;
  label: string;
  onToggle: () => void;
  testId?: string;
}) {
  return (
    <button
      role="checkbox"
      aria-checked={on ? true : some ? 'mixed' : false}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`w-14 h-14 border-2 border-white/50 p-0 cursor-pointer flex items-center justify-center text-2xs leading-none text-white ${on ? 'bg-accent' : 'bg-transparent'}`}
      data-testid={testId}
    >
      {on ? 'x' : some ? '–' : ''}
    </button>
  );
}
