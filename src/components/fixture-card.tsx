"use client";

import Link from "next/link";
import { useState } from "react";

import { ArrowRightIcon, CheckIcon, InfoIcon, PlusIcon, SparkIcon } from "@/components/icons";
import { ConfidenceDial, ProbabilityBar } from "@/components/probability-bar";
import { useSlip, type SlipItem } from "@/components/slip-context";
import type { FixtureCard as FixtureCardData, PredictionSummary } from "@/server/db/repository";
import { SELECTION_LABEL, type Market, type Selection } from "@/server/prediction/engine";
import type { OddsEntry } from "@/server/odds/service";

const SHORT_SELECTION: Record<Selection, string> = {
  "1": "1",
  X: "X",
  "2": "2",
  OVER: "Over 2.5",
  UNDER: "Under 2.5",
  YES: "BTTS Yes",
  NO: "BTTS No",
};

function bestFor(odds: OddsEntry[], market: Market, selection: Selection): OddsEntry | null {
  const candidates = odds.filter(
    (entry) => entry.market === market && entry.selection === selection && entry.bookmaker !== "kinsy_fair",
  );
  if (candidates.length === 0) return null;
  return candidates.reduce((best, entry) => (entry.decimalOdds > best.decimalOdds ? entry : best));
}

function summaryFor(card: FixtureCardData, market: Market): PredictionSummary | undefined {
  return card.predictions.find((entry) => entry.market === market);
}

