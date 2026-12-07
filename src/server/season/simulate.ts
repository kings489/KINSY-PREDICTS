import { formatInTimeZone } from "date-fns-tz";

import type { CompetitionSeed, TeamSeed } from "@/server/competitions";
import { seededRandom, shuffled } from "@/server/lib/rng";
import { addDaysToKey, ghanaDayKey, todayGhanaKey } from "@/server/lib/time";
import { computeExpectedGoals, sampleScore } from "@/server/prediction/engine";
import {
  buildSideInput,
  createAggregate,
  formString,
  recordResult,
  type TeamAggregate,
} from "@/server/prediction/input";

/**
 * Synthetic season generator.
 *
 * KINSY needs verifiable history to publish an honest accuracy tracker and
 * realistic form/xG/H2H inputs. We simulate each competition's season with the
 * very same expected-goals core used for live predictions, using a seeded PRNG
 * so a given day always produces the same season (idempotent seeding).
 *
 * When football-data.org / SportyBet credentials are present, the ingestion
 * layer overwrites these rows with real fixtures (source column tracks which).
 */

export interface H2HSummary {
  meetings: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeGoals: number;
  awayGoals: number;
  recent: { date: string; home: string; away: string; homeScore: number; awayScore: number }[];
}

export interface SimFixture {
  id: string;
  competitionCode: string;
  season: string;
  matchday: number;
  homeTeamId: string;
  awayTeamId: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  kickoffUtc: Date;
  venue: string;
  venueTimezone: string;
  venueLocalKickoff: string;
  status: "SCHEDULED" | "FINISHED";
  homeScore: number | null;
  awayScore: number | null;
  homeXg: number | null;
  awayXg: number | null;
  homeRestDays: number;
  awayRestDays: number;
  h2h: H2HSummary;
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
}

export interface SimSeason {
  competition: CompetitionSeed;
  fixtures: SimFixture[];
  standings: StandingRow[];
  aggregates: Record<string, TeamAggregate>;
  /** Observed goals per team per match — the reference for strength ratios. */
  leagueAvgGoalsPerTeam: number;
}

export const PERSIST_WINDOW = { pastDays: 92, futureDays: 21 };

function seasonLabel(now: Date): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return month >= 7 ? `${year}/${String(year + 1).slice(2)}` : `${year - 1}/${String(year).slice(2)}`;
}

/** Circle-method double round robin for domestic leagues. */
function domesticRounds(teamIds: string[]): [string, string][][] {
  const ids = [...teamIds];
  if (ids.length % 2 === 1) ids.push("__BYE__");
  const half = ids.length / 2;
  const rounds: [string, string][][] = [];
  let rotation = ids.slice();
  for (let round = 0; round < ids.length - 1; round += 1) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < half; i += 1) {
      const home = rotation[i];
      const away = rotation[ids.length - 1 - i];
      if (home !== "__BYE__" && away !== "__BYE__") {
        pairs.push(round % 2 === 0 ? [home, away] : [away, home]);
      }
    }
    rounds.push(pairs);
    rotation = [rotation[0], rotation[ids.length - 1], ...rotation.slice(1, ids.length - 1)];
  }
  const secondHalf = rounds.map((pairs) => pairs.map(([h, a]) => [a, h] as [string, string]));
  return [...rounds, ...secondHalf];
}

/** Swiss-style league phase: each side meets a different opponent every round. */
function uefaRounds(teamIds: string[], matchdays: number, random: () => number): [string, string][][] {
  const seen = new Set<string>();
  const rounds: [string, string][][] = [];
  for (let round = 0; round < matchdays; round += 1) {
    let pairs: [string, string][] = [];
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const order = shuffled(teamIds, random);
      const candidate: [string, string][] = [];
      let clean = true;
      for (let i = 0; i + 1 < order.length; i += 2) {
        const a = order[i];
        const b = order[i + 1];
        const key = [a, b].sort().join("|");
        if (seen.has(key)) {
          clean = false;
          break;
        }
        candidate.push((i / 2 + round) % 2 === 0 ? [a, b] : [b, a]);
      }
      if (clean && candidate.length > 0) {
        pairs = candidate;
        break;
      }
      if (attempt === 59 && candidate.length > 0) pairs = candidate;
    }
    pairs.forEach(([home, away]) => seen.add([home, away].sort().join("|")));
    rounds.push(pairs);
  }
  return rounds;
}

