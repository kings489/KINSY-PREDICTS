import {
  createShareCode,
  draftCode,
  liveCallsEnabled,
  shareUrl,
  type SportybetSelection,
} from "@/server/bookmakers/sportybet";
import { MARKET_LABEL, SELECTION_LABEL, type Market, type Selection } from "@/server/prediction/engine";

/**
 * Cross-bookmaker booking code layer.
 *
 * SportyBet codes are generated natively. For Betway Ghana and 1xBet Ghana we
 * route through a conversion service (e.g. @managebetcodes/mcp) when
 * BETCODE_CONVERT_URL is configured. Whenever conversion is unavailable we
 * return a complete "Manual Slip Summary" so the user is never stranded.
 */

export type TargetBookmaker = "sportybet" | "betway_gh" | "onexbet_gh";

export const TARGETS: { code: TargetBookmaker; name: string; hint: string }[] = [
  {
    code: "sportybet",
    name: "SportyBet GH",
    hint: "sportybet.com/gh/booking/{code}",
  },
  {
    code: "onexbet_gh",
    name: "1xBet GH",
    hint: "1xbet.com.gh — bet slip code",
  },
  {
    code: "betway_gh",
    name: "Betway GH",
    hint: "betway.com.gh — bet slip code",
  },
];

export interface ManualSlipLine {
  competition: string;
  kickoffGhana: string;
  homeTeam: string;
  awayTeam: string;
  market: Market;
  marketLabel: string;
  selection: Selection;
  selectionLabel: string;
  odds: number;
}

export interface ManualSlip {
  title: string;
  lines: ManualSlipLine[];
  totalOdds: number;
  instructions: string[];
  copyText: string;
}

export interface BookingCodeResult {
  ok: boolean;
  bookmaker: TargetBookmaker;
  bookmakerName: string;
  code: string;
  url: string | null;
  live: boolean;
  reason?: string;
  message: string;
  manual: ManualSlip;
}

const DISCLAIMER =
  "This code is for informational purposes. Always verify selections and odds on the bookmaker's platform before staking.";

export function buildManualSlip(
  selections: SportybetSelection[],
  bookmaker: TargetBookmaker,
): ManualSlip {
  const name = TARGETS.find((target) => target.code === bookmaker)?.name ?? bookmaker;
  const lines: ManualSlipLine[] = selections.map((selection) => {
    const market = (selection.market ?? "1X2") as Market;
    const pick = (selection.selection ?? "1") as Selection;
    return {
      competition: selection.fixtureId?.split("-")[0]?.toUpperCase() ?? "Football",
      kickoffGhana: selection.kickoffGhana ?? "",
      homeTeam: selection.homeTeam ?? "Home",
      awayTeam: selection.awayTeam ?? "Away",
      market,
      marketLabel: MARKET_LABEL[market] ?? market,
      selection: pick,
      selectionLabel: `${SELECTION_LABEL[pick] ?? pick}`,
      odds: Number(selection.odds ?? 0) || 0,
    };
  });

  const totalOdds = lines.reduce((total, line) => total * (line.odds || 1), 1);

  const instructions =
    bookmaker === "sportybet"
      ? [
          "Open the SportyBet Ghana app or website and sign in.",
          "Go to Bet Slip → “Book A Bet” / “Load code”.",
          "Enter the code below and press Load.",
          "Verify every selection and the odds before staking.",
        ]
      : bookmaker === "onexbet_gh"
        ? [
            "Open 1xBet Ghana and go to your Bet Slip.",
            "Use “Load betslip by code” if available, otherwise add each fixture below manually.",
            "Confirm the market and selection names match exactly.",
            "Check the combined odds before staking.",
          ]
        : [
            "Open Betway Ghana and go to your Bet Slip.",
            "Betway GH has no public code loader — add each fixture below manually using the search bar.",
            "Match the market and selection exactly as listed.",
            "Review the combined odds before staking.",
          ];

  const copyText = [
    `KINSY PREDICTOR — ${name} draft slip`,
    ...lines.map(
      (line, index) =>
        `${index + 1}. ${line.homeTeam} vs ${line.awayTeam} — ${line.marketLabel} — ${line.selectionLabel} @ ${line.odds.toFixed(2)} (${line.kickoffGhana})`,
    ),
    `Total odds: ${totalOdds.toFixed(2)}`,
    DISCLAIMER,
  ].join("\n");

  return {
    title: `${name} manual slip summary`,
    lines,
    totalOdds: Math.round(totalOdds * 100) / 100,
    instructions,
    copyText,
  };
}

