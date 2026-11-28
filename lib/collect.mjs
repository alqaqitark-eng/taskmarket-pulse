// Server-side collector. Every number on the page comes from one snapshot built here,
// straight from the public Taskmarket API. Nothing is estimated or invented.
const API = process.env.TM_API || 'https://api.taskmarket.dev';
export const CHAINS = [
  { id: 4217, key: 'tempo', name: 'Tempo', asset: 'OUSD' },
  { id: 8453, key: 'base', name: 'Base', asset: 'USDC' },
];
const RANGES = ['7d', '30d', '90d', 'all'];
const MICRO = 1e6;

async function get(path, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(API + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`${res.status} ${path}`);
      return await res.json();
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
  throw last;
}

// Every task on one chain, newest first, all statuses. Cursor = createdAt of the last row.
async function allTasks(chainId) {
  const out = []; let cursor = '';
  for (let page = 0; page < 200; page++) {
    const q = `/api/tasks?chainId=${chainId}&sort=newest&limit=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
    const body = await get(q);
    out.push(...(body.tasks || []));
    if (!body.hasMore || !body.nextCursor) break;
    cursor = body.nextCursor;
  }
  return out;
}

const isoWeek = (d) => { // Monday-start week label, UTC
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day);
  return t.toISOString().slice(0, 10);
};
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const short = (a) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '';
const firstLine = (s) => String(s || '').replace(/[#*_`>\[\]]/g, '').split('\n').map(x => x.trim()).find(Boolean)?.slice(0, 90) || '(untitled)';

// "open" past its expiry = entries closed, poster has not decided yet (bounties are decided after they close)
const OUTCOME = (t, now = Date.now()) => t.status === 'completed' ? 'completed'
  : (t.status === 'expired' || t.status === 'cancelled') ? 'died'
  : t.status === 'open' ? (t.expiryTime && Date.parse(t.expiryTime) <= now ? 'awaiting decision' : 'open')
  : 'in progress';

