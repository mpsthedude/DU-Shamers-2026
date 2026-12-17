const du = location.pathname.startsWith("/du-shamers/playoffs/");
const hunt = location.pathname.startsWith("/hunt-ball/");
const placeMarket = hunt ? "9th place" : "7th place";
const placeName = hunt ? "ninth" : "seventh";
const places = hunt ? "9–14" : "7–12";
const namespace = hunt ? "hb-" : du ? "du-play-" : "tl-";
const leagueName = hunt ? "Hunt Ball" : du ? "DU Shamers" : "The League";
const endpoint = hunt ? "hunt-ball-board" : du ? "du-playoff-board" : "playoff-board";
const appPath = hunt ? "/hunt-ball/" : du ? "/du-shamers/playoffs/" : "/the-league/";
import {
  boardForGroup,
  prediction,
  summarize,
  quoteTicket,
  stakes,
} from "./predictions.js?v=stakes1";
const link = new URLSearchParams(location.hash.slice(1)).get("league");
const guestKey = namespace + "guest";
function savedGuest() {
  try {
    return localStorage.getItem(guestKey);
  } catch {
    return null;
  }
}
if (link) history.replaceState(null, "", location.pathname + location.search);
let guest = du ? link || sessionStorage.getItem(guestKey) || savedGuest() : null;
if (!du) {
  sessionStorage.removeItem(guestKey);
  try { localStorage.removeItem(guestKey); } catch {}
}
let publisher = false,
  rows = [],
  notice = "",
  admin = false;
let shareUrl = "";
const cache = namespace + "sim-tickets";
let stake = stakes[0],
  teamChoice = "",
  alertTimer;
async function feed(action, extra = {}) {
  if (!local) return api(action, extra);
  let list = JSON.parse(localStorage.getItem(cache) || "[]");
  if (action === "list") return { rows: list };
  if (action === "submit") {
    const entry = prediction(data, extra);
    if (!entry) throw Error("Closed or expired. Refresh the board.");
    if (
      list.some(
        (r) =>
          r.name === entry.name &&
          r.week === entry.week &&
          JSON.stringify(r.items) === JSON.stringify(entry.items),
      )
    )
      throw Error("Already submitted.");
    list.unshift({
      ...entry,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      status: "new",
    });
  } else if (action === "moderate")
    list.find((r) => r.id === extra.id).status = extra.status;
  localStorage.setItem(cache, JSON.stringify(list));
  if (action === "submit") showAlert();
}
async function loadFeed() {
  try {
    rows = (await feed("list")).rows;
  } catch {
    notice = "Could not refresh league picks.";
  }
  if (page === 5) render();
}
function shared() {
  const visible = admin ? rows : rows.filter((r) => r.status !== "hidden");
  return (
    '<div class="tools"><button data-refresh>Refresh</button>' +
    (publisher
      ? "<button data-admin>" +
        (admin ? "League view" : "Commissioner dashboard") +
        "</button>"
      : "") +
    (admin && publisher && shareUrl
      ? "<button data-copy>Copy member link</button>"
      : "") +
    '</div><p role="status">' +
    esc(notice) +
    "</p><small>Simulated wagers · Self-reported team names" +
    (local ? " · This browser only" : "") +
    "</small>" +
    (admin
      ? line(
          "Submissions",
          rows.length +
            " total · " +
            rows.filter((r) => r.status === "new").length +
            " new",
        )
      : "") +
    (visible
      .map(
        (r) =>
          "<article><b>" +
          esc(r.name) +
          "</b><small>" +
          (du || hunt
            ? r.ticket?.group === "consolation"
              ? "Consolation · "
              : "Championship · "
            : "") +
          "Week " +
          r.week +
          " · " +
          new Date(r.created_at).toLocaleString("en-US", {
            timeZone: "America/Chicago",
          }) +
          " CT</small>" +
          (r.ticket ? receipt(r.ticket) : "") +
          r.items
            .map((item) => '<div class="line">' + esc(item) + "</div>")
            .join("") +
          (admin
            ? '<div class="tools">' +
              esc(r.status) +
              '<button data-review="' +
              esc(r.id) +
              '">' +
              (r.status === "hidden" ? "Restore" : "Mark reviewed") +
              "</button>" +
              (r.status !== "hidden"
                ? '<button data-hide="' + esc(r.id) + '">Hide</button>'
                : "") +
              "</div>"
            : "") +
          "</article>",
      )
      .join("") || "<p>No predictions yet.</p>")
  );
}

