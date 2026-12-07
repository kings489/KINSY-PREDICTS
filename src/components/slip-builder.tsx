"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  CrossIcon,
  ExternalIcon,
  InfoIcon,
  ShieldIcon,
  TicketIcon,
} from "@/components/icons";
import { useSlip } from "@/components/slip-context";

type Bookmaker = "sportybet" | "betway_gh" | "onexbet_gh";

const TARGETS: { code: Bookmaker; name: string; note: string }[] = [
  { code: "sportybet", name: "SportyBet GH", note: "Native share code · sportybet.com/gh/booking/{code}" },
  { code: "onexbet_gh", name: "1xBet GH", note: "Converted from the SportyBet code" },
  { code: "betway_gh", name: "Betway GH", note: "Converted, or manual slip summary" },
];

interface ManualLine {
  homeTeam: string;
  awayTeam: string;
  marketLabel: string;
  selectionLabel: string;
  kickoffGhana: string;
  odds: number;
}

interface CodeResult {
  ok: boolean;
  bookmaker: Bookmaker;
  bookmakerName: string;
  code: string;
  url: string | null;
  live: boolean;
  message: string;
  reason?: string;
  totalOdds: number;
  manual: { title: string; lines: ManualLine[]; totalOdds: number; instructions: string[]; copyText: string };
}

const DISCLAIMER =
  "This code is for informational purposes. Always verify selections and odds on the bookmaker's platform before staking.";

