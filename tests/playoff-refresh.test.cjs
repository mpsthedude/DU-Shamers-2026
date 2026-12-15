const { test } = require("node:test"),
  assert = require("node:assert/strict");
const entry = (id, points, slots, status = "ACTIVE") => ({
  lineupSlotId: 20,
  playerPoolEntry: {
    player: {
      id,
      proTeamId: id,
      fullName: "Player " + id,
      defaultPositionId: 2,
      injuryStatus: status,
      eligibleSlots: slots,
      stats: [
        {
          seasonId: 2026,
          scoringPeriodId: 15,
          statSourceId: 1,
          appliedTotal: points,
        },
      ],
    },
  },
});
test("Choose globally optimal FLEX assignments regardless of bench, order or IR slot changes", async () => {
  const { optimize } =
    await import("../supabase/functions/refresh-playoff-odds/optimizer.js");
  const slots = { 2: 1, 23: 1, 20: 5, 21: 2 };
  const roster = [
    entry(1, 10, [2, 23]),
    entry(2, 9, [2]),
    entry(3, 7, [23]),
    entry(4, 99, [2], "OUT"),
    entry(5, 80, [23], "INJURY_RESERVE"),
    entry(6, 75, [2]),
  ];
  const run = () => optimize(roster, slots, 15, new Set([6]));
  const original = run();
  assert.equal(original.projection, 19);
  assert.deepEqual(
    original.starters.map((p) => p.name),
    ["Player 2", "Player 1"],
  );
  roster
    .reverse()
    .forEach((e, i) => (e.lineupSlotId = [2, 23, 21, 20, 20, 20][i]));
  assert.deepEqual(run(), original);
  roster.push(entry(7, 20, [23]));
  assert.equal(run().projection, 30);
  assert.equal(optimize(roster, slots, 16).projection, null);
  assert.deepEqual(optimize(roster, { ...slots, 6: 1 }, 15).openSlots, ["TE"]);
});
test("Waivers change spreads, joint parlay estimates and title paths, even for a bye team", async () => {
  const { simulate, joint } = await import("../the-league/model.js");
  const { optimize } =
    await import("../supabase/functions/refresh-playoff-odds/optimizer.js");
  const team = () => ({
    scores: Array.from({ length: 14 }, (_, i) => i * 2 + 8),
    future: {},
    ...optimize([entry(1, 20, [2])], { 2: 1 }, 15),
  });
  const board = {
    league: 290466,
    year: 2026,
    teams: Array.from({ length: 6 }, team),
    rounds: [
      [
        [2, 5, 0, 0],
        [3, 4, 0, 0],
      ],
    ],
  };
  const run = () => simulate(board, 42, 20000, 290466);
  const a = run();
  Object.assign(
    board.teams[2],
    optimize([entry(1, 20, [2]), entry(2, 40, [2])], { 2: 1 }, 15),
  );
  const b = run();
  assert(b.games[0].spread < a.games[0].spread);
  assert(b.games[0].total > a.games[0].total);
  assert(joint(b.games, [1, 7]) > joint(a.games, [1, 7]));
  board.teams[0].projection = 45;
  assert(run().teams[0].title > b.teams[0].title);
});
test("Reject a superseded snapshot or missed daily update and preserve the old receipt", async () => {
  const { prediction } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const now = Date.now(),
    board = {
      daily: true,
      fixedDemo: true,
      members: ["A"],
      teams: [{ name: "A" }, { name: "B" }],
      rounds: [[[0, 1, 0, 0]]],
      lines: [{ spread: 1, total: 100 }],
      outcomes: { 7: 1, 56: 1 },
      at: new Date(now).toISOString(),
      closes: new Date(now + 48 * 3600000).toISOString(),
    };
  const request = { version: board.at, name: "A", selections: [1], stake: 25 };
  const original = prediction(board, request, now);
  assert.equal(prediction(board, request, now + 27 * 3600000), null);
  board.at = new Date(now + 1).toISOString();
  board.outcomes = { 7: 3, 56: 1 };
  assert.equal(prediction(board, request, now + 1), null);
  assert.notEqual(
    prediction(board, { ...request, version: board.at }, now + 1).ticket.odds,
    original.ticket.odds,
  );
});
