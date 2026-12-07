import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, oddsQuotes, predictions, type Fixture } from "@/db/schema";
import {
  SPORTYBET_MARKETS,
  fetchUpcomingEvents,
  findOutcomeId,
  liveCallsEnabled,
  mapFixtureToEvent,
} from "@/server/bookmakers/sportybet";
import { CACHE_TTL, getOrSet } from "@/server/lib/cache";
import { formatGhana } from "@/server/lib/time";
import { seededRandom } from "@/server/lib/rng";
import { MARKETS, type Market, type Selection } from "@/server/prediction/engine";
import type { MatchPrediction } from "@/server/prediction/engine";
import {
  BOOKMAKERS,
  MARKET_SELECTIONS,
  deriveOddsQuotes,
  probabilityFor,
} from "@/server/prediction/service";

export interface OddsEntry {
  bookmaker: string;
  bookmakerName: string;
  market: Market;
  selection: Selection;
  decimalOdds: number;
  impliedProb: number;
  /** "live" = real bookmaker price, "model" = KINSY-derived indicative price. */
  kind: "live" | "model";
}

export type OddsMap = Record<string, OddsEntry[]>;

const BOOKMAKER_NAME: Map<string, string> = new Map(BOOKMAKERS.map((entry) => [entry.code as string, entry.name]));

function detailToPrediction(detail: unknown): MatchPrediction | null {
  const raw = detail as MatchPrediction | null;
  if (!raw || !raw.probabilities) return null;
  return raw;
}

/** Odds for a batch of fixtures — cached, never fetched per page view. */
export async function getOddsForFixtures(fixtureIds: string[]): Promise<OddsMap> {
  if (fixtureIds.length === 0) return {};
  const map: OddsMap = {};

  const rows = await db
    .select()
    .from(oddsQuotes)
    .where(inArray(oddsQuotes.fixtureId, fixtureIds));

  for (const row of rows) {
    const list = (map[row.fixtureId] ??= []);
    list.push({
      bookmaker: row.bookmaker,
      bookmakerName: BOOKMAKER_NAME.get(row.bookmaker) ?? row.bookmaker,
      market: row.market as Market,
      selection: row.selection as Selection,
      decimalOdds: row.decimalOdds,
      impliedProb: row.impliedProb,
      kind: row.kind as "live" | "model",
    });
  }

  const missing = fixtureIds.filter((id) => !map[id] || map[id].length === 0);
  if (missing.length > 0) {
    const predictionRows = await db
      .select({ fixtureId: predictions.fixtureId, market: predictions.market, detail: predictions.detail })
      .from(predictions)
      .where(inArray(predictions.fixtureId, missing));

    const byFixture = new Map<string, { market: string; detail: unknown }[]>();
    for (const row of predictionRows) {
      const list = byFixture.get(row.fixtureId) ?? [];
      list.push(row);
      byFixture.set(row.fixtureId, list);
    }

    const inserts: ReturnType<typeof deriveOddsQuotes>[] = [];
    for (const fixtureId of missing) {
      const stored = byFixture.get(fixtureId) ?? [];
      const detail1x2 = stored.find((entry) => entry.market === "1X2");
      const prediction = detailToPrediction(detail1x2?.detail);
      if (!prediction) continue;
      const jitterRandom = seededRandom(`odds-fallback-${fixtureId}`);
      const quotes = deriveOddsQuotes(fixtureId, prediction, { jitter: () => jitterRandom() });
      inserts.push(quotes);
      map[fixtureId] = quotes.map((quote) => ({
        bookmaker: quote.bookmaker,
        bookmakerName: BOOKMAKER_NAME.get(quote.bookmaker) ?? quote.bookmaker,
        market: quote.market as Market,
        selection: quote.selection as Selection,
        decimalOdds: quote.decimalOdds,
        impliedProb: quote.impliedProb,
        kind: "model",
      }));
    }
    if (inserts.length > 0) {
      const flat = inserts.flat();
      try {
        await db
          .insert(oddsQuotes)
          .values(flat as never)
          .onConflictDoNothing();
      } catch {
        /* odds persistence is best-effort */
      }
    }
  }

  return map;
}

/** Best (highest) price across bookmakers for a market/selection. */
export function bestOdds(entries: OddsEntry[] | undefined, market: Market, selection: Selection) {
  const candidates = (entries ?? []).filter(
    (entry) => entry.market === market && entry.selection === selection && entry.bookmaker !== "kinsy_fair",
  );
  if (candidates.length === 0) return null;
  return candidates.reduce((best, entry) => (entry.decimalOdds > best.decimalOdds ? entry : best), candidates[0]);
}

/** Expected value of a model pick against a bookmaker price. */
export function valueEdge(modelProbability: number, decimalOdds: number): number {
  return Math.round((modelProbability * decimalOdds - 1) * 1000) / 10; // percent
}

