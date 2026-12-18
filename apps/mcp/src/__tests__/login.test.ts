import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DataClient } from '@dcafolio/data';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { login, logout, type Ask } from '../login';
import { readSession, writeSession } from '../session-store';
import type { ClientFactory } from '../signed-in-client';

const SESSION = { access_token: 'a', refresh_token: 'r', expires_at: 1_900_000_000 };

function fakeFactory(signInError?: Error) {
  const auth = {
    signInWithPassword: vi.fn(async () =>
      signInError
        ? { data: { session: null }, error: signInError }
        : { data: { session: SESSION }, error: null },
    ),
    setSession: vi.fn(async () => ({ data: {}, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
  };
  const created: string[] = [];
  const factory: ClientFactory = (url) => {
    created.push(url);
    return { auth } as unknown as DataClient;
  };
  return { factory, auth, created };
}

function answers(values: Record<string, string>): Ask & ReturnType<typeof vi.fn> {
  return vi.fn(async (question: string) => {
    const key = Object.keys(values).find((prefix) => question.startsWith(prefix));
    return key ? values[key]! : '';
  }) as Ask & ReturnType<typeof vi.fn>;
}

let path: string;

beforeEach(async () => {
  path = join(await mkdtemp(join(tmpdir(), 'dcafolio-mcp-')), 'session.json');
});

describe('login', () => {
  it('stores the project and session, and never the password', async () => {
    const { factory, auth } = fakeFactory();
    const ask = answers({
      'Supabase URL': 'https://x.supabase.co',
      'Anon key': 'anon',
      Email: 'owner@example.com',
      Password: 'correct horse battery',
    });

    await login({ ask, createClient: factory, path, defaults: {}, log: () => {} });

    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'owner@example.com',
      password: 'correct horse battery',
    });
    expect(await readSession(path)).toEqual({
      supabaseUrl: 'https://x.supabase.co',
      supabaseAnonKey: 'anon',
      session: SESSION,
    });
    expect(await readFile(path, 'utf8')).not.toContain('correct horse battery');
  });

  it('asks for the password without echoing it', async () => {
    const ask = answers({ Email: 'owner@example.com', Password: 'pw' });

    await login({
      ask,
      createClient: fakeFactory().factory,
      path,
      defaults: { url: 'https://x.supabase.co', anonKey: 'anon' },
      log: () => {},
    });

    expect(ask).toHaveBeenCalledWith('Password: ', { secret: true });
  });

  it('uses the project from .env when given, without asking', async () => {
    const ask = answers({ Email: 'owner@example.com', Password: 'pw' });
    const { factory, created } = fakeFactory();

    await login({
      ask,
      createClient: factory,
      path,
      defaults: { url: 'https://env.supabase.co', anonKey: 'env-anon' },
      log: () => {},
    });

    expect(created).toEqual(['https://env.supabase.co']);
    expect(ask.mock.calls.map(([question]) => question)).toEqual(['Email: ', 'Password: ']);
  });

  it('writes nothing and says why when sign-in is refused', async () => {
    const { factory } = fakeFactory(new Error('Invalid login credentials'));
    const ask = answers({ Email: 'owner@example.com', Password: 'wrong' });

    await expect(
      login({
        ask,
        createClient: factory,
        path,
        defaults: { url: 'https://x.supabase.co', anonKey: 'anon' },
        log: () => {},
      }),
    ).rejects.toThrow('sign-in failed: Invalid login credentials');
    expect(await readSession(path)).toBeNull();
  });
});

describe('logout', () => {
  it('revokes the session and deletes the file', async () => {
    await writeSession(path, {
      supabaseUrl: 'https://x.supabase.co',
      supabaseAnonKey: 'anon',
      session: SESSION,
    });
    const { factory, auth } = fakeFactory();

    await logout({ path, createClient: factory, log: () => {} });

    expect(auth.signOut).toHaveBeenCalled();
    expect(await readSession(path)).toBeNull();
  });

  it('succeeds when nobody is signed in', async () => {
    const { factory, auth } = fakeFactory();

    await expect(
      logout({ path, createClient: factory, log: () => {} }),
    ).resolves.toBeUndefined();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
