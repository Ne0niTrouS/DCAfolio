-- DCAfolio 0008 — price history by price date, and a sync log (Phase 19)
--
-- A price belongs to a business day. Until now a row only said when DCAfolio
-- captured it, so a second sync on the same day added a second row, a failed
-- sync re-published yesterday's price as a new row, and nothing could say
-- which day a number described. From here on there is at most one price per
-- stock, price date and source; a second sync that day updates it, and a
-- failed sync writes no price at all — it is recorded in price_sync_logs.

-- ---------------------------------------------------------------------------
-- market_prices: price_date and currency
-- ---------------------------------------------------------------------------

alter table public.market_prices add column if not exists price_date date;
alter table public.market_prices add column if not exists currency text;

-- Existing rows are dated by the Bangkok date they were captured on. Thailand
-- has no daylight saving, so this is exact.
update public.market_prices
set price_date = (captured_at at time zone 'Asia/Bangkok')::date
where price_date is null;

-- A failed sync used to copy the previous price into a new row marked stale.
-- Dated by when it was copied, that row would claim to be a later day's price,
-- so it goes. It is recognisable: flagged stale, and the same price as the row
-- before it. A real quote read after the close was flagged stale too; one at a
-- new price is kept, and one at an unchanged price loses nothing by going.
delete from public.market_prices mp
using (
  select
    id,
    is_stale,
    price,
    lag(price) over (partition by stock_id, provider order by captured_at) as previous_price
  from public.market_prices
) ordered
where mp.id = ordered.id
  and ordered.is_stale
  and ordered.previous_price = ordered.price;

-- One row per stock, day and source: the last one captured that day.
delete from public.market_prices mp
using (
  select
    id,
    row_number() over (
      partition by stock_id, price_date, provider
      order by captured_at desc, id desc
    ) as rank
  from public.market_prices
) ranked
where mp.id = ranked.id
  and ranked.rank > 1;

-- What remains is real; staleness is now judged by price_date when read.
update public.market_prices set is_stale = false where is_stale;

update public.market_prices set currency = 'THB' where currency is null;

alter table public.market_prices
  alter column price_date set default ((now() at time zone 'Asia/Bangkok')::date),
  alter column price_date set not null,
  alter column currency set default 'THB',
  alter column currency set not null;

alter table public.market_prices
  add constraint market_prices_currency_thb_only check (currency = 'THB'),
  add constraint market_prices_one_per_day unique (stock_id, price_date, provider);

comment on column public.market_prices.price_date is
  'Business day the price describes (Bangkok). Staleness is judged from this, not captured_at.';
comment on column public.market_prices.currency is
  'THB only until a later scope approves another currency.';
comment on column public.market_prices.is_stale is
  'Kept for compatibility. Nothing writes true since 0008: a failed sync writes no price.';
comment on table public.market_prices is
  'Price history: one row per stock, price date and source. Written only by the '
  'market-data Edge Function; never presented to the user as real-time.';

create index if not exists market_prices_stock_date_idx
  on public.market_prices (stock_id, price_date desc, captured_at desc);

-- Latest price per stock: the newest price date, then the newest capture. A
-- backfilled older day must never displace a newer one.
create or replace view public.latest_market_prices
with (security_invoker = true)
as
select distinct on (mp.stock_id)
  mp.stock_id,
  s.symbol,
  mp.price,
  mp.provider,
  mp.captured_at,
  mp.is_stale,
  mp.price_date,
  mp.currency
from public.market_prices mp
join public.stocks s on s.id = mp.stock_id
order by mp.stock_id, mp.price_date desc, mp.captured_at desc;

-- A second sync on the same day updates that day's row.
grant update on public.market_prices to service_role;

-- ---------------------------------------------------------------------------
-- price_sync_logs
-- ---------------------------------------------------------------------------

create table if not exists public.price_sync_logs (
  id            uuid primary key default gen_random_uuid(),
  provider      text not null,
  started_at    timestamptz not null default now(),
  completed_at  timestamptz,
  status        text not null,
  total_assets  integer not null default 0,
  success_count integer not null default 0,
  failed_count  integer not null default 0,
  error_message text,
  constraint price_sync_logs_status_known
    check (status in ('running', 'success', 'partial', 'failed', 'skipped')),
  constraint price_sync_logs_counts_non_negative
    check (total_assets >= 0 and success_count >= 0 and failed_count >= 0),
  constraint price_sync_logs_provider_not_blank check (length(btrim(provider)) > 0)
);

comment on table public.price_sync_logs is
  'One row per market-data run. Written only by the Edge Function; it holds no '
  'user data, so any signed-in user may read it.';

create index if not exists price_sync_logs_started_idx
  on public.price_sync_logs (started_at desc);

alter table public.price_sync_logs enable row level security;

create policy price_sync_logs_select_authenticated on public.price_sync_logs
  for select to authenticated
  using (true);

revoke all on public.price_sync_logs from anon, authenticated;
grant select on public.price_sync_logs to authenticated;
grant select, insert, update on public.price_sync_logs to service_role;
