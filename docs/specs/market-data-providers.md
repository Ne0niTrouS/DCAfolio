# Market Data Provider Evaluation

First evaluated: **2026-08-20**. Revised: **2026-08-27**. Mutual-fund appendix added:
**2026-12-09**. Gold appendix added and V2 sources decided: **2026-12-10**. Decision owner: DCAfolio (personal project).
Related: [`design.md`](design.md) §9 · [`../../context.md`](../../context.md) §8

## Decision

**DCAfolio reads real Thai SET prices from Yahoo Finance's undocumented chart endpoint, as a risk
the project owner has explicitly accepted.**

This reverses the 2026-08-20 decision, which rejected every candidate and shipped
`MockMarketDataProvider` as the only option. Nothing about the evidence changed — the rejection
rested on the rule *"unauthorized scraping is not permitted"* in `context.md` §8, and the owner
has since decided to relax that rule for this one provider, in writing, knowing the cost. See
`context.md` §8.1.

`MockMarketDataProvider` remains and stays labelled as mock. Reversing this decision is one
secret: `MARKET_DATA_PROVIDER=mock`.

## Criteria (from `context.md` §8)

A provider qualifies for V1 only if **all** of the following are verified, not assumed:

1. Supports Thai SET symbols.
2. Currently available.
3. Free tier sufficient for one person's daily use.
4. API terms permit this use.
5. Personal, non-commercial use is allowed.
6. API-key requirement is understood.
7. No unauthorized scraping involved.

Yahoo satisfies 1, 2, 3 and 6, and **fails 4, 5 and 7**. It is adopted anyway, under §8.1.

## Candidates evaluated

| Provider | Thai SET on the free tier? | Verdict |
| --- | --- | --- |
| **Yahoo Finance** (`query1.finance.yahoo.com/v8/finance/chart/SYMBOL.BK`) | Yes. Verified live 2026-08-27 — see the evidence below. | **Adopted, with accepted risk.** Fails criteria 4, 5 and 7. |
| **Twelve Data** | No. The Basic (free) plan covers **3 exchanges**, described as *"Real-time US equities and ETFs"*, plus forex and crypto, with "global trial symbols" only. | Rejected — free tier does not include the SET. |
| **Finnhub** | No. The free tier is US market data; international coverage requires a paid Premium plan. | Rejected — Thai coverage is behind payment. |
| **Alpha Vantage** | Unverified. The documentation lists suffixes for London, Toronto, XETRA, BSE, Shanghai and Shenzhen, and claims 100,000+ symbols, but **mentions no Thailand / Bangkok / `.BK` suffix anywhere**. | Rejected — coverage cannot be confirmed. |
| **Marketstack** | Unverified, and unsuitable regardless. The free plan is **100 requests/month, end-of-day only**, with commercial use restricted to paid tiers; Thai exchange inclusion is not stated. | Rejected — coverage unconfirmed and the free quota is impractical. |
| **SET official (set.or.th)** | The exchange publishes market data, but the free offering found is an **ESG dataset**, not a quote feed. SET Market Data is a commercial product. | Rejected — V1 must not require a paid SET API. |
| **`UncleEngineer/ThaiStock`** (suggested 2026-08-27) | Moot. Python library, MIT, 31 stars, **last code commit 2022-06-21**. It scrapes `classic.settrade.com` HTML with BeautifulSoup; that host now returns **NXDOMAIN** (`dns.google can't find classic.settrade.com.: Non-existent domain`). | Rejected — the source it depends on no longer exists, it is Python where the Edge Function is Deno, and HTML scraping of settrade fails criterion 7 exactly as Yahoo does. |

## What was verified about Yahoo, and how

Measured 2026-08-27 with `curl` against `query1.finance.yahoo.com`.

| Question | Result |
| --- | --- |
| Does it carry SET symbols? | Yes. `PTT.BK`, `CPALL.BK`, `AOT.BK` all answer `200` with `"exchangeName":"SET"`, `"currency":"THB"`, `"fullExchangeName":"Thailand"`. |
| Is an API key needed? | No. |
| Can several symbols be fetched at once? | **No.** `/v7/finance/quote?symbols=…` answers `401 Unauthorized` without a session crumb. One request per symbol, via `/v8/finance/chart/`. |
| Does it work without a `User-Agent`? | **No.** An otherwise identical request with no `User-Agent` header returns `429 Too Many Requests` on the first call, every time. With a browser `User-Agent` it returns `200`. |
| What does an unknown symbol do? | `404` with `{"chart":{"result":null,"error":{"code":"Not Found",…}}}` — distinguishable from a provider outage. |
| Is the market state knowable? | Yes. `meta.currentTradingPeriod.regular.start`/`.end` give the exchange's own trading window, so open/closed is read rather than guessed from hard-coded hours (which would call a public holiday a trading day). |

