import { syncApiFootballFixtures } from "@/server/football-data/api-football";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures } from "@/db/schema";
import { isConfigured, recomputePredictions, syncAll, syncStandings } from "@/server/football-data/client";
import { COMPETITIONS } from "@/server/competitions";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorised(request: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return true;
  return request.headers.get("x-admin-token") === token;
}

export async function POST(request: Request) {
  if (!authorised(request)) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }
  if (!isConfigured()) {
    return NextResponse.json({
      ok: false,
      error: "football-data-key-missing",
      message: "Set FOOTBALL_DATA_API_KEY to import live fixtures.",
    });
  }

  try {
    const synced = await syncAll();
    await syncApiFootballFixtures();
    // NEW: Wrapped the standings loop in a try/catch so it skips restricted leagues
    for (const competition of COMPETITIONS) {
      try {
        await syncStandings(competition.code);
      } catch (err) {
        console.warn(`⚠️ Skipping standings for ${competition.code}`);
      }
    }

    const imported = await db
      .select({ id: fixtures.id })
      .from(fixtures)
      .where(eq(fixtures.source, "football-data.org"))
      .limit(300);
    const recomputed = await recomputePredictions(imported.map((row) => row.id));

    return NextResponse.json({ ok: true, data: { synced, recomputed } });
  } catch (error) {
    console.error("🔥🔥 REAL SYNC ERROR:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "sync-failed" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    data: { configured: isConfigured(), competitions: COMPETITIONS.map((c) => c.code) },
  });
}
