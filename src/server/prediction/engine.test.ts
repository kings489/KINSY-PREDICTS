import { describe, expect, it } from "vitest";

import {
  RHO,
  applyHeadToHead,
  bookOdds,
  computeExpectedGoals,
  confidenceFor,
  dixonColesTau,
  fairOdds,
  fatigueFactor,
  normalisedEntropy,
  poissonPmf,
  predictMatch,
  sampleScore,
  scoreMatrix,
  settleCheck,
  weightedFormPpg,
  type MatchInput,
  type TeamInput,
} from "@/server/prediction/engine";
import { ATTACK_PRIOR_SCALE, buildSideInput, createAggregate, recordResult } from "@/server/prediction/input";
import { ghanaDayBounds, ghanaDayKey, restDaysBetween } from "@/server/lib/time";

function side(overrides: Partial<TeamInput> = {}): TeamInput {
  return {
    attack: 1,
    defense: 1,
    xgAttack: 1,
    xgDefense: 1,
    venuePpg: 1.35,
    venueAttackRatio: 1,
    venueDefenseRatio: 1,
    form: [1, 1, 1, 1, 1],
    ppg: 1.35,
    position: 10,
    leagueSize: 20,
    restDays: 5,
    ...overrides,
  };
}

function match(overrides: Partial<MatchInput> = {}): MatchInput {
  return {
    home: side(),
    away: side(),
    avgHomeGoals: 1.5,
    avgAwayGoals: 1.25,
    homeAdvantage: 1.2,
    ...overrides,
  };
}

describe("poissonPmf", () => {
  it("matches the closed-form Poisson probabilities", () => {
    expect(poissonPmf(1.5, 0)).toBeCloseTo(Math.exp(-1.5), 6); // 0.2231
    expect(poissonPmf(1.5, 2)).toBeCloseTo((Math.exp(-1.5) * 1.5 * 1.5) / 2, 6); // 0.2510
    expect(poissonPmf(0, 0)).toBe(1);
    expect(poissonPmf(0, 3)).toBe(0);
  });

  it("sums to ~1 over a realistic goal range", () => {
    let total = 0;
    for (let k = 0; k <= 20; k += 1) total += poissonPmf(1.7, k);
    expect(total).toBeCloseTo(1, 6);
  });
});

describe("dixonColesTau", () => {
  it("applies the low-score corrections only", () => {
    expect(dixonColesTau(0, 0, 1.5, 1.2, RHO)).toBeCloseTo(1 - 1.5 * 1.2 * RHO, 6);
    expect(dixonColesTau(0, 1, 1.5, 1.2, RHO)).toBeCloseTo(1 + 1.5 * RHO, 6);
    expect(dixonColesTau(1, 0, 1.5, 1.2, RHO)).toBeCloseTo(1 + 1.2 * RHO, 6);
    expect(dixonColesTau(1, 1, 1.5, 1.2, RHO)).toBeCloseTo(1 - RHO, 6);
    expect(dixonColesTau(3, 2, 1.5, 1.2, RHO)).toBe(1);
  });

  it("raises the draw and 0-0 mass with a negative rho", () => {
    expect(dixonColesTau(0, 0, 1.5, 1.2, RHO)).toBeGreaterThan(1);
    expect(dixonColesTau(1, 1, 1.5, 1.2, RHO)).toBeGreaterThan(1);
  });
});

describe("scoreMatrix", () => {
  it("is a normalised probability distribution", () => {
    const matrix = scoreMatrix(1.6, 1.2);
    const total = matrix.flat().reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(1, 6);
    expect(matrix.every((row) => row.every((value) => value >= 0))).toBe(true);
  });

  it("is symmetric for identical expected goals", () => {
    const matrix = scoreMatrix(1.4, 1.4);
    expect(matrix[2][0]).toBeCloseTo(matrix[0][2], 8);
    expect(matrix[3][1]).toBeCloseTo(matrix[1][3], 8);
  });

  it("puts more mass on home wins when the home lambda is larger", () => {
    const matrix = scoreMatrix(2.2, 0.9);
    let home = 0;
    let away = 0;
    for (let h = 0; h < matrix.length; h += 1) {
      for (let a = 0; a < matrix[h].length; a += 1) {
        if (h > a) home += matrix[h][a];
        if (a > h) away += matrix[h][a];
      }
    }
    expect(home).toBeGreaterThan(away);
  });
});

