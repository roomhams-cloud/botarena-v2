// BotArena app — the five screens, all driven by the real duel engine.
// Screens: Arena (live duel), Replay (step a finished duel), Leaderboard
// (round-robin), Compare (version comparison), Developer (bot interface +
// JSON export/import of a full duel log). No network, no libraries.

import { playDuel, verifyDuelLog } from './engine.js';
import { BOTS, botByName } from './bots.js';
import { roundRobin, compareVersions } from './league.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let currentLog = null;   // the duel the Arena / Replay screens show
let stepIndex = 0;       // which order the replay is stepped to
let timer = null;

function botOptions(select, def) {
  select.innerHTML = BOTS.map(b => `<option${b.name === def ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function showScreen(name) {
  for (const s of ['arena', 'replay', 'leaderboard', 'compare', 'developer']) {
    $('screen-' + s).hidden = s !== name;
    $('tab-' + s).classList.toggle('active', s === name);
  }
}

function seedAndHashBanner(log) {
  return `<div class="banner">Seed <b>${esc(log.seed)}</b> &nbsp;·&nbsp; duel-log hash <b>${esc(log.hash)}</b> &nbsp;·&nbsp; ${verifyDuelLog(log) ? 'hash verified ✓' : 'hash MISMATCH'}</div>`;
}

// allPlays(log) — every order play, leg 0 then leg 1, in order.
function allPlays(log) {
  const out = [];
  for (const leg of log.legs) for (const p of leg.plays) out.push({ ...p, leg: leg.leg });
  return out;
}

function playRow(p, log) {
  const seatBot = p.leg === 0 ? [log.botA, log.botB] : [log.botB, log.botA];
  const winner = p.winner < 0 ? 'nobody' : seatBot[p.winner];
  const why = p.winner < 0 ? 'no valid bid — order goes to nobody'
    : `lowest valid bid ${p.winner === 0 ? p.bid0 : p.bid1} beats cost ${p.cost} (ceiling ${p.ceiling})`;
  return `<tr><td>${p.leg + 1}</td><td>${p.orderIndex + 1}</td><td>${p.size}</td><td>${p.ceiling}</td>`
    + `<td>${p.bid0 === null ? 'pass' : p.bid0}</td><td>${p.bid1 === null ? 'pass' : p.bid1}</td>`
    + `<td>${esc(winner)}</td><td>${p.earned}</td><td>${p.score0} – ${p.score1}</td><td>${esc(why)}</td></tr>`;
}

function renderArena() {
  if (!currentLog) return;
  const log = currentLog;
  const plays = allPlays(log);
  const shown = plays.slice(0, stepIndex + 1);
  const last = shown[shown.length - 1];
  $('arena-head').innerHTML = seedAndHashBanner(log)
    + `<h2>${esc(log.botA)} vs ${esc(log.botB)}</h2>`
    + `<p>Winner: <b>${esc(log.winner)}</b> — ${esc(log.botA)} ${log.totals[log.botA]} · ${esc(log.botB)} ${log.totals[log.botB]} · orders won ${log.wins[log.botA]} – ${log.wins[log.botB]}</p>`
    + `<p>Showing order ${stepIndex + 1} of ${plays.length}${last ? ` — last: leg ${last.leg + 1}, order ${last.orderIndex + 1}, capacity left ${last.cap0} – ${last.cap1}` : ''}</p>`;
  $('arena-table').innerHTML = '<table><tr><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>Bid seat 0</th><th>Bid seat 1</th><th>Winner</th><th>Earned</th><th>Score</th><th>Why</th></tr>'
    + shown.map(p => playRow(p, log)).join('') + '</table>';
  $('arena-step').textContent = `Order ${stepIndex + 1} / ${plays.length}`;
}

function renderReplay() {
  if (!currentLog) { $('replay-body').innerHTML = '<p>Run a duel in the Arena first, or open one from a seed below.</p>'; return; }
  const log = currentLog;
  const plays = allPlays(log);
  const p = plays[stepIndex];
  const seatBot = p.leg === 0 ? [log.botA, log.botB] : [log.botB, log.botA];
  const winnerName = p.winner < 0 ? 'nobody' : seatBot[p.winner];
  $('replay-body').innerHTML = seedAndHashBanner(log)
    + `<h2>Replay: ${esc(log.botA)} vs ${esc(log.botB)}</h2>`
    + `<p>Order ${stepIndex + 1} of ${plays.length} — leg ${p.leg + 1}, order ${p.orderIndex + 1}: size ${p.size}, ceiling ${p.ceiling}, cost ${p.cost}. `
    + `Bids ${p.bid0 === null ? 'pass' : p.bid0} vs ${p.bid1 === null ? 'pass' : p.bid1}. `
    + `Winner ${esc(winnerName)} — earned ${p.earned}, score ${p.score0} – ${p.score1}.</p>`
    + '<table><tr><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>Bid seat 0</th><th>Bid seat 1</th><th>Winner</th><th>Earned</th><th>Score</th><th>Why</th></tr>'
    + [p].map(x => playRow(x, log)).join('') + '</table>';
  $('replay-step').textContent = `Order ${stepIndex + 1} / ${plays.length}`;
}

function renderLeaderboard() {
  const { table } = roundRobin(BOTS, 'botarena-league');
  $('leaderboard-body').innerHTML = '<h2>Leaderboard — round-robin, seed botarena-league</h2>'
    + '<table><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th></tr>'
    + table.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${r.points}</td><td>${r.avgScore}</td></tr>`).join('') + '</table>'
    + '<p>League points: 3 per win, 1 per draw. Every pair plays one duel (two legs, seats swapped).</p>';
}

