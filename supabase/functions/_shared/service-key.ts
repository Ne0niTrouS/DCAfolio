// DCAfolio — the privileged Supabase key, for Edge Functions only.
//
// Never import this from the web app: the key bypasses Row Level Security.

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

export function resolveServiceKey(
  env: (name: string) => string | undefined,
): { key: string; source: string } | null {
  const candidates = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS'];

  for (const source of candidates) {
    const raw = env(source)?.trim();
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
