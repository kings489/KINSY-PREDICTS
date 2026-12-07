import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * KINSY PREDICTOR — PostgreSQL schema (Drizzle ORM).
 *
 * Mirrors the requested Prisma contract (Fixture / Prediction / BookingLog) and
 * extends it with the tables the hybrid statistical model needs:
 * team profiles, season aggregates (xG), head-to-head, odds quotes,
 * settled prediction outcomes (accuracy tracker) and a generic cache table.
 */

export const competitions = pgTable(
  "competitions",
  {
    code: text("code").primaryKey(), // e.g. "PL", "UCL"
    name: text("name").notNull(),
    country: text("country").notNull(),
    flag: text("flag"), // short emoji-free label used by the UI
    kind: text("kind").notNull(), // "league" | "uefa"
    tier: integer("tier").notNull().default(1),
    timezone: text("timezone").notNull().default("Europe/London"),
    avgHomeGoals: doublePrecision("avg_home_goals").notNull().default(1.5),
    avgAwayGoals: doublePrecision("avg_away_goals").notNull().default(1.2),
    homeAdvantage: doublePrecision("home_advantage").notNull().default(1.18),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("competitions_kind_idx").on(t.kind)],
);

export const teams = pgTable(
  "teams",
  {
    id: text("id").primaryKey(), // slug: "arsenal"
    competitionCode: text("competition_code")
      .notNull()
      .references(() => competitions.code, { onDelete: "cascade" }),
    name: text("name").notNull(),
    short: text("short").notNull(),
    venue: text("venue"),
    venueTimezone: text("venue_timezone"),
    attack: doublePrecision("attack").notNull().default(1),
    defense: doublePrecision("defense").notNull().default(1),
    xgAttack: doublePrecision("xg_attack").notNull().default(1),
    xgDefense: doublePrecision("xg_defense").notNull().default(1),
  },
  (t) => [
    uniqueIndex("teams_comp_name_idx").on(t.competitionCode, t.name),
    index("teams_comp_idx").on(t.competitionCode),
  ],
);