describe("weightedFormPpg", () => {
  it("returns 3 for an all-win run and 0 for an all-loss run", () => {
    expect(weightedFormPpg([3, 3, 3, 3, 3])).toBeCloseTo(3, 6);
    expect(weightedFormPpg([0, 0, 0, 0, 0])).toBe(0);
  });

  it("weights recent results more heavily than older ones", () => {
    const hotStart = weightedFormPpg([3, 3, 3, 3, 3, 0, 0, 0, 0, 0]);
    const coldStart = weightedFormPpg([0, 0, 0, 0, 0, 3, 3, 3, 3, 3]);
    expect(hotStart).toBeGreaterThan(1.5);
    expect(coldStart).toBeLessThan(1.5);
    expect(hotStart).toBeGreaterThan(coldStart);
  });

  it("falls back to the league average without history", () => {
    expect(weightedFormPpg([])).toBeCloseTo(1.333, 2);
  });
});

describe("fatigueFactor", () => {
  it("penalises short rest and rewards a normal break", () => {
    expect(fatigueFactor(1)).toBeLessThan(fatigueFactor(2));
    expect(fatigueFactor(2)).toBeLessThan(fatigueFactor(4));
    expect(fatigueFactor(4)).toBe(1);
    expect(fatigueFactor(5)).toBe(1);
  });
});

describe("computeExpectedGoals", () => {
  it("applies home advantage to identical sides", () => {
    const { lambdaHome, lambdaAway } = computeExpectedGoals(match());
    // Identical sides cancel every multiplier, so the ratio equals the
    // configured home advantage (home goals / away goals) exactly.
    expect(lambdaHome).toBeGreaterThan(lambdaAway);
    expect(lambdaHome / lambdaAway).toBeCloseTo(1.2, 6);
    // Total expected goals stay near the league average for two average sides
    // (form below the league mean and mid-table position shave a little off).
    expect(lambdaHome + lambdaAway).toBeGreaterThan(2.5);
    expect(lambdaHome + lambdaAway).toBeLessThan(1.5 + 1.25);
  });

  it("raises the projection for a strong attack against a weak defense", () => {
    const strong = computeExpectedGoals(
      match({ home: side({ attack: 2, xgAttack: 1.9 }), away: side({ defense: 1.6, xgDefense: 1.6 }) }),
    );
    const baseline = computeExpectedGoals(match());
    expect(strong.lambdaHome).toBeGreaterThan(baseline.lambdaHome * 2);
  });

  it("reduces the projection for a side on two days rest", () => {
    const tired = computeExpectedGoals(match({ home: side({ restDays: 2, form: [3, 3, 3, 3, 3] }) }));
    const fresh = computeExpectedGoals(match({ home: side({ restDays: 5, form: [3, 3, 3, 3, 3] }) }));
    expect(tired.lambdaHome).toBeLessThan(fresh.lambdaHome);
  });

  it("clamps extreme inputs into a sane range", () => {
    const extreme = computeExpectedGoals(
      match({ home: side({ attack: 9, form: [3, 3, 3, 3, 3] }), away: side({ defense: 9 }) }),
    );
    expect(extreme.lambdaHome).toBeLessThanOrEqual(4.6);
    expect(extreme.lambdaAway).toBeGreaterThan(0.1);
  });
});

