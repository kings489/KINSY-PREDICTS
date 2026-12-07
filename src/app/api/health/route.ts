import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { modelParams } from "@/db/schema";
import { MODEL_VERSION } from "@/server/prediction/engine";
import { GHANA_TZ, formatGhana } from "@/server/lib/time";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    const meta = await db
      .select({ value: modelParams.value })
      .from(modelParams)
      .where(sql`${modelParams.key} = 'seed:meta'`)
      .limit(1);
    const seedMeta = (meta[0]?.value ?? null) as { dayKey?: string; at?: string } | null;
    return NextResponse.json({
      ok: true,
      service: "kinsy-predictor",
      modelVersion: MODEL_VERSION,
      timezone: GHANA_TZ,
      nowGhana: formatGhana(new Date(), "yyyy-MM-dd HH:mm:ss"),
      seededDay: seedMeta?.dayKey ?? null,
      providers: {
        footballData: process.env.FOOTBALL_DATA_API_KEY ? "configured" : "not-configured",
        liveBookmakerCalls: process.env.ENABLE_LIVE_BOOKMAKER_CALLS === "true",
        redis: Boolean(process.env.REDIS_URL),
      },
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
