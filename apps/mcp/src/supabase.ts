import type { DataClient } from '@dcafolio/data';
import { createClient } from '@supabase/supabase-js';

import type { BearerClientFactory } from './http';
import type { ClientFactory } from './signed-in-client';

/** A client that keeps nothing in memory between calls: the session file is the store. */
export const sessionlessClient: ClientFactory = (url, anonKey) =>
  createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as DataClient;

/**
 * A client that sends the caller's OAuth token with every query, so PostgREST
 * runs it as the owner under Row Level Security. Nothing is stored.
 */
export const bearerClient: BearerClientFactory = (config, token) =>
  createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as DataClient;
