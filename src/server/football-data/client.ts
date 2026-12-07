import { eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, predictions, teamSeasonStats } from "@/db/schema";
import { COMPETITIONS } from "@/server/competitions";
import { CACHE_TTL, getOrSet } from "@/server/lib/cache";
import { consume } from "@/server/lib/rate-limit";
import { addDaysToKey, todayGhanaKey } from "@/server/lib/time";
import { matchInputFromDb, predictSimFixture } from "@/server/prediction/service";
import { predictMatch, MARKETS } from "@/server/prediction/engine";

/**
 * football-data.org adapter (primary fixtures/statistics provider).
 *
 * Free tier: 10 requests/minute, top European leagues. We rate-limit locally,
 * cache every response for 10 minutes and never let a provider failure break
 * the fixture list — the synthetic season remains as the resilient fallback.
 */

export const FOOTBALL_DATA_BASE = "https://api.football-data.org/v4";

/** KINSY competition code → football-data.org competition code. */
export const FOOTBALL_DATA_CODES: Record<string, string> = {
  PL: "PL",
  SA: "SA",
  LL: "PD",
  BL: "BL1",
  FL1: "FL1",
  ED: "DED",
  PTL: "PPL",
  UCL: "CL",
  UEL: "EL",
  UECL: "EC",
  SL: "SL",
};

export function isConfigured(): boolean {
  return Boolean(process.env.FOOTBALL_DATA_API_KEY);
}

function headers(): Record<string, string> {
  return {
    "X-Auth-Token": process.env.FOOTBALL_DATA_API_KEY ?? "",
    Accept: "application/json",
  };
}

async function getJson<T>(path: string, ttl: number = CACHE_TTL.fixtures): Promise<T | null> {
  if (!isConfigured()) return null;
  const limit = consume("football-data", 9, 60_000);
  if (!limit.allowed) {
    console.warn(`[football-data] rate limited, retry in ${limit.retryAfterSeconds}s`);
    return null;
  }
  const { value } = await getOrSet(`fd:${path}`, ttl, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(`${FOOTBALL_DATA_BASE}${path}`, {
        headers: headers(),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`football-data ${response.status}`);
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  });
  return value;
}

interface FdTeam {
  id: number;
  name: string;
  shortName?: string | null;
  tla?: string | null;
}

interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  season?: { startDate?: string } | null;
  competition?: { code?: string; name?: string } | null;
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score?: {
    fullTime?: { home?: number | null; away?: number | null } | null;
    halfTime?: { home?: number | null; away?: number | null } | null;
  } | null;
  venue?: string | null;
}

interface FdMatchesResponse {
  matches?: FdMatch[];
}

interface FdStandingRow {
  position: number;
  team: FdTeam;
  playedGames: number;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  form?: string | null;
}

interface FdStandingsResponse {
  standings?: { type: string; table: FdStandingRow[] }[];
}

/** Upsert fixtures from football-data.org for one competition window. */
export async function syncCompetition(
  code: string,
  opts: { daysBack?: number; daysAhead?: number } = {},
): Promise<{ competition: string; upserted: number; skipped: number }> {
  const fdCode = FOOTBALL_DATA_CODES[code];
  if (!fdCode || !isConfigured()) return { competition: code, upserted: 0, skipped: 0 };

  const today = todayGhanaKey();
  const from = addDaysToKey(today, -(opts.daysBack ?? 3));
  const to = addDaysToKey(today, opts.daysAhead ?? 14);
  const payload = await getJson<FdMatchesResponse>(
    `/competitions/${fdCode}/matches?dateFrom=${from}&dateTo=${to}`,
  );
  if (!payload?.matches?.length) return { competition: code, upserted: 0, skipped: 0 };

  let upserted = 0;
  for (const match of payload.matches) {
    const kickoffUtc = new Date(match.utcDate);
    const finished = ["FINISHED", "AWARDED"].includes(match.status);
    const homeScore = match.score?.fullTime?.home ?? null;
    const awayScore = match.score?.fullTime?.away ?? null;
    const id = `${code.toLowerCase()}-fd-${match.id}`;

    await db
      .insert(fixtures)
      .values({
        id,
        competitionCode: code,
        season: match.season?.startDate?.slice(0, 4) ?? new Date().getFullYear().toString(),
        matchday: match.matchday ?? null,
        homeTeamId: `${code.toLowerCase()}-fd-${match.homeTeam.id}`,
        awayTeamId: `${code.toLowerCase()}-fd-${match.awayTeam.id}`,
        homeTeam: match.homeTeam.name,
        awayTeam: match.awayTeam.name,
        kickoffUtc,
        venue: match.venue ?? null,
        status: finished ? "FINISHED" : "SCHEDULED",
        homeScore: finished ? homeScore : null,
        awayScore: finished ? awayScore : null,
        source: "football-data.org",
        syncedAt: new Date(),
      } as never)
      .onConflictDoUpdate({
        target: fixtures.id,
        set: {
          kickoffUtc,
          status: finished ? "FINISHED" : "SCHEDULED",
          homeScore: finished ? homeScore : null,
          awayScore: finished ? awayScore : null,
          venue: match.venue ?? null,
          source: "football-data.org",
          syncedAt: new Date(),
        },
      });
    upserted += 1;
  }
  return { competition: code, upserted, skipped: 0 };
}

