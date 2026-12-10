-- DCAfolio 0010 — dividends (Phase 21)
--
-- A dividend is its own record, not a kind of purchase: it changes income,
-- never the quantity or the cost of a holding, so it must not touch the
-- average-cost figures derived from transactions. The amount is the net cash
-- received, after withholding tax, which is what reached the owner's account.
--
-- Private to its owner exactly as transactions are: RLS on all four commands,
-- identity from auth.uid(), never from the client.

create table if not exists public.dividends (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stock_id   uuid not null references public.stocks (id) on delete restrict,
  pay_date   date not null,
  amount     numeric(18, 2) not null,
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dividends_amount_positive check (amount > 0),
  constraint dividends_pay_date_not_future check (pay_date <= current_date),
  constraint dividends_note_length check (note is null or length(note) <= 200)
);

comment on table public.dividends is
  'Net dividends received, one row per payment. Income only: never changes '
  'quantity or cost.';
comment on column public.dividends.amount is 'Net cash received in THB, after withholding tax.';

create trigger dividends_set_updated_at
  before update on public.dividends
  for each row execute function public.set_updated_at();

create index if not exists dividends_user_date_idx
  on public.dividends (user_id, pay_date desc);

alter table public.dividends enable row level security;

create policy dividends_select_own on public.dividends
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy dividends_insert_own on public.dividends
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy dividends_update_own on public.dividends
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy dividends_delete_own on public.dividends
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.dividends from anon, authenticated;
grant select, insert, update, delete on public.dividends to authenticated;
