# DCAfolio — Implementation Plan (V1)

Related: [`../../CLAUDE.md`](../../CLAUDE.md) · [`../../context.md`](../../context.md) ·
[`../specs/design.md`](../specs/design.md)

Phases are dependency-ordered. Work one phase at a time: inspect → implement → test → typecheck
→ lint → build (where relevant) → review → commit. Never implement several phases in one giant
operation.

**Universal verification gate** (every phase):

```bash
npm run typecheck
npm run lint
npm test
npm run build     # when the phase touched apps/web
```

## Progress

| Phase | Title | Status |
| --- | --- | --- |
| 0 | Documentation | ✅ Complete |
| 1 | Project Foundation | ✅ Complete |
| 2 | Supabase Foundation | ✅ Complete (schema verified in PGlite; not yet applied to a real project) |
| 3 | Authentication | ✅ Complete (unverified against a live Supabase project) |
| 4 | Calculation Engine | ✅ Complete |
| 5 | Transaction Management | ✅ Complete (unverified against a live Supabase project) |
| 6 | Dashboard | ✅ Complete |
| 7 | Market Data | ✅ Complete (superseded by Phase 16 — `yahoo` is now the default) |
| 8 | History | ✅ Complete |
| 9 | Export | ✅ Complete |
| 10 | Responsive Polish | ✅ Complete |
| 11 | Quality | ✅ Complete |
| 12 | Deployment | 🟡 Documented, not executed (needs owner credentials) |
| 13 | UI Redesign & Localization | ✅ Complete (browser-verified signed out; signed-in screens covered by tests only) |
| 14 | Mockup Alignment | ✅ Complete (same verification limits as Phase 13) |
| 15 | Searchable Pickers & Stock Master | ⚠️ Superseded by Phase 17 — the add-stock half was removed |
| 16 | Real Prices & Sync | ✅ Complete (verified against the live project) |
| 17 | Dashboard Clarity, Skeletons & Read-Only Register | ✅ Complete |
| 18 | V2 — Scope Documents & Correctness Fixes | ✅ Complete (Edge Function change not yet redeployed) |
| 19 | V2 — Price Foundation (price date, no duplicates, sync log) | ✅ Complete (migration and function not yet deployed) |
| 20 | V2 — Assets & Adapters (funds via SEC, gold via HSH, manual price) | ✅ Complete (not deployed; SEC adapter unverified without a key) |
| 21 | V2 — Dividends Menu | ✅ Complete (migration not yet deployed) |
| 22 | V2 — Dashboard (allocation by class, value over time, sync log) | ✅ Complete (browser-unverified; not deployed) |
| 23 | V2 — Review fixes (paging, Bangkok dates, price range, sync auth, dependencies) | ✅ Complete (not deployed) |
| 24 | V2 — Hardening (owner allowlist, CSP and headers, sign-up off, one sync at a time) | ✅ Complete (not deployed) |
| 25 | V2 — Exact grants, cache on sign-out, pinned function imports | ✅ Complete (not deployed) |
| 26 | V2 — Password change only from a reset link; 12-character minimum | ✅ Complete (not deployed) |
| 27 | V2 — Recovery decided from the signed token | ✅ Complete (not deployed; amr assumption to confirm live) |
| 28 | V2 — Mutual funds live (SEC adapter checked with a key; SCBS&P500A, SCBNDQ(A)) | ✅ Complete (not deployed) |
| 29 | V2 — Fund staleness matched to the SEC's publishing delay | ✅ Complete (not deployed) |
| 30 | Dev toolchain past its advisories (npm audit 0) | ✅ Complete |
| 35 | MCP — shared data layer (`packages/data`) | ✅ Complete |
| 36 | MCP — local stdio server (8 read-only tools, session file) | ✅ Complete (unverified against a live project) |
| 37 | MCP — `mcp:login` / `mcp:logout` and docs | ✅ Complete (live sign-in unverified) |
| 38 | MCP — remote server for Claude Duet (Vercel `/api/mcp`, OAuth consent, read-only tokens) | ✅ Complete in code (not deployed; OAuth round trip, claude.ai and Duet unverified) |

---

## PHASE 1 — Project Foundation

**Objective**: a working Supabase-first npm-workspaces monorepo with React + TypeScript + Vite +
Tailwind, lint, format, test runner, git configuration and environment configuration — verified
by a passing typecheck, lint, test and production build.

**Outcome (verified 2026-08-20)**: Node 22.16.0 / npm 11.4.2. Vite 8.2.1, React 19.2.8,
Tailwind 4.3.3 (CSS-first, so no `tailwind.config.js`), TypeScript 5.9.3 (pinned below 6 for
`typescript-eslint` compatibility), ESLint 10.8.1, Vitest 4.1.11. 16 tests across 3 projects.
Typecheck ✅ · lint ✅ · test ✅ · build ✅.

### Task 1.1 — Inspect repository
- **Files**: none.
- **Details**: confirm the working directory, list existing files, decide whether anything must be
  preserved. Do not delete unrelated files.
- **Verification**: the structure is reported before any file is written.
- **Expected**: a documented starting state.

### Task 1.2 — Root workspace
- **Files**: `package.json`, `.gitignore`, `.npmrc`, `tsconfig.base.json`, `.editorconfig`.
- **Details**: npm workspaces `apps/*`, `packages/*`. Root scripts `dev`, `build`, `test`,
  `typecheck`, `lint`, `format`. `tsconfig.base.json` sets `strict: true`, `ES2022`,
  `moduleResolution: bundler`, `noUncheckedIndexedAccess`.
- **Tests**: none (configuration).
- **Verification**: `npm install` completes; `npm run typecheck` resolves all workspaces.
- **Expected**: installable monorepo.

### Task 1.3 — Shared and calculation package skeletons
- **Files**: `packages/shared/{package.json,tsconfig.json,src/index.ts}`,
  `packages/calculation/{package.json,tsconfig.json,src/index.ts}`.
- **Details**: `@dcafolio/shared` (types, constants, formatters), `@dcafolio/calculation`
  (depends on `shared` + `decimal.js`). No React, no Supabase, no I/O.
- **Tests**: one smoke test per package proving the runner works.
- **Verification**: `npm test` runs both packages.
- **Expected**: importable packages.

### Task 1.4 — Web app (Vite + React + TS + Tailwind)
- **Files**: `apps/web/{package.json,tsconfig.json,vite.config.ts,index.html}`,
  `apps/web/src/{main.tsx,App.tsx,index.css}`.
- **Details**: Vite React-TS. Tailwind with a minimal finance-appropriate theme and tabular
  numerals. Path alias `@/` → `apps/web/src`. Workspace packages consumed as source via alias so
  no pre-build step is needed.
- **Tests**: a render smoke test (Vitest + RTL + jsdom).
- **Verification**: `npm run dev` serves; `npm run build` emits `apps/web/dist`.
- **Expected**: an app shell that builds.

### Task 1.5 — Lint, format, test config
- **Files**: `eslint.config.js`, `.prettierrc`, `vitest.config.ts`,
  `apps/web/vitest.setup.ts`.
- **Details**: ESLint flat config (TypeScript + React Hooks + React Refresh, plus a
  `no-restricted-imports` purity guard keeping `packages/*` free of React, Supabase and `node:`
  imports), Prettier, and Vitest projects covering all three workspaces with jsdom + RTL for the
  web app.
- **Verification**: `npm run lint` and `npm test` pass.
- **Expected**: enforced standards.

### Task 1.6 — Environment & git configuration
- **Files**: `.env.example`, `.gitignore`, `README.md` (initial).
- **Details**: `.env.example` contains only `VITE_SUPABASE_URL=` and `VITE_SUPABASE_ANON_KEY=`.
  `.gitignore` covers `node_modules`, `dist`, `.env*` (except `.env.example`), coverage, editor
  files. Git repo initialised on `main`.
- **Verification**: `git status` shows no `.env` or `node_modules`.
- **Expected**: no secret can be committed accidentally.

**Phase tests**: package smoke tests + web render smoke test.
**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: `npm run dev` shows a DCAfolio shell; all gates green.
**Commits**: `chore: initialize npm workspaces monorepo` · `feat: initialize dcafolio web app` ·
`chore: add lint, format and test configuration`.

---

## PHASE 2 — Supabase Foundation

**Objective**: complete database schema, constraints, indexes, RLS policies and SET stock seed,
expressed entirely as migrations.

**Outcome (verified 2026-08-20)**: 27 database tests pass. Docker is not installed on the
development machine, so `supabase start` cannot run; instead the real migration files are applied
to an in-process Postgres (**PGlite**) behind a minimal Supabase shim (`auth` schema,
`auth.users`, an `auth.uid()` backed by a session setting, and the `anon` / `authenticated` /
`service_role` roles), so RLS policies execute exactly as they do in production.
**Still unverified**: application against a real Supabase project (`supabase db push`) — that
needs a Supabase account and happens in Phase 12.

### Task 2.1 — Supabase project configuration
- **Files**: `supabase/config.toml`, `.env.example` (unchanged keys), README setup section.
- **Details**: local Supabase CLI configuration; document `supabase start` / `supabase db reset`.
- **Verification**: `supabase start` runs locally (documented if the CLI is unavailable).

### Task 2.2 — Core tables migration
- **Files**: `supabase/migrations/0001_init.sql`.
- **Details**: `profiles`, `stocks`, `transactions`, `market_prices` exactly as
  `design.md` §3, with `numeric` money columns, FKs, CHECK constraints, `set_updated_at()`
  trigger, and the `latest_market_prices` view.
- **Tests**: applying the migration to a clean database succeeds; constraint tests reject
  `invested_amount <= 0`, `shares <= 0`, a future `purchase_date`, and `market <> 'SET'`.
- **Verification**: `supabase db reset` applies cleanly.