/** Refresh league tables (position, form, goals) from the provider. */
export async function syncStandings(code: string): Promise<{ competition: string; teams: number }> {
  const fdCode = FOOTBALL_DATA_CODES[code];
  if (!fdCode || !isConfigured()) return { competition: code, teams: 0 };
  const payload = await getJson<FdStandingsResponse>(`/competitions/${fdCode}/standings`, 3600);
  const table = payload?.standings?.find((entry) => entry.type === "TOTAL")?.table ?? [];
  if (table.length === 0) return { competition: code, teams: 0 };

  for (const row of table) {
    const teamId = `${code.toLowerCase()}-fd-${row.team.id}`;
    await db
      .insert(teamSeasonStats)
      .values({
        id: teamId,
        teamId,
        competitionCode: code,
        played: row.playedGames,
        wins: row.won,
        draws: row.draw,
        losses: row.lost,
        goalsFor: row.goalsFor,
        goalsAgainst: row.goalsAgainst,
        points: row.points,
        position: row.position,
        form: row.form ?? "",
      } as never)
      .onConflictDoUpdate({
        target: teamSeasonStats.id,
        set: {
          played: row.playedGames,
          wins: row.won,
          draws: row.draw,
          losses: row.lost,
          goalsFor: row.goalsFor,
          goalsAgainst: row.goalsAgainst,
          points: row.points,
          position: row.position,
          form: row.form ?? "",
          updatedAt: new Date(),
        },
      });
  }
  return { competition: code, teams: table.length };
}

/** Re-run the model over fixtures that came from an external provider. */
export async function recomputePredictions(fixtureIds: string[]): Promise<number> {
  let count = 0;
  for (const fixtureId of fixtureIds) {
    const rows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId)).limit(1);
    const row = rows[0];
    if (!row) continue;
    const input = await matchInputFromDb(row);
    if (!input) continue;
    const prediction = predictMatch(input);

    for (const market of MARKETS) {
      const pick = prediction.picks[market];
      const values = {
        id: `${fixtureId}:${market}`,
        fixtureId,
        market,
        homeProb: market === "1X2" ? prediction.probabilities.home : prediction.probabilities.over25,
        drawProb: market === "1X2" ? prediction.probabilities.draw : prediction.probabilities.bttsYes,
        awayProb: market === "1X2" ? prediction.probabilities.away : 0,
        pick: pick.pick,
        confidence: pick.confidence,
        modelVersion: prediction.modelVersion,
        detail: {
          lambdaHome: prediction.lambdaHome,
          lambdaAway: prediction.lambdaAway,
          probabilities: prediction.probabilities,
          alternatives: pick.alternatives,
          topScores: prediction.topScores,
          factors: prediction.expectedGoals.factors,
          h2hWeight: prediction.h2hWeight,
          dataQuality: prediction.dataQuality,
          inputs: { home: input.home, away: input.away },
        },
      };
      await db
        .insert(predictions)
        .values(values as never)
        .onConflictDoUpdate({ target: predictions.id, set: values as never });
    }
    count += 1;
  }
  return count;
}

export async function syncAll(): Promise<{ competitions: { competition: string; upserted: number }[]; live: boolean }> {
  if (!isConfigured()) return { competitions: [], live: false };
  const results = [];
  for (const competition of COMPETITIONS) {
    results.push(await syncCompetition(competition.code));
  }
  return { competitions: results, live: true };
}
