// Explicit manual publish only. The Edge Function verifies publisher membership.
const fs = require("node:fs");
const path = require("node:path");
async function publish() {
  const board = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../.local/tl/board.json"), "utf8"),
  );
  const { simulate } = await import("../the-league/model.js");
  const { summarize } =
    await import("../supabase/functions/playoff-board/predictions.js");
  const { games, futures } = simulate(board);
  board.futures = futures;
  board.outcomes = summarize(games);
  board.lines = games.map(({ spread, total }) => ({ spread, total }));
  board.closes = process.env.TL_PICKS_CLOSE;
  board.fixedDemo = true;
  if (!Number.isFinite(Date.parse(board.closes)))
    throw Error("Set TL_PICKS_CLOSE to the verified kickoff in ISO UTC");
  const token = process.env.TL_PUBLISHER_TOKEN;
  if (
    !token ||
    board.league !== 1907081848 ||
    board.year !== 2026 ||
    Date.now() - Date.parse(board.at) > 6 * 3600000
  )
    throw Error("Fresh private snapshot and publisher session required");
  const res = await fetch(
    "https://xvnkwtiydyrksucgiphi.supabase.co/functions/v1/playoff-board",
    {
      method: "POST",
      headers: {
        apikey: "sb_publishable_oTJVPjW_EdOokBZfTSJKaA_GuUwJjOF",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "publish", board }),
      redirect: "error",
    },
  );
  if (!res.ok) throw Error("Publication failed " + res.status);
  console.log(await res.json());
}
publish().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
