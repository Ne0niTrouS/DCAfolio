# Security Review — DCAfolio V1

Performed: **2026-08-20** (Phase 11, Task 11.2). Re-run this review before every release.
Related: [`../../CLAUDE.md`](../../CLAUDE.md) §6 · [`design.md`](design.md) §12

## Summary

| Check | Result |
| --- | --- |
| RLS enabled on every user-data table | ✅ |
| Per-command policies on private tables | ✅ |
| Cross-user access blocked (tested) | ✅ |
| Client cannot write shared reference data | ✅ |
| No client-supplied `user_id` trusted | ✅ |
| No secrets in the browser bundle | ✅ |
| No `.env` tracked by git | ✅ |
| Dependency vulnerabilities | ✅ 0 (`npm audit`) |

## 1. Row Level Security

RLS is enabled on all four tables:

```
alter table public.profiles      enable row level security
alter table public.stocks        enable row level security
alter table public.transactions  enable row level security
alter table public.market_prices enable row level security
```

Policies:

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| `profiles` | own | own | own | own |
| `transactions` | own | own | own | own |
| `stocks` | any authenticated | — | — | — |
| `market_prices` | any authenticated | — | — | — |

"Own" means `user_id = (select auth.uid())`. UPDATE carries both `USING` and `WITH CHECK`, so a
row cannot be reassigned to another user mid-update.

`stocks` and `market_prices` deliberately have **no** client write policy: with RLS enabled and
no permissive policy, every client write is denied. Both are written server-side only — by
migration, or by the `market-data` Edge Function using the service role, which bypasses RLS.

Grants follow least privilege: everything is revoked from `anon` and `authenticated`, then only
the needed commands are granted back.

## 2. Cross-user access (tested)

`supabase/tests/rls.test.ts` applies the real migrations to an in-process Postgres and runs as
the `authenticated` role with `auth.uid()` resolved from a session setting — the same mechanism
Supabase uses. As a second user it verifies:

- SELECT of another user's transaction returns **0 rows**
- UPDATE of another user's transaction affects **0 rows**, and the original value is unchanged
- DELETE of another user's transaction affects **0 rows**, and the row survives
- INSERT claiming another user's `user_id` is **rejected** by the RLS policy
- omitting `user_id` defaults it to the caller's own identity
- a client INSERT into `stocks` or `market_prices` is **rejected**
- another user's `profiles` row is invisible, and creating one for someone else is rejected

27 database tests pass.

## 3. Client-supplied identity

`apps/web/src/features/transactions/mutations.ts` never sends a `user_id`. The column defaults
to `auth.uid()` and the INSERT policy checks it, so ownership is the database's decision.
A test asserts the insert payload has no `user_id` property.

## 4. Secrets

- `git ls-files | grep -i '\.env'` returns only `.env.example`. No `.env` is tracked.
- `grep -rn 'service_role\|SERVICE_ROLE'` over `apps/` and `packages/` returns nothing. The
  service-role key exists only in `supabase/functions/market-data/index.ts`, read from
  `Deno.env`, which never reaches a browser.