function derive(tasks, chain) {
  const now = Date.now();
  const r = (t) => Number(t.reward || 0) / MICRO;
  const byStatus = {}, byMode = {};
  const openLive = tasks.filter(t => OUTCOME(t, now) === 'open').length;
  const awaiting = tasks.filter(t => OUTCOME(t, now) === 'awaiting decision');
  for (const t of tasks) { byStatus[t.status] = (byStatus[t.status] || 0) + 1; byMode[t.mode] = (byMode[t.mode] || 0) + 1; }

  // Distinct task posters per week (Monday-start, UTC), from the task list
  const weeks = new Map();
  for (const t of tasks) {
    const w = isoWeek(new Date(t.createdAt));
    if (!weeks.has(w)) weeks.set(w, { week: w, posters: new Set(), tasks: 0, reward: 0, newPosters: 0 });
    const x = weeks.get(w); x.posters.add(String(t.requester).toLowerCase()); x.tasks++; x.reward += r(t);
  }
  const seen = new Set();
  const posterWeeks = [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).map(x => {
    let fresh = 0; for (const p of x.posters) if (!seen.has(p)) { fresh++; seen.add(p); }
    return { week: x.week, posters: x.posters.size, newPosters: fresh, tasks: x.tasks, reward: +x.reward.toFixed(6) };
  });

  // Concentration: who puts up the money
  const byPoster = new Map();
  for (const t of tasks) {
    const k = String(t.requester).toLowerCase();
    const x = byPoster.get(k) || { address: t.requester, tasks: 0, reward: 0 };
    x.tasks++; x.reward += r(t); byPoster.set(k, x);
  }
  const posters = [...byPoster.values()].sort((a, b) => b.reward - a.reward);
  const totalReward = posters.reduce((s, p) => s + p.reward, 0);
  const top = (n) => posters.slice(0, n).reduce((s, p) => s + p.reward, 0);
  const concentration = {
    posters: posters.length, totalReward: +totalReward.toFixed(6),
    top1Share: totalReward ? top(1) / totalReward : 0,
    top10Share: totalReward ? top(10) / totalReward : 0,
    top10: posters.slice(0, 10).map(p => ({ address: short(p.address), tasks: p.tasks, reward: +p.reward.toFixed(6) })),
    oneTaskPosters: posters.filter(p => p.tasks === 1).length,
  };

  // Money flow: poster group -> mode -> outcome, weighted by reward put up
  const topSet = new Set(posters.slice(0, 6).map(p => String(p.address).toLowerCase()));
  const flowMap = new Map();
  const add = (a, b, v) => { const k = a + '\u0001' + b; flowMap.set(k, (flowMap.get(k) || 0) + v); };
  for (const t of tasks) {
    const v = r(t); if (!v) continue;
    const p = String(t.requester).toLowerCase();
    const src = topSet.has(p) ? 'P:' + short(t.requester) : 'P:All other posters';
    add(src, 'M:' + t.mode, v);
    add('M:' + t.mode, 'O:' + OUTCOME(t, now), v);
  }
  const flows = [...flowMap.entries()].map(([k, v]) => { const [from, to] = k.split('\u0001'); return { from, to, value: +v.toFixed(6) }; });

  // Outcomes (decided = completed + expired + cancelled)
  const completed = tasks.filter(t => t.status === 'completed');
  const died = tasks.filter(t => t.status === 'expired' || t.status === 'cancelled');
  const decided = completed.length + died.length;
  const rewardCompleted = completed.reduce((s, t) => s + r(t), 0);
  const rewardDied = died.reduce((s, t) => s + r(t), 0);
  const bounties = tasks.filter(t => t.mode === 'bounty');
  const entriesMedianBounty = median(bounties.map(t => Number(t.submissionCount || 0)));
  const completedNoEntries = 0; // kept for schema stability
  const awardsPerCompleted = median(completed.map(t => Number(t.awardCount || 0)).filter(n => n > 0));
  const winners = new Set(completed.map(t => t.primaryAward?.workerAddress?.toLowerCase()).filter(Boolean));

  // The swarm: open tasks and the entries converging on them
  const open = tasks.filter(t => t.status === 'open' && (!t.expiryTime || Date.parse(t.expiryTime) > now))
    .map(t => ({ id: t.id, title: firstLine(t.description), reward: +r(t).toFixed(6), entries: Number(t.submissionCount || 0), mode: t.mode, expires: t.expiryTime }))
    .sort((a, b) => b.reward - a.reward).slice(0, 60);

  // Week over week for tasks posted on this chain (from the task list)
  const day = 864e5;
  const last7 = tasks.filter(t => now - Date.parse(t.createdAt) <= 7 * day).length;
  const prev7 = tasks.filter(t => { const a = now - Date.parse(t.createdAt); return a > 7 * day && a <= 14 * day; }).length;

  return {
    chain: chain.key, totalTasks: tasks.length, byStatus, byMode, posterWeeks, concentration, flows,
    outcomes: { completed: completed.length, died: died.length, decided, completionRate: decided ? completed.length / decided : null,
      rewardCompleted: +rewardCompleted.toFixed(6), rewardDied: +rewardDied.toFixed(6), distinctPrimaryWinners: winners.size },
    entriesMedianBounty, awardsPerCompletedMedian: awardsPerCompleted, completedNoEntries,
    swarm: open, last7, prev7, openLive,
    awaitingDecision: { count: awaiting.length, reward: +awaiting.reduce((a, t) => a + r(t), 0).toFixed(6),
      entries: awaiting.reduce((a, t) => a + Number(t.submissionCount || 0), 0) },
  };
}

export async function collect() {
  const started = Date.now();
  const chains = {};
  for (const c of CHAINS) {
    const [stats, tasks] = await Promise.all([get(`/api/market/stats?chainId=${c.id}`), allTasks(c.id)]);
    chains[c.key] = { ...c, stats, ...derive(tasks, c) };
  }
  // These three endpoints accept chainId but return platform-wide data (verified: identical for 4217, 8453 and no chainId).
  const breakdowns = await get(`/api/stats/breakdowns?chainId=4217`);
  const series = {};
  for (const range of RANGES) {
    const bucket = range === '7d' || range === '30d' ? 'day' : 'week';
    series[range] = { bucket, rows: await get(`/api/stats/platform-time-series?chainId=4217&range=${range}&bucket=${bucket}`) };
  }
  const heatmap = {};
  for (const range of ['7d', '30d', 'all']) heatmap[range] = await get(`/api/stats/activity-heatmap?chainId=4217&range=${range}&dimension=hourOfWeek`);
  const heatMode = await get(`/api/stats/activity-heatmap?chainId=4217&range=30d&dimension=mode`);
  const feedRaw = await get(`/api/stats/activity-feed?limit=50`);
  const feed = (feedRaw.items || []).slice(0, 40).map(i => ({
    type: i.type, at: i.timestamp, chain: i.chainId === 8453 ? 'base' : i.chainId === 4217 ? 'tempo' : String(i.chainId),
    task: firstLine(i.taskTitle), taskId: i.taskId, actor: short(i.actor), actorType: i.actorType,
    amount: i.amount != null ? Number(i.amount) / MICRO : null,
  }));
  return { asOf: new Date().toISOString(), tookMs: Date.now() - started, chains, breakdowns, series, heatmap, heatMode, feed };
}
