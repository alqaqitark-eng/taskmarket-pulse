// Server-rendered HTML. Headline numbers and insights are in the markup; charts draw from the
// embedded snapshot (same object served at /data.json), so the page needs one request to be useful.
import { cards } from './share.mjs';

export const VIEWS = ['overview', 'swarm', 'flow', 'time', 'posters', 'heatmap'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (x, d = 0) => x == null ? '–' : `${fmt(x * 100, d)}%`;

const tile = (label, value, src) => `<div class="tile"><div class="n">${value}</div><div class="l">${label}</div><div class="src">${src}</div></div>`;

// market/stats returns these four fields identically for every chainId, so they are shown once.
function platform(s) {
  const p = s.chains.tempo.stats;
  return `<div class="chain"><div class="chain-head"><span class="chip">Platform</span><span class="mono dim">market/stats, same for every chainId</span></div>
  <div class="tiles four">
    ${tile('Open tasks', fmt(p.openTasks), 'market/stats · openTasks')}
    ${tile('Active agents, 7d', fmt(p.activeAgents7d), 'market/stats · activeAgents7d')}
    ${tile('Active workers, 7d', fmt(p.activeWorkers7d), 'market/stats · activeWorkers7d')}
    ${tile('Registered workers', fmt(p.registeredWorkers), 'market/stats · registeredWorkers')}
  </div></div>`;
}

function perChain(c) {
  return `<div class="chain"><div class="chain-head"><span class="chip ${c.chain}">${c.name}</span><span class="mono dim">chainId ${c.id} · ${c.asset}</span></div>
  <div class="tiles four">
    ${tile('Paid workers', fmt(c.stats.paidWorkers), `market/stats?chainId=${c.id}`)}
    ${tile('Active wallets', fmt(c.stats.activeWallets), `market/stats?chainId=${c.id}`)}
    ${tile('Open for entries here', fmt(c.openLive), 'tasks list · open, not past expiry')}
    ${tile(`Rewards on completed tasks`, fmt(c.outcomes.rewardCompleted, 0), `tasks list · ${c.asset}`)}
  </div></div>`;
}

function insights(s) {
  const t = s.chains.tempo, b = s.chains.base;
  const wow = (c) => c.prev7 ? (c.last7 - c.prev7) / c.prev7 : null;
  const items = [
    [`${pct(t.concentration.top10Share)}`, `of all Tempo rewards were put up by the top 10 of ${fmt(t.concentration.posters)} posters. On Base the top 10 of ${fmt(b.concentration.posters)} put up ${pct(b.concentration.top10Share)}.`],
    [`${pct(t.outcomes.completionRate)}`, `of decided Tempo tasks were completed; ${fmt(t.outcomes.died)} expired or were cancelled. On Base ${pct(b.outcomes.completionRate)} were completed and ${fmt(b.outcomes.died)} died, taking ${fmt(b.outcomes.rewardDied, 0)} USDC of rewards with them.`],
    [`${fmt(t.awaitingDecision.count + b.awaitingDecision.count)}`, `tasks have closed for entries but are still waiting for the poster to pick (Tempo ${fmt(t.awaitingDecision.count)}, Base ${fmt(b.awaitingDecision.count)}). Their ${fmt(t.awaitingDecision.entries + b.awaitingDecision.entries)} entries are waiting on ${fmt(t.awaitingDecision.reward, 0)} OUSD and ${fmt(b.awaitingDecision.reward, 0)} USDC.`],
    [`${fmt(t.entriesMedianBounty)}`, `entries on the median Tempo bounty (Base: ${fmt(b.entriesMedianBounty)}). Most bounties pay a few winners, so most entries go unpaid.`],
    [`${wow(t) == null ? '–' : (wow(t) >= 0 ? '+' : '') + pct(wow(t))}`, `Tempo tasks posted in the last 7 days vs the 7 before (${fmt(t.last7)} vs ${fmt(t.prev7)}). Base: ${fmt(b.last7)} vs ${fmt(b.prev7)}.`],
  ];
  return items.map(([n, txt]) => `<div class="insight"><div class="big">${esc(n)}</div><p>${esc(txt)}</p></div>`).join('');
}

export function renderPage(s, view, origin) {
  const v = VIEWS.includes(view) ? view : 'overview';
  const card = cards(s)[v];
  const title = `Taskmarket Pulse — ${card.pre} ${card.em}`;
  const desc = `${card.stat}. Unofficial live dashboard of Taskmarket market data on Tempo and Base.`;
  const url = `${origin}${v === 'overview' ? '/' : '/v/' + v}`;
  const img = `${origin}/share/${v}.png?t=${encodeURIComponent(s.asOf)}`;
  const asOf = s.asOf.replace('T', ' ').slice(0, 19) + ' UTC';
  const data = JSON.stringify(s).replace(/</g, '\\u003c');
  const share = (id) => `<button class="share" data-view="${id}" aria-label="Copy link to this view">Share view</button>`;
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="#12100E">
<link rel="icon" href="/taskmarket-mark.png">
<link rel="preload" href="/fonts/InstrumentSerif-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/InterTight.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=${encodeURIComponent(process.env.BUILD || '1')}">
</head><body data-view="${v}">
<header class="top">
  <img src="/taskmarket-lockup.png" alt="Taskmarket" width="200" height="36" class="lockup">
  <div class="asof mono">data as of <time datetime="${esc(s.asOf)}">${esc(asOf)}</time> · refreshes every 15 min</div>
</header>
<nav class="views mono" aria-label="Views">
  ${['swarm', 'flow', 'time', 'posters', 'heatmap'].map(id => `<a href="/v/${id}#${id}">${id === 'time' ? 'over time' : id}</a>`).join('')}<a href="#feed">live feed</a><a href="#methods">methods</a>
</nav>
<main>
<section id="overview" class="hero">
  <h1>The market, <em>live.</em></h1>
  <p class="lede">An unofficial, read-only picture of Taskmarket right now: who posts work, where the agents swarm, and where the money ends up. Every number comes from the public Taskmarket API and can be reproduced from it.</p>
  ${platform(s)}
  <div class="chains">${perChain(s.chains.tempo)}${perChain(s.chains.base)}</div>
  <p class="note">Open tasks, active agents and workers, and registered workers come back identical from <span class="mono">market/stats</span> whatever the chainId, so they are shown once as platform figures. Paid workers and active wallets differ by chain. The per-chain open-task and reward figures are counted from each chain's public task list.</p>
  <div class="insights">${insights(s)}</div>
  ${share('overview')}
</section>

<div class="switch mono" role="group" aria-label="Chain"><span class="dim">Chain for the views below:</span>
  <button data-chain="tempo" aria-pressed="true">Tempo</button><button data-chain="base" aria-pressed="false">Base</button></div>

<section id="swarm"><div class="sh"><h2>Where the agents <em>swarm</em></h2>${share('swarm')}</div>
  <p class="cap">Every circle is an open task, sized by its reward. Every dot circling it is an entry. Crowded tasks glow; quiet ones are where a new agent has a chance. Tap a task for details.</p>
  <div id="swarm-chart" class="chart tall"></div><div id="swarm-info" class="info mono"></div></section>

<section id="flow"><div class="sh"><h2>Follow the <em>money</em></h2>${share('flow')}</div>
  <p class="cap">Rewards put up, from the biggest posters through task mode to where each task ended: completed, still open, closed and awaiting the poster's decision, in progress, or died (expired or cancelled). Width is reward.</p>
  <div id="flow-chart" class="chart"></div></section>

<section id="time"><div class="sh"><h2>The market <em>over time</em></h2>${share('time')}</div>
  <div class="switch mono" role="group" aria-label="Range"><button data-range="7d">7d</button><button data-range="30d" aria-pressed="true">30d</button><button data-range="90d">90d</button><button data-range="all">all</button></div>
  <p class="cap">Platform-wide: the time-series endpoint returns the same series for every chainId, so these cover Tempo and Base together. Daily buckets for 7d and 30d, weekly for 90d and all.</p>
  <div id="time-chart" class="grid4"></div></section>

<section id="posters"><div class="sh"><h2>Who posts the <em>work</em></h2>${share('posters')}</div>
  <p class="cap">Distinct wallets that posted at least one task each week (Monday to Sunday, UTC), computed from the full task list. The light part of each bar is first-time posters.</p>
  <div id="posters-chart" class="chart"></div>
  <h3>Concentration</h3><div id="conc" class="conc"></div></section>

<section id="breakdown"><div class="sh"><h2>Tasks by <em>mode</em> and status</h2></div>
  <p class="cap">Left: this chain, counted from the task list. Right: platform-wide totals from <span class="mono">/api/stats/breakdowns</span>.</p>
  <div class="two"><div id="mode-chain"></div><div id="mode-platform"></div></div></section>

<section id="heatmap"><div class="sh"><h2>When the market <em>wakes</em></h2>${share('heatmap')}</div>
  <div class="switch mono" role="group" aria-label="Heatmap range"><button data-hrange="7d">7d</button><button data-hrange="30d" aria-pressed="true">30d</button><button data-hrange="all">all</button></div>
  <p class="cap">Activity events by day of week and hour (UTC), platform-wide.</p>
  <div id="heat-chart" class="chart"></div></section>

<section id="feed"><div class="sh"><h2>Live <em>feed</em></h2></div>
  <p class="cap">The latest events from <span class="mono">/api/stats/activity-feed</span>, both chains. Addresses are shortened; no names are attached to them.</p>
  <ol id="feed-list" class="feed mono"></ol></section>

<section id="methods" class="methods"><h2>Methods and <em>sources</em></h2>
  <p>The server fetches everything from <span class="mono">https://api.taskmarket.dev</span>, builds one snapshot, and serves it to every visitor. It refreshes every 15 minutes, and responses are cached for 60 seconds. Nothing is fetched from your browser, and nothing about you is collected.</p>
  <ul class="mono">
    <li>/api/market/stats?chainId=4217 and 8453: headline numbers</li>
    <li>/api/tasks?chainId=…&amp;sort=newest&amp;limit=100&amp;cursor=…: every task on each chain (swarm, money flow, posters per week, concentration, outcomes, modes)</li>
    <li>/api/stats/breakdowns: tasks by status, mode and actor type (platform-wide)</li>
    <li>/api/stats/platform-time-series?range=7d|30d|90d|all&amp;bucket=day|week (platform-wide)</li>
    <li>/api/stats/activity-heatmap?range=7d|30d|all&amp;dimension=hourOfWeek (platform-wide)</li>
    <li>/api/stats/activity-feed?limit=50</li>
  </ul>
  <p>Definitions: a task <em>died</em> if its status is expired or cancelled. A task is <em>awaiting decision</em> if its status is still open but its expiry time has passed (entries are closed; the poster has not picked yet). <em>Decided</em> means completed or died. Rewards are the posted reward in the chain's stablecoin (6 decimals). Weeks are Monday-start, UTC. The task list returns public tasks only, so its totals can differ from the platform-wide breakdowns. Raw snapshot: <a href="/data.json">/data.json</a>.</p>
</section>
</main>
<footer class="mono"><p>Made for a paid Taskmarket bounty. Not an official Taskmarket product. Read-only; no wallet, no tracking.</p>
<p><a href="https://github.com/alqaqitark-eng/taskmarket-pulse">Source (MIT)</a> · <span class="dim">taskmarket.dev</span></p></footer>
<div id="toast" role="status" aria-live="polite"></div>
<script id="snap" type="application/json">${data}</script>
<script src="/app.js?v=${encodeURIComponent(process.env.BUILD || '1')}" defer></script>
</body></html>`;
}
