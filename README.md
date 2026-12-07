# KINSY PREDICTOR

Production-grade football prediction platform for Ghanaian bettors: a transparent
statistical model, Ghana-Time (GMT) fixtures, market odds, and bookable codes for
Ghana-facing bookmakers (SportyBet GH first, then 1xBet GH and Betway GH).

KINSY **never accepts stakes and never places a bet**. Booking codes are draft
slips the user loads and stakes themselves.

---

## 1. Scope (competitions)

Only these competitions are modelled. No domestic cups, no lower divisions.

| Type | Competition | Code | Teams |
| --- | --- | --- | --- |
| UEFA | UEFA Champions League | `UCL` | 36 |
| UEFA | UEFA Europa League | `UEL` | 36 |
| UEFA | UEFA Conference League | `UECL` | 36 |
| Domestic | Premier League (England) | `PL` | 20 |
| Domestic | Serie A (Italy) | `SA` | 20 |
| Domestic | La Liga (Spain) | `LL` | 20 |
| Domestic | Bundesliga (Germany) | `BL` | 18 |
| Domestic | Ligue 1 (France) | `FL1` | 18 |
| Domestic | Eredivisie (Netherlands) | `ED` | 18 |
| Domestic | Primeira Liga (Portugal) | `PTL` | 18 |
| Domestic | Süper Lig (Türkiye) | `SL` | 18 |

Adding a competition = one entry in `src/server/competitions.ts`.

**Time zone is non-negotiable:** every conversion goes through
`date-fns-tz` with `Africa/Accra` (`src/server/lib/time.ts`). The server clock is
never used. Fixture cards show the Ghana kick-off; match detail also shows the
venue's local time.

---

## 2. Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router, React Server Components), TypeScript, Tailwind CSS v4, mobile-first |
| Backend | Next.js route handlers organised as isolated modules (`src/server/prediction`, `src/server/bookmakers`, `src/server/odds`, `src/server/football-data`) |
| Database | PostgreSQL + Drizzle ORM (`src/db/schema.ts`) |
| Cache | 3-tier: process memory → Redis (optional, `REDIS_URL`) → PostgreSQL `cache_entries` |
| Tests | Vitest (`src/server/prediction/engine.test.ts`, 33 cases) |

> The brief suggested Fastify/NestJS + Prisma. This deployment target is a single
> Next.js + Drizzle runtime, so the backend lives in `src/server/**` as strictly
> separated modules with the same boundaries (prediction engine, booking-code
> service, odds aggregation, provider clients). Every module is framework-agnostic
> and can be lifted into a Fastify/Nest service unchanged; the Drizzle schema
> mirrors the requested Prisma models 1:1.

### Folder structure

```
src/
├── app/
│   ├── page.tsx                    # Dashboard (RSC): fixtures grouped by competition
│   ├── matches/[id]/page.tsx       # Match detail (RSC): stats, H2H, markets, table
│   ├── slip/page.tsx               # Bet slip builder + booking code flow
│   ├── accuracy/page.tsx           # Public accuracy tracker (30/90 days)
│   ├── method/page.tsx             # Model methodology + API contract
│   ├── api/
│   │   ├── fixtures/route.ts       # GET  /api/fixtures
│   │   ├── fixtures/[id]/route.ts  # GET  /api/fixtures/:id
│   │   ├── predict/route.ts        # POST /api/predict
│   │   ├── slip/generate-code/     # POST /api/slip/generate-code (rate limited)
│   │   ├── accuracy/route.ts       # GET  /api/accuracy
│   │   ├── competitions/route.ts   # GET  /api/competitions
│   │   ├── admin/seed/route.ts     # POST /api/admin/seed
│   │   ├── admin/sync/route.ts     # POST /api/admin/sync (football-data.org)
│   │   └── health/route.ts         # GET  /api/health
│   └── instrumentation.ts          # Boot-time seeding (non-blocking)
├── components/                     # Slip store, fixture card, markets, filters, icons
├── db/                             # Drizzle client + schema
└── server/
    ├── competitions.ts             # Covered scope, team rosters, strength priors
    ├── prediction/engine.ts        # Pure model (Poisson + Dixon-Coles)
    ├── prediction/input.ts         # Aggregates → model input (Bayesian shrinkage)
    ├── prediction/service.ts       # DB-backed prediction, odds derivation, settling
    ├── bookmakers/sportybet.ts     # pcUpcomingEvents + orders/share + mapping
    ├── bookmakers/convert.ts       # Betway/1xBet conversion + manual slip fallback
    ├── odds/service.ts             # Aggregation, best price, live sync, caching
    ├── football-data/client.ts     # Primary provider adapter (rate limited)
    ├── season/simulate.ts          # Reproducible synthetic season (resilience + history)
    ├── db/repository.ts            # Read models for pages/API
    ├── db/seed.ts                  # Idempotent seeding (once per Ghana day)
    └── lib/                        # time.ts, cache.ts, rate-limit.ts, rng.ts
```

