import { NextResponse } from "next/server";

import { COMPETITIONS, COMPETITION_ORDER } from "@/server/competitions";
import { FOOTBALL_DATA_CODES, isConfigured } from "@/server/football-data/client";
import { liveCallsEnabled } from "@/server/bookmakers/sportybet";

export const dynamic = "force-dynamic";

/** GET /api/competitions — the full covered scope (UEFA + top flights only). */
export async function GET() {
  return NextResponse.json({
    ok: true,
    data: {
      competitions: COMPETITION_ORDER.map((code) => {
        const competition = COMPETITIONS.find((entry) => entry.code === code)!;
        return {
          code: competition.code,
          name: competition.name,
          country: competition.country,
          flag: competition.flag,
          kind: competition.kind,
          teams: competition.teams.length,
          providerCode: FOOTBALL_DATA_CODES[competition.code] ?? null,
        };
      }),
      providers: {
        footballData: isConfigured() ? "connected" : "not-configured",
        sportybetLive: liveCallsEnabled() ? "enabled" : "disabled",
      },
    },
  });
}
