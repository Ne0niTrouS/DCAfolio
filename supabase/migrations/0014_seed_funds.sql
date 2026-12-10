-- DCAfolio 0014 — the owner's mutual funds (Phase 28)
--
-- Looked up in the SEC Open API on 2026-12-10 (general-info/profiles):
--
--   SCBS&P500A  M0643_2555  class SCBS&P500A  กองทุนเปิดไทยพาณิชย์หุ้นยูเอส, ชนิดสะสมมูลค่า
--   SCBNDQ(A)   M0311_2564  class SCBNDQ(A)   กองทุนเปิดไทยพาณิชย์ หุ้นยูเอส เอ็นดีคิว, ชนิดสะสมมูลค่า
--
-- Both funds have several classes, and their NAVs differ: provider_symbol
-- names the class held, as the SEC spells it, and the adapter asks for that
-- class only. Valued at NAV per unit (last_val), as the owner decided.

insert into public.stocks (symbol, name_th, market, asset_class, unit, provider_symbol)
values
  ('SCBS&P500A', 'กองทุนเปิดไทยพาณิชย์หุ้นยูเอส ชนิดสะสมมูลค่า', 'FUND', 'mutual_fund', 'unit',
   'M0643_2555:SCBS&P500A'),
  ('SCBNDQ(A)', 'กองทุนเปิดไทยพาณิชย์ หุ้นยูเอส เอ็นดีคิว ชนิดสะสมมูลค่า', 'FUND', 'mutual_fund', 'unit',
   'M0311_2564:SCBNDQ(A)')
on conflict (symbol) do nothing;
