import { and, desc, eq, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  bookingLogs,
  fixtures,
  headToHead,
  oddsQuotes,
  predictionOutcomes,
  predictions,
  teamSeasonStats,
  teams,
} from "@/db/schema";

export type H2HRecent = {
  date: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
}[];
import { COMPETITION_BY_CODE, COMPETITION_ORDER } from "@/server/competitions";
import { ensureSeeded } from "@/server/db/seed";
import {
  addDaysToKey,
  formatGhana,
  formatVenue,
  ghanaDayBounds,
  ghanaDayKey,
  kickoffCountdown,
} from "@/server/lib/time";
import { bestOdds, getOddsForFixtures, valueEdge, type OddsEntry } from "@/server/odds/service";
import {
  MARKET_LABEL,
  SELECTION_LABEL,
  type Market,
  type MatchPrediction,
  type Selection,
} from "@/server/prediction/engine";

export interface PredictionSummary {
  market: Market;
  marketLabel: string;
  pick: Selection;
  pickLabel: string;
  probability: number;
  confidence: number;
  fairOdds: number;
  homeProb: number;
  drawProb: number;
  awayProb: number;
  alternatives: { selection: Selection; probability: number; fairOdds: number }[];
  topScores: { score: string; probability: number }[];
  lambdaHome: number;
  lambdaAway: number;
  modelVersion: string;
}

export interface FixtureCard {
  id: string;
  competitionCode: string;
  competitionName: string;
  country: string;
  flag: string;
  matchday: number | null;
  season: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  kickoffUtc: string;
  kickoffGhana: string;
  kickoffGhanaTime: string;
  kickoffDayKey: string;
  countdown: string;
  venue: string | null;
  venueLocal: string | null;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
  homeXg: number | null;
  awayXg: number | null;
  homeRestDays: number | null;
  awayRestDays: number | null;
  sportybetEventId: string | null;
  sportybetMarketId: string | null;
  sportybetOutcomeIds: Record<string, string> | null;
  predictions: PredictionSummary[];
  headline: PredictionSummary | null;
  odds: OddsEntry[];
  bestPrices: { selection: Selection; odds: number; bookmaker: string; kind: "live" | "model"; edge: number }[];
  oddsAreIndicative: boolean;
}

export interface FixtureGroup {
  competitionCode: string;
  competitionName: string;
  country: string;
  flag: string;
  fixtures: FixtureCard[];
}

export interface DayBoard {
  dayKey: string;
  requestedDayKey: string;
  autoAdvanced: boolean;
  label: string;
  generatedAtGhana: string;
  groups: FixtureGroup[];
  total: number;
}

function detailOf(raw: unknown): MatchPrediction | null {
  const detail = raw as MatchPrediction | null;
  return detail && detail.probabilities ? detail : null;
}

function toPredictionSummary(row: {
  market: string;
  pick: string;
  confidence: number;
  homeProb: number;
  drawProb: number;
  awayProb: number;
  detail: unknown;
  modelVersion: string;
}): PredictionSummary {
  const market = row.market as Market;
  const detail = detailOf(row.detail);
  const pick = row.pick as Selection;
  const probability = detail ? probabilityOf(detail, market, pick) : row.homeProb;
  return {
    market,
    marketLabel: MARKET_LABEL[market] ?? market,
    pick,
    pickLabel: SELECTION_LABEL[pick] ?? pick,
    probability,
    confidence: row.confidence,
    fairOdds: detail?.picks?.[market]?.fairOdds ?? Math.max(1.01, Math.round((1 / Math.max(probability, 0.001)) * 100) / 100),
    homeProb: row.homeProb,
    drawProb: row.drawProb,
    awayProb: row.awayProb,
    alternatives: detail?.picks?.[market]?.alternatives ?? [],
    topScores: detail?.topScores ?? [],
    lambdaHome: detail?.lambdaHome ?? 0,
    lambdaAway: detail?.lambdaAway ?? 0,
    modelVersion: row.modelVersion,
  };
}

function probabilityOf(detail: MatchPrediction, market: Market, selection: Selection): number {
  const alternative = detail.picks?.[market]?.alternatives?.find((entry) => entry.selection === selection);
  if (alternative) return alternative.probability;
  const p = detail.probabilities;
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
    default:
      return p.bttsNo;
  }
}