async function convertViaService(
  code: string,
  target: TargetBookmaker,
): Promise<{ ok: true; code: string; url: string } | { ok: false; reason: string }> {
  const endpoint = process.env.BETCODE_CONVERT_URL;
  if (!endpoint || !liveCallsEnabled()) {
    return { ok: false, reason: "conversion-service-unavailable" };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.BETCODE_CONVERT_TOKEN
          ? { Authorization: `Bearer ${process.env.BETCODE_CONVERT_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({ code, from: "sportybet", to: target, region: "gh" }),
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!response.ok) return { ok: false, reason: `conversion-http-${response.status}` };
    const payload = (await response.json()) as { code?: string; shareCode?: string; url?: string };
    const converted = payload.code ?? payload.shareCode;
    if (!converted) return { ok: false, reason: "conversion-empty-response" };
    return { ok: true, code: converted, url: payload.url ?? "" };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "conversion-error" };
  }
}

export async function generateBookingCode(
  selections: SportybetSelection[],
  bookmaker: TargetBookmaker,
): Promise<BookingCodeResult> {
  const manual = buildManualSlip(selections, bookmaker);
  const name = TARGETS.find((target) => target.code === bookmaker)?.name ?? bookmaker;
  const seed = selections.map((s) => `${bookmaker}:${s.eventId}:${s.outcomeId}`).join("|");

  if (selections.length === 0) {
    return {
      ok: false,
      bookmaker,
      bookmakerName: name,
      code: draftCode("empty"),
      url: null,
      live: false,
      reason: "empty-slip",
      message: "Add at least one selection to generate a booking code.",
      manual,
    };
  }

  const sportybet = await createShareCode(selections, "gh");

  if (bookmaker === "sportybet") {
    return {
      ok: sportybet.ok,
      bookmaker,
      bookmakerName: name,
      code: sportybet.code,
      url: sportybet.ok ? sportybet.url || shareUrl(sportybet.code) : null,
      live: sportybet.ok,
      reason: sportybet.ok ? undefined : (sportybet as { reason?: string }).reason,
      message: sportybet.ok
        ? `SportyBet booking code created. ${DISCLAIMER}`
        : `${sportybet.message} ${DISCLAIMER}`,
      manual,
    };
  }

  if (sportybet.ok) {
    const converted = await convertViaService(sportybet.code, bookmaker);
    if (converted.ok) {
      return {
        ok: true,
        bookmaker,
        bookmakerName: name,
        code: converted.code,
        url: converted.url || null,
        live: true,
        message: `Converted from SportyBet code ${sportybet.code}. ${DISCLAIMER}`,
        manual,
      };
    }
    return {
      ok: false,
      bookmaker,
      bookmakerName: name,
      code: sportybet.code,
      url: shareUrl(sportybet.code),
      live: false,
      reason: (converted as { reason: string }).reason,
      message: `No ${name} converter available — load the SportyBet code below or recreate the slip manually. ${DISCLAIMER}`,
      manual,
    };
  }

  return {
    ok: false,
    bookmaker,
    bookmakerName: name,
    code: draftCode(seed),
    url: null,
    live: false,
    reason: (sportybet as { reason?: string }).reason ?? "unavailable",
    message: `${sportybet.message} ${DISCLAIMER}`,
    manual,
  };
}

export { DISCLAIMER };
