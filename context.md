# context.md — DCAfolio Project Context

## 1. Why DCAfolio Exists

The owner invests regularly in Thai SET stocks using **DCA (Dollar-Cost Averaging)**: small,
repeated purchases over a long period. Broker statements are scattered across months, and after
a year of purchases the basic questions become hard to answer from memory:

- How much money have I actually put in?
- How many shares do I own of each stock?
- What is my average cost per share?
- What is the portfolio worth right now?
- Am I up or down, and by how much?

DCAfolio answers those five questions from a single source of truth: the list of purchases the
owner actually made.

## 2. Product Purpose

**DCAfolio — Personal Stock Portfolio Tracker.** Credit: NeOniTrouS. Version: V1 shipped,
V2 in progress (§3.1).

A personal, single-user web application where the owner records each real stock purchase, and
the system derives the entire portfolio position automatically.

```
BUY STOCK -> RECORD PURCHASE -> CALCULATE COST -> GET MARKET PRICE
          -> CALCULATE CURRENT VALUE -> CALCULATE PROFIT/LOSS -> DASHBOARD
```

Design target: **a normal purchase is recorded in under 30 seconds** — four fields, one button.

It is a *record keeper and calculator*, not a trading terminal, not an advisor, and not a
financial-planning suite.

## 3. Locked V1 Scope

**Authentication** — login, logout, forgot password, session persistence, protected routes,
auth loading state, unauthorized state.

**Stocks** — Thai SET only. Stock master with symbol, Thai name, market, active flag.

**Portfolio** — multiple stocks, total invested, total shares, average cost, current price,
current value, profit/loss, return %, portfolio allocation.

**Transactions** — create, read, update, delete. Fields: purchase date, stock, invested amount,
shares received. Search, stock filter, date filter.

**Dashboard** — portfolio value, total invested, profit/loss, return %, DCA/month, allocation,
stock positions, recent transactions, market status, market-data last-updated.

**Stock detail** — symbol, Thai name, shares, total invested, average cost, current price,
current value, profit/loss, return %, purchase history.

**Market data** — provider abstraction, a free provider, cached latest price, market status
where available, last-updated timestamp, stale-data indication.

**Export** — CSV and XLSX; scopes: individual stock, monthly, yearly, all stocks / all time.

**UI** — responsive, mobile-first, desktop sidebar, mobile navigation, loading/empty/error
states.

**Testing** — unit tests, integration tests where appropriate, frontend tests where appropriate.

**Deployment** — GitHub, Cloudflare Pages, Supabase.

### 3.1 V2 scope (approved 2026-12-10)

The owner's money is not only in SET stocks: there are DCA purchases of mutual funds such as
`SCBS&P500A`, and gold bought by the baht-weight. A tracker that sees only part of the money
cannot answer "what is all of it worth?", so V2 widens what is tracked while keeping every V1
principle below.

| Asset class | Quantity held in | Price used for value | Source |
| --- | --- | --- | --- |
| Thai SET stock | shares | closing price | Yahoo Finance (§8.1) |
| Thai mutual fund | units | NAV per unit | SEC Open API (§8.3) |
| Gold bar 96.5% | baht-weight (บาททองคำ) | Gold Traders Association buying price | Hua Seng Heng price API (§8.2) |

Also in V2: manual price entry, price history with a price date, a sync log, **dividends
recorded on their own menu**, allocation by asset class, and portfolio value over time.

Prices are wanted **once a day**, not in real time. Correct cost and profit matter more than how
often a price moves.

### 3.2 MCP servers (approved 2026-12-18)

The owner analyses the portfolio with Claude. Exporting a file and pasting it into a chat is
slow and goes out of date, so a local MCP server lets Claude Desktop and Claude Code read the
same figures the dashboard shows, read-only, through the owner's own session and RLS. The owner
also uses Claude Duet, which runs in the cloud, so the same tools are served from the Vercel
deployment as a remote connector, signed into with OAuth through Supabase Auth. Design:
`docs/specs/mcp-design.md`.

## 4. Out of Scope

US stocks · Crypto · ETF · Mutual funds · TFEX · Sell transactions · Dividend tracking ·
Stock split · Tax calculation · Brokerage integration · Trading · Paid SET API requirement ·
Multi-user administration · Complex RBAC · Subscription billing · Notifications ·
Native mobile application · Advanced financial planning · Automated trading · Broker sync.

V2 takes *mutual funds* and *dividend tracking* off this list. Also still out of scope in V2,
decided 2026-12-10: multi-currency and exchange rates, and separate fee recording (a fee stays
inside the invested amount, as in V1).

The architecture stays extensible toward these, but none of them ship. A request outside
this list stops work and requires explicit approval (see `CLAUDE.md` §3.3).

## 5. Technology Direction

- **Frontend**: React + TypeScript + Vite + Tailwind CSS.
- **Backend platform**: **Supabase-first** — Auth, PostgreSQL, Row Level Security, Edge
  Functions. There is deliberately **no separate always-running Node/Express CRUD backend** in
  V1; the React app talks to Supabase directly and RLS is the authorization boundary.