function buildCard(
  row: typeof fixtures.$inferSelect,
  predictionRows: {
    fixtureId: string;
    market: string;
    pick: string;
    confidence: number;
    homeProb: number;
    drawProb: number;
    awayProb: number;
    detail: unknown;
    modelVersion: string;
  }[],
  odds: OddsEntry[],
  now: Date,
): FixtureCard {
  const meta = COMPETITION_BY_CODE.get(row.competitionCode);
  const summaries = predictionRows.map(toPredictionSummary);
  const headline = summaries.find((summary) => summary.market === "1X2") ?? summaries[0] ?? null;
  const homeShort = row.homeTeam.split(" ").slice(-1)[0]?.slice(0, 3).toUpperCase() ?? "HOM";
  const awayShort = row.awayTeam.split(" ").slice(-1)[0]?.slice(0, 3).toUpperCase() ?? "AWA";

  const bestPrices: FixtureCard["bestPrices"] = (["1", "X", "2"] as Selection[]).map((selection) => {
    const best = bestOdds(odds, "1X2", selection);
    const probability = headline
      ? selection === "1"
        ? headline.homeProb
        : selection === "X"
          ? headline.drawProb
          : headline.awayProb
      : 0;
    return {
      selection,
      odds: best?.decimalOdds ?? 0,
      bookmaker: best?.bookmakerName ?? "—",
      kind: best?.kind ?? "model",
      edge: best ? valueEdge(probability, best.decimalOdds) : 0,
    };
  });

  return {
    id: row.id,
    competitionCode: row.competitionCode,
    competitionName: meta?.name ?? row.competitionCode,
    country: meta?.country ?? "",
    flag: meta?.flag ?? "",
    matchday: row.matchday,
    season: row.season,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    homeShort,
    awayShort,
    kickoffUtc: row.kickoffUtc.toISOString(),
    kickoffGhana: formatGhana(row.kickoffUtc, "EEE d MMM · HH:mm"),
    kickoffGhanaTime: formatGhana(row.kickoffUtc, "HH:mm"),
    kickoffDayKey: ghanaDayKey(row.kickoffUtc),
    countdown: kickoffCountdown(row.kickoffUtc, now),
    venue: row.venue,
    venueLocal: row.venueLocalKickoff
      ? `${row.venueLocalKickoff} local`
      : null,
    status: row.status,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    homeXg: row.homeXg,
    awayXg: row.awayXg,
    homeRestDays: row.homeRestDays,
    awayRestDays: row.awayRestDays,
    sportybetEventId: row.sportybetEventId,
    sportybetMarketId: row.sportybetMarketId,
    sportybetOutcomeIds: (row.sportybetOutcomeIds as Record<string, string> | null) ?? null,
    predictions: summaries,
    headline,
    odds,
    bestPrices,
    oddsAreIndicative: odds.every((entry) => entry.kind === "model"),
  };
}

export interface FixtureQuery {
  dayKey: string;
  league?: string;
  minConfidence?: number;
  includeFinished?: boolean;
  /** When the requested day is empty, roll forward to the next day with fixtures. */
  autoAdvance?: boolean;
}

type LoadedBoard = Omit<DayBoard, "requestedDayKey" | "autoAdvanced">;

