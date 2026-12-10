import { describe, expect, it } from 'vitest';

import { isRecoveryLink } from '../recovery';

describe('isRecoveryLink', () => {
  it('recognises the hash a password-reset email link lands with', () => {
    expect(isRecoveryLink('#access_token=abc&expires_in=3600&type=recovery')).toBe(true);
    expect(isRecoveryLink('#type=recovery&access_token=abc')).toBe(true);
  });

  it.each(['', '#', '#access_token=abc&type=signup', '#type=recoveryx', '#xtype=recovery'])(
    'does not mistake %j for one',
    (hash) => {
      expect(isRecoveryLink(hash)).toBe(false);
    },
  );
});
