import { describe, expect, it } from 'vitest';

import { ownerCheck } from '../functions/_shared/owner.ts';

const OWNER = '7d6f2b9e-1c3a-4b8e-9f0d-2a5c6e7f8a9b';
const OTHER = '11111111-2222-3333-4444-555555555555';

describe('ownerCheck', () => {
  it('lets the owner through', () => {
    expect(ownerCheck(OWNER, OWNER)).toBe('owner');
  });

  it('accepts a comma-separated list, ignoring spaces and case', () => {
    expect(ownerCheck(OTHER, ` ${OWNER.toUpperCase()} , ${OTHER} `)).toBe('owner');
  });

  it('turns away any other signed-in user', () => {
    // Sign-up may be open on the hosted project however config.toml reads; a
    // stranger's account must not be able to write the prices the owner sees.
    expect(ownerCheck(OTHER, OWNER)).toBe('not-owner');
  });

  it('fails closed when no owner is configured', () => {
    expect(ownerCheck(OWNER, undefined)).toBe('not-configured');
    expect(ownerCheck(OWNER, '  ')).toBe('not-configured');
    expect(ownerCheck(OWNER, ' , ')).toBe('not-configured');
  });
});