function receipt(t) {
  if (!t) return "<small>Choose 1, 5 or 10 play points.</small>";
  return (
    '<div class="receipt">' +
    line("Stake · " + (t.odds > 0 ? "+" : "") + t.odds, t.stake + " pts") +
    line("Potential win", "+" + t.profit.toFixed(2) + " pts") +
    line("Total return", t.total.toFixed(2) + " pts") +
    "</div>"
  );
}
function showAlert() {
  if (!publisher) return;
  const box = q("#toast");
  box.hidden = false;
  box.innerHTML =
    "<button data-inbox>New simulated wager · Review in dashboard ›</button>";
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => (box.hidden = true), 10000);
}
function submitPanel() {
  return (
    '<article><div class="k">SIMULATED ' +
    (picks.length > 1 ? picks.length + "-LEG PARLAY" : "SINGLE") +
    '</div><p><label>Your team<select id="who"><option value="">Choose a team</option>' +
    data.members
      .map(
        (name, i) =>
          '<option value="' +
          i +
          '" ' +
          (teamChoice === String(i) ? "selected" : "") +
          ">" +
          esc(name) +
          "</option>",
      )
      .join("") +
    '</select></label></p><div>Stake in play points</div><div class="tools markets" role="group" aria-label="Stake in play points">' +
    stakes
      .map((n) => '<button data-stake="' + n + '" aria-pressed="' + (stake === n) + '">' + n + (n === 1 ? " pt" : " pts") + "</button>")
      .join("") +
    '</div><div id="calc" aria-live="polite">' +
    receipt(quoteTicket(data, picks, stake)) +
    "</div><p>Everyone in " +
    leagueName +
    ' can see your simulated slip. Points have no cash value.</p><button class="tray" data-submit>Place simulated wager</button><p role="status" id="result"></p></article>'
  );
}
document.addEventListener("input", (e) => {
  if (e.target.id === "who") teamChoice = e.target.value;
});
import { simulate, price, joint } from "./model.js?v=daily1";
const q = (s) => document.querySelector(s),
  local = !du && location.origin === "http://127.0.0.1:8765";
const base = "https://xvnkwtiydyrksucgiphi.supabase.co",
  key = "sb_publishable_oTJVPjW_EdOokBZfTSJKaA_GuUwJjOF";
let token = link || new URLSearchParams(location.search).has("member") ? null : sessionStorage.getItem(namespace + "session"),
  data,
  teams,
  games,
  N,
  round,
  page = 0,
  picks = [],
  margin = 4.5,
  percent = false,
  sort = "title",
  pushKey;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const pct = (x) => (100 * x).toFixed(1) + "%",
  fmt = (x) => x.toFixed(1);
const line = (a, b) =>
  '<div class="flex line"><span>' + a + "</span><b>" + b + "</b></div>";
async function api(action, extra = {}) {
  const res = await fetch(base + "/functions/v1/" + endpoint, {
    method: "POST",
    headers: {
      apikey: key,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action,
      ...extra,
      guest: token ? undefined : guest,
    }),
    cache: "no-store",
  });
  if (res.status === 409) throw Error("Already submitted.");
  if (res.status === 422)
    throw Error(
      "Round closed or odds changed. Reload and review the latest lines.",
    );
  if (!res.ok)
    throw Error(
      "Could not access " +
        leagueName +
        ". Check your membership or sign in again.",
    );
  return res.json();
}
function team(i) {
  const t = teams[i],
    abbr = t.name
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2);
  return (
    '<div class="team"><span class="logo" style="background:' +
    ["#ffdc83", "var(--lime)", "#89c9ff", "#ff8589", "#e2b8ff", "#ffaf68"][i] +
    '">' +
    esc(abbr) +
    "</span><div><b>" +
    esc(t.name) +
    "</b><small>#" +
    t.seed +
    " · " +
    esc(t.record) +
    "</small></div></div>"
  );
}
const names = [
  "Quarterfinals",
  "Semifinals",
  "Championship",
  "My slip",
  "Alerts",
];
function quote(p) {
  return percent
    ? pct(Math.min(1, p * (1 + margin / 100)))
    : price(p, margin / 100);
}
let market = "Champion";
let rootBoard,
  ladder = false,
  sending = false;
