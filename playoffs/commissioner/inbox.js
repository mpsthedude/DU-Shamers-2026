const base = "https://xvnkwtiydyrksucgiphi.supabase.co",
  key = "sb_publishable_oTJVPjW_EdOokBZfTSJKaA_GuUwJjOF";
const sources = [
  {
    id: "tl",
    name: "The League",
    api: "playoff-board",
    path: "/the-league/",
    session: "tl-session",
  },
  {
    id: "du",
    name: "DU Shamers",
    api: "du-playoff-board",
    path: "/du-shamers/playoffs/",
    session: "du-play-session",
  },
  { id: "hb", name: "Hunt Ball", api: "hunt-ball-board", path: "/hunt-ball/", session: "hb-session" },
];
const q = (s) => document.querySelector(s);
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const time = (x) =>
  new Date(x).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }) + " CT";
const points = (x) =>
  Number(x).toLocaleString("en-US", { maximumFractionDigits: 2 });
const session = "playoff-inbox";
let token =
  sessionStorage.getItem(session) ||
  sources.map((s) => sessionStorage.getItem(s.session)).find(Boolean);
let rows = [],
  connected = [],
  busy = false;
document.title = "Playoffs | Commissioner inbox";
document.body.innerHTML = `<main>
<header><strong class="brand"><b>26</b> PLAYOFFS</strong><button id="out" hidden>Sign out</button></header>
<form hidden><small>THE LEAGUE &nbsp; / &nbsp; DU SHAMERS &nbsp; / &nbsp; HUNT BALL</small><h1>Commissioner sign in</h1>
<label>Email<input type="email" required autocomplete="username"></label><label>Password<input type="password" required autocomplete="current-password"></label>
<button class="primary">Open all leagues</button><p id="error" role="alert"></p></form>
<section hidden>
<div class="row"><h1>Commissioner inbox</h1><button id="refresh">Refresh</button></div>
<div class="summary"></div>
<p id="warning" role="alert"></p>
<div class="filters">
<select id="league" aria-label="League"><option value="">All leagues</option><option value="tl">The League</option><option value="du">DU Shamers</option><option value="hb">Hunt Ball</option></select>
<select id="bracket" aria-label="Bracket"><option value="">All brackets</option><option value="championship">Championship</option><option value="consolation">Consolation</option></select>
<select id="status" aria-label="Review status"><option value="">All statuses</option><option value="new">New</option><option value="reviewed">Reviewed</option><option value="hidden">Hidden</option></select>
<input id="search" type="search" placeholder="Search teams or picks" aria-label="Search teams or picks"></div>
<div class="row"><small id="count"></small><small id="updated"></small></div>
<div id="feed"></div>
<details><summary>League boards, alerts & member links</summary><div id="links"></div></details>
<footer><small>Simulated slips only · Team names are self-reported · All times Central</small></footer>
</section><p id="notice" role="status"></p></main>`;
async function api(src, action, fields = {}) {
  const res = await fetch(base + "/functions/v1/" + src.api, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, ...fields }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
async function getLeague(src) {
  const result = await api(src, "read");
  if (result.publisher !== true) throw Error("403");
  const list = await api(src, "list");
  return {
    ...src,
    share: result.shareUrl,
    at: result.board.at,
    rows: list.rows.map((row) => ({
      ...row,
      source: src,
      bracket:
        ["du", "hb"].includes(src.id) && row.ticket?.group === "consolation"
          ? "consolation"
          : "championship",
    })),
  };
}
function draw() {
  const selected = rows.filter(
    (r) =>
      (!q("#league").value || q("#league").value === r.source.id) &&
      (!q("#bracket").value || q("#bracket").value === r.bracket) &&
      [r.name, ...r.items]
        .join(" ")
        .toLowerCase()
        .includes(q("#search").value.trim().toLowerCase()),
  );
  const visible = selected.filter(
    (r) => !q("#status").value || q("#status").value === r.status,
  );
  q(".summary").innerHTML = ["new", "reviewed", "hidden"]
    .map(
      (status) =>
        "<div><small>" +
        status[0].toUpperCase() +
        status.slice(1) +
        "</small><b>" +
        selected.filter((r) => r.status === status).length +
        "</b></div>",
    )
    .join("");
  q("#count").textContent =
    visible.length + " of " + rows.length + " slips · Newest first";
  q("#feed").innerHTML =
    visible
      .map((r) => {
        const t = r.ticket;
        const details = t
          ? '<div class="numbers">' +
            points(t.stake) +
            " pts at " +
            (t.odds > 0 ? "+" : "") +
            Number(t.odds) +
            " · Return <b>" +
            points(t.total) +
            " pts</b></div>"
          : "";
        return (
          '<article data-source="' +
          r.source.id +
          '" data-id="' +
          esc(r.id) +
          '"><div class="row"><strong class="source ' +
          r.source.id +
          '">' +
          r.source.name +
          " · " +
          (r.bracket === "consolation" ? "Consolation" : "Championship") +
          '</strong><small class="' +
          esc(r.status) +
          '">' +
          esc(r.status.toUpperCase()) +
          "</small></div><h2>" +
          esc(r.name) +
          "</h2><small>Week " +
          Number(r.week) +
          " · " +
          time(r.created_at) +
          "</small><ul>" +
          r.items.map((i) => "<li>" + esc(i) + "</li>").join("") +
          "</ul>" +
          details +
          '<div class="actions">' +
          (r.status === "new"
            ? '<button class="primary" data-set="reviewed">Mark reviewed</button>'
            : "") +
          (r.status === "hidden"
            ? '<button data-set="reviewed">Restore</button>'
            : '<button data-set="hidden">Hide from league</button>') +
          "</div></article>"
        );
      })
      .join("") ||
    '<div class="empty"><h2>' +
      (rows.length ? "No matching slips" : "No submissions yet") +
      '</h2><p class="muted">' +
      (rows.length
        ? "Try a different filter."
        : "New simulated slips will appear here automatically.") +
      "</p></div>";
}
function login(message = "") {
  token = null;
  rows = [];
  connected = [];
  for (const k of [session, ...sources.map((x) => x.session)])
    sessionStorage.removeItem(k);
  q("section").hidden = true;
  q("#out").hidden = true;
  q("form").hidden = false;
  q("#error").textContent = message;
  q("#feed").replaceChildren();
  q("#links").replaceChildren();
  q("#notice").textContent = "";
}
async function refresh() {
  if (!token || busy) return;
  busy = true;
  q("#refresh").disabled = true;
  const results = await Promise.allSettled(sources.map(getLeague));
  busy = false;
  q("#refresh").disabled = false;
  if (!token) return;
  connected = results
    .filter((x) => x.status === "fulfilled")
    .map((x) => x.value);
  if (!connected.length) {
    login(
      "Unable to open the commissioner inbox. Sign in again or check your connection.",
    );
    return;
  }
  sessionStorage.setItem(session, token);
  q("form").hidden = true;
  q("section").hidden = false;
  q("#out").hidden = false;
  q("#warning").textContent = results
    .map((r, i) =>
      r.status === "rejected"
        ? sources[i].name + " unavailable. Counts exclude this league."
        : "",
    )
    .filter(Boolean)
    .join(" ");
  rows = connected
    .flatMap((s) => s.rows)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  q("#links").innerHTML = connected
    .map(
      (s) =>
        '<div class="row"><div><b>' +
        s.name +
        "</b><br><small>Odds updated " +
        time(s.at) +
        '</small></div><div class="actions"><a data-board="' +
        s.id +
        '" href="' +
        s.path +
        '">Open board</a><a data-board="' +
        s.id +
        '" href="' +
        s.path +
        '?alerts">Alerts</a><button data-copy="' +
        s.id +
        '">Copy member link</button></div></div>',
    )
    .join("");
  q("#updated").textContent = "Checked " + time(Date.now());
  draw();
}
q("form").onsubmit = async (e) => {
  e.preventDefault();
  const [email, password, button] = e.target.elements;
  button.disabled = true;
  try {
    const res = await fetch(base + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.value, password: password.value }),
    });
    if (!res.ok) throw Error();
    token = (await res.json()).access_token;
    await refresh();
  } catch {
    login("Sign in failed. Please try again.");
  } finally {
    password.value = "";
    button.disabled = false;
  }
};
q("#out").onclick = () => login();
q("#refresh").onclick = refresh;
q(".filters").oninput = draw;
q("#links").onclick = async (e) => {
  const s = connected.find(
    (x) => x.id === (e.target.dataset.board || e.target.dataset.copy),
  );
  if (!s) return;
  if (e.target.dataset.board) sessionStorage.setItem(s.session, token);
  else if (s.share) {
    try {
      await navigator.clipboard.writeText(s.share);
      e.target.textContent = "Link copied";
    } catch {
      prompt("Copy the private " + s.name + " link", s.share);
    }
  }
};
q("#feed").onclick = async (e) => {
  const b = e.target.closest("button[data-set]");
  if (!b || busy) return;
  const { id, source } = b.closest("article").dataset;
  const row = rows.find((r) => r.id === id && r.source.id === source);
  if (!row) return;
  busy = true;
  b.disabled = true;
  try {
    await api(row.source, "moderate", { id, status: b.dataset.set });
    row.status = b.dataset.set;
    draw();
    q("#notice").textContent = row.source.name + " updated.";
  } catch {
    q("#warning").textContent = "Update failed. Refresh and try again.";
    b.disabled = false;
  } finally {
    busy = false;
  }
};
if (token) refresh();
else login();
setInterval(() => {
  if (!document.hidden) refresh();
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    if (sessionStorage.getItem(session)) refresh();
    else login();
  }
});
