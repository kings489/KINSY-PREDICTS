import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, predictions } from "@/db/schema";
import { MARKETS, predictMatch, type Market } from "@/server/prediction/engine";
import { matchInputFromDb } from "@/server/prediction/service";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  matchId: z.string().min(1),
  market: z.enum(MARKETS).optional(),
});

/**
 * POST /api/predict  { matchId, market? }
 * Recomputes the model on demand (the stored prediction is returned too so the
 * client can see that the engine is deterministic).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid-json" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "invalid-payload", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const rows = await db.select().from(fixtures).where(eq(fixtures.id, parsed.data.matchId)).limit(1);
    const fixture = rows[0];
    if (!fixture) {
      return NextResponse.json({ ok: false, error: "fixture-not-found" }, { status: 404 });
    }

    const input = await matchInputFromDb(fixture);
    if (!input) {
      return NextResponse.json({ ok: false, error: "insufficient-data" }, { status: 422 });
    }

    const prediction = predictMatch(input);
    const stored = await db
      .select({ market: predictions.market, pick: predictions.pick, confidence: predictions.confidence })
      .from(predictions)
      .where(eq(predictions.fixtureId, fixture.id));

    const markets: Market[] = parsed.data.market ? [parsed.data.market] : [...MARKETS];

    return NextResponse.json({
      ok: true,
      data: {
        matchId: fixture.id,
        modelVersion: prediction.modelVersion,
        expectedGoals: { home: prediction.lambdaHome, away: prediction.lambdaAway },
        factors: prediction.expectedGoals.factors,
        probabilities: prediction.probabilities,
        topScores: prediction.topScores,
        h2hWeight: prediction.h2hWeight,
        dataQuality: prediction.dataQuality,
        markets: markets.map((market) => prediction.picks[market]),
        stored,
      },
    });
  } catch (error) {
    console.error("[api/predict]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "prediction-failed" },
      { status: 500 },
    );
  }
}

/** GET /api/predict?matchId=...&market=1X2 — same contract, easier to demo. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const matchId = url.searchParams.get("matchId");
  const market = url.searchParams.get("market") as Market | null;
  if (!matchId) {
    return NextResponse.json({ ok: false, error: "matchId-required" }, { status: 400 });
  }
  return POST(
    new Request(url.origin + url.pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId, market: market && MARKETS.includes(market) ? market : undefined }),
    }),
  );
}
