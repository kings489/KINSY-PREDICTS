/**
 * KINSY PREDICTOR — hybrid statistical prediction engine.
 *
 * Pure functions only (no I/O) so the model is unit-testable and reusable from
 * API routes, the seed pipeline and background workers.
 *
 * Pipeline
 *  1. Expected goals from attack/defense strength, blended with xG/xGA.
 *  2. Multipliers: venue split, recency-weighted form, league position,
 *     rest-day fatigue.
 *  3. Dixon-Coles corrected bivariate Poisson score matrix.
 *  4. Market aggregation: 1X2, Over/Under 2.5, BTTS (+1.5/3.5 lines).
 *  5. Head-to-head blend (last 3 seasons, Laplace-smoothed, capped weight).
 *  6. Fair-odds derivation with a configurable bookmaker overround.
 */

export const MODEL_VERSION = "kinsy-v2";

export const MARKETS = ["1X2", "OU25", "BTTS"] as const;
export type Market = (typeof MARKETS)[number];

export type Selection = "1" | "X" | "2" | "OVER" | "UNDER" | "YES" | "NO";

export interface TeamInput {
  /** Goals-scored strength relative to league average (1 = average). */
  attack: number;
  /** Goals-conceded strength relative to league average (lower = better). */
  defense: number;
  /** xG-based attack strength. Falls back to `attack` when unavailable. */
  xgAttack: number;
  /** xGA-based defense strength. Falls back to `defense` when unavailable. */
  xgDefense: number;
  /** Points per game at this venue (home games for the home side). */
  venuePpg: number;
  /** Scoring rate at this venue relative to the team's overall rate. */
  venueAttackRatio: number;
  /** Conceding rate at this venue relative to the team's overall rate. */
  venueDefenseRatio: number;
  /** Recent results, most recent first. 3 = win, 1 = draw, 0 = loss. */
  form: number[];
  /** Overall points per game. */
  ppg: number;
  /** Current league position (1-based). */
  position: number;
  /** Number of teams in the competition. */
  leagueSize: number;
  /** Rest days since the previous competitive match. */
  restDays: number;
}

export interface MatchInput {
  home: TeamInput;
  away: TeamInput;
  avgHomeGoals: number;
  avgAwayGoals: number;
  homeAdvantage: number;
  h2h?: { meetings: number; homeWins: number; draws: number; awayWins: number };
  /** 0..1 — how much of the final probability comes from the statistical core. */
  modelWeight?: number;
}

export interface ExpectedGoals {
  lambdaHome: number;
  lambdaAway: number;
  factors: {
    formHome: number;
    formAway: number;
    fatigueHome: number;
    fatigueAway: number;
    positionHome: number;
    positionAway: number;
    venueHome: number;
    venueAway: number;
  };
}

export interface MarketProbabilities {
  home: number;
  draw: number;
  away: number;
  over25: number;
  under25: number;
  over15: number;
  over35: number;
  bttsYes: number;
  bttsNo: number;
  cleanSheetHome: number;
  cleanSheetAway: number;
}

export interface MarketPick {
  market: Market;
  pick: Selection;
  probability: number;
  confidence: number;
  fairOdds: number;
  alternatives: { selection: Selection; probability: number; fairOdds: number }[];
}

export interface MatchPrediction {
  modelVersion: string;
  lambdaHome: number;
  lambdaAway: number;
  probabilities: MarketProbabilities;
  picks: Record<Market, MarketPick>;
  expectedGoals: ExpectedGoals;
  topScores: { score: string; probability: number }[];
  h2hWeight: number;
  dataQuality: number;
}

const MAX_GOALS = 10;
export const RHO = -0.07;
const FORM_WEIGHT = 0.07;
const POSITION_WEIGHT = 0.055;
const XG_BLEND = 0.4;
const VENUE_BLEND = 0.55;
const LEAGUE_AVG_PPG = 1.333;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function factorial(n: number): number {
  let out = 1;
  for (let i = 2; i <= n; i += 1) out *= i;
  return out;
}

/** Poisson probability mass function. */
export function poissonPmf(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);
}

/**
 * Dixon-Coles low-score correction. Removes the independence bias of the plain
 * bivariate Poisson for 0-0, 1-0, 0-1 and 1-1 scorelines.
 */
export function dixonColesTau(
  homeGoals: number,
  awayGoals: number,
  lambdaHome: number,
  lambdaAway: number,
  rho: number = RHO,
): number {
  if (homeGoals === 0 && awayGoals === 0) return 1 - lambdaHome * lambdaAway * rho;
  if (homeGoals === 0 && awayGoals === 1) return 1 + lambdaHome * rho;
  if (homeGoals === 1 && awayGoals === 0) return 1 + lambdaAway * rho;
  if (homeGoals === 1 && awayGoals === 1) return 1 - rho;
  return 1;
}

