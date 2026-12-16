const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
export function price(p, margin = 0) {
  const q = p * (1 + margin);
  if (!(q > 0 && q < 1)) return "—";
  return q >= 0.5
    ? "-" + Math.round((100 * q) / (1 - q))
    : "+" + Math.round((100 * (1 - q)) / q);
}
export function simulate(
  data,
  seed = 42,
  N = 50000,
  expectedLeague = 1907081848,
) {
  if (
    ![1907081848, 290466, 320168].includes(expectedLeague) ||
    data.league !== expectedLeague ||
    data.year !== 2026 ||
    data.teams.length !== (expectedLeague === 320168 && data.type !== "consolation" ? 8 : 6)
  )
    throw Error("League mismatch");
  const round = data.rounds.length - 1;
  const ladder = data.type === "consolation";
  if (
    ladder &&
    (![290466,320168].includes(expectedLeague) ||
      round > 2 ||
      data.rounds.some(
        (g) =>
          g.length !== 3 ||
          g
            .flatMap((x) => x.slice(0, 2))
            .sort()
            .join() !== "0,1,2,3,4,5",
      ))
  )
    throw Error("Invalid consolation ladder");
  const teams = data.teams.map((t) => {
    const mean = avg(t.scores),
      recent = avg(t.scores.slice(-4)),
      base = 0.7 * mean + 0.3 * recent;
    const valid =
      t.projection > 0 &&
      !t.starters.some((p) =>
        ["OUT", "IR", "BYE", "SUSPENSION"].includes(p.status),
      );
    // Future weeks use exact optimized projections if supplied. Until then use
    // optimized current roster strength as a proxy, never a manager lineup.
    const forecast = [15, 16, 17].map((w) => {
      const points = t.future?.[w] ?? (t.future && valid ? t.projection : null);
      return points > 0 ? 0.65 * points + 0.25 * mean + 0.1 * recent : base;
    });
    return {
      forecast,
      ...t,
      mean,
      recent,
      base,
      mu: valid ? 0.65 * t.projection + 0.25 * mean + 0.1 * recent : base,
      variance: (avg(t.scores.map((x) => (x - mean) ** 2)) * 14) / 13,
      final: 0,
      title: 0,
      opp: Array(data.teams.length).fill(0),
    };
  });
  const pooled = avg(teams.map((t) => t.variance));
  teams.forEach((t) => (t.sd = Math.sqrt((14 * t.variance + 8 * pooled) / 22)));
  const half = (x) => Math.round(x * 2) / 2;
  const games = data.rounds.at(-1).map(([a, b, x, y]) => ({
    ids: [a, b],
    scores: [x, y],
    started: !!(x || y),
    spread: half(teams[b].mu - teams[a].mu),
    total: half(teams[a].mu + teams[b].mu),
    wins: 0,
    samples: new Uint8Array(N),
  }));
  const rand = () =>
    ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) + 0.5) / 4294967296;
  function score(i, step = round) {
    const t = teams[i];
    return (
      (step === round ? t.mu : t.forecast[step]) +
      t.sd * Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand())
    );
  }
  const win = (a, b, step = 2) => (score(a, step) > score(b, step) ? a : b);
  const pairs = new Map();
  for (let r = 0; r < N; r++) {
    let winners = games.map((g) => {
      const [a, b] = g.ids,
        x = score(a),
        y = score(b);
      g.samples[r] =
        (x + g.spread > y ? 1 : 8) |
        (x > y ? 2 : 16) |
        (x + y > g.total ? 4 : 32);
      if (x > y) g.wins++;
      return x > y ? a : b;
    });
    if (ladder) {
      let pairsNow = games.map((g) => g.ids);
      // Each winner rises one game, each loser drops one. The ends stay put.
      for (let step = round; step < 2; step++) {
        const losers = pairsNow.map(([a, b], j) => (winners[j] === a ? b : a));
        pairsNow = [
          [winners[0], winners[1]],
          [losers[0], winners[2]],
          [losers[1], losers[2]],
        ];
        if (step === round)
          for (const [a, b] of pairsNow) {
            teams[a].opp[b]++;
            teams[b].opp[a]++;
          }
        winners = pairsNow.map(([a, b]) => win(a, b, step + 1));
      }
      const [a, b] = pairsNow[0];
      teams[a].final++;
      teams[b].final++;
      teams[winners[0]].title++;
      if (round < 2) {
        const pair = Math.min(a, b) * 6 + Math.max(a, b);
        pairs.set(pair, (pairs.get(pair) || 0) + 1);
      }
      continue;
    }
    if (round === 0 && expectedLeague === 320168) {
      const advance = (a,b) => {
        teams[a].opp[b]++;
        teams[b].opp[a]++;
        return win(a,b,1);
      };
      const winnerOf = i => winners[games.findIndex(g => g.ids.includes(i))];
      winners = [advance(winnerOf(0),winnerOf(3)),advance(winnerOf(1),winnerOf(2))];
    } else if (round === 0) {
      const opp = winners.find((i) => i === 3 || i === 4),
        other = winners.find((i) => i !== opp);
      teams[0].opp[opp]++;
      teams[1].opp[other]++;
      winners = [win(0, opp, 1), win(1, other, 1)];
    }
    for (const i of round === 2 ? games[0].ids : winners) teams[i].final++;
    if (round < 2) {
      const pair = Math.min(...winners) * teams.length + Math.max(...winners);
      pairs.set(pair, (pairs.get(pair) || 0) + 1);
    }
    teams[round === 2 ? winners[0] : win(...winners)].title++;
  }
  // Market ids are disjoint from the weekly selection bitmask.
  const futures = {};
  function add(id, market, ids, count) {
    if (count > 0 && count < N) futures[id] = { market, ids, p: count / N };
  }
  teams.forEach((t, i) => {
    add(100 + i, ladder ? (expectedLeague === 320168 ? "9th place" : "7th place") : "Champion", [i], t.title);
    if (round < 2)
      add(110 + i, ladder ? "Top game" : "Reach final", [i], t.final);
  });
  for (const [pair, count] of pairs)
    add(
      120 + pair,
      ladder ? "Top pairing" : "Final matchup",
      [Math.floor(pair / teams.length), pair % teams.length],
      count,
    );
  return { teams, games, N, round, futures };
}
export function joint(games, picks) {
  if (!picks.length) return 0;
  const n = games[0].samples.length;
  let count = 0;
  for (let i = 0; i < n; i++)
    if (
      picks.every((k) => games[Math.floor(k / 6)].samples[i] & (1 << (k % 6)))
    )
      count++;
  return count / n;
}
