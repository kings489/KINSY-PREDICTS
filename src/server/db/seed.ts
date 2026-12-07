import { sql } from "drizzle-orm";

import { db } from "@/db";
import {
  cacheEntries,
  competitions,
  fixtures,
  headToHead,
  modelParams,
  oddsQuotes,
  predictionOutcomes,
  predictions,
  teamSeasonStats,
  teams,
} from "@/db/schema";
import { COMPETITIONS } from "@/server/competitions";
import { seededRandom } from "@/server/lib/rng";
import { addDaysToKey, todayGhanaKey } from "@/server/lib/time";
import { MARKETS, MODEL_VERSION } from "@/server/prediction/engine";
import { formString } from "@/server/prediction/input";
import {
  deriveOddsQuotes,
  matchInputFromSim,
  predictSimFixture,
  probabilityFor,
  settle,
} from "@/server/prediction/service";
import { simulateSeason, type SimFixture } from "@/server/season/simulate";

/**
 * Seeds every covered competition with a reproducible synthetic season:
 *   - >= 3 upcoming fixtures per competition (booking-code flow is testable)
 *   - 92 days of settled history so the accuracy tracker reports real numbers
 *   - team season stats (xG, splits, form), H2H and indicative market odds
 *
 * `ensureSeeded()` runs on boot (instrumentation) and lazily from the data
 * layer. It re-seeds once per Ghana-Time day so "today" always has fixtures.
 */

const SEED_META_KEY = "seed:meta";
const ODDS_WINDOW_DAYS = 10;

type Insertable = { [key: string]: unknown };

async function insertChunked(table: never, rows: Insertable[], size = 250): Promise<void> {
  if (rows.length === 0) return;
  for (let index = 0; index < rows.length; index += size) {
    const chunk = rows.slice(index, index + size);
    await db.insert(table as never).values(chunk as never);
  }
}

export interface SeedSummary {
  competitions: number;
  teams: number;
  fixtures: number;
  predictions: number;
  outcomes: number;
  odds: number;
  dayKey: string;
  durationMs: number;
}

export async function seedDatabase(now = new Date()): Promise<SeedSummary> {
  const started = Date.now();
  const dayKey = todayGhanaKey(now);

  await db.delete(predictionOutcomes);
  await db.delete(oddsQuotes);
  await db.delete(predictions);
  await db.delete(headToHead);
  await db.delete(teamSeasonStats);
  await db.delete(fixtures);
  await db.delete(teams);
  await db.delete(competitions);
  await db.delete(cacheEntries);

  await insertChunked(
    competitions as never,
    COMPETITIONS.map((competition) => ({
      code: competition.code,
      name: competition.name,
      country: competition.country,
      flag: competition.flag,
      kind: competition.kind,
      tier: competition.tier,
      timezone: competition.timezone,
      avgHomeGoals: competition.avgHomeGoals,
      avgAwayGoals: competition.avgAwayGoals,
      homeAdvantage: competition.homeAdvantage,
      active: true,
    })),
  );

  await insertChunked(
    teams as never,
    COMPETITIONS.flatMap((competition) =>
      competition.teams.map((team) => ({
        id: team.id,
        competitionCode: competition.code,
        name: team.name,
        short: team.short,
        venue: team.venue,
        venueTimezone: team.venueTimezone,
        attack: team.attack,
        defense: team.defense,
        xgAttack: Math.round(team.attack * 0.98 * 1000) / 1000,
        xgDefense: Math.round(team.defense * 1.02 * 1000) / 1000,
      })),
    ),
  );

  const fixtureRows: Insertable[] = [];
  const predictionRows: Insertable[] = [];
  const outcomeRows: Insertable[] = [];
  const oddsRows: Insertable[] = [];
  const statRows: Insertable[] = [];
  const h2hRows: Insertable[] = [];
  const oddsDeadline = addDaysToKey(dayKey, ODDS_WINDOW_DAYS);

  for (const competition of COMPETITIONS) {
    const season = simulateSeason(competition, now);

    for (const fixture of season.fixtures) {
      fixtureRows.push(toFixtureRow(fixture));

      const prediction = predictSimFixture(fixture, season);
      const input = matchInputFromSim(fixture, season);

      for (const market of MARKETS) {
        const pick = prediction.picks[market];
        predictionRows.push({
          id: `${fixture.id}:${market}`,
          fixtureId: fixture.id,
          market,
          homeProb: market === "1X2" ? prediction.probabilities.home : probabilityFor(prediction, market, market === "OU25" ? "OVER" : "YES"),
          drawProb: market === "1X2" ? prediction.probabilities.draw : probabilityFor(prediction, market, market === "OU25" ? "UNDER" : "NO"),
          awayProb: market === "1X2" ? prediction.probabilities.away : 0,
          pick: pick.pick,
          confidence: pick.confidence,
          modelVersion: MODEL_VERSION,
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
        });

        if (fixture.status === "FINISHED" && fixture.homeScore !== null && fixture.awayScore !== null) {
          outcomeRows.push({
            id: `${fixture.id}:${market}`,
            fixtureId: fixture.id,
            market,
            pick: pick.pick,
            confidence: pick.confidence,
            odds: pick.fairOdds,
            result: settle(market, pick.pick, fixture.homeScore, fixture.awayScore),
            settledAt: fixture.kickoffUtc,
          });
        }
      }

      const fixtureDayKey = todayGhanaKey(fixture.kickoffUtc);
      if (fixture.status === "SCHEDULED" && fixtureDayKey <= oddsDeadline) {
        const jitterRandom = seededRandom(`odds-${fixture.id}`);
        oddsRows.push(
          ...deriveOddsQuotes(fixture.id, prediction, {
            jitter: () => jitterRandom(),
          }),
        );
      }

      if (fixture.status === "SCHEDULED" && fixture.h2h.meetings > 0) {
        h2hRows.push({
          id: `${fixture.homeTeamId}|${fixture.awayTeamId}`,
          homeTeamId: fixture.homeTeamId,
          awayTeamId: fixture.awayTeamId,
          meetings: fixture.h2h.meetings,
          homeWins: fixture.h2h.homeWins,
          draws: fixture.h2h.draws,
          awayWins: fixture.h2h.awayWins,
          homeGoals: fixture.h2h.homeGoals,
          awayGoals: fixture.h2h.awayGoals,
          recent: fixture.h2h.recent,
        });
      }
    }

    for (const row of season.standings) {
      const aggregate = season.aggregates[row.teamId];
      if (!aggregate) continue;
      statRows.push({
        id: row.teamId,
        teamId: row.teamId,
        competitionCode: competition.code,
        played: row.played,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        goalsFor: row.goalsFor,
        goalsAgainst: row.goalsAgainst,
        xgFor: row.xgFor,
        xgAgainst: row.xgAgainst,
        homePlayed: aggregate.home.played,
        homePoints: aggregate.home.points,
        homeGoalsFor: aggregate.home.goalsFor,
        homeGoalsAgainst: aggregate.home.goalsAgainst,
        awayPlayed: aggregate.away.played,
        awayPoints: aggregate.away.points,
        awayGoalsFor: aggregate.away.goalsFor,
        awayGoalsAgainst: aggregate.away.goalsAgainst,
        points: row.points,
        position: row.position,
        form: formString(aggregate, 5),
        lastPlayedUtc: aggregate.lastPlayed,
      });
    }
  }

  await insertChunked(fixtures as never, fixtureRows);
  await insertChunked(teamSeasonStats as never, statRows);
  await insertChunked(predictions as never, predictionRows);
  await insertChunked(predictionOutcomes as never, outcomeRows);
  await insertChunked(oddsQuotes as never, oddsRows);
  await insertChunked(headToHead as never, dedupeById(h2hRows));

  const metaRow = {
    key: SEED_META_KEY,
    value: { dayKey, modelVersion: MODEL_VERSION, at: new Date().toISOString() },
    updatedAt: new Date(),
  };
  const weightsRow = {
    key: "model:weights",
    value: {
      formWeight: 0.085,
      positionWeight: 0.07,
      xgBlend: 0.4,
      venueBlend: 0.55,
      rho: -0.07,
      h2hMaxWeight: 0.12,
      version: MODEL_VERSION,
    },
    updatedAt: new Date(),
  };
  await db
    .insert(modelParams)
    .values(metaRow)
    .onConflictDoUpdate({ target: modelParams.key, set: { value: metaRow.value, updatedAt: new Date() } });
  await db
    .insert(modelParams)
    .values(weightsRow)
    .onConflictDoUpdate({ target: modelParams.key, set: { value: weightsRow.value, updatedAt: new Date() } });

  return {
    competitions: COMPETITIONS.length,
    teams: statRows.length,
    fixtures: fixtureRows.length,
    predictions: predictionRows.length,
    outcomes: outcomeRows.length,
    odds: oddsRows.length,
    dayKey,
    durationMs: Date.now() - started,
  };
}