---

## 3. Getting started

```bash
cp .env.example .env          # then fill in the keys you have
npm install
npx drizzle-kit push          # create the PostgreSQL schema
npm run dev                   # http://localhost:3000
```

First request (or server boot) seeds every competition automatically — around
2,000 fixtures, ~6,000 model predictions, settled history for the accuracy
tracker, team season stats (xG, splits, form), head-to-head records and
indicative market odds for the next 10 days.

### Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build / server |
| `npx drizzle-kit push` | Apply schema changes |
| `npx vitest run` | Prediction-engine unit tests (33 cases) |
| `npm run typecheck` | TypeScript check |
| `curl -X POST localhost:3000/api/admin/seed` | Force a re-seed |
| `curl -X POST localhost:3000/api/admin/sync` | Import real fixtures (needs `FOOTBALL_DATA_API_KEY`) |

### Required environment variables

See `.env.example`. Only `DATABASE_URL` is mandatory.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `FOOTBALL_DATA_API_KEY` | no | Real fixtures/standings; free tier = 10 req/min (locally enforced) |
| `ENABLE_LIVE_BOOKMAKER_CALLS` | no | Master switch for outbound bookmaker calls (`true` to enable) |
| `SPORTYBET_API_BASE` / `SPORTYBET_REGION` | no | Defaults `https://www.sportybet.com`, `gh` |
| `BETCODE_CONVERT_URL` / `BETCODE_CONVERT_TOKEN` | no | SportyBet → 1xBet GH / Betway GH code conversion |
| `STRIKER_API_KEY` / `LUMIFY_API_KEY` | no | Optional paid odds/xG providers |
| `REDIS_URL` | no | Shared cache + rate-limit state across instances |
| `SLIP_RATE_LIMIT` | no | Codes per minute per IP (default 10) |
| `ADMIN_TOKEN` | no | Protects `/api/admin/*` (empty = open, dev only) |

---

## 4. Prediction model

Hybrid statistical engine — no black-box API. `src/server/prediction/engine.ts` is
pure and unit-tested.

1. **Expected goals** — `λ_home = avgHomeGoals × attack × opponentDefense × homeAdvantage × multipliers`.
   Attack/defense strengths blend real goals with xG/xGA (60/40) and shrink toward
   the pre-season prior with weight `played / (played + 6)`.
2. **Multipliers** — recency-weighted form (last 10, geometric decay 0.82),
   home/away venue splits, league-position pressure, rest-day fatigue
   (1 day ×0.90, 2 days ×0.955, 3 days ×0.99, 4–6 days ×1.00).
3. **Score matrix** — bivariate Poisson 0–10 goals with the Dixon-Coles low-score
   correction (ρ = −0.07), normalised.
4. **Markets** — 1X2, Over/Under 1.5 / 2.5 / 3.5, BTTS, clean sheets, most likely
   scorelines.
5. **Head-to-head** — Laplace-smoothed, 2% weight per meeting, capped at 12%.
6. **Confidence** — `probability × (1 − 0.30 × normalised entropy) × (0.82 + 0.18 × data quality)`.
7. **Odds normalisation** — `fair = 1 / p`; per-bookmaker overround applied
   (SportyBet 5.5%, 1xBet 4.5%, Betway 7.5%) with a small deterministic jitter.
   These prices are labelled **Indicative**; live prices (when connected) are
   labelled **live** and cached 5 minutes.

Market columns in `predictions` follow the requested Prisma contract
(`homeProb` / `drawProb` / `awayProb`): for `OU25` they hold over/under, for
`BTTS` yes/no. The full distribution always lives in `detail` (JSONB).

### Fallback data (resilience)

Without provider keys, `src/server/season/simulate.ts` generates a reproducible
synthetic season per competition (seeded PRNG, keyed by competition + Ghana day):
92 days of settled history and ~21 days of upcoming fixtures, at least three
upcoming matches per competition. It uses the same expected-goals core, so the
accuracy tracker reports honest numbers about the deployed model rather than
fake marketing figures. `fixtures.source` records provenance
(`kinsy-simulation` / `football-data.org` / `sportybet-gh`).

---

## 5. Booking codes

### SportyBet Ghana (native)

