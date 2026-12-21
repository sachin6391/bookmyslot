"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Business } from "./types";
import { useApiData } from "./useApiData";

export interface PaymentsStatus {
  enabled: boolean;
  reason: string | null;
}

interface BusinessContextValue {
  business: Business | null;
  payments: PaymentsStatus | null;
  reload: () => Promise<void>;
}

const BusinessContext = createContext<BusinessContextValue>({ business: null, payments: null, reload: async () => {} });

/** The signed-in owner's/staff member's business, loaded once for the whole dashboard. */
export function BusinessProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useApiData<{ business: Business; payments?: PaymentsStatus }>("/business/me");
  return (
    <BusinessContext.Provider value={{ business: data?.business ?? null, payments: data?.payments ?? null, reload }}>
      {children}
    </BusinessContext.Provider>
  );
}

export const useBusiness = () => useContext(BusinessContext);
