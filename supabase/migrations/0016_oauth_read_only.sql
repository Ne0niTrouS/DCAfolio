-- ---------------------------------------------------------------------------
-- OAuth tokens read, never write
-- ---------------------------------------------------------------------------
--
-- Claude connects to DCAfolio through Supabase Auth's OAuth 2.1 server and
-- holds a token for the owner. The MCP tools only read, but the token itself
-- would let anyone holding it write through PostgREST. Supabase puts the
-- OAuth client's id in such a token (`client_id`); a browser session has none.
-- These RESTRICTIVE policies sit on top of the owner policies of 0003 and
-- 0010: a write must pass both, so a token with a client_id can read its
-- owner's rows and change nothing.
--
-- Without that claim the condition is always true, so a browser session is
-- unaffected, and on a project where OAuth is off nothing changes at all.

create policy transactions_insert_not_oauth on public.transactions
  as restrictive for insert to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy transactions_update_not_oauth on public.transactions
  as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy transactions_delete_not_oauth on public.transactions
  as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy dividends_insert_not_oauth on public.dividends
  as restrictive for insert to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy dividends_update_not_oauth on public.dividends
  as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy dividends_delete_not_oauth on public.dividends
  as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy profiles_insert_not_oauth on public.profiles
  as restrictive for insert to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);

create policy profiles_update_not_oauth on public.profiles
  as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

create policy profiles_delete_not_oauth on public.profiles
  as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
