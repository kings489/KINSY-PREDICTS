"use client";

import { useState } from "react";

import { CheckIcon, PlusIcon } from "@/components/icons";
import { ProbabilityBar } from "@/components/probability-bar";
import { useSlip, type SlipItem } from "@/components/slip-context";
import type { FixtureCard, PredictionSummary } from "@/server/db/repository";
import { SELECTION_LABEL, type Market, type Selection } from "@/server/prediction/engine";
import type { OddsEntry } from "@/server/odds/service";

interface MarketRow {
  market: Market;
  title: string;
  options: { selection: Selection; label: string; probability: number; tone: "pitch" | "gold" | "mist" }[];
}

function buildRows(card: FixtureCard): MarketRow[] {
  const rows: MarketRow[] = [];
  const oneXTwo = card.predictions.find((entry) => entry.market === "1X2");
  const ou = card.predictions.find((entry) => entry.market === "OU25");
  const btts = card.predictions.find((entry) => entry.market === "BTTS");

  if (oneXTwo) {
    rows.push({
      market: "1X2",
      title: "Match result (1X2)",
      options: [
        { selection: "1", label: `${card.homeTeam} win`, probability: oneXTwo.homeProb, tone: "pitch" },
        { selection: "X", label: "Draw", probability: oneXTwo.drawProb, tone: "mist" },
        { selection: "2", label: `${card.awayTeam} win`, probability: oneXTwo.awayProb, tone: "gold" },
      ],
    });
  }
  if (ou) {
    rows.push({
      market: "OU25",
      title: "Over / Under 2.5 goals",
      options: [
        { selection: "OVER", label: "Over 2.5", probability: ou.homeProb, tone: "pitch" },
        { selection: "UNDER", label: "Under 2.5", probability: ou.drawProb, tone: "gold" },
      ],
    });
  }
  if (btts) {
    rows.push({
      market: "BTTS",
      title: "Both teams to score",
      options: [
        { selection: "YES", label: "Yes", probability: btts.homeProb, tone: "pitch" },
        { selection: "NO", label: "No", probability: btts.drawProb, tone: "gold" },
      ],
    });
  }
  return rows;
}

function summaryFor(card: FixtureCard, market: Market): PredictionSummary | undefined {
  return card.predictions.find((entry) => entry.market === market);
}

export function MatchMarkets({ card }: { card: FixtureCard }) {
  const { has, toggle, items } = useSlip();
  const [pending, setPending] = useState<Market | null>(null);
  const rows = buildRows(card);
  const finished = card.status === "FINISHED";

  const best = (market: Market, selection: Selection): OddsEntry | null => {
    const candidates = card.odds.filter(
      (entry) => entry.market === market && entry.selection === selection && entry.bookmaker !== "kinsy_fair",
    );
    return candidates.length
      ? candidates.reduce((top, entry) => (entry.decimalOdds > top.decimalOdds ? entry : top))
      : null;
  };

  const inSlip = (market: Market) => items.find((item) => item.fixtureId === card.id && item.market === market);

  const toItem = (market: Market, selection: Selection, odds: number): SlipItem => {
    const summary = summaryFor(card, market);
    return {
      fixtureId: card.id,
      competitionCode: card.competitionCode,
      competitionName: card.competitionName,
      homeTeam: card.homeTeam,
      awayTeam: card.awayTeam,
      kickoffGhana: card.kickoffGhana,
      kickoffUtc: card.kickoffUtc,
      market,
      selection,
      selectionLabel: SELECTION_LABEL[selection] ?? selection,
      marketLabel: summary?.marketLabel ?? market,
      odds: Math.round(odds * 100) / 100,
      probability:
        summary?.alternatives.find((entry) => entry.selection === selection)?.probability ?? summary?.probability ?? 0,
      confidence: summary?.confidence ?? 0,
      eventId: card.sportybetEventId,
      marketId: card.sportybetMarketId,
      outcomeId: card.sportybetOutcomeIds?.[selection] ?? null,
    };
  };

  return (
    <div className="space-y-3">
      {rows.map((row) => {
        const summary = summaryFor(card, row.market);
        const active = inSlip(row.market);
        return (
          <div key={row.market} className="panel-flat p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
                {row.title}
              </h3>
              {summary ? (
                <span className="chip !text-gold-300">
                  Model pick · {summary.pickLabel} · {(summary.probability * 100).toFixed(1)}%
                </span>
              ) : null}
            </div>

            <div className="mt-2.5">
              <ProbabilityBar segments={row.options.map((option) => ({ label: option.label, value: option.probability, tone: option.tone }))} />
            </div>

            <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${row.options.length}, minmax(0, 1fr))` }}>
              {row.options.map((option) => {
                const entry = best(row.market, option.selection);
                const isActive = active?.selection === option.selection;
                const edge = entry ? Math.round((option.probability * entry.decimalOdds - 1) * 1000) / 10 : 0;
                return (
                  <button
                    key={option.selection}
                    type="button"
                    disabled={finished}
                    onClick={() => {
                      setPending(row.market);
                      toggle(toItem(row.market, option.selection, entry?.decimalOdds ?? 0));
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left transition disabled:opacity-50 ${
                      isActive
                        ? "border-gold-400 bg-gold-400/12"
                        : "border-night-700 bg-night-850 hover:border-pitch-600"
                    }`}
                  >
                    <span className="block truncate text-[0.7rem] font-semibold uppercase tracking-wider text-mist-500">
                      {option.label}
                    </span>
                    <span className="num mt-0.5 flex items-baseline gap-1.5">
                      <span className={`text-lg font-bold ${isActive ? "text-gold-200" : "text-mist-100"}`}>
                        {entry ? entry.decimalOdds.toFixed(2) : "—"}
                      </span>
                      <span className="text-[0.68rem] text-mist-500">
                        {(option.probability * 100).toFixed(0)}%
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[0.6rem] uppercase tracking-wider">
                      {entry?.kind === "live" ? (
                        <span className="text-pitch-400">{entry.bookmakerName} · live</span>
                      ) : (
                        <span className="text-gold-500">indicative</span>
                      )}
                      {edge > 5 ? <span className="num ml-1 text-pitch-400">+{edge}% EV</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-2 flex items-center gap-1.5 text-[0.7rem] text-mist-500">
              {active ? (
                <>
                  <CheckIcon className="h-3.5 w-3.5 text-pitch-400" />
                  In slip — tap again to remove
                </>
              ) : (
                <>
                  <PlusIcon className="h-3.5 w-3.5" />
                  {finished ? "Match played — selections locked" : "Tap a price to add it to your booking slip"}
                </>
              )}
              {pending === row.market && has(card.id, row.market) ? null : null}
            </p>
          </div>
        );
      })}
    </div>
  );
}