function dedupeById(rows: Insertable[]): Insertable[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const id = String(row.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function toFixtureRow(fixture: SimFixture): Insertable {
  return {
    id: fixture.id,
    competitionCode: fixture.competitionCode,
    season: fixture.season,
    matchday: fixture.matchday,
    homeTeamId: fixture.homeTeamId,
    awayTeamId: fixture.awayTeamId,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    kickoffUtc: fixture.kickoffUtc,
    venue: fixture.venue,
    venueLocalKickoff: fixture.venueLocalKickoff,
    status: fixture.status,
    homeScore: fixture.homeScore,
    awayScore: fixture.awayScore,
    homeXg: fixture.homeXg,
    awayXg: fixture.awayXg,
    homeRestDays: fixture.homeRestDays,
    awayRestDays: fixture.awayRestDays,
    source: "kinsy-simulation",
    syncedAt: new Date(),
  };
}

const globalForSeed = globalThis as typeof globalThis & {
  __kinsySeededDay?: string;
  __kinsySeedPromise?: Promise<SeedSummary | null> | null;
};

/** Idempotent boot-time seeding. Safe to call from many request paths. */
export async function ensureSeeded(force = false): Promise<SeedSummary | null> {
  const dayKey = todayGhanaKey();
  if (!force && globalForSeed.__kinsySeededDay === dayKey) return null;

  if (globalForSeed.__kinsySeedPromise) return globalForSeed.__kinsySeedPromise;

  const task = (async () => {
    try {
      if (!force) {
        const existing = await db
          .select({ value: modelParams.value })
          .from(modelParams)
          .where(sql`${modelParams.key} = ${SEED_META_KEY}`)
          .limit(1);
        const meta = existing[0]?.value as { dayKey?: string } | null;
        if (meta?.dayKey === dayKey) {
          globalForSeed.__kinsySeededDay = dayKey;
          return null;
        }
      }
      const summary = await seedDatabase();
      globalForSeed.__kinsySeededDay = summary.dayKey;
      return summary;
    } catch (error) {
      console.error("[kinsy] seeding failed", error);
      return null;
    } finally {
      globalForSeed.__kinsySeedPromise = null;
    }
  })();

  globalForSeed.__kinsySeedPromise = task;
  return task;
}