function renderCompare() {
  const bot = BOTS.find(b => b.name === $('compare-bot').value) || BOTS[0];
  const { rows } = compareVersions(bot, BOTS, 'botarena-compare');
  $('compare-body').innerHTML = `<h2>Version comparison — ${esc(bot.name)} v1 vs v2</h2>`
    + '<table><tr><th>Opponent</th><th>v1 total</th><th>v2 total</th><th>Difference</th><th>v1 winner</th><th>v2 winner</th><th>Orders changed</th></tr>'
    + rows.map(r => `<tr><td>${esc(r.opponent)}</td><td>${r.v1Total}</td><td>${r.v2Total}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td><td>${esc(r.v1Winner)}</td><td>${esc(r.v2Winner)}</td><td>${r.changedCount}</td></tr>`).join('') + '</table>'
    + rows.map(r => r.changed.length ? `<h3>vs ${esc(r.opponent)} — ${r.changedCount} orders changed</h3><table><tr><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>v1 bids / winner</th><th>v2 bids / winner</th></tr>`
      + r.changed.slice(0, 10).map(c => `<tr><td>${c.leg + 1}</td><td>${c.orderIndex + 1}</td><td>${c.size}</td><td>${c.ceiling}</td><td>${c.v1.bid0 ?? 'pass'} / ${c.v1.bid1 ?? 'pass'} — ${c.v1.winner}</td><td>${c.v2.bid0 ?? 'pass'} / ${c.v2.bid1 ?? 'pass'} — ${c.v2.winner}</td></tr>`).join('') + '</table>' : '').join('');
}