## How the risk is contained

- **Server-side only.** `supabase/functions/market-data/index.ts` is the sole caller. The browser
  never touches Yahoo, so no reader's address is exposed and no CORS workaround is needed.
  `isClientResolvable()` in `apps/web/src/features/market-data/provider.ts` keeps the web app
  from ever resolving `yahoo` locally.
- **Held symbols only.** The function reads the symbols that actually appear in `transactions`.
  An unheld stock costs a request and produces a price nothing reads.
- **Cooldown, enforced on the server.** `SYNC_COOLDOWN_MINUTES` (15) is checked against the
  newest cached `captured_at` before the provider is called. A rejected call returns
  `{ skipped: true, retryInMinutes }`. This is deliberately not a disabled button: a browser
  reload loop presses nothing and would otherwise fetch on every page load.
- **Every parse fails to `null`.** `supabase/functions/_shared/yahoo.ts` rejects a payload of the
  wrong shape, a non-`THB` currency (a Thai ticker can collide with a listing elsewhere, and
  recording dollars as baht would corrupt every profit figure downstream), and any price that is
  not a finite positive number. A `null` quote re-publishes the cached price marked stale.
- **Closed-market prices are flagged.** A quote fetched while the SET is shut is the previous
  close however fresh the request was, so it is written with `is_stale = true` and the UI says
  *"cached"*. Tied to Yahoo's reported trading window, not to an age threshold.
- **Float repair, not rounding away precision.** Yahoo stores prices as 32-bit floats, so a clean
  ฿1.30 arrives as `1.2999999523162842`. The SET's smallest tick is ฿0.01, which makes two
  decimals the correct representation rather than a loss.

The parsing is pure and lives in `_shared/yahoo.ts` precisely so it can be tested: the Edge
Function itself cannot be run by Vitest, and `supabase/tests/yahoo.test.ts` exercises the parts
that can get the numbers wrong against a recorded payload. That recording is also the limit of
those tests — if Yahoo changes shape they will keep passing while production degrades to cached
prices, which is the intended failure, not a silent wrong answer.

## Consequences

- The dashboard, stock detail and position list all render correctly with **no price at all**:
  invested amount, share count and average cost remain available, and price-dependent figures
  show `—`. This path is covered by tests and is what a Yahoo outage looks like.
- The market strip names the provider and the capture age, shows a *Cached* badge for anything
  stale, and reports what each refresh actually achieved — a refresh that fetched nothing must
  not read like one that worked.
- With `MARKET_DATA_PROVIDER=mock`, `getMarketStatus()` returns `unknown`. A mock cannot know
  whether the SET is open.
- Known gap: the cooldown counts from the newest cached row, so a user whose cache is completely
  empty *and* whose provider is failing has nothing to count from and can retry freely. Closing
  it properly needs a request-log table, which is a schema change and outside V1 scope.

## Re-evaluation triggers

Revisit if any of the following becomes true:

- **Yahoo stops answering, changes shape, or blocks the requests.** The expected symptom is every
  price going stale at once and `syncFailed` on the strip. Fall back with
  `MARKET_DATA_PROVIDER=mock`.
- The owner withdraws the §8.1 acceptance.
- A provider documents Thai SET coverage on a free tier with terms permitting personal use —
  which would remove the reason to accept this risk at all.
- The owner accepts a paid data plan (an explicit scope and cost decision — see `CLAUDE.md` §3.3).
- SET publishes a free quote API for personal use.

## Appendix: SEC Open API, evaluated for mutual-fund NAV

Measured **2026-12-09**. **This is an evaluation, not a decision.** Mutual funds are out of V1
scope (`CLAUDE.md` §3.2) and nothing here is implemented. It is recorded because the evidence
has a shelf life: endpoints, quotas and publication times change, and the next person to ask
"can DCAfolio track a fund?" should not have to measure this again from nothing.

Prompted by a request to support `SCBS&P500A`, an SCB feeder fund tracking the S&P 500.

### What is live