interface KickoffSlot {
  hour: number;
  minute: number;
}

function slotsForOffset(competition: CompetitionSeed, dayOffset: number): KickoffSlot[] {
  if (competition.kind === "uefa") {
    return dayOffset === 0
      ? [
          { hour: 17, minute: 45 },
          { hour: 20, minute: 0 },
        ]
      : [
          { hour: 20, minute: 0 },
          { hour: 17, minute: 45 },
        ];
  }
  if (competition.code === "SL") {
    // Türkiye plays late in UTC+3 — earlier in Ghana Time.
    return [
      { hour: 13, minute: 30 },
      { hour: 16, minute: 0 },
      { hour: 18, minute: 45 },
    ];
  }
  if (dayOffset === 0) {
    return [
      { hour: 12, minute: 30 },
      { hour: 15, minute: 0 },
      { hour: 17, minute: 30 },
    ];
  }
  if (dayOffset === 1) {
    // "Today" inside the anchored round — keep kick-offs late so the board
    // always has upcoming matches regardless of the current Ghana hour.
    return [
      { hour: 16, minute: 0 },
      { hour: 18, minute: 30 },
      { hour: 20, minute: 0 },
    ];
  }
  return [
    { hour: 17, minute: 45 },
    { hour: 19, minute: 0 },
    { hour: 20, minute: 0 },
  ];
}

function kickoffFor(dayKey: string, slot: KickoffSlot): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, slot.hour, slot.minute, 0, 0));
}