function renderDeveloper() {
  $('developer-body').innerHTML = `<h2>Developer — the bot interface</h2>
  <p>A bot is a JavaScript function that receives the visible state of one order and returns a bid or a pass:</p>
  <pre>function myBot(state, random) {
  // state: orderIndex, leg, seat, size, ceiling,
  //   cost (= size * 3), ownCapacity, ordersLeft
  // random: () -&gt; float in [0, 1), from the duel seed
  if (state.size &gt; state.ownCapacity) return null;
  if (state.cost + 1 &gt; state.ceiling) return null;
  return state.cost + 1; // cheapest valid bid
}</pre>
  <p>Rules: a bid must be an integer above cost and at or below the ceiling, and the bot must afford the size. The lowest valid bid wins; seat 0 wins ties. Add your bot to <code>game/src/bots.js</code> in the <code>BOTS</code> list with a name, tagline, description and its <code>v1</code> / <code>v2</code> functions, then reload — it appears in every screen.</p>
  <h3>Export / import a duel log</h3>
  <p><button id="export-log">Export current duel as JSON</button></p>
  <textarea id="log-json" rows="8" cols="80" placeholder="Paste a duel log JSON here to import it"></textarea><br>
  <button id="import-log">Import duel log</button> <span id="import-msg"></span>`;
  $('export-log').onclick = () => {
    if (!currentLog) { $('import-msg').textContent = 'No duel to export yet — run one in the Arena.'; return; }
    $('log-json').value = JSON.stringify(currentLog, null, 2);
    $('import-msg').textContent = 'Exported ' + currentLog.legs[0].plays.length * 2 + ' order plays.';
  };
  $('import-log').onclick = () => {
    try {
      const log = JSON.parse($('log-json').value);
      if (!verifyDuelLog(log)) { $('import-msg').textContent = 'Import rejected: hash does not verify.'; return; }
      currentLog = log; stepIndex = 0;
      $('import-msg').textContent = 'Imported duel ' + log.botA + ' vs ' + log.botB + ', hash verified ✓';
      renderArena(); renderReplay();
    } catch (e) { $('import-msg').textContent = 'Import rejected: not valid JSON — ' + e.message; }
  };
}

function runDuel() {
  stopTimer();
  const a = botByName($('bot-a').value, 'v1');
  const b = botByName($('bot-b').value, 'v1');
  const seed = $('seed').value.trim() || 'botarena-7';
  currentLog = playDuel(a, b, seed);
  stepIndex = 0;
  renderArena(); renderReplay();
}

function step(dir) {
  if (!currentLog) return;
  const n = allPlays(currentLog).length;
  stepIndex = Math.max(0, Math.min(n - 1, stepIndex + dir));
  renderArena(); renderReplay();
}
function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
function play() {
  if (!currentLog) return;
  stopTimer();
  timer = setInterval(() => {
    const n = allPlays(currentLog).length;
    if (stepIndex >= n - 1) { stopTimer(); return; }
    stepIndex++; renderArena(); renderReplay();
  }, 250);
}

function init() {
  botOptions($('bot-a'), 'Sprint');
  botOptions($('bot-b'), 'Marge');
  botOptions($('compare-bot'), 'Sprint');
  for (const s of ['arena', 'replay', 'leaderboard', 'compare', 'developer']) {
    $('tab-' + s).onclick = () => showScreen(s);
  }
  $('run-duel').onclick = runDuel;
  $('replay-open').onclick = () => {
    const a = botByName($('replay-a').value, 'v1');
    const b = botByName($('replay-b').value, 'v1');
    currentLog = playDuel(a, b, $('replay-seed').value.trim() || 'botarena-7');
    stepIndex = parseInt($('replay-order').value, 10) - 1 || 0;
    stepIndex = Math.max(0, Math.min(allPlays(currentLog).length - 1, stepIndex));
    renderArena(); renderReplay(); showScreen('replay');
  };
  botOptions($('replay-a'), 'Sprint');
  botOptions($('replay-b'), 'Marge');
  $('play').onclick = play;
  $('pause').onclick = stopTimer;
  $('step-fwd').onclick = () => step(1);
  $('step-back').onclick = () => step(-1);
  $('compare-run').onclick = renderCompare;
  renderLeaderboard(); renderCompare(); renderDeveloper();
  runDuel();
  showScreen('arena');
}

document.addEventListener('DOMContentLoaded', init);
