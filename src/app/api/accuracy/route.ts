import { NextResponse } from "next/server";

import { getAccuracy } from "@/server/db/repository";
import { CACHE_TTL, getOrSet } from "@/server/lib/cache";
import { GHANA_TZ } from "@/server/lib/time";

export const dynamic = "force-dynamic";

/** GET /api/accuracy?days=30|90 — model hit-rate, ROI and per-market splits. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("days") ?? "30");
  const days = [7, 30, 90].includes(requested) ? requested : 30;

  try {
    const { value } = await getOrSet(`accuracy:${days}`, CACHE_TTL.accuracy, () => getAccuracy(days));
    return NextResponse.json({ ok: true, timezone: GHANA_TZ, days, data: value });
  } catch (error) {
    console.error("[api/accuracy]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "accuracy-failed" },
      { status: 500 },
    );
  }
}
