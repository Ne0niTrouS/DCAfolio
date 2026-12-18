# DCAfolio

**Personal Stock Portfolio Tracker** · Thai SET stocks · V1 · by NeOniTrouS

DCAfolio records the stock purchases you actually made and works out everything else: how much
you have invested, how many shares you own, your average cost, what the portfolio is worth now,
and whether you are up or down.

You enter four things — date, stock, amount invested, shares received. The price per share is
derived, never typed. Recording a purchase takes under 30 seconds.

```
BUY STOCK → RECORD PURCHASE → CALCULATE COST → GET MARKET PRICE
          → CALCULATE CURRENT VALUE → CALCULATE PROFIT/LOSS → DASHBOARD
```

---

## Features

**Dashboard** — portfolio value, total invested, profit/loss and return % in one card; an
allocation ring whose slices report their share when pressed, with a row per holding; a chart of what you have invested over time; recent
purchases; and a market-data strip that always names the provider and how old the price is.

Both charts are hand-drawn SVG — no charting library, nothing fetched at runtime. The area chart
plots **invested**, not portfolio value: a value curve would need a price for every past day, and
only the latest one is cached, so drawing it would invent history.

**Transactions** — add, edit and delete purchases. Live-derived price per share. Deleting asks
for confirmation and says the portfolio will be recalculated.

**History** — the full log, with search over symbol and Thai name, a stock filter and a date
range. A table on desktop, purpose-built cards on mobile.

**Stock detail** — shares, total invested, average cost, current price, current value,
profit/loss, return %, and the purchase history for one stock.

**Stocks** — the shared list of Thai SET symbols, searchable and paged. Read-only: a symbol
arrives by migration, so the repository stays the definition of what production holds.

**Export** — CSV and XLSX, for one asset or all, by month, by year, or all time. XLSX carries
Transactions, Dividends and Summary sheets.

**Thai and English** — one selector, on the login card and in the navbar. It shows the language
you are in, not a generic caption. Thai is the default: login always opens in Thai and so does
the app right after you sign in. Switching to English lasts for the session and follows you
across pages and into dialogs; it is never stored, so login is Thai again next time.

**Honest numbers** — a missing price shows `—` rather than a zero. A cached price is labelled
cached. Mock data is labelled mock. Profit and loss always carry an explicit `+` or `−`, never
colour alone.

---

## Architecture

```
Browser — React + TypeScript + Vite + Tailwind
   │  @supabase/supabase-js (anon key, user JWT)
   ▼
Supabase — Auth · PostgreSQL + Row Level Security · Edge Function (market-data)
   │
   ▼
Market-data provider — Yahoo Finance (`yahoo`) or synthetic (`mock`), server-side only
```

**Supabase-first.** There is no always-running Node/Express backend. The React app talks to
PostgreSQL directly and **Row Level Security is the authorization boundary**. Only work that
genuinely needs a server lives in an Edge Function: calling an external market API and writing the
price cache, which no client may write.

```
apps/web/              React application
packages/calculation/  pure decimal-safe financial math — no React, no Supabase, no I/O
packages/shared/       types, constants, formatters, validation — locale-free
apps/web/src/i18n/     Thai and English dictionaries, language state, translator
supabase/              migrations, seed, Edge Functions, database tests
docs/                  design, plans, provider evaluation, security review
```

Business logic lives outside React, so a future REST API or React Native client can reuse it
unchanged.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4 |
| Server state | TanStack Query 5 |
| Routing | React Router 7 |
| Backend | Supabase (Auth, PostgreSQL, RLS, Edge Functions) |
| Money math | decimal.js |
| Export | write-excel-file (XLSX), hand-built CSV |
| Tests | Vitest 4, React Testing Library, PGlite for database tests |
| Hosting | Cloudflare Pages (Vercel and IIS also supported) |

TypeScript is pinned to 5.9 because `typescript-eslint` does not yet support 6+.

---

## Local setup

```bash
npm install
cp .env.example .env    # then fill in the two Supabase values
npm run dev             # http://localhost:5173
```

`.env` belongs at the repository root, next to `.env.example` — `vite.config.ts` points
`envDir` there.

