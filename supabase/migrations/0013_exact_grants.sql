-- DCAfolio 0013 — the exact table privileges, whatever the platform defaulted (Phase 25)
--
-- What a hosted project grants on new tables varies: this project granted
-- service_role nothing (0006), others grant every API role everything. Each
-- migration so far revoked and granted table by table, which left gaps that
-- only show under generous defaults — anon kept every privilege on the
-- latest_market_prices view, and service_role would have kept DELETE on
-- transactions. Rather than patch each, every privilege is cleared and the
-- exact set is granted again, so the result no longer depends on the defaults.
-- supabase/tests/grants.test.ts checks it against the most generous case.

revoke all on all tables in schema public from anon, authenticated, service_role;

-- The signed-in owner, through RLS.
grant select, insert, update, delete on public.profiles     to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.dividends    to authenticated;
grant select on public.stocks               to authenticated;
grant select on public.market_prices        to authenticated;
grant select on public.latest_market_prices to authenticated;
grant select on public.price_sync_logs      to authenticated;

-- The Edge Functions. service_role bypasses RLS, so these grants are all that
-- limits it: read holdings and the register, write prices and the sync log.
grant select on public.transactions          to service_role;
grant select on public.stocks                to service_role;
grant select, insert, update on public.market_prices   to service_role;
grant select on public.latest_market_prices  to service_role;
grant select, insert, update on public.price_sync_logs to service_role;

-- anon gets nothing, now or on tables created by later migrations.
alter default privileges in schema public revoke all on tables from anon;
