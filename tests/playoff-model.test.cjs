const test = require("node:test"),
  assert = require("node:assert/strict");
const sample = {
  league: 1907081848,
  year: 2026,
  teams: Array.from({ length: 6 }, (_, i) => ({
    seed: i + 1,
    scores: Array.from({ length: 14 }, (_, w) => 100 + w * 3 - i),
  })),
  rounds: [
    [
      [3, 4, 0, 0],
      [2, 5, 0, 0],
    ],
  ],
};
test("title odds, semifinal paths and independent seeds", async () => {
  const { simulate, price, joint } = await import("../the-league/model.js");
  const { teams, games, N } = simulate(sample),
    second = simulate(sample, 97);
  assert.equal(
    teams.reduce((s, t) => s + t.title, 0),
    N,
  );
  assert.equal(
    teams.reduce((s, t) => s + t.final, 0),
    2 * N,
  );
  assert.equal(teams[1].opp[2] + teams[1].opp[5], N);
  assert(
    teams.every((t, i) => Math.abs(t.title - second.teams[i].title) < N * 0.01),
  );
  assert.equal(joint(games, [1, 4]), 0);
  assert.equal(joint(games, [1]), games[0].wins / N);
  assert(joint(games, [1, 2, 7, 8]) < joint(games, [1, 7]));
  assert.equal(price(0.4), "+150");
  assert.equal(price(0.99, 0.045), "—");
  assert.throws(() => simulate({ ...sample, league: 290466 }));
});
test("completed results remove eliminated teams", async () => {
  const { simulate } = await import("../the-league/model.js");
  const { teams, N } = simulate({
    ...sample,
    rounds: [
      ...sample.rounds,
      [
        [0, 3, 0, 0],
        [1, 2, 0, 0],
      ],
      [[0, 2, 0, 0]],
    ],
  });
  assert.equal(teams[0].title + teams[2].title, N);
  assert.equal(teams[1].title, 0);
});
test("champion, finalist and exact pair futures use bracket trials and freeze submitted prices", async () => {
  const { simulate } = await import("../the-league/model.js");
  const { prediction } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const { futures } = simulate(sample);
  const board = {
    ...sample,
    futures,
    at: new Date().toISOString(),
    closes: new Date(Date.now() + 60000).toISOString(),
    members: ["X"],
    teams: sample.teams.map((t, i) => ({ ...t, name: "Team " + i })),
  };
  const submit = (...selections) =>
    prediction(board, { name: "X", selections, version: board.at, stake: 50 });
  for (const [market, expected] of [
    ["Champion", 1],
    ["Reach final", 2],
    ["Final matchup", 1],
  ]) {
    const entries = Object.entries(futures).filter(
      ([, f]) => f.market === market,
    );
    assert(
      Math.abs(entries.reduce((s, [, f]) => s + f.p, 0) - expected) < 1e-8,
    );
    const id = Number(entries[0][0]);
    const slip = submit(id);
    assert(slip.items[0].includes(market));
    const saved = slip.ticket.odds;
    futures[id].p = 0.01;
    assert.notEqual(submit(id).ticket.odds, saved);
    assert.equal(slip.ticket.odds, saved);
  }
  assert(
    !Object.values(futures).some((f) => f.ids.includes(0) && f.ids.includes(3)),
  );
  for (const picks of [[100, 1], [100, 101], [400], ["100"]])
    assert.equal(submit(...picks), null);
});
test("DU and The League reject mismatched snapshots and have separate app scopes", async () => {
  const fs = require("node:fs");
  const { simulate } = await import("../the-league/model.js");
  const du = { ...sample, league: 290466 };
  assert.throws(() => simulate(du));
  assert.throws(() => simulate(sample, 42, 100, 290466));
  assert.equal(simulate(du, 42, 100, 290466).teams.length, 6);
  for (const path of ["the-league", "du-shamers/playoffs"]) {
    const m = JSON.parse(
      fs.readFileSync(path + "/manifest.webmanifest", "utf8"),
    );
    assert.equal(m.scope, "/" + path + "/");
    assert.equal(m.scope, m.id);
    assert.equal(m.scope, m.start_url);
  }
});
for (const league of [290466, 320168]) test(league + " consolation movement and separate simulated tickets", async () => {
  const { simulate } = await import("../the-league/model.js");
  const { prediction, summarize } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const b = {
    ...sample,
    type: "consolation",
    league,
    at: new Date().toISOString(),
    teams: sample.teams.map((t, i) => ({
      ...t,
      seed: i + (league === 320168 ? 9 : 7),
      name: "Seed " + (i + (league === 320168 ? 9 : 7)),
    })),
    rounds: [
      [
        [0, 1, 0, 0],
        [2, 3, 0, 0],
        [4, 5, 0, 0],
      ],
    ],
  };
  const { teams, games, N, futures } = simulate(b, 42, 50000, league);
  assert.equal(
    teams.reduce((sum, t) => sum + t.title, 0),
    N,
  );
  assert.equal(
    teams.reduce((sum, t) => sum + t.final, 0),
    2 * N,
  );
  for (const t of teams)
    assert.equal(
      t.opp.reduce((a, b) => a + b),
      N,
    );
  assert.equal(teams[0].opp[1], 0);
  assert.equal(teams[0].opp[2] + teams[0].opp[3], games[0].wins);
  assert.equal(teams[0].opp[4] + teams[0].opp[5], N - games[0].wins);
  const board = {
    league,
    members: ["A"],
    closes: new Date(Date.now() + 60000).toISOString(),
    consolation: { ...b, futures, lines: games, outcomes: summarize(games) },
  };
  const input = {
    name: "A",
    stake: 50,
    group: "consolation",
    version: b.at,
    selections: [1, 7, 13],
  };
  const ticket = prediction(board, input);
  assert.equal(ticket.ticket.group, "consolation");
  assert.equal(ticket.items.length, 3);
  assert.match(
    prediction(board, { ...input, selections: [100] }).items[0],
    league === 320168 ? /9th place/ : /7th place/,
  );
  assert.equal(prediction({ ...board, league: 1907081848 }, input), null);
  assert.equal(prediction(board, { ...input, group: "other" }), null);
  assert.equal(prediction(board, { ...input, selections: [18] }), null);
});

test("Hunt Ball uses four quarterfinals and fixed semifinal paths regardless of ESPN order", async () => {
  const { simulate } = await import("../the-league/model.js");
  const board = {
    ...sample, league: 320168,
    teams: Array.from({ length: 8 }, (_, i) => ({ ...sample.teams[i % 6], seed: i + 1 })),
    rounds: [[[2,5,0,0],[0,7,0,0],[1,6,0,0],[3,4,0,0]]],
  };
  const { teams, games, futures, N } = simulate(board, 42, 5000, board.league);
  assert.equal(games.length, 4);
  assert.equal(teams.reduce((s,t) => s + t.title, 0), N);
  assert.equal(teams.reduce((s,t) => s + t.final, 0), 2*N);
  const left = [0,7,3,4];
  const pairs = Object.values(futures).filter(f => f.ids.length === 2);
  assert.equal(pairs.length,16);
  for(const {ids:[a,b]} of pairs) assert.notEqual(left.includes(a),left.includes(b));
});