/** Normalised score matrix (rows = home goals, cols = away goals). */
export function scoreMatrix(
  lambdaHome: number,
  lambdaAway: number,
  rho: number = RHO,
  maxGoals: number = MAX_GOALS,
): number[][] {
  const matrix: number[][] = [];
  let total = 0;
  for (let h = 0; h <= maxGoals; h += 1) {
    const row: number[] = [];
    for (let a = 0; a <= maxGoals; a += 1) {
      const p =
        poissonPmf(lambdaHome, h) *
        poissonPmf(lambdaAway, a) *
        dixonColesTau(h, a, lambdaHome, lambdaAway, rho);
      row.push(Math.max(p, 0));
      total += Math.max(p, 0);
    }
    matrix.push(row);
  }
  return matrix.map((row) => row.map((p) => p / (total || 1)));
}

export function aggregateMatrix(matrix: number[][]): MarketProbabilities {
  let home = 0;
  let draw = 0;
  let away = 0;
  let over25 = 0;
  let over15 = 0;
  let over35 = 0;
  let bttsYes = 0;
  let cleanSheetHome = 0;
  let cleanSheetAway = 0;

  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const p = matrix[h][a];
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
      const goals = h + a;
      if (goals > 2.5) over25 += p;
      if (goals > 1.5) over15 += p;
      if (goals > 3.5) over35 += p;
      if (h > 0 && a > 0) bttsYes += p;
      if (a === 0) cleanSheetHome += p;
      if (h === 0) cleanSheetAway += p;
    }
  }

  return {
    home,
    draw,
    away,
    over25,
    under25: 1 - over25,
    over15,
    over35,
    bttsYes,
    bttsNo: 1 - bttsYes,
    cleanSheetHome,
    cleanSheetAway,
  };
}

/**
 * Recency-weighted points per game. Weights decay geometrically so the last
 * five matches dominate while matches 6-10 still contribute.
 */
export function weightedFormPpg(form: number[], decay = 0.82): number {
  const recent = form.slice(0, 10);
  if (recent.length === 0) return LEAGUE_AVG_PPG;
  let weightSum = 0;
  let score = 0;
  recent.forEach((points, index) => {
    const weight = Math.pow(decay, index);
    score += points * weight;
    weightSum += weight;
  });
  return weightSum === 0 ? LEAGUE_AVG_PPG : score / weightSum;
}

/** Fatigue multiplier from rest days between competitive matches. */
export function fatigueFactor(restDays: number): number {
  if (restDays <= 1) return 0.9;
  if (restDays === 2) return 0.955;
  if (restDays === 3) return 0.99;
  if (restDays <= 6) return 1;
  if (restDays <= 10) return 1.01; // sharpness dip after a long break
  return 1;
}

/** Table-position pressure: leaders slightly over-perform, bottom sides dip. */
export function positionFactor(position: number, leagueSize: number): number {
  const mid = (leagueSize + 1) / 2;
  const deviation = (mid - clamp(position, 1, leagueSize)) / mid;
  return 1 + POSITION_WEIGHT * deviation;
}

function blendStrength(goals: number, xg: number): number {
  if (!Number.isFinite(xg) || xg <= 0) return goals;
  return goals * (1 - XG_BLEND) + xg * XG_BLEND;
}

function venueMultiplier(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return 1 + VENUE_BLEND * (clamp(ratio, 0.55, 1.6) - 1);
}

/** Expected goals for both sides including every statistical multiplier. */
export function computeExpectedGoals(input: MatchInput): ExpectedGoals {
  const { home, away } = input;

  const attHome = blendStrength(home.attack, home.xgAttack);
  const defHome = blendStrength(home.defense, home.xgDefense);
  const attAway = blendStrength(away.attack, away.xgAttack);
  const defAway = blendStrength(away.defense, away.xgDefense);

  const formHome = clamp(
    1 + FORM_WEIGHT * (weightedFormPpg(home.form) - LEAGUE_AVG_PPG),
    0.85,
    1.2,
  );
  const formAway = clamp(
    1 + FORM_WEIGHT * (weightedFormPpg(away.form) - LEAGUE_AVG_PPG),
    0.85,
    1.2,
  );

  const fatigueHome = fatigueFactor(home.restDays);
  const fatigueAway = fatigueFactor(away.restDays);

  const positionHome = positionFactor(home.position, home.leagueSize);
  const positionAway = positionFactor(away.position, away.leagueSize);

  // Attacking venue split: a side that scores more at home gets a boost.
  const venueHome = venueMultiplier(home.venueAttackRatio);
  const venueAway = venueMultiplier(away.venueAttackRatio);

  // Defensive venue split of the opponent feeds the attacking side: a team
  // that concedes more on the road makes the home attack stronger.
  const homeDefenseVenue = venueMultiplier(home.venueDefenseRatio);
  const awayDefenseVenue = venueMultiplier(away.venueDefenseRatio);

  // `avgHomeGoals`/`avgAwayGoals` already carry the league's scoring level and
  // `homeAdvantage` is the target home:away scoring ratio. Splitting the total
  // by that ratio avoids counting home advantage twice (which inflates xG).
  const totalAverage = Math.max(input.avgHomeGoals + input.avgAwayGoals, 0.5);
  const ratio = clamp(input.homeAdvantage, 1, 2);
  const homeShare = ratio / (1 + ratio);

  const rawHome =
    totalAverage * homeShare * attHome * defAway * formHome * fatigueHome * positionHome * venueHome * awayDefenseVenue;
  const rawAway =
    totalAverage * (1 - homeShare) * attAway * defHome * formAway * fatigueAway * positionAway * venueAway * homeDefenseVenue;

  return {
    lambdaHome: clamp(rawHome, 0.22, 3.9),
    lambdaAway: clamp(rawAway, 0.18, 3.5),
    factors: {
      formHome,
      formAway,
      fatigueHome,
      fatigueAway,
      positionHome,
      positionAway,
      venueHome,
      venueAway,
    },
  };
}

