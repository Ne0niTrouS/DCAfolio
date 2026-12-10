import { describe, expect, it } from 'vitest';

import { RECOVERY_WINDOW_MINUTES, recoveryStartedAt, canChangePassword } from '../recovery';

/** A JWT-shaped token with the given payload. The signature is the server's business. */
function token(payload: unknown): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

const NOW = new Date('2026-12-10T10:00:00.000Z');
const nowSeconds = NOW.getTime() / 1000;

const RECOVERY = token({ amr: [{ method: 'recovery', timestamp: nowSeconds - 60 }] });
const PASSWORD = token({ amr: [{ method: 'password', timestamp: nowSeconds - 60 }] });

describe('recoveryStartedAt', () => {
  it('reads when a reset-email link was used, from the token Supabase signed', () => {
    expect(recoveryStartedAt(RECOVERY)).toBe(nowSeconds - 60);
  });

  it('finds none in a session that signed in with a password', () => {
    expect(recoveryStartedAt(PASSWORD)).toBeNull();
  });

  it.each([undefined, '', 'not-a-jwt', 'a.b.c', token({}), token({ amr: 'recovery' })])(
    'finds none in %j',
    (value) => {
      expect(recoveryStartedAt(value)).toBeNull();
    },
  );
});

describe('canChangePassword', () => {
  it('allows a change shortly after following a reset link', () => {
    expect(canChangePassword(RECOVERY, NOW, null)).toBe(true);
  });

  it('refuses an ordinary signed-in session, whatever the URL says', () => {
    // The URL hash and supabase-js's PASSWORD_RECOVERY event can both be
    // produced by anyone already holding a session; the token's amr cannot.
    expect(canChangePassword(PASSWORD, NOW, null)).toBe(false);
  });

  it(`refuses once the link is more than ${RECOVERY_WINDOW_MINUTES} minutes old`, () => {
    const old = token({
      amr: [{ method: 'recovery', timestamp: nowSeconds - (RECOVERY_WINDOW_MINUTES * 60 + 1) }],
    });
    expect(canChangePassword(old, NOW, null)).toBe(false);
  });

  it('refuses a second change from the same link', () => {
    expect(canChangePassword(RECOVERY, NOW, nowSeconds - 60)).toBe(false);
  });

  it('refuses without a session', () => {
    expect(canChangePassword(undefined, NOW, null)).toBe(false);
  });
});
