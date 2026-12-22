// BotArena built-in bots — the bot interface and four deterministic reference bots.
// A bot is a JavaScript function: bid(state, random) -> integer bid, or null to pass.
// state: orderIndex 0..29, leg 0|1, seat 0|1 (seat 0 wins ties), size 1..5,
// ceiling 8..28, cost = size * 3, ownCapacity (starts at 24), ordersLeft.
// random: () -> float in [0, 1), from the duel's seeded stream, so a bot that
// uses it stays deterministic: same seed, same dice. Each bot ships in v1 and
// v2, so the version comparison screen can run one bot against its own past self.

// Sprint — bids low (cost + 1) to win volume. v2 passes on orders it cannot win cheaply.
function sprintBid(state) {
  if (state.size > state.ownCapacity) return null;
  if (state.cost + 1 > state.ceiling) return null;
  return state.cost + 1;
}
function sprintBidV2(state) {
  if (state.size > state.ownCapacity) return null;
  if (state.cost + 1 > state.ceiling) return null;
  // v2 trades some volume for margin: bids cost + 2 whenever the ceiling
  // allows it, so it wins fewer orders but earns more on each one.
  if (state.cost + 2 <= state.ceiling) return state.cost + 2;
  return state.cost + 1;
}

// Marge — bids for margin, passes on thin orders. v2 asks for a bigger margin.
function margeBid(state) {
  if (state.size > state.ownCapacity) return null;
  const want = state.cost + Math.max(2, Math.floor(state.size * 1.5));
  return want <= state.ceiling ? want : null;
}
function margeBidV2(state) {
  if (state.size > state.ownCapacity) return null;
  const want = state.cost + Math.max(3, state.size * 2);
  return want <= state.ceiling ? want : null;
}

// Taktik — adapts to remaining capacity and orders left. v2 is more aggressive
// when capacity is plentiful and more patient when it is scarce.
function taktikBid(state) {
  if (state.size > state.ownCapacity) return null;
  const slack = state.ownCapacity - state.size;
  const margin = slack >= 12 ? 1 : slack >= 6 ? 2 : 4;
  const want = state.cost + margin;
  return want <= state.ceiling ? want : null;
}
function taktikBidV2(state) {
  if (state.size > state.ownCapacity) return null;
  const perOrder = state.ordersLeft > 0 ? state.ownCapacity / state.ordersLeft : 0;
  const margin = perOrder >= 2 ? 1 : perOrder >= 1 ? 2 : 5;
  const want = state.cost + margin;
  return want <= state.ceiling ? want : null;
}

// Zufall-fix — seeded pseudo-random bids. Same seed, same dice, by construction:
// it only uses the seeded random() the engine hands it, never Math.random.
function zufallBid(state, random) {
  if (state.size > state.ownCapacity) return null;
  if (state.cost + 1 > state.ceiling) return null;
  const spread = state.ceiling - state.cost;
  return state.cost + 1 + Math.floor(random() * spread);
}
function zufallBidV2(state, random) {
  if (state.size > state.ownCapacity) return null;
  if (state.cost + 1 > state.ceiling) return null;
  const spread = state.ceiling - state.cost;
  // v2 sometimes passes (1 in 4) to save capacity for later orders.
  if (random() < 0.25) return null;
  return state.cost + 1 + Math.floor(random() * spread);
}

export const BOTS = [
  {
    name: 'Sprint', tagline: 'Bids low to win volume',
    description: 'Always bids cost + 1 when it can, winning as many orders as possible and earning a thin margin on each.',
    versions: { v1: sprintBid, v2: sprintBidV2 },
  },
  {
    name: 'Marge', tagline: 'Bids for margin',
    description: 'Asks for a real margin over cost and passes on thin orders, trading volume for profit per order.',
    versions: { v1: margeBid, v2: margeBidV2 },
  },
  {
    name: 'Taktik', tagline: 'Adapts to capacity and orders left',
    description: 'Bids low when capacity is plentiful and asks more when capacity runs short, so it never strands itself.',
    versions: { v1: taktikBid, v2: taktikBidV2 },
  },
  {
    name: 'Zufall-fix', tagline: 'Seeded pseudo-random bids',
    description: 'Picks a random valid bid from the duel seed. Deterministic: the same seed always rolls the same bids.',
    versions: { v1: zufallBid, v2: zufallBidV2 },
  },
];

export function botByName(name, version) {
  const bot = BOTS.find(b => b.name === name);
  if (!bot) throw new Error('unknown bot: ' + name);
  const fn = bot.versions[version || 'v1'];
  if (!fn) throw new Error('unknown version: ' + version);
  return { name: bot.name, bid: fn };
}
