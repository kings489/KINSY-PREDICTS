import { NextResponse } from "next/server";

import { ensureSeeded } from "@/server/db/seed";
import { countRows } from "@/server/db/repository";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorised(request: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return true;
  return request.headers.get("x-admin-token") === token;
}

/** POST /api/admin/seed — rebuild the synthetic season (idempotent per day). */
export async function POST(request: Request) {
  if (!authorised(request)) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }
  try {
    const summary = await ensureSeeded(true);
    return NextResponse.json({ ok: true, data: { summary, counts: await countRows() } });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "seed-failed" },
      { status: 500 },
    );
  }
}

export async function GET() {
  try {
    return NextResponse.json({ ok: true, data: await countRows() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "count-failed" },
      { status: 500 },
    );
  }
}
