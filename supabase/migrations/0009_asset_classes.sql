-- DCAfolio 0009 — asset classes (Phase 20)
--
-- V2 tracks more than SET stocks: Thai mutual funds and gold bar 96.5%, all in
-- baht. Rather than a second register beside `stocks`, the existing one learns
-- what kind of asset each row is, what its quantity is counted in, and what
-- the price source calls it. `transactions.shares` keeps its name and means
-- "quantity received" for every class; quantity × price is the same sum for
-- all three, so the calculation engine does not change.
--
-- The table keeps its name: renaming it would touch every query, policy and
-- grant for no change in behaviour.

alter table public.stocks
  add column if not exists asset_class text not null default 'thai_stock',
  add column if not exists unit text not null default 'share',
  add column if not exists currency text not null default 'THB',
  add column if not exists provider_symbol text;

-- V1's gate was market = 'SET'. V2 widens it to exactly the three classes in
-- scope; a US listing or a coin is still refused here.
alter table public.stocks drop constraint if exists stocks_market_set_only;

alter table public.stocks
  add constraint stocks_market_known check (market in ('SET', 'FUND', 'GOLD')),
  add constraint stocks_asset_class_known
    check (asset_class in ('thai_stock', 'mutual_fund', 'gold')),
  add constraint stocks_unit_known check (unit in ('share', 'unit', 'baht_weight')),
  add constraint stocks_currency_thb_only check (currency = 'THB'),
  -- One market and one unit per class, so a fund can never be priced as a SET
  -- listing or gold counted in shares.
  add constraint stocks_class_consistent check (
    (asset_class = 'thai_stock' and market = 'SET' and unit = 'share')
    or (asset_class = 'mutual_fund' and market = 'FUND' and unit = 'unit')
    or (asset_class = 'gold' and market = 'GOLD' and unit = 'baht_weight')
  );

comment on column public.stocks.asset_class is 'thai_stock · mutual_fund · gold';
comment on column public.stocks.unit is
  'What transactions.shares counts for this asset: share · unit · baht_weight.';
comment on column public.stocks.provider_symbol is
  'What the price adapter asks for. Thai stock: null (the symbol is used). '
  'Mutual fund: SEC proj_id and fund class, e.g. M0000_2560:main. '
  'Gold: which published price, association-bid.';
comment on table public.stocks is
  'Asset register: Thai SET stocks, Thai mutual funds and gold. Shared, '
  'read-only for clients, grown by migration.';

-- Gold bar 96.5%, held in baht-weight and valued at the Gold Traders
-- Association buying price — what a shop pays when the owner sells
-- (context.md §8.2).
insert into public.stocks (symbol, name_th, market, asset_class, unit, provider_symbol)
values ('GOLD965', 'ทองคำแท่ง 96.5%', 'GOLD', 'gold', 'baht_weight', 'association-bid')
on conflict (symbol) do nothing;

-- Mutual funds are added once their SEC proj_id has been confirmed with a live
-- subscription key, in a later migration of this form:
--
--   insert into public.stocks (symbol, name_th, market, asset_class, unit, provider_symbol)
--   values ('SCBS&P500A', '<name from the SEC profile>', 'FUND', 'mutual_fund', 'unit',
--           '<proj_id>:<fund_class_name>')
--   on conflict (symbol) do nothing;

-- The latest-price view carries each asset's class, because how old a price
-- may be depends on it: a fund's NAV is published a business day after the
-- date it describes, so it may trail one day further than a stock's close.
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
  mp.currency,
  s.asset_class
from public.market_prices mp
join public.stocks s on s.id = mp.stock_id
order by mp.stock_id, mp.price_date desc, mp.captured_at desc;