### Task 2.3 — Indexes
- **Files**: `supabase/migrations/0002_indexes.sql`.
- **Details**: the four indexes in `design.md` §3.5.
- **Verification**: `explain` on the dashboard query uses the user/date index.

### Task 2.4 — Row Level Security
- **Files**: `supabase/migrations/0003_rls.sql`.
- **Details**: enable RLS on all four tables; per-command policies as `design.md` §12;
  `stocks` and `market_prices` readable by `authenticated`, with no client write policy.
- **Tests**: RLS integration test — user B cannot SELECT/UPDATE/DELETE user A's transactions and
  cannot INSERT a row with another user's `user_id`.
- **Verification**: the test suite passes against a local Supabase instance.

### Task 2.5 — Stock seed
- **Files**: `supabase/migrations/0004_seed_stocks.sql`.
- **Details**: starter SET symbols with Thai names, idempotent `on conflict (symbol) do nothing`.
- **Verification**: seeding twice produces no duplicates.

**Phase verification**: migrations apply cleanly · constraint tests pass · RLS tests pass ·
typecheck/lint/test green.
**Expected result**: a secure, seeded schema reproducible from zero.
**Commits**: `feat: add supabase schema` · `feat: add row level security policies` ·
`feat: seed thai set stock master`.

---

## PHASE 3 — Authentication

**Objective**: working email/password auth with session persistence and protected routes.

**Outcome (verified 2026-08-20)**: 34 web tests pass, covering provider state transitions,
profile bootstrap, every auth operation, error mapping, both auth forms and route protection for
all four protected routes. The Supabase client is mocked at the module boundary.
**Still unverified**: a real sign-in against a live Supabase project, and delivery of the
password-reset email — both need a provisioned project (Phase 12).

### Task 3.1 — Supabase client & auth provider
- **Files**: `apps/web/src/lib/supabase.ts`, `apps/web/src/features/auth/AuthProvider.tsx`,
  `apps/web/src/features/auth/use-auth.ts`.
- **Details**: single client with `persistSession` and `autoRefreshToken`; context exposing
  `session`, `user`, `status` (`loading` | `authenticated` | `unauthenticated`), `signIn`,
  `signOut`, `requestPasswordReset`, `updatePassword`. Missing env vars fail loudly at startup.
- **Tests**: provider transitions across auth state changes (client mocked).

### Task 3.2 — Login page
- **Files**: `apps/web/src/pages/LoginPage.tsx`, `apps/web/src/components/*`.
- **Details**: the layout in `design.md` §2.4 including the `© NeOniTrouS` credit. Validation,
  pending state, single human-readable error message.
- **Tests**: renders fields · rejects an invalid email · calls `signIn` · shows an error on
  failure · disables submit while pending.

### Task 3.3 — Forgot Password / reset password
- **Files**: `apps/web/src/pages/ForgotPasswordPage.tsx`,
  `apps/web/src/pages/ResetPasswordPage.tsx`.
- **Details**: `resetPasswordForEmail` with a `redirectTo` of `/reset-password`; neutral
  confirmation copy that does not disclose account existence.
- **Tests**: submits the request · shows the neutral confirmation · reset form updates the
  password.

### Task 3.4 — Routing, protected routes, app shell, logout
- **Files**: `apps/web/src/App.tsx`, `apps/web/src/features/auth/ProtectedRoute.tsx`,
  `apps/web/src/layouts/AppShell.tsx`.
- **Details**: React Router routes per `design.md` §2.3; auth-loading state with no redirect
  flash; intended-path preservation; logout in the account menu; profile row ensured on first
  sign-in.
- **Tests**: unauthenticated access to `/` redirects to `/login` · authenticated access renders
  the dashboard shell · logout returns to `/login`.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: sign in, stay signed in across reloads, sign out, request a reset.
**Commit**: `feat: add authentication`.

---

## PHASE 4 — Calculation Engine

**Objective**: a decimal-safe, framework-independent calculation package developed test-first.

**Outcome (verified 2026-08-20)**: 65 calculation tests pass. Coverage of `packages/calculation`:
statements 100%, lines 100%, functions 100%, branches 98.14% — the one uncovered branch is a
documented unreachable guard in `dca.ts`. Backed by `decimal.js` with half-away-from-zero
rounding; `NaN` and `Infinity` cannot escape the package.

### Task 4.1 — Decimal foundation
- **Files**: `packages/calculation/src/decimal.ts`, `packages/calculation/src/errors.ts`.
- **Details**: thin `decimal.js` wrapper; parse/validate helpers; `InvalidFinancialValueError`;
  `safeDivide` returning `null` for a zero/invalid denominator; rounding helpers (money 2 dp,
  shares 4 dp, percent 2 dp, half-up).
- **Tests (written first)**: rejects `NaN`, `Infinity`, `''`, `'abc'`, `null`, negative where
  disallowed; `safeDivide(x, 0) === null`; rounding boundaries.

### Task 4.2 — Primitive calculations
- **Files**: `packages/calculation/src/primitives.ts`.
- **Details**: `pricePerShare`, `averageCost`, `returnPercent`, `profitLoss`, `currentValue`,
  `allocationPercent`.
- **Tests**: `12500 / 200 = 62.50`; zero shares → `null`; zero invested → `null`;
  positive / negative / exactly-zero profit.

### Task 4.3 — Position & portfolio aggregation
- **Files**: `packages/calculation/src/position.ts`, `packages/calculation/src/portfolio.ts`,
  `packages/calculation/src/index.ts`.
- **Details**: `computePosition`, `computePortfolio` per `design.md` §5, including
  `priceStatus` and `hasIncompletePricing`.
- **Tests**: one transaction · many transactions at different prices · a stock with no price ·
  a stale price · mixed priced/unpriced portfolio · allocation sums sensibly · empty portfolio.

### Task 4.4 — DCA per month
- **Files**: `packages/calculation/src/dca.ts`.
- **Details**: total invested divided by the count of distinct calendar months containing a
  purchase; `null` when there are no transactions.
- **Tests**: single month · multiple months · gap months excluded · empty input.

### Task 4.5 — Mutation-effect coverage
- **Files**: `packages/calculation/src/__tests__/mutations.test.ts`.
- **Details**: recomputation after an edited and after a deleted transaction (pure input-set
  changes) yields correct new aggregates.

**Phase verification**: 100% statement coverage of the package's public API; typecheck ✅ ·
lint ✅ · test ✅.
**Expected result**: portfolio math is provably correct and UI-independent.
**Commits**: `feat: add portfolio calculation engine` ·
`test: add portfolio calculation coverage`.

---

## PHASE 5 — Transaction Management

**Objective**: full CRUD over transactions with validation, confirmation and automatic
recalculation.

**Outcome (verified 2026-08-20)**: 184 tests pass across all four projects. Transaction queries
cast `invested_amount` and `shares` to text because PostgREST serialises `numeric` as a JSON
number, which would silently round a large amount. Mutations never send a `user_id`.
**Still unverified**: CRUD against a live Supabase project (Phase 12).

### Task 5.1 — Domain types and mapping
- **Files**: `packages/shared/src/types.ts`, `apps/web/src/features/transactions/mappers.ts`.
- **Details**: row ↔ domain mapping keeping money and shares as decimal strings.
- **Tests**: numeric strings survive the round trip without precision loss.

### Task 5.2 — Data access hooks
- **Files**: `apps/web/src/features/transactions/queries.ts`,
  `apps/web/src/features/transactions/mutations.ts`, `apps/web/src/lib/query-client.ts`.
- **Details**: TanStack Query hooks — list (with stock join), create, update, delete; cache
  invalidation on every mutation. The client never sends a chosen `user_id`.
- **Tests**: query shape, mutation payloads, invalidation after mutation (client mocked).

### Task 5.3 — Validation
- **Files**: `packages/shared/src/validation.ts`.
- **Details**: the rules in `design.md` §4.3, shared by the add and edit forms.
- **Tests**: each rule, each message, boundary values.

### Task 5.4 — Transaction form
- **Files**: `apps/web/src/features/transactions/TransactionForm.tsx`,
  `apps/web/src/features/transactions/TransactionDialog.tsx`.
- **Details**: four fields, live read-only calculated price/share, dialog on desktop and
  full-screen sheet on mobile, `inputMode="decimal"`, submit under 30 seconds of interaction.
- **Tests**: live price/share updates · invalid input blocks submit · create calls the mutation ·
  edit pre-fills and updates.

### Task 5.5 — Delete confirmation
- **Files**: `apps/web/src/features/transactions/DeleteTransactionDialog.tsx`.
- **Details**: exactly the confirmation in `design.md` §8, including "This will recalculate the
  portfolio."
- **Tests**: Cancel does nothing · Delete calls the mutation and invalidates the portfolio.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: purchases can be added, edited and deleted, and totals change accordingly.
**Commit**: `feat: add transaction management`.

---

## PHASE 6 — Dashboard

**Objective**: the primary screen, answering invested / worth / up-or-down at a glance.

**Outcome (verified 2026-08-20)**: 210 tests pass. Dashboard and stock detail both render
correctly with a fresh price, a stale price, no price at all, and a failed price query.
Staleness is decided at read time from the capture age, so a stopped refresh job cannot make an
old price look current.

### Task 6.1 — Portfolio query layer
- **Files**: `apps/web/src/features/portfolio/use-portfolio.ts`.
- **Details**: combine transactions + latest prices, map to calculation inputs, call
  `computePortfolio`. No math in components.
- **Tests**: composes inputs correctly; tolerates missing prices.

### Task 6.2 — KPI cards
- **Files**: `apps/web/src/features/portfolio/KpiCards.tsx`,
  `apps/web/src/components/Money.tsx`, `apps/web/src/components/SignedValue.tsx`.
- **Details**: Portfolio Value · Total Invested · Profit/Loss · Return % · DCA/month; explicit
  `+`/`−` signs; colour never the sole cue; `—` when a value is unavailable.
