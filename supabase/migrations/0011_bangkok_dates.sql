-- DCAfolio 0011 — "today" means today in Bangkok (Phase 23)
--
-- The database runs in UTC, so `current_date` is still yesterday between
-- midnight and 07:00 in Bangkok. The app sends dates in Bangkok time, and a
-- purchase or dividend recorded for "today" in those hours was refused as a
-- future date. Thailand keeps UTC+7 all year, so the conversion is exact.

create or replace function public.bangkok_date(at_time timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select (at_time at time zone 'Asia/Bangkok')::date;
$$;

comment on function public.bangkok_date(timestamptz) is
  'Calendar date in Bangkok at the given instant (default: now).';

alter table public.transactions
  drop constraint if exists transactions_purchase_date_not_future,
  add constraint transactions_purchase_date_not_future
    check (purchase_date <= public.bangkok_date());

alter table public.dividends
  drop constraint if exists dividends_pay_date_not_future,
  add constraint dividends_pay_date_not_future
    check (pay_date <= public.bangkok_date());