The app **fails loudly at startup** if `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is
missing, rather than silently producing a client that 401s on every request.

### Scripts

```bash
npm run dev            # Vite dev server
npm run build          # production build → apps/web/dist
npm run typecheck      # tsc across every workspace
npm run lint           # ESLint
npm test               # every test project
npm run test:coverage  # with a coverage report
npm run verify         # typecheck + lint + test + build
npm run db:test        # schema, constraint and RLS tests only
```

---

## Supabase setup

Full instructions, including account creation and production verification, are in
[`docs/plans/deployment-runbook.md`](docs/plans/deployment-runbook.md). In short:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**There is no sign-up screen**, but that alone does not stop sign-up: `supabase/config.toml`
disables it for local development only. On the hosted project, switch off *Allow new users to
sign up* in the dashboard and create your account there (*Authentication → Users → Add user*,
with *Auto Confirm User* ticked). The runbook, Step 4, shows how to confirm sign-up is refused.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | browser | Supabase project URL — public by design |
| `VITE_SUPABASE_ANON_KEY` | browser | Anon key — public by design; grants nothing on its own, because RLS decides access |
| `VITE_MARKET_DATA_PROVIDER` | browser | Mirrors the server-side provider id so the browser knows not to resolve one itself; `yahoo` or `mock` |
| `MARKET_DATA_PROVIDER` | Edge Function secret | Server-side provider id for Thai stocks; `mock` stands in for every source |
| `OWNER_USER_ID` | Edge Function secret | Your user UID (comma-separate for several). Only these accounts may sync or enter a price; without it both functions refuse everyone |
| `SEC_API_KEY` | Edge Function secret | SEC Open API subscription key, for mutual-fund NAV. Without it funds are logged as "source not configured" |

**Never put a server secret in a `VITE_` variable** — anything with that prefix is compiled into
the public bundle. The `service_role` key belongs only in Supabase Edge Function secrets. `.env`
is git-ignored; only `.env.example` is committed, and it holds no values.

### Database migrations

Every schema change is a file in `supabase/migrations/`, applied with `supabase db push`.
**The production schema is never edited by hand.** To undo something, write a new migration.

| Table | Purpose |
| --- | --- |
| `profiles` | one row per user |
| `stocks` | Thai SET stock master (shared, read-only for clients) |
| `transactions` | **the source of truth** — every derived figure comes from here |
| `market_prices` | append-only cache of successful price captures |

Money uses `numeric`, never floating point. Price per share is deliberately **not stored**: it is
always `invested_amount / shares`, so the two can never disagree.

### Row Level Security

RLS is enabled on all four tables and covers SELECT, INSERT, UPDATE and DELETE. You can only ever
see your own profile and your own transactions. Identity always comes from `auth.uid()` — a
client-supplied `user_id` is never trusted, and the insert payload does not contain one. The
stock master and the price cache are readable by any signed-in user and writable only
server-side.

This is verified by tests: `supabase/tests/rls.test.ts` applies the real migrations to an
in-process Postgres and proves that a second user cannot read, update, delete, or forge
ownership of another user's rows. See
[`docs/specs/security-review.md`](docs/specs/security-review.md).

---

## Market data

> **V1 ships a mock provider. The prices are not real.**

Market data sits behind a `MarketDataProvider` interface (`getQuote`, `getQuotes`,
`getMarketStatus`); the dashboard and the calculation engine never depend on a concrete source.

No free provider of Thai SET quotes passes the project's criteria — Twelve Data's free tier covers
three exchanges and is US-focused, Finnhub puts international data behind a paid plan, Alpha
Vantage documents no Thailand suffix, Marketstack offers 100 end-of-day requests a month with
unconfirmed Thai coverage, and the SET's own free API is an ESG dataset rather than a quote feed.

DCAfolio uses **Yahoo Finance's undocumented chart endpoint** anyway, as a risk the project owner
accepted in writing ([`context.md`](context.md) §8.1). It is not a public API, using it is outside
Yahoo's terms, and it can stop working on any day. The evaluation, the measurements behind it and
the conditions for reversing the decision are in
[`docs/specs/market-data-providers.md`](docs/specs/market-data-providers.md).

`MockMarketDataProvider` remains, one secret away (`MARKET_DATA_PROVIDER=mock`). It derives a
deterministic, obviously synthetic price from the symbol, reports market status as `unknown`
rather than guessing, and is labelled *"Mock data — not real prices"* everywhere it appears.

**No real stock price is fabricated by either provider.** Total invested, share counts and average
cost are always real — they come from your own transactions.

### The Sync button

The dashboard's market strip carries a **Sync prices** button. It invokes the `market-data` Edge
Function, which fetches only the assets you actually hold — Thai stocks from Yahoo, gold from Hua
Seng Heng, mutual funds from the SEC Open API and, for SCBAM funds, SCBAM's own NAV file — writes one price per asset and day, and reports
what it achieved: how many were updated and how many were not, and why. Every run is recorded in
`price_sync_logs`. A refresh that fetched nothing must not read like one that worked.

Prices are fetched when the Sync button is pressed and each time the dashboard is opened. The
browser never calls the provider itself. A **5-minute cooldown is enforced inside the
function**, not by disabling the button: a page-reload loop presses nothing and would otherwise
reach the provider on every load. A refused call comes back as "prices are recent, try again in
*n* minutes".

Every price carries the business day it describes (`price_date`). A close fetched the next
morning is filed under the day it traded, and a price is judged stale by that date, not by
minutes since it was fetched: it is current while it is no more than one business day old (two
for a fund, whose NAV is published a day late).

When a source fails, or returns a price too far from the last to be believed, nothing is written
for that asset: the previous price stays, reads as stale by its own date, and the failure is in
the sync log. No price is ever copied forward under a newer date. A price can also be typed in
by hand from an asset's page, through the `manual-price` Edge Function.

---

## Language

Thai and English, held in `apps/web/src/i18n`. Components never contain a literal string — every
label goes through `t()`.

Adding a phrase: put it in `en.ts` first (the key type is derived from that file), then in
`th.ts`, which the typecheck will demand. Use `{name}` for anything interpolated.

The active language is **not persisted**. That is deliberate rather than an oversight: it is what
makes login always open in Thai, no matter what was chosen last time. Crossing the sign-in
boundary in either direction resets to Thai.

Only UI text is translated. Stock symbols, Thai company names, money and dates are data, so a
language change never rewrites them. `packages/shared` and `packages/calculation` stay locale-free
and return codes rather than sentences.

---

## Testing

```bash
npm test
```

319 tests across four projects. Financial calculations are the highest priority:
`packages/calculation` is developed test-first and sits at 100% of statements, lines and
functions, covering one transaction, many at different prices, positive profit, negative loss,
exactly zero, zero shares, zero invested, invalid values, missing prices, stale prices, and the
state after an edit or a delete.

Database tests apply the real migration files to an in-process Postgres (PGlite) behind a minimal
Supabase shim, so RLS policies execute the way they do in production — no Docker needed.

Overall coverage: 92.0% statements, 93.7% lines.

---

## Build

```bash
npm run build     # → apps/web/dist
```

The signed-in pages and the XLSX writer load on demand, so arriving at the login screen does not
download the whole application.

## Export

CSV columns: `Date, Stock, Invested Amount, Shares, Price / Share`. The file starts with a UTF-8
byte-order mark so Thai company names open correctly in Excel, and values are raw numbers so the
file re-imports cleanly.

XLSX has three sheets — *Transactions* (the same columns), *Dividends* (for the same asset and
period, by pay date) and *Summary* (total invested; total quantity and average cost only when the
export covers one asset; transaction count; dividend income) — with money written as numbers, not
text.

Exports are built from the RLS-filtered query, so they can only ever contain your own data.

## Deployment

GitHub → Cloudflare Pages → Supabase, all on free tiers. Follow
[`docs/plans/deployment-runbook.md`](docs/plans/deployment-runbook.md), which covers the build
settings, the SPA fallback, the auth redirect URLs and a 17-point production verification list.

### Hosting on Vercel instead

`vercel.json` already holds the build settings, the SPA fallback and the security headers, so
importing the repository into Vercel needs only the three `VITE_*` environment variables, set as
type **Config** (they are public by design; Vercel's warning about the prefix is expected).
Step 6c of the runbook has the details.

### Hosting on IIS instead

The build is plain static files, so any web server can host it — including IIS. `npm run build`
emits `apps/web/dist`; copy its contents to the site's physical path and you are done. The
generated `web.config` carries the SPA rewrite, the MIME types and the caching rules.

```powershell
npm run build
Copy-Item -Recurse -Force apps\web\dist\* C:\inetpub\wwwroot\dcafolio\
```

Two things to know. IIS needs the **URL Rewrite** module — it is not installed by default, and
without it every deep link returns 404. And if the app is an IIS *application* under a site
rather than a site of its own, build it with the sub-path:

```powershell
$env:VITE_BASE_PATH = '/dcafolio/'
npm run build
```

Supabase stays in the cloud either way; IIS serves only the front end. Step 6b of the runbook has
the full procedure, including why the site must be served over HTTPS.

### Free-tier limitations

- **Supabase Free** pauses a project after about a week of inactivity; you resume it from the
  dashboard. 500 MB database, 5 GB egress — far beyond one person's needs.
- **Cloudflare Pages Free** allows 500 builds a month, one per push.
- Nothing in V1 requires a paid plan. A custom domain, a paid market-data feed or a Supabase paid
  tier are optional later decisions.

## Use with Claude (MCP)

DCAfolio serves your portfolio to Claude over the Model Context Protocol, **read-only**: Claude
can read holdings, purchases, dividends, prices and sync status, and change nothing. Every
figure comes from `packages/calculation`, so it matches the dashboard — a holding without a
price is reported as `null`, never as a loss. Design: [`docs/specs/mcp-design.md`](docs/specs/mcp-design.md).

| Tool | What it answers |
| --- | --- |
| `get_portfolio_summary` | invested, value, P/L, return, dividends, DCA per month |
| `list_holdings` | each asset: quantity, average cost, price and its date and status, value, P/L |
| `get_allocation` | value by asset class |
| `list_transactions` | purchases, filtered by symbol and dates |
| `list_dividends` | dividends received |
| `get_price_history` | one asset's daily prices over 1M–All |
| `get_portfolio_value_history` | portfolio value over time |
| `get_sync_status` | recent price syncs and stale or missing prices |

Prompts: `monthly_review`, `allocation_check`.

### Claude Desktop and Claude Code (local)

```bash
npm install
npm run mcp:login
```

`mcp:login` builds `apps/mcp/dist/server.js`, asks for your email and password (not echoed),
and keeps only the Supabase session in `~/.config/dcafolio/session.json` (mode 0600). Then add
the server — Claude Desktop, in `claude_desktop_config.json`:

```json
{ "mcpServers": { "dcafolio": { "command": "node", "args": ["/path/to/DCAfolio/apps/mcp/dist/server.js"] } } }
```

Claude Code:

```bash
claude mcp add dcafolio -- node /path/to/DCAfolio/apps/mcp/dist/server.js
```

`npm run mcp:logout` revokes the session and deletes the file.

### Claude Duet and claude.ai (remote)

The Vercel deployment serves the same tools at `https://<your-site>/api/mcp`, signed into with
OAuth through Supabase Auth. Add it in Claude → Settings → Connectors → **Add custom connector**,
approve on DCAfolio's consent page, and Claude Duet uses it with the rest of your account's
connectors. Setup: runbook Step 6d.

