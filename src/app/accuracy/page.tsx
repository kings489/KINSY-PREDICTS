import type { Metadata } from "next";
import Link from "next/link";

import { ChartIcon, CheckIcon, CrossIcon, InfoIcon, ShieldIcon, SparkIcon } from "@/components/icons";
import { getAccuracy, type AccuracyBucket } from "@/server/db/repository";
import { formatGhana } from "@/server/lib/time";
import { MODEL_VERSION } from "@/server/prediction/engine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model accuracy tracker · KINSY PREDICTOR",
  description:
    "Public hit-rate, ROI and per-market performance for the KINSY prediction model over the last 30 and 90 days.",
};

function BucketTable({ title, buckets }: { title: string; buckets: AccuracyBucket[] }) {
  return (
    <div className="panel p-4">
      <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">{title}</h3>
      <div className="mt-2.5 overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-[0.8rem]">
          <thead>
            <tr className="text-[0.62rem] uppercase tracking-[0.14em] text-mist-500">
              <th className="pb-1.5 text-left font-bold">Segment</th>
              <th className="pb-1.5 text-right font-bold">Picks</th>
              <th className="pb-1.5 text-right font-bold">Won</th>
              <th className="pb-1.5 text-right font-bold">Hit rate</th>
              <th className="pb-1.5 text-right font-bold">Avg odds</th>
              <th className="pb-1.5 text-right font-bold">ROI</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => (
              <tr key={bucket.key} className="border-t border-night-800 text-mist-200">
                <td className="max-w-[220px] truncate py-2 pr-2 font-semibold">{bucket.label}</td>
                <td className="num py-2 text-right">{bucket.total}</td>
                <td className="num py-2 text-right text-pitch-300">{bucket.wins}</td>
                <td className="py-2 text-right">
                  <span className="num inline-flex items-center gap-2">
                    <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-night-700 sm:block">
                      <span
                        className={`block h-full ${bucket.hitRate >= 55 ? "bg-pitch-500" : bucket.hitRate >= 45 ? "bg-gold-400" : "bg-clay-500"}`}
                        style={{ width: `${Math.min(bucket.hitRate, 100)}%` }}
                      />
                    </span>
                    {bucket.hitRate.toFixed(1)}%
                  </span>
                </td>
                <td className="num py-2 text-right text-mist-300">{bucket.avgOdds.toFixed(2)}</td>
                <td
                  className={`num py-2 text-right font-bold ${bucket.roi >= 0 ? "text-pitch-300" : "text-clay-400"}`}
                >
                  {bucket.roi > 0 ? "+" : ""}
                  {bucket.roi.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TrendChart({ points }: { points: { dayKey: string; total: number; wins: number; hitRate: number }[] }) {
  const data = points.slice(-21);
  if (data.length === 0) return <p className="text-sm text-mist-500">No settled predictions yet.</p>;
  const max = Math.max(...data.map((point) => point.total), 1);
  return (
    <div className="mt-3">
      <div className="flex h-28 items-end gap-1">
        {data.map((point) => {
          const height = (point.total / max) * 100;
          const winHeight = point.total > 0 ? (point.wins / point.total) * height : 0;
          return (
            <div key={point.dayKey} className="group relative flex flex-1 flex-col justify-end" title={`${point.dayKey} · ${point.hitRate.toFixed(0)}% of ${point.total}`}>
              <div className="relative w-full rounded-t bg-night-700" style={{ height: `${height}%` }}>
                <div
                  className="absolute inset-x-0 bottom-0 rounded-t bg-pitch-500"
                  style={{ height: `${(winHeight / Math.max(height, 0.001)) * 100}%` }}
                />
              </div>
              <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded border border-night-600 bg-night-900 px-1.5 py-0.5 text-[0.62rem] text-mist-200 group-hover:block">
                {point.dayKey.slice(5)} · {point.hitRate.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[0.62rem] uppercase tracking-wider text-mist-700">
        <span>{data[0].dayKey.slice(5)}</span>
        <span>Green = won · grey = lost</span>
        <span>{data[data.length - 1].dayKey.slice(5)}</span>
      </div>
    </div>
  );
}

export default async function AccuracyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = typeof params.days === "string" ? Number(params.days) : 30;
  const days = [7, 30, 90].includes(raw) ? raw : 30;
  const report = await getAccuracy(days);

  return (
    <div className="space-y-5">
      <section className="panel p-4 sm:p-6">
        <p className="flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.22em] text-gold-400">
          <ChartIcon className="h-4 w-4" /> Public accuracy tracker · build {MODEL_VERSION}
        </p>
        <h1 className="mt-2 font-display text-[2rem] font-bold uppercase leading-none tracking-tight text-mist-100 sm:text-[2.6rem]">
          We publish the misses too
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist-300">
          Every stored pick is settled against the actual result and reported here — no cherry-picked
          streaks, no deleted losers. Settled {formatGhana(new Date(), "d MMM yyyy · HH:mm")} GMT.
        </p>

        <div className="mt-4 flex gap-2">
          {[7, 30, 90].map((option) => (
            <Link
              key={option}
              href={`/accuracy?days=${option}`}
              className={`rounded-lg border px-3 py-1.5 text-[0.76rem] font-bold uppercase tracking-wider transition ${
                days === option
                  ? "border-gold-400 bg-gold-400/15 text-gold-200"
                  : "border-night-700 bg-night-850 text-mist-300 hover:border-pitch-600"
              }`}
            >
              Last {option} days
            </Link>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="panel-flat px-3 py-3">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-mist-500">Hit rate</p>
            <p className="num mt-1 font-display text-3xl font-bold leading-none text-pitch-400">
              {report.overall.hitRate.toFixed(1)}%
            </p>
            <p className="mt-1 text-[0.66rem] text-mist-700">
              {report.overall.wins} won / {report.overall.total - report.overall.wins} lost
            </p>
          </div>
          <div className="panel-flat px-3 py-3">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-mist-500">Flat-stake ROI</p>
            <p
              className={`num mt-1 font-display text-3xl font-bold leading-none ${
                report.overall.roi >= 0 ? "text-gold-300" : "text-clay-400"
              }`}
            >
              {report.overall.roi > 0 ? "+" : ""}
              {report.overall.roi.toFixed(1)}%
            </p>
            <p className="mt-1 text-[0.66rem] text-mist-700">1 unit per pick, model fair odds</p>
          </div>
          <div className="panel-flat px-3 py-3">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-mist-500">Average odds</p>
            <p className="num mt-1 font-display text-3xl font-bold leading-none text-mist-100">
              {report.overall.avgOdds.toFixed(2)}
            </p>
            <p className="mt-1 text-[0.66rem] text-mist-700">Across all settled markets</p>
          </div>
          <div className="panel-flat px-3 py-3">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-mist-500">Settled picks</p>
            <p className="num mt-1 font-display text-3xl font-bold leading-none text-mist-100">
              {report.overall.total}
            </p>
            <p className="mt-1 text-[0.66rem] text-mist-700">Window: last {report.days} days</p>
          </div>
        </div>
      </section>

      <section className="panel p-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
          <SparkIcon className="h-4 w-4 text-gold-400" /> Daily hit volume
        </h2>
        <TrendChart points={report.trend} />
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <BucketTable title="By market" buckets={report.byMarket} />
        <BucketTable title="By confidence band" buckets={report.byConfidence} />
      </section>

      <BucketTable title="By competition" buckets={report.byCompetition} />

      <section className="panel p-4">
        <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
          Recently settled picks
        </h2>
        <ul className="mt-3 divide-y divide-night-800">
          {report.recent.map((entry, index) => (
            <li key={`${entry.fixtureId}-${entry.market}-${index}`} className="flex items-center gap-3 py-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                  entry.result === "win"
                    ? "border-pitch-600/50 bg-pitch-500/12 text-pitch-300"
                    : "border-clay-500/40 bg-clay-500/10 text-clay-400"
                }`}
              >
                {entry.result === "win" ? <CheckIcon className="h-4 w-4" /> : <CrossIcon className="h-3.5 w-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/matches/${entry.fixtureId}`} className="block truncate text-[0.86rem] font-semibold text-mist-100 hover:text-gold-300">
                  {entry.homeTeam} {entry.score} {entry.awayTeam}
                </Link>
                <p className="truncate text-[0.7rem] text-mist-500">
                  {entry.competitionCode} · {entry.pickLabel} · confidence {entry.confidence.toFixed(0)}%
                </p>
              </div>
              <span className="num shrink-0 text-[0.7rem] uppercase tracking-wider text-mist-700">
                {entry.settledGhana}
              </span>
            </li>
          ))}
        </ul>
        {report.recent.length === 0 ? (
          <p className="mt-3 text-sm text-mist-500">No settled picks in this window yet.</p>
        ) : null}
      </section>

      <section className="panel-flat flex items-start gap-3 p-4">
        <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-clay-400" />
        <div>
          <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
            How to read this page
          </h2>
          <p className="mt-1 text-[0.8rem] leading-relaxed text-mist-300">
            Hit rate is the share of settled model picks that won. ROI assumes one flat unit staked at
            the model&apos;s fair odds — it is a measure of calibration, not a promise of profit. A
            bookmaker&apos;s margin means realised returns are usually lower.{" "}
            <Link href="/method" className="text-gold-300 underline decoration-gold-400/40 underline-offset-2">
              Read the full method
            </Link>
            . Betting involves risk. 18+ only. Play responsibly.
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[0.7rem] text-mist-700">
            <InfoIcon className="h-3.5 w-3.5" /> KINSY does not accept stakes or place bets.
          </p>
        </div>
      </section>
    </div>
  );
}
