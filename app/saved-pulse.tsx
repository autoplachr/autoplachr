"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

type SavePulse = { revision: number; id: string | null };
const SavePulseContext = createContext<SavePulse>({ revision: 0, id: null });

/** Shares the latest save toggle with every heart and the navbar badge without prop drilling. */
export function SavePulseProvider({ revision, id, children }: SavePulse & { children: ReactNode }) {
  const value = useMemo(() => ({ revision, id }), [revision, id]);
  return <SavePulseContext.Provider value={value}>{children}</SavePulseContext.Provider>;
}

/**
 * A changing key for a just-toggled listing. Remounting the icon on a new key restarts
 * the spring animation even when the same listing is toggled twice in quick succession.
 * Without an id, any save toggle pulses (used by the navbar badge).
 */
export function useSavePulse(id?: string) {
  const { revision, id: changedId } = useContext(SavePulseContext);
  if (!revision) return 0;
  return id === undefined || changedId === id ? revision : 0;
}
