import type { Session } from '@supabase/supabase-js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/use-auth';

type AuthChangeHandler = (event: string, session: Session | null) => void;

const mocks = vi.hoisted(() => {
  const handlers: AuthChangeHandler[] = [];
  return {
    handlers,
    getSession: vi.fn(async () => ({ data: { session: null as Session | null }, error: null })),
    onAuthStateChange: vi.fn((handler: AuthChangeHandler) => {
      handlers.push(handler);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    signInWithPassword: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    updateUser: vi.fn(async () => ({ error: null })),
    upsert: vi.fn(async () => ({ error: null })),
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      updateUser: mocks.updateUser,
    },
    from: () => ({ upsert: mocks.upsert }),
  },
}));

/** A session whose access token records how the user signed in, as Supabase's does. */
function sessionFor(userId: string, method: 'password' | 'recovery' = 'password'): Session {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = { sub: userId, amr: [{ method, timestamp: Math.floor(Date.now() / 1000) }] };
  return {
    user: { id: userId },
    access_token: `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`,
  } as Session;
}

function Probe() {
  const {
    status,
    user,
    signIn,
    signOut,
    requestPasswordReset,
    updatePassword,
    passwordRecovery,
  } = useAuth();
  return (
    <div>
      <span data-testid="recovery">{String(passwordRecovery)}</span>
      <span data-testid="status">{status}</span>
      <span data-testid="user">{user?.id ?? 'none'}</span>
      <button onClick={() => void signIn('owner@example.com', 'pw')}>sign in</button>
      <button onClick={() => void signOut()}>sign out</button>
      <button onClick={() => void requestPasswordReset('owner@example.com')}>reset</button>
      <button onClick={() => void updatePassword('new password').catch(() => {})}>
        update
      </button>
    </div>
  );
}

function renderProvider(client: QueryClient = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.handlers.length = 0;
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
});

describe('AuthProvider', () => {
  it('starts in the loading state and settles to unauthenticated without a session', async () => {
    renderProvider();

    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );
  });

  it('settles to authenticated when a persisted session is restored', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: sessionFor('user-1') },
      error: null,
    });

    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated'),
    );
    expect(screen.getByTestId('user')).toHaveTextContent('user-1');
  });

  it('treats a failed session lookup as unauthenticated rather than crashing', async () => {
    mocks.getSession.mockRejectedValue(new Error('network down'));

    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );
  });

  it('follows later auth state changes', async () => {
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );

    mocks.handlers.forEach((handler) => handler('SIGNED_IN', sessionFor('user-2')));
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated'),
    );

    mocks.handlers.forEach((handler) => handler('SIGNED_OUT', null));
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );
  });

  it('ensures a profile row once the user is known', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: sessionFor('user-3') },
      error: null,
    });

    renderProvider();

    await waitFor(() => expect(mocks.upsert).toHaveBeenCalled());
    expect(mocks.upsert).toHaveBeenCalledWith(
      { user_id: 'user-3' },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  });

  it('exposes the Supabase auth operations', async () => {
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );

    screen.getByText('sign in').click();
    screen.getByText('reset').click();
    // Changing a password needs a recovery session; see 'password recovery'.
    act(() => {
      for (const handler of mocks.handlers) {
        handler('PASSWORD_RECOVERY', sessionFor('owner', 'recovery'));
      }
    });
    screen.getByText('update').click();
    screen.getByText('sign out').click();

    await waitFor(() => {
      expect(mocks.signInWithPassword).toHaveBeenCalledWith({
        email: 'owner@example.com',
        password: 'pw',
      });
      expect(mocks.signOut).toHaveBeenCalled();
      expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('owner@example.com', {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new password' });
    });
  });
});

describe('useAuth', () => {
  it('fails loudly when used outside the provider', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => render(<Probe />)).toThrow('useAuth must be used inside an AuthProvider');

    consoleError.mockRestore();
  });
});

describe('cached data across sign-ins', () => {
  function emit(session: Session | null) {
    act(() => {
      for (const handler of mocks.handlers) handler('EVENT', session);
    });
  }

  async function signedInWithCache(userId: string) {
    const client = new QueryClient();
    mocks.getSession.mockResolvedValue({ data: { session: sessionFor(userId) }, error: null });
    renderProvider(client);
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent(userId));
    client.setQueryData(['transactions'], [{ id: 'cached' }]);
    return client;
  }

  it('drops every cached query on sign-out, so nothing is left in the tab', async () => {
    const client = await signedInWithCache('owner');

    emit(null);

    await waitFor(() => expect(client.getQueryData(['transactions'])).toBeUndefined());
  });

  it('drops them when a different user signs in, whose data the cache is not', async () => {
    const client = await signedInWithCache('owner');

    emit(sessionFor('someone-else'));

    await waitFor(() => expect(client.getQueryData(['transactions'])).toBeUndefined());
  });

  it('keeps them across a token refresh for the same user', async () => {
    const client = await signedInWithCache('owner');

    emit(sessionFor('owner'));

    expect(client.getQueryData(['transactions'])).toEqual([{ id: 'cached' }]);
  });
});

describe('password recovery', () => {
  /** Lets the startup getSession settle first, so it cannot overwrite an event. */
  async function ready() {
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'),
    );
  }

  function emit(event: string, session: Session | null) {
    act(() => {
      for (const handler of mocks.handlers) handler(event, session);
    });
  }

  it('is not a recovery session merely because someone is signed in', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: sessionFor('owner') }, error: null });
    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated'),
    );
    expect(screen.getByTestId('recovery')).toHaveTextContent('false');
  });

  it('becomes one when the session was issued by a reset-email link', async () => {
    renderProvider();
    await ready();
    emit('PASSWORD_RECOVERY', sessionFor('owner', 'recovery'));

    await waitFor(() => expect(screen.getByTestId('recovery')).toHaveTextContent('true'));
  });

  it('is not fooled by a recovery event over an ordinary session', async () => {
    // supabase-js raises PASSWORD_RECOVERY from `type=recovery` in the URL,
    // which anyone holding a session can type. The signed token says how the
    // session really began.
    renderProvider();
    await ready();
    emit('PASSWORD_RECOVERY', sessionFor('owner', 'password'));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('owner'));
    expect(screen.getByTestId('recovery')).toHaveTextContent('false');
  });

  it('ends on sign-out', async () => {
    renderProvider();
    await ready();
    emit('PASSWORD_RECOVERY', sessionFor('owner', 'recovery'));
    emit('SIGNED_OUT', null);

    await waitFor(() => expect(screen.getByTestId('recovery')).toHaveTextContent('false'));
  });

  it('ends once the new password is saved, so it cannot be changed twice', async () => {
    renderProvider();
    await ready();
    emit('PASSWORD_RECOVERY', sessionFor('owner', 'recovery'));
    await waitFor(() => expect(screen.getByTestId('recovery')).toHaveTextContent('true'));

    act(() => screen.getByRole('button', { name: 'update' }).click());

    await waitFor(() => expect(screen.getByTestId('recovery')).toHaveTextContent('false'));
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new password' });
  });

  it('refuses to change the password outside a recovery session', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: sessionFor('owner') }, error: null });
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated'),
    );

    act(() => screen.getByRole('button', { name: 'update' }).click());

    await waitFor(() => expect(mocks.updateUser).not.toHaveBeenCalled());
  });
});
