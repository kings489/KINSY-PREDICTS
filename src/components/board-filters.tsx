"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { CalendarIcon, FilterIcon } from "@/components/icons";
import { GHANA_TZ } from "@/server/lib/time";

interface FilterProps {
  dayOptions: { key: string; label: string; isToday: boolean }[];
  competitions: { code: string; name: string; flag: string }[];
}

export function BoardFilters({ dayOptions, competitions }: FilterProps) {
  const router = useRouter();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);

  const date = params.get("date") ?? dayOptions.find((option) => option.isToday)?.key ?? "";
  const league = params.get("league") ?? "all";
  const confidence = Number(params.get("confidence") ?? "0");
  const includeFinished = params.get("finished") === "1";
  const [slider, setSlider] = useState(confidence);

  useEffect(() => setSlider(confidence), [confidence]);

  const push = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "" || value === "all" || value === "0") next.delete(key);
        else next.set(key, value);
      }
      router.push(`/?${next.toString()}`, { scroll: false });
    },
    [params, router],
  );

  const commitConfidence = (value: number) => {
    push({ confidence: String(value) });
  };

  return (
    <div className="panel p-3 sm:p-4">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <CalendarIcon className="h-4 w-4 shrink-0 text-gold-400" />
        {dayOptions.map((option) => {
          const active = option.key === date;
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => push({ date: option.key })}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-[0.76rem] font-semibold uppercase tracking-wider transition ${
                active
                  ? "border-gold-400 bg-gold-400/15 text-gold-200"
                  : "border-night-700 bg-night-850 text-mist-300 hover:border-pitch-600 hover:text-mist-100"
              }`}
            >
              {option.label}
              {option.isToday ? (
                <span className="ml-1.5 text-[0.6rem] font-bold tracking-[0.14em] text-pitch-400">TODAY</span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg border border-night-700 bg-night-850 px-3 py-1.5 text-[0.76rem] font-semibold uppercase tracking-wider text-mist-300 transition hover:border-pitch-600"
        >
          <FilterIcon className="h-4 w-4" />
          Filters
        </button>
      </div>

      {open && (
        <div className="rise mt-3 grid gap-4 border-t border-night-700 pt-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-mist-500">
              Competition
            </span>
            <select
              value={league}
              onChange={(event) => push({ league: event.target.value })}
              className="mt-1.5 w-full rounded-lg border border-night-700 bg-night-850 px-2.5 py-2 text-sm text-mist-100 outline-none focus:border-gold-400"
            >
              <option value="all">All covered competitions</option>
              {competitions.map((competition) => (
                <option key={competition.code} value={competition.code}>
                  {competition.name} ({competition.flag})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-mist-500">
              Minimum confidence
            </span>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={70}
                step={5}
                value={slider}
                onChange={(event) => setSlider(Number(event.target.value))}
                onMouseUp={(event) => commitConfidence(Number((event.target as HTMLInputElement).value))}
                onTouchEnd={(event) => commitConfidence(Number((event.target as HTMLInputElement).value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-night-700 accent-gold-400"
              />
              <span className="num w-12 shrink-0 text-right text-sm font-bold text-gold-300">{slider}%</span>
            </div>
          </label>

          <div className="flex flex-col justify-between gap-2">
            <span className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-mist-500">
              Display
            </span>
            <button
              type="button"
              onClick={() => push({ finished: includeFinished ? null : "1" })}
              className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm transition ${
                includeFinished
                  ? "border-pitch-600 bg-pitch-500/12 text-pitch-300"
                  : "border-night-700 bg-night-850 text-mist-300"
              }`}
            >
              Include played matches
              <span
                className={`ml-2 h-4 w-8 rounded-full p-0.5 transition ${
                  includeFinished ? "bg-pitch-500" : "bg-night-700"
                }`}
              >
                <span
                  className={`block h-3 w-3 rounded-full bg-mist-100 transition ${
                    includeFinished ? "translate-x-4" : ""
                  }`}
                />
              </span>
            </button>
            <span className="text-[0.68rem] text-mist-700">
              All times resolve in <span className="num">{GHANA_TZ}</span> (GMT).
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
