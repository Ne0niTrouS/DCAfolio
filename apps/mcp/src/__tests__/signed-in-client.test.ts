import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DataClient } from '@dcafolio/data';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readSession, writeSession, type StoredSession } from '../session-store';
import { NotSignedInError, signedInClient, type ClientFactory } from '../signed-in-client';

const NOW = new Date('2026-12-18T00:00:00.000Z');
const NOW_SECONDS = NOW.getTime() / 1000;

function stored(expiresIn: number): StoredSession {
  return {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'anon-key',
    session: {
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_at: NOW_SECONDS + expiresIn,
    },
  };
}

type FakeAuth = {
  refreshSession: ReturnType<typeof vi.fn>;
  setSession: ReturnType<typeof vi.fn>;
};

function fakeFactory(options: { refreshFails?: boolean; setFails?: boolean } = {}) {
  const auth: FakeAuth = {
    refreshSession: vi.fn(async () =>
      options.refreshFails
        ? { data: { session: null }, error: new Error('Invalid Refresh Token') }
        : {
            data: {
              session: {
                access_token: 'access-2',
                refresh_token: 'refresh-2',
                expires_at: NOW_SECONDS + 3600,
              },
            },
            error: null,
          },
    ),
    setSession: vi.fn(async () =>
      options.setFails
        ? { data: { session: null }, error: new Error('invalid JWT') }
        : { data: { session: {} }, error: null },
    ),
  };
  const created: { url: string; key: string }[] = [];
  const factory: ClientFactory = (url, key) => {
    created.push({ url, key });
    return { auth } as unknown as DataClient;
  };
  return { factory, auth, created };
}

let path: string;

beforeEach(async () => {
  path = join(await mkdtemp(join(tmpdir(), 'dcafolio-mcp-')), 'session.json');
});

describe('signedInClient', () => {
  it('throws NotSignedInError when there is no session file', async () => {
    const { factory } = fakeFactory();

    await expect(
      signedInClient({ path, createClient: factory, now: () => NOW }),
    ).rejects.toThrow(NotSignedInError);
  });

  it('tells the reader how to sign in', () => {
    expect(new NotSignedInError().message).toBe('not signed in — run npm run mcp:login');
  });

  it('uses the stored project and a token good for longer than 60 seconds as it is', async () => {
    await writeSession(path, stored(600));
    const { factory, auth, created } = fakeFactory();

    await signedInClient({ path, createClient: factory, now: () => NOW });

    expect(created).toEqual([{ url: 'https://project.supabase.co', key: 'anon-key' }]);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
    });
  });

  it('refreshes when the access token expires within 60 seconds and writes the rotated tokens back', async () => {
    await writeSession(path, stored(30));
    const { factory, auth } = fakeFactory();

    await signedInClient({ path, createClient: factory, now: () => NOW });

    expect(auth.refreshSession).toHaveBeenCalledWith({ refresh_token: 'refresh-1' });
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
    });
    expect((await readSession(path))?.session).toEqual({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      expires_at: NOW_SECONDS + 3600,
    });
  });

  it('throws NotSignedInError when the refresh is rejected, and keeps the file', async () => {
    await writeSession(path, stored(-10));
    const { factory } = fakeFactory({ refreshFails: true });

    await expect(
      signedInClient({ path, createClient: factory, now: () => NOW }),
    ).rejects.toThrow(NotSignedInError);
    expect(await readSession(path)).toEqual(stored(-10));
  });

  it('throws NotSignedInError when the session is refused', async () => {
    await writeSession(path, stored(600));
    const { factory } = fakeFactory({ setFails: true });

    await expect(
      signedInClient({ path, createClient: factory, now: () => NOW }),
    ).rejects.toThrow(NotSignedInError);
  });
});
