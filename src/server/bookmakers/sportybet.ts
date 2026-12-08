/**
 * SportyBet Ghana adapter.
 */

import { CACHE_TTL } from "@/server/lib/cache";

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
  homeTeamName: string;
  awayTeamName: string;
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
    "x-requested-with": "XMLHttpRequest",
    "User-Agent":
      process.env.SPORTYBET_USER_AGENT ??
      "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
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
  const root = payload as { data?: any } | undefined;
  let candidate: any[] = [];

  if (root?.data?.tournaments && Array.isArray(root.data.tournaments)) {
    candidate = root.data.tournaments.flatMap((t: any) => t.events || []);
  } else if (root?.data?.events && Array.isArray(root.data.events)) {
    candidate = root.data.events;
  } else if (Array.isArray(root?.data)) {
    candidate = root.data;
  } else if (Array.isArray(payload)) {
    candidate = payload;
  }

  const events: SportybetEvent[] = [];
  for (const entry of candidate) {
    const raw = entry as Record<string, any>;
    const eventId = String(raw.eventId ?? raw.id ?? "").trim();
    if (!eventId) continue;

    const marketsRaw = (raw.markets ?? raw.market ?? []) as Record<string, any>[];
    const markets = marketsRaw.slice(0, 12).map((market) => {
      const outcomesRaw = (market.outcomes ?? market.selections ?? []) as Record<string, any>[];
      return {
        marketId: String(market.marketId ?? market.id ?? ""),
        name: String(market.name ?? market.desc ?? ""),
        outcomes: outcomesRaw.map((outcome) => ({
          outcomeId: String(outcome.outcomeId ?? outcome.id ?? ""),
          name: String(outcome.name ?? outcome.desc ?? ""),
          odds: Number(outcome.odds ?? outcome.price ?? 0) || undefined,
        })),
      };
    });

    const startTimeRaw = raw.estimateStartTime;
    const startTime = startTimeRaw ? new Date(startTimeRaw).toISOString() : String(raw.startTime ?? "");

    events.push({
      eventId,
      league: String(raw.league ?? raw.tournament ?? raw.competition ?? ""),
      homeTeamName: String(raw.homeTeamName ?? raw.homeTeam ?? raw.home ?? ""),
      awayTeamName: String(raw.awayTeamName ?? raw.awayTeam ?? raw.away ?? ""),
      startTime: startTime,
      markets: markets,
    } as SportybetEvent);
  }
  return events;
}

/** Fetch upcoming football events for a region. */
export async function fetchUpcomingEvents(region = GHANA_REGION): Promise<{
  events: SportybetEvent[];
  live: boolean;
  error?: string;
}> {
  if (!liveCallsEnabled()) {
    return { events: [], live: false, error: "live-bookmaker-calls-disabled" };
  }
  try {
    const allEvents: SportybetEvent[] = [];
    let pageNum = 1;
    let keepFetching = true;

    // Loop through up to 10 pages of 100 events each
    while (keepFetching && pageNum <= 10) {
      const url = `${SPORTYBET_BASE}/api/${region}/factsCenter/pcUpcomingEvents?sportId=${FOOTBALL_SPORT_ID}&marketId=1,18,10,29&pageSize=100&pageNum=${pageNum}&option=1`;
      const payload = await requestJson<unknown>(url, { method: "GET", headers: headers(region) });
      const events = normaliseEvents(payload);

      if (events.length === 0) {
        keepFetching = false;
      } else {
        allEvents.push(...events);
        pageNum++;
      }
    }
    return { events: allEvents, live: true };
  } catch (error) {
    return {
      events: [],
      live: false,
      error: error instanceof Error ? error.message : "unknown-error",
    };
  }
}

function normaliseTeam(value: string): string {
  let str = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|ac|afc|ssc|bk|fk|club|sg|as|us|ss|ud|ca|rc|rcd|de|sk|pae|cfc|balompie|calcio|1907|1909|1913|1899|07|04|05|65|29|1901|1963|ii|tilburg|praha|munchen)\b/g, "")
    .replace(/[0-9]/g, "")
    .replace(/[^a-z]/g, "")
    .trim();

  const aliases: Record<string, string> = {
    "parissaintgermain": "psg",
    "parissg": "psg",
    "internazionale": "inter",
    "internazionalemilano": "inter",
    "intermilan": "inter",
    "bayernmunich": "bayern",
    "slaviaprague": "slavia",
    "wolverhamptonwanderers": "wolves",
    "wolverhampton": "wolves",
    "atleticomadrid": "atletico",
    "athleticbilbao": "athletic",
  };

  for (const [key, val] of Object.entries(aliases)) {
    if (str.includes(key)) {
      str = str.replace(key, val);
    }
  }

  return str;
}

function isFuzzyMatch(dbName: string, sbName: string): boolean {
  const db = normaliseTeam(dbName);
  const sb = normaliseTeam(sbName);
  if (!db || !sb) return false;

  if (db === sb || db.includes(sb) || sb.includes(db)) return true;

  if (db.length > 4 && sb.length > 4) {
    if (db.slice(0, 3) === sb.slice(0, 3) && db.slice(-3) === sb.slice(-3)) return true;
  }

  const dbWords = dbName.toLowerCase().replace(/[^a-z ]/g, "").split(" ");
  const sbWords = sbName.toLowerCase().replace(/[^a-z ]/g, "").split(" ");
  if (dbWords[0] === sbWords[0] && dbWords[dbWords.length - 1] === sbWords[sbWords.length - 1]) return true;

  return false;
}

/** Map a KINSY fixture onto a SportyBet eventId (teams + kickoff day). */
export function mapFixtureToEvent(
  events: SportybetEvent[],
  match: { homeTeam: string; awayTeam: string; kickoffUtc: Date },
): SportybetEvent | null {
  const day = match.kickoffUtc.toISOString().slice(0, 10);

  for (const event of events) {
    if (event.startTime && event.startTime.slice(0, 10) !== day) continue;
    if (isFuzzyMatch(match.homeTeam, event.homeTeamName) && isFuzzyMatch(match.awayTeam, event.awayTeamName)) {
      return event;
    }
  }

  for (const event of events) {
    if (isFuzzyMatch(match.homeTeam, event.homeTeamName) && isFuzzyMatch(match.awayTeam, event.awayTeamName)) {
      return event;
    }
  }

  return null;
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
        "Live SportyBet code creation is disabled in this environment (set ENABLE_LIVE_BOOKMAKER_CALLS=true).",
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
        "We could not reach SportyBet's share endpoint. Your selections are preserved below as a manual slip summary.",
    };
  }
}

export { liveCallsEnabled };