- **Edge Functions** are used only where a server is genuinely required: calling an external
  market-data API with a secret, and writing to the price cache.
- **Monorepo** via npm workspaces: `apps/web`, `packages/calculation`, `packages/shared`.
  Business logic lives outside React so a future React Native / Expo client or a future REST
  API can reuse it unchanged.

## 6. Free-First Principle

DCAfolio is a personal project. **Target: zero recurring cost for normal personal V1 usage.**

Preferred stack: GitHub Free · Supabase Free · Cloudflare Pages Free · open-source libraries ·
free market-data providers.

V1 must **not require**: a paid SET Market Data API, a VPS, a paid backend server, a paid
analytics service, or a paid authentication service.

Optional future costs, only with explicit approval: a custom domain, paid market data, a
Supabase paid tier if usage outgrows the free limits.

No paid service may be introduced without explicit approval.

## 7. Transaction Source-of-Truth Principle

**Transactions are authoritative.** Everything else is derived.

The owner enters only what actually happened:

| Field | Example |
| --- | --- |
| Purchase date | 09/08/2026 |
| Stock | CPALL |
| Invested amount | 12,500 |
| Shares received | 200 |

The system computes price per share: `12,500 / 200 = ฿62.50`. The owner is **never** asked to
type the purchase price.

Consequences:

- Portfolio figures are never stored as mutable aggregates that can drift out of sync; they are
  recomputed from transactions.
- Editing or deleting a transaction automatically changes every derived figure.
- Market prices are cached separately and never mixed into the transaction record.
- **Dividends are their own record**, not a kind of purchase. A dividend changes income, never
  the cost or the quantity of a holding, so mixing it into the purchase list would make every
  average-cost figure answer a question it was not asked.

## 8. Market Data Principle

Market data is **untrusted, optional and isolated**.

- All access goes through a `MarketDataProvider` interface: `getQuote`, `getQuotes`,
  `getMarketStatus`. The dashboard and the calculation engine never depend on a concrete
  provider.
- Provider configuration allows a free provider, a free fallback and an optional official SET
  provider. **The default is a free provider.**
- Before adopting a real production provider we must verify: Thai SET symbol support, current
  availability, free-tier limits, API terms, personal-use compatibility, and whether an API key
  is required. Nothing is assumed to be free.
- If no reliable free provider can be verified, a **`MockMarketDataProvider`** is used for
  development and is clearly labelled as mock in the UI. **Real stock prices are never
  fabricated.**

### 8.1 Accepted risk: the Yahoo Finance endpoints

This rule previously read *"unauthorized scraping is not permitted"*, and on that basis every
candidate was rejected and V1 shipped with mock prices only. **The project owner has since
decided, knowing what follows, to use Yahoo Finance's undocumented quote endpoints** so that
DCAfolio shows real SET prices. Recorded here so the decision is not mistaken for an oversight.

What is being accepted:

- The endpoint is **undocumented, unsupported and not offered as a public API**. There is no
  agreement behind it and no notice period. It can change shape or stop answering on any day.
- Using it is **outside Yahoo's terms of service**. That is a real cost, weighed and accepted for
  a single-user personal tool, not a technicality that was overlooked.
- The data is **as good as Yahoo's**, which is a redistribution of SET data and is not the
  exchange's official record. It is adequate for tracking a personal position and is not adequate
  for anything that must reconcile with a broker statement.

What that decision does **not** relax:

- **Real stock prices are still never fabricated.** When the provider cannot answer, the cached
  price is re-published as stale — no number is invented, and `mock` prices stay labelled mock.
- **The browser never calls the provider.** All requests are made by the `market-data` Edge
  Function, which keeps the reader's own address out of it and leaves one auditable caller.
- **Request volume stays small and deliberate.** Only held symbols are fetched, and a cooldown
  (`SYNC_COOLDOWN_MINUTES`, 5 since 2026-12-18, when the owner chose to sync on every press and
  every dashboard visit; 15 before) stands between the refresh button and the provider so that a
  reload loop cannot turn into a request flood.
- The provider stays behind `MarketDataProvider`. Withdrawing this decision means setting
  `MARKET_DATA_PROVIDER=mock` and changes nothing else.

The full evaluation, the evidence behind it and the conditions for reversing it are in
[`docs/specs/market-data-providers.md`](docs/specs/market-data-providers.md).
### 8.2 Accepted risk: the Hua Seng Heng gold price API

Accepted by the owner on **2026-12-10**, on the same footing as §8.1.

- `apicheckprice.huasengheng.com/api/Values/GetPriceSeacon` answers JSON with no key. It is
  not offered as a public API: there is no documentation for outside use, no agreement and no
  notice period.
- Hua Seng Heng's terms of use (`huasengheng.com/terms-condition/`) say content may not be
  reproduced, adapted, distributed or published for any purpose without written permission.
  Storing the daily price in a private, single-user tracker is weighed and accepted as a risk;
  **DCAfolio never republishes the price to anyone else.**
