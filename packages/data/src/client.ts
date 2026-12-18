import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Every query here takes the client it reads through instead of creating one,
 * so the browser and the MCP servers each bring their own: the web app its
 * signed-in singleton, the MCP servers a client carrying the owner's token.
 * Whichever it is, Row Level Security decides what comes back.
 */
export type DataClient = SupabaseClient;