export function FixtureCard({ card }: { card: FixtureCardData }) {
  const { has, toggle, items } = useSlip();
  const [expanded, setExpanded] = useState(false);
  const headline = card.headline ?? undefined;

  const activeSelection = (market: Market): Selection | null =>
    items.find((item) => item.fixtureId === card.id && item.market === market)?.selection ?? null;
  const finished = card.status === "FINISHED";

  const makeItem = (market: Market, selection: Selection, odds: number, summary?: PredictionSummary): SlipItem => ({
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
    probability: summary
      ? summary.alternatives.find((entry) => entry.selection === selection)?.probability ?? summary.probability
      : 0,
    confidence: summary?.confidence ?? 0,
    eventId: card.sportybetEventId,
    marketId: card.sportybetMarketId,
    outcomeId: card.sportybetOutcomeIds?.[selection] ?? null,
  });

  const oddsButton = (market: Market, selection: Selection, label: string, summary?: PredictionSummary) => {
    const entry = bestFor(card.odds, market, selection);
    const active = has(card.id, market) && activeSelection(market) === selection;
    const probability = summary?.alternatives.find((item) => item.selection === selection)?.probability ?? 0;
    const edge = entry ? Math.round((probability * entry.decimalOdds - 1) * 1000) / 10 : 0;

    return (
      <button
        key={`${market}-${selection}`}
        type="button"
        disabled={finished}
        onClick={() => toggle(makeItem(market, selection, entry?.decimalOdds ?? 0, summary))}
        className={`group relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg border px-2 py-2 transition disabled:cursor-not-allowed disabled:opacity-50 ${
          active
            ? "border-gold-400 bg-gold-400/15"
            : "border-night-700 bg-night-850 hover:border-pitch-600 hover:bg-night-800"
        }`}
      >
        <span className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-mist-500">{label}</span>
        <span className={`num text-[1.02rem] font-bold leading-none ${active ? "text-gold-200" : "text-mist-100"}`}>
          {entry ? entry.decimalOdds.toFixed(2) : "—"}
        </span>
        <span className="flex items-center gap-1 text-[0.6rem] text-mist-700">
          {entry?.kind === "live" ? (
            <span className="text-pitch-400">live</span>
          ) : (
            <span className="text-gold-500">indicative</span>
          )}
          {edge > 5 && <span className="num text-pitch-400">+{edge}%</span>}
        </span>
        {active && <CheckIcon className="absolute right-1 top-1 h-3 w-3 text-gold-300" />}
      </button>
    );
  };

  const ou = summaryFor(card, "OU25");
  const btts = summaryFor(card, "BTTS");

  return (
    <article className="panel rise overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-night-700/60 bg-night-900/50 px-3 py-1.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 rounded border border-pitch-600/40 bg-pitch-600/12 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-pitch-300">
            {card.flag}
          </span>
          <span className="truncate text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-mist-300">
            {card.competitionName}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-[0.7rem]">
          {card.matchday ? <span className="num text-mist-700">MD{card.matchday}</span> : null}
          <span className="num font-bold text-gold-300">{card.kickoffGhanaTime}</span>
          <span className="text-[0.6rem] uppercase tracking-wider text-mist-700">GMT</span>
        </span>
      </div>

      <div className="p-3">
        <div className="flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[1.12rem] font-semibold uppercase leading-tight tracking-wide text-mist-100">
              {card.homeTeam}
            </p>
            <p className="mt-0.5 truncate font-display text-[1.12rem] font-semibold uppercase leading-tight tracking-wide text-mist-300">
              {card.awayTeam}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-center gap-1">
            {finished ? (
              <span className="num rounded-md border border-night-600 bg-night-850 px-2.5 py-1 text-lg font-bold text-mist-100">
                {card.homeScore}–{card.awayScore}
              </span>
            ) : (
              <span className="num rounded-md border border-pitch-600/40 bg-night-850 px-2.5 py-1 text-xs font-semibold text-pitch-300">
                {card.countdown}
              </span>
            )}
            {finished && card.homeXg !== null && card.awayXg !== null ? (
              <span className="num text-[0.62rem] uppercase tracking-wider text-mist-700">
                xG {card.homeXg.toFixed(2)}–{card.awayXg?.toFixed(2)}
              </span>
            ) : null}
          </div>
        </div>

        {card.venue ? (
          <p className="mt-2 truncate text-[0.68rem] text-mist-700">
            {card.venue}
            {card.venueLocal ? ` · ${card.venueLocal}` : ""}
          </p>
        ) : null}

        {headline ? (
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-mist-500">
                <SparkIcon className="h-3.5 w-3.5 text-gold-400" />
                Model pick
              </span>
              <span className="text-[0.72rem] font-semibold text-mist-200">
                {headline.pick === "1"
                  ? card.homeTeam
                  : headline.pick === "2"
                    ? card.awayTeam
                    : "Draw"}{" "}
                <span className="num text-gold-300">{(headline.probability * 100).toFixed(1)}%</span>
              </span>
            </div>
            <ProbabilityBar
              segments={[
                { label: "1 Home", value: headline.homeProb, tone: "pitch" },
                { label: "X Draw", value: headline.drawProb, tone: "mist" },
                { label: "2 Away", value: headline.awayProb, tone: "gold" },
              ]}
            />
            <div className="num mt-1 flex justify-between text-[0.62rem] uppercase tracking-wider text-mist-700">
              <span>1 · {(headline.homeProb * 100).toFixed(0)}%</span>
              <span>X · {(headline.drawProb * 100).toFixed(0)}%</span>
              <span>2 · {(headline.awayProb * 100).toFixed(0)}%</span>
            </div>
          </div>
        ) : null}

        <div className="mt-3 flex gap-2">
          {oddsButton("1X2", "1", "1", headline)}
          {oddsButton("1X2", "X", "X", headline)}
          {oddsButton("1X2", "2", "2", headline)}
        </div>

        {expanded && (
          <div className="rise mt-2 space-y-2">
            {ou ? <div className="flex gap-2">
              {oddsButton("OU25", "OVER", "Over 2.5", ou)}
              {oddsButton("OU25", "UNDER", "Under 2.5", ou)}
            </div> : null}
            {btts ? <div className="flex gap-2">
              {oddsButton("BTTS", "YES", "BTTS Yes", btts)}
              {oddsButton("BTTS", "NO", "BTTS No", btts)}
            </div> : null}
            <p className="text-[0.66rem] leading-relaxed text-mist-700">
              Rest days — {card.homeTeam.split(" ").slice(-1)[0]}: {card.homeRestDays ?? "—"} ·{" "}
              {card.awayTeam.split(" ").slice(-1)[0]}: {card.awayRestDays ?? "—"}
              {card.oddsAreIndicative
                ? " · Prices are model-derived (indicative), no live bookmaker feed connected."
                : " · Live bookmaker prices attached."}
            </p>
          </div>
        )}

        <div className="mt-3 flex items-center gap-2 border-t border-night-700/60 pt-3">
          {headline ? <ConfidenceDial value={headline.confidence} size={42} /> : null}
          <div className="min-w-0 flex-1">
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-mist-500">
              Confidence {headline ? `${(headline.confidence * 100).toFixed(0)}%` : "—"}
            </p>
            <p className="truncate text-[0.72rem] text-mist-300">
              xG projection <span className="num text-mist-100">{headline?.lambdaHome}</span> –{" "}
              <span className="num text-mist-100">{headline?.lambdaAway}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="btn btn-ghost !px-2.5 !py-1.5 text-[0.7rem]"
            aria-expanded={expanded}
          >
            <InfoIcon className="h-3.5 w-3.5" />
            {expanded ? "Less" : "Markets"}
          </button>
          <Link href={`/matches/${card.id}`} className="btn btn-pitch !px-2.5 !py-1.5 text-[0.7rem]">
            Detail
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>

        {headline && !finished ? (
          <button
            type="button"
            onClick={() => {
              const entry = bestFor(card.odds, "1X2", headline.pick);
              toggle(makeItem("1X2", headline.pick, entry?.decimalOdds ?? headline.fairOdds, headline));
            }}
            className={`btn mt-2 w-full text-[0.78rem] ${
              has(card.id, "1X2") ? "btn-pitch" : "btn-primary"
            }`}
          >
            {has(card.id, "1X2") ? <CheckIcon className="h-4 w-4" /> : <PlusIcon className="h-4 w-4" />}
            {has(card.id, "1X2")
              ? `In slip · ${SHORT_SELECTION[activeSelection("1X2") ?? headline.pick]}`
              : `Add model pick · ${SHORT_SELECTION[headline.pick]}`}
          </button>
        ) : null}
      </div>
    </article>
  );
}
