import type { Metadata } from "next";
import Link from "next/link";

import { ArrowRightIcon, BallIcon, ChartIcon, InfoIcon, ShieldIcon, TicketIcon } from "@/components/icons";
import { COMPETITIONS } from "@/server/competitions";
import { MODEL_VERSION, RHO } from "@/server/prediction/engine";

export const metadata: Metadata = {
  title: "How the model works · KINSY PREDICTOR",
  description:
    "The KINSY hybrid statistical model: expected goals, Dixon-Coles correction, form weighting, H2H blending, odds normalisation and booking-code generation.",
};

const STAGES = [
  {
    title: "1 · Expected goals core",
    body: "Each side carries an attack and a defense strength relative to its competition average. Expected goals = competition home/away scoring average × blended attack × opponent defense × home advantage. Attack and defense strengths blend real goals with expected goals (xG / xGA) at a 60/40 split, then shrink toward the pre-season prior with a Bayesian weight (played / (played + 6)) so three lucky results cannot hijack the model.",
  },
  {
    title: "2 · Multipliers",
    body: "Recency-weighted form (last 10 matches, geometric decay 0.82, so the last five dominate), venue splits (home scoring rate vs overall, away conceding rate vs overall), league-position pressure, and rest-day fatigue: 1 day rest = ×0.90, 2 days = ×0.955, 3 days = ×0.99, 4–6 days = ×1.00, very long breaks lose a little sharpness.",
  },
  {
    title: "3 · Score matrix",
    body: `A bivariate Poisson grid (0–10 goals per side) is corrected with the Dixon-Coles low-score adjustment (ρ = ${RHO}) which fixes the systematic bias plain Poisson has on 0-0, 1-0, 0-1 and 1-1. The matrix is normalised and aggregated into 1X2, Over/Under 1.5 / 2.5 / 3.5, BTTS and clean-sheet probabilities.`,
  },
  {
    title: "4 · Head-to-head blend",
    body: "Previous meetings (Laplace-smoothed) pull the 1X2 distribution toward history with a weight of 2% per meeting, capped at 12%. A long-standing bogey team matters; two meetings from five years ago barely do.",
  },
  {
    title: "5 · Confidence",
    body: "Confidence = winning probability × (1 − 0.30 × normalised entropy) × (0.82 + 0.18 × data quality). Entropy punishes coin-flip games; data quality rises with form length and number of previous meetings. It is the number the dashboard filter uses.",
  },
  {
    title: "6 · Odds normalisation",
    body: "Model probabilities are inverted into fair decimal odds (1 / p). Each bookmaker's typical overround is applied — SportyBet GH 5.5%, 1xBet GH 4.5%, Betway GH 7.5% — plus a small deterministic per-market jitter. Those prices are labelled Indicative. When a live feed is connected, real prices replace them and are labelled live and cached for five minutes.",
  },
];

