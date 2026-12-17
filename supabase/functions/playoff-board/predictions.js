// Pure validation shared by the browser preview and Edge Function.
export function boardForGroup(root, group = "championship") {
  if (group === "championship") return root;
  if (
    group !== "consolation" ||
    ![290466, 320168].includes(root.league) ||
    root.consolation?.type !== "consolation"
  )
    return null;
  return {
    ...root.consolation,
    league: root.league,
    year: root.year,
    members: root.members,
    closes: root.closes,
    fixedDemo: root.fixedDemo,
    daily: root.daily,
  };
}
export function prediction(root, input, now = Date.now()) {
  const board = boardForGroup(root, input.group);
  if (!board) return null;
  const entry = validate(board, input, now);
  if (entry && board.type === "consolation") entry.ticket.group = "consolation";
  return entry;
}
function validate(board, input, now) {
  const { name, selections, version } = input;
  const week = 14 + board.rounds.length;
  if (
    !board.members.includes(name) ||
    version !== board.at ||
    (board.daily
      ? !(Date.parse(board.at) + 26 * 3600000 > now)
      : !board.fixedDemo && !(Date.parse(board.at) + 21600000 > now)) ||
    !(Date.parse(board.closes) > now)
  )
    return null;
  if (!Array.isArray(selections) || !selections.length || selections.length > 4)
    return null;
  if (selections.some((k) => k >= 100)) {
    const ticket = quoteTicket(board, selections, input.stake);
    if (!ticket) return null;
    const f = board.futures[selections[0]];
    const items = [
      f.market + " · " + f.ids.map((i) => board.teams[i].name).join(" vs "),
    ];
    return { week, name, items, version, ticket };
  }
  const seen = new Set(),
    items = [];
  for (const k of [...selections].sort((a, b) => a - b)) {
    const index = Math.floor(k / 6),
      game = board.rounds.at(-1)[index],
      market = k % 3;
    const key = index + ":" + (market === 2 ? "total" : "side");
    if (
      !Number.isInteger(k) ||
      k < 0 ||
      !game ||
      game[2] ||
      game[3] ||
      seen.has(key)
    )
      return null;
    seen.add(key);
    const row = k % 6 >= 3 ? 1 : 0;
    const a = board.teams[game[row]].name,
      b = board.teams[game[1 - row]].name;
    const { spread, total } = board.lines[index];
    const handicap = row ? -spread : spread;
    items.push(
      market === 2
        ? a + " / " + b + (row ? " under " : " over ") + total
        : a +
            (market === 1
              ? " to win"
              : (handicap > 0 ? " +" : " ") + handicap) +
            " vs " +
            b,
    );
  }
  const ticket = quoteTicket(board, selections, input.stake);
  return ticket ? { week, name, items, version, ticket } : null;
}

export function summarize(games) {
  const counts = {};
  for (let i = 0; i < games[0].samples.length; i++) {
    const mask = games.reduce(
      (mask, g, j) => mask | (g.samples[i] << (6 * j)),
      0,
    );
    counts[mask] = (counts[mask] || 0) + 1;
  }
  return counts;
}
export const stakes = Object.freeze([1, 5, 10]);
export function quoteTicket(board, picks, stake) {
  if (!stakes.includes(stake) || !picks.length)
    return null;
  if (picks.some((k) => k >= 100)) {
    const id = picks[0];
    if (
      picks.length !== 1 ||
      !Number.isInteger(id) ||
      board.rounds.at(-1).some((g) => g[2] || g[3])
    )
      return null;
    const f = board.futures?.[id];
    if (!f || !(f.p > 0 && f.p < 1)) return null;
    return payout(f.p, false, stake);
  }
  const mask = picks.reduce((m, k) => m | (1 << k), 0);
  let hits = 0,
    n = 0;
  for (const [outcome, count] of Object.entries(board.outcomes || {})) {
    if ((Number(outcome) & mask) === mask) hits += count;
    n += count;
  }
  if (!hits || hits === n) return null;
  return payout(hits / n, picks.length === 1 && picks[0] % 3 !== 1, stake);
}
function payout(probability, fixed, stake) {
  const p = probability * 1.045;
  const odds = fixed
    ? -110
    : p >= 1
      ? 0
      : p >= 0.5
        ? -Math.round((100 * p) / (1 - p))
        : Math.round((100 * (1 - p)) / p);
  if (!odds) return null;
  const profit =
    Math.round(stake * (odds > 0 ? odds / 100 : 100 / -odds) * 100) / 100;
  return {
    stake,
    odds,
    profit,
    total: Math.round((stake + profit) * 100) / 100,
  };
}
