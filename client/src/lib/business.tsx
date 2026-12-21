"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Business } from "./types";
import { useApiData } from "./useApiData";

interface BusinessContextValue {
  business: Business | null;
  reload: () => Promise<void>;
}

const BusinessContext = createContext<BusinessContextValue>({ business: null, reload: async () => {} });

/** The signed-in owner's/staff member's business, loaded once for the whole dashboard. */
export function BusinessProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useApiData<{ business: Business }>("/business/me");
  return <BusinessContext.Provider value={{ business: data?.business ?? null, reload }}>{children}</BusinessContext.Provider>;
}

export const useBusiness = () => useContext(BusinessContext);