/** Blend a 1X2 distribution with historical head-to-head results. */
export function applyHeadToHead(
  probs: { home: number; draw: number; away: number },
  h2h: MatchInput["h2h"],
): { probs: { home: number; draw: number; away: number }; weight: number } {
  if (!h2h || h2h.meetings <= 0) return { probs, weight: 0 };
  const weight = clamp(h2h.meetings * 0.02, 0, 0.12);
  const total = h2h.meetings + 3; // Laplace smoothing
  const h = (h2h.homeWins + 1) / total;
  const d = (h2h.draws + 1) / total;
  const a = (h2h.awayWins + 1) / total;
  const blended = {
    home: probs.home * (1 - weight) + h * weight,
    draw: probs.draw * (1 - weight) + d * weight,
    away: probs.away * (1 - weight) + a * weight,
  };
  const sum = blended.home + blended.draw + blended.away;
  return {
    probs: { home: blended.home / sum, draw: blended.draw / sum, away: blended.away / sum },
    weight,
  };
}

/** Shannon entropy normalised to 0..1 (1 = uniform / maximum uncertainty). */
export function normalisedEntropy(probs: number[]): number {
  const maxEntropy = Math.log(probs.length);
  const entropy = -probs.reduce((acc, p) => (p > 0 ? acc + p * Math.log(p) : acc), 0);
  return maxEntropy === 0 ? 0 : clamp(entropy / maxEntropy, 0, 1);
}

/**
 * Confidence = winning probability discounted by model uncertainty and the
 * amount of evidence available (form length, H2H meetings).
 */
export function confidenceFor(probability: number, entropy: number, dataQuality: number): number {
  const uncertaintyPenalty = 1 - 0.3 * entropy;
  return clamp(probability * uncertaintyPenalty * (0.82 + 0.18 * dataQuality), 0, 0.99);
}

/** True fair (no-margin) decimal odds for a probability. */
export function fairOdds(probability: number): number {
  const safe = clamp(probability, 0.0001, 1);
  return round2(1 / safe);
}

/**
 * Bookmaker price: fair odds shaved by the book (overround 1.055 = a 5.5%
 * margin), so implied probabilities sum above 100% exactly like a real board.
 */
