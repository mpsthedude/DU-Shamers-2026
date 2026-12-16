import { createClient } from "https://esm.sh/@supabase/supabase-js@2.115.0";
import { build, sources } from "./refresh.js";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const { nonce } = await req.json().catch(() => ({}));
  if (typeof nonce !== "string" || nonce.length !== 36)
    return new Response(null, { status: 403 });
  // Claiming the job atomically makes each 5-minute dispatch token single use.
  const { data: job } = await db
    .from("playoff_refresh_runs")
    .update({ state: "running" })
    .eq("nonce", nonce)
    .eq("state", "queued")
    .gt("created_at", new Date(Date.now() - 300000).toISOString())
    .select("league,preview")
    .maybeSingle();
  if (!job) return new Response(null, { status: 403 });
  let status = "failed",
    info = {};
  try {
    const league = job.league;
    const table = league === 320168 ? "hb_board" : league === 290466 ? "du_play_board" : "tl_board";
    const { data: prior } = await db
      .from(table)
      .select("payload")
      .eq("league", league)
      .maybeSingle();
    if (!prior && league !== 320168) throw Error("previous_board_missing");
    const [raw, pro] = await sources(
      league,
      Deno.env.get("ESPN_S2"),
      Deno.env.get("ESPN_SWID") || Deno.env.get("SWID"),
    );
    const board = build(league, raw, pro);
    const week = raw.scoringPeriodId,
      last = prior ? 14 + prior.payload.rounds.length : week - 1;
    if (week < last || week > last + 1) throw Error("invalid_week");
    if (week === last && Date.now() >= Date.parse(prior.payload.closes))
      board.closes = prior.payload.closes;
    const teams = [...board.teams, ...(board.consolation?.teams || [])];
    info = {
      week,
      teams: teams.length,
      partial: teams.filter((t) => t.openSlots.length).length,
      projections: teams.map((t) => [t.team_id, t.projection]),
      closes: board.closes,
    };
    if (job.preview) status = "verified";
    else if (!prior) {
      const { error } = await db.from(table).insert({league, payload: board});
      if (error) throw Error("initial_write_failed");
      status = "published";
    } else {
      if (week === last && Date.now() >= Date.parse(prior.payload.closes))
        status = "locked";
      else {
        const { error } = await db
          .from(table)
          .update({ payload: board })
          .eq("league", league)
          .eq("payload->>at", prior.payload.at)
          .select("league")
          .single();
        if (error) throw Error("write_conflict");
        status = "published";
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "failure";
    info = { reason: /^[a-z_]{1,48}$/.test(msg) ? msg : "refresh_failed" };
  }
  const { error } = await db
    .from("playoff_refresh_runs")
    .update({
      state: status,
      details: info,
      finished_at: new Date().toISOString(),
    })
    .eq("nonce", nonce);
  return Response.json(
    { state: status },
    { status: error || status === "failed" ? 503 : 200 },
  );
});
