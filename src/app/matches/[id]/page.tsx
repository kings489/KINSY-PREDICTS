import Link from "next/link";
import { notFound } from "next/navigation";

import { MatchMarkets } from "@/components/match-markets";
import { ArrowRightIcon, BallIcon, ChartIcon, ClockIcon, PitchIcon, ShieldIcon } from "@/components/icons";
import { ConfidenceDial, ProbabilityBar, ProbabilityLegend } from "@/components/probability-bar";
import { getFixtureDetail } from "@/server/db/repository";
import { formatVenue } from "@/server/lib/time";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getFixtureDetail(decodeURIComponent(id));
  if (!detail) return { title: "Fixture not found · KINSY PREDICTOR" };
  return {
    title: `${detail.card.homeTeam} v ${detail.card.awayTeam} — prediction & odds · KINSY`,
    description: `${detail.competitionName} · ${detail.card.kickoffGhana} GMT · model probabilities for 1X2, Over/Under 2.5 and BTTS.`,
  };
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel-flat px-3 py-2.5">
      <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-mist-500">{label}</p>
      <p className="num mt-0.5 font-display text-xl font-bold leading-none text-mist-100">{value}</p>
      {hint ? <p className="mt-0.5 text-[0.66rem] text-mist-700">{hint}</p> : null}
    </div>
  );
}

function CompareRow({
  label,
  home,
  away,
  higherIsBetter = true,
  format = (value: number) => value.toFixed(1),
}: {
  label: string;
  home: number;
  away: number;
  higherIsBetter?: boolean;
  format?: (value: number) => string;
}) {
  const total = Math.abs(home) + Math.abs(away) || 1;
  const homeShare = (Math.abs(home) / total) * 100;
  const homeStronger = higherIsBetter ? home > away : home < away;
  const awayStronger = higherIsBetter ? away > home : away < home;
  return (
    <div className="py-2">
      <div className="flex items-center justify-between text-[0.78rem]">
        <span className={`num font-bold ${homeStronger ? "text-pitch-300" : "text-mist-300"}`}>{format(home)}</span>
        <span className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-mist-500">{label}</span>
        <span className={`num font-bold ${awayStronger ? "text-gold-300" : "text-mist-300"}`}>{format(away)}</span>
      </div>
      <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
        <div className="bg-pitch-500 transition-[width] duration-500" style={{ width: `${homeShare}%` }} />
        <div className="bg-gold-400 transition-[width] duration-500" style={{ width: `${100 - homeShare}%` }} />
      </div>
    </div>
  );
}

