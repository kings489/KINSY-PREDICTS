"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { BallIcon, ChartIcon, ClockIcon, PitchIcon, TicketIcon } from "@/components/icons";
import { useSlip } from "@/components/slip-context";

/** Live Ghana-Time clock. Ghana is UTC+0 year-round (no DST). */
function GhanaClock() {
  const [now, setNow] = useState<string>("");

  useEffect(() => {
    const render = () => {
      setNow(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Africa/Accra",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date()),
      );
    };
    render();
    const timer = setInterval(render, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex items-center gap-1.5 rounded-full border border-pitch-600/40 bg-night-850/80 px-2.5 py-1">
      <ClockIcon className="h-3.5 w-3.5 text-pitch-400" />
      <span className="num text-[0.72rem] font-semibold tracking-wide text-mist-200">{now || "--:--:--"}</span>
      <span className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-mist-500">GMT</span>
    </div>
  );
}

const NAV = [
  { href: "/", label: "Fixtures", icon: PitchIcon },
  { href: "/accuracy", label: "Accuracy", icon: ChartIcon },
  { href: "/slip", label: "Bet slip", icon: TicketIcon },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { count } = useSlip();

  return (
    <header className="sticky top-0 z-40 border-b border-night-700/70 bg-night-950/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-gold-400/40 bg-gradient-to-br from-night-800 to-night-900">
            <BallIcon className="h-5 w-5 text-gold-300 transition-transform duration-500 group-hover:rotate-[24deg]" />
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-night-950 bg-pitch-500" />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[1.35rem] font-bold uppercase tracking-[0.06em] text-mist-100">
              Kinsy
            </span>
            <span className="block text-[0.6rem] font-semibold uppercase tracking-[0.34em] text-gold-400">
              Predictor
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <GhanaClock />
          <Link
            href="/slip"
            className="relative flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-400/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-gold-200 transition hover:bg-gold-400/20"
          >
            <TicketIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Slip</span>
            <span className="num rounded-full bg-gold-400 px-1.5 text-[0.68rem] font-bold text-night-950">
              {count}
            </span>
          </Link>
        </div>
      </div>

      <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 sm:px-6">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={active}
              className={`link-underline flex shrink-0 items-center gap-1.5 px-1 py-1 text-[0.78rem] font-semibold uppercase tracking-[0.12em] transition ${
                active ? "text-gold-300" : "text-mist-500 hover:text-mist-200"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export function MobileSlipBar() {
  const pathname = usePathname();
  const { count, totalOdds } = useSlip();
  if (count === 0 || pathname.startsWith("/slip")) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gold-400/30 bg-night-900/95 px-3 py-2.5 backdrop-blur-md sm:hidden">
      <Link href="/slip" className="btn btn-primary w-full">
        <TicketIcon className="h-4 w-4" />
        View slip · {count} pick{count === 1 ? "" : "s"}
        <span className="num ml-auto rounded bg-night-950/25 px-2 py-0.5 text-xs">{totalOdds.toFixed(2)}</span>
      </Link>
    </div>
  );
}