export default function MethodPage() {
  return (
    <div className="space-y-5">
      <section className="panel p-4 sm:p-6">
        <p className="flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.22em] text-gold-400">
          <BallIcon className="h-4 w-4" /> Method · {MODEL_VERSION}
        </p>
        <h1 className="mt-2 max-w-3xl font-display text-[2rem] font-bold uppercase leading-[0.95] tracking-tight text-mist-100 sm:text-[2.7rem]">
          A transparent hybrid model, not a black box
        </h1>
        <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-mist-300">
          KINSY runs its own statistical engine. External providers supply fixtures, results and
          market prices; they never supply the prediction. If every odds feed fails, the fixture list
          and the model keep working — that resilience is a design requirement, not an accident.
        </p>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        {STAGES.map((stage) => (
          <div key={stage.title} className="panel-flat p-4">
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-gold-300">
              {stage.title}
            </h2>
            <p className="mt-1.5 text-[0.82rem] leading-relaxed text-mist-300">{stage.body}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="panel p-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
            <ChartIcon className="h-4 w-4 text-pitch-400" /> Covered competitions
          </h2>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {COMPETITIONS.map((competition) => (
              <li
                key={competition.code}
                className="flex items-center justify-between rounded-lg border border-night-700 bg-night-850 px-2.5 py-1.5 text-[0.78rem]"
              >
                <span className="truncate text-mist-200">{competition.name}</span>
                <span className="num ml-2 shrink-0 text-[0.66rem] uppercase tracking-wider text-mist-700">
                  {competition.country} · {competition.teams.length}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.74rem] leading-relaxed text-mist-500">
            Domestic cups and lower divisions are deliberately excluded. Every kick-off is resolved
            through the IANA zone <span className="num text-mist-300">Africa/Accra</span> — never the
            server clock — and the venue&apos;s local time is shown alongside it.
          </p>
        </div>

        <div className="panel p-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
            <TicketIcon className="h-4 w-4 text-gold-400" /> Booking codes
          </h2>
          <p className="mt-2 text-[0.82rem] leading-relaxed text-mist-300">
            SportyBet has no public developer API. Its web app uses an internal share endpoint —{" "}
            <span className="num text-mist-100">POST /api/gh/orders/share</span> with a{" "}
            <span className="num text-mist-100">Current-Country: GH</span> header — which returns a{" "}
            <span className="num text-mist-100">shareCode</span>. Upcoming events come from{" "}
            <span className="num text-mist-100">/api/gh/factsCenter/pcUpcomingEvents</span> and are
            matched to our fixtures by team name and kick-off day, giving us the eventId, marketId and
            outcomeId a slip needs.
          </p>
          <ul className="mt-3 space-y-1.5 text-[0.78rem] text-mist-300">
            <li className="flex gap-2">
              <span className="text-gold-500">›</span> Betway GH and 1xBet GH go through a conversion
              layer when a converter service is configured.
            </li>
            <li className="flex gap-2">
              <span className="text-gold-500">›</span> If any step fails you still get a complete
              manual slip summary and a &quot;Copy selection details&quot; button.
            </li>
            <li className="flex gap-2">
              <span className="text-gold-500">›</span> The endpoint is rate limited to 10 codes per
              minute per IP and never sends credentials or stakes.
            </li>
          </ul>
        </div>
      </section>

      <section className="panel p-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
          <InfoIcon className="h-4 w-4 text-pitch-400" /> API contract
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[0.78rem]">
            <thead>
              <tr className="text-[0.62rem] uppercase tracking-[0.14em] text-mist-500">
                <th className="pb-1.5 text-left font-bold">Method</th>
                <th className="pb-1.5 text-left font-bold">Endpoint</th>
                <th className="pb-1.5 text-left font-bold">Description</th>
              </tr>
            </thead>
            <tbody className="text-mist-200">
              {[
                ["GET", "/api/fixtures", "date (Ghana day key), league, confidence, includeFinished"],
                ["GET", "/api/fixtures/:id", "Full statistical breakdown, markets and prices"],
                ["POST", "/api/predict", "{ matchId, market } → live model probabilities"],
                ["POST", "/api/slip/generate-code", "{ selections[], bookmaker } → code, url, manual slip"],
                ["GET", "/api/accuracy", "days=7|30|90 hit rate, ROI, per-market splits"],
                ["GET", "/api/competitions", "Covered scope and provider status"],
                ["POST", "/api/admin/sync", "football-data.org import + prediction recompute"],
                ["POST", "/api/admin/seed", "Rebuild the resilient offline season"],
              ].map(([method, endpoint, description]) => (
                <tr key={endpoint} className="border-t border-night-800">
                  <td className="py-1.5 pr-2">
                    <span className="rounded border border-pitch-600/40 bg-pitch-600/10 px-1.5 py-0.5 text-[0.64rem] font-bold uppercase tracking-wider text-pitch-300">
                      {method}
                    </span>
                  </td>
                  <td className="num py-1.5 pr-2 text-mist-100">{endpoint}</td>
                  <td className="py-1.5 text-mist-500">{description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel-flat flex items-start gap-3 p-4">
        <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-clay-400" />
        <div>
          <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
            Limitations &amp; responsible use
          </h2>
          <p className="mt-1 text-[0.8rem] leading-relaxed text-mist-300">
            Injuries, suspensions, weather, referee assignments and motivation are not modelled. When
            no live provider key is configured, fixtures come from a reproducible synthetic season so
            the product stays demonstrable and the accuracy tracker stays honest about what it
            measured. This platform provides statistical analysis for informational purposes. It does
            not accept stakes or place bets. Betting involves risk. 18+ only. Play responsibly.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/" className="btn btn-primary text-xs">
              Today&apos;s fixtures <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link href="/accuracy" className="btn btn-ghost text-xs">
              Accuracy tracker
            </Link>
            <Link href="/slip" className="btn btn-ghost text-xs">
              Build a booking code
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
