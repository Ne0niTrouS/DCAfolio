# Local MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claude Desktop and Claude Code can read the owner's DCAfolio portfolio, read-only, through a local stdio MCP server that reports exactly the dashboard's figures.

**Architecture:** Move every Supabase query and row mapper out of `apps/web` into a new `packages/data` that takes the client as an argument. A new `apps/mcp` signs in once, keeps the Supabase session in a `0600` file, and exposes eight read-only tools whose handlers are plain functions over `packages/data` and `packages/calculation`.

**Tech Stack:** TypeScript strict, `@supabase/supabase-js` 2.x, `@modelcontextprotocol/sdk` 1.x (`McpServer`, `StdioServerTransport`, `InMemoryTransport`), `zod` for tool input schemas, rolldown (already in the lockfile via Vite 8) for the single-file Node bundle, Vitest.

**Spec:** [`docs/specs/mcp-design.md`](../specs/mcp-design.md) · scope [`CLAUDE.md`](../../CLAUDE.md) §3.5

## Global Constraints

- Read-only: no tool inserts, updates or deletes; every tool is registered with `readOnlyHint: true`.
- Anon key + the user's session only; the string `service_role` never appears under `apps/mcp`.
- The password is never written to disk; the session file is mode `0600`, written atomically (temp + rename).
- Money and quantities are decimal strings; a missing figure is `null`, never `0`.
- Staleness by `price_date` via the moved `resolvePriceStatus`, unchanged.
- `packages/data`: may import `@supabase/supabase-js` and `@dcafolio/*`; no React, no `node:*`.
- Stdout is the protocol; anything logged goes to stderr.
- Named exports only; `kebab-case.ts` files; no `any`.
- Each phase ends with `npm run typecheck && npm run lint && npm test && npm run build`, plus `npm run build --workspace @dcafolio/mcp` from Phase 36 on.

## Review Focus

1. A holding with no price at all → `list_holdings` shows `currentValue: null`, `priceStatus: "missing"`, and the summary says `hasIncompletePricing: true` (Task 36.2).
2. A symbol typed in lower case or with spaces (`" scbs&p500a "`) → resolves to the same asset; an unknown one is an error naming it (Task 36.2).
3. The session file is missing, unreadable JSON, or its refresh token was revoked → every tool answers "not signed in — run npm run mcp:login", and nothing crashes the process (Task 36.1).
4. More than 1,000 purchases or prices → still all counted (paging via `fetchAll`, kept by Task 35.1; `total` in `list_transactions` counts all rows before `limit`, Task 36.2).
5. `from` later than `to`, or a malformed date → a clear input error, not an empty list that reads as "no purchases" (Task 36.2).

---

## PHASE 35 — Shared Data Layer

### Task 35.1: Create `packages/data` and move the queries into it

