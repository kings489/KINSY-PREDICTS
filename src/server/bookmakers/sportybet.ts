/**
 * SportyBet Ghana adapter.
 *
 * SportyBet has no public developer API, but its web app uses two internal
 * endpoints that we replicate for anonymous, non-staking operations:
 *
 *   GET  /api/{region}/factsCenter/pcUpcomingEvents?sportId=sr:sport:1
 *   POST /api/{region}/orders/share          -> { data: { shareCode, shareURL } }
 *
 * Rules enforced here:
 *  - We NEVER place a bet and never send credentials.
 *  - Every call is short-timeout, cached and failure-tolerant: if the endpoint
 *    changes or blocks us, callers get a graceful error plus a manual slip
 *    summary so the user can still see their selections.
 */

import { getOrSet, CACHE_TTL } from "@/server/lib/cache";

export const SPORTYBET_BASE = process.env.SPORTYBET_API_BASE ?? "https://www.sportybet.com";
export const GHANA_REGION = "gh";
export const FOOTBALL_SPORT_ID = "sr:sport:1";

/** Market ids used by SportyBet's 1X2 / totals / BTTS markets. */
export const SPORTYBET_MARKETS = {
  "1X2": "1",
  OU25: "14",
  BTTS: "19",
} as const;

export interface SportybetSelection {
  eventId: string;
  marketId?: string | number;
  specifier?: string;
  outcomeId: string;
  /** Display metadata — never sent to the bookmaker, used for the fallback slip. */
  fixtureId?: string;
  market?: string;
  selection?: string;
  homeTeam?: string;
  awayTeam?: string;
  kickoffGhana?: string;
  odds?: number;
}

export interface SportybetEvent {
  eventId: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  markets: { marketId: string; name: string; outcomes: { outcomeId: string; name: string; odds?: number }[] }[];
}

export interface ShareCodeSuccess {
  ok: true;
  code: string;
  url: string;
  bookmaker: "sportybet";
  live: true;
}

export interface ShareCodeFallback {
  ok: false;
  code: string;
  url: null;
  bookmaker: "sportybet";
  live: false;
  reason: string;
  message: string;
}

export type ShareCodeResult = ShareCodeSuccess | ShareCodeFallback;

function liveCallsEnabled(): boolean {
  return process.env.ENABLE_LIVE_BOOKMAKER_CALLS === "true";
}

function headers(region: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "Current-Country": region.toUpperCase(),
    "User-Agent":
      process.env.SPORTYBET_USER_AGENT ??
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  };
}