The token Claude holds is refused for every write — by the database's policies (migration
0016) and by the Edge Functions — so the connection is read-only end to end.

---

## Roadmap

Deliberately **not** in V1, but the architecture is ready for each:

- A provider whose terms actually permit this use, replacing the accepted risk in `context.md` §8.1.
- Sell transactions and realised profit/loss — a `type` column plus changes confined to the
  position aggregator.
- Dividends and stock splits.
- A React Native / Expo client, reusing `packages/calculation` and `packages/shared` unchanged.
- Other markets — the `market = 'SET'` CHECK constraint on `stocks` is the single intentional
  gate.

Each is a scope change requiring explicit approval before any work starts. See
[`context.md`](context.md) §4.

---

## Documentation

| Document | What it is |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Operating rules for anyone (or any agent) working in this repository |
| [`context.md`](context.md) | Why DCAfolio exists, the locked V1 scope, the principles |
| [`docs/specs/design.md`](docs/specs/design.md) | Product and technical design |
| [`docs/specs/market-data-providers.md`](docs/specs/market-data-providers.md) | Provider evaluation, and the accepted risk behind using Yahoo |
| [`docs/specs/security-review.md`](docs/specs/security-review.md) | RLS, secrets and dependency review |
| [`docs/plans/implementation-plan.md`](docs/plans/implementation-plan.md) | The twelve phases and what each one verified |
| [`docs/plans/deployment-runbook.md`](docs/plans/deployment-runbook.md) | Step-by-step deployment |

---

© NeOniTrouS