- The value used is the **Gold Traders Association buying price** (`BidAssociation`), the price
  a shop pays when the owner sells, so a holding is never valued at a price it could not be sold
  for.
- The same limits as §8.1 apply: server-side only, held assets only, once-a-day pace, never
  fabricated, and withdrawing the decision falls back to manual price entry.

### 8.3 The SEC Open API for mutual funds

Official, documented, free for personal and commercial use, and the only source to pass every
criterion in this section (evaluation in `docs/specs/market-data-providers.md`). It needs a
subscription key, which is an Edge Function secret and never a `VITE_*` variable. NAV is
published the business day after the date it describes, so a one-day lag is normal for a fund,
not a failure.

### 8.4 How old is too old

Staleness is judged by the **date the price belongs to**, never by minutes since it was
captured. A closing price is the right answer all evening; it becomes stale only when a newer
business day's price should exist and does not. Each asset class has its own allowed lag
(a fund NAV arrives a day later than a stock close).

- Failure path: provider fails -> write nothing and log it -> the previous price stays ->
  it is judged stale by its own date -> show its date and last-updated time -> keep the
  dashboard functional. **An old price is never presented as a current one**, and never copied
  forward under a newer date.
- Market data must never block the rest of the project.

### 8.5 Accepted risk: SCBAM's own NAV file

Accepted by the owner on **2026-12-14**, on the same footing as §8.2.

- The SEC publishes a fund's NAV a day or more after the fund house does. On 2026-12-14 the
  SEC's newest SCBS&P500A NAV was dated 2026-12-08; `scbam.com` and the SCB app already showed
  2026-12-09.
- `www.scbam.com/funddata/navinc/NAVINC_<code>.json` is the file the site loads to draw its own
  fund pages: JSON, no key, full NAV history. It is not offered as an API, so it can change or
  disappear without notice.
- SCBAM's terms of use forbid using, reproducing, downloading or publishing its content **for
  commercial purposes** without written permission. Reading the NAV of funds the owner holds,
  for a private single-user tracker, is weighed and accepted as a risk; **DCAfolio never
  republishes it.**
- For an SCBAM fund it is the **preferred** source, as the owner chose on 2026-12-18: its NAV is
  the figure the SCB app shows. The SEC is asked only when SCBAM has nothing, so a failing file
  still leaves the fund priced.
- Only SCBAM funds, marked by `stocks.amc_nav_code`. The same limits as §8.1 apply: server-side
  only, held assets only, never fabricated.

## 9. Security Principle

- Row Level Security is mandatory and covers SELECT / INSERT / UPDATE / DELETE.
- The user can access only their own transactions and profile.
- Identity always comes from the authenticated Supabase session (`auth.uid()`), never from a
  client-supplied `user_id`.
- The stock master and the market-price cache are readable by any authenticated user, and
  writable only server-side.
- Service-role keys, private API keys, passwords and tokens are never exposed to the browser
  and never placed in `VITE_*` variables. `.env` files are never committed.

## 10. Export Principle

Exports exist so the owner's data is never trapped in the app.

- Formats: **CSV** and **XLSX**.
- Scopes: individual stock · monthly · yearly · all stocks / all time.
- CSV columns: Date, Stock, Invested Amount, Shares, Price / Share.
- XLSX: sheet 1 *Transactions* (same columns), sheet 2 *Dividends* (date, asset, net amount,
  note — same asset and period, by pay date), sheet 3 *Summary* (total invested, total quantity and average cost when the export covers one
  asset — left blank across several, since shares, units and baht-weight do not add up —
  transaction count, dividend income).
- Every export is restricted to the authenticated user's own data.

## 11. Mobile Direction

Build **mobile-first**.

- Desktop: sidebar + main content.
- Mobile: top header + content + bottom mobile navigation.
- Desktop tables are **not** simply shrunk; mobile uses purpose-built cards, stacked forms and
  touch-sized controls.
- A future React Native / Expo client is anticipated, which is why calculation and shared types
  live in framework-agnostic packages. **No native mobile app is built in V1.**

## 12. Engineering Principles

1. **Derived, not stored.** Portfolio numbers are computed from transactions on demand.
   A value is only compared against the cost of what was actually valued: a holding with no
   price is excluded from profit/loss, never counted as a loss.
2. **Decimal-safe money.** Authoritative financial math never relies on raw float arithmetic.
   Division by zero is handled explicitly and never produces `NaN` or `Infinity`.
3. **Pure core, thin edges.** Calculation and types are pure and portable; React and Supabase
   are edges.
4. **Degrade, do not crash.** Missing or stale market data downgrades the display, never breaks
   the page.
5. **Honest UI.** Stale means stale, mock means mock, unknown means unknown.
6. **Test the money first.** Financial calculations are the highest-priority test surface.
7. **Evidence over assertion.** A phase is complete when tests, typecheck, lint and build have
   actually been run and passed.
8. **Small, logical commits.**
9. **Scope discipline.** Useful-looking features outside V1 stop and ask.
10. **Accessibility basics.** Profit/loss is conveyed by sign and text, not by colour alone.
