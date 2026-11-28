import { useCallback, useEffect, useState } from 'react';

import { parsePastSessions, type PastSession } from '../office/pastSessions.js';
import { transport } from '../transport/index.js';

export interface PastSessionsView {
  sessions: PastSession[];
  /** Every ended session on disk; `sessions` holds the newest of them. */
  total: number;
  /** No answer yet to the latest request. */
  loading: boolean;
  failed: boolean;
  refresh: () => void;
}

/**
 * mptl fork: the ended Claude sessions for the Phiên table's "Đã kết thúc" tab.
 * Asked once each time the table opens (`enabled`), and again on Tải lại.
 * Only a tokened office asks: requestPastSessions is privileged and its
 * answer carries folder paths.
 */
export function usePastSessions(enabled: boolean): PastSessionsView {
  const [sessions, setSessions] = useState<PastSession[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(
    () =>
      transport.onMessage((msg) => {
        if (msg.type !== 'pastSessions') return;
        setSessions(parsePastSessions(msg.sessions));
        setTotal(typeof msg.total === 'number' ? msg.total : 0);
        setFailed(msg.failed === true);
        setLoading(false);
      }),
    [],
  );

  const refresh = useCallback(() => {
    if (!enabled) return;
    setLoading(true);
    transport.send({ type: 'requestPastSessions' });
  }, [enabled]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { sessions, total, loading, failed, refresh };
}