export const fixtures = pgTable(
  "fixtures",
  {
    id: text("id").primaryKey(), // deterministic: `${comp}-${date}-${home}-${away}`
    competitionCode: text("competition_code")
      .notNull()
      .references(() => competitions.code, { onDelete: "cascade" }),
    season: text("season").notNull().default("2025"),
    matchday: integer("matchday"),
    homeTeamId: text("home_team_id").notNull(),
    awayTeamId: text("away_team_id").notNull(),
    homeTeam: text("home_team").notNull(),
    awayTeam: text("away_team").notNull(),
    kickoffUtc: timestamp("kickoff_utc", { withTimezone: true, mode: "date" }).notNull(),
    venue: text("venue"),
    venueLocalKickoff: text("venue_local_kickoff"),
    status: text("status").notNull().default("SCHEDULED"), // SCHEDULED | FINISHED
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    homeXg: doublePrecision("home_xg"),
    awayXg: doublePrecision("away_xg"),
    homeRestDays: integer("home_rest_days"),
    awayRestDays: integer("away_rest_days"),
    sportybetEventId: text("sportybet_event_id"),
    sportybetMarketId: text("sportybet_market_id"),
    sportybetOutcomeIds: jsonb("sportybet_outcome_ids"), // { "1": "...", "X": "...", "2": "..." }
    source: text("source").notNull().default("model-seed"), // football-data.org | sportybet | model-seed
    syncedAt: timestamp("synced_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("fixtures_kickoff_idx").on(t.kickoffUtc),
    index("fixtures_comp_kickoff_idx").on(t.competitionCode, t.kickoffUtc),
    index("fixtures_status_idx").on(t.status),
  ],
);

export const predictions = pgTable(
  "predictions",
  {
    id: text("id").primaryKey(),
    fixtureId: text("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    market: text("market").notNull(), // "1X2" | "OU25" | "BTTS"
    homeProb: doublePrecision("home_prob").notNull().default(0),
    drawProb: doublePrecision("draw_prob").notNull().default(0),
    awayProb: doublePrecision("away_prob").notNull().default(0),
    pick: text("pick").notNull(), // "1" | "X" | "2" | "OVER" | "UNDER" | "YES" | "NO"
    confidence: doublePrecision("confidence").notNull().default(0),
    modelVersion: text("model_version").notNull().default("kinsy-v1"),
    detail: jsonb("detail"), // expected goals, factors, score matrix summary
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("predictions_fixture_market_idx").on(t.fixtureId, t.market),
    index("predictions_fixture_idx").on(t.fixtureId),
  ],
);

export const oddsQuotes = pgTable(
  "odds_quotes",
  {
    id: text("id").primaryKey(),
    fixtureId: text("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    bookmaker: text("bookmaker").notNull(), // sportybet_gh | betway_gh | onexbet_gh | kinsy_fair
    market: text("market").notNull(),
    selection: text("selection").notNull(),
    decimalOdds: doublePrecision("decimal_odds").notNull(),
    impliedProb: doublePrecision("implied_prob").notNull(),
    kind: text("kind").notNull().default("model"), // "live" | "model"
    fetchedAt: timestamp("fetched_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("odds_fixture_idx").on(t.fixtureId, t.market),
    index("odds_bookmaker_idx").on(t.bookmaker),
  ],
);

export const teamSeasonStats = pgTable(
  "team_season_stats",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id").notNull(),
    competitionCode: text("competition_code").notNull(),
    played: integer("played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    goalsFor: integer("goals_for").notNull().default(0),
    goalsAgainst: integer("goals_against").notNull().default(0),
    xgFor: doublePrecision("xg_for").notNull().default(0),
    xgAgainst: doublePrecision("xg_against").notNull().default(0),
    homePlayed: integer("home_played").notNull().default(0),
    homePoints: integer("home_points").notNull().default(0),
    homeGoalsFor: integer("home_goals_for").notNull().default(0),
    homeGoalsAgainst: integer("home_goals_against").notNull().default(0),
    awayPlayed: integer("away_played").notNull().default(0),
    awayPoints: integer("away_points").notNull().default(0),
    awayGoalsFor: integer("away_goals_for").notNull().default(0),
    awayGoalsAgainst: integer("away_goals_against").notNull().default(0),
    points: integer("points").notNull().default(0),
    position: integer("position").notNull().default(1),
    form: text("form").notNull().default(""), // "WWDLW" most recent last
    lastPlayedUtc: timestamp("last_played_utc", { withTimezone: true, mode: "date" }),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("team_stats_team_comp_idx").on(t.teamId, t.competitionCode),
    index("team_stats_comp_idx").on(t.competitionCode),
  ],
);

export const headToHead = pgTable(
  "head_to_head",
  {
    id: text("id").primaryKey(),
    homeTeamId: text("home_team_id").notNull(),
    awayTeamId: text("away_team_id").notNull(),
    meetings: integer("meetings").notNull().default(0),
    homeWins: integer("home_wins").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    awayWins: integer("away_wins").notNull().default(0),
    homeGoals: integer("home_goals").notNull().default(0),
    awayGoals: integer("away_goals").notNull().default(0),
    recent: jsonb("recent"), // [{date, home, away, hs, as}]
  },
  (t) => [uniqueIndex("h2h_pair_idx").on(t.homeTeamId, t.awayTeamId)],
);

export const predictionOutcomes = pgTable(
  "prediction_outcomes",
  {
    id: text("id").primaryKey(),
    fixtureId: text("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    market: text("market").notNull(),
    pick: text("pick").notNull(),
    confidence: doublePrecision("confidence").notNull().default(0),
    odds: doublePrecision("odds"),
    result: text("result").notNull(), // "win" | "loss"
    settledAt: timestamp("settled_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("outcomes_fixture_market_idx").on(t.fixtureId, t.market),
    index("outcomes_settled_idx").on(t.settledAt),
  ],
);

export const bookingLogs = pgTable(
  "booking_logs",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    bookmaker: text("bookmaker").notNull(), // sportybet | betway_gh | onexbet_gh
    region: text("region").notNull().default("gh"),
    shareUrl: text("share_url"),
    status: text("status").notNull().default("ok"), // ok | fallback
    selections: jsonb("selections").notNull(),
    totalOdds: doublePrecision("total_odds"),
    error: text("error"),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("booking_created_idx").on(t.createdAt), index("booking_ip_idx").on(t.ipHash)],
);

export const cacheEntries = pgTable(
  "cache_entries",
  {
    key: text("key").primaryKey(),
    payload: jsonb("payload").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("cache_expires_idx").on(t.expiresAt)],
);

export const modelParams = pgTable("model_params", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export type Competition = typeof competitions.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Fixture = typeof fixtures.$inferSelect;
export type Prediction = typeof predictions.$inferSelect;
export type OddsQuote = typeof oddsQuotes.$inferSelect;
export type TeamSeasonStat = typeof teamSeasonStats.$inferSelect;
export type HeadToHead = typeof headToHead.$inferSelect;
export type PredictionOutcome = typeof predictionOutcomes.$inferSelect;
export type BookingLog = typeof bookingLogs.$inferSelect;
