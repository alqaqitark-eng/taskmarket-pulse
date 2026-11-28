// Taskmarket Pulse: client charts. No libraries, no network calls: everything is drawn from the
// snapshot the server embedded in the page. All text from the API is inserted with textContent.
(() => {
  const S = JSON.parse(document.getElementById('snap').textContent);
  const NS = 'http://www.w3.org/2000/svg';
  const C = { ground: '#12100E', panel: '#221E1A', line: '#453E37', cream: '#EFE9E2', paper: '#FFF6E8', muted: '#B0A79D', magenta: '#E74079', salmon: '#D9A097', maroon: '#3A1420' };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { chain: 'tempo', range: '30d', hrange: '30d' };
  const fmt = (n, d = 0) => n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const money = (n) => n >= 1000 ? fmt(n, 0) : n >= 10 ? fmt(n, 1) : fmt(n, 2);
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svg = (w, hgt) => el('svg', { viewBox: `0 0 ${w} ${hgt}`, width: '100%', role: 'img' });
  const widthOf = (node) => Math.max(300, Math.min(1100, node.clientWidth || 800));
  const chain = () => S.chains[state.chain];

  // ---------- Swarm: open tasks as circles, entries as orbiting dots ----------
  function drawSwarm() {
    const box = $('swarm-chart'); box.replaceChildren();
    const tasks = chain().swarm;
    const W = widthOf(box), H = Math.round(W < 600 ? W * 1.25 : W * 0.56);
    const s = svg(W, H); s.setAttribute('aria-label', `${tasks.length} open tasks on ${chain().name}, sized by reward, with entries as dots`);
    if (!tasks.length) { s.append(el('text', { x: W / 2, y: H / 2, fill: C.muted, 'text-anchor': 'middle', class: 'sans' }, 'No open tasks on this chain right now.')); box.append(s); return; }
    const maxR = Math.max(...tasks.map(t => t.reward));
    const scale = Math.min(W, H) * 0.12 / Math.sqrt(maxR || 1);
    const placed = [];
    const cx0 = W / 2, cy0 = H / 2;
    for (const t of tasks) {
      const r = Math.max(7, Math.sqrt(t.reward) * scale);
      const ring = r + 6 + Math.min(14, Math.sqrt(t.entries) * 1.6);
      let a = 0, d = 0, x = cx0, y = cy0;
      for (let i = 0; i < 4000; i++) {
        x = cx0 + Math.cos(a) * d * (W / H); y = cy0 + Math.sin(a) * d;
        const ok = x - ring > 4 && x + ring < W - 4 && y - ring > 4 && y + ring < H - 4 && placed.every(p => Math.hypot(p.x - x, p.y - y) > p.ring + ring + 3);
        if (ok) break; a += 0.35; d += 0.45;
      }
      placed.push({ t, x, y, r, ring });
    }
    const maxEntries = Math.max(...tasks.map(t => t.entries));
    const top = placed[0];
    placed.forEach((p, i) => {
      const g = el('g', { class: 'task', tabindex: 0, role: 'button' });
      g.setAttribute('aria-label', `${p.t.title}: reward ${money(p.t.reward)}, ${p.t.entries} entries`);
      const heat = p.t.entries / (maxEntries || 1);
      if (heat > 0.5) g.append(el('circle', { cx: p.x, cy: p.y, r: p.ring + 4, fill: C.salmon, opacity: 0.08 + heat * 0.12 }));
      g.append(el('circle', { cx: p.x, cy: p.y, r: p.r, fill: p === top ? C.magenta : C.paper, opacity: p === top ? 0.95 : 0.12 + 0.5 * (1 - heat), stroke: C.paper, 'stroke-opacity': 0.35 }));
      const orbit = el('g', { class: reduce ? '' : 'orbit' });
      orbit.style.transformOrigin = `${p.x}px ${p.y}px`; orbit.style.animationDuration = `${18 + (i % 7) * 4}s`; // CSSOM, allowed by the CSP
      const n = Math.min(p.t.entries, 90);
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + (k % 3) * 0.2;
        const rr = p.r + 4 + ((k * 7) % 11) / 11 * (p.ring - p.r - 3);
        orbit.append(el('circle', { cx: p.x + Math.cos(ang) * rr, cy: p.y + Math.sin(ang) * rr, r: 1.6, fill: C.cream, opacity: 0.75 }));
      }
      g.append(orbit);
      if (p.r > 20) g.append(el('text', { x: p.x, y: p.y + 5, 'text-anchor': 'middle', class: 'mono', fill: p === top ? C.ground : C.cream, 'font-size': 13 }, money(p.t.reward)));
      const show = () => info(p.t);
      g.addEventListener('click', show); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
      s.append(g);
    });
    box.append(s);
    info(top.t, true);
  }
  function info(t, initial) {
    const box = $('swarm-info'); box.replaceChildren();
    const a = h('a', null, t.title); a.href = `https://taskmarket.dev/tasks/${encodeURIComponent(t.id)}`; a.rel = 'noopener';
    box.append(h('span', 'dim', initial ? 'Largest open reward: ' : 'Selected: '), a, h('span', null, ` · ${money(t.reward)} ${chain().asset} · ${t.entries} entries · ${t.mode} · closes ${t.expires ? t.expires.slice(0, 10) : '–'}`));
  }

  // ---------- Money flow (3-column sankey) ----------
  function drawFlow() {
    const box = $('flow-chart'); box.replaceChildren();
    const c = chain(), flows = c.flows;
    const W = widthOf(box), H = W < 600 ? 520 : 440, pad = 8, nodeW = 10;
    const cols = { P: [], M: [], O: [] }, val = {};
    for (const f of flows) { val[f.from] = (val[f.from] || 0); val[f.to] = (val[f.to] || 0); }
    for (const f of flows) { if (f.from.startsWith('P:')) val[f.from] += f.value; if (f.to.startsWith('O:')) val[f.to] += f.value; if (f.from.startsWith('M:')) val[f.from] += f.value; }
    Object.keys(val).forEach(k => cols[k[0]].push(k));
    const order = { 'O:completed': 0, 'O:open': 1, 'O:awaiting decision': 2, 'O:in progress': 3, 'O:died': 4 };
    cols.P.sort((a, b) => (a === 'P:All other posters') - (b === 'P:All other posters') || val[b] - val[a]);
    cols.M.sort((a, b) => val[b] - val[a]); cols.O.sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9));
    const total = cols.P.reduce((s, k) => s + val[k], 0) || 1;
    const xs = { P: W < 600 ? 4 : 150, M: W / 2 - nodeW / 2, O: W - (W < 600 ? 14 : 160) };
    const pos = {};
    for (const col of ['P', 'M', 'O']) {
      const gap = 10, usable = H - pad * 2 - gap * (cols[col].length - 1);
      let y = pad;
      for (const k of cols[col]) { const hh = Math.max(2, (val[k] / total) * usable); pos[k] = { x: xs[col], y, h: hh, out: y, in: y }; y += hh + gap; }
    }
    const s = svg(W, H); s.setAttribute('aria-label', `Rewards on ${c.name} flowing from posters to modes to outcomes`);
    const usableP = H - pad * 2 - 10 * (cols.P.length - 1);
    const sorted = [...flows].sort((a, b) => (pos[a.from].y - pos[b.from].y) || (pos[a.to].y - pos[b.to].y));
    for (const f of sorted) {
      const a = pos[f.from], b = pos[f.to], th = Math.max(1, (f.value / total) * usableP);
      const x1 = a.x + nodeW, x2 = b.x, y1 = a.out + th / 2, y2 = b.in + th / 2; a.out += th; b.in += th;
      const mx = (x1 + x2) / 2;
      const color = f.to === 'O:died' ? C.salmon : f.to === 'O:completed' ? C.paper : C.muted;
      const p = el('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, stroke: color, 'stroke-width': th, fill: 'none', opacity: f.to === 'O:died' ? 0.55 : 0.28 });
      p.append(el('title', {}, `${f.from.slice(2)} → ${f.to.slice(2)}: ${money(f.value)} ${c.asset}`));
      s.append(p);
    }
    for (const k in pos) {
      const p = pos[k];
      s.append(el('rect', { x: p.x, y: p.y, width: nodeW, height: p.h, rx: 3, fill: k === 'O:died' ? C.magenta : C.paper }));
      const left = k[0] === 'P', right = k[0] === 'O';
      const label = `${k.slice(2)} · ${money(val[k])}`;
      const tx = left ? (W < 600 ? p.x + nodeW + 4 : p.x - 6) : right ? (W < 600 ? p.x - 6 : p.x + nodeW + 6) : p.x + nodeW + 6;
      const anchor = left ? (W < 600 ? 'start' : 'end') : right ? (W < 600 ? 'end' : 'start') : 'start';
      if (k[0] === 'M' && W < 600) continue;
      if (p.h > 9 || right) s.append(el('text', { x: tx, y: p.y + Math.min(p.h / 2, 12) + 4, 'text-anchor': anchor, class: 'sans', fill: C.cream, 'font-size': 12 }, label));
    }
    box.append(s);
    box.append(h('div', 'legend', `Modes (middle column): ${cols.M.map(k => `${k.slice(2)} ${money(val[k])}`).join(' · ')} ${c.asset}`));
  }

  // ---------- Over time: four small multiples ----------
  function drawTime() {
    const box = $('time-chart'); box.replaceChildren();
    const { bucket, rows } = S.series[state.range];
    const metrics = [
      ['activeAgents', 'Active agents', 1, 'line'], ['tasksCreated', 'Tasks posted', 1, 'bar'],
      ['rewardVolume', 'Rewards put up (OUSD + USDC)', 1e6, 'bar'], ['paidVolume', 'Rewards paid (OUSD + USDC)', 1e6, 'bar'],
    ];
    for (const [key, label, div, kind] of metrics) {
      const card = h('div', 'mini');
      const vals = rows.map(r => Number(r[key] || 0) / div);
      const sum = vals.reduce((a, b) => a + b, 0), last = vals[vals.length - 1];
      card.append(h('div', 'mlabel', label), h('div', 'mval', kind === 'line' ? `${fmt(last)} latest ${bucket}` : `${div > 1 ? money(sum) : fmt(sum)} in range`));
      const W = 320, H = 110, s = svg(W, H), n = vals.length, mx = Math.max(...vals, 1);
      const bw = W / Math.max(n, 1);
      if (kind === 'bar') vals.forEach((v, i) => { const hh = (v / mx) * (H - 14); const r = el('rect', { x: i * bw + 1, y: H - hh, width: Math.max(1, bw - 2), height: hh, rx: 1.5, fill: C.paper, opacity: i === n - 1 ? 1 : 0.5 }); r.append(el('title', {}, `${rows[i].bucket}: ${div > 1 ? money(v) : fmt(v)}`)); s.append(r); });
      else { const pts = vals.map((v, i) => `${i * bw + bw / 2},${H - (v / mx) * (H - 14)}`).join(' '); s.append(el('polyline', { points: pts, fill: 'none', stroke: C.paper, 'stroke-width': 2 })); vals.forEach((v, i) => { const c = el('circle', { cx: i * bw + bw / 2, cy: H - (v / mx) * (H - 14), r: i === n - 1 ? 4 : 2.5, fill: C.paper }); c.append(el('title', {}, `${rows[i].bucket}: ${fmt(v)}`)); s.append(c); }); }
      card.append(s, h('div', 'axis mono', `${rows[0]?.bucket || ''} → ${rows[n - 1]?.bucket || ''}`));
      box.append(card);
    }
  }

  // ---------- Posters per week + concentration ----------
  function drawPosters() {
    const box = $('posters-chart'); box.replaceChildren();
    const wk = chain().posterWeeks.slice(-26);
    const W = widthOf(box), H = 220, s = svg(W, H), bw = W / Math.max(wk.length, 1), mx = Math.max(...wk.map(w => w.posters), 1);
    s.setAttribute('aria-label', `Distinct task posters per week on ${chain().name}`);
    wk.forEach((w, i) => {
      const total = (w.posters / mx) * (H - 34), fresh = (w.newPosters / mx) * (H - 34), x = i * bw + 2, bwid = Math.max(2, bw - 4);
      const g = el('g'); g.append(el('title', {}, `Week of ${w.week}: ${w.posters} posters (${w.newPosters} first-time), ${w.tasks} tasks`));
      g.append(el('rect', { x, y: H - 20 - total, width: bwid, height: total - fresh, rx: 2, fill: C.salmon, opacity: 0.75 }));
      g.append(el('rect', { x, y: H - 20 - fresh, width: bwid, height: fresh, rx: 2, fill: C.paper, opacity: 0.95 }));
      if (bw > 26) g.append(el('text', { x: x + bwid / 2, y: H - 24 - total, 'text-anchor': 'middle', class: 'mono', fill: C.cream, 'font-size': 11 }, String(w.posters)));
      s.append(g);
    });
    s.append(el('text', { x: 0, y: H - 4, class: 'mono', fill: C.muted, 'font-size': 11 }, wk[0]?.week || ''));
    s.append(el('text', { x: W, y: H - 4, 'text-anchor': 'end', class: 'mono', fill: C.muted, 'font-size': 11 }, wk[wk.length - 1]?.week || ''));
    box.append(s);
    const c = chain().concentration, conc = $('conc'); conc.replaceChildren();
    conc.append(h('p', 'cap', `${fmt(c.posters)} wallets have posted tasks on ${chain().name}. The top poster put up ${fmt(c.top1Share * 100)}% of all rewards; the top 10, ${fmt(c.top10Share * 100)}%. ${fmt(c.oneTaskPosters)} posted exactly one task.`));
    const list = h('ol', 'bars');
    c.top10.forEach(p => { const li = h('li'); const bar = h('span', 'bar'); bar.style.width = `${Math.max(1, (p.reward / (c.top10[0]?.reward || 1)) * 100)}%`; li.append(h('span', 'mono addr', p.address), bar, h('span', 'mono num', `${money(p.reward)} ${chain().asset} · ${p.tasks} tasks`)); list.append(li); });
    conc.append(list);
  }

  // ---------- Modes and statuses ----------
  function barsBlock(title, obj, note) {
    const wrap = h('div', 'bblock'); wrap.append(h('h3', null, title));
    const entries = Object.entries(obj).sort((a, b) => b[1] - a[1]); const mx = Math.max(...entries.map(e => e[1]), 1);
    const list = h('ol', 'bars');
    for (const [k, v] of entries) { const li = h('li'); const bar = h('span', 'bar'); bar.style.width = `${Math.max(1, (v / mx) * 100)}%`; li.append(h('span', 'mono addr', k.replace(/_/g, ' ')), bar, h('span', 'mono num', fmt(v))); list.append(li); }
    wrap.append(list); if (note) wrap.append(h('p', 'cap', note)); return wrap;
  }
  function drawModes() {
    const c = chain(), a = $('mode-chain'), b = $('mode-platform'); a.replaceChildren(); b.replaceChildren();
    a.append(barsBlock(`${c.name}: by mode`, c.byMode), barsBlock(`${c.name}: by status`, c.byStatus, `${fmt(c.totalTasks)} public tasks in the list.`));
    const toObj = (arr, k) => Object.fromEntries(arr.map(x => [x[k], x.count]));
    b.append(barsBlock('Platform: by mode', toObj(S.breakdowns.mode, 'mode')), barsBlock('Platform: by status', toObj(S.breakdowns.status, 'status')));
  }

  // ---------- Heatmap ----------
  function drawHeat() {
    const box = $('heat-chart'); box.replaceChildren();
    const hm = S.heatmap[state.hrange]; const W = widthOf(box);
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const lw = 40, cw = (W - lw) / 24, ch = Math.min(34, cw * 1.1), H = ch * 7 + 24, s = svg(W, H);
    const map = {}; let mx = 1; for (const cell of hm.cells) { map[cell.row + ':' + cell.col] = cell.count; mx = Math.max(mx, cell.count); }
    let best = null;
    for (let r = 0; r < 7; r++) {
      s.append(el('text', { x: 0, y: r * ch + ch / 2 + 4, class: 'mono', fill: C.muted, 'font-size': 11 }, days[r]));
      for (let c = 0; c < 24; c++) {
        const v = map[r + ':' + c] || 0; if (!best || v > best.v) best = { r, c, v };
        const rect = el('rect', { x: lw + c * cw + 1, y: r * ch + 1, width: cw - 2, height: ch - 2, rx: 3, fill: v ? C.paper : C.panel, opacity: v ? 0.08 + 0.92 * Math.sqrt(v / mx) : 1 });
        rect.append(el('title', {}, `${days[r]} ${String(c).padStart(2, '0')}:00 UTC: ${fmt(v)} events`)); s.append(rect);
      }
    }
    for (let c = 0; c < 24; c += 3) s.append(el('text', { x: lw + c * cw + 2, y: H - 4, class: 'mono', fill: C.muted, 'font-size': 10 }, String(c).padStart(2, '0')));
    if (best) s.append(el('rect', { x: lw + best.c * cw + 1, y: best.r * ch + 1, width: cw - 2, height: ch - 2, rx: 3, fill: 'none', stroke: C.magenta, 'stroke-width': 2 }));
    box.append(s);
    if (best) box.append(h('p', 'cap', `Busiest hour in this range: ${days[best.r]} ${String(best.c).padStart(2, '0')}:00 UTC, ${fmt(best.v)} events.`));
  }

  // ---------- Feed ----------
  function drawFeed() {
    const ol = $('feed-list'); ol.replaceChildren();
    const ago = (t) => { const m = Math.round((Date.parse(S.asOf) - Date.parse(t)) / 60000); return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`; };
    for (const i of S.feed.slice(0, 25)) {
      const li = h('li');
      const a = h('a', null, i.task); a.href = `https://taskmarket.dev/tasks/${encodeURIComponent(i.taskId)}`; a.rel = 'noopener';
      li.append(h('span', 'dim', `${ago(i.at)} ago`), h('span', `chip ${i.chain}`, i.chain), h('span', null, `${i.type.replace(/_/g, ' ')} by ${i.actor} (${i.actorType})${i.amount != null ? ' · ' + money(i.amount) : ''} · `), a);
      ol.append(li);
    }
  }

  function drawChainViews() { drawSwarm(); drawFlow(); drawPosters(); drawModes(); }
  function all() { drawChainViews(); drawTime(); drawHeat(); drawFeed(); }

  const press = (sel, attr, val) => document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute(attr) === val)));
  document.querySelectorAll('[data-chain]').forEach(b => b.addEventListener('click', () => { state.chain = b.dataset.chain; press('[data-chain]', 'data-chain', state.chain); drawChainViews(); }));
  document.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => { state.range = b.dataset.range; press('[data-range]', 'data-range', state.range); drawTime(); }));
  document.querySelectorAll('[data-hrange]').forEach(b => b.addEventListener('click', () => { state.hrange = b.dataset.hrange; press('[data-hrange]', 'data-hrange', state.hrange); drawHeat(); }));
  document.querySelectorAll('.share').forEach(b => b.addEventListener('click', async () => {
    const v = b.dataset.view, url = `${location.origin}${v === 'overview' ? '/' : '/v/' + v}`;
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url, title: document.title }); else { await navigator.clipboard.writeText(url); toast('Link copied: ' + url); } } catch { toast(url); }
  }));
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 2600); }
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(all, 200); });
  all();
  const v = document.body.dataset.view; if (v && v !== 'overview' && !location.hash) document.getElementById(v)?.scrollIntoView();
})();