**Files:**
- Create: `packages/data/package.json` (`@dcafolio/data`, exports `"."` → `./src/index.ts`, `"./testing"` → `./src/testing/supabase-mock.ts`; dependency `@supabase/supabase-js` at the web app's version; `typecheck` script), `packages/data/tsconfig.json` (extends base; `types: ["node"]` only for tests is not needed — keep base)
- Create: `packages/data/src/{index,client,fetch-all,mappers,transactions,dividends,prices,price-history,sync-logs,positions}.ts`
- Create: `packages/data/src/testing/supabase-mock.ts` (moved verbatim from `apps/web/src/test/supabase-mock.ts`, plus `.limit(n)` recording if not already present)
- Move tests: `apps/web/src/lib/__tests__/fetch-all.test.ts` → `packages/data/src/__tests__/fetch-all.test.ts`; `use-latest-prices.test.ts` → `prices.test.ts`; `value-history.test.ts` → `price-history.test.ts`; `use-portfolio.test.ts` (the `toPositionInputs` cases) → `positions.test.ts`; the mapper/query cases of `transactions/__tests__/data-access.test.ts` that call `fetchStocks`, `fetchTransactions`, `mapTransaction` → `transactions.test.ts`
- Modify: `apps/web/src/test/supabase-mock.ts` → `export * from '@dcafolio/data/testing';`
- Modify: `apps/web/src/features/transactions/queries.ts`, `features/dividends/queries.ts`, `features/market-data/{use-latest-prices,use-price-history,use-sync-logs}.ts`, `features/portfolio/{use-portfolio,value-history}.ts`, `features/stocks/paging.ts`; delete `apps/web/src/lib/fetch-all.ts` and `features/transactions/mappers.ts`; add `@dcafolio/data` to `apps/web/package.json`
- Modify: `vitest.config.ts` (project `data`, node env, `packages/data`), `eslint.config.js` (the `packages/**` restriction drops `@supabase/*` for `packages/data/**` only), `coverage.include` unchanged (already `packages/*/src/**`)

**Interfaces:**
- Produces (`@dcafolio/data`):
  - `type DataClient = SupabaseClient` (from `client.ts`)
  - `PAGE_SIZE = 1000`; `fetchAll<T>(page, pageSize?)` — unchanged
  - `StockRow`, `TransactionRow`, `mapStock(row)`, `mapTransaction(row)` — unchanged
  - `TransactionFilters = { stockId?; from?; to? }`; `fetchTransactions(client: DataClient, filters?: TransactionFilters): Promise<TransactionWithStock[]>`; `fetchStocks(client): Promise<Stock[]>`
  - `DividendRow`, `mapDividend(row)`, `fetchDividends(client, filters?): Promise<DividendWithStock[]>`
  - `LatestPriceRow`, `resolvePriceStatus(priceDate, isStale, now?, assetClass?)`, `mapLatestPrice(row, now?)`, `fetchLatestPrices(client, now?: Date): Promise<MarketPrice[]>`, `byStockId(prices)`
  - `PriceHistoryRow`, `fetchPriceHistory(client, stockIds): Promise<PriceHistoryRow[]>`, `toHoldingHistories(transactions, prices): HoldingHistory[]`
  - `SyncLogStatus`, `SyncLog`, `fetchSyncLogs(client, limit = 5): Promise<SyncLog[]>`
  - `toPositionInputs(transactions, prices, dividends?): PositionInput[]`
  - `createSupabaseMock`, `RecordedCall` from `@dcafolio/data/testing`
- Web keeps its call sites stable: `features/transactions/queries.ts` still exports `fetchTransactions(filters)` and `fetchStocks()` as one-line wrappers that pass the singleton `supabase`, so `ExportForm.tsx` and every component test that mocks `@/lib/supabase` stay unchanged. Same for `fetchDividends(filters)`.

- [ ] **Step 1: Move the five test files to `packages/data/src/__tests__/`, change only their imports to the new module paths, and pass the mock client as the first argument where a `fetch*` is called.** In `transactions.test.ts` add:

```ts
it('reads through the client it is given, not a global one', async () => {
  const mock = createSupabaseMock({ data: [ROW] });
  await fetchTransactions(mock.supabase as unknown as DataClient, { stockId: 'stock-cpall' });
  expect(mock.calls[0]).toMatchObject({ table: 'transactions', filters: [{ method: 'eq', args: ['stock_id', 'stock-cpall'] }] });
});
```

- [ ] **Step 2: Run `npx vitest run --project data`** — Expected: FAIL, `Cannot find module '../transactions'` (and the others).
- [ ] **Step 3: Create the package and move each function's body unchanged; replace the `supabase` singleton with the `client` parameter.** `fetchLatestPrices` takes `now` instead of creating it, defaulting to `new Date()`.
- [ ] **Step 4: Point the web modules at `@dcafolio/data`** (hooks pass `supabase`; delete the moved files; re-export nothing else).
- [ ] **Step 5: Run `npx vitest run --project data`** — Expected: PASS. Then **`npm run typecheck && npm run lint && npm test && npm run build`** — Expected: all pass, test count = 817 + 1.
- [ ] **Step 6: Commit** — `refactor: move supabase data access into packages/data`.

---

## PHASE 36 — The MCP Server

### Task 36.1: Session file and signed-in client

**Files:**
- Create: `apps/mcp/package.json` (`@dcafolio/mcp`, `"type": "module"`, deps `@dcafolio/data`, `@dcafolio/calculation`, `@dcafolio/shared`, `@supabase/supabase-js`, `@modelcontextprotocol/sdk`, `zod`; devDep `rolldown` pinned to the version Vite resolved; scripts `typecheck`, `build`), `apps/mcp/tsconfig.json` (extends base, `types: ["node"]`)
- Create: `apps/mcp/src/session-store.ts`, `apps/mcp/src/signed-in-client.ts`
- Test: `apps/mcp/src/__tests__/session-store.test.ts`, `apps/mcp/src/__tests__/signed-in-client.test.ts`
- Modify: `vitest.config.ts` (project `mcp`, node env)

**Interfaces:**
- Produces:
  - `type StoredSession = { supabaseUrl: string; supabaseAnonKey: string; session: { access_token: string; refresh_token: string; expires_at: number } }`
  - `sessionPath(env: NodeJS.ProcessEnv, home: string): string` — `DCAFOLIO_MCP_SESSION`, else `$XDG_CONFIG_HOME/dcafolio/session.json`, else `<home>/.config/dcafolio/session.json`
  - `readSession(path): Promise<StoredSession | null>` — `null` when missing or not valid JSON of that shape
  - `writeSession(path, value: StoredSession): Promise<void>` — creates the folder (`0700`), writes `path.tmp` with mode `0600`, renames
  - `deleteSession(path): Promise<void>` — no error when absent
  - `class NotSignedInError extends Error` — message `not signed in — run npm run mcp:login`
  - `type ClientFactory = (url: string, anonKey: string) => DataClient`
  - `signedInClient(deps: { path: string; createClient: ClientFactory; now: () => Date }): Promise<DataClient>`

- [ ] **Step 1: Write the failing tests.**

```ts
it('falls back to ~/.config/dcafolio/session.json', () => {
  expect(sessionPath({}, '/home/a')).toBe('/home/a/.config/dcafolio/session.json');
});
it('writes the file with mode 0600 and no password field', async () => {
  await writeSession(file, STORED);
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(await readFile(file, 'utf8')).not.toMatch(/password/i);
});
it('reads null from a corrupt file', async () => {
  await writeFile(file, '{not json');
  expect(await readSession(file)).toBeNull();
});
// signed-in-client, with a fake factory whose auth records refreshSession / setSession calls
it('throws NotSignedInError when there is no session file', ...);
it('refreshes when the access token expires within 60 seconds and writes the rotated tokens back', ...);
//   expires_at = now + 30 s → refreshSession called once; file now holds the new refresh_token
it('does not refresh a token that is good for longer than 60 seconds', ...);
it('throws NotSignedInError when the refresh is rejected', ...);
```

Tests use a temp directory from `mkdtemp(join(tmpdir(), 'dcafolio-mcp-'))`.

- [ ] **Step 2: Run `npx vitest run --project mcp`** — Expected: FAIL, modules not found.
- [ ] **Step 3: Implement both modules.** `signedInClient`: read → none ⇒ throw; create client with `{ auth: { persistSession: false, autoRefreshToken: false } }` inside the factory; if `expires_at - now < 60` call `auth.refreshSession({ refresh_token })`, write back the new session; then `auth.setSession({ access_token, refresh_token })`; any auth error ⇒ `NotSignedInError`.
- [ ] **Step 4: Run `npx vitest run --project mcp`** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: add the mcp session file and signed-in client`.

### Task 36.2: Tool handlers

**Files:**
- Create: `apps/mcp/src/portfolio-snapshot.ts`, `apps/mcp/src/symbols.ts`, `apps/mcp/src/tools.ts`
- Test: `apps/mcp/src/__tests__/tools.test.ts`

**Interfaces:**
- Consumes: everything from Task 35.1; `computePortfolio`, `allocationByClass`, `valueSeries` from `@dcafolio/calculation`; `rangeStartDate`, `CHART_RANGES`, `bangkokDate` from `@dcafolio/shared`
- Produces:
  - `loadSnapshot(client, now: Date): Promise<{ transactions; prices; dividends; portfolio: Portfolio }>` — the same three fetches and `computePortfolio(toPositionInputs(...))` the dashboard does
  - `class ToolInputError extends Error`
  - `resolveSymbol(stocks: readonly Stock[], symbol: string): Stock` — trim + case-insensitive; throws `ToolInputError("unknown symbol: <input>")`
  - `type ToolContext = { client: DataClient; now: Date }`
  - Handlers, each `(ctx: ToolContext, input) => Promise<object>`:
    `getPortfolioSummary`, `listHoldings({ assetClass? })`, `getAllocation`, `listTransactions({ symbol?, from?, to?, limit? })`, `listDividends({ symbol?, from?, to? })`, `getPriceHistory({ symbol, range? })`, `getPortfolioValueHistory({ range? })`, `getSyncStatus({ limit? })`
  - Output keys exactly as spec §5.3; summary adds `asOf: now.toISOString()`; `listTransactions` returns `{ total, transactions }` with `limit` default 100, max 1000; `getSyncStatus` returns `{ runs, staleCount, missingCount }` where missing counts held positions with `priceStatus === 'missing'`

- [ ] **Step 1: Write the failing tests** against the recording mock, with a real `computePortfolio`. A mock whose `from(table)` answers per table is built in the test file from `createSupabaseMock` (one mock per table, routed by name). Cases:

```ts
it('reports an unpriced holding as missing, never as a loss', async () => {
  const out = await listHoldings(ctxWith({ transactions: [CPALL_TX], prices: [] }), {});
  expect(out.holdings[0]).toMatchObject({ symbol: 'CPALL', currentValue: null, profitLoss: null, priceStatus: 'missing' });
  expect((await getPortfolioSummary(ctx, {})).hasIncompletePricing).toBe(true);
});
it('reports a price two business days old as stale', ...);          // NOW 2026-08-20T10:00Z, price_date 2026-08-18
it('matches the dashboard totals for the same rows', ...);          // equals computePortfolio(toPositionInputs(...)) totals
it('resolves " cpall " to CPALL and filters purchases by it', ...); // eq stock_id filter recorded
it('rejects an unknown symbol by name', ...);                       // rejects ToolInputError /unknown symbol: XYZ/
it('rejects from later than to, and a malformed date', ...);        // ToolInputError
it('caps limit at 1000 and reports total before the limit', ...);   // 1,500 rows → total 1500, 1000 returned
it('narrows the value history to the range', ...);                  // range '1M' → first point >= rangeStartDate
it('counts stale and missing prices in the sync status', ...);
```

- [ ] **Step 2: Run `npx vitest run --project mcp`** — Expected: FAIL, `tools` not found.
- [ ] **Step 3: Implement.** Dates validated with `/^\d{4}-\d{2}-\d{2}$/` and `from <= to`; "today" for ranges is `bangkokDate(now)`.
- [ ] **Step 4: Run `npx vitest run --project mcp`** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: add read-only portfolio tools for the mcp server`.

### Task 36.3: MCP server, prompts and stdio entry

**Files:**
- Create: `apps/mcp/src/server.ts`, `apps/mcp/src/main.ts`, `apps/mcp/rolldown.config.ts`
- Test: `apps/mcp/src/__tests__/server.test.ts`

**Interfaces:**
- Consumes: Task 36.1 `signedInClient`, `NotSignedInError`; Task 36.2 handlers, `ToolInputError`
- Produces: `createServer(deps: { getClient: () => Promise<DataClient>; now: () => Date }): McpServer` — registers the eight tools (snake_case names per spec, zod input schemas, `annotations: { readOnlyHint: true }`), and prompts `monthly_review`, `allocation_check`. A handler result becomes `{ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }`; `NotSignedInError` / `ToolInputError` become `{ isError: true, content: [{ type: 'text', text: error.message }] }`; any other error → `isError` with `could not read portfolio data: <message>`.
- `main.ts`: `createServer` with `getClient = () => signedInClient({ path: sessionPath(process.env, homedir()), createClient, now })`, connected to `StdioServerTransport`.
- `rolldown.config.ts`: inputs `src/main.ts` → `dist/server.js`, `src/cli.ts` → `dist/cli.js` (cli added in 37.1), `platform: 'node'`, format `esm`, everything bundled except `node:*` builtins.

- [ ] **Step 1: Write the failing test** using `InMemoryTransport.createLinkedPair()` and an SDK `Client`:

```ts
it('lists the eight read-only tools', async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(['get_allocation','get_portfolio_summary','get_portfolio_value_history','get_price_history','get_sync_status','list_dividends','list_holdings','list_transactions']);
  expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
});
it('answers get_portfolio_summary as JSON', ...);           // JSON.parse(content[0].text).totalInvested === '12500.00'
it('answers isError with the sign-in hint when not signed in', ...);
it('lists the monthly_review and allocation_check prompts', ...);
```

- [ ] **Step 2: Run `npx vitest run --project mcp`** — Expected: FAIL.
- [ ] **Step 3: Implement** `server.ts`, `main.ts`, `rolldown.config.ts`; add `"build": "rolldown -c rolldown.config.ts"` to `apps/mcp/package.json`.
- [ ] **Step 4: Run tests, then `npm run build --workspace @dcafolio/mcp`, then** `printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}' | DCAFOLIO_MCP_SESSION=/nonexistent node apps/mcp/dist/server.js` — Expected: one JSON-RPC result line naming `serverInfo.name: "dcafolio"`.
- [ ] **Step 5: Commit** — `feat: serve the portfolio tools over stdio mcp`.

---

## PHASE 37 — Sign-in Command and Documentation

### Task 37.1: `mcp:login` / `mcp:logout`

**Files:**
- Create: `apps/mcp/src/cli.ts`, `apps/mcp/src/login.ts`
- Test: `apps/mcp/src/__tests__/login.test.ts`
- Modify: root `package.json` scripts `"mcp:build": "npm run build --workspace @dcafolio/mcp"`, `"mcp:login": "npm run mcp:build && node apps/mcp/dist/cli.js login"`, `"mcp:logout": "node apps/mcp/dist/cli.js logout"`

**Interfaces:**
- Produces: `login(deps: { ask: (q: string, opts?: { secret: boolean }) => Promise<string>; createClient: ClientFactory; path: string; defaults: { url?: string; anonKey?: string } }): Promise<void>` and `logout(deps: { path; createClient }): Promise<void>`. Defaults come from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in the root `.env` when present (public values). The password prompt does not echo.

- [ ] **Step 1: Failing tests:** login writes `{ supabaseUrl, supabaseAnonKey, session }` and no password; a rejected sign-in writes nothing and throws `sign-in failed: <message>`; logout calls `auth.signOut()` and deletes the file; logout without a file succeeds.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (`node:readline/promises`; secret input by muting output). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat: add mcp sign-in and sign-out commands`.

### Task 37.2: Documentation and verification

**Files:**
- Modify: `README.md` (section "Use with Claude": `npm run mcp:login`, Claude Desktop JSON, `claude mcp add dcafolio -- node <repo>/apps/mcp/dist/server.js`, what the tools can read, how to sign out), `docs/plans/implementation-plan.md` (progress rows 35–37 and phase notes with real outcomes), `docs/specs/security-review.md` (session file, read-only, RLS boundary)

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test && npm run build && npm run mcp:build` — all pass; record counts.
- [ ] **Step 3:** `grep -rn "service_role" apps/mcp/src` — Expected: no output.
- [ ] **Step 4: Commit** — `docs: explain how to use dcafolio from claude`.

Unverifiable here and reported as such: a live Supabase sign-in, and a real Claude Desktop connection.

---

## PHASE 38 — Remote Server for Claude Duet

Spec: [`mcp-design.md`](../specs/mcp-design.md) §8. Builds on Tasks 35.1, 36.2 and 36.3
(`createServer`). Prerequisite owned by the owner: Vercel reads `vercel.json` (§8.7) and the
Supabase OAuth server is enabled (§8.3).

### Task 38.1: HTTP handler and protected-resource metadata

**Files:** Create `apps/mcp/src/http.ts`; Test `apps/mcp/src/__tests__/http.test.ts`

**Interfaces:**
- Consumes: `createServer(deps)` (36.3), `ClientFactory` (36.1)
- Produces:
  - `type RemoteConfig = { supabaseUrl: string; supabaseAnonKey: string; resourceUrl: string }`
  - `remoteConfigFrom(env: Record<string, string | undefined>): RemoteConfig` — reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MCP_RESOURCE_URL`; throws naming the missing one
  - `protectedResourceMetadata(config): { resource: string; authorization_servers: string[]; bearer_methods_supported: ['header']; scopes_supported: string[] }` — issuer `<supabaseUrl>/auth/v1`
  - `type BearerClientFactory = (config: RemoteConfig, token: string) => DataClient` (anon key + `Authorization: Bearer <token>` global header, no session persistence)
  - `handleMcpRequest(request: Request, deps: { config: RemoteConfig; clientFor: BearerClientFactory; now: () => Date }): Promise<Response>`

- [ ] **Step 1: Failing tests:** no bearer → 401 and `WWW-Authenticate` contains `resource_metadata="<origin>/.well-known/oauth-protected-resource"`; `auth.getUser` rejects → 401; valid token → a JSON-RPC `initialize` then `tools/list` (one request each, stateless) answers the eight tools; `clientFor` was called with that exact token; metadata names `https://x.supabase.co/auth/v1`.
- [ ] **Step 2: Run** `npx vitest run --project mcp` — FAIL.
- [ ] **Step 3: Implement** with `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`, a fresh server per request.
- [ ] **Step 4: Run** — PASS. **Step 5: Commit** `feat: serve the mcp tools over streamable http with bearer tokens`.

### Task 38.2: Vercel Functions and routing

**Files:** Create `api/mcp.ts` (`export const GET/POST/DELETE = (request: Request) => handleMcpRequest(...)`), `api/oauth-protected-resource.ts`; Modify `vercel.json` (rewrite `/.well-known/oauth-protected-resource` → `/api/oauth-protected-resource` before the SPA fallback), `security-headers.test.ts`, `eslint.config.js`/`tsconfig` coverage for `api/`.

- [ ] **Step 1: Failing test:** in `security-headers.test.ts`, the `.well-known` rewrite exists and comes before `/(.*)`; and no rewrite captures `/api/`.
- [ ] **Step 2–4:** run FAIL → add files → run PASS; `npm run typecheck` covers `api/`.
- [ ] **Step 5: Commit** `feat: expose the mcp endpoint as a vercel function`.

### Task 38.3: Consent page

**Files:** Create `apps/web/src/pages/OAuthConsentPage.tsx`; Modify `App.tsx` (protected route `/oauth/consent`, login returns to it), `i18n/en.ts`, `i18n/th.ts`; Test `apps/web/src/pages/__tests__/OAuthConsentPage.test.tsx`

- [ ] **Step 1: Failing tests** (Supabase mocked at the client boundary): shows the client name and "read-only"; Approve calls `approveAuthorization(id)`; Deny calls `denyAuthorization(id)`; an `OAuthRedirect` answer redirects without showing buttons; missing `authorization_id` shows the error state; signed-out visit goes to `/login` and returns.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: add the oauth consent page for claude connectors`.

### Task 38.4: Read-only OAuth tokens in the database (conditional)

Only once a live token shows a `client_id` claim. Migration `0016_oauth_read_only.sql`:
`RESTRICTIVE` policies `FOR INSERT/UPDATE/DELETE` on `transactions`, `dividends`, `profiles`
requiring `(auth.jwt() ->> 'client_id') IS NULL`. PGlite test: a JWT with `client_id` selects
its rows and is refused on each write; a normal session still writes. Otherwise record the risk
in `context.md` instead. Commit `feat: make oauth tokens read-only in the database`.

### Task 38.5: Runbook and verification

Runbook step "Connect Claude": enable the OAuth server, DCR, authorization path; Vercel env
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MCP_RESOURCE_URL`; add the custom connector in claude.ai;
check it in Duet. Full gate: typecheck · lint · test · build · `mcp:build`. Live OAuth, claude.ai
and Duet marked *unverified* until the owner tries them.
