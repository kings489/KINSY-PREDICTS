import type { TeamInput } from "./engine";
import { clamp } from "./engine";

/**
 * Converts raw season aggregates into the `TeamInput` the engine consumes.
 * Priors (scout ratings) are shrunk toward observed output with a Bayesian
 * weight so a handful of noisy matches cannot swing the model.
 */

export interface VenueSplit {
  played: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
}

export interface TeamAggregate {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
  points: number;
  home: VenueSplit;
  away: VenueSplit;
  /** Points per match, most recent first (max 10). */
  form: number[];
  lastPlayed: Date | null;
}

function emptySplit(): VenueSplit {
  return {
    played: 0,
    points: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    xgFor: 0,
    xgAgainst: 0,
  };
}

export function createAggregate(): TeamAggregate {
  return {
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    xgFor: 0,
    xgAgainst: 0,
    points: 0,
    home: emptySplit(),
    away: emptySplit(),
    form: [],
    lastPlayed: null,
  };
}

export interface ResultInput {
  atHome: boolean;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
  date: Date;
}

export function recordResult(aggregate: TeamAggregate, result: ResultInput): void {
  const { goalsFor, goalsAgainst, atHome } = result;
  const points = goalsFor > goalsAgainst ? 3 : goalsFor === goalsAgainst ? 1 : 0;

  aggregate.played += 1;
  aggregate.goalsFor += goalsFor;
  aggregate.goalsAgainst += goalsAgainst;
  aggregate.xgFor += result.xgFor;
  aggregate.xgAgainst += result.xgAgainst;
  aggregate.points += points;
  if (goalsFor > goalsAgainst) aggregate.wins += 1;
  else if (goalsFor === goalsAgainst) aggregate.draws += 1;
  else aggregate.losses += 1;

  const split = atHome ? aggregate.home : aggregate.away;
  split.played += 1;
  split.points += points;
  split.goalsFor += goalsFor;
  split.goalsAgainst += goalsAgainst;
  split.xgFor += result.xgFor;
  split.xgAgainst += result.xgAgainst;
  if (goalsFor > goalsAgainst) split.wins += 1;
  else if (goalsFor === goalsAgainst) split.draws += 1;
  else split.losses += 1;

  aggregate.form.unshift(points);
  if (aggregate.form.length > 10) aggregate.form.length = 10;
  aggregate.lastPlayed = result.date;
}

export function formString(aggregate: TeamAggregate, limit = 5): string {
  return aggregate.form
    .slice(0, limit)
    .map((points) => (points === 3 ? "W" : points === 1 ? "D" : "L"))
    .join("");
}

/**
 * Scout ratings in `competitions.ts` are attack *ratings* (top sides ~2.0),
 * while the engine works in Dixon-Coles attack strengths (goals per game
 * relative to the league average, top sides ~1.5). This constant converts one
 * into the other; defense ratings are already in strength units.
 */
export const ATTACK_PRIOR_SCALE = 1.35;

export interface AggregateContext {
  leagueSize: number;
  /** Average goals per team per match across the competition. */
  leagueAvgGoalsPerTeam: number;
  restDays: number;
  position: number;
}

function shrinkBlend(prior: number, observed: number, played: number): number {
  if (played <= 0 || !Number.isFinite(observed) || observed <= 0) return prior;
  const weight = played / (played + 6);
  return clamp(Math.pow(prior, 1 - weight) * Math.pow(observed, weight), 0.35, 2.8);
}

export interface TeamPrior {
  attack: number;
  defense: number;
  xgAttack: number;
  xgDefense: number;
}

export function buildTeamInput(
  prior: TeamPrior,
  aggregate: TeamAggregate,
  context: AggregateContext,
): TeamInput {
  const avg = context.leagueAvgGoalsPerTeam || 1.35;
  const attackPrior = prior.attack / ATTACK_PRIOR_SCALE;
  const xgAttackPrior = prior.xgAttack / ATTACK_PRIOR_SCALE;
  const played = aggregate.played;
  const perGame = played > 0 ? aggregate.goalsFor / played : avg * attackPrior;
  const concededPerGame = played > 0 ? aggregate.goalsAgainst / played : avg * prior.defense;
  const xgPerGame = played > 0 ? aggregate.xgFor / played : avg * xgAttackPrior;
  const xgaPerGame = played > 0 ? aggregate.xgAgainst / played : avg * prior.xgDefense;

  const attack = shrinkBlend(attackPrior, perGame / avg, played);
  const defense = shrinkBlend(prior.defense, concededPerGame / avg, played);
  const xgAttack = shrinkBlend(xgAttackPrior, xgPerGame / avg, played);
  const xgDefense = shrinkBlend(prior.xgDefense, xgaPerGame / avg, played);

  const overallScoreRate = played > 0 ? aggregate.goalsFor / played : 0;
  const overallConcedeRate = played > 0 ? aggregate.goalsAgainst / played : 0;

  const venueAttackRatio =
    overallScoreRate > 0 && aggregate.home.played > 0
      ? aggregate.home.goalsFor / aggregate.home.played / overallScoreRate
      : overallScoreRate > 0 && aggregate.away.played > 0
        ? aggregate.away.goalsFor / aggregate.away.played / overallScoreRate
        : 1;

  const venueDefenseRatio =
    overallConcedeRate > 0 && aggregate.home.played > 0
      ? aggregate.home.goalsAgainst / aggregate.home.played / overallConcedeRate
      : overallConcedeRate > 0 && aggregate.away.played > 0
        ? aggregate.away.goalsAgainst / aggregate.away.played / overallConcedeRate
        : 1;

  const venueSplit = aggregate.home.played >= aggregate.away.played ? aggregate.home : aggregate.away;
  const venuePpg = venueSplit.played > 0 ? venueSplit.points / venueSplit.played : 1.3;

  return {
    attack: round3(attack),
    defense: round3(defense),
    xgAttack: round3(xgAttack),
    xgDefense: round3(xgDefense),
    venuePpg: round3(venuePpg),
    venueAttackRatio: round3(clamp(venueAttackRatio, 0.55, 1.7)),
    venueDefenseRatio: round3(clamp(venueDefenseRatio, 0.55, 1.7)),
    form: aggregate.form.slice(0, 10),
    ppg: played > 0 ? round3(aggregate.points / played) : 1.3,
    position: context.position,
    leagueSize: context.leagueSize,
    restDays: context.restDays,
  };
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * `buildTeamInput` needs to know whether the side is at home or away to pick
 * the correct venue split. The simulator calls this before each match.
 */
export function buildSideInput(
  prior: TeamPrior,
  aggregate: TeamAggregate,
  context: AggregateContext,
  atHome: boolean,
): TeamInput {
  const input = buildTeamInput(prior, aggregate, context);
  const overallScoreRate = aggregate.played > 0 ? aggregate.goalsFor / aggregate.played : 0;
  const overallConcedeRate = aggregate.played > 0 ? aggregate.goalsAgainst / aggregate.played : 0;
  const split = atHome ? aggregate.home : aggregate.away;
  input.venueAttackRatio =
    overallScoreRate > 0 && split.played > 0
      ? round3(clamp(split.goalsFor / split.played / overallScoreRate, 0.55, 1.7))
      : 1;
  input.venueDefenseRatio =
    overallConcedeRate > 0 && split.played > 0
      ? round3(clamp(split.goalsAgainst / split.played / overallConcedeRate, 0.55, 1.7))
      : 1;
  input.venuePpg = split.played > 0 ? round3(split.points / split.played) : 1.3;
  return input;
}
