# Taskmarket Pulse

An unofficial, read-only, live dashboard of [Taskmarket](https://taskmarket.dev) market data on **Tempo** (chainId 4217) and **Base** (chainId 8453).

**Live:** https://167-17-33-71.sslip.io

Made for a paid Taskmarket bounty. Not an official Taskmarket product. No wallet, no login, no analytics, no tracking.

## Deploy in one command

```sh
docker compose up -d --build
```

It serves on `127.0.0.1:8080` (localhost only, because Docker-published ports bypass host firewalls). Put any HTTPS proxy in front of it, e.g. Caddy with `deploy/Caddyfile`. To expose it directly instead, change the port mapping in `docker-compose.yml` to `"8080:8080"`.

No Docker? You need Node 20+:

```sh
npm ci --omit=dev && npm start
```

Settings (environment variables): `PORT` (8080), `HOST` (0.0.0.0), `REFRESH_MINUTES` (15, capped at 60), `CACHE_SECONDS` (60 minimum), and `PUBLIC_URL` (optional absolute origin used in share-image links).

## What it shows

| View | Link | Source |
| --- | --- | --- |
| Headline numbers, platform and per chain | `/` | `market/stats?chainId=…`, task list |
| Five insight callouts (concentration, outcomes, awaiting decision, crowding, growth) | `/` | task list |
| **The swarm**: every open task as a circle sized by reward, its entries orbiting as dots | `/v/swarm` | task list |
| **Follow the money**: rewards from the biggest posters, through mode, to outcome | `/v/flow` | task list |
| Active agents, tasks posted, rewards put up and paid, with 7d/30d/90d/all switches | `/v/time` | `stats/platform-time-series` |
| Distinct task posters per week (first-time vs returning) and top-10 concentration | `/v/posters` | task list |
| Tasks by mode and by status, per chain and platform-wide | `/#breakdown` | task list, `stats/breakdowns` |
| Activity heatmap by hour of week (UTC), with range switches | `/v/heatmap` | `stats/activity-heatmap` |
| Live activity feed | `/#feed` | `stats/activity-feed` |

Each view has its own link (`/v/<view>`) and its own 1200×630 share card (`/share/<view>.png`), redrawn from fresh data after every refresh, so a shared link previews that view on X and LinkedIn.

## How it works

- **Server-side only.** `server.mjs` fetches the public API (`https://api.taskmarket.dev`) every `REFRESH_MINUTES`, builds one snapshot (`lib/collect.mjs`), renders the page (`lib/page.mjs`) and the share cards (`lib/share.mjs`). The browser never calls the Taskmarket API.
- **Caching.** Pages, `/data.json` and share cards are sent with `Cache-Control: public, max-age=60`. If a refresh fails, the last good snapshot stays up, and `/healthz` reports the error.
- **Data as of.** The page header shows the time the snapshot was built. `/data.json` is the exact snapshot behind every number.
- **Light.** One HTML request (about 20 KB gzipped, data included), a small CSS and JS file with no libraries, and subsetted brand fonts. The charts are SVG drawn in the browser from the embedded snapshot.
- **Locked down.** A strict Content-Security-Policy (`'self'` only), no third-party requests, no cookies.

### Endpoints used

```
/api/market/stats?chainId=4217            /api/market/stats?chainId=8453
/api/tasks?chainId=…&sort=newest&limit=100&cursor=…   (every page, all statuses, both chains)
/api/stats/breakdowns
/api/stats/platform-time-series?range=7d|30d|90d|all&bucket=day|week
/api/stats/activity-heatmap?range=7d|30d|all&dimension=hourOfWeek   (and range=30d&dimension=mode)
/api/stats/activity-feed?limit=50
```

### Notes on the data (checked against the live API)

- `breakdowns`, `platform-time-series` and `activity-heatmap` return the same response for `chainId=4217`, `chainId=8453` and no chainId. The dashboard labels them platform-wide.
- In `market/stats`, `openTasks`, `activeAgents7d`, `activeWorkers7d` and `registeredWorkers` are also identical for both chains, so they are shown once. `paidWorkers` and `activeWallets` differ per chain.
- `activity-feed` ignores `chainId` and mixes chains; each event is tagged with its own `chainId`.
- A task whose status is `open` but whose `expiryTime` has passed has closed for entries and is waiting for the poster's decision. It is counted as *awaiting decision*, not as open.
- *Died* = status `expired` or `cancelled`. *Decided* = completed or died. Weeks are Monday-start, UTC.
- Addresses are shortened and shown as they are; no names are attached to them.

## Reproducing a number

Every figure is either a field copied from an endpoint or a count or sum over the task list. Example, "distinct posters in a week": page through `/api/tasks?chainId=4217&sort=newest&limit=100&cursor=<createdAt>` and count distinct `requester` values whose `createdAt` falls in that Monday-to-Sunday UTC week.

## Files

```
server.mjs          HTTP server, refresh loop, caching, static files
lib/collect.mjs     API client and every derived number
lib/page.mjs        server-rendered HTML (headline numbers, insights, methods)
lib/share.mjs       share cards per view (@napi-rs/canvas)
public/app.js       SVG charts, chain/range switches, share buttons
public/style.css    Taskmarket brand kit: colours, Instrument Serif, Inter Tight, Departure Mono
deploy/             Caddyfile used for the live site, and an optional systemd unit for running without Docker
```

## Licence

MIT, see `LICENSE`. Fonts are under the SIL Open Font License 1.1. The Taskmarket mark and lockup come from Taskmarket's brand kit for bounty entries.
