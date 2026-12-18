import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * What `mcp:login` leaves on disk: the public project URL and anon key, and
 * the Supabase session. Never the password — the session is enough to read,
 * and signing out revokes it.
 */
export type StoredSession = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  session: { access_token: string; refresh_token: string; expires_at: number };
};

export function sessionPath(env: Record<string, string | undefined>, home: string): string {
  if (env['DCAFOLIO_MCP_SESSION']) return env['DCAFOLIO_MCP_SESSION'];
  const config = env['XDG_CONFIG_HOME'] || join(home, '.config');
  return join(config, 'dcafolio', 'session.json');
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const s = v['session'] as Record<string, unknown> | undefined;
  return (
    typeof v['supabaseUrl'] === 'string' &&
    typeof v['supabaseAnonKey'] === 'string' &&
    typeof s === 'object' &&
    s !== null &&
    typeof s['access_token'] === 'string' &&
    typeof s['refresh_token'] === 'string' &&
    typeof s['expires_at'] === 'number'
  );
}

/** `null` for a missing or unreadable file: either way, the owner signs in again. */
export async function readSession(path: string): Promise<StoredSession | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
    return isStoredSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Written to a temporary file and renamed over the old one, so a reader never
 * sees half a file, and created 0600 so no other account on the computer can
 * read the refresh token.
 */
export async function writeSession(path: string, value: StoredSession): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}.tmp`;
  const stored: StoredSession = {
    supabaseUrl: value.supabaseUrl,
    supabaseAnonKey: value.supabaseAnonKey,
    session: {
      access_token: value.session.access_token,
      refresh_token: value.session.refresh_token,
      expires_at: value.session.expires_at,
    },
  };
  await writeFile(temporary, JSON.stringify(stored, null, 2), { mode: 0o600 });
  await rename(temporary, path);
}

export async function deleteSession(path: string): Promise<void> {
  await rm(path, { force: true });
}
