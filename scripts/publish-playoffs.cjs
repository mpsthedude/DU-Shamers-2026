// Explicit manual publish only. The Edge Function verifies publisher membership.
const fs = require("node:fs");
const path = require("node:path");
async function publish() {
  const du = process.argv.includes("--du");
  const league = du ? 290466 : 1907081848;
  const scope = du ? "DU_PLAY" : "TL";
  const board = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        du ? "../.local/du/board.json" : "../.local/tl/board.json",
      ),
      "utf8",
    ),
  );
  const { simulate } = await import("../the-league/model.js");
  const { summarize } =
    await import("../supabase/functions/playoff-board/predictions.js");
  for (const group of du ? [board, board.consolation] : [board]) {
    const { games, futures } = simulate(
      { ...group, league, year: board.year },
      42,
      50000,
      league,
    );
    group.futures = futures;
    group.outcomes = summarize(games);
    group.lines = games.map(({ spread, total }) => ({ spread, total }));
  }
  board.closes = process.env[scope + "_PICKS_CLOSE"];
  board.fixedDemo = true;
  if (!Number.isFinite(Date.parse(board.closes)))
    throw Error("Set the league cutoff to the verified kickoff in ISO UTC");
  const token = process.env[scope + "_PUBLISHER_TOKEN"];
  if (
    !token ||
    board.league !== league ||
    board.year !== 2026 ||
    Date.now() - Date.parse(board.at) > 6 * 3600000
  )
    throw Error("Fresh private snapshot and publisher session required");
  const res = await fetch(
    "https://xvnkwtiydyrksucgiphi.supabase.co/functions/v1/" +
      (du ? "du-playoff-board" : "playoff-board"),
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
