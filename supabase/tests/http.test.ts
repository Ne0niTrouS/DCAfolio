import { describe, expect, it } from 'vitest';

import { bearerToken } from '../functions/_shared/http.ts';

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
