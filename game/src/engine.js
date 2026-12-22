// BotArena duel engine — deterministic sealed-bid duels over delivery orders.
// Every duel is fully determined by (seed, botA, botB): same inputs, same log.
// Rules: 30 orders per leg, 2 legs with seats swapped. Each order needs 1-5
// capacity units and pays at most 8-28 points. Each bot starts a leg with 24
// capacity. A bid is valid only if it is an integer above cost (3 per unit),
// at or below the ceiling, and the bot can afford the size. Lowest valid bid
// wins; seat 0 wins ties. Winner spends the size and earns bid minus cost.
// An order with no valid bid goes to nobody. Higher total wins; equal is a draw.

// mulberry32 — small deterministic PRNG, seeded from a string seed.
export function rngFromSeed(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return function random() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// makeOrders(seed) — the 30 orders of one duel, fixed by the seed.
export function makeOrders(seed) {
  const rand = rngFromSeed(seed + ':orders');
  const orders = [];
  for (let i = 0; i < 30; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function orderCost(order) { return order.size * 3; }

// validateBid(bid, state) — the bid rules, in one place.
export function validateBid(bid, state) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer' };
  if (bid <= state.cost) return { valid: false, reason: 'bid must beat cost' };
  if (bid > state.ceiling) return { valid: false, reason: 'bid above ceiling' };
  if (state.size > state.ownCapacity) return { valid: false, reason: 'not enough capacity' };
  return { valid: true, reason: '' };
}

// playLeg(botA, botB, orders, seed, leg) — one 30-order leg. seat 0 is botA
// in leg 0 and botB in leg 1; the returned plays name bots, not seats.
export function playLeg(botA, botB, orders, seed, leg) {
  const randA = rngFromSeed(seed + ':leg' + leg + ':a');
  const randB = rngFromSeed(seed + ':leg' + leg + ':b');
  const cap = [24, 24];
  const score = [0, 0];
  const plays = [];
  for (const order of orders) {
    const cost = orderCost(order);
    const bids = [null, null];
    for (let seat = 0; seat < 2; seat++) {
      const bot = seat === 0 ? (leg === 0 ? botA : botB) : (leg === 0 ? botB : botA);
      const state = {
        orderIndex: order.index, leg, seat, size: order.size,
        ceiling: order.ceiling, cost, ownCapacity: cap[seat],
        ordersLeft: 30 - order.index,
      };
      const random = seat === 0 ? randA : randB;
      let bid = null;
      try { bid = bot.bid(state, random); } catch (e) { bid = null; }
      const check = validateBid(bid, state);
      bids[seat] = check.valid ? bid : null;
      if (bid !== null && !check.valid) {
        // keep the invalid attempt visible in the log for the replay screen
        plays.push({ orderIndex: order.index, leg, seat, invalidBid: bid, reason: check.reason });
      }
    }
    // Lowest valid bid wins; seat 0 wins ties; nobody wins with no valid bid.
    let winner = -1;
    if (bids[0] !== null && bids[1] !== null) winner = bids[0] <= bids[1] ? 0 : 1;
    else if (bids[0] !== null) winner = 0;
    else if (bids[1] !== null) winner = 1;
    let earned = 0;
    if (winner >= 0) {
      earned = bids[winner] - cost;
      cap[winner] -= order.size;
      score[winner] += earned;
    }
    plays.push({
      orderIndex: order.index, leg, size: order.size, ceiling: order.ceiling,
      cost, bid0: bids[0], bid1: bids[1], winner, earned,
      cap0: cap[0], cap1: cap[1], score0: score[0], score1: score[1],
    });
  }
  return { leg, plays: plays.filter(p => p.bid0 !== undefined), score, cap };
}

// playDuel(botA, botB, seed) — the full duel: two legs, seats swapped.
export function playDuel(botA, botB, seed) {
  const orders = makeOrders(seed);
  const leg0 = playLeg(botA, botB, orders, seed, 0);
  const leg1 = playLeg(botA, botB, orders, seed, 1);
  // leg scores are per seat; convert each leg to per-bot totals.
  const totals = { [botA.name]: 0, [botB.name]: 0 };
  const wins = { [botA.name]: 0, [botB.name]: 0 };
  for (const leg of [leg0, leg1]) {
    const seatBot = leg.leg === 0 ? [botA.name, botB.name] : [botB.name, botA.name];
    for (let seat = 0; seat < 2; seat++) totals[seatBot[seat]] += leg.score[seat];
    for (const play of leg.plays) {
      if (play.winner >= 0) wins[seatBot[play.winner]] += 1;
    }
  }
  const log = {
    seed: String(seed), botA: botA.name, botB: botB.name,
    orders, legs: [leg0, leg1], totals, wins,
    winner: totals[botA.name] > totals[botB.name] ? botA.name
      : totals[botB.name] > totals[botA.name] ? botB.name : 'draw',
  };
  log.hash = hashDuelLog(log);
  return log;
}

// hashDuelLog(log) — short FNV-1a hash of the canonical duel log.
export function hashDuelLog(log) {
  const text = JSON.stringify({
    seed: log.seed, botA: log.botA, botB: log.botB, orders: log.orders,
    legs: log.legs.map(l => l.plays.map(p => [p.orderIndex, p.bid0, p.bid1, p.winner, p.earned])),
  });
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
}

// verifyDuelLog(log) — recompute the hash and the totals; true only if both match.
// Returns false (never throws) on any malformed log.
export function verifyDuelLog(log) {
  try {
    if (!log || typeof log !== 'object') return false;
    if (!Array.isArray(log.legs) || !log.totals || typeof log.hash !== 'string') return false;
    if (hashDuelLog(log) !== log.hash) return false;
    const totals = { [log.botA]: 0, [log.botB]: 0 };
    for (const leg of log.legs || []) {
      const seatBot = leg.leg === 0 ? [log.botA, log.botB] : [log.botB, log.botA];
      for (let seat = 0; seat < 2; seat++) totals[seatBot[seat]] += (leg.score || [0, 0])[seat] || 0;
    }
    return totals[log.botA] === log.totals[log.botA] && totals[log.botB] === log.totals[log.botB];
  } catch { return false; }
}
