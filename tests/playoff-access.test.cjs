const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  { stripTypeScriptTypes } = require("node:module");
for (const du of [false, true]) test((du ? "DU invitation" : "Public League access") + " cannot grant commissioner rights", async () => {
  let handler;
  const source = fs
    .readFileSync("supabase/functions/_shared/playoff-service.ts", "utf8")
    .replace(/^import .*$/gm, "");
  const sandbox = {
    Response,
    validEndpoint: () => true,
    createClient: () => ({
      from: () => ({select(){return this},order(){return this},neq(field,value){return {data:field==="status" && value==="hidden" ? [] : ["hidden"]}},eq(){return this},maybeSingle:async()=>({data:{invite:"x".repeat(40)}})}),
      auth: { getUser: async () => ({ data: { user: null } }) },
    }),
    Deno: { env: { get: () => "x".repeat(40) }, serve: (f) => (handler = f) },
  };
  vm.runInNewContext(stripTypeScriptTypes(source.replace("export function","function")+"\nregisterPlayoffs("+du+")"), sandbox);
  for (const action of ["moderate", "publish", "enable", "test", "disable"]) {
    const r = await handler(
      new Request("https://example.com", {
        method: "POST",
        body: JSON.stringify({
          action,
          status: "hidden",
          publisher: true,
          guest: "x".repeat(40),
        }),
      }),
    );
    assert.equal(r.status, du ? 403 : 401);
  }
  const r = await handler(
    new Request("https://example.com", {
      method: "POST",
      body: JSON.stringify({ action: "list" }),
    }),
  );
  assert.equal(r.status, du ? 401 : 200);
  if (!du) assert.deepEqual(await r.json(), { rows: [] });
});
test("prediction rules reject stale, conflicting and late selections", async () => {
  const { prediction } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const board = {
    outcomes: { 7: 1, 56: 1 },
    members: ["A"],
    teams: [{ name: "A" }, { name: "B" }],
    rounds: [[[0, 1, 0, 0]]],
    at: new Date().toISOString(),
    closes: new Date(Date.now() + 60000).toISOString(),
    lines: [{ spread: 2, total: 200 }],
  };
  const entry = {
    stake: 10,
    selections: [1, 2],
    version: board.at,
    name: "A",
  };
  assert.equal(prediction(board, entry).items.length, 2);
  for (const change of [
    { selections: [0, 1] },
    { name: "C" },
    { version: "old" },
    { selections: [1, 4] },
  ])
    assert.equal(prediction(board, { ...entry, ...change }), null);
  assert.equal(prediction(board, entry, Date.parse(board.closes)), null);
});
test("play points, joint outcomes, and simulated return calculations", async () => {
  const { quoteTicket, summarize } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const board = { outcomes: summarize([{ samples: [7, 7, 11, 56] }]) };
  assert.equal(quoteTicket(board, [0], 10).total, 19.09);
  assert.equal(quoteTicket(board, [1, 2], 10).odds, -109);
  for (const stake of [1, 5, 10])
    assert.equal(quoteTicket(board, [0], stake).stake, stake);
  for (const stake of [0, 2, 4, 6, 9, 11, 25, 50, 100, 1001, NaN, 1.5, "10", -2])
    assert.equal(quoteTicket(board, [0], stake), null);
});
