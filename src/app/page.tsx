import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { BoardFilters } from "@/components/board-filters";
import { FixtureCard } from "@/components/fixture-card";
import { ArrowRightIcon, ChartIcon, InfoIcon, PitchIcon, SparkIcon, TicketIcon } from "@/components/icons";
import { COMPETITION_BY_CODE, COMPETITION_ORDER, COMPETITIONS } from "@/server/competitions";
import { getAccuracy, getDayBoard } from "@/server/db/repository";
import {
  addDaysToKey,
  dayLabel,
  formatGhana,
  ghanaDayBounds,
  isValidDayKey,
  todayGhanaKey,
} from "@/server/lib/time";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Today's predictions · KINSY PREDICTOR",
  description:
    "Model predictions, confidence and market odds for the UEFA competitions and Europe's top leagues. Kick-off times in Ghana Time (GMT).",
};

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function StatTile({
  label,
  value,
  hint,
  tone = "mist",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "gold" | "pitch" | "mist";
}) {
  const valueTone = tone === "gold" ? "text-gold-300" : tone === "pitch" ? "text-pitch-400" : "text-mist-100";
  return (
    <div className="panel-flat px-3 py-2.5">
      <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-mist-500">{label}</p>
      <p className={`num mt-1 font-display text-2xl font-bold leading-none ${valueTone}`}>{value}</p>
      {hint ? <p className="mt-1 text-[0.68rem] text-mist-700">{hint}</p> : null}
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const today = todayGhanaKey();
  const requested = param(params.date);
  const explicitDate = isValidDayKey(requested);
  const dayKey = explicitDate ? requested : today;
  const league = param(params.league);
  const confidence = Number(param(params.confidence) ?? "0") || 0;
  const includeFinished = param(params.finished) === "1";

  const [board, accuracy] = await Promise.all([
    getDayBoard({ dayKey, league, minConfidence: confidence, includeFinished, autoAdvance: !explicitDate }),
    getAccuracy(30),
  ]);

  // Today + the next 6 days, generated from the current Ghana-Time date, e.g. "Mon 09".
  const dayOptions = Array.from({ length: 7 }, (_, offset) => {
    const key = addDaysToKey(today, offset);
    return {
      key,
      label: formatGhana(ghanaDayBounds(key).start, "EEE dd"),
      isToday: offset === 0,
    };
  });

  // The sample-data notice depends only on the API key, never on how many matches came back.
  const showSampleBanner = !process.env.FOOTBALL_DATA_API_KEY?.trim();

  const competitions = COMPETITION_ORDER.map((code) => {
    const meta = COMPETITION_BY_CODE.get(code)!;
    return { code, name: meta.name, flag: meta.flag };
  });

  const allFixtures = board.groups.flatMap((group) => group.fixtures);
  const upcoming = allFixtures.filter((fixture) => fixture.status === "SCHEDULED");
  const topPick = [...upcoming].sort(
    (a, b) => (b.headline?.confidence ?? 0) - (a.headline?.confidence ?? 0),
  )[0];
  const valuePick = [...upcoming].sort(
    (a, b) => Math.max(...b.bestPrices.map((price) => price.edge)) - Math.max(...a.bestPrices.map((price) => price.edge)),
  )[0];

  const now = new Date();

  return (
    <div className="space-y-5">
      <section className="panel relative overflow-hidden p-4 sm:p-6">
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-[0.16]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, rgba(78,224,143,0.5) 0 1px, transparent 1px 34px)",
          }}
        />
        <div className="relative">
          <p className="flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.24em] text-gold-400">
            <PitchIcon className="h-4 w-4" />
            Ghana Time · {formatGhana(now, "EEEE d MMMM yyyy · HH:mm")} GMT
          </p>
          <h1 className="mt-2 max-w-2xl font-display text-[2.1rem] font-bold uppercase leading-[0.95] tracking-tight text-mist-100 sm:text-[2.9rem]">
            Every covered match, modelled <span className="text-pitch-400">before kick-off</span>
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-mist-300">
            {COMPETITIONS.length} competitions · UEFA Champions League, Europa League, Conference
            League and the top flights of England, Italy, Spain, Germany, France, the Netherlands,
            Portugal and Türkiye. Probabilities come from KINSY&apos;s own Dixon-Coles engine — form,
            xG, home/away splits, head-to-head, table position and rest days.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <StatTile
              label="30-day hit rate"
              value={`${accuracy.overall.hitRate.toFixed(1)}%`}
              hint={`${accuracy.overall.wins} of ${accuracy.overall.total} settled picks`}
              tone="pitch"
            />
            <StatTile
              label="Flat-stake ROI"
              value={`${accuracy.overall.roi > 0 ? "+" : ""}${accuracy.overall.roi.toFixed(1)}%`}
              hint={`Avg odds ${accuracy.overall.avgOdds.toFixed(2)}`}
              tone={accuracy.overall.roi >= 0 ? "gold" : "mist"}
            />
            <StatTile
              label={dayLabel(dayKey, now)}
              value={String(board.total)}
              hint={league ? COMPETITION_BY_CODE.get(league)?.name ?? league : "Matches on the board"}
            />
            <StatTile
              label="Confidence filter"
              value={`${confidence}%`}
              hint={includeFinished ? "Including played matches" : "Upcoming matches only"}
            />
          </div>
        </div>
      </section>

      <Suspense fallback={<div className="panel h-16 animate-pulse" />}>
        <BoardFilters dayOptions={dayOptions} competitions={competitions} />
      </Suspense>

      {showSampleBanner ? (
        <div className="panel-flat flex items-start gap-2 border-gold-400/30 p-3">
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
          <p className="text-[0.78rem] leading-relaxed text-mist-300">
            <span className="font-semibold text-gold-300">Sample fixtures shown.</span> Add{" "}
            <code className="num text-gold-300">FOOTBALL_DATA_API_KEY</code> to your environment to load
            real fixtures.
          </p>
        </div>
      ) : null}

      {board.autoAdvanced ? (
        <div className="panel-flat flex items-start gap-2 border-gold-400/30 p-3">
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
          <p className="text-[0.78rem] leading-relaxed text-mist-300">
            No covered competition kicks off in Ghana on {dayLabel(dayKey, now)} any more — showing
            the next match day, <span className="font-semibold text-gold-300">{dayLabel(board.dayKey, now)}</span>{" "}
            ({board.total} fixture{board.total === 1 ? "" : "s"}). Use the day chips above to browse
            any date.
          </p>
        </div>
      ) : null}

      {topPick ? (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="panel-flat flex items-start gap-3 p-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gold-400/40 bg-gold-400/10">
              <SparkIcon className="h-5 w-5 text-gold-300" />
            </span>
            <div className="min-w-0">
              <p className="text-[0.64rem] font-bold uppercase tracking-[0.18em] text-gold-400">
                Strongest model pick · {dayLabel(dayKey, now)}
              </p>
              <p className="mt-0.5 truncate font-display text-lg font-semibold uppercase text-mist-100">
                {topPick.homeTeam} v {topPick.awayTeam}
              </p>
              <p className="mt-0.5 text-[0.78rem] text-mist-300">
                {topPick.headline?.pickLabel} ·{" "}
                <span className="num text-pitch-300">
                  {((topPick.headline?.probability ?? 0) * 100).toFixed(1)}%
                </span>{" "}
                · confidence{" "}
                <span className="num text-gold-300">
                  {((topPick.headline?.confidence ?? 0) * 100).toFixed(0)}%
                </span>{" "}
                · {topPick.kickoffGhanaTime} GMT
              </p>
              <Link
                href={`/matches/${topPick.id}`}
                className="mt-2 inline-flex items-center gap-1.5 text-[0.74rem] font-bold uppercase tracking-wider text-gold-300 hover:text-gold-200"
              >
                Open breakdown <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="panel-flat flex items-start gap-3 p-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-pitch-600/40 bg-pitch-500/10">
              <TicketIcon className="h-5 w-5 text-pitch-300" />
            </span>
            <div className="min-w-0">
              <p className="text-[0.64rem] font-bold uppercase tracking-[0.18em] text-pitch-400">
                Best value on the board
              </p>
              <p className="mt-0.5 truncate font-display text-lg font-semibold uppercase text-mist-100">
                {valuePick.homeTeam} v {valuePick.awayTeam}
              </p>
              <p className="mt-0.5 text-[0.78rem] text-mist-300">
                {valuePick.bestPrices
                  .filter((price) => price.odds > 0)
                  .sort((a, b) => b.edge - a.edge)[0]
                  ? `${valuePick.bestPrices.filter((p) => p.odds > 0).sort((a, b) => b.edge - a.edge)[0].selection} @ ${
                      valuePick.bestPrices.filter((p) => p.odds > 0).sort((a, b) => b.edge - a.edge)[0].odds.toFixed(2)
                    } — model edge ${
                      valuePick.bestPrices.filter((p) => p.odds > 0).sort((a, b) => b.edge - a.edge)[0].edge.toFixed(1)
                    }%`
                  : "No prices attached yet"}
              </p>
              <Link
                href="/slip"
                className="mt-2 inline-flex items-center gap-1.5 text-[0.74rem] font-bold uppercase tracking-wider text-mist-300 hover:text-gold-300"
              >
                Build a booking code <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className="space-y-5">
        {board.groups.map((group) => (
          <div key={group.competitionCode}>
            <div className="mb-2.5 flex items-center gap-2.5">
              <span className="flex h-7 items-center rounded-md border border-night-600 bg-night-850 px-2 font-display text-[0.78rem] font-bold uppercase tracking-[0.16em] text-gold-300">
                {group.flag}
              </span>
              <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
                {group.competitionName}
              </h2>
              <span className="text-[0.7rem] uppercase tracking-wider text-mist-700">{group.country}</span>
              <span className="num ml-auto rounded-full border border-night-700 px-2 py-0.5 text-[0.68rem] text-mist-500">
                {group.fixtures.length}
              </span>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              {group.fixtures.map((fixture) => (
                <FixtureCard key={fixture.id} card={fixture} />
              ))}
            </div>
          </div>
        ))}

        {board.groups.length === 0 ? (
          <div className="panel p-8 text-center">
            <ChartIcon className="mx-auto h-8 w-8 text-mist-700" />
            <p className="mt-3 font-display text-xl uppercase tracking-wide text-mist-200">
              No fixtures match those filters
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-mist-500">
              {dayLabel(dayKey, now)} has no {league ? COMPETITION_BY_CODE.get(league)?.name : "covered"}{" "}
              matches above {confidence}% confidence. Try another day, lower the confidence threshold,
              or include already-played matches.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/" className="btn btn-primary text-xs">
                Reset filters
              </Link>
              <Link href={`/matches/${allFixtures[0]?.id ?? ""}`} className="btn btn-ghost text-xs">
                Browse match detail
              </Link>
            </div>
          </div>
        ) : null}
      </section>

      <section className="panel-flat p-4">
        <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
          Odds labelling
        </h3>
        <p className="mt-1.5 text-[0.8rem] leading-relaxed text-mist-300">
          Prices tagged <span className="font-semibold text-pitch-400">live</span> come from a
          connected Ghana-facing bookmaker feed (SportyBet GH first, then 1xBet GH and Betway GH) and
          are cached for five minutes. Prices tagged{" "}
          <span className="font-semibold text-gold-400">indicative</span> are normalised from the
          model&apos;s own probabilities with each bookmaker&apos;s typical overround applied — use
          them as a reference, then confirm on the bookmaker&apos;s app before staking.
        </p>
      </section>
    </div>
  );
}
