/** Whether a URL hash is the one a password-reset email link lands with. */
export function isRecoveryLink(hash: string): boolean {
  return /(?:^#|&)type=recovery(?:&|$)/.test(hash);
}

/**
 * Read once, when this module loads. supabase-js consumes the hash and clears
 * it while it starts up, and its PASSWORD_RECOVERY event can fire before any
 * listener is attached; this catches the link either way.
 */
export const OPENED_FROM_RECOVERY_LINK =
  typeof window !== 'undefined' && isRecoveryLink(window.location.hash);
