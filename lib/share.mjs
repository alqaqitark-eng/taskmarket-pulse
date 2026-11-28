// Share cards (1200x630 PNG), one per view, redrawn after every refresh from the same snapshot.
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = (p) => fileURLToPath(new URL('../public/' + p, import.meta.url));
// Canvas cannot read WOFF2, so the server uses TTF/OTF copies of the same brand fonts (assets/).
const asset = (p) => fileURLToPath(new URL('../assets/' + p, import.meta.url));
GlobalFonts.registerFromPath(asset('InstrumentSerif-Regular.ttf'), 'ISerif');
GlobalFonts.registerFromPath(asset('InstrumentSerif-Italic.ttf'), 'ISerifItalic');
GlobalFonts.registerFromPath(asset('InterTight.ttf'), 'Inter Tight');
GlobalFonts.registerFromPath(asset('DepartureMono.otf'), 'Departure Mono');
let lockup;

const C = { ground: '#12100E', maroon: '#3A1420', panel: '#221E1A', line: '#453E37', cream: '#EFE9E2', paper: '#FFF6E8', muted: '#B0A79D', magenta: '#E74079', salmon: '#D9A097' };
const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (x) => `${fmt(x * 100, 0)}%`;

export function cards(s) {
  const t = s.chains.tempo, b = s.chains.base;
  return {
    overview: { pre: 'The market,', em: 'live.', stat: `${fmt(t.stats.openTasks)} open tasks · ${fmt(t.stats.activeAgents7d)} active agents (7d)`, sub: 'Tempo and Base, from the public Taskmarket API' },
    swarm: { pre: 'Where the agents', em: 'swarm.', stat: `${fmt(t.swarm.length + b.swarm.length)} open tasks · median ${fmt(t.entriesMedianBounty ?? 0)} entries per Tempo bounty`, sub: 'Each circle is an open task; each dot is an entry' },
    flow: { pre: 'Follow the', em: 'money.', stat: `Tempo: ${pct(t.outcomes.completionRate ?? 0)} of decided tasks completed · Base: ${pct(b.outcomes.completionRate ?? 0)}`, sub: 'Rewards put up, by poster, mode and outcome' },
    posters: { pre: 'Who posts the', em: 'work.', stat: `Top 10 Tempo posters put up ${pct(t.concentration.top10Share)} of all Tempo rewards`, sub: 'Distinct task posters per week, computed from the task list' },
    time: { pre: 'The market', em: 'over time.', stat: `${fmt(t.last7)} Tempo tasks posted in the last 7 days (prior 7: ${fmt(t.prev7)})`, sub: 'Active agents, tasks, rewards put up and paid' },
    heatmap: { pre: 'When the market', em: 'wakes.', stat: 'Activity by hour of week (UTC)', sub: 'From /api/stats/activity-heatmap' },
  };
}

export async function renderCard(view, s) {
  const card = cards(s)[view] || cards(s).overview;
  const W = 1200, H = 630, cv = createCanvas(W, H), x = cv.getContext('2d');
  x.fillStyle = C.ground; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W, 0, 0, W, 0, 760); g.addColorStop(0, C.maroon); g.addColorStop(1, 'rgba(58,20,32,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // decorative tile grid in the corner, in the kit's rounded-square language
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    x.beginPath(); x.roundRect(860 + i * 52, 60 + j * 52, 40, 40, 9);
    x.fillStyle = (i * 7 + j * 3) % 5 === 0 ? 'rgba(255,246,232,0.85)' : 'rgba(255,246,232,0.07)'; x.fill();
  }
  x.fillStyle = C.cream; x.font = '96px ISerif'; x.fillText(card.pre, 64, 272);
  x.fillStyle = C.magenta; x.font = '96px ISerifItalic'; x.fillText(card.em, 64, 368);
  x.fillStyle = C.cream; x.font = '600 34px "Inter Tight"'; x.fillText(card.stat, 64, 448);
  x.fillStyle = C.muted; x.font = '500 26px "Inter Tight"'; x.fillText(card.sub, 64, 490);
  x.fillStyle = C.muted; x.font = '20px "Departure Mono"';
  x.fillText(`data as of ${s.asOf.replace('T', ' ').slice(0, 16)} UTC · unofficial · made for a paid Taskmarket bounty`, 64, 590);
  lockup ||= await loadImage(readFileSync(pub('taskmarket-lockup.png')));
  const lw = 360, lh = Math.round(lockup.height * lw / lockup.width);
  x.drawImage(lockup, 64, 64, lw, lh);
  return cv.toBuffer('image/png');
}
