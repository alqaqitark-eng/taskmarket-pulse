// Taskmarket Pulse: an unofficial, read-only live dashboard of Taskmarket market data.
// One Node process: fetches the public API on a schedule, keeps one snapshot in memory,
// renders the page and share images from it. No database, no client-side API calls.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { collect } from './lib/collect.mjs';
import { renderPage, VIEWS } from './lib/page.mjs';
import { renderCard } from './lib/share.mjs';

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const REFRESH_MIN = Math.max(1, Math.min(60, Number(process.env.REFRESH_MINUTES || 15))); // spec: at least hourly
const CACHE_S = Math.max(60, Number(process.env.CACHE_SECONDS || 60));                     // spec: at least 60 s
const ORIGIN = process.env.PUBLIC_URL || '';
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
process.env.BUILD ||= String(Date.now());

let snap = null, cardsPng = {}, pageCache = new Map(), lastError = null, refreshing = false;

async function refresh() {
  if (refreshing) return; refreshing = true;
  try {
    const s = await collect();
    const pngs = {};
    for (const v of VIEWS) pngs[v] = await renderCard(v, s);
    snap = s; cardsPng = pngs; pageCache = new Map(); lastError = null;
    console.log(`[refresh] ok asOf=${s.asOf} took=${s.tookMs}ms`);
  } catch (e) {
    lastError = { at: new Date().toISOString(), message: String(e?.message || e) };
    console.error('[refresh] failed, keeping last good snapshot:', lastError.message);
  } finally { refreshing = false; }
}

const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };
const SEC = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function send(req, res, code, body, type, cache) {
  const headers = { 'content-type': type, 'cache-control': cache, ...SEC };
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  if (/gzip/.test(req.headers['accept-encoding'] || '') && /text|json|javascript|svg/.test(type) && buf.length > 1024) {
    buf = gzipSync(buf); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding';
  }
  headers['content-length'] = buf.length;
  res.writeHead(code, headers); res.end(req.method === 'HEAD' ? undefined : buf);
}

function origin(req) {
  if (ORIGIN) return ORIGIN.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'Method not allowed', 'text/plain', 'no-store');
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/healthz') return send(req, res, snap ? 200 : 503, JSON.stringify({ ok: !!snap, asOf: snap?.asOf || null, lastError }), 'application/json', 'no-store');
    if (!snap) return send(req, res, 503, 'Warming up: first data fetch in progress. Try again in a few seconds.', 'text/plain', 'no-store');

    const cache = `public, max-age=${CACHE_S}`;
    if (p === '/' || p.startsWith('/v/')) {
      const view = p === '/' ? 'overview' : p.slice(3).replace(/\/$/, '');
      if (p !== '/' && !VIEWS.includes(view)) return send(req, res, 404, 'Not found', 'text/plain', 'no-store');
      const o = origin(req), key = view + '|' + o;
      if (!pageCache.has(key)) pageCache.set(key, renderPage(snap, view, o));
      return send(req, res, 200, pageCache.get(key), 'text/html; charset=utf-8', cache);
    }
    if (p === '/data.json') return send(req, res, 200, JSON.stringify(snap), 'application/json; charset=utf-8', cache);
    const m = p.match(/^\/share\/([a-z]+)\.png$/);
    if (m) return cardsPng[m[1]] ? send(req, res, 200, cardsPng[m[1]], 'image/png', cache) : send(req, res, 404, 'Not found', 'text/plain', 'no-store');

    const file = normalize(join(PUBLIC, p)); // static files
    if (!file.startsWith(PUBLIC)) return send(req, res, 404, 'Not found', 'text/plain', 'no-store');
    const st = await stat(file).catch(() => null);
    if (!st?.isFile()) return send(req, res, 404, 'Not found', 'text/plain', 'no-store');
    const long = /\.(woff2|png)$/.test(file) ? 'public, max-age=604800, immutable' : 'public, max-age=3600';
    return send(req, res, 200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream', long);
  } catch (e) {
    console.error(e); send(req, res, 500, 'Server error', 'text/plain', 'no-store');
  }
});

server.listen(PORT, HOST, () => console.log(`Taskmarket Pulse on http://${HOST}:${PORT} (refresh every ${REFRESH_MIN} min, cache ${CACHE_S}s)`));
await refresh();
setInterval(refresh, REFRESH_MIN * 60 * 1000);
