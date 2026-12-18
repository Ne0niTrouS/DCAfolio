# DCAfolio — Local MCP Server Design

Status: approved by the owner 2026-12-18 · Scope: [`CLAUDE.md`](../../CLAUDE.md) §3.5 ·
Plan: [`implementation-plan.md`](../plans/implementation-plan.md) Phases 35–37

---

## 1. Intent

The owner wants Claude (Claude Desktop, Claude Code) to read their DCAfolio portfolio and analyse
it, without exporting a file and pasting it into a chat. Every figure Claude sees must be the
figure the dashboard shows: the same positions, the same average cost, the same "no price, no
loss" rule, the same staleness judgement.

## 2. Goals, non-goals, anti-goals

**Goals**

- A Model Context Protocol server that runs on the owner's computer over **stdio**.
- **Read-only** tools over the owner's own data: summary, holdings, allocation, transactions,
  dividends, price history, value history, sync status.
- Figures computed by `@dcafolio/calculation`, never by the model.
- A one-time sign-in; no password stored on disk.

**Non-goals (this round)**

- A remote / hosted MCP endpoint, OAuth, or use from claude.ai or the mobile app (that is
  "phase B", not approved).
- Any write: no adding purchases, dividends or prices through MCP.
- Triggering a price sync. The server reads the cache the Edge Function wrote.
- Investment advice logic inside the server. Analysis is Claude's job; the server serves facts.

**Anti-goals** — it fails even if it "works" when:

- a figure differs from the dashboard for the same data;
- an unpriced holding shows up as a loss (value `0`), or a stale price is reported as fresh;
- the service-role key, or the owner's password, is ever read or stored by the server;
- one user's rows could be returned to another (RLS must stay the boundary).

## 3. Constraints

- CLAUDE.md §4.2: no always-running CRUD backend. A stdio process that Claude starts on demand
  and that reads through RLS is not one; it is another client, like the browser. The MCP SDK
  ships HTTP server code as a library dependency; this server never starts it.
- CLAUDE.md §6: anon key + the user's own session only. No secret in the repository.
- Money stays decimal strings end to end (§5).
- Packages stay locale-free; the server returns codes and structured values, in English keys.

## 4. Approaches considered

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Extract data access into `packages/data`**, used by both `apps/web` and `apps/mcp` | Touches ~8 web files; one copy of every query, mapper and staleness rule | **Chosen** — the two clients cannot drift apart |
| B. Copy the queries into `apps/mcp` | No web change; two copies of the Bangkok-date staleness rule and the price mapping | Rejected — drift would break the "same figures" goal |
| C. Import `apps/web` modules from `apps/mcp` | No new package | Rejected — those modules bind to a Vite-only client (`import.meta.env`) and §4.3 forbids reaching into an app |

Hosting choice for later (not built now): a remote server would run on a Cloudflare Worker with
an OAuth provider and call Supabase with the user's JWT.

## 5. Design

### 5.1 Layering

```
packages/shared       unchanged
packages/calculation  unchanged
packages/data         NEW. Supabase queries + row mappers + calculation-input shaping.
                      Takes a SupabaseClient argument; never creates one. No React, no node:*.
apps/web              keeps its singleton client and React Query hooks; hooks call packages/data.
apps/mcp              NEW. Node stdio server, session file, sign-in command.
```

`packages/data` is the one package allowed to import `@supabase/supabase-js` (types and the
client it is handed). The lint rule for `packages/**` is relaxed for that package only.

What moves into `packages/data` (behaviour unchanged, tests move with it):

| From `apps/web/src/...` | Into `packages/data/src/...` |
| --- | --- |
| `lib/fetch-all.ts` | `fetch-all.ts` |
| `features/transactions/mappers.ts` | `mappers.ts` |
| `fetchTransactions`, `fetchStocks` | `transactions.ts` |
| `fetchDividends`, `mapDividend` | `dividends.ts` |
| `fetchLatestPrices`, `mapLatestPrice`, `resolvePriceStatus`, `byStockId` | `prices.ts` |
| `fetchPriceHistory`, `toHoldingHistories` | `price-history.ts` |
| `fetchSyncLogs` | `sync-logs.ts` |
| `toPositionInputs` | `positions.ts` |

Each `fetch*` gains a first parameter `client: SupabaseClient`. The web hooks pass the app's
singleton.

### 5.2 Sign-in and session

