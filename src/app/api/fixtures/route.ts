import { NextResponse } from "next/server";

import { getDayBoard } from "@/server/db/repository";
import { isValidDayKey, todayGhanaKey, GHANA_TZ, addDaysToKey } from "@/server/lib/time";
import { syncSportybetOdds } from "@/server/odds/service";
import { liveCallsEnabled } from "@/server/bookmakers/sportybet";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/fixtures?date=YYYY-MM-DD&league=PL&confidence=45&includeFinished=true
 * All dates are Ghana-Time (Africa/Accra) day keys.
 *
 * getDayBoard() only returns fixtures that have a sportybetEventId, so every
 * match in this response can be turned into a real SportyBet booking code.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawDate = url.searchParams.get("date");
  const explicitDate = isValidDayKey(rawDate);
  const dayKey = explicitDate ? rawDate : todayGhanaKey();
  const league = url.searchParams.get("league") ?? undefined;
  const confidenceParam = Number(url.searchParams.get("confidence") ?? "0");
  const minConfidence = Number.isFinite(confidenceParam) ? Math.min(Math.max(confidenceParam, 0), 100) : 0;
  const includeFinished = url.searchParams.get("includeFinished") === "true";

  try {
    const query = {
      dayKey,
      league,
      minConfidence,
      includeFinished,
      autoAdvance: !explicitDate,
    };

    const board = await getDayBoard(query);

    if (liveCallsEnabled()) {
      const rows = board.groups.flatMap((group) =>
        group.fixtures.map((fixture) => ({
          id: fixture.id,
          homeTeam: fixture.homeTeam,
          awayTeam: fixture.awayTeam,
          kickoffUtc: new Date(fixture.kickoffUtc),
        })),
      );
      const sync = await syncSportybetOdds(rows);
      if (sync.synced > 0) {
        const refreshed = await getDayBoard(query);
        return NextResponse.json({
          ok: true,
          timezone: GHANA_TZ,
          dates: dateOptions(todayGhanaKey()),
          liveOddsSync: sync,
          data: refreshed,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      timezone: GHANA_TZ,
      dates: dateOptions(todayGhanaKey()),
      liveOddsSync: { synced: 0, live: false },
      data: board,
    });
  } catch (error) {
    console.error("[api/fixtures]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "fixture-sync-failed" },
      { status: 500 },
    );
  }
}

/** Today plus the next six days (Ghana-Time day keys). */
function dateOptions(todayKey: string) {
  return Array.from({ length: 7 }, (_, offset) => addDaysToKey(todayKey, offset));
}
