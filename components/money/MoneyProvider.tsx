"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  LiveMonarchOverlay,
  MonarchConnectionStatus,
  MoneyReadModel,
  NtraQuote,
} from "@/lib/money/types.ts";
import { buildMoneySeries, type MoneySeries } from "@/lib/money/view.ts";

interface MoneyContextValue {
  model: MoneyReadModel | null;
  pushedAt: string | null;
  series: MoneySeries | null;
  monarchStatus: MonarchConnectionStatus;
  liveOverlay: LiveMonarchOverlay | null;
  liveLoading: boolean;
  quote: NtraQuote | null;
  nowMs: number | null;
  effectiveDebtTotal: number;
  refreshLive: () => Promise<void>;
  disconnectMonarch: () => Promise<void>;
}

const MoneyContext = createContext<MoneyContextValue | null>(null);

export function useMoney(): MoneyContextValue {
  const ctx = useContext(MoneyContext);
  if (!ctx) throw new Error("useMoney must be used inside <MoneyProvider>");
  return ctx;
}

export default function MoneyProvider({
  initialModel,
  initialPushedAt,
  initialMonarch,
  children,
}: {
  initialModel: MoneyReadModel | null;
  initialPushedAt: string | null;
  initialMonarch: MonarchConnectionStatus;
  children: ReactNode;
}) {
  const [monarchStatus, setMonarchStatus] = useState<MonarchConnectionStatus>(initialMonarch);
  const [liveOverlay, setLiveOverlay] = useState<LiveMonarchOverlay | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [quote, setQuote] = useState<NtraQuote | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const series = useMemo(
    () => (initialModel ? buildMoneySeries(initialModel) : null),
    [initialModel],
  );

  const fetchLive = useCallback(async (fresh = false) => {
    setLiveLoading(true);
    try {
      const res = await fetch(`/api/money/live${fresh ? "?fresh=1" : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as LiveMonarchOverlay;
      setLiveOverlay(data);
      if (data.connected === false) {
        setMonarchStatus((prev) => ({ ...prev, connected: false }));
      }
    } catch {
      // Degrade calmly to morning figures.
    } finally {
      setLiveLoading(false);
    }
  }, []);

  const disconnectMonarch = useCallback(async () => {
    const res = await fetch("/api/money/monarch/disconnect", { method: "DELETE" });
    if (res.ok) {
      setMonarchStatus({
        connected: false,
        scope: null,
        expiresAt: null,
        obtainedAt: null,
        hasRefreshToken: false,
      });
      setLiveOverlay({ connected: false });
    }
  }, []);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (initialModel && initialMonarch.connected) {
      void fetchLive(false);
    }
    if (initialModel?.stock) {
      void (async () => {
        try {
          const res = await fetch("/api/money/quote", { cache: "no-store" });
          if (!res.ok) return;
          const q = (await res.json()) as NtraQuote;
          if (q && q.symbol === "NTRA" && q.price > 0) setQuote(q);
        } catch {
          // NTRA reset falls back cleanly to the morning's price.
        }
      })();
    }
  }, [fetchLive, initialModel, initialMonarch.connected]);

  const effectiveDebtTotal =
    liveOverlay?.debtTotal != null
      ? liveOverlay.debtTotal
      : initialModel?.today.debt ?? 0;

  const value = useMemo<MoneyContextValue>(
    () => ({
      model: initialModel,
      pushedAt: initialPushedAt,
      series,
      monarchStatus,
      liveOverlay,
      liveLoading,
      quote,
      nowMs,
      effectiveDebtTotal,
      refreshLive: () => fetchLive(true),
      disconnectMonarch,
    }),
    [
      initialModel,
      initialPushedAt,
      series,
      monarchStatus,
      liveOverlay,
      liveLoading,
      quote,
      nowMs,
      effectiveDebtTotal,
      fetchLive,
      disconnectMonarch,
    ],
  );

  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>;
}
