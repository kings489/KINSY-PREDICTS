import { NextResponse } from "next/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { bookingLogs, fixtures, oddsQuotes } from "@/db/schema";
import {
  DISCLAIMER,
  TARGETS,
  generateBookingCode,
  type TargetBookmaker,
} from "@/server/bookmakers/convert";
import { SPORTYBET_MARKETS, type SportybetSelection } from "@/server/bookmakers/sportybet";
import { clientIp, consume, hashIp } from "@/server/lib/rate-limit";
import { formatGhana } from "@/server/lib/time";
import { MARKETS, SELECTION_LABEL, type Market, type Selection } from "@/server/prediction/engine";

export const dynamic = "force-dynamic";

const SelectionSchema = z.object({
  fixtureId: z.string().min(1),
  market: z.enum(MARKETS),
  selection: z.enum(["1", "X", "2", "OVER", "UNDER", "YES", "NO"]),
  odds: z.number().positive().optional(),
  eventId: z.string().optional(),
  marketId: z.union([z.string(), z.number()]).optional(),
  outcomeId: z.string().optional(),
});

const BodySchema = z.object({
  selections: z.array(SelectionSchema).min(1).max(30),
  bookmaker: z.enum(["sportybet", "betway_gh", "onexbet_gh"]).default("sportybet"),
});

const RATE_LIMIT = Number(process.env.SLIP_RATE_LIMIT ?? 10);

/** Deterministic stand-in outcome id when SportyBet mapping is unavailable. */
function localOutcomeId(eventId: string, market: Market, selection: Selection): string {
  return createHash("sha1").update(`${eventId}|${market}|${selection}`).digest("hex").slice(0, 10);
}

/**
 * POST /api/slip/generate-code
 * { selections: [{ fixtureId, market, selection, odds? }], bookmaker? }
 *
 * Never stakes, never authenticates. Rate limited to protect the bookmaker's
 * internal endpoint. Always returns a manual slip summary as a fallback.
 */
export async function POST(request: Request) {
  const ip = hashIp(clientIp(request.headers));
  const limit = consume(`slip:${ip}`, RATE_LIMIT, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "rate-limited",
        message: `Too many booking codes. Try again in ${limit.retryAfterSeconds}s.`,
        limit: limit.limit,
      },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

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

  const bookmaker = parsed.data.bookmaker as TargetBookmaker;

  try {
    const fixtureIds = parsed.data.selections.map((selection) => selection.fixtureId);
    const fixtureRows = await db.select().from(fixtures).where(inArray(fixtures.id, fixtureIds));
    const fixtureById = new Map(fixtureRows.map((row) => [row.id, row]));

    const oddsRows = await db
      .select()
      .from(oddsQuotes)
      .where(inArray(oddsQuotes.fixtureId, fixtureIds));

    const bestPrice = (fixtureId: string, market: Market, selection: Selection): number => {
      const candidates = oddsRows.filter(
        (row) =>
          row.fixtureId === fixtureId &&
          row.market === market &&
          row.selection === selection &&
          row.bookmaker !== "kinsy_fair",
      );
      if (candidates.length === 0) return 0;
      return candidates.reduce((best, row) => Math.max(best, row.decimalOdds), 0);
    };

    const selections: SportybetSelection[] = parsed.data.selections.map((selection) => {
      const fixture = fixtureById.get(selection.fixtureId);
      const marketId = selection.marketId
        ? String(selection.marketId)
        : SPORTYBET_MARKETS[selection.market];
      const eventId =
        selection.eventId ?? fixture?.sportybetEventId ?? `kinsy-${selection.fixtureId.slice(0, 24)}`;
      const mappedOutcomes = (fixture?.sportybetOutcomeIds ?? null) as Record<string, string> | null;
      const outcomeId =
        selection.outcomeId ??
        mappedOutcomes?.[selection.selection] ??
        localOutcomeId(eventId, selection.market, selection.selection);
      const odds = selection.odds ?? bestPrice(selection.fixtureId, selection.market, selection.selection);

      return {
        eventId,
        marketId,
        specifier: "",
        outcomeId,
        fixtureId: selection.fixtureId,
        market: selection.market,
        selection: selection.selection,
        homeTeam: fixture?.homeTeam ?? "Home",
        awayTeam: fixture?.awayTeam ?? "Away",
        kickoffGhana: fixture ? formatGhana(fixture.kickoffUtc, "EEE d MMM · HH:mm") : "",
        odds: odds || 0,
      };
    });

    const result = await generateBookingCode(selections, bookmaker);
    const totalOdds = result.manual.totalOdds;

    await db.insert(bookingLogs).values({
      id: createHash("sha1")
        .update(`${Date.now()}:${ip}:${result.code}`)
        .digest("hex")
        .slice(0, 24),
      code: result.code,
      bookmaker: result.bookmaker,
      region: "gh",
      shareUrl: result.url,
      status: result.ok ? "ok" : "fallback",
      selections: selections as never,
      totalOdds,
      error: result.reason ?? null,
      ipHash: ip,
    } as never);

    return NextResponse.json({
      ok: true,
      data: {
        ...result,
        totalOdds,
        selections,
        targets: TARGETS,
        disclaimer: DISCLAIMER,
        rateLimit: { limit: limit.limit, remaining: limit.remaining },
        notice:
          "KINSY never stakes on your behalf. The code is a draft slip — load it in the bookmaker app, verify every selection and odd, then stake manually.",
      },
    });
  } catch (error) {
    console.error("[api/slip/generate-code]", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "code-generation-failed",
        message: `We could not generate the code. ${DISCLAIMER}`,
      },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    data: {
      targets: TARGETS,
      markets: MARKETS,
      selectionLabels: SELECTION_LABEL,
      rateLimit: { perMinute: RATE_LIMIT },
      disclaimer: DISCLAIMER,
    },
  });
}

export { eq };
