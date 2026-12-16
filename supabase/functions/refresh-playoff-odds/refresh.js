import { optimize } from "./optimizer.js";
import { simulate } from "../../../the-league/model.js";
import { summarize } from "../playoff-board/predictions.js";

const api =
  "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026";
async function read(url, cookie) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, {
        headers: {
          Accept: "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error();
      return await r.json();
    } catch {
      if (attempt) throw Error("espn_read_failed");
    }
  }
}
export async function sources(league, s2, swid) {
  if (!s2 || !swid) throw Error("missing_espn_config");
  return Promise.all([
    read(
      api +
        "/segments/0/leagues/" +
        league +
        "?view=mRoster&view=mTeam&view=mSettings&view=mMatchupScore",
      "espn_s2=" + s2 + "; SWID=" + swid,
    ),
    read(api + "?view=proTeamSchedules_wl"),
  ]);
}
function requireData(check, reason) {
  if (!check) throw Error(reason);
}
function matches(a, teams, ladder, week) {
  const ids = teams.map((t) => t.id);
  const rounds = [];
  for (let w = 15; w <= week; w++) {
    const fixtures = a.schedule.filter(
      (g) =>
        g.matchupPeriodId === w &&
        g.playoffTierType ===
          (ladder ? "LOSERS_CONSOLATION_LADDER" : "WINNERS_BRACKET") &&
        g.away?.teamId &&
        g.home?.teamId,
    );
    const games = fixtures.map((g) => [
      ids.indexOf(g.home.teamId),
      ids.indexOf(g.away.teamId),
      g.home.totalPoints ?? 0,
      g.away.totalPoints ?? 0,
    ]);
    const participants = games.flatMap((g) => g.slice(0, 2));
    requireData(
      games.length === (ladder ? 3 : ids.length === 8 && w === 15 ? 4 : w === 17 ? 1 : 2) &&
        !participants.includes(-1) &&
        new Set(participants).size === participants.length,
      "pairings_unconfirmed",
    );
    if (w === 15) {
      if (ladder)
        games.sort((a, b) => Math.min(a[0], a[1]) - Math.min(b[0], b[1]));
      requireData(
        games
          .map((g) => g.slice(0, 2).sort().join(""))
          .sort()
          .join(",") === (ladder ? "01,23,45" : ids.length === 8 ? "07,16,25,34" : "25,34"),
        "unexpected_seeds",
      );
    } else if (ladder) {
      const prior = rounds.at(-1);
      const win = prior.map(([x, y, h, v]) => (h > v ? x : y)),
        loss = prior.map(([x, y, h, v]) => (h > v ? y : x));
      const expected = [
        [win[0], win[1]],
        [loss[0], win[2]],
        [loss[1], loss[2]],
      ];
      const index = (g) =>
        expected.findIndex((p) => p.includes(g[0]) && p.includes(g[1]));
      requireData(
        prior.every((g) => g[2] !== g[3]) && games.every((g) => index(g) >= 0),
        "ladder_review",
      );
      games.sort((a, b) => index(a) - index(b));
    }
    rounds.push(games);
  }
  return rounds;
}
export function build(league, a, season, now = new Date()) {
  const hunt = league === 320168, du = league === 290466,
    week = a.scoringPeriodId,
    settings = a.settings?.scheduleSettings;
  requireData(
    [290466, 1907081848, 320168].includes(league) &&
      a.id === league &&
      a.seasonId === 2026 &&
      a.teams.length === (hunt ? 14 : du ? 12 : 10) &&
      settings.playoffTeamCount === (hunt ? 8 : 6) &&
      !settings.playoffReseed,
    "wrong_league",
  );
  requireData(
    [15, 16, 17].includes(week) && settings.matchupPeriods[week]?.length === 1,
    "outside_playoffs",
  );
  const field = [...a.teams].sort((x, y) => x.playoffSeed - y.playoffSeed);
  requireData(
    field.every((t, i) => t.playoffSeed === i + 1 && t.name) &&
      new Set(field.map((t) => t.name)).size === field.length,
    "invalid_seeds",
  );
  const pros = season.settings.proTeams.filter((t) => t.id !== 0);
  const dates = pros
    .flatMap((t) => t.proGamesByScoringPeriod?.[week] || [])
    .filter((g) => g.validForLocking !== false && g.date > 0);
  const start = Math.min(...dates.map((g) => g.date));
  requireData(
    new Set(dates.map((g) => g.id)).size === 16 &&
      Math.abs(
        start - Date.parse("2026-12-18T01:15:00Z") - (week - 15) * 604800000,
      ) < 86400000,
    "schedule_unverified",
  );
  const at = now.toISOString(),
    closes = new Date(start).toISOString();
  const members = field.map((t) => t.name);
  function group(entrants, ladder) {
    const rounds = matches(a, entrants, ladder, week);
    const teams = entrants.map((t) => {
      const scores = Array.from({ length: 14 }, (_, i) => {
        const g = a.schedule.find(
          (g) =>
            g.matchupPeriodId === i + 1 &&
            (g.home?.teamId === t.id || g.away?.teamId === t.id),
        );
        const pts = (g?.home?.teamId === t.id ? g.home : g?.away)?.totalPoints;
        requireData(Number.isFinite(pts), "missing_history");
        return Math.round(pts * 100) / 100;
      });
      const entries = t.roster?.entries;
      const weekly = (w) =>
        optimize(
          entries,
          a.settings.rosterSettings.lineupSlotCounts,
          w,
          new Set(pros.filter((p) => p.byeWeek === w).map((p) => p.id)),
        );
      const current = weekly(week);
      requireData(
        current.projection > 0 && current.starters.length >= 7,
        "incomplete_projections",
      );
      const future = {};
      for (let w = week + 1; w <= 17; w++) {
        const later = weekly(w);
        if (
          later.projection > 0 &&
          later.coverage >= current.coverage &&
          later.openSlots.length === 0
        )
          future[w] = later.projection;
      }
      const wins = scores.reduce((sum, score, i) => {
        const game = a.schedule.find(
          (g) =>
            g.matchupPeriodId === i + 1 &&
            (g.home?.teamId === t.id || g.away?.teamId === t.id),
        );
        return (
          sum +
          Number(
            (game.winner === "HOME"
              ? game.home
              : game.winner === "AWAY"
                ? game.away
                : null
            )?.teamId === t.id,
          )
        );
      }, 0);
      return {
        seed: t.playoffSeed,
        team_id: t.id,
        name: t.name,
        record: wins + "-" + (14 - wins),
        scores,
        ...current,
        future,
      };
    });
    const result = {
      at,
      teams,
      rounds,
      ...(ladder ? { type: "consolation" } : {}),
    };
    const { games, futures } = simulate(
      { ...result, league, year: 2026 },
      42,
      50000,
      league,
    );
    return {
      ...result,
      futures,
      outcomes: summarize(games),
      lines: games.map(({ spread, total }) => ({ spread, total })),
    };
  }
  return {
    league,
    year: 2026,
    at,
    closes,
    members,
    fixedDemo: true,
    daily: true,
    ...group(field.slice(0, hunt ? 8 : 6), false),
    ...(du || hunt ? { consolation: group(field.slice(hunt ? 8 : 6), true) } : {}),
  };
}