async function requestJson<T>(url: string, init: RequestInit, timeoutMs = 7000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`SportyBet responded ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Draft (local) booking code — clearly not a SportyBet code. */
export function draftCode(seed: string): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let out = "";
  let value = hash >>> 0;
  for (let i = 0; i < 7; i += 1) {
    value = (Math.imul(value, 1103515245) + 12345) >>> 0;
    out += alphabet[value % alphabet.length];
  }
  return `KINSY${out}`;
}

export function shareUrl(code: string, region = GHANA_REGION): string {
  return `${SPORTYBET_BASE}/${region}/booking/${code}`;
}

/** Tolerant parser — SportyBet's payload shape has shifted several times. */
function normaliseEvents(payload: unknown): SportybetEvent[] {
  const root = payload as { data?: unknown } | undefined;
  const candidate =
    (root?.data as { events?: unknown[] } | undefined)?.events ??
    (Array.isArray(root?.data) ? (root?.data as unknown[]) : null) ??
    (Array.isArray(payload) ? (payload as unknown[]) : []);

  const events: SportybetEvent[] = [];
  for (const entry of candidate as Record<string, never>[]) {
    const raw = entry as Record<string, unknown>;
    const eventId = String(raw.eventId ?? raw.id ?? "").trim();
    if (!eventId) continue;
    const marketsRaw = (raw.markets ?? raw.market ?? []) as Record<string, unknown>[];
    const markets = marketsRaw.slice(0, 12).map((market) => {
      const outcomesRaw = (market.outcomes ?? market.selections ?? []) as Record<string, unknown>[];
      return {
        marketId: String(market.marketId ?? market.id ?? ""),
        name: String(market.name ?? market.marketName ?? ""),
        outcomes: outcomesRaw.map((outcome) => ({
          outcomeId: String(outcome.outcomeId ?? outcome.id ?? ""),
          name: String(outcome.name ?? outcome.selection ?? ""),
          odds: Number(outcome.odds ?? outcome.price ?? 0) || undefined,
        })),
      };
    });
    events.push({
      eventId,
      league: String(raw.league ?? raw.tournament ?? raw.competition ?? ""),
      homeTeam: String(raw.homeTeam ?? raw.home ?? raw.homeName ?? ""),
      awayTeam: String(raw.awayTeam ?? raw.away ?? raw.awayName ?? ""),
      startTime: String(raw.startTime ?? raw.startAt ?? raw.date ?? ""),
      markets,
    });
  }
  return events;
}

/** Fetch upcoming football events for a region (cached 10 minutes). */
export async function fetchUpcomingEvents(region = GHANA_REGION): Promise<{
  events: SportybetEvent[];
  live: boolean;
  error?: string;
}> {
  if (!liveCallsEnabled()) {
    return { events: [], live: false, error: "live-bookmaker-calls-disabled" };
  }
  try {
    const { value } = await getOrSet(
      `sportybet:events:${region}`,
      CACHE_TTL.sportybetEvents,
      async () => {
        const url = `${SPORTYBET_BASE}/api/${region}/factsCenter/pcUpcomingEvents?sportId=${FOOTBALL_SPORT_ID}`;
        const payload = await requestJson<unknown>(url, { method: "GET", headers: headers(region) });
        return normaliseEvents(payload);
      },
    );
    return { events: value, live: true };
  } catch (error) {
    return {
      events: [],
      live: false,
      error: error instanceof Error ? error.message : "unknown-error",
    };
  }
}

function normaliseTeam(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(fc|cf|sc|ac|afc|ssc|bk|fk|club|united|fc)/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/** Map a KINSY fixture onto a SportyBet eventId (teams + kickoff day). */
export function mapFixtureToEvent(
  events: SportybetEvent[],
  match: { homeTeam: string; awayTeam: string; kickoffUtc: Date },
): SportybetEvent | null {
  const home = normaliseTeam(match.homeTeam);
  const away = normaliseTeam(match.awayTeam);
  const day = match.kickoffUtc.toISOString().slice(0, 10);

  let best: { event: SportybetEvent; score: number } | null = null;
  for (const event of events) {
    const eventHome = normaliseTeam(event.homeTeam);
    const eventAway = normaliseTeam(event.awayTeam);
    if (!eventHome || !eventAway) continue;
    let score = 0;
    if (eventHome === home) score += 2;
    else if (eventHome.includes(home) || home.includes(eventHome)) score += 1;
    if (eventAway === away) score += 2;
    else if (eventAway.includes(away) || away.includes(eventAway)) score += 1;
    if (event.startTime.slice(0, 10) === day) score += 1;
    if (score >= 3 && (!best || score > best.score)) best = { event, score };
  }
  return best?.event ?? null;
}

export function findOutcomeId(
  event: SportybetEvent | null,
  marketId: string,
  selection: string,
): string | null {
  if (!event) return null;
  const market = event.markets.find((entry) => String(entry.marketId) === String(marketId));
  if (!market) return null;
  const wanted = selection.toLowerCase();
  const outcome = market.outcomes.find((entry) => {
    const name = entry.name.toLowerCase();
    if (wanted === "1") return name === "1" || name === "home";
    if (wanted === "x") return name === "x" || name === "draw";
    if (wanted === "2") return name === "2" || name === "away";
    if (wanted === "over") return name.startsWith("over");
    if (wanted === "under") return name.startsWith("under");
    if (wanted === "yes") return name === "yes" || name.includes("gg");
    if (wanted === "no") return name === "no" || name.includes("ng");
    return name === wanted;
  });
  return outcome?.outcomeId ?? market.outcomes[0]?.outcomeId ?? null;
}

/**
 * Create an anonymous share/booking code.
 * POST https://www.sportybet.com/api/{region}/orders/share
 */
export async function createShareCode(
  selections: SportybetSelection[],
  region = GHANA_REGION,
): Promise<ShareCodeResult> {
  if (selections.length === 0) {
    return {
      ok: false,
      code: draftCode("empty"),
      url: null,
      bookmaker: "sportybet",
      live: false,
      reason: "empty-slip",
      message: "Add at least one selection before generating a booking code.",
    };
  }

  const fallbackSeed = selections
    .map((selection) => `${selection.eventId}:${selection.marketId ?? ""}:${selection.outcomeId}`)
    .join("|");

  if (!liveCallsEnabled()) {
    return {
      ok: false,
      code: draftCode(fallbackSeed),
      url: null,
      bookmaker: "sportybet",
      live: false,
      reason: "live-bookmaker-calls-disabled",
      message:
        "Live SportyBet code creation is disabled in this environment (set ENABLE_LIVE_BOOKMAKER_CALLS=true). A draft slip has been prepared locally — use “Copy selections” to recreate it in the SportyBet app.",
    };
  }

  try {
    const payload = {
      selections: selections.map((selection) => ({
        eventId: String(selection.eventId),
        marketId: selection.marketId ? String(selection.marketId) : undefined,
        specifier: selection.specifier ?? "",
        outcomeId: String(selection.outcomeId),
      })),
    };
    const response = await requestJson<{ data?: Record<string, unknown>; message?: string }>(
      `${SPORTYBET_BASE}/api/${region}/orders/share`,
      {
        method: "POST",
        headers: headers(region),
        body: JSON.stringify(payload),
      },
    );
    const data = response.data ?? {};
    const code = String(data.shareCode ?? data.code ?? "").trim();
    if (!code) throw new Error(response.message ?? "SportyBet did not return a share code");
    const url = String(data.shareURL ?? data.shareUrl ?? shareUrl(code, region));
    return { ok: true, code, url, bookmaker: "sportybet", live: true };
  } catch (error) {
    return {
      ok: false,
      code: draftCode(fallbackSeed),
      url: null,
      bookmaker: "sportybet",
      live: false,
      reason: error instanceof Error ? error.message : "unknown-error",
      message:
        "We could not reach SportyBet's share endpoint. Your selections are preserved below as a manual slip summary — recreate them in the SportyBet app and stake there.",
    };
  }
}

export { liveCallsEnabled };