async function loadDayBoard(query: FixtureQuery, now: Date): Promise<LoadedBoard> {
  const bounds = ghanaDayBounds(query.dayKey);

  // Only fixtures that are mapped to a SportyBet event can be booked, so everything
  // else (null or empty sportybetEventId) is excluded at the database level. Because
  // the filter lives here, auto-advance also skips days that only have unmapped matches.
  const conditions = [
    gte(fixtures.kickoffUtc, bounds.start),
    lt(fixtures.kickoffUtc, bounds.end),
    isNotNull(fixtures.sportybetEventId),
    ne(fixtures.sportybetEventId, ""),
  ];
  if (query.league && COMPETITION_BY_CODE.has(query.league)) conditions.push(eq(fixtures.competitionCode, query.league));
  if (!query.includeFinished) conditions.push(eq(fixtures.status, "SCHEDULED"));

  const rows = await db
    .select()
    .from(fixtures)
    .where(and(...conditions))
    .orderBy(fixtures.kickoffUtc);

  const ids = rows.map((row) => row.id);
  const predictionRows = ids.length
    ? await db
        .select({
          fixtureId: predictions.fixtureId,
          market: predictions.market,
          pick: predictions.pick,
          confidence: predictions.confidence,
          homeProb: predictions.homeProb,
          drawProb: predictions.drawProb,
          awayProb: predictions.awayProb,
          detail: predictions.detail,
          modelVersion: predictions.modelVersion,
        })
        .from(predictions)
        .where(inArray(predictions.fixtureId, ids))
    : [];

  const oddsMap = await getOddsForFixtures(ids);
  const byFixture = new Map<string, typeof predictionRows>();
  for (const row of predictionRows) {
    const list = byFixture.get(row.fixtureId) ?? [];
    list.push(row);
    byFixture.set(row.fixtureId, list);
  }

  const threshold = (query.minConfidence ?? 0) / 100;
  const cards = rows
    .map((row) => buildCard(row, byFixture.get(row.id) ?? [], oddsMap[row.id] ?? [], now))
    .filter((card) => !card.headline || card.headline.confidence >= threshold);

  const groups: FixtureGroup[] = [];
  for (const code of COMPETITION_ORDER) {
    const meta = COMPETITION_BY_CODE.get(code);
    if (!meta) continue;
    const groupFixtures = cards.filter((card) => card.competitionCode === code);
    if (groupFixtures.length === 0) continue;
    groups.push({
      competitionCode: code,
      competitionName: meta.name,
      country: meta.country,
      flag: meta.flag,
      fixtures: groupFixtures,
    });
  }

  return {
    dayKey: query.dayKey,
    label: query.dayKey,
    generatedAtGhana: formatGhana(now, "EEE d MMM yyyy · HH:mm"),
    groups,
    total: cards.length,
  };
}

/**
 * Fixture board for a Ghana-Time day. If nothing is scheduled on the requested
 * day (a quiet Monday, or late in the evening after the last kick-off) we roll
 * forward up to a week so the dashboard is never empty.
 */
export async function getDayBoard(query: FixtureQuery, now = new Date()): Promise<DayBoard> {
  await ensureSeeded();
  let board = await loadDayBoard(query, now);

  if (query.autoAdvance && board.total === 0 && !query.includeFinished) {
    for (let offset = 1; offset <= 7 && board.total === 0; offset += 1) {
      const nextKey = addDaysToKey(query.dayKey, offset);
      const candidate = await loadDayBoard({ ...query, dayKey: nextKey }, now);
      if (candidate.total > 0) {
        board = candidate;
        break;
      }
    }
  }

  return {
    ...board,
    requestedDayKey: query.dayKey,
    autoAdvanced: board.dayKey !== query.dayKey,
    label: board.dayKey,
  };
}

export interface FixtureDetail {
  card: FixtureCard;
  competitionName: string;
  standings: StandingRow[];
  h2h: {
    meetings: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    homeGoals: number;
    awayGoals: number;
    recent: { date: string; home: string; away: string; homeScore: number; awayScore: number }[];
  } | null;
  home: StandingRow | null;
  away: StandingRow | null;
  venueTimezone: string;
}

export interface StandingRow {
  teamId: string;
  name: string;
  short: string;
  position: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  xgFor: number;
  xgAgainst: number;
  form: string;
  homePoints: number;
  awayPoints: number;
}

function toStanding(row: typeof teamSeasonStats.$inferSelect, name: string, short: string): StandingRow {
  return {
    teamId: row.teamId,
    name,
    short,
    position: row.position,
    played: row.played,
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    goalDifference: row.goalsFor - row.goalsAgainst,
    points: row.points,
    xgFor: Math.round(row.xgFor * 10) / 10,
    xgAgainst: Math.round(row.xgAgainst * 10) / 10,
    form: row.form,
    homePoints: row.homePoints,
    awayPoints: row.awayPoints,
  };
}

