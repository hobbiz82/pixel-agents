import { useMachineRam } from '../hooks/useUsageFigures.js';
import {
  formatCount,
  type MachineRamView,
  machineRamView,
  type PressureLevel,
} from '../office/usageFigures.js';
import { ToolbarPanel } from './ToolbarPanel.js';

/** The kernel's memory pressure, coloured as Activity Monitor colours its graph (Q5). */
const LEVEL_CLASS: Record<PressureLevel, string> = {
  normal: 'text-status-success',
  warn: 'text-warning',
  critical: 'text-danger',
  unknown: 'text-text-muted',
};

/**
 * mptl fork: RAM of all Claude sessions and Codex together, split by process
 * kind as in the session RAM panel, against the Mac's memory, with the
 * heaviest sessions. The button always carries the figure (Q1, Q4), coloured
 * by memory pressure (Q5). The figures come from the server's last `ps`
 * (every 15 s); nothing here acts.
 */
export function MachineRamPanel() {
  const view = machineRamView(useMachineRam());
  return (
    <ToolbarPanel
      label={view ? <span className={LEVEL_CLASS[view.level]}>{view.buttonText}</span> : 'RAM máy'}
      title={
        view
          ? `RAM của các phiên Claude + Codex · máy đang dùng bao nhiêu · ${view.pressureText}`
          : 'RAM của tất cả phiên so với máy Mac'
      }
      buttonTestId="machine-ram-button"
      panelTestId="machine-ram-panel"
    >
      <MachineRamBody view={view} />
    </ToolbarPanel>
  );
}

function MachineRamBody({ view }: { view: MachineRamView | null }) {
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
        <span className={LEVEL_CLASS[view.level]} data-testid="machine-ram-pressure">
          {view.pressureText}
        </span>
        {view.swapText && <span>{view.swapText}</span>}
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
          <div className="text-text">Nặng nhất</div>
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