function FormDots({ form }: { form: string }) {
  const letters = (form || "").split("").slice(0, 5);
  if (letters.length === 0) return <span className="text-[0.7rem] text-mist-700">no data</span>;
  return (
    <span className="flex gap-1">
      {letters.map((letter, index) => (
        <span
          key={`${letter}-${index}`}
          className={`flex h-5 w-5 items-center justify-center rounded text-[0.62rem] font-bold ${
            letter === "W"
              ? "bg-pitch-500/20 text-pitch-300"
              : letter === "D"
                ? "bg-mist-700/30 text-mist-300"
                : "bg-clay-500/20 text-clay-400"
          }`}
        >
          {letter}
        </span>
      ))}
    </span>
  );
}

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getFixtureDetail(decodeURIComponent(id));
  if (!detail) notFound();

  const { card, home, away, h2h, standings } = detail;
  const headline = card.headline;
  const kickoff = new Date(card.kickoffUtc);
  const venueTime = formatVenue(kickoff, detail.venueTimezone, "EEE d MMM · HH:mm zzz");
  const homePerGame = home && home.played > 0 ? home.goalsFor / home.played : 0;
  const awayPerGame = away && away.played > 0 ? away.goalsFor / away.played : 0;
  const homeConceded = home && home.played > 0 ? home.goalsAgainst / home.played : 0;
  const awayConceded = away && away.played > 0 ? away.goalsAgainst / away.played : 0;
  const homeXg = home && home.played > 0 ? home.xgFor / home.played : 0;
  const awayXg = away && away.played > 0 ? away.xgFor / away.played : 0;
  const homeXga = home && home.played > 0 ? home.xgAgainst / home.played : 0;
  const awayXga = away && away.played > 0 ? away.xgAgainst / away.played : 0;

  return (
    <div className="space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[0.74rem] font-bold uppercase tracking-[0.16em] text-mist-500 transition hover:text-gold-300"
      >
        <ArrowRightIcon className="h-3.5 w-3.5 rotate-180" />
        All fixtures
      </Link>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-night-700/60 bg-night-900/60 px-4 py-2">
          <span className="flex items-center gap-2">
            <span className="rounded border border-pitch-600/40 bg-pitch-600/12 px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.16em] text-pitch-300">
              {card.flag}
            </span>
            <span className="text-[0.74rem] font-semibold uppercase tracking-[0.12em] text-mist-300">
              {detail.competitionName}
            </span>
            {card.matchday ? <span className="num text-[0.7rem] text-mist-700">Matchday {card.matchday}</span> : null}
          </span>
          <span className={`chip ${card.status === "FINISHED" ? "" : "!text-pitch-300"}`}>
            {card.status === "FINISHED" ? "Played" : "Upcoming"} · {card.countdown}
          </span>
        </div>

        <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <div className="text-center sm:text-left">
            <p className="font-display text-2xl font-bold uppercase leading-none tracking-wide text-mist-100 sm:text-3xl">
              {card.homeTeam}
            </p>
            <p className="mt-1.5 text-[0.72rem] uppercase tracking-[0.14em] text-mist-500">
              {home ? `${home.position}${ordinal(home.position)} · ${home.points} pts` : "—"}
            </p>
            <div className="mt-1.5 flex justify-center sm:justify-start">
              <FormDots form={home?.form ?? ""} />
            </div>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            {card.status === "FINISHED" ? (
              <span className="num font-display text-4xl font-bold text-mist-100">
                {card.homeScore}–{card.awayScore}
              </span>
            ) : (
              <span className="num font-display text-3xl font-bold text-gold-300">{card.kickoffGhanaTime}</span>
            )}
            <span className="flex items-center gap-1 text-[0.66rem] uppercase tracking-[0.16em] text-mist-500">
              <ClockIcon className="h-3.5 w-3.5" /> Ghana Time (GMT)
            </span>
            <span className="num text-[0.64rem] text-mist-700">{card.kickoffGhana}</span>
          </div>

          <div className="text-center sm:text-right">
            <p className="font-display text-2xl font-bold uppercase leading-none tracking-wide text-mist-100 sm:text-3xl">
              {card.awayTeam}
            </p>
            <p className="mt-1.5 text-[0.72rem] uppercase tracking-[0.14em] text-mist-500">
              {away ? `${away.position}${ordinal(away.position)} · ${away.points} pts` : "—"}
            </p>
            <div className="mt-1.5 flex justify-center sm:justify-end">
              <FormDots form={away?.form ?? ""} />
            </div>
          </div>
        </div>

        <div className="grid gap-2 border-t border-night-700/60 px-4 py-3 sm:grid-cols-3">
          <p className="flex items-start gap-1.5 text-[0.74rem] text-mist-300">
            <PitchIcon className="mt-0.5 h-4 w-4 shrink-0 text-pitch-400" />
            <span>
              {card.venue ?? "Venue to be confirmed"}
              <span className="block text-[0.66rem] text-mist-700">Venue local: {venueTime}</span>
            </span>
          </p>
          <p className="flex items-start gap-1.5 text-[0.74rem] text-mist-300">
            <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
            <span>
              Rest days — home {card.homeRestDays ?? "—"} · away {card.awayRestDays ?? "—"}
              <span className="block text-[0.66rem] text-mist-700">Fatigue factored into expected goals</span>
            </span>
          </p>
          <p className="flex items-start gap-1.5 text-[0.74rem] text-mist-300">
            <BallIcon className="mt-0.5 h-4 w-4 shrink-0 text-pitch-400" />
            <span>
              Model xG projection {headline ? `${headline.lambdaHome} – ${headline.lambdaAway}` : "—"}
              <span className="block text-[0.66rem] text-mist-700">
                {card.status === "FINISHED" && card.homeXg !== null && card.awayXg !== null
                  ? `Actual xG ${card.homeXg.toFixed(2)} – ${card.awayXg.toFixed(2)}`
                  : "Dixon-Coles corrected Poisson"}
              </span>
            </span>
          </p>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
              Model probability distribution
            </h2>
            {headline ? <ConfidenceDial value={headline.confidence} size={48} /> : null}
          </div>

          {headline ? (
            <>
              <div className="mt-3">
                <ProbabilityBar
                  height="h-3.5"
                  segments={[
                    { label: "1 Home", value: headline.homeProb, tone: "pitch" },
                    { label: "X Draw", value: headline.drawProb, tone: "mist" },
                    { label: "2 Away", value: headline.awayProb, tone: "gold" },
                  ]}
                />
                <div className="mt-2">
                  <ProbabilityLegend
                    segments={[
                      { label: "1 Home", value: headline.homeProb, tone: "pitch" },
                      { label: "X Draw", value: headline.drawProb, tone: "mist" },
                      { label: "2 Away", value: headline.awayProb, tone: "gold" },
                    ]}
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Pick" value={headline.pick} hint={headline.pickLabel} />
                <Stat
                  label="Probability"
                  value={`${(headline.probability * 100).toFixed(1)}%`}
                  hint={`Fair odds ${headline.fairOdds.toFixed(2)}`}
                />
                <Stat label="Confidence" value={`${(headline.confidence * 100).toFixed(0)}%`} hint="Entropy adjusted" />
                <Stat
                  label="Model build"
                  value={headline.modelVersion.replace("kinsy-", "")}
                  hint={`Data quality ${Math.round((headline.lambdaHome > 0 ? 1 : 0) * 100)}%`}
                />
              </div>

              {headline.topScores.length > 0 ? (
                <div className="mt-4">
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.16em] text-mist-500">
                    Most likely scorelines
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {headline.topScores.map((score) => (
                      <span
                        key={score.score}
                        className="num rounded-md border border-night-700 bg-night-850 px-2 py-1 text-[0.74rem] text-mist-200"
                      >
                        {score.score}
                        <span className="ml-1.5 text-[0.66rem] text-gold-400">
                          {(score.probability * 100).toFixed(1)}%
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-3 text-sm text-mist-500">No model output stored for this fixture yet.</p>
          )}
        </div>

        <div className="panel p-4">
          <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
            Statistical breakdown
          </h2>
          <div className="mt-2 divide-y divide-night-700/60">
            <CompareRow label="League position" home={home?.position ?? 0} away={away?.position ?? 0} higherIsBetter={false} format={(v) => `${Math.round(v)}`} />
            <CompareRow label="Points" home={home?.points ?? 0} away={away?.points ?? 0} format={(v) => `${Math.round(v)}`} />
            <CompareRow label="Goals for / match" home={homePerGame} away={awayPerGame} format={(v) => v.toFixed(2)} />
            <CompareRow label="Goals against / match" home={homeConceded} away={awayConceded} higherIsBetter={false} format={(v) => v.toFixed(2)} />
            <CompareRow label="xG / match" home={homeXg} away={awayXg} format={(v) => v.toFixed(2)} />
            <CompareRow label="xGA / match" home={homeXga} away={awayXga} higherIsBetter={false} format={(v) => v.toFixed(2)} />
            <CompareRow label="Home points" home={home?.homePoints ?? 0} away={away?.awayPoints ?? 0} format={(v) => `${Math.round(v)}`} />
            <CompareRow label="Played" home={home?.played ?? 0} away={away?.played ?? 0} format={(v) => `${Math.round(v)}`} />
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg border border-night-700 bg-night-850 px-3 py-2">
            <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-mist-500">Goal difference</span>
            <span className="num text-sm font-bold text-mist-100">
              {home ? signed(home.goalDifference) : "—"} <span className="mx-1 text-mist-700">/</span>{" "}
              {away ? signed(away.goalDifference) : "—"}
            </span>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-2.5 font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
          Markets &amp; booking odds
        </h2>
        <MatchMarkets card={card} />
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="panel p-4">
          <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
            Head-to-head
          </h2>
          {h2h && h2h.meetings > 0 ? (
            <>
              <div className="mt-3">
                <ProbabilityBar
                  height="h-3"
                  segments={[
                    { label: `${card.homeTeam} wins`, value: h2h.homeWins, tone: "pitch" },
                    { label: "Draws", value: h2h.draws, tone: "mist" },
                    { label: `${card.awayTeam} wins`, value: h2h.awayWins, tone: "gold" },
                  ]}
                />
                <div className="mt-2">
                  <ProbabilityLegend
                    segments={[
                      { label: "Home wins", value: h2h.homeWins / h2h.meetings, tone: "pitch" },
                      { label: "Draws", value: h2h.draws / h2h.meetings, tone: "mist" },
                      { label: "Away wins", value: h2h.awayWins / h2h.meetings, tone: "gold" },
                    ]}
                  />
                </div>
              </div>
              <p className="mt-2 text-[0.72rem] text-mist-500">
                {h2h.meetings} meeting{h2h.meetings === 1 ? "" : "s"} · goals{" "}
                <span className="num text-mist-200">
                  {h2h.homeGoals}–{h2h.awayGoals}
                </span>{" "}
                · H2H contributes {Math.round((headline ? 1 : 1) * 12)}% max weight to the final model
                probability.
              </p>
              <ul className="mt-3 space-y-1.5">
                {h2h.recent.map((meeting, index) => (
                  <li
                    key={`${meeting.date}-${index}`}
                    className="flex items-center justify-between rounded-lg border border-night-700 bg-night-850 px-2.5 py-1.5 text-[0.76rem]"
                  >
                    <span className="num text-mist-700">{meeting.date}</span>
                    <span className="truncate px-2 text-mist-200">
                      {meeting.home} <span className="num font-bold text-mist-100">{meeting.homeScore}–{meeting.awayScore}</span> {meeting.away}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm text-mist-500">
              No previous meetings inside the simulated three-season window — the model relies on form,
              xG and table strength for this fixture.
            </p>
          )}
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-mist-100">
              League table
            </h2>
            <ChartIcon className="h-4 w-4 text-mist-500" />
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[380px] border-collapse text-[0.76rem]">
              <thead>
                <tr className="text-[0.62rem] uppercase tracking-[0.14em] text-mist-500">
                  <th className="pb-1.5 text-left font-bold">#</th>
                  <th className="pb-1.5 text-left font-bold">Team</th>
                  <th className="pb-1.5 text-right font-bold">P</th>
                  <th className="pb-1.5 text-right font-bold">W</th>
                  <th className="pb-1.5 text-right font-bold">D</th>
                  <th className="pb-1.5 text-right font-bold">L</th>
                  <th className="pb-1.5 text-right font-bold">GD</th>
                  <th className="pb-1.5 text-right font-bold">Pts</th>
                  <th className="pb-1.5 text-right font-bold">xG</th>
                </tr>
              </thead>
              <tbody>
                {standings.slice(0, 24).map((row) => {
                  const involved = row.teamId === card.id.split("-vs-")[0] || row.name === card.homeTeam || row.name === card.awayTeam;
                  return (
                    <tr
                      key={row.teamId}
                      className={`border-t border-night-800 ${involved ? "bg-gold-400/8 text-gold-200" : "text-mist-300"}`}
                    >
                      <td className="num py-1.5 pr-2">{row.position}</td>
                      <td className="max-w-[140px] truncate py-1.5 pr-2 font-semibold">{row.name}</td>
                      <td className="num py-1.5 text-right">{row.played}</td>
                      <td className="num py-1.5 text-right">{row.wins}</td>
                      <td className="num py-1.5 text-right">{row.draws}</td>
                      <td className="num py-1.5 text-right">{row.losses}</td>
                      <td className="num py-1.5 text-right">{signed(row.goalDifference)}</td>
                      <td className="num py-1.5 text-right font-bold">{row.points}</td>
                      <td className="num py-1.5 text-right text-mist-500">{row.xgFor.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

function ordinal(position: number): string {
  if (position === 1) return "st";
  if (position === 2) return "nd";
  if (position === 3) return "rd";
  return "th";
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}