export function bookOdds(probability: number, overround = 1.05): number {
  const safe = clamp(probability, 0.0001, 1);
  return Math.max(1.01, round2(1 / safe / Math.max(overround, 1)));
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildPick(
  market: Market,
  entries: { selection: Selection; probability: number }[],
  entropy: number,
  dataQuality: number,
): MarketPick {
  const sorted = [...entries].sort((a, b) => b.probability - a.probability);
  const top = sorted[0];
  return {
    market,
    pick: top.selection,
    probability: round4(top.probability),
    confidence: round4(confidenceFor(top.probability, entropy, dataQuality)),
    fairOdds: fairOdds(top.probability),
    alternatives: sorted.map((entry) => ({
      selection: entry.selection,
      probability: round4(entry.probability),
      fairOdds: fairOdds(entry.probability),
    })),
  };
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Full model output for a single fixture. */
export function predictMatch(input: MatchInput): MatchPrediction {
  const expectedGoals = computeExpectedGoals(input);
  const matrix = scoreMatrix(expectedGoals.lambdaHome, expectedGoals.lambdaAway);
  const raw = aggregateMatrix(matrix);

  const h2hAdjusted = applyHeadToHead(
    { home: raw.home, draw: raw.draw, away: raw.away },
    input.h2h,
  );
  const probs: MarketProbabilities = {
    ...raw,
    home: h2hAdjusted.probs.home,
    draw: h2hAdjusted.probs.draw,
    away: h2hAdjusted.probs.away,
  };

  const formLength = Math.min(input.home.form.length, input.away.form.length);
  const h2hMeetings = input.h2h?.meetings ?? 0;
  const dataQuality = clamp(
    0.45 * clamp(formLength / 6, 0, 1) + 0.35 * clamp(h2hMeetings / 6, 0, 1) + 0.2,
    0,
    1,
  );

  const entropy1x2 = normalisedEntropy([probs.home, probs.draw, probs.away]);
  const entropyOu = normalisedEntropy([probs.over25, probs.under25]);
  const entropyBtts = normalisedEntropy([probs.bttsYes, probs.bttsNo]);

  const picks: Record<Market, MarketPick> = {
    "1X2": buildPick(
      "1X2",
      [
        { selection: "1", probability: probs.home },
        { selection: "X", probability: probs.draw },
        { selection: "2", probability: probs.away },
      ],
      entropy1x2,
      dataQuality,
    ),
    OU25: buildPick(
      "OU25",
      [
        { selection: "OVER", probability: probs.over25 },
        { selection: "UNDER", probability: probs.under25 },
      ],
      entropyOu,
      dataQuality,
    ),
    BTTS: buildPick(
      "BTTS",
      [
        { selection: "YES", probability: probs.bttsYes },
        { selection: "NO", probability: probs.bttsNo },
      ],
      entropyBtts,
      dataQuality,
    ),
  };

  const topScores: { score: string; probability: number }[] = [];
  for (let h = 0; h <= 5; h += 1) {
    for (let a = 0; a <= 5; a += 1) {
      topScores.push({ score: `${h}-${a}`, probability: round4(matrix[h][a]) });
    }
  }
  topScores.sort((x, y) => y.probability - x.probability);

  return {
    modelVersion: MODEL_VERSION,
    lambdaHome: round2(expectedGoals.lambdaHome),
    lambdaAway: round2(expectedGoals.lambdaAway),
    probabilities: {
      home: round4(probs.home),
      draw: round4(probs.draw),
      away: round4(probs.away),
      over25: round4(probs.over25),
      under25: round4(probs.under25),
      over15: round4(probs.over15),
      over35: round4(probs.over35),
      bttsYes: round4(probs.bttsYes),
      bttsNo: round4(probs.bttsNo),
      cleanSheetHome: round4(probs.cleanSheetHome),
      cleanSheetAway: round4(probs.cleanSheetAway),
    },
    picks,
    expectedGoals,
    topScores: topScores.slice(0, 6),
    h2hWeight: round4(h2hAdjusted.weight),
    dataQuality: round4(dataQuality),
  };
}

/**
 * Sample a realistic scoreline from the model (used by the synthetic season
 * generator that produces verifiable history for the accuracy tracker).
 */
export function sampleScore(
  lambdaHome: number,
  lambdaAway: number,
  random: () => number,
): { home: number; away: number; homeXg: number; awayXg: number } {
  const draw = (lambda: number) => {
    const limit = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k += 1;
      p *= random();
    } while (p > limit && k < 12);
    return k - 1;
  };
  const homeXg = clamp(lambdaHome * (0.8 + random() * 0.45), 0.1, 5);
  const awayXg = clamp(lambdaAway * (0.8 + random() * 0.45), 0.05, 4.5);
  return { home: draw(lambdaHome), away: draw(lambdaAway), homeXg, awayXg };
}

/** Pure settlement of a pick against a final score (used by the accuracy tracker). */
export function settleCheck(
  market: Market,
  pick: Selection,
  homeScore: number,
  awayScore: number,
): "win" | "loss" {
  const total = homeScore + awayScore;
  switch (market) {
    case "1X2":
      if (pick === "1") return homeScore > awayScore ? "win" : "loss";
      if (pick === "X") return homeScore === awayScore ? "win" : "loss";
      return awayScore > homeScore ? "win" : "loss";
    case "OU25":
      return (pick === "OVER") === total > 2.5 ? "win" : "loss";
    case "BTTS":
      return (pick === "YES") === (homeScore > 0 && awayScore > 0) ? "win" : "loss";
    default:
      return "loss";
  }
}

export const SELECTION_LABEL: Record<Selection, string> = {
  "1": "Home win",
  X: "Draw",
  "2": "Away win",
  OVER: "Over 2.5 goals",
  UNDER: "Under 2.5 goals",
  YES: "Both teams to score — Yes",
  NO: "Both teams to score — No",
};

export const MARKET_LABEL: Record<Market, string> = {
  "1X2": "Match result (1X2)",
  OU25: "Over / Under 2.5 goals",
  BTTS: "Both teams to score",
};
