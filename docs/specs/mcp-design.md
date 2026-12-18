# DCAfolio — Local MCP Server Design

Status: local and remote servers approved by the owner 2026-12-18; built in Phases 35–38 · Scope: [`CLAUDE.md`](../../CLAUDE.md) §3.5 ·
Plan: [`2026-12-18-local-mcp-plan.md`](../plans/2026-12-18-local-mcp-plan.md)

---

## 1. Intent

The owner wants Claude to read their DCAfolio portfolio and analyse it, without exporting a file
and pasting it into a chat: Claude Desktop and Claude Code through a local server, and Claude Duet
(a cloud agent on the web, mobile and Mac that uses the connectors of the owner's Claude account)
through a remote one (§8). Every figure Claude sees must be the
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

---

## 8. Remote server (for Claude Duet and claude.ai)

### 8.1 Why

Claude Duet runs on Anthropic's cloud, not on the owner's computer, and uses "the memory, skills,
and connectors you've set up in Claude". A local stdio server cannot reach it. A **custom
connector** on the owner's Claude account can: a remote MCP server reachable over the public
internet on port 443, signed into with OAuth. Whether Duet exposes a custom connector with full
features is not documented ("Some connectors … have limited features in Claude Duet"); it is
verified at the end, in claude.ai first and then in Duet.

### 8.2 Approaches considered

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **Vercel Function in this project** (`/api/mcp`), OAuth by **Supabase Auth's OAuth 2.1 server** | Same domain as the web app; no new account; Supabase issues and checks the tokens, so no auth code of ours stores secrets | **Chosen** |
| Supabase Edge Function | Deno, different toolchain from `packages/*` (Node + TS source) | Rejected — the packages would need a Deno build |
| Cloudflare Worker + `workers-oauth-provider` | Mature OAuth library, but a second host and our own token store | Rejected — more moving parts for one user |
| `mcp-handler` (Vercel) | Needs the MCP SDK v2 packages and zod 4 | Rejected — SDK 1.32's `WebStandardStreamableHTTPServerTransport` already serves a Web `Request → Response` handler, one SDK for both servers |
| URL with a secret token, no sign-in | Trivial | Rejected — a leaked URL is the whole portfolio |

### 8.3 Sign-in flow

```
Claude ──► https://dcafolio.vercel.app/api/mcp            401 + WWW-Authenticate (resource_metadata)
Claude ──► /.well-known/oauth-protected-resource          { resource, authorization_servers: [<supabase>/auth/v1] }
Claude ──► <supabase>/.well-known/oauth-authorization-server/auth/v1   (metadata, DCR endpoint)
Claude ──► registers itself (DCR), redirect https://claude.ai/api/mcp/auth_callback
Owner  ──► <supabase>/auth/v1/oauth/authorize → https://dcafolio.vercel.app/oauth/consent?authorization_id=…
           (signs in if needed, sees "Claude wants to read your DCAfolio portfolio", Approve / Deny)
Claude ◄── code → token (PKCE) → calls /api/mcp with Authorization: Bearer <Supabase access token>
```

Owner's one-time settings, documented in the runbook (not code):

- Supabase → Authentication → **OAuth Server**: enable; allow dynamic client registration;
  authorization path `/oauth/consent` on the Site URL `https://dcafolio.vercel.app`.
- Vercel: the project builds from this repository with an empty Root Directory, so `vercel.json`
  and `/api` are seen (today they are not — §8.7).

### 8.4 Consent page (`apps/web`, route `/oauth/consent`)

- Protected route: a signed-out owner goes to `/login` and comes back to the same URL.
- Calls `supabase.auth.oauth.getAuthorizationDetails(authorization_id)`. A redirect answer means
  consent was given before: go there at once. Otherwise show the client name, that access is
  **read-only portfolio data**, and Approve / Deny, which call `approveAuthorization` /
  `denyAuthorization`.
- All text through `t()`, Thai and English. Missing or unknown `authorization_id` → error state.
- CSP unchanged: the page talks only to Supabase.

### 8.5 The endpoint (`api/mcp.js` → code in `apps/mcp/src/http.ts`)

- `api/mcp.js` exports `GET`/`POST`/`DELETE(request: Request): Promise<Response>` — a Vercel
  Function in the Node runtime, importing `apps/mcp/dist/vercel.js`, which `npm run build`
  bundles first (the workspace packages ship TypeScript source Node cannot load). **Stateless**: a new `McpServer` and
  `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`
  per request; no session store, no Redis.
- Token check before anything else: no `Authorization: Bearer` → `401` with
  `WWW-Authenticate: Bearer resource_metadata="https://dcafolio.vercel.app/.well-known/oauth-protected-resource"`.
  The token is verified by Supabase itself (`auth.getUser(token)`); a rejected token → the same
  401. A verified token builds a per-request client with the anon key and
  `Authorization: Bearer <token>`, so every query runs under RLS as the owner.
- The same `createServer` and tool handlers as the local server (§5.3); only the transport and the
  client source differ.
- `api/oauth-protected-resource.ts` answers the RFC 9728 document; `vercel.json` rewrites
  `/.well-known/oauth-protected-resource` to it, ahead of the SPA fallback.
- Server env on Vercel: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (public values; no `VITE_` needed
  at runtime), `MCP_RESOURCE_URL=https://dcafolio.vercel.app/api/mcp`. **No service-role key.**
- No CORS headers: Claude calls from its servers, not from a browser.

### 8.6 Defence in depth

- The OAuth token is a full user token: through PostgREST it could also write. The tools never
  write, but Claude holds the token. Migration 0016 adds `RESTRICTIVE` policies on
  `transactions`, `dividends` and `profiles` for `INSERT/UPDATE/DELETE` that require
  `auth.jwt() ->> 'client_id' IS NULL`, and the `manual-price` and `market-data` functions refuse
  such tokens. Both are no-ops for a token without the claim, so they ship before the claim is
  confirmed on the live project (runbook Step 6d).
- The owner can revoke Claude's access from the consent page's grant list
  (`auth.oauth.listGrants` / `revokeGrant`) or from Claude's connector settings.
- Sign-up stays off (Phase 24 allowlist), so the OAuth flow cannot create a new user.

### 8.7 Prerequisite found on 2026-12-18

The live Vercel deployment serves `/` but answers 404 on `/history` and sends no CSP: it does
not read `vercel.json`, most likely because the project is linked to a Vercel-made copy of the
repository or its Root Directory is `apps/web`. `/api/mcp` would be missing for the same reason,
so this is fixed first.

### 8.8 Testing

- `http.test.ts`: no token → 401 with the `resource_metadata` challenge; rejected token → 401;
  valid token → `tools/list` over the Web transport returns the eight read-only tools, and the
  Supabase client was built with that bearer token (mocked `auth.getUser`, recording client).
- `oauth-protected-resource.test.ts`: the document names the resource and the Supabase issuer.
- `OAuthConsentPage.test.tsx`: shows client name; approve and deny call the right API; an
  already-consented answer redirects; missing id shows the error state; signed-out redirects to
  login and back.
- `security-headers.test.ts`: the `.well-known` rewrite precedes the SPA fallback.
- Database test (PGlite) for §8.6 if the claim exists: an OAuth-claimed JWT can select but not
  insert, update or delete.
- Unverifiable here and reported as such: the live OAuth round trip, claude.ai's connector, and
  Duet.
