import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  competitions,
  fixtures,
  headToHead,
  teamSeasonStats,
  teams,
  type Fixture,
} from "@/db/schema";
import { COMPETITION_BY_CODE } from "@/server/competitions";
import { restDaysBetween } from "@/server/lib/time";
import {
  MARKETS,
  bookOdds,
  predictMatch,
  round2,
  settleCheck,
  type Market,
  type MatchInput,
  type MatchPrediction,
  type Selection,
} from "@/server/prediction/engine";
import { buildSideInput, createAggregate, type TeamAggregate } from "@/server/prediction/input";
import type { SimFixture, SimSeason } from "@/server/season/simulate";

/** Bookmakers shown to Ghanaian bettors, with their typical overround. */
export const BOOKMAKERS = [
  { code: "sportybet_gh", name: "SportyBet GH", region: "gh", overround: 1.055, booking: "sportybet" },
  { code: "onexbet_gh", name: "1xBet GH", region: "gh", overround: 1.045, booking: "onexbet_gh" },
  { code: "betway_gh", name: "Betway GH", region: "gh", overround: 1.075, booking: "betway_gh" },
  { code: "kinsy_fair", name: "KINSY fair", region: "gh", overround: 1, booking: null },
] as const;

export type BookmakerCode = (typeof BOOKMAKERS)[number]["code"];

export const MARKET_SELECTIONS: Record<Market, Selection[]> = {
  "1X2": ["1", "X", "2"],
  OU25: ["OVER", "UNDER"],
  BTTS: ["YES", "NO"],
};

export function probabilityFor(prediction: MatchPrediction, market: Market, selection: Selection): number {
  const p = prediction.probabilities;
  switch (selection) {
    case "1":
      return p.home;
    case "X":
      return p.draw;
    case "2":
      return p.away;
    case "OVER":
      return p.over25;
    case "UNDER":
      return p.under25;
    case "YES":
      return p.bttsYes;
    case "NO":
      return p.bttsNo;
    default:
      return 0;
  }
}