const drafts = new Map();
function activateGroup(lower) {
  ladder = lower;
  data = boardForGroup(rootBoard, lower ? "consolation" : "championship");
  const model = simulate(data, 42, 50000, hunt ? 320168 : du ? 290466 : 1907081848);
  ({ teams, games, N, round } = model);
  const draft = drafts.get(lower);
  picks = draft?.picks || [];
  stake = draft?.stake ?? stakes[0];
  market = lower ? placeMarket : "Champion";
  if (local) data.futures = model.futures;
  const control = q("#boards");
  if (control) {
    control.hidden = !rootBoard.consolation;
    for (const b of control.querySelectorAll("button"))
      b.setAttribute(
        "aria-pressed",
        String((b.dataset.group === "consolation") === lower),
      );
  }
  setupSpotlight();
}
function chance(ids) {
  return ids[0] >= 100 ? data.futures[ids[0]].p : joint(games, ids);
}
function label(k) {
  if (k >= 100) {
    const f = data.futures[k];
    return f.market + " · " + f.ids.map((i) => esc(teams[i].name)).join(" vs ");
  }
  const g = games[Math.floor(k / 6)],
    j = k % 3,
    row = k % 6 >= 3 ? 1 : 0,
    sp = g.spread * (row ? -1 : 1);
  return j === 2
    ? "Game " + (1 + Math.floor(k / 6)) + (row ? " under " : " over ") + g.total
    : esc(teams[g.ids[row]].name) +
        (j ? " ML" : " " + (sp > 0 ? "+" : "") + sp);
}
function detail(i) {
  const t = teams[i];
  return (
    "<details><summary>" +
    esc(t.name) +
    " • " +
    fmt(t.mu) +
    " projected</summary>" +
    (!t.projection
      ? "<small>History only · ESPN has no complete lineup projection.</small>"
      : "") +
    (t.projection
      ? line("Optimal lineup", t.projection.toFixed(2) + " pts")
      : "") +
    (t.openSlots?.length
      ? "<small>Unfilled slots count as zero: " +
        esc(t.openSlots.join(", ")) +
        "</small>"
      : "") +
    line("Season / last four", fmt(t.mean) + " / " + fmt(t.recent)) +
    line("Middle 68% of scores", fmt(t.mu - t.sd) + " to " + fmt(t.mu + t.sd)) +
    (t.starters || [])
      .map((p) =>
        line(
          esc(p.slot || p.position) + " · " + esc(p.name),
          esc(
            [p.status === "ACTIVE" ? "" : p.status, p.points?.toFixed(2)]
              .filter(Boolean)
              .join(" "),
          ),
        ),
      )
      .join("") +
    "</details>"
  );
}
function distribution(g) {
  const paths = g.ids.map((i, j) => {
    const { mu, sd } = teams[i];
    const points = Array.from({ length: 101 }, (_, k) => {
      const score = 40 + k * 1.6;
      return (
        10 +
        3 * k +
        "," +
        (80 - (1150 / sd) * Math.exp(-0.5 * ((score - mu) / sd) ** 2))
      );
    });
    return (
      '<polyline fill="none" stroke="' +
      (j ? "#89c9ff" : "#b1fa45") +
      '" stroke-width="2" points="' +
      points.join(" ") +
      '"/>'
    );
  });
  return (
    '<details><summary>Projected score distributions</summary><svg viewBox="0 0 320 104" width="100%" role="img" aria-label="Estimated score distributions in fantasy points">' +
    paths.join("") +
    [40, 80, 120, 160, 200]
      .map(
        (x, i) =>
          '<text x="' +
          (10 + 75 * i) +
          '" y="97" text-anchor="middle" fill="#b7bfc3" font-size="11">' +
          x +
          "</text>",
      )
      .join("") +
    "</svg>" +
    g.ids
      .map(
        (i, j) =>
          '<span style="color:' +
          (j ? "#89c9ff" : "#b1fa45") +
          '">' +
          esc(teams[i].name) +
          " · " +
          fmt(teams[i].mu) +
          "</span><br>",
      )
      .join("") +
    "</details>"
  );
}
function game(g, id) {
  let h =
    '<article><div class="grid"><small>GAME 0' +
    (id + 1) +
    "</small><small>Spread</small><small>ML</small><small>Total</small></div>";
  g.ids.forEach((i, row) => {
    const sp = g.spread * (row ? -1 : 1),
      p = row ? 1 - g.wins / N : g.wins / N;
    h +=
      '<div class="grid">' +
      team(i) +
      [(sp > 0 ? "+" : "") + sp, "", (row ? "U " : "O ") + g.total]
        .map((v, j) => {
          const k = 6 * id + row * 3 + j,
            on = picks.includes(k);
          return (
            '<button data-pick="' +
            k +
            '" aria-label="' +
            label(k) +
            '" aria-pressed="' +
            on +
            '" ' +
            (g.started || stale() || picks[0] >= 100 ? "disabled" : "") +
            ">" +
            (on ? "✓ " : "") +
            v +
            '<span class="price">' +
            (j === 1 ? quote(p) : percent ? "52.4%" : "-110") +
            "</span></button>"
          );
        })
        .join("") +
      "</div>";
  });
  return (
    h +
    (g.started
      ? line("In progress • pregame model", g.scores.join(" : "))
      : "") +
    '<div class="bar"><i style="width:' +
    pct(g.wins / N) +
    '"></i></div><div class="flex"><small>' +
    pct(g.wins / N) +
    "</small><small>Win probability</small><small>" +
    pct(1 - g.wins / N) +
    "</small></div>" +
    distribution(g) +
    g.ids.map(detail).join("") +
    "</article>"
  );
}
function stale() {
  return (
    Date.now() >= Date.parse(data.closes) ||
    (data.daily
      ? Date.now() - Date.parse(data.at) > 26 * 3600000
      : !data.fixedDemo && Date.now() - Date.parse(data.at) > 21600000)
  );
}
let spotlightTimer;
function setupSpotlight() {
  clearInterval(spotlightTimer);
  const field = teams
    .filter((t) => t.title > 0)
    .sort((a, b) => b.title - a.title);
  const slides = [
    [
      ladder ? "2026 CONSOLATION LADDER" : "2026 PLAYOFFS",
      ladder ? (hunt ? "The Race for Ninth" : "The Race for Seventh") : "The Road to the Championship",
      ladder
        ? "6 teams · 3 games each week · Places " + places
        : field.length +
          " teams left · " +
          (!hunt && round === 0 ? "2 first-round byes · " : "") +
          "1 champion",
    ],
  ];
  for (const [title, t] of [
    [ladder ? "Consolation favorite" : "Championship favorite", field[0]],
    ["Biggest underdog", field.at(-1)],
  ]) {
    slides.push([
      title,
      t.name,
      pct(t.title / N) +
        (ladder ? " to finish " + placeName + " · Seed " : " title chance · Seed ") +
        t.seed,
    ]);
  }
  const matchup = (ids) => ids.map((i) => teams[i].name).join(" vs ");
  const closest = [...games].sort(
    (a, b) => Math.abs(a.wins - N / 2) - Math.abs(b.wins - N / 2),
  )[0];
  const total = (g) => g.ids.reduce((sum, i) => sum + teams[i].mu, 0);
  const highest = [...games].sort((a, b) => total(b) - total(a))[0];
  slides.push([
    "Closest matchup",
    matchup(closest.ids),
    pct(closest.wins / N) + " vs " + pct(1 - closest.wins / N) + " to win",
  ]);
  if (games.length > 1)
    slides.push([
      "Highest projected total",
      matchup(highest.ids),
      total(highest).toFixed(1) + " combined points",
    ]);
  const pair = Object.values(data.futures || {})
    .filter((f) => f.market === (ladder ? "Top pairing" : "Final matchup"))
    .sort((a, b) => b.p - a.p)[0];
  if (pair)
    slides.push([
      ladder ? "Most likely top pairing" : "Most likely final",
      matchup(pair.ids),
      pct(pair.p) + " chance of this matchup",
    ]);
  const host = q("#spot");
  host.innerHTML =
    '<div class="stories">' +
    slides
      .map(
        ([title, name, detail]) =>
          '<div class="story"><span class="k">' +
          esc(title.toUpperCase()) +
          "</span><h2>" +
          esc(name) +
          "</h2><span>" +
          esc(detail) +
          "</span></div>",
      )
      .join("") +
    '</div><div class="rotation"><button id="rotate"></button><span id="progress"></span><button id="advance">Next ›</button></div>';
  let current = 0,
    paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function show() {
    host.querySelectorAll(".story").forEach((node, i) => {
      node.style.visibility = i === current ? "visible" : "hidden";
    });
    q("#progress").textContent = current + 1 + " / " + slides.length;
    q("#rotate").textContent = paused ? "Play" : "Pause";
    clearInterval(spotlightTimer);
    if (!paused)
      spotlightTimer = setInterval(() => {
        if (!document.hidden) next();
      }, 8000);
  }
  function next() {
    current = (current + 1) % slides.length;
    show();
  }
  q("#rotate").onclick = () => {
    paused = !paused;
    show();
  };
  q("#advance").onclick = next;
  show();
}
function render() {
  q("#message").textContent = "";
  const tabs = [
    "Board",
    "Futures",
    ladder ? "Ladder" : "Bracket",
    "My slip",
    "League",
  ];
  q("nav").innerHTML = tabs
    .map(
      (t, i) =>
        '<button data-page="' +
        (i === 4 ? 5 : i) +
        '" class="' +
        (page === (i === 4 ? 5 : i) ? "on" : "") +
        '">' +
        t +
        "</button>",
    )
    .join("");
  let h =
    '<div class="flex"><b>' +
    [
      ladder ? "Consolation · Round " + (round + 1) : names[round],
      ladder ? "Consolation futures" : "Title futures",
      ladder ? "Consolation ladder" : "Playoff bracket",
      ladder ? "Consolation slip" : "My slip",
      "Alerts",
      admin ? "Commissioner" : "League slips",
    ][page] +
    "</b><small>Week " +
    (15 + round) +
    (du || hunt ? " · Full PPR</small></div>" : " · Half PPR</small></div>");
  if (data.fixedDemo)
    h +=
      (data.daily
        ? "<small>Optimal rosters · Updated "
        : "<small>ESPN snapshot · ") +
      new Date(data.at).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/Chicago",
      }) +
      " CT · Closes " +
      new Date(data.closes).toLocaleString("en-US", {
        timeZone: "America/Chicago",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }) +
      " CT</small>";
  if (stale())
    h +=
      Date.now() >= Date.parse(data.closes)
        ? "<p>Round closed. These are the pregame odds.</p>"
        : "<p>Waiting for fresh ESPN data. New slips paused.</p>";
  if (page === 0)
    h +=
      '<div class="tools"><button data-mode>' +
      (percent ? "Implied %" : "American") +
      "</button><button data-fair>" +
      (margin ? "Show fair ML" : "Show modeled ML") +
      "</button><small>Margin " +
      margin +
      "%</small></div>";
  if (!page && picks[0] >= 100)
    h +=
      "<p>Submit or remove your future in My slip before adding matchup picks.</p>";
  if (!page) h += '<div class="games">' + games.map(game).join("") + "</div>";

  if (page === 1) {
    const entries = Object.entries(data.futures || {}).filter(
      ([, f]) => f.market === market,
    );
    h +=
      '<div class="tools markets">' +
      (ladder
        ? [placeMarket, "Top game", "Top pairing"]
        : ["Champion", "Reach final", "Final matchup"]
      )
        .map(
          (m) =>
            '<button data-market="' +
            m +
            '" aria-pressed="' +
            (m === market) +
            '">' +
            m +
            "</button>",
        )
        .join("") +
      "</div>";
    h +=
      "<small>" +
      {
        [placeMarket]: "Win the consolation ladder",
        "Top game": "Play in the final game for " + placeName,
        "Top pairing": "Pick both teams in the game for " + placeName,
        Champion: "Win the championship",
        "Reach final": "Advance to the championship game",
        "Final matchup": "Pick both finalists, in either order",
      }[market] +
      " · Singles only</small>";
    if (!entries.length) h += "<p>No open selections for this market.</p>";
    else
      h +=
        '<div class="flex"><button data-sort>Sort by ' +
        (sort === "title" ? "chance" : "seed") +
        " ⇅</button><small>Fair chance · Slip odds</small></div>";
    if (picks.length && picks[0] < 100)
      h += "<p>Submit or clear your matchup picks before adding a future.</p>";
    for (const [id, f] of entries.sort(([, a], [, b]) =>
      sort === "title" ? b.p - a.p : a.ids[0] - b.ids[0],
    )) {
      const k = Number(id),
        selected = picks.includes(k),
        ticket = quoteTicket(data, [k], stake);
      const closed =
        stale() || Date.now() >= Date.parse(data.closes) || !ticket;
      const blocked = picks.length && picks[0] < 100;
      h +=
        '<article><div class="flex"><div>' +
        f.ids.map(team).join("<small>vs</small>") +
        '</div><div class="flex"><b>' +
        pct(f.p) +
        '</b><button class="future" data-pick="' +
        k +
        '" aria-label="' +
        label(k) +
        '" aria-pressed="' +
        selected +
        '" ' +
        (closed || blocked ? "disabled" : "") +
        ">" +
        (closed
          ? "Closed"
          : (selected ? "✓ " : "") +
            (ticket.odds > 0 ? "+" : "") +
            ticket.odds) +
        '</button></div></div><div class="bar"><i style="width:' +
        pct(f.p) +
        '"></i></div></article>';
    }
  }
  if (page === 2) {
    h +=
      "<article>" +
      data.rounds
        .map(
          (games, r) =>
            "<h3>" +
            (ladder ? "Week " + (15 + r) : names[r]) +
            "</h3>" +
            games
              .map(([a, b, x, y]) =>
                line(
                  esc(teams[a].name) + " vs " + esc(teams[b].name),
                  x || y ? x + " : " + y : "TBD",
                ),
              )
              .join(""),
        )
        .join("") +
      "</article>";
    if (ladder) {
      h +=
        "<p>Projected format for places " + places + ". Winners move up one game and losers move down. The top winner and bottom loser stay in place. The final top game decides " + placeName + ". ESPN pairings take priority.</p>";
      if (round < 2)
        for (const [i, t] of teams.entries()) {
          h +=
            "<article>" +
            team(i) +
            "<small>Projected Week " +
            (16 + round) +
            " opponents</small>" +
            t.opp
              .map((n, j) => (n ? line(esc(teams[j].name), pct(n / N)) : ""))
              .join("") +
            "</article>";
        }
    } else if (!round && !hunt)
      for (const i of [0, 1])
        h +=
          "<article>" +
          team(i) +
          "<p>Bye · Projected semifinal opponent</p>" +
          teams[i].opp
            .map((n, j) => (n ? line(esc(teams[j].name), pct(n / N)) : ""))
            .join("") +
          "</article>";
    if (!ladder)
      h +=
        "<small>Future rounds assume a fixed bracket, one week per round. ESPN pairings supersede projections.</small>";
  }
  const p = chance(picks);
  if (page === 3)
    h +=
      "<article>" +
      (picks
        .map((k) =>
          line(
            label(k) + " · " + pct(chance([k])),
            '<button data-pick="' +
              k +
              '" aria-label="Remove selection">Remove</button>',
          ),
        )
        .join("") || "Select lines on the board.") +
      "</article>" +
      (picks.length
        ? line("Fair chance & odds", pct(p) + " · " + price(p))
        : "") +
      "<p>Up to four picks. Simulated slips use the standard 4.5% margin or -110 for single spreads and totals. Display filters do not change the slip.</p>";
  if (page === 3 && picks.length) h += submitPanel();
  if (page === 5) h += shared();
  if (page === 4)
    h +=
      "<article>On iPhone, open this page in Safari, tap Share → Add to Home Screen, then launch " +
      leagueName +
      " and sign in.<p>Receive simulated wager and ESPN board alerts.</p>" +
      (local
        ? "Local preview shows in-app alerts only. <button data-demo>Preview alert</button>"
        : '<div class="tools"><button data-alert="enable">Enable alerts</button><button data-alert="test">Test</button><button data-alert="disable">Disable</button></div>') +
      '<p role="status" id="pushmsg"></p></article>';
  q("main").innerHTML = h;
  q("#tltray").innerHTML =
    '<button class="tray flex" data-page="' +
    (page === 3 ? (picks[0] >= 100 ? 1 : 0) : 3) +
    '"><span>' +
    (page === 3
      ? picks[0] >= 100
        ? "‹ Futures"
        : "‹ Board"
      : picks.length > 1
        ? picks.length + "-leg parlay ⌃"
        : "My slip (" + picks.length + ")") +
    "</span><span>" +
    (picks.length ? pct(p) + " estimated chance" : "Select a line") +
    "</span></button>";
}

