import type { DataClient } from '@dcafolio/data';

import { readSession, writeSession } from './session-store';

export class NotSignedInError extends Error {
  constructor() {
    super('not signed in — run npm run mcp:login');
    this.name = 'NotSignedInError';
  }
}

/** Builds a client that keeps no session of its own: the file is the only store. */
export type ClientFactory = (url: string, anonKey: string) => DataClient;

/** Refresh a little early, so a token does not expire between check and query. */
const REFRESH_MARGIN_SECONDS = 60;

/**
 * A client signed in as the owner, from the session file.
 *
 * The file is read on every call rather than once at start-up: Claude Desktop
 * and Claude Code may each run a server, and whichever refreshes first rotates
 * the refresh token. Reading late keeps the other from holding a spent one.
 */
export async function signedInClient(deps: {
  path: string;
  createClient: ClientFactory;
  now: () => Date;
}): Promise<DataClient> {
  const stored = await readSession(deps.path);
  if (!stored) throw new NotSignedInError();

  const client = deps.createClient(stored.supabaseUrl, stored.supabaseAnonKey);
  let session = stored.session;

  const nowSeconds = deps.now().getTime() / 1000;
  if (session.expires_at - nowSeconds < REFRESH_MARGIN_SECONDS) {
    const { data, error } = await client.auth.refreshSession({
      refresh_token: session.refresh_token,
    });
    const fresh = data.session;
    if (error || !fresh || fresh.expires_at === undefined) throw new NotSignedInError();
    session = {
      access_token: fresh.access_token,
      refresh_token: fresh.refresh_token,
      expires_at: fresh.expires_at,
    };
    await writeSession(deps.path, { ...stored, session });
  }

  const { error } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  if (error) throw new NotSignedInError();

  return client;
}
