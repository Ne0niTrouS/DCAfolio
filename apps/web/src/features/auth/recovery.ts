/**
 * Whether this session may change the password: only one that began from a
 * password-reset email link, recently, and has not already used it.
 *
 * Decided from the access token's `amr` claim, which Supabase signs and sets to
 * `recovery` when the session came from a reset link. Neither the URL hash
 * (`type=recovery`) nor supabase-js's PASSWORD_RECOVERY event — raised from
 * that hash — is evidence: anyone already holding a session can type them. A
 * forged token, on the other hand, is refused by Supabase on the very request
 * that would change the password. "Secure password change" in the dashboard is
 * the server-side half of the same rule.
 */

/** How long after following a reset link the password may be changed. */
export const RECOVERY_WINDOW_MINUTES = 15;

function payloadOf(accessToken: string): unknown {
  const [, payload] = accessToken.split('.');
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
  } catch {
    return null;
  }
}

/** Unix seconds at which this session was created from a reset link, or null. */
export function recoveryStartedAt(accessToken: string | undefined): number | null {
  if (!accessToken) return null;
  const amr = (payloadOf(accessToken) as { amr?: unknown } | null)?.amr;
  if (!Array.isArray(amr)) return null;

  for (const entry of amr) {
    const { method, timestamp } = (entry ?? {}) as { method?: unknown; timestamp?: unknown };
    if (method === 'recovery' && typeof timestamp === 'number' && Number.isFinite(timestamp)) {
      return timestamp;
    }
  }
  return null;
}

/**
 * @param usedAt the `recoveryStartedAt` of a link already used to change the
 *   password in this tab, so one link changes it once.
 */
export function canChangePassword(
  accessToken: string | undefined,
  now: Date,
  usedAt: number | null,
): boolean {
  const startedAt = recoveryStartedAt(accessToken);
  if (startedAt === null || startedAt === usedAt) return false;
  return now.getTime() / 1000 - startedAt <= RECOVERY_WINDOW_MINUTES * 60;
}
