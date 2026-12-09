import { db } from "@/db";
import { fixtures } from "@/db/schema";
import { sql } from "drizzle-orm";

const API_BASE = "https://v3.football.api-sports.io";
const API_KEY = process.env.API_FOOTBALL_KEY;

const LEAGUE_MAP: Record<number, string> = {
  2: "UCL", 3: "UEL", 848: "UECL", 39: "PL",
  140: "PD", 135: "SA", 78: "BL1", 61: "FL1",
  88: "DED", 94: "PPL", 203: "TSL",
};

export async function syncApiFootballFixtures() {
  if (!API_KEY) {
    console.warn("⚠️ Missing API_FOOTBALL_KEY.");
    return;
  }

  let totalInserted = 0;

  for (const [leagueId, code] of Object.entries(LEAGUE_MAP)) {
    try {
     const response = await fetch(`${API_BASE}/fixtures?league=${leagueId}&season=2025&next=10`, {
        headers: { "x-apisports-key": API_KEY },
      });
      if (!response.ok) continue;
      if (!response.ok) {
  console.log(`API-Football failed for league ${leagueId}: ${response.statusText}`);
  continue;
}

      const data = await response.json();
      const matches = data.response || [];
      if (matches.length === 0) continue;

      const rowsToInsert = matches.map((match: any) => ({
        id: `af-${match.fixture.id}`,
        competitionCode: code,
        season: "2024",
        homeTeam: match.teams.home.name,
        awayTeam: match.teams.away.name,
        kickoffUtc: new Date(match.fixture.date),
        status: match.fixture.status.short === "NS" ? "SCHEDULED" : match.fixture.status.short,
        venue: match.fixture.venue.name,
        source: "api-football",
      }));

      await db.insert(fixtures).values(rowsToInsert).onConflictDoUpdate({
        target: fixtures.id,
        set: { kickoffUtc: sql`excluded.kickoff_utc`, status: sql`excluded.status` },
      });

      totalInserted += rowsToInsert.length;
      await new Promise((resolve) => setTimeout(resolve, 6000)); // Rate limit
    } catch (err) {
      console.error(`Failed league ${leagueId}`, err);
    }
  }
  return totalInserted;
}
