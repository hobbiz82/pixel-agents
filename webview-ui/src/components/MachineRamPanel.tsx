import { useMachineRam } from '../hooks/useUsageFigures.js';
import { formatCount, machineRamView } from '../office/usageFigures.js';
import { ToolbarPanel } from './ToolbarPanel.js';

/**
 * mptl fork: RAM of all Claude sessions together, split by process kind as in
 * the session RAM panel, against the Mac's memory, with the heaviest sessions.
 * The figures come from the server's last `ps` (every 15 s); nothing here acts.
 */
export function MachineRamPanel() {
  return (
    <ToolbarPanel
      label="RAM máy"
      title="RAM của tất cả phiên so với máy Mac"
      buttonTestId="machine-ram-button"
      panelTestId="machine-ram-panel"
    >
      <MachineRamBody />
    </ToolbarPanel>
  );
}

function MachineRamBody() {
  const view = machineRamView(useMachineRam());
  if (!view) {
    return <div className="text-xs text-text-muted">Đang đo RAM…</div>;
  }
  return (
    <>
      <div className="flex justify-between gap-4" data-testid="machine-ram-sessions">
        <span className="text-text">Các phiên dùng</span>
        <span className="text-text whitespace-nowrap">
          {view.sessionsText} <span className="text-text-muted">({view.sessionsShare} máy)</span>
        </span>
      </div>
      <div className="flex flex-col gap-1 text-xs text-text-muted leading-snug">
        <span>{view.countText}</span>
        <span data-testid="machine-ram-machine">{view.machineText}</span>
        {view.freeText && <span>{view.freeText}</span>}
      </div>

      {view.kinds.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="machine-ram-breakdown">
          {view.kinds.map((k) => (
            <div key={k.kind} className="flex flex-col gap-1" data-testid="machine-ram-kind">
              <div className="flex justify-between gap-4 text-xs">
                <span className="text-text">
                  {k.label}
                  <span className="text-text-muted"> · {formatCount(k.count)} tiến trình</span>
                </span>
                <span className="text-text whitespace-nowrap">
                  {k.ramText} <span className="text-text-muted">({k.pct}%)</span>
                </span>
              </div>
              <div className="h-4 bg-bg-dark border border-border">
                <div className="h-full bg-accent" style={{ width: `${k.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {view.top.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="machine-ram-top">
          <div className="text-text">Phiên nặng nhất</div>
          {view.top.map((t, i) => (
            <div key={`${t.name}-${i}`} className="flex justify-between gap-4 text-xs">
              <span className="text-text truncate" title={t.name}>
                {t.name}
              </span>
              <span className="text-text whitespace-nowrap">
                {t.ramText} <span className="text-text-muted">({t.pct}%)</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