export async function getFixtureDetail(id: string, now = new Date()): Promise<FixtureDetail | null> {
  await ensureSeeded();
  const rows = await db.select().from(fixtures).where(eq(fixtures.id, id)).limit(1);
  const row = rows[0];
  if (!row) return null;

  const predictionRows = await db
    .select({
      fixtureId: predictions.fixtureId,
      market: predictions.market,
      pick: predictions.pick,
      confidence: predictions.confidence,
      homeProb: predictions.homeProb,
      drawProb: predictions.drawProb,
      awayProb: predictions.awayProb,
      detail: predictions.detail,
      modelVersion: predictions.modelVersion,
    })
    .from(predictions)
    .where(eq(predictions.fixtureId, id));

  const oddsMap = await getOddsForFixtures([id]);
  const card = buildCard(row, predictionRows, oddsMap[id] ?? [], now);

  const [statRows, h2hRows] = await Promise.all([
    db
      .select()
      .from(teamSeasonStats)
      .where(eq(teamSeasonStats.competitionCode, row.competitionCode))
      .orderBy(teamSeasonStats.position),
    db
      .select()
      .from(headToHead)
      .where(and(eq(headToHead.homeTeamId, row.homeTeamId), eq(headToHead.awayTeamId, row.awayTeamId)))
      .limit(1),
  ]);

  const teamRows = await db.select().from(teams).where(eq(teams.competitionCode, row.competitionCode));
  const teamMeta = new Map(teamRows.map((team) => [team.id, team]));
  const standings = statRows.map((stat) => {
    const meta = teamMeta.get(stat.teamId);
    return toStanding(stat, meta?.name ?? stat.teamId, meta?.short ?? stat.teamId.slice(-3).toUpperCase());
  });

  const meta = COMPETITION_BY_CODE.get(row.competitionCode);
  return {
    card,
    competitionName: meta?.name ?? row.competitionCode,
    standings,
    h2h: h2hRows[0]
      ? {
          meetings: h2hRows[0].meetings,
          homeWins: h2hRows[0].homeWins,
          draws: h2hRows[0].draws,
          awayWins: h2hRows[0].awayWins,
          homeGoals: h2hRows[0].homeGoals,
          awayGoals: h2hRows[0].awayGoals,
          recent: (h2hRows[0].recent as H2HRecent) ?? [],
        }
      : null,
    home: standings.find((entry) => entry.teamId === row.homeTeamId) ?? null,
    away: standings.find((entry) => entry.teamId === row.awayTeamId) ?? null,
    venueTimezone: meta?.timezone ?? "Europe/London",
  };
}

export interface AccuracyBucket {
  key: string;
  label: string;
  total: number;
  wins: number;
  hitRate: number;
  avgOdds: number;
  roi: number;
}

export interface AccuracyReport {
  days: number;
  overall: AccuracyBucket;
  byMarket: AccuracyBucket[];
  byCompetition: AccuracyBucket[];
  byConfidence: AccuracyBucket[];
  trend: { dayKey: string; total: number; wins: number; hitRate: number }[];
  recent: {
    fixtureId: string;
    competitionCode: string;
    homeTeam: string;
    awayTeam: string;
    score: string;
    market: Market;
    pick: Selection;
    pickLabel: string;
    confidence: number;
    result: string;
    settledGhana: string;
  }[];
  generatedAtGhana: string;
}

function bucket(key: string, label: string, total: number, wins: number, stakeReturn: number, oddsSum: number): AccuracyBucket {
  const hitRate = total > 0 ? wins / total : 0;
  return {
    key,
    label,
    total,
    wins,
    hitRate: Math.round(hitRate * 1000) / 10,
    avgOdds: total > 0 ? Math.round((oddsSum / total) * 100) / 100 : 0,
    roi: total > 0 ? Math.round(((stakeReturn - total) / total) * 1000) / 10 : 0,
  };
}

