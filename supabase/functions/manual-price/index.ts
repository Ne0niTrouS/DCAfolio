// DCAfolio — manual-price Edge Function (Deno).
//
// Lets the owner type a price in when no source has one: a day before syncing
// began, a price a source refused as implausible, or gold if the Hua Seng Heng
// decision is withdrawn. Written as provider `manual`, one per asset and day.
//
// It goes through here rather than straight from the browser so the price
// table keeps a single kind of writer and the browser keeps no write access to
// shared data. The caller must be signed in and must hold the asset: nobody
// sets a price for something they do not own.

import { createClient } from 'npm:@supabase/supabase-js@2.112.3';

import { bearerToken, issuedToOAuthClient } from '../_shared/http.ts';
import { ownerCheck } from '../_shared/owner.ts';
import { MANUAL_PROVIDER_ID, validateManualPrice } from '../_shared/manual-price.ts';
import { bangkokDate, priceInRange } from '../_shared/prices.ts';
import { resolveServiceKey } from '../_shared/service-key.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Replies carry a phrase key, never a raw message — see market-data. */
function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

async function handle(request: Request): Promise<Response> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const service = resolveServiceKey((name) => Deno.env.get(name));
  if (!supabaseUrl || !service) return json({ error: 'error.serverConfig' }, 500);

  if (request.method !== 'POST') return json({ error: 'error.generic' }, 405);

  const token = bearerToken(request.headers.get('Authorization'));
  if (!token) return json({ error: 'error.sessionExpired' }, 401);
  const supabase = createClient(supabaseUrl, service.key);

  const { data: auth, error: authError } = await supabase.auth.getUser(token);
  if (authError || !auth.user) return json({ error: 'error.sessionExpired' }, 401);

  // Claude's connector token reads the portfolio; it never writes prices.
  if (issuedToOAuthClient(token)) return json({ error: 'error.forbidden' }, 403);

  // Only the owner: see _shared/owner.ts for why "signed in" is not enough.
  const owner = ownerCheck(auth.user.id, Deno.env.get('OWNER_USER_ID'));
  if (owner === 'not-configured') {
    console.error('OWNER_USER_ID is not set; refusing every caller.');
    return json({ error: 'error.serverConfig' }, 500);
  }
  if (owner === 'not-owner') return json({ error: 'error.forbidden' }, 403);

  const today = bangkokDate(new Date()) ?? new Date().toISOString().slice(0, 10);
  const checked = validateManualPrice(await request.json().catch(() => null), today);
  if (!checked.ok) return json({ error: checked.error }, 400);

  const { stockId, priceDate, price } = checked.value;

  // Identity comes from the verified token, never from the request body.
  const { data: holding, error: holdingError } = await supabase
    .from('transactions')
    .select('id')
    .eq('user_id', auth.user.id)
    .eq('stock_id', stockId)
    .limit(1)
    .maybeSingle();

  if (holdingError) {
    console.error('Checking the holding failed:', holdingError);
    return json({ error: 'error.databaseUnavailable' }, 500);
  }
  if (!holding) return json({ error: 'manualPrice.notHeld' }, 403);

  // The same unit check the sync applies. A typed price skips the change band
  // on purpose — it is how a refused but genuine price gets in — but a gold
  // price per gram is wrong whoever enters it.
  const { data: asset } = await supabase
    .from('stocks')
    .select('asset_class')
    .eq('id', stockId)
    .maybeSingle();
  if (!asset || !priceInRange(price, String(asset.asset_class))) {
    return json({ error: 'manualPrice.outOfRange' }, 400);
  }

  const { error: writeError } = await supabase.from('market_prices').upsert(
    {
      stock_id: stockId,
      price,
      provider: MANUAL_PROVIDER_ID,
      price_date: priceDate,
      captured_at: new Date().toISOString(),
      is_stale: false,
    },
    { onConflict: 'stock_id,price_date,provider' },
  );

  if (writeError) {
    console.error('Writing the manual price failed:', writeError);
    return json({ error: 'error.databaseUnavailable' }, 500);
  }

  return json({ saved: true, stockId, priceDate, price }, 200);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    return await handle(request);
  } catch (error) {
    console.error('Unhandled failure in manual-price:', error);
    return json({ error: 'error.generic' }, 500);
  }
});
