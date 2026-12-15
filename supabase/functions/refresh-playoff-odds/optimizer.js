// ESPN's lineupSlotId is deliberately never read. Only provider eligibility,
// league slot counts and the best total across distinct rostered players count.
const roles = {
  0: "QB",
  2: "RB",
  4: "WR",
  6: "TE",
  16: "D/ST",
  17: "K",
  23: "FLEX",
};
const out = new Set([
  "OUT",
  "INJURY_RESERVE",
  "IR",
  "SUSPENDED",
  "SUSPENSION",
  "INACTIVE",
  "PUP",
  "PHYSICALLY_UNABLE_TO_PERFORM",
  "NOT_ACTIVE",
  "DOUBTFUL_OUT",
]);
export function optimize(entries, counts, week, byeTeams = new Set()) {
  const slots = [];
  for (const [key, count] of Object.entries(counts)) {
    if (!count || key === "20" || key === "21") continue;
    if (!roles[key] || !Number.isInteger(count) || count < 0 || count > 10)
      throw Error("unsupported_slots");
    for (let i = 0; i < count; i++) slots.push(+key);
  }
  if (slots.length < 1 || slots.length > 11 || !entries?.length)
    throw Error("invalid_roster");
  const players = [],
    seen = new Set();
  for (const entry of entries) {
    const p = entry.playerPoolEntry?.player;
    if (
      !p ||
      !Number.isInteger(p.id) ||
      seen.has(p.id) ||
      !Array.isArray(p.eligibleSlots)
    )
      throw Error("invalid_player");
    seen.add(p.id);
    if (out.has(p.injuryStatus) || byeTeams.has(p.proTeamId)) continue;
    const stat = p.stats?.find(
      (s) =>
        s.statSourceId === 1 &&
        s.seasonId === 2026 &&
        s.scoringPeriodId === week &&
        s.statSplitTypeId !== 2,
    );
    if (!Number.isFinite(stat?.appliedTotal)) continue;
    players.push({
      id: p.id,
      name: p.fullName,
      position:
        { 1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "D/ST" }[
          p.defaultPositionId
        ] || roles[p.eligibleSlots[0]],
      eligible: p.eligibleSlots,
      status: p.injuryStatus || null,
      cents: Math.round(stat.appliedTotal * 100),
    });
  }
  players.sort((a, b) => a.id - b.id);
  // Descending masks prevent reusing a player at a second position.
  const dp = Array(1 << slots.length);
  dp[0] = { filled: 0, total: 0 };
  for (const p of players) {
    const choices = slots
      .map((id, i) => (p.eligible.includes(id) ? i : -1))
      .filter((i) => i >= 0);
    for (let mask = dp.length - 1; mask >= 0; mask--) {
      const prev = dp[mask];
      if (!prev) continue;
      for (const i of choices) {
        const bit = 1 << i;
        if (mask & bit) continue;
        const next = mask | bit,
          total = prev.total + p.cents;
        if (!dp[next] || total > dp[next].total)
          dp[next] = { filled: prev.filled + 1, total, prev, i, p };
      }
    }
  }
  const best = dp.reduce(
    (a, b) =>
      b && (b.filled > a.filled || (b.filled === a.filled && b.total > a.total))
        ? b
        : a,
    dp[0],
  );
  const lineup = Array(slots.length).fill(null);
  for (let node = best; node.p; node = node.prev) {
    const { name, position, status, cents } = node.p;
    lineup[node.i] = {
      name,
      position,
      slot: roles[slots[node.i]],
      status,
      points: cents / 100,
    };
  }
  return {
    projection: best.filled ? best.total / 100 : null,
    starters: lineup.filter(Boolean),
    openSlots: slots.filter((_, i) => !lineup[i]).map((id) => roles[id]),
    coverage: players.length,
  };
}
