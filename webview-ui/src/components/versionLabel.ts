/**
 * mptl fork (Q5): text of the version + commit badge in the bottom toolbar.
 * Pure, so the Node runner can test it.
 */

/** Business time zone (PROJECT_CONVENTIONS default). */
const TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** "v1.5.0 · 22d9880", the version alone without a commit, '' without a version. */
export function versionBadgeText(version: string, sha: string): string {
  if (!version) return '';
  return sha ? `v${version} · ${sha}` : `v${version}`;
}

/** "Build lúc 2026-11-28 21:05 (giờ VN)", or '' for a missing or unreadable time. */
export function buildTimeLabel(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at)) {
    parts[p.type] = p.value;
  }
  return `Build lúc ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} (giờ VN)`;
}
