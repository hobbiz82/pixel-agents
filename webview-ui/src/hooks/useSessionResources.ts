import { useCallback, useEffect, useState } from 'react';

import type { OfficeState } from '../office/engine/officeState.js';
import { type Footprint, parseFootprint } from '../office/sessionFootprint.js';
import type { Inspection } from '../office/sessionInspection.js';
import { stopResultText } from '../office/sessionResources.js';
import { transport } from '../transport/index.js';
import type { ProcessStopOutcome } from './useExtensionMessages.js';

/** Re-measure while the panel is open, as often as the server's RAM poller. */
const REFRESH_MS = 15_000;
/** After a Dừng, measure again once the server's 3 s ps snapshot has expired. */
const AFTER_STOP_MS = 3_500;

export interface SessionResourcesView {
  agentId: number;
  name: string;
  status?: string;
  inspection: Inspection | undefined;
  /** What the session made (read once when the panel opens, again on Làm mới). */
  footprint: Footprint | undefined;
  notice: { ok: boolean; text: string } | null;
  stopping: number[];
  refresh: () => void;
  /** Làm mới: the RAM and the footprint. */
  refreshAll: () => void;
  stop: (pid: number, start: string) => void;
  close: () => void;
}

/**
 * mptl fork: the RAM panel of the selected character (a canvas click, or a row
 * of the Phiên table, which selects it). Only Claude sessions with a process
 * and only a tokened office: inspectSession / stopSessionProcess are privileged.
 */
export function useSessionResources(opts: {
  focusedAgentId: number | null;
  readOnly: boolean;
  getOfficeState: () => OfficeState;
  inspections: Record<number, Inspection>;
  footprints: Record<number, Footprint>;
  processStop: ProcessStopOutcome | null;
}): SessionResourcesView | null {
  const { focusedAgentId, readOnly, getOfficeState, inspections, footprints, processStop } = opts;
  const [closedFor, setClosedFor] = useState<number | null>(null);
  const [stopping, setStopping] = useState<number[]>([]);
  const [notice, setNotice] = useState<{ id: number; ok: boolean; text: string } | null>(null);

  const ch = focusedAgentId !== null ? getOfficeState().characters.get(focusedAgentId) : undefined;
  const meta = ch?.sessionMeta;
  const eligible =
    focusedAgentId !== null &&
    !readOnly &&
    meta?.provider === 'claude' &&
    meta.pid !== undefined &&
    closedFor !== focusedAgentId;
  const id = eligible ? focusedAgentId : null;

  const refresh = useCallback(() => {
    if (id !== null) transport.send({ type: 'inspectSession', id });
  }, [id]);

  // The footprint streams the whole transcript: on demand only, never on the timer.
  const readFootprint = useCallback(() => {
    if (id !== null) transport.send({ type: 'inspectFootprint', id });
  }, [id]);
  useEffect(() => readFootprint(), [readFootprint]);
  const refreshAll = useCallback(() => {
    refresh();
    readFootprint();
  }, [refresh, readFootprint]);

  // A new selection starts fresh: the panel shows again, old notices go.
  useEffect(() => {
    setClosedFor((c) => (c === focusedAgentId ? c : null));
    setStopping([]);
    setNotice(null);
  }, [focusedAgentId]);

  useEffect(() => {
    if (id === null) return;
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [id, refresh]);

  useEffect(() => {
    if (!processStop || processStop.id !== id) return;
    const ok = processStop.result === 'stopped';
    setNotice({
      id: processStop.id,
      ok,
      text: stopResultText(processStop.result, processStop.pid),
    });
    if (!ok) {
      setStopping((s) => s.filter((p) => p !== processStop.pid));
      return;
    }
    const t = setTimeout(refresh, AFTER_STOP_MS);
    return () => clearTimeout(t);
  }, [processStop, id, refresh]);

  // A pid that left the list has stopped: drop its "Đang dừng…".
  const inspection = id !== null ? inspections[id] : undefined;
  useEffect(() => {
    if (!inspection) return;
    const listed = new Set([...inspection.processes, ...inspection.mcpProcesses].map((p) => p.pid));
    setStopping((s) => (s.some((p) => !listed.has(p)) ? s.filter((p) => listed.has(p)) : s));
  }, [inspection]);

  const stop = useCallback(
    (pid: number, start: string) => {
      if (id === null) return;
      setStopping((s) => (s.includes(pid) ? s : [...s, pid]));
      setNotice(null);
      transport.send({ type: 'stopSessionProcess', id, pid, start });
    },
    [id],
  );

  const close = useCallback(() => setClosedFor(focusedAgentId), [focusedAgentId]);

  if (id === null || !meta) return null;
  return {
    agentId: id,
    name: meta.name || ch?.directoryName || `Phiên ${id}`,
    status: meta.status,
    inspection,
    footprint: footprints[id],
    notice: notice && notice.id === id ? { ok: notice.ok, text: notice.text } : null,
    stopping,
    refresh,
    refreshAll,
    stop,
    close,
  };
}

/**
 * mptl fork: the latest footprint per agent (sessionFootprint replies). Its own
 * transport listener, so the shared message hook stays untouched.
 */
export function useSessionFootprints(): Record<number, Footprint> {
  const [footprints, setFootprints] = useState<Record<number, Footprint>>({});
  useEffect(
    () =>
      transport.onMessage((msg) => {
        const fp = parseFootprint(msg as unknown as Record<string, unknown>);
        if (fp) setFootprints((prev) => ({ ...prev, [fp.id]: fp }));
      }),
    [],
  );
  return footprints;
}