/** Model probabilities → normalised "fair" prices, then per-book margin. */
export function deriveOddsQuotes(
  fixtureId: string,
  prediction: MatchPrediction,
  opts: { live?: boolean; jitter?: (seed: string) => number } = {},
) {
  const rows: {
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
  const fetchedAt = new Date();

  for (const bookmaker of BOOKMAKERS) {
    for (const market of MARKETS) {
      for (const selection of MARKET_SELECTIONS[market]) {
        const probability = probabilityFor(prediction, market, selection);
        const jitter = opts.jitter ? 1 + (opts.jitter(`${fixtureId}:${bookmaker.code}:${market}:${selection}`) - 0.5) * 0.03 : 1;
        const odds = bookOdds(probability, bookmaker.overround * jitter);
        rows.push({
          id: `${fixtureId}:${bookmaker.code}:${market}:${selection}`,
          fixtureId,
          bookmaker: bookmaker.code,
          market,
          selection,
          decimalOdds: odds,
          impliedProb: round2(Math.min(0.99, 1 / odds)),
          kind: opts.live ? "live" : "model",
          fetchedAt,
        });
      }
    }
  }
  return rows;
}

/** Build the engine input for a fixture produced by the season simulator. */
export function matchInputFromSim(fixture: SimFixture, season: SimSeason): MatchInput {
  const competition = season.competition;
  const leagueAvg = season.leagueAvgGoalsPerTeam || (competition.avgHomeGoals + competition.avgAwayGoals) / 2;
  const leagueSize = competition.teams.length;
  const positionOf = new Map(season.standings.map((row) => [row.teamId, row.position]));

  const side = (teamId: string, atHome: boolean) => {
    const team = competition.teams.find((entry) => entry.id === teamId)!;
    const aggregate: TeamAggregate = season.aggregates[teamId] ?? createAggregate();
    return buildSideInput(
      {
        attack: team.attack,
        defense: team.defense,
        xgAttack: team.attack * 0.98,
        xgDefense: team.defense * 1.02,
      },
      aggregate,
      {
        leagueSize,
        leagueAvgGoalsPerTeam: leagueAvg,
        restDays: atHome ? fixture.homeRestDays : fixture.awayRestDays,
        position: positionOf.get(teamId) ?? Math.ceil(leagueSize / 2),
      },
      atHome,
    );
  };

  return {
    home: side(fixture.homeTeamId, true),
    away: side(fixture.awayTeamId, false),
    avgHomeGoals: competition.avgHomeGoals,
    avgAwayGoals: competition.avgAwayGoals,
    homeAdvantage: competition.homeAdvantage,
    h2h: {
      meetings: fixture.h2h.meetings,
      homeWins: fixture.h2h.homeWins,
      draws: fixture.h2h.draws,
      awayWins: fixture.h2h.awayWins,
    },
  };
}

export function predictSimFixture(fixture: SimFixture, season: SimSeason): MatchPrediction {
  return predictMatch(matchInputFromSim(fixture, season));
}

/** Rebuild the engine input for a persisted fixture (used by POST /api/predict). */
export async function matchInputFromDb(fixture: Fixture): Promise<MatchInput | null> {
  const competitionRow = await db
    .select()
    .from(competitions)
    .where(eq(competitions.code, fixture.competitionCode))
    .limit(1);
  const competition = competitionRow[0];
  if (!competition) return null;

  const [homeStats, awayStats] = await Promise.all([
    db
      .select()
      .from(teamSeasonStats)
      .where(and(eq(teamSeasonStats.teamId, fixture.homeTeamId), eq(teamSeasonStats.competitionCode, competition.code)))
      .limit(1),
    db
      .select()
      .from(teamSeasonStats)
      .where(and(eq(teamSeasonStats.teamId, fixture.awayTeamId), eq(teamSeasonStats.competitionCode, competition.code)))
      .limit(1),
  ]);

  const teamRows = await db
    .select()
    .from(teams)
    .where(eq(teams.competitionCode, competition.code));
  const leagueSize = Math.max(teamRows.length, 2);
  const leagueAvg = (competition.avgHomeGoals + competition.avgAwayGoals) / 2;
  const teamById = new Map(teamRows.map((team) => [team.id, team]));

  const h2hRow = await db
    .select()
    .from(headToHead)
    .where(and(eq(headToHead.homeTeamId, fixture.homeTeamId), eq(headToHead.awayTeamId, fixture.awayTeamId)))
    .limit(1);

  const side = (teamId: string, atHome: boolean, restDays: number) => {
    const team = teamById.get(teamId);
    const stats = atHome ? homeStats[0] : awayStats[0];
    const prior = {
      attack: team?.attack ?? 1,
      defense: team?.defense ?? 1,
      xgAttack: team?.xgAttack ?? team?.attack ?? 1,
      xgDefense: team?.xgDefense ?? team?.defense ?? 1,
    };
    const aggregate = stats ? statsToAggregate(stats) : createAggregate();
    return buildSideInput(prior, aggregate, {
      leagueSize,
      leagueAvgGoalsPerTeam: leagueAvg,
      restDays,
      position: stats?.position ?? Math.ceil(leagueSize / 2),
    }, atHome);
  };

  const homeRest = restDaysBetween(homeStats[0]?.lastPlayedUtc ?? null, fixture.kickoffUtc);
  const awayRest = restDaysBetween(awayStats[0]?.lastPlayedUtc ?? null, fixture.kickoffUtc);

  return {
    home: side(fixture.homeTeamId, true, fixture.homeRestDays ?? homeRest),
    away: side(fixture.awayTeamId, false, fixture.awayRestDays ?? awayRest),
    avgHomeGoals: competition.avgHomeGoals,
    avgAwayGoals: competition.avgAwayGoals,
    homeAdvantage: competition.homeAdvantage,
    h2h: h2hRow[0]
      ? {
          meetings: h2hRow[0].meetings,
          homeWins: h2hRow[0].homeWins,
          draws: h2hRow[0].draws,
          awayWins: h2hRow[0].awayWins,
        }
      : undefined,
  };
}

function statsToAggregate(stats: {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
  points: number;
  homePlayed: number;
  homePoints: number;
  homeGoalsFor: number;
  homeGoalsAgainst: number;
  awayPlayed: number;
  awayPoints: number;
  awayGoalsFor: number;
  awayGoalsAgainst: number;
  form: string;
  lastPlayedUtc: Date | null;
}): TeamAggregate {
  const aggregate = createAggregate();
  aggregate.played = stats.played;
  aggregate.wins = stats.wins;
  aggregate.draws = stats.draws;
  aggregate.losses = stats.losses;
  aggregate.goalsFor = stats.goalsFor;
  aggregate.goalsAgainst = stats.goalsAgainst;
  aggregate.xgFor = stats.xgFor;
  aggregate.xgAgainst = stats.xgAgainst;
  aggregate.points = stats.points;
  aggregate.home = {
    played: stats.homePlayed,
    points: stats.homePoints,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: stats.homeGoalsFor,
    goalsAgainst: stats.homeGoalsAgainst,
    xgFor: 0,
    xgAgainst: 0,
  };
  aggregate.away = {
    played: stats.awayPlayed,
    points: stats.awayPoints,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: stats.awayGoalsFor,
    goalsAgainst: stats.awayGoalsAgainst,
    xgFor: 0,
    xgAgainst: 0,
  };
  aggregate.form = stats.form
    .split("")
    .map((letter) => (letter === "W" ? 3 : letter === "D" ? 1 : 0))
    .reverse();
  aggregate.lastPlayed = stats.lastPlayedUtc;
  return aggregate;
}

/** Delegates to the pure engine helper so settlement logic is tested once. */
export function settle(market: Market, pick: Selection, homeScore: number, awayScore: number): "win" | "loss" {
  return settleCheck(market, pick, homeScore, awayScore);
}

export function competitionMeta(code: string) {
  return COMPETITION_BY_CODE.get(code);
}

export { fixtures };