export function simulateSeason(competition: CompetitionSeed, now = new Date()): SimSeason {
  const random = seededRandom(`kinsy-${competition.code}-${todayGhanaKey(now)}`);
  const teamsById = new Map<string, TeamSeed>(competition.teams.map((team) => [team.id, team]));
  const aggregates = new Map<string, TeamAggregate>(
    competition.teams.map((team) => [team.id, createAggregate()]),
  );
  const history = new Map<string, H2HSummary["recent"]>();

  const teamIds = competition.teams.map((team) => team.id);
  const rounds =
    competition.kind === "uefa"
      ? uefaRounds(teamIds, competition.matchdays, random)
      : domesticRounds(teamIds);

  const totalMatchdays = rounds.length;
  // UEFA league phases are anchored earlier so two rounds stay upcoming.
  const playedShare = competition.kind === "uefa" ? 0.7 : 0.82;
  const anchorRound = Math.max(
    1,
    Math.min(totalMatchdays - 1, Math.round(totalMatchdays * playedShare)),
  );
  const todayKey = todayGhanaKey(now);
  const season = seasonLabel(now);

  const defaultAvg = (competition.avgHomeGoals + competition.avgAwayGoals) / 2;
  let seasonGoals = 0;
  let seasonMatches = 0;
  let leagueAvgGoalsPerTeam = defaultAvg;
  const windowStart = addDaysToKey(todayKey, -PERSIST_WINDOW.pastDays);
  const windowEnd = addDaysToKey(todayKey, PERSIST_WINDOW.futureDays);

  const fixtures: SimFixture[] = [];
  const standingsSnapshot = new Map<string, StandingRow>();

  rounds.forEach((pairs, roundIndex) => {
    // The first unplayed round starts yesterday and is spread over several
    // days, so *today* always carries upcoming fixtures in every competition.
    const roundStartKey = addDaysToKey(
      todayKey,
      Math.round((roundIndex - anchorRound) * competition.cadence) - 1,
    );
    const spread = competition.kind === "uefa" ? 4 : 3;
    // Re-centre strength ratios on *observed* scoring so the simulation cannot
    // drift: observed attack/defense always average 1.0 across the league.
    if (seasonMatches >= 10) leagueAvgGoalsPerTeam = seasonGoals / (2 * seasonMatches);
    const positions = computePositions(aggregates, competition.teams);
    const midTable = Math.ceil(competition.teams.length / 2);

    pairs.forEach(([homeId, awayId], pairIndex) => {
      const home = teamsById.get(homeId);
      const away = teamsById.get(awayId);
      const homeAgg = aggregates.get(homeId);
      const awayAgg = aggregates.get(awayId);
      if (!home || !away || !homeAgg || !awayAgg) return;

      const dayOffset = Math.floor((pairIndex * spread) / Math.max(pairs.length, 1));
      const dayKey = addDaysToKey(roundStartKey, dayOffset);
      if (dayKey < windowStart || dayKey > windowEnd) return;
      const slots = slotsForOffset(competition, dayOffset);
      const slot = slots[pairIndex % slots.length];
      const kickoffUtc = kickoffFor(dayKey, slot);

      const homeRest = restDays(homeAgg.lastPlayed, kickoffUtc);
      const awayRest = restDays(awayAgg.lastPlayed, kickoffUtc);

      const homeInput = buildSideInput(
        { attack: home.attack, defense: home.defense, xgAttack: home.attack * 0.98, xgDefense: home.defense * 1.02 },
        homeAgg,
        {
          leagueSize: competition.teams.length,
          leagueAvgGoalsPerTeam,
          restDays: homeRest,
          position: positions.get(homeId) ?? Math.ceil(competition.teams.length / 2),
        },
        true,
      );
      const awayInput = buildSideInput(
        { attack: away.attack, defense: away.defense, xgAttack: away.attack * 0.98, xgDefense: away.defense * 1.02 },
        awayAgg,
        {
          leagueSize: competition.teams.length,
          leagueAvgGoalsPerTeam,
          restDays: awayRest,
          position: positions.get(awayId) ?? Math.ceil(competition.teams.length / 2),
        },
        false,
      );

      const { lambdaHome, lambdaAway } = computeExpectedGoals({
        home: homeInput,
        away: awayInput,
        avgHomeGoals: competition.avgHomeGoals,
        avgAwayGoals: competition.avgAwayGoals,
        homeAdvantage: competition.homeAdvantage,
      });

      const pairKey = [homeId, awayId].sort().join("|");
      const h2h = summariseH2H(history.get(pairKey) ?? [], homeId, awayId, home.short, away.short);

      const played = kickoffUtc.getTime() < now.getTime();
      let homeScore: number | null = null;
      let awayScore: number | null = null;
      let homeXg: number | null = null;
      let awayXg: number | null = null;

      if (played) {
        const sampled = sampleScore(lambdaHome, lambdaAway, random);
        seasonGoals += sampled.home + sampled.away;
        seasonMatches += 1;
        homeScore = sampled.home;
        awayScore = sampled.away;
        homeXg = Math.round(sampled.homeXg * 100) / 100;
        awayXg = Math.round(sampled.awayXg * 100) / 100;

        recordResult(homeAgg, {
          atHome: true,
          goalsFor: homeScore,
          goalsAgainst: awayScore,
          xgFor: homeXg,
          xgAgainst: awayXg,
          date: kickoffUtc,
        });
        recordResult(awayAgg, {
          atHome: false,
          goalsFor: awayScore,
          goalsAgainst: homeScore,
          xgFor: awayXg,
          xgAgainst: homeXg,
          date: kickoffUtc,
        });

        const list = history.get(pairKey) ?? [];
        list.push({
          date: ghanaDayKey(kickoffUtc),
          home: home.short,
          away: away.short,
          homeScore,
          awayScore,
        });
        if (list.length > 8) list.shift();
        history.set(pairKey, list);
      }

      fixtures.push({
        id: `${homeId}-vs-${awayId}-${dayKey}`,
        competitionCode: competition.code,
        season,
        matchday: roundIndex + 1,
        homeTeamId: homeId,
        awayTeamId: awayId,
        homeTeam: home.name,
        awayTeam: away.name,
        homeShort: home.short,
        awayShort: away.short,
        kickoffUtc,
        venue: home.venue,
        venueTimezone: home.venueTimezone,
        venueLocalKickoff: formatInTimeZone(kickoffUtc, home.venueTimezone, "EEE d MMM · HH:mm"),
        status: played ? "FINISHED" : "SCHEDULED",
        homeScore,
        awayScore,
        homeXg,
        awayXg,
        homeRestDays: homeRest,
        awayRestDays: awayRest,
        h2h,
      });
    });

    if (roundIndex === anchorRound - 1) {
      standingsSnapshot.clear();
      computePositions(aggregates, competition.teams).forEach((position, teamId) => {
        const team = teamsById.get(teamId);
        const agg = aggregates.get(teamId);
        if (!team || !agg) return;
        standingsSnapshot.set(teamId, {
          teamId,
          name: team.name,
          short: team.short,
          position,
          played: agg.played,
          wins: agg.wins,
          draws: agg.draws,
          losses: agg.losses,
          goalsFor: agg.goalsFor,
          goalsAgainst: agg.goalsAgainst,
          goalDifference: agg.goalsFor - agg.goalsAgainst,
          points: agg.points,
          xgFor: Math.round(agg.xgFor * 10) / 10,
          xgAgainst: Math.round(agg.xgAgainst * 10) / 10,
          form: formString(agg),
        });
      });
    }
  });

  // Final standings (after every played match) if the snapshot never fired.
  const standings = standingsSnapshot.size > 0 ? [...standingsSnapshot.values()] : [];
  if (standings.length === 0) {
    computePositions(aggregates, competition.teams).forEach((position, teamId) => {
      const team = teamsById.get(teamId);
      const agg = aggregates.get(teamId);
      if (!team || !agg) return;
      standings.push({
        teamId,
        name: team.name,
        short: team.short,
        position,
        played: agg.played,
        wins: agg.wins,
        draws: agg.draws,
        losses: agg.losses,
        goalsFor: agg.goalsFor,
        goalsAgainst: agg.goalsAgainst,
        goalDifference: agg.goalsFor - agg.goalsAgainst,
        points: agg.points,
        xgFor: Math.round(agg.xgFor * 10) / 10,
        xgAgainst: Math.round(agg.xgAgainst * 10) / 10,
        form: formString(agg),
      });
    });
  }
  standings.sort((a, b) => a.position - b.position);

  return {
    competition,
    fixtures,
    standings,
    aggregates: Object.fromEntries(aggregates),
    leagueAvgGoalsPerTeam,
  };
}