/**
 * Attempt to attach real SportyBet Ghana prices + event ids to fixtures.
 * Rate-limited by the cache layer (max one sync per TTL window).
 */
export async function syncSportybetOdds(
  rows: Pick<Fixture, "id" | "homeTeam" | "awayTeam" | "kickoffUtc">[],
): Promise<{ synced: number; live: boolean; error?: string }> {
  if (!liveCallsEnabled() || rows.length === 0) return { synced: 0, live: false };

  const key = `sportybet:sync:${rows.length}:${rows[0]?.id ?? "none"}`;
  const { value } = await getOrSet(key, CACHE_TTL.odds, async () => {
    const { events, live, error } = await fetchUpcomingEvents("gh");
    if (!live || events.length === 0) return { synced: 0, error: error ?? "no-events" };

    let synced = 0;
    for (const row of rows) {
      const event = mapFixtureToEvent(events, {
        homeTeam: row.homeTeam,
        awayTeam: row.awayTeam,
        kickoffUtc: row.kickoffUtc,
      });
      if (!event) continue;

      const outcomeIds: Record<string, string> = {};
      const quotes: {
        id: string;
        fixtureId: string;
        bookmaker: string;
        market: string;
        selection: string;
        decimalOdds: number;
        impliedProb: number;
        kind: "live" | "model";
        fetchedAt: Date;
      }[] = [];

      for (const market of MARKETS) {
        const marketId = SPORTYBET_MARKETS[market];
        for (const selection of MARKET_SELECTIONS[market]) {
          const outcomeId = findOutcomeId(event, marketId, selection);
          if (outcomeId) outcomeIds[selection] = outcomeId;
          const outcome = event.markets
            .find((entry) => String(entry.marketId) === marketId)
            ?.outcomes.find((entry) => entry.outcomeId === outcomeId);
          if (outcome?.odds) {
            quotes.push({
              id: `${row.id}:sportybet_gh:${market}:${selection}`,
              fixtureId: row.id,
              bookmaker: "sportybet_gh",
              market,
              selection,
              decimalOdds: outcome.odds,
              impliedProb: Math.round(Math.min(0.99, 1 / outcome.odds) * 10000) / 10000,
              kind: "live",
              fetchedAt: new Date(),
            });
          }
        }
      }

      await db
        .update(fixtures)
        .set({
          sportybetEventId: event.eventId,
          sportybetMarketId: SPORTYBET_MARKETS["1X2"],
          sportybetOutcomeIds: outcomeIds,
          source: "sportybet-gh",
          syncedAt: new Date(),
        })
        .where(eq(fixtures.id, row.id));

      if (quotes.length > 0) {
        await db.insert(oddsQuotes).values(quotes as never).onConflictDoUpdate({
          target: oddsQuotes.id,
          set: { decimalOdds: quotes[0].decimalOdds, kind: "live", fetchedAt: new Date() },
        });
      }
      synced += 1;
    }
    return { synced };
  });

  return { synced: value.synced, live: true, error: value.error };
}

/** Human-readable Ghana-time label used inside manual slip summaries. */
export function ghanaLabel(date: Date): string {
  return formatGhana(date, "EEE d MMM · HH:mm");
}

export function marketSelections(market: Market): Selection[] {
  return MARKET_SELECTIONS[market];
}

export async function getQuotesForFixture(fixtureId: string): Promise<OddsEntry[]> {
  const map = await getOddsForFixtures([fixtureId]);
  return map[fixtureId] ?? [];
}

export async function upsertLiveQuote(
  fixtureId: string,
  bookmaker: string,
  market: Market,
  selection: Selection,
  decimalOdds: number,
): Promise<void> {
  await db
    .insert(oddsQuotes)
    .values({
      id: `${fixtureId}:${bookmaker}:${market}:${selection}`,
      fixtureId,
      bookmaker,
      market,
      selection,
      decimalOdds,
      impliedProb: Math.round(Math.min(0.99, 1 / decimalOdds) * 10000) / 10000,
      kind: "live",
      fetchedAt: new Date(),
    } as never)
    .onConflictDoUpdate({
      target: oddsQuotes.id,
      set: { decimalOdds, kind: "live", fetchedAt: new Date() },
    });
}

export function fairQuote(fixtureId: string, market: Market, selection: Selection, probability: number) {
  const odds = Math.max(1.01, Math.round((1 / Math.max(probability, 0.0001)) * 100) / 100);
  return {
    id: `${fixtureId}:kinsy_fair:${market}:${selection}`,
    fixtureId,
    bookmaker: "kinsy_fair",
    market,
    selection,
    decimalOdds: odds,
    impliedProb: Math.round(Math.min(0.99, probability) * 10000) / 10000,
    kind: "model" as const,
    fetchedAt: new Date(),
  };
}

export { and, probabilityFor };
