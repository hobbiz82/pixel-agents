import { useEffect, useState } from 'react';

import type { AgentTokenUsage, MachineRam } from '../../../core/src/messages.js';
import { transport } from '../transport/index.js';

/** The server's `ps` snapshot is 15 s old at most, so asking more often shows nothing new. */
const MACHINE_RAM_REFRESH_MS = 15_000;
/** Token totals move every turn; a menu is open for seconds. */
const TOKEN_REFRESH_MS = 5_000;

/**
 * mptl fork: RAM of all sessions against the Mac, for the toolbar button that
 * always shows it (Q1). Asks while the page is visible, and again as soon as it
 * comes back. Mounted only in tokened offices (a read-only one has no toolbar,
 * and the server refuses requestMachineRam from it).
 */
export function useMachineRam(): MachineRam | undefined {
  const [reply, setReply] = useState<MachineRam | undefined>(undefined);
  useEffect(() => {
    const off = transport.onMessage((m) => {
      if (m.type === 'machineRam') setReply(m);
    });
    const ask = () => {
      if (!document.hidden) transport.send({ type: 'requestMachineRam' });
    };
    const onVisible = () => {
      if (!document.hidden) ask();
    };
    ask();
    const timer = setInterval(ask, MACHINE_RAM_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      off();
    };
  }, []);
  return reply;
}

/**
 * mptl fork: one agent's running token use while its card menu is open
 * (`agentId` null = closed). Read-only offices never ask.
 */
export function useTokenUsage(
  agentId: number | null,
  readOnly: boolean,
): AgentTokenUsage | undefined {
  const [reply, setReply] = useState<AgentTokenUsage | undefined>(undefined);
  useEffect(() => {
    setReply(undefined);
    if (agentId === null || readOnly) return;
    const off = transport.onMessage((m) => {
      if (m.type === 'agentTokenUsage' && m.id === agentId) setReply(m);
    });
    const ask = () => transport.send({ type: 'requestTokenUsage', id: agentId });
    ask();
    const timer = setInterval(ask, TOKEN_REFRESH_MS);
    return () => {
      clearInterval(timer);
      off();
    };
  }, [agentId, readOnly]);
  return reply;
}