- `npm run mcp:login` (in `apps/mcp`) asks for the Supabase project URL and anon key (both
  public), then the email and password; signs in with `signInWithPassword`; writes
  `~/.config/dcafolio/session.json` (`$XDG_CONFIG_HOME` honoured; overridable with
  `DCAFOLIO_MCP_SESSION`) with mode `0600`. The password is never written.
- The file holds `{ supabaseUrl, supabaseAnonKey, session }` where `session` is what Supabase
  Auth returned (access token, refresh token, expiry).
- The server reads the file on **each tool call**, refreshes the session when the access token
  expires within 60 seconds, and writes the rotated tokens back atomically (temp file + rename).
  Reading per call keeps two running servers (Desktop and Code) from holding diverging refresh
  tokens for long. A simultaneous refresh by both is still possible; the failure is a clear
  "sign in again" error, not wrong data.
- No session file, or a rejected refresh → every tool answers an MCP error
  `not signed in — run npm run mcp:login`. Nothing is read without a session.
- `npm run mcp:logout` signs out (revokes the refresh token) and deletes the file.

### 5.3 Tools

All tools are read-only (`readOnlyHint: true`). Each answers JSON as text content. Money and
quantities are decimal strings; percentages are numbers rounded as the calculation package
returns them; dates are ISO `YYYY-MM-DD`; amounts are THB. A missing figure is `null`, always
with a reason field nearby (`priceStatus: "missing"` or `hasIncompletePricing: true`).

| Tool | Input | Output |
| --- | --- | --- |
| `get_portfolio_summary` | — | `Portfolio` totals without `positions`: invested, priced invested, value, P/L, return %, dividend income, total return, DCA per month, transaction count, `hasIncompletePricing`, plus `asOf` (now, ISO) |
| `list_holdings` | `assetClass?` | one entry per `Position`: symbol, name, class, unit, invested, quantity, average cost, price, price date, price status, provider, value, P/L, return %, dividends, total return, allocation % |
| `get_allocation` | — | `allocationByClass` result |
| `list_transactions` | `symbol?`, `from?`, `to?`, `limit?` (default 100, max 1000) | purchases newest first, plus `total` count before the limit |
| `list_dividends` | `symbol?`, `from?`, `to?` | dividends newest first; the `note` field is the owner's own text |
| `get_price_history` | `symbol`, `range?` (`1M`/`3M`/`6M`/`1Y`/`ALL`, default `3M`) | dated prices, the last capture per day winning (same rule as the chart) |
| `get_portfolio_value_history` | `range?` (default `1Y`) | `valueSeries` points within the range |
| `get_sync_status` | `limit?` (default 5) | latest sync runs and the count of stale/missing prices |

`symbol` matches case-insensitively against the owner's holdings and the stock master; an
unknown symbol is an MCP error naming it, not an empty answer.

Prompts (MCP prompts, English text, the model answers in the user's language):
`monthly_review` and `allocation_check`. They only tell Claude which tools to call and what to
look at; they hold no figures.

### 5.4 Running it

- Built to one file with rolldown: `apps/mcp/dist/server.js` (workspace packages bundled in,
  `@supabase/supabase-js` and the MCP SDK bundled too, so the file runs with plain `node`).
- Claude Desktop config: `{"command": "node", "args": ["<repo>/apps/mcp/dist/server.js"]}`.
- Claude Code: `claude mcp add dcafolio -- node <repo>/apps/mcp/dist/server.js`.
- Logs go to stderr only; stdout is the protocol.

## 6. Testing

- Moved web tests move with their code to `packages/data`, unchanged in assertion.
- `apps/mcp` tool handlers are plain functions `(deps, input) => result`, tested with the
  recording Supabase mock (I/O boundary) and a real `computePortfolio`.
- Required cases: unpriced holding gives `null` value and `hasIncompletePricing: true`; stale
  price reported as `stale`; symbol filter; date filter; limit and `total`; unknown symbol error;
  not-signed-in error; session refresh writes the rotated token; session file mode `0600`;
  password never in the file.
- A protocol test drives the server through the SDK's in-memory transport: `tools/list` names
  the eight tools, all read-only, and `tools/call` returns JSON.
- Not verifiable here: a live Supabase sign-in and a real Claude Desktop connection (marked
  *unverified* in the report).

## 7. Left to the builder

File layout inside `apps/mcp`, the exact JSON key order, and prompt wording.