- The only `VITE_` variables are `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
  `VITE_MARKET_DATA_PROVIDER`. All three are public by design; the anon key grants nothing on
  its own because RLS is the authorization boundary.
- The built bundle was scanned for secret-shaped strings (`eyJ…` JWTs, `sb_secret_…`,
  `service_role`, `sk_live_…`, PEM private keys). **No matches.**

## 5. Application-level handling

- Auth failures are mapped to generic sentences; raw provider errors are never rendered.
- A failed sign-in does not disclose which field was wrong, and the password-reset confirmation
  does not disclose whether an address is registered.
- Data errors are mapped from constraint names to the same rules the form states, so a rejected
  write never surfaces a Postgres error string.
- Exports are built from the RLS-filtered query, so they can only contain the user's own rows.

## 6. Dependencies

`npm audit` reports **0 vulnerabilities** (with and without dev dependencies).

The `xlsx` (SheetJS) package named in the original design was **rejected** during Phase 9: its
npm build is abandoned at 0.18.5 with two unfixed high-severity advisories (prototype pollution,
ReDoS). `write-excel-file` (MIT, maintained, write-only) is used instead.

## 7. Open items

- **Nothing has been verified against a live Supabase project.** RLS is proven at the SQL layer
  in PGlite; end-to-end verification through GoTrue and PostgREST happens in Phase 12.
- The `market-data` Edge Function has never been deployed or executed.
- No penetration testing or automated dependency monitoring is configured. For a single-user
  personal project that is a considered trade-off, not an oversight.

## 8. V2 review (2026-12-10, Phase 23)

Re-run over the V2 changes (migrations 0008–0010, the `market-data` and `manual-price` Edge
Functions, dividends, the dashboard and export). Fixed in Phase 23:

| Finding | Severity | Fix |
| --- | --- | --- |
| `market-data` ran for any valid project JWT, and the anon key is one — published in the bundle. Anyone could make it call the price sources, spend the SEC quota and write the sync log (cooldown-limited). | Medium | The function verifies the caller's token and answers 401 without a signed-in user. |
| A failure reading holdings returned the key variable's name and the Postgres error code to the caller. | Low | Both stay in the function log; the reply names only the stage. |
| `react-router` 7.18.2 carried a high and a moderate advisory. | Low here (SPA, no SSR) | Patch update to 7.18.7; `npm audit --omit=dev` reports 0. |
| Reads stopped silently at PostgREST's 1,000-row limit — price history first, dropping the newest prices. | Correctness | Every list read is paged and ordered by id last, in the app and in `market-data`. |
| "Not in the future" used the database's UTC `current_date`, refusing today's date between 00:00 and 07:00 in Bangkok. | Correctness | `public.bangkok_date()` (migration `0011`) in both constraints. |
| The first price of an asset passed the change band unchecked; a wrong one would lock out every correct price after it. | Correctness | An absolute range per asset class, applied to synced and typed prices. |

Accepted for a single-user deployment, and to revisit before any second user exists:

- `market_prices`, `latest_market_prices` and `price_sync_logs` are readable by every signed-in
  user; with several users they would reveal which assets others hold.
- A typed price records no author.
- A `dividends` row is not required by the database to name an asset the owner holds (the form
  requires it); the effect is limited to the owner's own figures.
- A run that is killed mid-way leaves its sync-log row at `running`.
- Dev-only tooling (vitest's mocker, brace-expansion) carries advisories; `npm audit fix` fails
  on them with an internal npm error. Nothing from them ships in the bundle.

## 9. Second V2 review (2026-12-10, Phase 24)

| Finding | Severity | Fix |
| --- | --- | --- |
| `config.toml`'s `enable_signup = false` does not reach the hosted project, where sign-up is on by default; the runbook said otherwise. A stranger's account could record a purchase and write a manual price the owner sees, call sync, and read which assets are held. | High (until sign-up is confirmed off) | Runbook Step 4 now switches sign-up off and verifies it with a probe request. Both functions admit only `OWNER_USER_ID` and refuse everyone without it. |
| No Content-Security-Policy; Cloudflare Pages sent no security headers at all. The session lives in localStorage. | Medium | Identical CSP from `_headers` and `web.config` (own scripts/styles only, network to Supabase only, no framing); Cloudflare also gets nosniff, DENY, referrer policy and HSTS. Checked in headless Chromium on the signed-out pages. |
| Password policy left at the hosted default (6 characters). | Low | Runbook Step 4 raises it. Dashboard-only; cannot be set from the repository. |
| Two simultaneous syncs both passed the cooldown. A killed run left its log row `running` for ever. | Low | Partial unique index allows one running sync (migration `0012`); runs stuck over ten minutes are closed as failed. |

Still accepted for a single-owner deployment: shared price and sync-log tables readable by any
signed-in account (now only the owner can create content in them, and sign-up is off), typed
prices carry no author, and dev-only tooling advisories.

## 10. Third V2 review (2026-12-10, Phase 25)

The owner has switched sign-up off in the hosted dashboard (to confirm with the probe request in
the runbook, Step 4). Remaining findings, all low, fixed:

| Finding | Fix |
| --- | --- |
| Table privileges depended on the project's default grants, which vary. Under generous defaults anon kept every privilege on `latest_market_prices` (harmless only because the view runs as the caller) and service_role would have kept DELETE on transactions and access to profiles and dividends. The test database could not show it. | Migration `0013` clears every API-role privilege in `public` and grants the exact set; anon gets nothing on future tables. The test database now grants everything by default, and `grants.test.ts` asserts the full matrix. |
| The query cache outlived sign-out; another account signing in to the same tab would see the previous account's figures until a refetch. | `AuthProvider` clears the cache when the signed-in user changes. |
| The functions imported `jsr:@supabase/supabase-js@2`, resolved afresh at every deploy. | Pinned to `npm:@supabase/supabase-js@2.112.3`, the version the typecheck uses; a test keeps them equal. |

Still accepted: typed prices carry no author. (Dev-only tooling advisories were cleared in Phase 30.)

## 11. Fourth V2 review (2026-12-10, Phase 26)

| Finding | Severity | Fix |
| --- | --- | --- |
| `/reset-password` changed the password for any signed-in session, without the current password or a reset link. Whoever had the session — an unlocked device left signed in — could take the account. | Low–medium | The form appears, and `updatePassword` works, only in a recovery session: after a reset-email link (its `type=recovery` hash, or Supabase's `PASSWORD_RECOVERY` event) and until the new password is saved or the user signs out. Server side, the runbook turns on *Secure password change*; `config.toml` sets it locally. |
| The reset form accepted 8 characters while the runbook sets a 12-character policy, so 8–11 passed the form and failed at the server. | Low | The form asks for 12. |

No other finding. Optional hardening outside V2 scope, for the owner to decide: TOTP two-factor
(supported by Supabase on the free tier) and session time-boxing (a paid Supabase feature).

## 12. Fifth V2 review (2026-12-10, Phase 27)

| Finding | Severity | Fix |
| --- | --- | --- |
| Phase 26's recovery check trusted the URL hash `type=recovery` and supabase-js's `PASSWORD_RECOVERY` event, which supabase-js raises from that same hash. Anyone holding a session could open `/reset-password#type=recovery` and change the password, server-side *Secure password change* permitting. | Low (server setting is the real guard) | Recovery is read from the access token's signed `amr` claim (`recovery`), within fifteen minutes of following the link and once per link. |

