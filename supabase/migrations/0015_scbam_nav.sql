-- DCAfolio 0015 — fund NAVs from SCB Asset Management's own site (Phase 31)
--
-- The SEC publishes a fund's NAV a day or more after SCBAM does: on
-- 2026-12-14 the SEC's newest SCBS&P500A NAV was dated 2026-12-08, while
-- scbam.com and the SCB app already showed 2026-12-09. The owner accepted the
-- risk of reading SCBAM's site (context.md §8.5); the SEC stays the official
-- source, and the newer of the two dates is kept.
--
-- amc_nav_code is the fund's file code on scbam.com, the class name without
-- `&` (SCBS&P500A → SCBSP500A). It becomes part of a URL, so it is held to
-- the characters such codes use, and only a fund may carry one.

alter table public.stocks
  add column if not exists amc_nav_code text;

alter table public.stocks
  add constraint stocks_amc_nav_code_format
    check (amc_nav_code is null or amc_nav_code ~ '^[A-Za-z0-9()_-]+$'),
  add constraint stocks_amc_nav_code_funds_only
    check (amc_nav_code is null or asset_class = 'mutual_fund');

comment on column public.stocks.amc_nav_code is
  'Mutual fund only: its NAV file code on scbam.com (NAVINC_<code>.json), '
  'read beside the SEC for a newer NAV. Null for funds of other houses.';

update public.stocks set amc_nav_code = 'SCBSP500A' where symbol = 'SCBS&P500A';
update public.stocks set amc_nav_code = 'SCBNDQ(A)' where symbol = 'SCBNDQ(A)';
