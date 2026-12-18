import { deleteSession, readSession, writeSession } from './session-store';
import type { ClientFactory } from './signed-in-client';

export type Ask = (question: string, options?: { secret: boolean }) => Promise<string>;

/**
 * Signs in once and keeps the session, so the MCP server never needs the
 * password. The project URL and anon key are public; they come from the
 * repository's .env when it has them.
 */
export async function login(deps: {
  ask: Ask;
  createClient: ClientFactory;
  path: string;
  defaults: { url?: string | undefined; anonKey?: string | undefined };
  log: (line: string) => void;
}): Promise<void> {
  const url = deps.defaults.url || (await deps.ask('Supabase URL: ')).trim();
  const anonKey = deps.defaults.anonKey || (await deps.ask('Anon key: ')).trim();
  const email = (await deps.ask('Email: ')).trim();
  const password = await deps.ask('Password: ', { secret: true });

  const client = deps.createClient(url, anonKey);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  const session = data.session;
  if (error || !session || session.expires_at === undefined) {
    throw new Error(`sign-in failed: ${error?.message ?? 'no session returned'}`);
  }

  await writeSession(deps.path, {
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    session: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at,
    },
  });
  deps.log(`Signed in as ${email}. Session saved to ${deps.path}`);
}

/** Revokes the stored session at Supabase, then forgets it here. */
export async function logout(deps: {
  path: string;
  createClient: ClientFactory;
  log: (line: string) => void;
}): Promise<void> {
  const stored = await readSession(deps.path);
  if (stored) {
    const client = deps.createClient(stored.supabaseUrl, stored.supabaseAnonKey);
    await client.auth.setSession({
      access_token: stored.session.access_token,
      refresh_token: stored.session.refresh_token,
    });
    await client.auth.signOut();
  }
  await deleteSession(deps.path);
  deps.log('Signed out.');
}