function restDays(last: Date | null, kickoff: Date): number {
  if (!last) return 7;
  const diff = kickoff.getTime() - last.getTime();
  if (diff <= 0) return 7;
  return Math.max(1, Math.round(diff / 86_400_000));
}

function computePositions(
  aggregates: Map<string, TeamAggregate>,
  teams: TeamSeed[],
): Map<string, number> {
  const rows = teams
    .map((team) => {
      const agg = aggregates.get(team.id) ?? createAggregate();
      return {
        id: team.id,
        points: agg.points,
        gd: agg.goalsFor - agg.goalsAgainst,
        gf: agg.goalsFor,
      };
    })
    .sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf);
  return new Map(rows.map((row, index) => [row.id, index + 1]));
}

function summariseH2H(
  recent: H2HSummary["recent"],
  homeId: string,
  awayId: string,
  homeShort: string,
  awayShort: string,
): H2HSummary {
  const summary: H2HSummary = {
    meetings: recent.length,
    homeWins: 0,
    draws: 0,
    awayWins: 0,
    homeGoals: 0,
    awayGoals: 0,
    recent: [...recent].reverse().slice(0, 5),
  };
  // `recent` stores short codes; we need team-agnostic resolution, so the
  // simulator passes short names and we compare against them.
  recent.forEach((meeting) => {
    const homeScored = meeting.home === homeShort ? meeting.homeScore : meeting.awayScore;
    const awayScored = meeting.away === awayShort ? meeting.awayScore : meeting.homeScore;
    summary.homeGoals += homeScored;
    summary.awayGoals += awayScored;
    if (homeScored > awayScored) summary.homeWins += 1;
    else if (homeScored === awayScored) summary.draws += 1;
    else summary.awayWins += 1;
  });
  void homeId;
  void awayId;
  return summary;
}