**Assumption to confirm after deploy**: that the project's tokens carry `amr: [{ method: "recovery", … }]`
for a reset-link session. It is how Supabase Auth records the method, but it is checked here only
against tokens built in tests; the reset-email round trip on the live project settles it. If it
does not hold, the reset form will refuse every change — safe, and visible at once.

No other finding. Further code review is unlikely to find much before the deploy; the open
items are the dashboard settings and live checks in the runbook.

## 13. MCP servers (2026-12-18, Phases 37–40)

| Surface | Protection |
| --- | --- |
| Local stdio server | Reads with the anon key and the owner's own session; RLS decides. The session file holds no password, is mode 0600 and written atomically. No service-role key anywhere in `apps/mcp` or `api/` (checked by grep in the phase gate). |
| Remote `/api/mcp` | Every request needs a bearer token that Supabase Auth verifies (`auth.getUser`) before any tool runs; a missing or refused token gets 401 with RFC 9728 metadata. The same token carries every query, so RLS applies as for the browser. Stateless: nothing is kept between requests. |
| Consent | Supabase Auth's OAuth 2.1 server issues the tokens; the owner approves on `/oauth/consent`, a protected route. Sign-up stays off, so the flow cannot create an account. With automatic registration anyone can register a client named "Claude", so the page shows where approval returns to and offers **Allow** only when that is `claude.ai` or `claude.com` (found in the final review). |
| Writes | Tools never write. Migration 0016 adds RESTRICTIVE policies refusing inserts, updates and deletes from any token with a `client_id` claim on `transactions`, `dividends` and `profiles`; `manual-price` and `market-data` refuse such tokens with 403. |

**Assumption to confirm after deploy**: that Supabase's OAuth access tokens carry `client_id`.
If they do not, the policies and the function checks are no-ops and the token could write through
PostgREST (the tools still would not). Runbook Step 6d says how to check.

