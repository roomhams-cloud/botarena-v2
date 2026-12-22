// BotArena league — round-robin leaderboard and version comparison.
// roundRobin(bots, seed) plays every pair of bots twice (both seat orders are
// covered by the two legs of each duel) and ranks by league points: 3 per win,
// 1 per draw, plus average score. compareVersions(bot, opponents, seed) runs
// bot v1 and v2 against the same opponents on the same seeds and lists the
// orders where the result changed.

import { playDuel } from './engine.js';

export function roundRobin(bots, seed) {
  const table = bots.map(b => ({
    name: b.name, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0,
  }));
  const byName = Object.fromEntries(table.map(r => [r.name, r]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = { name: bots[i].name, bid: bots[i].versions.v1 };
      const b = { name: bots[j].name, bid: bots[j].versions.v1 };
      const log = playDuel(a, b, seed + ':' + bots[i].name + '-vs-' + bots[j].name);
      duels.push(log);
      const ra = byName[bots[i].name];
      const rb = byName[bots[j].name];
      ra.played++; rb.played++;
      ra.scoreFor += log.totals[bots[i].name]; rb.scoreFor += log.totals[bots[j].name];
      if (log.winner === 'draw') { ra.drawn++; rb.drawn++; ra.points += 1; rb.points += 1; }
      else if (log.winner === bots[i].name) { ra.won++; rb.lost++; ra.points += 3; }
      else { rb.won++; ra.lost++; rb.points += 3; }
    }
  }
  for (const row of table) row.avgScore = row.played ? +(row.scoreFor / row.played).toFixed(1) : 0;
  table.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { seed, table, duels };
}

// compareVersions(bot, opponents, seed) — v1 vs v2, same opponents, same seeds.
export function compareVersions(bot, opponents, seed) {
  const rows = [];
  for (const opp of opponents) {
    if (opp.name === bot.name) continue;
    const oppBot = { name: opp.name, bid: opp.versions.v1 };
    const v1 = { name: bot.name, bid: bot.versions.v1 };
    const v2 = { name: bot.name, bid: bot.versions.v2 };
    const duelSeed = seed + ':' + bot.name + '-vs-' + opp.name;
    const log1 = playDuel(v1, oppBot, duelSeed);
    const log2 = playDuel(v2, oppBot, duelSeed);
    const changed = changedOrders(log1, log2);
    rows.push({
      opponent: opp.name,
      v1Total: log1.totals[bot.name], v2Total: log2.totals[bot.name],
      diff: log2.totals[bot.name] - log1.totals[bot.name],
      v1Winner: log1.winner, v2Winner: log2.winner,
      changedCount: changed.length, changed,
    });
  }
  return { bot: bot.name, seed, rows };
}

// changedOrders(log1, log2) — orders where the winner or the winning bid differs.
export function changedOrders(log1, log2) {
  const out = [];
  const plays2 = new Map();
  for (const leg of log2.legs) for (const p of leg.plays) plays2.set(leg.leg + ':' + p.orderIndex, p);
  for (const leg of log1.legs) {
    for (const p of leg.plays) {
      const q = plays2.get(leg.leg + ':' + p.orderIndex);
      if (!q) continue;
      if (p.winner !== q.winner || p.bid0 !== q.bid0 || p.bid1 !== q.bid1) {
        out.push({
          leg: leg.leg, orderIndex: p.orderIndex, size: p.size, ceiling: p.ceiling,
          v1: { bid0: p.bid0, bid1: p.bid1, winner: p.winner, earned: p.earned },
          v2: { bid0: q.bid0, bid1: q.bid1, winner: q.winner, earned: q.earned },
        });
      }
    }
  }
  return out;
}
