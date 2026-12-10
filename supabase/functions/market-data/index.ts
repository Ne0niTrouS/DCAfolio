// DCAfolio — market-data Edge Function (Deno).
//
// The browser never calls a market-data provider directly: the price cache is
// not writable by clients, provider credentials must stay server-side, and a
// browser call would put the reader's own IP and a CORS wall in the way. This
// function is the only writer of public.market_prices.
//
// One price per stock, price date and source (migration 0008): a second sync
// on the same day updates that day's row. When the provider cannot supply a
// quote, or supplies one too far from the last to be believed, nothing is
// written: the previous price stays, the app judges it stale by its own date,
// and the run is recorded in price_sync_logs with what failed and why.
//
// Provider selection is the MARKET_DATA_PROVIDER secret: `yahoo` for real SET
// prices, `mock` for obviously synthetic ones. See
// docs/specs/market-data-providers.md for what accepting `yahoo` costs.

import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  cooldownRemainingMinutes,
  parseMarketState,
  parseQuote,
  quoteUrl,
  REQUEST_USER_AGENT,
  SYNC_COOLDOWN_MINUTES,
  YAHOO_PROVIDER_ID,
  type MarketState,
  type Quote,
} from '../_shared/yahoo.ts';
import {
  bangkokDate,
  daysBefore,
  describeFailures,
  maxChangeFor,
  priceIsPlausible,
  syncStatus,
  type PriceFailure,
} from '../_shared/prices.ts';
import { GOLD_PRICE_URL, GOLD_PROVIDER_ID, parseGoldQuote } from '../_shared/gold.ts';
import {
  NAV_LOOKBACK_DAYS,
  navUrl,
  parseFundSymbol,
  parseNavQuote,
  SEC_KEY_HEADER,
  SEC_PROVIDER_ID,
} from '../_shared/sec.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * Every reply carries CORS headers and a phrase key rather than a raw message.
 *
 * A Postgres error names tables and roles, and the person reading the dashboard
 * can do nothing with it; it belongs in the function log. What reaches the app
 * is a key it can translate — anything else arrives as "something went wrong",
 * which tells nobody anything.
 */
function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

type Batch = {
  quotes: Record<string, Quote | null>;
  marketState: MarketState;
};

interface MarketDataProvider {
  readonly id: string;
  getQuotes(symbols: string[]): Promise<Batch>;
}

/** Deterministic and obviously synthetic. Never presented as a real quote. */
function syntheticPrice(symbol: string): string {
  let hash = 0;
  for (const character of symbol) {
    hash = (hash * 31 + character.charCodeAt(0)) % 100_000;
  }
  const baht = 10 + (hash % 250);
  const satang = hash % 100;
  return `${baht}.${String(satang).padStart(2, '0')}`;
}

const mockProvider: MarketDataProvider = {
  id: 'mock',
  getQuotes(symbols) {
    const now = new Date();
    const capturedAt = now.toISOString();
    const priceDate = bangkokDate(now) ?? capturedAt.slice(0, 10);
    const quotes: Record<string, Quote | null> = {};
    for (const symbol of symbols) {
      quotes[symbol] = {
        symbol,
        price: syntheticPrice(symbol),
        provider: 'mock',
        capturedAt,
        priceDate,
      };
    }
    // A mock cannot know whether the SET is open, and guessing would be a lie.
    return Promise.resolve({ quotes, marketState: 'unknown' });
  },
};

/** Runs `worker` over `items`, never more than `limit` in flight at once. */
async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]!);
    }
  });

  await Promise.all(runners);
  return results;
}

/**
 * Yahoo Finance, one request per symbol.
 *
 * The batch endpoint (`/v7/finance/quote?symbols=...`) answers 401 without a
 * session crumb, so there is no way to ask for several at once. Concurrency is
 * held to 4: enough that a dozen holdings refresh in about a second, low enough
 * not to arrive looking like a scraper.
 */
