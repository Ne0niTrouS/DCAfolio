import { describe, expect, it } from 'vitest';

import { bearerToken, issuedToOAuthClient } from '../functions/_shared/http.ts';

describe('bearerToken', () => {
  it('reads the token from an Authorization header', () => {
    expect(bearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(bearerToken('bearer   abc')).toBe('abc');
  });

  it.each([null, '', 'Bearer', 'Bearer   ', 'Basic dXNlcjpwYXNz', 'abc.def.ghi'])(
    'finds no token in %j',
    (header) => {
      expect(bearerToken(header)).toBeNull();
    },
  );
});

describe('issuedToOAuthClient', () => {
  const jwt = (claims: object) =>
    `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;

  it('recognises a token Supabase issued to an OAuth client', () => {
    expect(issuedToOAuthClient(jwt({ sub: 'owner', client_id: 'claude' }))).toBe(true);
  });

  it('lets a browser session through', () => {
    expect(issuedToOAuthClient(jwt({ sub: 'owner', role: 'authenticated' }))).toBe(false);
  });

  it('treats a token it cannot read as not a session, failing closed', () => {
    expect(issuedToOAuthClient('not-a-jwt')).toBe(true);
  });
});
