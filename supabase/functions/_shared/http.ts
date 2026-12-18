/** The bearer token from an Authorization header, or null when there is none. */
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return match ? (match[1] as string) : null;
}

/**
 * Whether a token was issued to an OAuth client (Claude's connector) rather
 * than to a browser session. Such a token is for reading only; the functions
 * that write refuse it. Called after Supabase has verified the token, so this
 * only reads its claims. A token it cannot read is treated as one to refuse.
 */
export function issuedToOAuthClient(token: string): boolean {
  try {
    const payload = token.split('.')[1] ?? '';
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
      client_id?: unknown;
    };
    return claims.client_id !== undefined && claims.client_id !== null;
  } catch {
    return true;
  }
}