The developer portal that every third-party library points at — `api-portal.sec.or.th` — no
longer resolves. The current service is `api.sec.or.th`, documented at
[SEC Open Data](https://secopendata.sec.or.th/sec-open-apis).

| Question | Result |
| --- | --- |
| Is the NAV endpoint real? | Yes. `GET /v2/fund/daily-info/nav` answers `401` with *"Access denied due to missing subscription key"*, while an invented path answers `404 {"message":"Resource not found"}`. The gateway routes it; only the key is missing. |
| Can a fund be found by its abbreviation? | Yes. `GET /v2/fund/general-info/profiles?project_info=…` matches `proj_abbr_name` as a partial search and returns `proj_id` in the form `{Type}{ID}_YYYY`. Live funds are those with `fund_status` of `IPO` or `Registered`. |
| How is a key supplied? | Header `Ocp-Apim-Subscription-Key`. Self-service: register, then Profile → Subscriptions → Subscribe. |
| How often does the data change? | Twice a day. The overview states the API's data is updated at **09:30 and 17:30**. |
| What is the quota? | 5,000 calls per 300 seconds across all products, with a documented `421` for throttling and advice to leave ≥16 ms between requests. |

### What the NAV response carries

`items[]` holds `proj_id`, `nav_date`, `fund_class_name` (`"main"` when the fund has no unit
classes), `net_asset`, `last_val` (NAV per unit), `unique_id`, `last_upd_date` — and, separately,
`sell_price` and `buy_price`.

Those last two matter more than they look. A fund is bought at `sell_price` and redeemed at
`buy_price`, and the two are not the same number. Valuing a holding at `last_val` would overstate
what the position is actually worth on exit, in exactly the way quoting a gold shop's selling
price back to its owner would. `Quote` in `packages/shared/src/market-data.ts` carries a single
`price`, which is sufficient for a SET listing and is not sufficient here.

### Against the `context.md` §8 criteria

| Criterion | Yahoo | SEC Open API |
| --- | --- | --- |
| 1. Covers the instrument needed | Yes (SET) | Yes (Thai mutual funds) |
| 2. Currently available | Yes | Yes — measured |
| 3. Free tier sufficient for one person | Yes | Yes — 5,000 / 300 s |
| 4. Terms permit this use | **No** | Yes |
| 5. Personal use allowed | **No** | Yes |
| 6. API-key requirement understood | Yes | Yes |
| 7. No unauthorized scraping | **No** | Yes — official, documented |

SEC Open Data states that its data is open to everyone free of charge, for commercial and
personal use alike. The only restriction found in the
[website policy](https://www.sec.or.th/TH/Pages/Footer/WebsitePolicy.aspx) concerns reuse of the
SEC's name and logo, which requires prior written consent and which DCAfolio has no reason to do.

This is the first candidate to pass all seven criteria. Yahoo fails three and is in use only
under the explicit acceptance recorded in `context.md` §8.1.

### Measured with a key (2026-12-10)

The owner obtained a subscription key; these were checked against the live API.

| Question | Result |
| --- | --- |
| Is `SCBS&P500A` in the data? | Yes: `proj_id` `M0643_2555`, `fund_class_name` `SCBS&P500A`, one of nine classes of `SCBS&P500FUND`. `SCBNDQ(A)` is `M0311_2564`, one of eight classes of `SCBNDQ`. Both *ชนิดสะสมมูลค่า*. |
| Request parameters | `proj_id`, `fund_class_name`, `start_nav_date` and `end_nav_date` as `YYYY-MM-DD` are accepted. `nav_date`, `start_date`/`end_date` are rejected with 400; `YYYYMMDD` dates give 500. |
| Empty window | `204` with an empty body. |
| Paging | 100 rows a page, oldest first, with `next_cursor`. Without `fund_class_name`, a nine-class fund's first page is its oldest days. |
| NAV precision | Four decimals (`35.9581`, `14.7345`). |
| How current? | Normally the NAV for day *T* appears at about 00:01 on *T*+2. **On 2026-12-10 the newest NAV of every fund checked was 2026-11-25**, last updated 2026-11-27 — fifteen days behind, apparently a pause on the SEC's side. |

Consequences, made in Phase 28: a 45-day request window, the class filter on every request, and
an explicit 204. Staleness is not relaxed: while the SEC is behind, funds read as out of date,
which is true. Recorded responses are in `supabase/tests/fixtures/`.

### What adopting it would cost

Not a provider swap. The blocking constraints are the `market = 'SET'` check on `stocks`, the
unconditional `.BK` suffix in `yahooSymbol()`, the `THB`-only currency guard, the two-decimal
`toPriceString()`, and the assumption in `supabase/functions/market-data/index.ts` that one
trading window describes an entire batch. Staleness is the deepest of them: `staleFromMarketState()`
treats anything but an open exchange as stale, and a fund has no trading window at all, so every
NAV would be flagged forever and the indicator would stop meaning anything.

Separately, and independent of any API: a fund purchase is placed in baht before the unit count is
known, which the `shares > 0` constraint on `transactions` does not allow. That is a product
decision, not a data-source one.

## Appendix: V2 decision (2026-12-10)

The owner chose the sources for V2: Thai stocks stay on **Yahoo**; mutual funds use the **SEC
Open API** above, valued at NAV (`last_val`) for now; gold uses **Hua Seng Heng**, evaluated
below. US stocks, ETFs, crypto and exchange rates are deferred, so no provider for them is chosen.

## Appendix: Hua Seng Heng gold price API

Measured **2026-12-10** with `curl` from a cloud session.

| Question | Result |
| --- | --- |
| Is there an API rather than a page to scrape? | Yes. `GET https://apicheckprice.huasengheng.com/api/Values/GetPriceSeacon` (also on `apicheckpricev3.`) answers `200 application/json`. An ASP.NET help page lists it at `/Help`. |
| Is a key or a browser `User-Agent` needed? | No to both — plain `curl` gets `200`. |
| What does it carry? | `Bid965` / `Ask965` (Hua Seng Heng's own 96.5% bar price), `BidAssociation` / `AskAssociation` (the Gold Traders Association price), each with its own `LastUpdate…` timestamp, plus `IsHoliday`. Numbers, not strings. Sample: `BidAssociation 60500`, `AskAssociation 60700`, `LastUpdateAssociation 2026-12-10T09:54:51.687`. |
| Unit and currency | Baht per baht-weight of 96.5% gold bar. Not stated by the API; matches the published prices. |
| History | **None.** Only the current price. History is whatever DCAfolio records daily; earlier days need manual entry. |
| Market state | `GET /api/Values/GetMarketStatus` → `{"MarketStatus":"ON"}`. |
| `robots.txt` | `Disallow: */?orderby=` only. |
| CORS | `Access-Control-Allow-Origin: *` — irrelevant, since only the Edge Function calls it. |

Against the criteria: available ✅, free ✅, key understood ✅ (none), no HTML scraping ✅ — but
**terms ❌ and personal use ❌**. The site's terms
(`https://www.huasengheng.com/terms-condition/`) state that content *"ไม่อาจจะกระทำซ้ำ ดัดแปลง
แก้ไข จำแนกแจกจ่าย หรือตีพิมพ์โดยบุคคลใด ๆ ไม่ว่าเพื่อวัตถุประสงค์ใด โดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษร
จากบริษัท"*, and the endpoint is not offered for outside use. **Adopted as an accepted risk**
(`context.md` §8.2): server-side only, held assets only, once a day, never republished, with
manual entry as the fallback.

## Appendix: SCBAM NAV file (Phase 31)

Measured **2026-12-14** with `curl` from a cloud session.

| Question | Result |
| --- | --- |
| Is there an API? | No documented one. The site's pages are static; `assets/common.js` loads JSON from `funddata/`. Per fund: `GET https://www.scbam.com/funddata/navinc/NAVINC_<code>.json` → `200 application/json`, where `<code>` is the class name without `&` (`SCBSP500A`, `SCBNDQ(A)`). |
| Key or `User-Agent` needed? | Neither. |
| What does it carry? | Every NAV day since the class began (1,293 rows for SCBS&P500A): `AsOfDate` (`/Date(<epoch ms>)/`, Bangkok midnight), `Portfolio` (class name), `NAV_U` (NAV per unit), `NAV` (net assets), `Bid`, `Offer`. |
| How fresh? | Newest row 2026-12-09 on 2026-12-14 (the SEC: 2026-12-08). `Last-Modified` 04:02 Bangkok time. `NAV_U` 36.2868 matched the SCB app's value for 689.5644 units exactly. |
| Terms | Use, reproduction, download or publication **for commercial purposes** needs written permission. |

Against the criteria: available ✅, free ✅, no key ✅, JSON rather than HTML ✅ — but not offered
as an API and the terms do not grant use. **Adopted as an accepted risk** (`context.md` §8.5), as
a second source beside the SEC, for SCBAM funds only.

## Sources

- [Twelve Data pricing](https://twelvedata.com/pricing)
- [Finnhub pricing](https://finnhub.io/pricing) and
  [Finnhub API documentation](https://finnhub.io/docs/api)
- [Alpha Vantage API documentation](https://www.alphavantage.co/documentation/)
- [Marketstack product page](https://marketstack.com/product)
- [The Stock Exchange of Thailand](https://www.set.or.th/en/home)
- [`UncleEngineer/ThaiStock`](https://github.com/UncleEngineer/ThaiStock)
- [SCBAM fund information: SCBS&P500A](https://www.scbam.com/en/fund/default/fund-information/scbs-p500a)
  and [terms of use](https://www.scbam.com/terms)
- [Hua Seng Heng price API help](https://apicheckprice.huasengheng.com/Help) and
  [terms of use](https://www.huasengheng.com/terms-condition/)
- [SEC Open Data](https://secopendata.sec.or.th/) and its
  [developer guide](https://secopendata.sec.or.th/sec-open-apis)
- Yahoo Finance: no published API documentation exists. Everything in the table above was
  measured directly, which is itself part of the risk being accepted.
