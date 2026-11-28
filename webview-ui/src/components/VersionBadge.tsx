import { buildTimeLabel, versionBadgeText } from './versionLabel.js';

interface VersionBadgeProps {
  version: string;
  sha: string;
  buildTime: string;
}

/**
 * mptl fork (Q5): which build this office is talking to, e.g. "v1.5.0 · 22d9880".
 * Sits inside a toolbar panel; the build time is on hover. Selectable on
 * purpose: the commit is the thing to copy into a report.
 */
export function VersionBadge({ version, sha, buildTime }: VersionBadgeProps) {
  const text = versionBadgeText(version, sha);
  if (!text) return null;
  return (
    <span
      className="px-6 text-sm text-text-muted whitespace-nowrap select-text"
      title={buildTimeLabel(buildTime) || undefined}
      data-testid="version-badge"
    >
      {text}
    </span>
  );
}
