import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api, errorMessage } from "@/lib/api";
import type { Health } from "@/types/opsledger";

export type Connection = "checking" | "connected" | "disconnected";

export interface Notice {
  tone: "success" | "danger";
  text: string;
}

/** Health, orders, refunds and Chaos Mode, all read from the FastAPI backend. */
export function useBackend() {
  const queryClient = useQueryClient();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: 30_000,
    retry: false,
  });
  const orders = useQuery({ queryKey: ["orders"], queryFn: api.orders, retry: false });
  const refunds = useQuery({ queryKey: ["refunds"], queryFn: api.refunds, retry: false });

  const connection: Connection = health.isPending
    ? "checking"
    : health.isError
      ? "disconnected"
      : "connected";

  /** Re-reads everything the backend may have changed. Runs after every operation. */
  const refresh = useCallback(async () => {
    await Promise.all(
      ["orders", "refunds", "health"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }, [queryClient]);

  // When the backend comes back, load whatever failed while it was away.
  useEffect(() => {
    if (connection !== "connected") return;
    for (const key of ["orders", "refunds"]) {
      if (queryClient.getQueryState([key])?.status === "error") {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
  }, [connection, queryClient]);

  const [lastToggled, setLastToggled] = useState<boolean | null>(null);
  const [chaosBusy, setChaosBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  /** Resolves to true only when the backend confirms the requested state. */
  const toggleChaos = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      setChaosBusy(true);
      setNotice(null);
      try {
        const result = await api.toggleChaos(enabled);
        await queryClient.cancelQueries({ queryKey: ["health"] });
        setLastToggled(result.enabled);
        queryClient.setQueryData<Health>(["health"], (current) =>
          current ? { ...current, chaos_enabled: result.enabled } : current,
        );
        const applied = result.enabled === enabled;
        const fallback = `Backend reports Chaos Mode is ${result.enabled ? "on" : "off"}.`;
        setNotice({ tone: applied ? "success" : "danger", text: result.message || fallback });
        void refresh();
        return applied;
      } catch (error) {
        setNotice({
          tone: "danger",
          text: `Chaos Mode was not confirmed. ${errorMessage(error)}`,
        });
        void refresh();
        return false;
      } finally {
        setChaosBusy(false);
      }
    },
    [queryClient, refresh],
  );

  return {
    health,
    orders,
    refunds,
    connection,
    refresh,
    /** null while the backend has not told us the state. */
    chaosEnabled: health.data?.chaos_enabled ?? lastToggled,
    chaosBusy,
    toggleChaos,
    notice,
    dismissNotice: () => setNotice(null),
  };
}

export type Backend = ReturnType<typeof useBackend>;
