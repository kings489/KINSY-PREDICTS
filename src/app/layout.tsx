import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import "./globals.css";
import { BallIcon, ShieldIcon } from "@/components/icons";
import { SiteHeader, MobileSlipBar } from "@/components/site-header";
import { SlipProvider } from "@/components/slip-context";
import { MODEL_VERSION } from "@/server/prediction/engine";

export const metadata: Metadata = {
  title: "KINSY PREDICTOR · Football model, real odds & Ghana booking codes",
  description:
    "Statistical football predictions for the UEFA competitions and Europe's top flights. Kick-offs in Ghana Time, market odds, model confidence and SportyBet / Betway / 1xBet GH booking codes.",
  applicationName: "KINSY PREDICTOR",
};

export const viewport: Viewport = {
  themeColor: "#050c09",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-night-700/70 bg-night-900/60">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-md">
            <div className="flex items-center gap-2">
              <BallIcon className="h-5 w-5 text-gold-400" />
              <span className="font-display text-lg font-bold uppercase tracking-[0.14em] text-mist-100">
                Kinsy Predictor
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-mist-300">
              A statistical match model covering the UEFA Champions League, Europa League, Conference
              League and the top flights of England, Italy, Spain, Germany, France, the Netherlands,
              Portugal and Türkiye. Every kick-off is shown in Ghana Time (GMT).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-1">
            <Link className="text-mist-300 transition hover:text-gold-300" href="/">
              Today&apos;s fixtures
            </Link>
            <Link className="text-mist-300 transition hover:text-gold-300" href="/accuracy">
              Model accuracy tracker
            </Link>
            <Link className="text-mist-300 transition hover:text-gold-300" href="/slip">
              Bet slip &amp; booking codes
            </Link>
            <Link className="text-mist-300 transition hover:text-gold-300" href="/method">
              How the model works
            </Link>
          </div>
        </div>

        <div className="mt-7 flex items-start gap-2.5 rounded-xl border border-clay-500/30 bg-clay-500/8 p-3.5">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-clay-400" />
          <p className="text-[0.78rem] leading-relaxed text-mist-300">
            <strong className="text-clay-400">Responsible use.</strong> This platform provides
            statistical analysis for informational purposes. It does not accept stakes or place bets.
            Booking codes are draft slips you load and stake yourself — always verify selections and
            odds on the bookmaker&apos;s platform first. Betting involves risk. 18+ only. Play
            responsibly. Model build <span className="num text-mist-500">{MODEL_VERSION}</span>.
          </p>
        </div>

        <p className="mt-4 text-[0.7rem] uppercase tracking-[0.18em] text-mist-700">
          © {new Date().getFullYear()} KINSY PREDICTOR · Accra, Ghana · Times in Africa/Accra (GMT)
        </p>
      </div>
    </footer>
  );
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&family=JetBrains+Mono:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh antialiased">
        <SlipProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl px-3 pb-28 pt-4 sm:px-6 sm:pb-14">{children}</main>
          <SiteFooter />
          <MobileSlipBar />
        </SlipProvider>
      </body>
    </html>
  );
}
