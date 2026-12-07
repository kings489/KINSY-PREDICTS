import { NextResponse } from "next/server";

import { getFixtureDetail } from "@/server/db/repository";
import { GHANA_TZ } from "@/server/lib/time";

export const dynamic = "force-dynamic";

/** GET /api/fixtures/:id — full statistical breakdown for one match. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const detail = await getFixtureDetail(decodeURIComponent(id));
    if (!detail) {
      return NextResponse.json({ ok: false, error: "fixture-not-found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, timezone: GHANA_TZ, data: detail });
  } catch (error) {
    console.error("[api/fixtures/:id]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "detail-failed" },
      { status: 500 },
    );
  }
}