```
GET  https://www.sportybet.com/api/gh/factsCenter/pcUpcomingEvents?sportId=sr:sport:1
POST https://www.sportybet.com/api/gh/orders/share
Headers: Content-Type: application/json, Current-Country: GH
Body:    { "selections": [{ "eventId", "marketId", "specifier": "", "outcomeId" }] }
→        { "data": { "shareCode", "shareURL" } }
Deep link: https://www.sportybet.com/gh/booking/{shareCode}
```

Flow: fetch upcoming events (cached 10 min) → map fixtures to `eventId` by
normalised team names + kick-off day → resolve `marketId` (1X2 = `1`, O/U 2.5 =
`14`, BTTS = `19`) and `outcomeId` → POST the share payload → return `code` +
deep link. No authentication, no staking, ever.

### Betway GH / 1xBet GH

Converted from the SportyBet code through a `@managebetcodes/mcp`-style service
when `BETCODE_CONVERT_URL` is configured. Otherwise the response contains a
complete **Manual Slip Summary** plus a *Copy selection details* button.

### Fallback behaviour (guaranteed)

If the endpoint is disabled, changed, blocked or slow (7s timeout), the API still
returns HTTP 200 with `ok: false`, a locally generated draft code prefixed
`KINSY`, an explanation, and the full manual slip. The user is never stranded.

### Abuse protection

`POST /api/slip/generate-code` is limited to `SLIP_RATE_LIMIT` (default 10)
requests/minute per hashed IP → HTTP 429 with `Retry-After`. IPs are stored
hashed (`sha256`), never raw. Every attempt is logged in `booking_logs`.

---

## 6. API contract

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/fixtures?date=YYYY-MM-DD&league=PL&confidence=45&includeFinished=true` | Ghana-day fixture board with predictions + best odds |
| GET | `/api/fixtures/:id` | Detailed stats, distributions, H2H, standings, prices |
| POST | `/api/predict` `{ matchId, market }` | Live model probabilities for one match/market |
| POST | `/api/slip/generate-code` `{ selections[], bookmaker }` | `{ code, url, live, manual, totalOdds }` |
| GET | `/api/accuracy?days=7\|30\|90` | Hit rate, ROI, per-market/competition/confidence splits, trend |
| GET | `/api/competitions` | Covered scope + provider status |
| GET | `/api/health` | DB ping, model build, seeded day, provider flags |
| POST | `/api/admin/seed` | Rebuild the offline season |
| POST | `/api/admin/sync` | Import football-data.org fixtures and recompute predictions |

Example:

```bash
curl 'localhost:3000/api/fixtures?date=2026-03-14&league=PL&confidence=40'
curl -X POST localhost:3000/api/slip/generate-code \
  -H 'Content-Type: application/json' \
  -d '{"bookmaker":"sportybet","selections":[{"fixtureId":"pl-arsenal-vs-chelsea-2026-03-14","market":"1X2","selection":"1","odds":1.85}]}'
```

---

## 7. Database schema

`competitions`, `teams`, `fixtures`, `predictions`, `odds_quotes`,
`team_season_stats`, `head_to_head`, `prediction_outcomes`, `booking_logs`,
`cache_entries`, `model_params`.

The three models from the brief map directly:

- `Fixture` → `fixtures` (adds xG, rest days, provenance, SportyBet mapping)
- `Prediction` → `predictions` (adds pick, model version, JSONB detail)
- `BookingLog` → `booking_logs` (adds status, share URL, hashed IP, total odds)

---

## 8. Tests

```bash
npx vitest run
```

33 assertions across the engine: Poisson PMF, Dixon-Coles τ corrections, score
matrix normalisation/symmetry, form weighting (recency decay), fatigue factors,
expected-goals multipliers and clamping, H2H blending and weight caps, entropy
and confidence bounds, fair-odds pricing, determinism, result settling for all
three markets, Bayesian shrinkage in `buildSideInput`, Ghana-Time day
resolution, and the score sampler.

---

## 9. Deployment

- **Vercel** for the Next.js app (frontend + API routes).
- **Railway / Render / Neon / Supabase** for PostgreSQL; set `DATABASE_URL`.
- Optional **Upstash/Redis** for `REDIS_URL` (shared cache + rate-limit state).
- Set `ENABLE_LIVE_BOOKMAKER_CALLS=true` only where outbound calls to
  sportybet.com are permitted and appropriate.
- `npx drizzle-kit push` runs the schema; seeding happens automatically on boot.

---

## 10. Legal

> This platform provides statistical analysis for informational purposes. It does
> not accept stakes or place bets. Betting involves risk. 18+ only. Play
> responsibly.

Generated codes are draft slips: always verify selections and odds on the
bookmaker's platform before staking.