export function SlipBuilder() {
  const { items, remove, clear, totalOdds, count, hydrated } = useSlip();
  const [bookmaker, setBookmaker] = useState<Bookmaker>("sportybet");
  const [stake, setStake] = useState<number>(20);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CodeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [history, setHistory] = useState<{ code: string; bookmaker: string; at: string; live: boolean }[]>([]);

  const copy = useCallback(async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        /* clipboard blocked */
      }
      document.body.removeChild(area);
    }
    setCopied(label);
    setTimeout(() => setCopied(null), 1800);
  }, []);

  const generate = useCallback(async () => {
    if (items.length === 0) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/slip/generate-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookmaker,
          selections: items.map((item) => ({
            fixtureId: item.fixtureId,
            market: item.market,
            selection: item.selection,
            odds: item.odds,
            eventId: item.eventId ?? undefined,
            marketId: item.marketId ?? undefined,
            outcomeId: item.outcomeId ?? undefined,
          })),
        }),
      });
      const payload = (await response.json()) as { ok: boolean; data?: CodeResult; error?: string; message?: string };
      if (!response.ok || !payload.ok || !payload.data) {
        setError(payload.message ?? payload.error ?? "Could not generate a booking code.");
        return;
      }
      setResult(payload.data);
      setHistory((current) =>
        [
          {
            code: payload.data!.code,
            bookmaker: payload.data!.bookmakerName,
            at: new Intl.DateTimeFormat("en-GB", {
              timeZone: "Africa/Accra",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date()),
            live: payload.data!.live,
          },
          ...current,
        ].slice(0, 6),
      );
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Network error while generating the code.");
    } finally {
      setLoading(false);
    }
  }, [bookmaker, items]);

  if (!hydrated) {
    return <div className="panel h-64 animate-pulse" />;
  }

  if (count === 0) {
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <TicketIcon className="mx-auto h-9 w-9 text-mist-700" />
        <h1 className="mt-3 font-display text-2xl font-bold uppercase tracking-wide text-mist-100">
          Your bet slip is empty
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-mist-300">
          Add model picks from today&apos;s fixtures, then generate a SportyBet Ghana booking code —
          or a converted code for 1xBet GH and Betway GH. Nothing is staked for you.
        </p>
        <Link href="/" className="btn btn-primary mx-auto mt-4">
          Browse fixtures <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const potential = Math.round(totalOdds * (Number.isFinite(stake) ? stake : 0) * 100) / 100;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
      <section className="space-y-3">
        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-mist-100">
              Bet slip builder
            </h1>
            <button type="button" onClick={clear} className="btn btn-ghost !px-2.5 !py-1 text-[0.7rem]">
              <CrossIcon className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
          <p className="mt-1 text-[0.76rem] text-mist-500">
            {count} selection{count === 1 ? "" : "s"} · kick-offs shown in Ghana Time (GMT)
          </p>

          <ul className="mt-3 space-y-2">
            {items.map((item) => (
              <li
                key={`${item.fixtureId}-${item.market}`}
                className="rounded-xl border border-night-700 bg-night-850/70 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-semibold uppercase tracking-wide text-mist-100">
                      {item.homeTeam} v {item.awayTeam}
                    </p>
                    <p className="mt-0.5 truncate text-[0.7rem] text-mist-500">
                      {item.competitionName} · {item.kickoffGhana} GMT
                    </p>
                    <p className="mt-1 text-[0.78rem] text-pitch-300">
                      {item.marketLabel} — <span className="text-mist-100">{item.selectionLabel}</span>
                    </p>
                    <p className="mt-0.5 text-[0.66rem] uppercase tracking-wider text-mist-700">
                      Model {((item.probability ?? 0) * 100).toFixed(1)}% · confidence{" "}
                      {((item.confidence ?? 0) * 100).toFixed(0)}%
                      {item.eventId ? ` · event ${item.eventId.slice(0, 12)}` : " · event mapping pending"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="num rounded-lg border border-gold-400/40 bg-gold-400/10 px-2.5 py-1 text-base font-bold text-gold-200">
                      {item.odds > 0 ? item.odds.toFixed(2) : "—"}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(item.fixtureId, item.market)}
                      className="text-[0.66rem] uppercase tracking-wider text-mist-700 transition hover:text-clay-400"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <Link href="/" className="btn btn-ghost mt-3 w-full text-[0.76rem]">
            Add more selections <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>

        {result ? (
          <div className="panel rise overflow-hidden">
            <div
              className={`flex items-center gap-2 border-b px-4 py-2.5 ${
                result.live ? "border-pitch-600/40 bg-pitch-500/10" : "border-gold-400/30 bg-gold-400/8"
              }`}
            >
              {result.live ? (
                <CheckIcon className="h-4 w-4 text-pitch-300" />
              ) : (
                <InfoIcon className="h-4 w-4 text-gold-300" />
              )}
              <span
                className={`text-[0.7rem] font-bold uppercase tracking-[0.16em] ${
                  result.live ? "text-pitch-300" : "text-gold-300"
                }`}
              >
                {result.live ? `${result.bookmakerName} code ready` : "Draft slip — fallback mode"}
              </span>
            </div>

            <div className="p-4">
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gold-400/40 bg-night-900/70 px-4 py-5 sm:flex-row sm:justify-between">
                <div className="text-center sm:text-left">
                  <p className="text-[0.62rem] font-bold uppercase tracking-[0.2em] text-mist-500">
                    Booking code
                  </p>
                  <p className="num mt-1 font-display text-4xl font-bold tracking-[0.12em] text-gold-300">
                    {result.code}
                  </p>
                  <p className="mt-1 text-[0.7rem] text-mist-500">
                    {result.bookmakerName} · combined odds{" "}
                    <span className="num text-mist-200">{result.totalOdds.toFixed(2)}</span>
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => copy("code", result.code)}
                    className="btn btn-primary w-full"
                  >
                    {copied === "code" ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                    {copied === "code" ? "Copied" : "Copy code"}
                  </button>
                  {result.url ? (
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-pitch w-full"
                    >
                      <ExternalIcon className="h-4 w-4" /> Open in {result.bookmakerName}
                    </a>
                  ) : (
                    <span className="btn btn-ghost w-full !cursor-default text-[0.72rem]">
                      Deep link unavailable
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-3 text-[0.78rem] leading-relaxed text-mist-300">{result.message}</p>

              <div className="mt-3 rounded-lg border border-night-700 bg-night-850/70 p-3">
                <p className="text-[0.64rem] font-bold uppercase tracking-[0.16em] text-mist-500">
                  {result.manual.title}
                </p>
                <ol className="mt-2 space-y-1.5">
                  {result.manual.lines.map((line, index) => (
                    <li key={`${line.homeTeam}-${index}`} className="text-[0.78rem] text-mist-200">
                      <span className="num mr-1.5 text-mist-700">{index + 1}.</span>
                      {line.homeTeam} v {line.awayTeam} — {line.marketLabel} —{" "}
                      <span className="text-gold-300">{line.selectionLabel}</span>
                      <span className="num ml-1.5 text-mist-100">@ {line.odds.toFixed(2)}</span>
                      <span className="ml-1.5 text-[0.68rem] text-mist-700">{line.kickoffGhana}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copy("selections", result.manual.copyText)}
                    className="btn btn-ghost text-[0.72rem]"
                  >
                    {copied === "selections" ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                    Copy selection details
                  </button>
                  <Link href="/accuracy" className="btn btn-ghost text-[0.72rem]">
                    <ShieldIcon className="h-4 w-4" /> Check model accuracy
                  </Link>
                </div>
                <ul className="mt-3 space-y-1 border-t border-night-700 pt-2.5">
                  {result.manual.instructions.map((instruction) => (
                    <li key={instruction} className="flex gap-1.5 text-[0.72rem] text-mist-500">
                      <span className="text-gold-500">›</span>
                      {instruction}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="panel rise border-clay-500/40 p-4">
            <p className="flex items-center gap-2 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-clay-400">
              <InfoIcon className="h-4 w-4" /> Code generation issue
            </p>
            <p className="mt-1.5 text-sm text-mist-200">{error}</p>
            <p className="mt-1.5 text-[0.74rem] text-mist-500">{DISCLAIMER}</p>
          </div>
        ) : null}
      </section>

      <aside className="space-y-3">
        <div className="panel p-4">
          <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
            Bookmaker
          </h2>
          <div className="mt-2.5 space-y-2">
            {TARGETS.map((target) => (
              <button
                key={target.code}
                type="button"
                onClick={() => setBookmaker(target.code)}
                className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                  bookmaker === target.code
                    ? "border-gold-400 bg-gold-400/12"
                    : "border-night-700 bg-night-850 hover:border-pitch-600"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span className="font-display text-base font-semibold uppercase tracking-wide text-mist-100">
                    {target.name}
                  </span>
                  {bookmaker === target.code ? <CheckIcon className="h-4 w-4 text-gold-300" /> : null}
                </span>
                <span className="mt-0.5 block text-[0.68rem] text-mist-500">{target.note}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-night-700 bg-night-900/60 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[0.66rem] font-bold uppercase tracking-[0.16em] text-mist-500">
                Combined odds
              </span>
              <span className="num font-display text-2xl font-bold text-gold-300">{totalOdds.toFixed(2)}</span>
            </div>
            <label className="mt-2.5 block">
              <span className="text-[0.66rem] font-bold uppercase tracking-[0.16em] text-mist-500">
                Indicative stake (GHS)
              </span>
              <input
                type="number"
                min={0}
                step={5}
                value={stake}
                onChange={(event) => setStake(Number(event.target.value))}
                className="num mt-1 w-full rounded-lg border border-night-700 bg-night-850 px-2.5 py-2 text-sm text-mist-100 outline-none focus:border-gold-400"
              />
            </label>
            <div className="mt-2.5 flex items-baseline justify-between border-t border-night-700 pt-2.5">
              <span className="text-[0.66rem] font-bold uppercase tracking-[0.16em] text-mist-500">
                Potential return
              </span>
              <span className="num text-lg font-bold text-pitch-300">GHS {potential.toFixed(2)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={loading || count === 0}
            className="btn btn-primary mt-3 w-full py-3 text-sm"
          >
            {loading ? (
              <>
                <span className="live-dot h-2 w-2 rounded-full bg-night-950" />
                Contacting {TARGETS.find((target) => target.code === bookmaker)?.name}…
              </>
            ) : (
              <>
                <TicketIcon className="h-4 w-4" />
                Generate booking code
              </>
            )}
          </button>
          <p className="mt-2 text-[0.68rem] leading-relaxed text-mist-700">
            Rate limited to 10 codes per minute. KINSY never authenticates, deposits or stakes — the
            code is a draft slip you load and confirm in the bookmaker&apos;s own app.
          </p>
        </div>

        {history.length > 0 ? (
          <div className="panel-flat p-4">
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-mist-100">
              Recent codes
            </h2>
            <ul className="mt-2 space-y-1.5">
              {history.map((entry, index) => (
                <li
                  key={`${entry.code}-${index}`}
                  className="flex items-center justify-between rounded-lg border border-night-700 bg-night-850 px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => copy(`history-${index}`, entry.code)}
                    className="num text-sm font-bold text-gold-300 transition hover:text-gold-200"
                  >
                    {entry.code}
                  </button>
                  <span className="text-[0.66rem] uppercase tracking-wider text-mist-500">
                    {entry.bookmaker} · {entry.at}
                  </span>
                  <span
                    className={`ml-2 h-2 w-2 rounded-full ${entry.live ? "bg-pitch-500" : "bg-gold-400"}`}
                    title={entry.live ? "Live bookmaker code" : "Local draft code"}
                  />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[0.66rem] text-mist-700">{DISCLAIMER}</p>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
