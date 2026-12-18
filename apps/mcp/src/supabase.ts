import type { DataClient } from '@dcafolio/data';
import { createClient } from '@supabase/supabase-js';

import type { ClientFactory } from './signed-in-client';

/** A client that keeps nothing in memory between calls: the session file is the store. */
export const sessionlessClient: ClientFactory = (url, anonKey) =>
  createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as DataClient;
