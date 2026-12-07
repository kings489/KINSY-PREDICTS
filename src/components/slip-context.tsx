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

import type { Market, Selection } from "@/server/prediction/engine";

export interface SlipItem {
  fixtureId: string;
  competitionCode: string;
  competitionName: string;
  homeTeam: string;
  awayTeam: string;
  kickoffGhana: string;
  kickoffUtc: string;
  market: Market;
  selection: Selection;
  selectionLabel: string;
  marketLabel: string;
  odds: number;
  probability: number;
  confidence: number;
  eventId?: string | null;
  marketId?: string | null;
  outcomeId?: string | null;
}

interface SlipContextValue {
  items: SlipItem[];
  count: number;
  totalOdds: number;
  has: (fixtureId: string, market: Market) => boolean;
  add: (item: SlipItem) => void;
  toggle: (item: SlipItem) => void;
  remove: (fixtureId: string, market: Market) => void;
  clear: () => void;
  hydrated: boolean;
}

const STORAGE_KEY = "kinsy:slip:v1";

const SlipContext = createContext<SlipContextValue | null>(null);

export function SlipProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<SlipItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SlipItem[];
        if (Array.isArray(parsed)) setItems(parsed);
      }
    } catch {
      /* corrupt storage — start empty */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* private mode — ignore */
    }
  }, [items, hydrated]);

  const add = useCallback((item: SlipItem) => {
    setItems((current) => {
      const without = current.filter(
        (entry) => !(entry.fixtureId === item.fixtureId && entry.market === item.market),
      );
      return [...without, item];
    });
  }, []);

  const remove = useCallback((fixtureId: string, market: Market) => {
    setItems((current) =>
      current.filter((entry) => !(entry.fixtureId === fixtureId && entry.market === market)),
    );
  }, []);

  const has = useCallback(
    (fixtureId: string, market: Market) =>
      items.some((entry) => entry.fixtureId === fixtureId && entry.market === market),
    [items],
  );

  const toggle = useCallback(
    (item: SlipItem) => {
      if (has(item.fixtureId, item.market)) remove(item.fixtureId, item.market);
      else add(item);
    },
    [add, has, remove],
  );

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<SlipContextValue>(() => {
    const totalOdds = items.reduce((total, item) => total * (item.odds || 1), 1);
    return {
      items,
      count: items.length,
      totalOdds: Math.round(totalOdds * 100) / 100,
      has,
      add,
      toggle,
      remove,
      clear,
      hydrated,
    };
  }, [add, clear, has, hydrated, items, remove, toggle]);

  return <SlipContext.Provider value={value}>{children}</SlipContext.Provider>;
}

export function useSlip(): SlipContextValue {
  const context = useContext(SlipContext);
  if (!context) throw new Error("useSlip must be used inside <SlipProvider>");
  return context;
}