- **Tests**: profit renders `+`, loss renders `−`, zero renders without a sign artefact,
  unavailable renders `—`.

### Task 6.3 — Positions & allocation list
- **Files**: `apps/web/src/features/portfolio/PositionList.tsx`.
- **Details**: sorted positions with allocation %, profit/loss and return %; proportional bar;
  row links to stock detail.
- **Tests**: ordering, allocation percentages, unpriced position rendering.

### Task 6.4 — Recent transactions & market status strip
- **Files**: `apps/web/src/features/portfolio/RecentTransactions.tsx`,
  `apps/web/src/features/market-data/MarketStatusStrip.tsx`.
- **Details**: five most recent purchases; market status, provider name, last-updated, stale
  badge, explicit mock labelling.
- **Tests**: shows five at most; stale badge appears for an old price; mock provider labelled.

### Task 6.5 — Page states
- **Files**: `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/components/states/*`.
- **Details**: loading skeletons · empty state ("No investments yet. Add your first stock
  purchase." + `[ Add Purchase ]`) · error with retry · market-data error that does not break
  the page.
- **Tests**: one test per state.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: a dashboard that is correct with real data and honest with missing data.
**Commit**: `feat: add dashboard`.

---

## PHASE 7 — Market Data

**Objective**: a provider abstraction with a documented mock default, a price cache, staleness
and market status. **This phase must not block any other phase.**

**Outcome (verified 2026-08-20)**: 219 tests pass. Task 7.3 was completed and recorded in
[`../specs/market-data-providers.md`](../specs/market-data-providers.md): **no free provider of
Thai SET quotes could be verified** against the criteria, so `MockMarketDataProvider` is the
documented V1 default and every mock price is labelled as mock in the UI. **Task 7.4 was
therefore not implemented** — it is explicitly conditional on a verified provider. The
`market-data` Edge Function is in place as the only writer of `market_prices`, including the
provider-failure path that re-publishes the last successful price as stale.
**Still unverified**: the Edge Function has not been deployed or executed (needs a Supabase
project — Phase 12).

### Task 7.1 — Provider interface & registry
- **Files**: `packages/shared/src/market-data.ts`,
  `apps/web/src/features/market-data/provider.ts`.
- **Details**: `MarketDataProvider`, `Quote`, `MarketStatus`; a factory resolving the configured
  provider. No consumer imports a concrete provider.
- **Tests**: the factory returns the configured provider and falls back safely.

### Task 7.2 — Mock provider
- **Files**: `apps/web/src/features/market-data/mock-provider.ts`.
- **Details**: deterministic, obviously synthetic values; `id = 'mock'`; surfaced as mock in the
  UI. **Never presented as a real price.**
- **Tests**: deterministic output; `getQuotes` handles unknown symbols; status is `unknown`.

### Task 7.3 — Free provider research (documentation task)
- **Files**: `docs/specs/market-data-providers.md`.
- **Details**: evaluate candidate free providers against Thai SET symbol support, availability,
  free-tier limits, API terms, personal-use compatibility and API-key requirement. Record the
  evidence and the decision. **Nothing is assumed free. No unauthorized scraping.**
- **Verification**: a written decision with sources. If none qualifies, the mock provider stays
  the documented default.

### Task 7.4 — Production adapter (conditional on 7.3)
- **Files**: `supabase/functions/market-data/index.ts`,
  `apps/web/src/features/market-data/<provider>-provider.ts`.
- **Details**: implemented **only if** a provider is verified in 7.3. The Edge Function holds
  the API key, fetches quotes for held symbols and writes `market_prices`.
- **Tests**: adapter maps the provider response to `Quote`; errors surface as `null` rather than
  throwing into the UI.

### Task 7.5 — Cache, staleness and status
- **Files**: `apps/web/src/features/market-data/use-latest-prices.ts`.
- **Details**: read `latest_market_prices`; treat a price older than the staleness threshold as
  stale; expose price, provider, `capturedAt` and status; on provider failure keep serving the
  cached price marked stale.
- **Tests**: fresh price → `fresh` · old price → `stale` · missing price → `null` and the
  dashboard still renders.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: honest prices — real when verified, clearly mock otherwise, never fake.
**Commits**: `feat: add market data provider` · `docs: record market data provider evaluation`.

---

## PHASE 8 — History

**Objective**: the full transaction log with search, filters and inline edit/delete.

**Outcome (verified 2026-08-20)**: 231 tests pass. The table's columns are asserted against the
design, both the desktop table and the mobile cards render, search covers symbol and Thai name,
stock and date filters are asserted to reach the query as `eq`/`gte` filters, and
"no transactions" is distinguished from "no match for these filters".

### Task 8.1 — History query with filters
- **Files**: `apps/web/src/features/transactions/use-transaction-history.ts`.
- **Details**: server-side filtering by stock and date range, client-side text search over
  symbol and Thai name; sorted by date descending.
- **Tests**: each filter alone and combined; empty result distinguished from no data at all.

### Task 8.2 — Desktop table
- **Files**: `apps/web/src/features/transactions/TransactionTable.tsx`.
- **Details**: Date · Stock · Invested Amount · Shares · Price/Share · Actions (Edit, Delete).
- **Tests**: columns render; price/share derived, not stored; actions wired.

### Task 8.3 — Mobile cards
- **Files**: `apps/web/src/features/transactions/TransactionCard.tsx`.
- **Details**: a purpose-built card layout, not a shrunken table; touch-sized actions.
- **Tests**: renders at a mobile viewport with the same data.

### Task 8.4 — Filter controls & page states
- **Files**: `apps/web/src/pages/HistoryPage.tsx`,
  `apps/web/src/features/transactions/HistoryFilters.tsx`.
- **Details**: search box, stock dropdown (owned stocks + "All stocks"), date from/to,
  "Clear filters"; loading / empty / no-results / error states.
- **Tests**: one test per state; clear-filters restores the full list.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: any past purchase can be found and corrected quickly.
**Commit**: `feat: add transaction history`.

---

## PHASE 9 — Export

**Objective**: CSV and XLSX export across all four scopes, restricted to the user's own data.

**Outcome (verified 2026-08-20)**: 258 tests pass. **Library change**: the design named the
`xlsx` (SheetJS) package; its npm build is abandoned at 0.18.5 with two unfixed high-severity
advisories (prototype pollution, ReDoS), so XLSX is produced with **`write-excel-file`** (MIT,
maintained, browser-first, write-only). `design.md` §10 records the change.
**Still unverified**: opening a generated .xlsx in Excel — the sheet structure and every value
are asserted in tests, but no file has been opened in a spreadsheet application.

### Task 9.1 — Export selection & filtering
- **Files**: `apps/web/src/features/export/export-filters.ts`.
- **Details**: stock (one or all) × period (all time / monthly / yearly) → a transaction set,
  reusing the history query layer. Filenames per `design.md` §10.
- **Tests**: individual stock · monthly · yearly · all; boundary dates (first/last day of a
  month and a year); empty selection.

### Task 9.2 — CSV export
- **Files**: `apps/web/src/features/export/csv.ts`.
- **Details**: columns `Date, Stock, Invested Amount, Shares, Price / Share`; UTF-8 **with BOM**;
  raw numeric values; correct escaping.
- **Tests**: header row · a value row · Thai text survives · BOM present.

### Task 9.3 — XLSX export
- **Files**: `apps/web/src/features/export/xlsx.ts`.
- **Details**: open-source `xlsx`; sheet 1 *Transactions*, sheet 2 *Summary* (total invested,
  total shares, average cost, transaction count) computed by `packages/calculation`.
- **Tests**: two sheets exist with the expected names · transaction rows correct · summary
  values match the calculation package.

### Task 9.4 — Export page
- **Files**: `apps/web/src/pages/ExportPage.tsx`,
  `apps/web/src/features/export/ExportForm.tsx`.
- **Details**: the form in `design.md` §10; Month shown only for the monthly period; a pending
  state during generation; "No transactions match this selection" instead of an empty file.
- **Tests**: form logic, format switching, the empty-result message, download triggered.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅.
**Expected result**: the owner's data is portable in both formats.
**Commits**: `feat: add csv export` · `feat: add xlsx export`.

---

## PHASE 10 — Responsive Polish

**Objective**: a genuinely good mobile-first experience and accessible interactions. Desktop
tables are never merely shrunk.

**Outcome (verified 2026-08-20)**: 264 tests pass. Initial bundle reduced from 629 kB to 532 kB
(gzip 185 kB to 159 kB) by lazy-loading the signed-in pages and the XLSX writer.
**Still unverified**: manual inspection at 375px and 1440px in a real browser — the responsive
switch is asserted structurally (both table and cards render, both navigations exist), not
visually.

### Task 10.1 — Navigation
- **Files**: `apps/web/src/layouts/{AppShell,Sidebar,MobileNav,TopHeader}.tsx`.
- **Details**: desktop sidebar; mobile top header + fixed bottom nav (Dashboard · History ·
  Export) + a floating Add Purchase action; active-route indication.
- **Tests**: correct navigation renders per viewport; the active route is marked.

### Task 10.2 — Responsive tables, cards and forms
- **Files**: history, stock detail, dashboard components.
- **Details**: table ↔ card switching at `md`; single-column stacked forms; dialogs become
  full-screen sheets on mobile; 44px minimum touch targets.
- **Tests**: viewport-driven rendering tests.

### Task 10.3 — Accessibility & UX polish
- **Files**: shared components.
- **Details**: semantic landmarks, labelled controls, visible focus rings, WCAG AA contrast,
  focus-trapped dialogs closing on `Escape`, profit/loss conveyed by sign and text, tabular
  numerals, consistent spacing.
- **Tests**: label associations, dialog focus behaviour, `Escape` handling.

**Phase verification**: typecheck ✅ · lint ✅ · test ✅ · build ✅ · manual pass at 375px and
1440px.
**Expected result**: the app is comfortable on a phone, not a shrunken desktop.
**Commit**: `feat: polish responsive layout and accessibility`.

---

## PHASE 11 — Quality

**Objective**: close test gaps, review security, and make every gate green.

**Outcome (verified 2026-08-20)**: 273 tests pass across 30 files. Coverage: statements 92.53%,
branches 89.26%, functions 92.75%, lines 93.84%; `packages/calculation` remains at 100% of
statements, lines and functions. `npm audit` reports 0 vulnerabilities with and without dev
dependencies. The security review is recorded in
[`../specs/security-review.md`](../specs/security-review.md): RLS covers all four tables per
command, cross-user access is blocked by test, no `user_id` is ever client-supplied, and the
built bundle contains no secret-shaped strings.

### Task 11.1 — Coverage review
- **Files**: test files across all workspaces.
- **Details**: verify every case listed in `design.md` §13 exists; fill the gaps, especially the
  calculation edge cases and every page's loading/empty/error state.
- **Verification**: coverage report; `packages/calculation` public API at 100%.

### Task 11.2 — RLS and security review
- **Files**: `supabase/migrations/*`, security test suite.
- **Details**: confirm per-command policies; run the cross-user access test; grep the built
  bundle for any secret-shaped string; confirm no `VITE_*` variable carries a server secret;
  confirm `.env` is not tracked by git.
- **Verification**: cross-user test passes (access denied); the bundle contains no secrets.

### Task 11.3 — Full gate
- **Details**: run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; fix every
  failure. Never disable a rule silently.
- **Verification**: real command output pasted into the phase report.

**Expected result**: a trustworthy, verified codebase.
**Commits**: `test: close coverage gaps` · `chore: security review fixes`.

---

## PHASE 12 — Deployment

**Objective**: DCAfolio running in production on free tiers, verified.

**Status (2026-08-20): documented, NOT executed.** Creating a GitHub remote, a Supabase project
and a Cloudflare Pages site requires accounts and credentials the agent does not have, so every
step is written up for the owner to run:
[`deployment-runbook.md`](deployment-runbook.md). It covers GitHub, the Supabase project,
`db push` (which includes the stock master), account creation (there is no sign-up screen), the Edge Function and its
secrets, the Cloudflare Pages build settings, the SPA fallback, the auth redirect URLs, a
17-point production verification list, the free-tier limits and rollback.

The repository-side work of this phase **is** done: `apps/web/public/_redirects` ships the SPA
fallback (verified present in `dist/` after a build), and `README.md` is complete.

**Unverified until the owner runs it**: deployment URL, live sign-in, password-reset email
delivery, Edge Function execution, and end-to-end cross-user isolation through GoTrue and
PostgREST.

### Task 12.1 — GitHub
- **Details**: push `main` to a GitHub repository; confirm `.env` and `node_modules` are absent
  from history.
- **Verification**: the remote tree matches the local tree minus ignored files.

### Task 12.2 — Supabase production
- **Details**: create the project, `supabase db push` (migrations include the stock master), configure the site URL and
  the password-reset redirect, deploy the `market-data` Edge Function (if Phase 7.4 shipped),
  set secrets with `supabase secrets set`.
- **Verification**: schema and RLS present in production; a test sign-in succeeds.

### Task 12.3 — Cloudflare Pages
- **Details**: connect the repository; build command `npm run build`; output directory
  `apps/web/dist`; Node 22; SPA fallback `/* → /index.html` (200); set `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY`.
- **Verification**: the deployment succeeds and deep links resolve.

### Task 12.4 — Production verification
- **Details**: login · add a purchase · dashboard figures · edit · delete · history filters · CSV
  export · XLSX export · market-status strip · mobile layout · a second account cannot see the
  first account's data.
- **Verification**: each item confirmed against the live site; results recorded.

### Task 12.5 — README
- **Files**: `README.md`.
- **Details**: overview · features · architecture · tech stack · local setup · Supabase setup ·
  environment variables · migrations · RLS · market data · testing · build · export · deployment
  · free-tier limitations · future roadmap.
- **Verification**: a clean checkout can be brought up by following the README alone.

**Expected result**: a live, free-tier DCAfolio verified end to end.
**Commits**: `chore: configure cloudflare pages deployment` · `docs: add project readme`.

---

## Final Report Requirements

At the end of every phase, report: what was implemented · files created · files modified · tests
run · test results · typecheck result · lint result · build result · git commit · known
limitations · next phase.

At final completion, additionally report: deployment URL · Supabase status · market-data provider
in use · free-tier limitations · remaining risks · recommended V2 features.

---

## PHASE 13 — UI Redesign and Localization

**Objective**: one premium fintech design language across every screen, and a complete
Thai/English UI language switcher — with no change to authentication, data access, calculation,
export or the schema.

### Task 13.1 — Locale-free packages
- **Files**: `packages/shared/src/validation.ts`, `packages/shared/src/format.ts`,
  `packages/shared/src/constants.ts`, `apps/web/src/lib/errors.ts`,
  `apps/web/src/features/auth/auth-errors.ts`.
- **Details**: validation and the two Supabase error mappers return message codes instead of
  English sentences; `formatRelativeTime` becomes `relativeTimeParts`, returning a unit and a
  count so the client supplies the wording; `APP_SUBTITLE` moves into the dictionaries.
- **Tests**: the existing shared and mapper suites, rewritten to assert codes.
- **Verification**: `packages/*` contain no user-facing sentence.

### Task 13.2 — Language system
- **Files**: `apps/web/src/i18n/{en,th,language-context,translate,use-language,use-relative-time}.ts`,
  `apps/web/src/i18n/LanguageProvider.tsx`, `apps/web/src/components/LanguageSelector.tsx`,
  `apps/web/src/main.tsx`.
- **Details**: `TranslationKey` derives from the English dictionary and Thai is typed against it.
  The provider holds the choice in memory only and resets it whenever the authentication status
  changes. One selector serves both the login card and the navbar, showing the active language.
- **Tests**: `apps/web/src/i18n/__tests__/i18n.test.tsx`.
- **Verification**: login opens in Thai; English survives navigation and reaches open modals;
  refresh and sign-out return to Thai.

### Task 13.3 — Design system and localized screens
- **Files**: `apps/web/src/index.css` (tokens), every component, layout and page.
- **Details**: dark sidebar and navbar, light content, white cards, green accent; login on the
  same dark brand surface with a white elevated card and no forgot-password link, social sign-in
  or marketing copy; Thai-capable font fallbacks after Inter.
- **Tests**: the existing component and page suites, now looking phrases up rather than repeating
  English literals.
- **Verification**: typecheck, lint, 285 tests, production build; no horizontal scroll at 375px.

**Scope note**: removing the forgot-password link was specified. `/forgot-password` remains a
working public route reachable from a reset email, so the V1 capability in §3.1 and the
definition of done are intact; only the signed-out entry point is gone.

**Expected result**: the same functionality, a coherent premium UI, and every visible label
available in Thai and English.
**Commits**: `refactor: return message codes instead of English sentences` ·
`feat: add Thai and English UI localization` ·
`feat: restyle DCAfolio as a dark-navigation fintech UI` ·
`test: cover the language default, switching and both dictionaries`.

---

## PHASE 14 — Mockup Alignment

**Objective**: match the supplied login and dashboard mockups without inventing data.

### Task 14.1 — Brand surface and shell
- **Files**: `apps/web/src/index.css`, `components/{AuthBackdrop,Brand,icons,TextField,Alert,Button,Panel}.tsx`,
  `components/LanguageSelector.tsx`, `lib/use-dismiss.ts`, `layouts/AppShell.tsx`, the four
  signed-out pages.
- **Details**: near-black brand surface with soft scenery behind a dark glass card; ringed brand
  mark and two-tone wordmark; icon-prefixed fields with screen-reader-only labels; line icons on
  every nav item; a collapsible sidebar; an account menu carrying the address and Logout.
- **Tests**: `layouts/__tests__/AppShell.test.tsx` gains sidebar-collapse and account-menu cases.
- **Verification**: typecheck, lint, tests, build; login checked in the browser at 1280px and
  375px with no horizontal scroll and no console errors.

### Task 14.2 — Dashboard panels
- **Files**: `features/portfolio/{DonutChart,InvestedChart,SummaryCard,PositionList,RecentTransactions,KpiCards}.tsx`,
  `features/portfolio/{invested-series,donut-colors}.ts`, `pages/DashboardPage.tsx`.
- **Details**: allocation ring with a linked legend and a totals row; cumulative-invested area
  chart; recent purchases as a table with the symbol as a badge; a counts-only summary. Both
  charts are hand-drawn SVG — no charting dependency.
- **Tests**: `features/portfolio/__tests__/invested-series.test.ts` covers ordering, same-day
  merging, the empty case and decimal accumulation.
- **Verification**: typecheck, lint, 292 tests, build.

**Scope note — three things in the mockup are deliberately absent**, because the data behind them
does not exist and rendering them would break the honesty rules in `design.md` §12:

| Not built | Reason |
| --- | --- |
| Notification bell | Notifications are out of V1 scope. A bell that never rings is a lie. |
| Cash Balance | DCAfolio records purchases, not a cash account. |
| Date-range picker and "vs all time" deltas | A portfolio position is all-time by definition; a date-filtered portfolio value would mislead. History already filters by date, where it means something. |

The "Plan your future / Learn more" promo card is also absent: it has no destination.

**Expected result**: the mockup's visual language across every screen, with no invented figure.
**Commits**: `feat: rework the shell and signed-out screens to the new mockups` ·
`feat: rebuild the dashboard around allocation and invested-over-time`.

---

## PHASE 15 — Searchable Pickers and the Stock Master

**Objective**: make choosing a stock workable as the master grows, stop offering export filters
that cannot match anything, and let the owner add a stock without handing the browser write
access to shared data.

### Task 15.1 — Searchable stock pickers
- **Files**: `components/ComboBox.tsx`, `features/transactions/TransactionForm.tsx`,
  `features/export/ExportForm.tsx`, `test/combobox.ts`, `vitest.setup.ts`.
- **Details**: ARIA combobox — an input owning a listbox, arrow keys, Enter, Escape,
  `aria-activedescendant` — filtering on both the symbol and the Thai company name. No
  dependency added. The highlight index is clamped where it is read rather than corrected in an
  effect, avoiding a re-render per keystroke.
- **Tests**: `components/__tests__/ComboBox.test.tsx` — filtering by symbol and by Thai name, the
  no-match state, mouse and keyboard selection, Escape and outside-click restoring the previous
  value, and the error wiring.
- **Verification**: typecheck, lint, tests, build.

### Task 15.2 — Export lists holdings, not the master
- **Files**: `features/transactions/owned-stocks.ts`, `pages/ExportPage.tsx`,
  `pages/HistoryPage.tsx`.
- **Details**: the export filter listed every stock in the master; picking one never bought could
  only produce an empty file. It now lists holdings, as History already did, from a single shared
  helper.
- **Tests**: `ExportForm.test.tsx` covers the narrowed, searchable list.

### Task 15.3 — Stock master, added through an Edge Function
- **Files**: `supabase/functions/stock-admin/index.ts`,
  `packages/shared/src/stock-validation.ts`, `features/stocks/{create-stock.ts,AddStockForm.tsx}`,
  `pages/StockMasterPage.tsx`, `App.tsx`, `layouts/AppShell.tsx`.
- **Details**: `stocks` stays unwritable by clients (§12 unchanged). The page calls an Edge
  Function that verifies the caller with the anon key and their own token, validates the payload,
  then inserts with the service-role key. Responses carry translation keys, never raw Postgres
  errors. Deleting and renaming are deliberately not offered — both would rewrite history for any
  transaction referencing the row.
- **Tests**: `packages/shared/src/__tests__/stock-validation.test.ts` and
  `features/stocks/__tests__/AddStockForm.test.tsx` (client-side rejection without a call,
  normalisation, duplicate symbol, expired session, unrecognised failure).
- **Verification**: typecheck, lint, 319 tests, build.

**Scope note**: an in-app editor for the stock master was outside V1 and conflicted with the
locked rule that `stocks` is writable only server-side. It was raised, three options were put to
the owner — migration only, relax RLS, or an Edge Function — and the Edge Function was chosen,
which adds the capability without weakening the rule.

**Expected result**: choosing a stock scales past a handful of symbols, export offers only what
can actually be exported, and the master can grow from the app.
**Commits**: `feat: make stock pickers searchable, and export list only holdings` ·
`feat: add stocks to the master through a privileged edge function`.

---

## PHASE 16 — Real Prices and the Sync Button

**Objective**: replace synthetic prices with real Thai SET quotes, and give the dashboard a
button that fetches them on demand.

### Task 16.1 — Re-open the provider decision

- **Trigger**: the owner asked how a Sync button could work, "free provider preferred", and later
  proposed [`UncleEngineer/ThaiStock`](https://github.com/UncleEngineer/ThaiStock) as a source.
- **Findings**: that library scrapes `classic.settrade.com`, whose host now returns NXDOMAIN
  (`dns.google can't find classic.settrade.com.: Non-existent domain`); its last code commit was
  2022-06-21; it is Python where the Edge Function is Deno; and scraping settrade fails the same
  criterion that had already excluded Yahoo. Rejected on all four counts.
- **Outcome**: the real obstacle was never the button — it was that Phase 7 found no free
  provider whose terms permit this use. The owner was given the choice explicitly and **accepted
  the risk of Yahoo's undocumented endpoints in writing**. Recorded in `context.md` §8.1 and
  `docs/specs/market-data-providers.md`, which was rewritten from "no provider qualifies" to a
  documented accepted risk with a one-secret rollback.

### Task 16.2 — The Yahoo provider

- **Files**: `supabase/functions/_shared/yahoo.ts` (new), `supabase/functions/market-data/index.ts`,
  `packages/shared/src/market-data.ts`, `supabase/tsconfig.json`.
- **Details**: parsing is pure and lives in `_shared/`, because the Edge Function itself cannot be
  run by Vitest and the parts that can get a number wrong must be testable. One request per symbol
  (`/v7/finance/quote` answers 401 without a session crumb), concurrency 4, a browser
  `User-Agent` (without one the endpoint answers 429 on the first call), a 10-second timeout, and
  a `null` on anything unexpected — which routes into the existing stale-cache path rather than
  into a guess.
- **Measured before implementing, not assumed**: `PTT.BK`, `CPALL.BK` and `AOT.BK` return 200 with
  `"exchangeName":"SET"` and `"currency":"THB"`; an unknown symbol returns 404; the batch endpoint
  returns 401; a request without a `User-Agent` returns 429.
- **Correctness decisions**: a non-`THB` payload is rejected outright, because a Thai ticker can
  collide with a listing elsewhere and recording dollars as baht would corrupt every profit figure
  downstream. Prices are stored to two decimals, which repairs Yahoo's float32 artefacts
  (`1.2999999523162842` → `1.30`) rather than losing precision — the SET's smallest tick is ฿0.01.
  `captured_at` stays "when DCAfolio captured it": `latest_market_prices` orders by that column, so
  writing the exchange's own trade time would sort a freshly fetched closing price behind an older
  row. How current the price is travels on `is_stale`, set from Yahoo's reported trading window so
  that a public holiday is not mistaken for a trading day.
- **Tests**: `supabase/tests/yahoo.test.ts` — 35 cases over symbol normalisation, URL building,
  price formatting, every rejection path, market-state derivation and the cooldown.

### Task 16.3 — Sync button and cooldown

- **Files**: `apps/web/src/lib/edge-function.ts` (new), `features/market-data/use-sync-prices.ts`
  (new), `MarketStatusStrip.tsx`, `pages/DashboardPage.tsx`, `use-market-status.ts`,
  `lib/query-client.ts`, `features/stocks/create-stock.ts`, `AddStockForm.tsx`, `i18n/en.ts`,
  `i18n/th.ts`.
- **Details**: the cooldown (15 minutes) is enforced **inside the Edge Function**, not by
  disabling the button — a page-reload loop presses nothing and would otherwise reach the provider
  on every load. A refused call returns `{ skipped: true, retryInMinutes }`. `syncMessage()` is a
  pure function so that "how many of these prices are real" can be tested against every
  combination the server can return; a refresh that fetched nothing must not read like one that
  worked. Error mapping was extracted from `create-stock.ts` into `invokeEdgeFunction`, since both
  functions now need the same "read the reason off `error.context`" handling.
- **Market status**: `useMarketStatus` is disabled when the configured provider is server-side, so
  the browser never falls back to the mock and presents its answer as Yahoo's. The state arrives
  with the sync response instead and stays `unknown` until somebody syncs — which is the honest
  answer, since the browser has no other way to know.
- **Tests**: `use-sync-prices.test.ts` (6 outcome cases), `MarketStatusStrip.test.tsx` (7,
  including that a second press is blocked while one refresh is running), `provider.test.ts`
  (`isClientResolvable`).

- **Verification**: typecheck ✅ · lint ✅ · 369 tests across 38 files ✅ · build ✅.
- **Not verified**: the deployed function has not been run against the live project — deploying it
  and setting `MARKET_DATA_PROVIDER=yahoo` is the owner's step (runbook Step 5). Everything above
  is verified locally only.

**Expected result**: pressing **Sync prices** on the dashboard fetches real SET prices for the
stocks actually held, and profit/loss stops being synthetic — with the provider named, the age
shown, cached prices labelled, and a cooldown between the button and a third party who never
agreed to serve it.

---

## PHASE 17 — Dashboard Clarity, Skeletons and a Read-Only Register

**Objective**: make the dashboard say what it means without a second look, and settle what the
stock register is for.

### Task 17.1 — One card instead of two, and honest chart states

- **Files**: `features/portfolio/PortfolioSummaryCard.tsx` (replaces `KpiCards.tsx` and
  `CostVsValueCard.tsx`), `InvestedPanel.tsx`, `InvestedChart.tsx`, `cost-vs-value.ts`,
  `components/SignedValue.tsx`, `DashboardPage.tsx`.
- **Details**: the KPI row and the cost-versus-value panel printed the same four numbers twice
  under two sets of names, so the screen looked like it held eight facts. Merged. The DCA-per-month
  card went with it: it described the habit, next to four figures that are all current state.
  `computePortfolio` still returns `dcaPerMonth` for a dedicated DCA view.
- **The chart no longer invents a trend.** One purchase date used to be drawn as a flat line
  stretched across the panel between two copies of the same date. There is no historical price
  data to draw from and none is fabricated: one point states the figure and says a trend needs
  more than one date; zero points say so plainly.
- **Signed values gain an arrow**, a third cue after the sign and the spoken label. Zero gets no
  arrow rather than an em dash, because `—` already means "no value at all" here.
- **Tests**: `PortfolioSummaryCard.test.tsx` (each figure appears exactly once),
  `InvestedPanel.test.tsx` (0 / 1 / 2+ points).

### Task 17.2 — Market data and sync states

- **Files**: `features/market-data/market-status.ts` (new), `MarketStatusStrip.tsx`,
  `use-sync-prices.ts`, `use-auto-sync.ts` (new), `packages/shared/src/format.ts`
  (`formatDateTime`).
- **Details**: the panel now carries two facts that are deliberately not merged — how current the
  stored prices are, and what the last refresh did. A refresh that fetched nothing leaves the
  prices exactly as stale as they were. Stale prices carry an absolute timestamp, because "out of
  date" is only actionable if the reader can see how out of date. `syncStateFrom` counts live
  prices separately from re-published cache entries: "5/5 updated" for three live and two cached
  is the specific claim it exists to prevent.
- **Auto-sync** runs once after signing in, not on every visit. The marker in `localStorage`
  records the *attempt*, so a provider outage plus a reload loop cannot hammer the provider
  unattended.
- **Tests**: `market-status.test.ts` (11 cases), `use-auto-sync.test.ts` (6),
  `MarketStatusStrip.test.tsx` (12).

### Task 17.3 — A navigable allocation ring

- **Files**: `DonutChart.tsx`, `donut-geometry.ts` (new), `PositionList.tsx`.
- **Details**: slices were full circles with a dash pattern sized to each share. That draws
  correctly and **hit-tests as the whole path**, so a click anywhere landed on whichever drew
  last — clicking the biggest holding opened the smallest. Each slice is now a real arc.
- Pressing a slice reports that holding's exact share in the centre rather than navigating away;
  the centre then carries the link. Navigating on the first press meant the one thing a reader
  presses a chart to find out was the one thing the press did not tell them.
- **Tests**: `donut-geometry.test.ts` (7), `PositionList.test.tsx` (11).

### Task 17.4 — Skeletons and motion

- **Files**: `components/Skeleton.tsx` (new), `DashboardSkeleton.tsx`, `HistorySkeleton.tsx`,
  `StockDetailSkeleton.tsx`, `StockMasterSkeleton.tsx`, `index.css`. `LoadingState` deleted.
- **Details**: each skeleton is laid out like the page it stands in for, so nothing jumps when the
  data lands. None shows a figure, not even a zero — a placeholder shaped like a number reads as
  data that has arrived. Content then settles with a short staggered rise; the comparison bar
  fills from the left; the ring draws its slices on. Every animation only reveals content that is
  already rendered, so `prefers-reduced-motion` turns all of them off and gives the finished state
  immediately.
- **Tests**: `skeletons.test.tsx` runs the same three rules over all three page skeletons.

### Task 17.5 — The register is read-only, and paged

- **Files**: `StockMasterPage.tsx`, `features/stocks/paging.ts` (new); deleted
  `AddStockForm.tsx`, `create-stock.ts`, `supabase/functions/stock-admin/`,
  `packages/shared/src/stock-validation.ts`; added `0007_drop_stock_admin_grants.sql`.
- **Details**: adding a symbol from the browser was built in Phase 15 as an alternative to writing
  a migration. The owner decided against keeping it, so the form, the Edge Function, the shared
  validation that mirrored it and the phrases only it used are all gone, and the INSERT privilege
  it needed is revoked — a standing write path that nothing uses is a write path nobody is
  watching. A symbol arrives by migration.
- The list pages twenty at a time. `paginate` clamps the requested page rather than trusting it: a
  search that shortens the list while the reader is on page two would otherwise show an empty page
  with no way back, which reads as "no results" for a search that has plenty.
- **Tests**: `paging.test.ts` (7), `StockMasterPage.test.tsx` (9), and `service-role.test.ts` now
  asserts the register cannot be written by `service_role`.

- **Verification**: typecheck ✅ · lint ✅ · full suite ✅ · build ✅. Applied to the live project:
  `db push` of `0007`, `functions delete stock-admin`.

**Expected result**: a dashboard that answers what was invested, what it is worth and whether that
is up or down without repeating itself, states plainly how old its prices are, and never draws a
line it cannot support with data.

---

# V2 — Multi-asset pricing and dividends

Approved by the owner 2026-12-10. Scope: `CLAUDE.md` §3.4 · `context.md` §3.1 · design:
`design.md` §16. Decisions taken that day: Thai stocks from Yahoo; mutual funds from the SEC
Open API, valued at NAV; gold from Hua Seng Heng, held in baht-weight and valued at the Gold
Traders Association buying price (accepted risk, `context.md` §8.2); dividends on their own
menu; US stocks, ETFs, crypto, exchange rates, sells and fees deferred.

## PHASE 18 — Scope Documents & Correctness Fixes

**Objective**: put the V2 scope in writing before any V2 code, and fix the two V1 defects that
V2 would otherwise make visible on the first day.

### Task 18.1 — Scope documents
- **Files**: `CLAUDE.md`, `context.md`, `docs/specs/design.md`,
  `docs/specs/market-data-providers.md`, this file.
- **Details**: V2 scope and its out-of-scope list; the Hua Seng Heng accepted risk with the
  terms-of-use wording that makes it a risk; date-based staleness; the V2 design (§16).

### Task 18.2 — Profit/loss with an unpriced holding
- **Defect**: `computePortfolio` subtracted the cost of *every* position from the value of the
  *priced* positions only. With CPALL priced at ฿81,562.50 and PTT unpriced, the portfolio
  reported a ฿16,937.50 loss that did not exist. Each new fund or gold holding starts unpriced,
  so V2 would show this on day one.
- **Fix**: `Portfolio.pricedInvested`; profit/loss and return % compare value with it. The
  dashboard's value-versus-cost bar uses it too.
- **Tests (written failing first)**: partial pricing reports profit on the priced positions only;
  return % uses the priced cost; nothing priced still gives `null`.

### Task 18.3 — Staleness by date, not by minutes
- **Defect**: any price older than 30 minutes was shown as stale, and the Edge Function flagged
  every quote fetched while the SET was closed as stale. A closing price read in the evening —
  exactly the once-a-day price V2 wants — was therefore always labelled out of date.
- **Fix**: `isPriceDateCurrent` / `bangkokDate` in `packages/shared` (pure); the web app judges a
  price by its Bangkok date against `PRICE_MAX_LAG_BUSINESS_DAYS`; the Edge Function sets
  `is_stale` only on a re-published cache entry. `MARKET_PRICE_STALE_AFTER_MINUTES` and
  `staleFromMarketState` are removed.
- **Tests (written failing first)**: weekday and weekend lags, Bangkok date across UTC midnight,
  invalid dates, read-time status.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 474 tests across 49 files ✅ ·
build ✅. Commits: `docs: approve the V2 scope…`, `fix: measure portfolio profit only against
the cost of what was valued`, `fix: judge price staleness by date…`.
**Not verified**: the `market-data` function change runs only once the owner redeploys it
(`supabase functions deploy market-data`); until then the live function still flags
after-hours quotes as stale, and the app shows them as stale accordingly.

## PHASE 19 — Price Foundation

### Task 19.1 — Migration `0008_price_history.sql`
- `price_date` and `currency` (THB only) on `market_prices`; `UNIQUE (stock_id, price_date,
  provider)`; view ordered by `price_date` then `captured_at`, exposing both new columns;
  `UPDATE` granted to `service_role` for the same-day upsert; `price_sync_logs` with RLS
  (select for `authenticated`, write for `service_role` only).
- **Carrying existing rows forward**: dated by their Bangkok capture date. Rows a failed sync
  had re-published (stale, same price as the row before) are deleted, because dated by when
  they were copied they would claim a later day's price. Then the last capture per day is
  kept. Remaining rows get `is_stale = false`.
- **Tests**: `supabase/tests/price-history.test.ts` — the carry-forward against seeded rows
  (applied to a database stopped just before `0008`), uniqueness, same-day upsert, another
  source on the same day, THB only, default date, view ordering, sync-log read/write rights and
  constraints. `schema.test.ts` updated for the new table and indexes.

### Task 19.2 — The `market-data` function
- Yahoo quotes carry `priceDate` from `regularMarketTime` in Bangkok; a quote without a trade
  time is refused. Pure rules in `_shared/prices.ts`: `bangkokDate`, `priceIsPlausible`
  (rejects a move over 50% against the previous price), `syncStatus`, `describeFailures`.
- No quote, or an implausible one, writes nothing; every run is logged; the cooldown counts
  from the last logged run, since a failed run no longer leaves a price row to count from.
- **Tests**: `supabase/tests/prices.test.ts`, `yahoo.test.ts` (dating, undated refusal).

### Task 19.3 — The web app
- `MarketPrice.priceDate`, `PriceInput.priceDate`, `Position.priceDate`; staleness from
  `price_date`; the stock page states the day a price describes.
- **Tests**: `use-latest-prices.test.ts` (judged by price date, not fetch time),
  `StockDetailPage.test.tsx` (date shown).

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 506 tests across 51 files ✅ ·
build ✅.
**Not verified, and order matters**: apply `0008` and redeploy `market-data` **together**
(`supabase db push`, then `supabase functions deploy market-data`). The app selects
`price_date`, so it needs the migration; the old function inserts without an upsert, so a second
sync on the same day would fail against the new unique key until the function is redeployed.

## PHASE 20 — Assets & Adapters

### Task 20.1 — Asset register (`0009_asset_classes.sql`)
- `asset_class`, `unit`, `currency` (THB), `provider_symbol` on `stocks`; `market` widened to
  `SET` · `FUND` · `GOLD` with one market and one unit per class enforced; `GOLD965` seeded;
  `latest_market_prices` carries `asset_class`. Funds deferred until their `proj_id` can be
  confirmed with a live key. **Tests**: `asset-classes.test.ts`.

### Task 20.2 — Adapters
- `_shared/gold.ts` (tested against a response recorded 2026-12-10), `_shared/sec.ts`
  (**not** checked against a live response), per-class routing in `market-data`, per-class
  plausibility band, "source not configured" for a missing key. **Tests**: `gold.test.ts`,
  `sec.test.ts`, `prices.test.ts`.

### Task 20.3 — Type-checking the functions
- The Deno entry points were never type-checked. `supabase/tsconfig.functions.json` with a
  minimal Deno declaration now runs in `npm run typecheck`; it found a real error on its first
  run. `resolveServiceKey` moved to `_shared/service-key.ts`.

### Task 20.4 — Units and classes in the UI
- `Stock`, `PositionInput` and `Position` carry `assetClass` and `unit`; the purchase form, stock
  page, holdings list and delete dialog use the asset's unit; class badges on the stock page and
  register; a fund's NAV shown to 4 decimals; staleness lag per class (`maxPriceLagFor`: funds 2
  business days, others 1).

### Task 20.5 — Manual price entry
- `manual-price` Edge Function with pure validation (`_shared/manual-price.ts`), and a
  closed-by-default form on the stock page with the same rules client-side
  (`validateManualPriceDraft`). Price sources are named in words.

**Outcome (verified 2026-12-10)**: typecheck ✅ (now including the functions) · lint ✅ · 593
tests across 56 files ✅ · build ✅.
**Not verified**: nothing is deployed. Deploy order: `supabase db push` (0008, 0009), then
`functions deploy market-data` and `functions deploy manual-price`, then set `SEC_API_KEY`. The
SEC adapter's request parameters and response shape are unconfirmed until a key exists; a
mismatch costs a missing fund price, never a wrong one. Average cost and price per unit are
still rounded to 2 decimals for funds.

## PHASE 21 — Dividends Menu

### Task 21.1 — Table (`0010_dividends.sql`)
- `dividends` with `user_id default auth.uid()`, positive `numeric(18,2)` amount, pay date not in
  the future, note ≤ 200 characters, `updated_at` trigger, owner-only RLS on all four commands.
  **Tests**: `supabase/tests/dividends.test.ts` (ownership, forging an owner, constraints, RLS
  for select/update/hand-over/delete, anon denied).

### Task 21.2 — Calculation
- `PositionInput.dividends`; `Position` and `Portfolio` gain `dividendIncome`, `totalReturn`,
  `totalReturnPercent`; `sumMoney` exported. Coverage stays at 100% of statements.

### Task 21.3 — The menu
- `/dividends` page in the navigation: list, total, add/edit/delete dialogs, only held assets
  offered; `validateDividend` in `packages/shared`; stock page shows dividends received and total
  return once one exists. **Tests**: `DividendsPage.test.tsx` (8), `use-portfolio.test.ts`,
  `StockDetailPage.test.tsx`, `validation.test.ts`.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 638 tests across 58 files ✅ ·
build ✅.
**Not verified**: `0010` is not applied to the live project (`supabase db push`).
**Deferred to Phase 22**: dividends on the dashboard overview, and dividends in the CSV/XLSX
export — the export is still purchases only.

## PHASE 22 — Dashboard

### Task 22.1 — Calculation
- `allocationByClass`, `valueSeries` (`packages/calculation/src/analytics.ts`) and
  `rangeStartDate` (`packages/shared`), all test-first. Coverage stays at 100% of statements.

### Task 22.2 — Overview and allocation
- Overview card: value · invested · unrealised P/L with return % · dividend income · total return
  with %. `ClassAllocationPanel` beside the holdings ring.

### Task 22.3 — Value over time
- `usePriceHistory`, `toHoldingHistories`, `ValueChart`, `PortfolioValuePanel` with 1M/3M/6M/1Y/All;
  replaces `InvestedPanel`, which is removed with its phrases.

### Task 22.4 — Performance table and sync history
- `AssetPerformanceTable` (quantity in its unit, average cost, price at class precision, value,
  P/L, return, price date with stale/missing marking); `SyncLogPanel` over the last five
  `price_sync_logs` rows. Summary card loses its total-quantity row.

### Task 22.5 — Export
- XLSX gains a Dividends sheet and Dividend Income; Summary leaves quantity and average cost blank
  across several assets.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 667 tests across 64 files ✅ ·
build ✅.
**Not verified**: the dashboard has not been looked at in a browser signed in (the same limit as
Phases 13–14), and nothing from Phases 19–22 is deployed. Value history only exists from the
first sync after `0008` is applied.

## PHASE 23 — Review Fixes

A review of the V2 changes (`docs/specs/security-review.md` §8) found five things to fix before
deploying. Each fix was written test-first.

- **23.1** `react-router` 7.18.2 → 7.18.7 (production `npm audit` 0).
- **23.2** Migration `0011_bangkok_dates.sql`: `public.bangkok_date()`; both "not in the future"
  constraints use it. **Tests**: `bangkok-dates.test.ts`.
- **23.3** Paging past 1,000 rows: `apps/web/src/lib/fetch-all.ts` for transactions, the asset
  register, dividends and price history; `_shared/paging.ts` for the holdings read in
  `market-data`. **Tests**: `fetch-all.test.ts`, `paging.test.ts`, `data-access.test.ts`.
- **23.4** `market-data` requires a signed-in caller and no longer returns key or error-code
  details; `bearerToken` shared with `manual-price`. **Tests**: `http.test.ts`.
- **23.5** `priceInRange` per asset class, applied before the change band in sync and to typed
  prices. **Tests**: `prices.test.ts`.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 702 tests across 68 files ✅ · build ✅
· `npm audit --omit=dev` 0.
**Not verified**: not deployed. Deploy as for Phases 19–22 — `supabase db push` now also applies
`0011`, and both functions must be redeployed.

## PHASE 24 — Hardening

From the second review (`docs/specs/security-review.md` §9).

- **24.1** `OWNER_USER_ID` allowlist in `market-data` and `manual-price`, failing closed
  (`_shared/owner.ts`). **Tests**: `owner.test.ts`.
- **24.2** CSP and security headers: `apps/web/public/_headers` (new) and `web.config`.
  **Tests**: `security-headers.test.ts`; the built app served under the policy in headless
  Chromium showed no violation on the signed-out pages.
- **24.3** Runbook: switch sign-up off and verify it, password policy, `OWNER_USER_ID`.
- **24.4** Migration `0012_one_running_sync.sql` and reclaiming runs stuck over ten minutes.
  **Tests**: `sync-lock.test.ts`.

**Not verified**: not deployed; the signed-in pages have not been loaded under the CSP; whether
sign-up is currently on in the live project is for the owner to check (runbook Step 4).

## PHASE 25 — Last Review Items

From the third review (`docs/specs/security-review.md` §10), each test-first.

- **25.1** Migration `0013_exact_grants.sql`; the test database grants everything by default.
  **Tests**: `grants.test.ts` (all four failed before `0013`).
- **25.2** `AuthProvider` clears the query cache when the user changes. **Tests**:
  `AuthProvider.test.tsx`.
- **25.3** Edge Functions import `npm:@supabase/supabase-js@2.112.3`. **Tests**:
  `pinned-imports.test.ts`.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 733 tests across 73 files ✅ · build ✅
· `npm audit --omit=dev` 0.
**Not verified**: not deployed; `supabase db push` now applies `0008`–`0013`.

## PHASE 26 — Password Changes

From the fourth review (`docs/specs/security-review.md` §11), test-first.

- **26.1** `passwordRecovery` in the auth context, set by the reset-email link
  (`features/auth/recovery.ts`, read before supabase-js clears the hash) or the
  `PASSWORD_RECOVERY` event, cleared on save or sign-out; the reset page shows its form only then
  and `updatePassword` refuses otherwise. **Tests**: `recovery.test.ts`, `AuthProvider.test.tsx`,
  `ForgotPasswordPage.test.tsx`.
- **26.2** Reset form minimum 12 characters.
- **26.3** `secure_password_change = true` in `config.toml`; runbook Step 4 turns it on in the
  hosted dashboard.

**Not verified**: the reset-email round trip against the live project (it needs a real email).

## PHASE 27 — Recovery From the Signed Token

From the fifth review (`docs/specs/security-review.md` §12). `features/auth/recovery.ts` reads
the access token's `amr` claim; the URL hash and the `PASSWORD_RECOVERY` event no longer count.
Fifteen-minute window, one change per link. **Tests**: `recovery.test.ts`,
`AuthProvider.test.tsx` (including the spoof that passed under Phase 26).

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 753 tests across 74 files ✅ · build ✅.
**Not verified**: the `amr` claim on a live reset-link session (see the review).

## What remains for V2

No planned code phase is left. Remaining:

1. **Deploy and live checks** (owner, with the runbook): sign-up off and probed; secure password
   change and a 12-character policy; `OWNER_USER_ID`; `db push` (`0008`–`0013`); both functions;
   the web build. Then: a sync, a manual price, a dividend, an export, the signed-in pages under
   the CSP, and one reset-email round trip.
2. ~~**Mutual funds**~~ — done in Phase 28.
3. **V2 Definition of Done** (`CLAUDE.md` §10.1) is then checked item by item against the live
   project.

## PHASE 28 — Mutual Funds Live

The owner obtained an SEC subscription key; the adapter was checked against the live API
(`docs/specs/market-data-providers.md`, "Measured with a key").

- **28.1** `navUrl` sends `fund_class_name` (except a "main" fund); `NAV_LOOKBACK_DAYS` 10 → 45;
  `204` handled as no price. **Tests**: `sec.test.ts` against responses recorded that day
  (`supabase/tests/fixtures/`). The adapter's own functions were also run against the live API.
- **28.2** Migration `0014_seed_funds.sql`: `SCBS&P500A` (`M0643_2555:SCBS&P500A`) and
  `SCBNDQ(A)` (`M0311_2564:SCBNDQ(A)`). **Tests**: `asset-classes.test.ts`.

**Outcome (verified 2026-12-10)**: typecheck ✅ · lint ✅ · 759 tests across 74 files ✅ · build ✅.
**Known**: the SEC feed was fifteen days behind on 2026-12-10, so both funds will read as out of
date until it catches up. **Not verified**: the deployed `market-data` with `SEC_API_KEY` set.

## PHASE 29 — Fund Staleness

On Monday 2026-12-14 the SEC feed had caught up, and its newest SCBS&P500A NAV was dated
2026-12-08 (published 2026-12-11; 2026-12-10 was a public holiday). With a two-business-day
allowance that NAV read as out of date although no newer one existed. `FUND_MAX_LAG_BUSINESS_DAYS`
is now 4; stocks and gold stay at 1. **Tests**: `use-latest-prices.test.ts` (that Monday's case
failed before the change).

## PHASE 30 — Dev Toolchain

`npm audit` had 18 advisories in development tooling (one critical: `cross-spawn` via eslint,
Windows command injection). Updated within the current majors: vite 8.4.2, vitest and
`@vitest/coverage-v8` 4.1.12, eslint 10.17.0, typescript-eslint 8.75.0; `@testing-library/dom`
declared explicitly. `npm audit fix` fails on these workspaces with an npm arborist bug
(`#loadPeerSet` / `edgesOut`); `--legacy-peer-deps` works around it.

**Outcome (verified 2026-12-14)**: `npm audit` 0 (all and production) · `npm ci` clean ·
production packages unchanged · typecheck ✅ · lint ✅ · 762 tests ✅ · build ✅.


## PHASE 31 — Fund NAVs From SCBAM

The SEC publishes a fund's NAV a day or more after the fund house: on 2026-12-14 its newest
SCBS&P500A NAV was 2026-12-08, while the SCB app showed 2026-12-09. Approved by the owner that
day, with the risk accepted (`context.md` §8.5): SCBAM funds are now also read from the NAV file
`scbam.com` loads for its own pages, and the later NAV date wins (the SEC on a tie).

- `0015_scbam_nav.sql`: `stocks.amc_nav_code`, format-checked and funds-only; set for
  SCBS&P500A (`SCBSP500A`) and SCBNDQ(A).
- `_shared/scbam.ts`: `navFileUrl`, `parseScbamNav` (newest row of the held class only);
  `newerQuote` in `_shared/prices.ts`. `market-data` asks both sources per fund; a fund with an
  SCBAM code is priced even without `SEC_API_KEY`.
- The web names the source "SCBAM".

**Tests**: `scbam.test.ts` against files recorded 2026-12-14, `asset-classes.test.ts` for the
column. Checked live the same day: SCBS&P500A 36.2868 and SCBNDQ(A) 15.1716, both 2026-12-09,
chosen over the SEC's 2026-12-08.

**Outcome (verified 2026-12-14)**: typecheck ✅ · lint ✅ · 803 tests ✅ · build ✅.
**Unverified until deployed**: the function reaching `scbam.com` from Supabase.

## PHASE 32 — Sync on Every Visit

The owner wants prices fetched whenever Sync is pressed or the dashboard is opened. The server
refused a second sync within 15 minutes, and the automatic sync ran once after sign-in only. On
2026-12-18 the owner chose a 5-minute minimum gap over none, keeping the guard `context.md` §8.1
puts between a reload loop and the accepted-risk sources.

- `SYNC_COOLDOWN_MINUTES` is 5.
- `useAutoSyncOnVisit` replaces the sign-in sync. It runs from the dashboard and starts the
  page's own sync, so the status strip shows it as if the button had been pressed.
- `sync-marker.ts`: the `localStorage` marker now records every attempt, pressed or automatic,
  so a visit within five minutes of the last attempt asks nothing.

Supersedes the Phase 17 note that auto-sync runs once after signing in.

**Tests**: `use-auto-sync.test.tsx`, `DashboardPage.test.tsx`, `yahoo.test.ts` (the new cases
failed first; the dashboard case fails with the hook removed).

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 810 tests ✅ · build ✅.

## PHASE 33 — SCBAM First

On 2026-12-18 the owner chose SCBAM's NAV over the SEC's for SCBAM funds, always: it is the
figure the SCB app shows. Phase 31 took the later NAV date and the SEC on a tie. Now
`market-data` asks SCBAM first and the SEC only when SCBAM has nothing (`firstAvailable` in
`_shared/prices.ts`, replacing `newerQuote`), so a working SCBAM costs one request. The sync log
names only the sources actually asked: an SCBAM fund logged as `sec` means SCBAM failed that run.

**Tests**: `scbam.test.ts` (four new cases failed first). Live, 2026-12-18: SCBS&P500A 34.4492
and SCBNDQ(A) 14.5229, both 2026-12-15 from SCBAM, with no SEC request.

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 811 tests ✅ · build ✅.

## PHASE 34 — Choose the Type of Asset First

The purchase form listed every asset in one search box under the label "หุ้น", so a fund or
gold looked like a stock. It now asks for the type first, หุ้นไทย · กองทุนรวม · ทองคำ, and
lists only assets of that type, labelled and searched for that type. Choosing gold selects the
gold bar at once, since it is the only one. Changing type clears an asset of another type, and an
edit opens on the type of the asset bought.

**Tests**: `TransactionForm.test.tsx` (six new cases failed first), `dialogs.test.tsx`.

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 817 tests ✅ · build ✅. Not yet
looked at in a browser.

## PHASE 35 — Dashboard Clarity, Round Two

From the owner's UX review of 2026-12-18, all six points and a profit/loss chart:

1. The status strip names every price source in use (`priceSources`), not only the newest
   price's, and a typed-in price as such.
2. The market state reads "ตลาดหุ้น SET เปิด/ปิด", since funds and gold do not follow the SET.
3. The recent-purchases column reads "สินทรัพย์", not "ชื่อหุ้น".
4. The holdings list labels its large figure "ลงทุน", which keeps the owner's choice of
   invested amount there (Phase 31 was reverted) without passing it off as market value.
5. Gold shows grams beside baht-weight (`bahtWeightToGrams`, 15.244 g per baht-weight) in the
   holdings list and the performance table. The performance table also names each price's
   source.
6. When gold is held, a note says it is valued at the association buying price, so a new
   purchase starts at a loss.
7. The portfolio chart opens on profit/loss over time (`profitSeries`, `ProfitChart`) around a
   zero line on a round-number scale, shaded green above and red below, with signed labels.
   Value against invested is the other view.

**Tests**: `analytics.test.ts`, `MarketStatusStrip.test.tsx`, `PositionList.test.tsx`,
`AssetPerformanceTable.test.tsx`, `PortfolioValuePanel.test.tsx` (the new cases failed first).
Calculation coverage stays at 100% of statements.

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 833 tests ✅ · build ✅. The profit
chart was rendered and looked at on its own; the full dashboard has not been looked at in a
browser.

## PHASE 36 — A Readable Profit Chart

The owner found the Phase 35 chart hard to read. Now:

- A headline above the chart gives the latest profit or loss, its percentage and its date.
- The latest point has a dot and a label.
- The line is green above zero and red below.
- A day without a price is bridged by a faint dashed line instead of a break, with a legend entry.
- Every priced day has a dot, so long straight stretches read as "no data" rather than a trend.
- Touching or pointing at the chart opens a box with that day's date, profit/loss with %, value
  and invested. So do the arrow keys, Home and End on a `slider`, whose value text a screen reader
  announces. Escape closes the box.

Axis labels, dots and the box are now HTML positioned over the SVG. In the stretched SVG they
were distorted on wide screens. `profitSeries` carries value, invested and return % for the box.

**Tests**: `ProfitChart.test.tsx` (8 cases; 7 failed first) and `analytics.test.ts`. Rendered and
looked at in Chromium at 700 px and 1,100 px wide, and with the box open.

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 841 tests ✅ · build ✅ · calculation
coverage 100% of statements.

## PHASES 37–40 — MCP Servers

Numbered 35–38 when merged; renumbered on 2026-12-18 because the dashboard work above had
already taken 35 and 36. The detailed plan uses the same new numbers.

Approved 2026-12-18 (`CLAUDE.md` §3.5). Detailed plan:
[`2026-12-18-local-mcp-plan.md`](2026-12-18-local-mcp-plan.md); design:
[`../specs/mcp-design.md`](../specs/mcp-design.md).

- **37** — every Supabase query, row mapper, the price-status rule and `toPositionInputs` moved
  from `apps/web` to `packages/data`, taking the client as an argument. Web call sites unchanged.
- **38** — `apps/mcp`: a session file (0600, atomic, read per call, refreshed a minute early),
  eight read-only tools over `packages/data` and `packages/calculation`, two prompts, a stdio
  entry bundled by rolldown into `apps/mcp/dist/server.js`.
- **39** — `npm run mcp:login` / `mcp:logout`; README "Use with Claude".
- **40** — the same server over Streamable HTTP (stateless, bearer token verified by Supabase),
  as the Vercel Functions `api/mcp.js` and `api/oauth-protected-resource.js`; the consent page
  `/oauth/consent` (ProtectedRoute now keeps the query string); migration 0016 and the two Edge
  Functions refuse writes from OAuth tokens; runbook Step 6d.

**Tests**: `packages/data` (moved, plus the injected client), `apps/mcp` (session, signed-in
client, tools, protocol over in-memory transport, HTTP handler, Vercel entry, login),
`OAuthConsentPage.test.tsx`, `ProtectedRoute.test.tsx`, `oauth-read-only.test.ts` (PGlite),
`http.test.ts`, `security-headers.test.ts`. Each new case failed first.

**Outcome (verified 2026-12-18)**: typecheck ✅ · lint ✅ · 928 tests ✅ · build ✅ (web and MCP
bundles). Smoke: `dist/server.js` answers `initialize` over stdio and a tool call without a
session returns the sign-in hint; `api/mcp.js` imported by plain Node answers 401 with the
metadata challenge.

**Unverified**: a live sign-in; Vercel building the functions after the build command (they
import the bundle it makes); Supabase OAuth's token claims (`client_id`); claude.ai's custom
connector; Claude Duet. Owner actions: runbook Step 6c (Vercel reads `vercel.json`) and 6d.