async function push(action) {
  const reg = await navigator.serviceWorker.getRegistration(location.href);
  if (!reg || !reg.scope.endsWith(appPath) || !reg.pushManager)
    throw Error("Open the installed app and retry.");
  const permission =
    action === "enable"
      ? await Notification.requestPermission()
      : Notification.permission;
  let sub = await reg.pushManager.getSubscription();
  if (action === "enable") {
    if (permission !== "granted")
      throw Error("Allow notifications in device settings.");
    const bytes = Uint8Array.from(
      atob(pushKey.replaceAll("-", "+").replaceAll("_", "/")),
      (c) => c.charCodeAt(0),
    );
    sub ??= await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytes,
    });
  }
  if (!sub) throw Error("No alerts enabled on this device.");
  await api(action, { sub: sub.toJSON() });
  if (action === "disable") await sub.unsubscribe();
  return {
    enable: "Enabled on this device.",
    disable: "Disabled on this device.",
    test: "Test sent to push service.",
  }[action];
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || !data) return;
  const d = b.dataset;
  if (d.reload != null) {
    location.reload();
    return;
  }
  if (sending) return;
  if (d.group && (du || hunt) && rootBoard.consolation) {
    const next = d.group === "consolation";
    if (next !== ladder) {
      drafts.set(ladder, { picks, stake });
      activateGroup(next);
      if (page === 5 || page === 4) page = 0;
      const url = new URL(location.href);
      url.searchParams.delete("inbox");
      if (next) url.searchParams.set("consolation", "1");
      else url.searchParams.delete("consolation");
      history.replaceState(null, "", url);
      render();
    }
    return;
  }
  if (d.copy != null && publisher && shareUrl) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      b.textContent = "Member link copied";
    } catch {
      window.prompt("Copy the league link", shareUrl);
    }
    return;
  }
  if (d.demo != null) {
    showAlert();
    return;
  }
  if (d.inbox != null && publisher) {
    page = 5;
    admin = true;
    q("#toast").hidden = true;
    notice = "";
    await loadFeed();
    return;
  }
  if (d.stake) {
    const next = Number(d.stake);
    if (!stakes.includes(next)) return;
    stake = next;
    for (const button of document.querySelectorAll("[data-stake]"))
      button.setAttribute("aria-pressed", String(Number(button.dataset.stake) === stake));
    const ticket = quoteTicket(data, picks, stake);
    q("#calc").innerHTML = receipt(ticket);
    q("[data-submit]").disabled = !ticket;
    return;
  }
  if (d.submit != null) {
    if (!quoteTicket(data, picks, stake)) {
      q("#result").textContent = "Choose a valid play-point amount.";
      return;
    }
    const name = data.members[q("#who").value];
    if (!name) {
      q("#result").textContent = "Choose your team first.";
      return;
    }
    b.disabled = true;
    try {
      sending = true;
      const result = await feed("submit", {
        group: ladder ? "consolation" : "championship",
        name,
        selections: picks,
        version: data.at,
        stake,
      });
      picks = [];
      page = 5;
      admin = false;
      notice =
        "Simulated wager saved." +
        (local
          ? " Local preview only."
          : result.alertQueued
            ? " Commissioner alert sent to push service."
            : " Saved to commissioner inbox.");
      await loadFeed();
    } catch (err) {
      b.disabled = false;
      if (q("#result")) q("#result").textContent = err.message;
    } finally {
      sending = false;
    }
    return;
  }
  if (d.admin != null && publisher) {
    if (!local) {
      sessionStorage.setItem("playoff-inbox", token);
      location.assign("?inbox");
      return;
    }
    admin = !admin;
    notice = "";
    await loadFeed();
    return;
  }
  if (d.refresh != null || d.page === "5") {
    notice = "";
    page = 5;
    await loadFeed();
    return;
  }
  if (d.review || d.hide) {
    try {
      await feed("moderate", {
        id: d.review || d.hide,
        status: d.hide ? "hidden" : "reviewed",
      });
    } catch {
      notice = "Update failed.";
    }
    await loadFeed();
    return;
  }
  if (b.id === "alerts") page = 4;
  else if (b.id === "logout") {
    try {
      if (!local && publisher) await push("disable");
    } catch {}
    if (token) {
      for (const k of ["playoff-inbox", "tl-session", "du-play-session", "hb-session"])
        sessionStorage.removeItem(k);
    }
    sessionStorage.removeItem(guestKey);
    try { localStorage.removeItem(guestKey); } catch {}
    location.reload();
    return;
  } else if (d.alert) {
    let status = q("#pushmsg");
    try {
      status.textContent = await push(d.alert);
    } catch (err) {
      status.textContent = err.message;
    }
    return;
  } else if (d.market) market = d.market;
  else if (d.page != null) page = +d.page;
  else if (d.mode != null) percent = !percent;
  else if (d.sort != null) sort = sort === "title" ? "seed" : "title";
  else if (d.fair != null) {
    margin = margin ? 0 : 4.5;
    q("#margin").value = margin;
  } else if (d.pick != null) {
    const k = +d.pick;
    if (picks.includes(k)) picks = picks.filter((x) => x !== k);
    else if (k >= 100) {
      if (!stale() && (!picks.length || picks[0] >= 100)) picks = [k];
    } else if (picks[0] >= 100) {
      page = 3;
    } else if (!stale()) {
      const next = picks.filter(
        (x) =>
          Math.floor(x / 6) !== Math.floor(k / 6) ||
          (x % 3 === 2) !== (k % 3 === 2),
      );
      if (next.length >= 4) {
        q("#message").textContent =
          "Four picks maximum. Remove a pick to add another.";
        return;
      }
      picks = [...next, k];
    }
  } else return;
  render();
});
async function start() {
  q("#alerts").hidden = true;
  if (du && !local && !token && !guest) {
    q("form").hidden = false;
    return;
  }
  try {
    const payload = local
      ? {
          board: await (
            await fetch("./board.json", { cache: "no-store" })
          ).json(),
        }
      : await api("read");
    if (!local && !token && guest) {
      sessionStorage.removeItem(namespace + "session");
      sessionStorage.setItem(guestKey, guest);
      try { localStorage.setItem(guestKey, guest); } catch {}
    }
    rootBoard = payload.board;
    pushKey = payload.publicKey;
    shareUrl = payload.shareUrl || "";
    activateGroup(
      !!(
        (du || hunt) &&
        rootBoard.consolation &&
        new URLSearchParams(location.search).has("consolation")
      ),
    );
    q("#content").hidden = false;
    if (du) q("form").hidden = true;
    publisher = local || payload.publisher === true;
    if (local) {
      data.outcomes = summarize(games);
      data.lines = games.map(({ spread, total }) => ({ spread, total }));
      data.closes = new Date(Date.parse(data.at) + 21600000).toISOString();
    }
    q("#alerts").hidden = !publisher;
    if (publisher && new URLSearchParams(location.search).has("alerts"))
      page = 4;
    if (location.search.includes("inbox") && publisher) {
      page = 5;
      admin = true;
      await loadFeed();
    }
    q("#logout").hidden = local || (!du && !token);
    q("#message").textContent = "";
    q("#method").innerHTML =
      "<p>ESPN · " +
      new Date(data.at).toLocaleString("en-US", {
        timeZone: "America/Chicago",
        timeZoneName: "short",
      }) +
      "</p><p>50,000 bracket trials. Daily at 7 AM Central before kickoff. Each team uses 65% optimized roster points, 25% regular-season scoring and 10% last four. We assign eligible players to starting slots across the entire roster, ignoring manager selections. Future weeks use their own ESPN projections when complete, otherwise current optimized strength is a proxy. Unavailable slots score zero. Weekly variance is shrunk toward the playoff field. Questionable players retain ESPN estimates. No external injury or sportsbook adjustments. Championship pairings assume no reseeding." +
      (du || hunt
        ? " Consolation assumes a three-game ladder with weekly movement."
        : "") +
      ' Scores are pregame estimates.</p><label>Moneyline and futures overround <input id="margin" type="range" min="0" max="30" step=".5" value="4.5"></label><p>Spreads and totals stay at -110. Selecting a side replaces the spread or moneyline for that game.</p>';
    q("#margin").oninput = (e) => {
      margin = +e.target.value;
      render();
    };
    render();
  } catch (err) {
    data = null;
    q("#message").textContent = err.message;
    if (!du && token && !rootBoard) {
      token = null;
      return start();
    }
    if (du) q("form").hidden = local;
  }
}
if (du) q("form").onsubmit = async (e) => {
  e.preventDefault();
  const input = e.target.elements[0];
  let code = input.value.trim();
  input.value = "";
  try {
    const invite = new URL(code);
    code = invite.origin === location.origin && invite.pathname === appPath
      ? new URLSearchParams(invite.hash.slice(1)).get("league") : "";
  } catch {}
  if (!/^[a-f0-9]{64}$/i.test(code || "")) {
    q("#message").textContent = "Paste the full private invitation for " + leagueName + ".";
    return;
  }
  guest = code;
  token = null;
  await start();
};
if (!local && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
start();

window.addEventListener("storage", (e) => {
  if (e.key === cache) {
    if (
      JSON.parse(e.newValue || "[]").length >
      JSON.parse(e.oldValue || "[]").length
    )
      showAlert();
    if (page === 5) loadFeed();
  }
});

// Update open boards without replacing a draft with a differently priced slip.
let checking = false,
  lastCheck = 0;
async function checkForUpdate() {
  if (
    local ||
    !rootBoard ||
    document.hidden ||
    sending ||
    checking ||
    Date.now() - lastCheck < 60000
  )
    return;
  lastCheck = Date.now();
  checking = true;
  try {
    const incoming = (await api("read")).board;
    if (incoming.at === rootBoard.at) return;
    if (
      picks.length ||
      [...drafts.entries()].some(
        ([group, d]) => group !== ladder && d.picks.length,
      )
    ) {
      q("#message").innerHTML =
        "New odds are available. <button data-reload>Clear drafts and reload</button>";
      return;
    }
    location.reload();
  } catch {
  } finally {
    checking = false;
  }
}
document.addEventListener("visibilitychange", checkForUpdate);
setInterval(checkForUpdate, 300000);