const yahooProvider: MarketDataProvider = {
  id: YAHOO_PROVIDER_ID,

  async getQuotes(symbols) {
    const now = new Date();
    const quotes: Record<string, Quote | null> = {};
    let marketState: MarketState = 'unknown';

    const payloads = await mapWithLimit(symbols, 4, async (symbol) => {
      try {
        const response = await fetch(quoteUrl(symbol), {
          headers: { 'User-Agent': REQUEST_USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });

        // 404 says the symbol is unknown to Yahoo, which is a fact about that
        // one holding; any other status is a fact about the provider. Both
        // become a null quote, but only the second is worth a log line.
        if (!response.ok) {
          if (response.status !== 404) {
            console.warn(`Yahoo returned ${response.status} for ${symbol}`);
          }
          return { symbol, payload: null };
        }

        return { symbol, payload: (await response.json()) as unknown };
      } catch (error) {
        console.warn(`Yahoo request failed for ${symbol}:`, error);
        return { symbol, payload: null };
      }
    });

    for (const { symbol, payload } of payloads) {
      quotes[symbol] = payload === null ? null : parseQuote(symbol, payload, now);

      // Every SET listing reports the same trading window, so the first
      // readable payload settles it for the whole batch.
      if (marketState === 'unknown' && payload !== null) {
        marketState = parseMarketState(payload, now);
      }
    }

    return { quotes, marketState };
  },
};

/**
 * The privileged key, whichever form this project issues.
 *
 * Supabase has two generations of API keys. Older projects have a legacy JWT in
 * `SUPABASE_SERVICE_ROLE_KEY`; newer ones issue `sb_secret_…` keys and can have
 * the legacy pair disabled, at which point that variable is still injected and
 * still populated but the API rejects it as "Invalid API key" — a failure that
 * looks exactly like a permissions problem and is not one.
 *
 * `SUPABASE_SECRET_KEYS` holds a JSON array when several are live for rotation;
 * any entry works, so the first is taken. The legacy variable stays last so
 * nothing changes for a project that only has that one.
 */
function looksLikeKey(value: unknown): value is string {
  // A legacy key is a JWT; a current one is prefixed. Checking the shape stops
  // a JSON blob being handed to the API as though it were a credential — which
  // fails as "Invalid API key" and reads exactly like a revoked key.
  return typeof value === 'string' && (value.startsWith('sb_secret_') || value.startsWith('eyJ'));
}

function resolveServiceKey(): { key: string; source: string } | null {
  const candidates = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS'];

  for (const source of candidates) {
    const raw = Deno.env.get(source)?.trim();
    if (!raw) continue;
    if (looksLikeKey(raw)) return { key: raw, source };

    // `SUPABASE_SECRET_KEYS` carries JSON — an object on this project, an array
    // elsewhere — so the key is looked for among the values rather than assumed
    // to be at any particular path.
    try {
      const parsed: unknown = JSON.parse(raw);
      const values = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed
          ? Object.values(parsed)
          : [];

      for (const value of values) {
        if (looksLikeKey(value)) return { key: value, source };
        const inner = (value as { api_key?: unknown })?.api_key;
        if (looksLikeKey(inner)) return { key: inner, source };
      }
    } catch {
      // Not JSON either; try the next candidate rather than give up.
    }
  }

  return null;
}

/** A held asset, as the register describes it. */
type HeldAsset = {
  id: string;
  symbol: string;
  assetClass: string;
  providerSymbol: string | null;
};

type ClassResult = {
  quotes: Record<string, Quote | null>;
  /** Symbols whose source has no credentials configured. */
  notConfigured: string[];
  providers: string[];
};

/**
 * Gold, from one request: every gold holding is valued from the same
 * published prices. See context.md §8.2 for the risk this source carries.
 */
async function fetchGold(assets: HeldAsset[], now: Date): Promise<ClassResult> {
  const quotes: Record<string, Quote | null> = {};
  let payload: unknown = null;

  try {
    const response = await fetch(GOLD_PRICE_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) payload = await response.json();
    else console.warn(`Gold price source returned ${response.status}`);
  } catch (error) {
    console.warn('Gold price request failed:', error);
  }

  for (const asset of assets) {
    quotes[asset.symbol] =
      payload === null ? null : parseGoldQuote(asset.symbol, asset.providerSymbol, payload, now);
  }

  return { quotes, notConfigured: [], providers: [GOLD_PROVIDER_ID] };
}

/**
 * Mutual funds: NAV per unit from the SEC Open API, one request per fund over
 * a short window of NAV dates, since NAV is published a business day late.
 */
async function fetchFunds(assets: HeldAsset[], now: Date): Promise<ClassResult> {
  const quotes: Record<string, Quote | null> = {};
  const key = Deno.env.get('SEC_API_KEY')?.trim();

  // Without a key the SEC answers 401 to everything. Saying so names the fix;
  // "no quote" would send the reader looking at the fund.
  if (!key) {
    for (const asset of assets) quotes[asset.symbol] = null;
    return { quotes, notConfigured: assets.map((asset) => asset.symbol), providers: [] };
  }

  const today = bangkokDate(now) ?? now.toISOString().slice(0, 10);
  const start = daysBefore(today, NAV_LOOKBACK_DAYS);

  await mapWithLimit(assets, 2, async (asset) => {
    const fund = parseFundSymbol(asset.providerSymbol);
    if (!fund) {
      console.warn(`${asset.symbol} has no usable SEC proj_id`);
      quotes[asset.symbol] = null;
      return;
    }

    try {
      const response = await fetch(navUrl(fund.projId, start, today), {
        headers: { [SEC_KEY_HEADER]: key, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        console.warn(`SEC returned ${response.status} for ${asset.symbol}`);
        quotes[asset.symbol] = null;
        return;
      }
      quotes[asset.symbol] = parseNavQuote(
        asset.symbol,
        fund.fundClass,
        await response.json(),
        now,
      );
    } catch (error) {
      console.warn(`SEC request failed for ${asset.symbol}:`, error);
      quotes[asset.symbol] = null;
    }
  });

  return { quotes, notConfigured: [], providers: [SEC_PROVIDER_ID] };
}

function resolveProvider(id: string): MarketDataProvider {
  if (id === YAHOO_PROVIDER_ID) return yahooProvider;
  if (id !== 'mock') {
    console.warn(`Unknown market data provider "${id}"; using the mock provider.`);
  }
  return mockProvider;
}

async function handle(request: Request): Promise<Response> {
  // Secrets stay server-side. The service-role key bypasses RLS, which is why
  // it must never be exposed to a browser or placed in a VITE_ variable.
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const service = resolveServiceKey();
  const providerId = Deno.env.get('MARKET_DATA_PROVIDER') ?? 'mock';

  if (!supabaseUrl || !service) {
    return json({ error: 'error.serverConfig' }, 500);
  }

  if (request.method !== 'POST') {
    return json({ error: 'error.generic' }, 405);
  }

  const supabase = createClient(supabaseUrl, service.key);

  // Only refresh stocks somebody actually holds — an unheld symbol costs a
  // request and produces a price nothing on the dashboard reads.
  const { data: held, error: heldError } = await supabase
    .from('transactions')
    .select('stock_id, stocks ( id, symbol, asset_class, provider_symbol )');

  if (heldError) {
    // The raw Postgres message goes to the function log, not to the browser: it
    // names tables and roles, and the reader can do nothing with it anyway.
    console.error(`Reading held stocks failed (key from ${service.source}):`, heldError);
    // The variable the key came from, never the key. Which of the two key
    // generations is in play is the difference between a permissions problem
    // and a rejected credential, and the two read identically from outside.
    return json(
      {
        error: 'error.databaseUnavailable',
        stage: 'read-transactions',
        keySource: service.source,
        // The Postgres code, never its message: `42501` says a GRANT is
        // missing and `PGRST200` says the query is wrong, and the two are
        // indistinguishable from the sentence a reader is shown. The message
        // itself names tables and roles and stays in the function log.
        code: heldError.code,
      },
      500,
    );
  }

  type HeldRow = {
    stocks: { id: string; symbol: string; asset_class: string; provider_symbol: string | null } | null;
  };

  const assets = new Map<string, HeldAsset>();
  for (const row of (held ?? []) as HeldRow[]) {
    const stock = row.stocks;
    if (stock && !assets.has(stock.symbol)) {
      assets.set(stock.symbol, {
        id: stock.id,
        symbol: stock.symbol,
        assetClass: stock.asset_class,
        providerSymbol: stock.provider_symbol,
      });
    }
  }
  const stocks = new Map([...assets.values()].map((asset) => [asset.symbol, asset.id]));

  if (stocks.size === 0) {
    return json({ provider: providerId, captured: 0, stale: 0, marketState: 'unknown' }, 200);
  }

  // Cooldown: the refresh button is one click, but a reload loop is no clicks
  // at all. Without this the provider sees a request per press of F5.
  // The cooldown counts from the last run, logged whether or not it worked:
  // a failed sync writes no price, so counting from prices would let a broken
  // provider be retried on every click.
  const { data: lastRun } = await supabase
    .from('price_sync_logs')
    .select('started_at')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const waitMinutes = cooldownRemainingMinutes(
    lastRun ? String(lastRun.started_at) : null,
    new Date(),
  );

  if (waitMinutes > 0) {
    return json(
      {
        provider: providerId,
        captured: 0,
        stale: 0,
        skipped: true,
        retryInMinutes: waitMinutes,
        cooldownMinutes: SYNC_COOLDOWN_MINUTES,
      },
      200,
    );
  }

  const { data: logRow, error: logError } = await supabase
    .from('price_sync_logs')
    .insert({ provider: providerId, status: 'running', total_assets: stocks.size })
    .select('id')
    .single();

  if (logError || !logRow) {
    console.error('Opening the sync log failed:', logError);
    return json({ error: 'error.databaseUnavailable', stage: 'write-log' }, 500);
  }

  const finishLog = async (fields: Record<string, unknown>) => {
    const { error } = await supabase
      .from('price_sync_logs')
      .update({ ...fields, completed_at: new Date().toISOString() })
      .eq('id', logRow.id);
    if (error) console.error('Closing the sync log failed:', error);
  };

  const now = new Date();
  const ofClass = (assetClass: string) =>
    [...assets.values()].filter((asset) => asset.assetClass === assetClass);

  const quotes: Record<string, Quote | null> = {};
  const notConfigured = new Set<string>();
  const providersUsed = new Set<string>();
  let marketState: MarketState = 'unknown';

  const collect = (result: ClassResult) => {
    Object.assign(quotes, result.quotes);
    result.notConfigured.forEach((symbol) => notConfigured.add(symbol));
    result.providers.forEach((id) => providersUsed.add(id));
  };

  // `mock` stands in for every source, so a development project never reaches
  // a real one. Otherwise each class goes to its own source, and one source
  // failing leaves the others' prices intact.
  const stockSymbols =
    providerId === 'mock' ? [...assets.keys()] : ofClass('thai_stock').map((a) => a.symbol);

  if (stockSymbols.length > 0) {
    const provider = resolveProvider(providerId);
    try {
      const batch = await provider.getQuotes(stockSymbols);
      Object.assign(quotes, batch.quotes);
      marketState = batch.marketState;
      providersUsed.add(provider.id);
    } catch (error) {
      console.error('Stock price provider failed:', error);
    }
  }

  if (providerId !== 'mock') {
    const gold = ofClass('gold');
    if (gold.length > 0) collect(await fetchGold(gold, now));

    const funds = ofClass('mutual_fund');
    if (funds.length > 0) collect(await fetchFunds(funds, now));
  }

  const providerFailed = [...assets.keys()].every((symbol) => !quotes[symbol]);

  // The previous price of each held stock, to judge the new one against.
  const { data: previousRows } = await supabase
    .from('latest_market_prices')
    .select('stock_id, price')
    .in('stock_id', [...stocks.values()]);

  const previousPrice = new Map<string, string>();
  for (const row of previousRows ?? []) {
    previousPrice.set(String(row.stock_id), String(row.price));
  }

  const rows: {
    stock_id: string;
    price: string;
    provider: string;
    captured_at: string;
    price_date: string;
    is_stale: boolean;
  }[] = [];
  const failures: PriceFailure[] = [];

  for (const asset of assets.values()) {
    const { symbol, id: stockId } = asset;
    const quote = quotes[symbol];

    // No quote, no row. The previous price stays where it is and is judged
    // stale by its own date; copying it forward would pass yesterday's price
    // off as today's.
    if (!quote) {
      failures.push({ symbol, reason: notConfigured.has(symbol) ? 'not-configured' : 'no-quote' });
      continue;
    }

    const previous = previousPrice.get(stockId) ?? null;
    if (!priceIsPlausible(quote.price, previous, maxChangeFor(asset.assetClass))) {
      console.warn(`Rejected ${symbol} at ${quote.price} against ${previous}`);
      failures.push({ symbol, reason: 'implausible', price: quote.price, previous: previous ?? '' });
      continue;
    }

    rows.push({
      stock_id: stockId,
      price: quote.price,
      provider: quote.provider,
      captured_at: quote.capturedAt,
      price_date: quote.priceDate,
      is_stale: false,
    });
  }

  if (rows.length > 0) {
    // A second sync on the same day updates that day's row.
    const { error: writeError } = await supabase
      .from('market_prices')
      .upsert(rows, { onConflict: 'stock_id,price_date,provider' });

    if (writeError) {
      console.error('Writing prices failed:', writeError);
      await finishLog({
        status: 'failed',
        success_count: 0,
        failed_count: stocks.size,
        error_message: 'Writing prices failed',
      });
      return json({ error: 'error.databaseUnavailable', stage: 'write-prices' }, 500);
    }
  }

  await finishLog({
    // The sources actually asked, e.g. `yahoo+huasengheng`.
    provider: [...providersUsed].join('+') || providerId,
    status: syncStatus(stocks.size, rows.length),
    success_count: rows.length,
    failed_count: failures.length,
    error_message: describeFailures(failures),
  });

  return json(
    {
      provider: providerId,
      captured: rows.length,
      // Held assets that were not updated; their previous price stays in place.
      stale: failures.length,
      marketState,
      providerFailed,
      cooldownMinutes: SYNC_COOLDOWN_MINUTES,
    },
    200,
  );
}

Deno.serve(async (request) => {
  // The browser sends a preflight before this POST, because the call carries an
  // Authorization header and a JSON content type. Answering it is not optional:
  // without these headers the browser discards the real response and the app
  // never learns why.
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    return await handle(request);
  } catch (error) {
    // An unhandled throw would otherwise return a bare 500 with a plain-text
    // body and no CORS headers — unreadable to the app, which could then only
    // say "something went wrong" about a failure nobody can see.
    console.error('Unhandled failure in market-data:', error);
    return json({ error: 'error.generic' }, 500);
  }
});