describe("predictMatch", () => {
  it("returns a complete, normalised probability set", () => {
    const prediction = predictMatch(match());
    const { home, draw, away, over25, under25, bttsYes, bttsNo } = prediction.probabilities;
    // probabilities are published rounded to 4 decimals, so allow 1e-3 slack
    expect(home + draw + away).toBeCloseTo(1, 3);
    expect(over25 + under25).toBeCloseTo(1, 5);
    expect(bttsYes + bttsNo).toBeCloseTo(1, 5);
    expect(prediction.picks["1X2"].alternatives).toHaveLength(3);
    expect(prediction.picks.OU25.alternatives).toHaveLength(2);
    expect(prediction.picks.BTTS.alternatives).toHaveLength(2);
  });

  it("favourites a strong home side over a weak away side", () => {
    const prediction = predictMatch(
      match({
        home: side({ attack: 1.9, defense: 0.7, position: 1, form: [3, 3, 3, 1, 3], ppg: 2.6 }),
        away: side({ attack: 0.8, defense: 1.6, position: 20, form: [0, 0, 1, 0, 0], ppg: 0.5 }),
      }),
    );
    expect(prediction.probabilities.home).toBeGreaterThan(prediction.probabilities.away);
    expect(prediction.picks["1X2"].pick).toBe("1");
    expect(prediction.picks["1X2"].confidence).toBeGreaterThan(0.45);
  });

  it("is deterministic for identical inputs", () => {
    const input = match({ home: side({ attack: 1.4 }), away: side({ defense: 1.2 }) });
    expect(JSON.stringify(predictMatch(input))).toBe(JSON.stringify(predictMatch(input)));
  });

  it("prices fair odds without margin and bookmaker odds below fair", () => {
    const prediction = predictMatch(match());
    const pick = prediction.picks["1X2"];
    expect(pick.fairOdds).toBeCloseTo(1 / pick.probability, 1);
    expect(fairOdds(0.5)).toBe(2);
    // A 10% overround shaves the price: 1 / 0.5 / 1.1 = 1.82
    expect(bookOdds(0.5, 1.1)).toBe(1.82);
    expect(bookOdds(0.5)).toBeLessThan(fairOdds(0.5));
    expect(bookOdds(0.99, 1.05)).toBeGreaterThanOrEqual(1.01);
    // Margined prices always imply more than the model probability.
    expect(1 / bookOdds(0.4, 1.055)).toBeGreaterThan(0.4);
  });

  it("produces plausible scorelines for a high-scoring fixture", () => {
    const prediction = predictMatch(
      match({ avgHomeGoals: 2.1, avgAwayGoals: 1.9, home: side({ attack: 1.5 }), away: side({ attack: 1.5 }) }),
    );
    expect(prediction.probabilities.over25).toBeGreaterThan(0.5);
    expect(prediction.lambdaHome + prediction.lambdaAway).toBeGreaterThan(3);
    expect(prediction.topScores[0].probability).toBeGreaterThan(0.05);
  });

  it("keeps confidence at or below the raw probability", () => {
    const prediction = predictMatch(match());
    for (const market of ["1X2", "OU25", "BTTS"] as const) {
      const pick = prediction.picks[market];
      expect(pick.confidence).toBeLessThanOrEqual(pick.probability + 1e-9);
      expect(pick.confidence).toBeGreaterThan(0);
      expect(pick.confidence).toBeLessThan(1);
    }
  });
});

describe("applyHeadToHead", () => {
  it("shifts probability toward a dominant home record and caps the weight", () => {
    const base = { home: 0.4, draw: 0.28, away: 0.32 };
    const adjusted = applyHeadToHead(base, { meetings: 6, homeWins: 6, draws: 0, awayWins: 0 });
    expect(adjusted.weight).toBeCloseTo(0.12, 6);
    expect(adjusted.probs.home).toBeGreaterThan(base.home);
    expect(adjusted.probs.away).toBeLessThan(base.away);
    expect(adjusted.probs.home + adjusted.probs.draw + adjusted.probs.away).toBeCloseTo(1, 6);
  });

  it("leaves the distribution untouched without meetings", () => {
    const base = { home: 0.45, draw: 0.27, away: 0.28 };
    expect(applyHeadToHead(base, undefined)).toEqual({ probs: base, weight: 0 });
    expect(applyHeadToHead(base, { meetings: 0, homeWins: 0, draws: 0, awayWins: 0 }).weight).toBe(0);
  });

  it("scales the weight with the number of meetings", () => {
    expect(applyHeadToHead({ home: 0.4, draw: 0.3, away: 0.3 }, { meetings: 2, homeWins: 2, draws: 0, awayWins: 0 }).weight).toBeCloseTo(0.04, 6);
  });
});

describe("entropy and confidence", () => {
  it("returns 1 for a uniform distribution and 0 for a certainty", () => {
    expect(normalisedEntropy([1 / 3, 1 / 3, 1 / 3])).toBeCloseTo(1, 6);
    expect(normalisedEntropy([1, 0, 0])).toBeCloseTo(0, 6);
  });

  it("lowers confidence when the model is uncertain", () => {
    const certain = confidenceFor(0.6, 0.2, 1);
    const uncertain = confidenceFor(0.6, 0.95, 1);
    expect(certain).toBeGreaterThan(uncertain);
    expect(confidenceFor(0.6, 0.5, 0)).toBeLessThan(confidenceFor(0.6, 0.5, 1));
  });
});

