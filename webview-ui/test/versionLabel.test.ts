/**
 * mptl fork (Q5): the version + commit badge in the bottom toolbar. Pure, so
 * testable without React.
 *
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';

import { buildTimeLabel, versionBadgeText } from '../src/components/versionLabel.js';

describe('versionBadgeText', () => {
  it('shows the full version and the commit', () => {
    expect(versionBadgeText('1.5.0', '22d9880')).toBe('v1.5.0 · 22d9880');
  });

  it('keeps the dirty mark, so an install with uncommitted changes is visible', () => {
    expect(versionBadgeText('1.5.0', '22d9880+dirty')).toBe('v1.5.0 · 22d9880+dirty');
  });

  it('shows the version alone when the build carries no commit', () => {
    expect(versionBadgeText('1.5.0', '')).toBe('v1.5.0');
  });

  it('is empty until the server has named its version', () => {
    expect(versionBadgeText('', '22d9880')).toBe('');
  });
});

describe('buildTimeLabel', () => {
  it('gives the build time in Vietnam time', () => {
    expect(buildTimeLabel('2026-11-28T14:05:00.000Z')).toBe('Build lúc 2026-11-28 21:05 (giờ VN)');
  });

  it('crosses the year boundary with the Vietnam date, not the UTC one', () => {
    expect(buildTimeLabel('2026-12-31T17:30:00.000Z')).toBe('Build lúc 2027-01-01 00:30 (giờ VN)');
  });

  it('is empty for a missing or unreadable time', () => {
    expect(buildTimeLabel('')).toBe('');
    expect(buildTimeLabel('not a date')).toBe('');
  });
});