export async function getAccuracy(days = 30, now = new Date()): Promise<AccuracyReport> {
  await ensureSeeded();
  const since = new Date(now.getTime() - days * 86_400_000);

  const rows = await db
    .select({
      market: predictionOutcomes.market,
      pick: predictionOutcomes.pick,
      confidence: predictionOutcomes.confidence,
      odds: predictionOutcomes.odds,
      result: predictionOutcomes.result,
      settledAt: predictionOutcomes.settledAt,
      fixtureId: predictionOutcomes.fixtureId,
      competitionCode: fixtures.competitionCode,
      homeTeam: fixtures.homeTeam,
      awayTeam: fixtures.awayTeam,
      homeScore: fixtures.homeScore,
      awayScore: fixtures.awayScore,
    })
    .from(predictionOutcomes)
    .innerJoin(fixtures, eq(fixtures.id, predictionOutcomes.fixtureId))
    .where(gte(predictionOutcomes.settledAt, since));

  const totals = { total: 0, wins: 0, stakeReturn: 0, oddsSum: 0 };
  const markets = new Map<string, typeof totals>();
  const comps = new Map<string, typeof totals>();
  const confidenceBands = new Map<string, typeof totals>();
  const trend = new Map<string, { total: number; wins: number }>();

  for (const row of rows) {
    const odds = row.odds ?? 1;
    const win = row.result === "win";
    totals.total += 1;
    totals.oddsSum += odds;
    if (win) {
      totals.wins += 1;
      totals.stakeReturn += odds;
    }

    const addTo = (map: Map<string, typeof totals>, key: string) => {
      const entry = map.get(key) ?? { total: 0, wins: 0, stakeReturn: 0, oddsSum: 0 };
      entry.total += 1;
      entry.oddsSum += odds;
      if (win) {
        entry.wins += 1;
        entry.stakeReturn += odds;
      }
      map.set(key, entry);
    };

    addTo(markets, row.market);
    addTo(comps, row.competitionCode);
    const band =
      row.confidence >= 0.6 ? "60+" : row.confidence >= 0.5 ? "50-60" : row.confidence >= 0.4 ? "40-50" : "<40";
    addTo(confidenceBands, band);

    const dayKey = ghanaDayKey(row.settledAt);
    const trendEntry = trend.get(dayKey) ?? { total: 0, wins: 0 };
    trendEntry.total += 1;
    if (win) trendEntry.wins += 1;
    trend.set(dayKey, trendEntry);
  }

  const recent = rows
    .slice()
    .sort((a, b) => b.settledAt.getTime() - a.settledAt.getTime())
    .slice(0, 18)
    .map((row) => ({
      fixtureId: row.fixtureId,
      competitionCode: row.competitionCode,
      homeTeam: row.homeTeam,
      awayTeam: row.awayTeam,
      score: `${row.homeScore ?? 0}-${row.awayScore ?? 0}`,
      market: row.market as Market,
      pick: row.pick as Selection,
      pickLabel: `${SELECTION_LABEL[row.pick as Selection] ?? row.pick}`,
      confidence: Math.round(row.confidence * 1000) / 10,
      result: row.result,
      settledGhana: formatGhana(row.settledAt, "d MMM"),
    }));

  return {
    days,
    overall: bucket("overall", `Last ${days} days`, totals.total, totals.wins, totals.stakeReturn, totals.oddsSum),
    byMarket: [...markets.entries()].map(([key, value]) =>
      bucket(key, MARKET_LABEL[key as Market] ?? key, value.total, value.wins, value.stakeReturn, value.oddsSum),
    ),
    byCompetition: [...comps.entries()]
      .map(([key, value]) =>
        bucket(key, COMPETITION_BY_CODE.get(key)?.name ?? key, value.total, value.wins, value.stakeReturn, value.oddsSum),
      )
      .sort((a, b) => b.total - a.total),
    byConfidence: ["60+", "50-60", "40-50", "<40"]
      .filter((band) => confidenceBands.has(band))
      .map((band) => {
        const value = confidenceBands.get(band)!;
        return bucket(band, `${band}% confidence`, value.total, value.wins, value.stakeReturn, value.oddsSum);
      }),
    trend: [...trend.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([dayKey, value]) => ({
        dayKey,
        total: value.total,
        wins: value.wins,
        hitRate: Math.round((value.wins / Math.max(value.total, 1)) * 1000) / 10,
      })),
    recent,
    generatedAtGhana: formatGhana(now, "EEE d MMM yyyy · HH:mm"),
  };
}

export async function getRecentBookingCodes(limit = 12) {
  const rows = await db
    .select()
    .from(bookingLogs)
    .orderBy(desc(bookingLogs.createdAt))
    .limit(limit);
  return rows;
}

export async function countRows() {
  const [fixtureCount, predictionCount, oddsCount, outcomeCount] = await Promise.all([
    db.select({ value: sql<number>`count(*)::int` }).from(fixtures),
    db.select({ value: sql<number>`count(*)::int` }).from(predictions),
    db.select({ value: sql<number>`count(*)::int` }).from(oddsQuotes),
    db.select({ value: sql<number>`count(*)::int` }).from(predictionOutcomes),
  ]);
  return {
    fixtures: fixtureCount[0]?.value ?? 0,
    predictions: predictionCount[0]?.value ?? 0,
    odds: oddsCount[0]?.value ?? 0,
    outcomes: outcomeCount[0]?.value ?? 0,
  };
}

export { formatVenue, ghanaDayKey };