describe("result settling", () => {
  it("settles 1X2, Over/Under 2.5 and BTTS correctly", () => {
    expect(settleCheck("1X2", "1", 2, 0)).toBe("win");
    expect(settleCheck("1X2", "1", 0, 2)).toBe("loss");
    expect(settleCheck("1X2", "X", 1, 1)).toBe("win");
    expect(settleCheck("1X2", "2", 1, 3)).toBe("win");
    expect(settleCheck("OU25", "OVER", 2, 1)).toBe("win");
    expect(settleCheck("OU25", "OVER", 1, 1)).toBe("loss");
    expect(settleCheck("OU25", "UNDER", 0, 0)).toBe("win");
    expect(settleCheck("BTTS", "YES", 1, 1)).toBe("win");
    expect(settleCheck("BTTS", "YES", 2, 0)).toBe("loss");
    expect(settleCheck("BTTS", "NO", 2, 0)).toBe("win");
  });
});

describe("buildSideInput shrinkage", () => {
  it("moves a prior toward observed output without overshooting", () => {
    const aggregate = createAggregate();
    const prior = { attack: 1, defense: 1, xgAttack: 1, xgDefense: 1 };
    for (let index = 0; index < 20; index += 1) {
      recordResult(aggregate, {
        atHome: index % 2 === 0,
        goalsFor: 3,
        goalsAgainst: 1,
        xgFor: 2.6,
        xgAgainst: 1.1,
        date: new Date(Date.UTC(2026, 0, index + 1)),
      });
    }
    const input = buildSideInput(prior, aggregate, {
      leagueSize: 20,
      leagueAvgGoalsPerTeam: 1.35,
      restDays: 5,
      position: 1,
    }, true);

    expect(input.attack).toBeGreaterThan(1.2);
    expect(input.attack).toBeLessThan(3 / 1.35);
    expect(input.defense).toBeLessThan(1);
    expect(input.form).toHaveLength(10);
    expect(input.form[0]).toBe(3);
    expect(input.ppg).toBe(3);
  });

  it("keeps the prior when there is no history", () => {
    const input = buildSideInput(
      { attack: 1.4, defense: 0.9, xgAttack: 1.4, xgDefense: 0.9 },
      createAggregate(),
      { leagueSize: 18, leagueAvgGoalsPerTeam: 1.4, restDays: 6, position: 9 },
      false,
    );
    expect(input.attack).toBeCloseTo(1.4 / ATTACK_PRIOR_SCALE, 3);
    expect(input.defense).toBe(0.9);
    expect(input.venueAttackRatio).toBe(1);
  });
});

describe("Ghana time handling", () => {
  it("resolves day keys in Africa/Accra, not the server zone", () => {
    expect(ghanaDayKey(new Date("2026-03-14T23:30:00Z"))).toBe("2026-03-14");
    expect(ghanaDayKey(new Date("2026-03-15T00:30:00Z"))).toBe("2026-03-15");
  });

  it("produces UTC bounds for a Ghana day (GMT is UTC+0 year round)", () => {
    const { start, end } = ghanaDayBounds("2026-03-14");
    expect(start.toISOString()).toBe("2026-03-14T00:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(86_400_000);
  });

  it("counts rest days between kick-offs", () => {
    expect(restDaysBetween(new Date("2026-03-10T20:00:00Z"), new Date("2026-03-14T15:00:00Z"))).toBe(4);
    expect(restDaysBetween(null, new Date("2026-03-14T15:00:00Z"))).toBe(7);
  });
});

describe("sampleScore", () => {
  it("produces non-negative integer goals and positive xG", () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let index = 0; index < 200; index += 1) {
      const score = sampleScore(1.7, 1.1, random);
      expect(score.home).toBeGreaterThanOrEqual(0);
      expect(score.away).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(score.home)).toBe(true);
      expect(score.homeXg).toBeGreaterThan(0);
      expect(score.awayXg).toBeGreaterThan(0);
    }
  });
});
