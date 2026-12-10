import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';

import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';
import { canChangePassword, recoveryStartedAt } from './recovery';

/** Ensures the signed-in user has a profiles row. Idempotent, and safe to fail. */
async function ensureProfile(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });

  // A missing profile row degrades nothing in V1, so this never blocks sign-in.
  if (error) console.warn('Could not ensure profile row:', error.message);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  // The reset link a password was last changed from, so one link changes it once.
  const [usedRecoveryAt, setUsedRecoveryAt] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setStatus(data.session ? 'authenticated' : 'unauthenticated');
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setStatus('unauthenticated');
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setStatus(nextSession ? 'authenticated' : 'unauthenticated');
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    void ensureProfile(userId);
  }, [userId]);

  // Query keys do not name the user, so cached rows belong to whoever was
  // signed in when they were fetched. On sign-out, or a different user signing
  // in, they are dropped: nothing of one account outlives it in the tab. A
  // token refresh keeps the same user and the cache.
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (previousUserId.current !== undefined && previousUserId.current !== userId) {
      queryClient.clear();
    }
    previousUserId.current = userId;
  }, [userId, queryClient]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const accessToken = session?.access_token;
  const passwordRecovery = canChangePassword(accessToken, new Date(), usedRecoveryAt);

  const updatePassword = useCallback(
    async (password: string) => {
      // The reset page already hides its form outside recovery; this holds the
      // line for any other caller, and re-checks the time window at the moment
      // of saving. See recovery.ts for why the token, not the URL, decides.
      if (!canChangePassword(accessToken, new Date(), usedRecoveryAt)) {
        throw new Error('A password can only be changed from a recent reset link');
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setUsedRecoveryAt(recoveryStartedAt(accessToken));
    },
    [accessToken, usedRecoveryAt],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      passwordRecovery,
    }),
    [status, session, signIn, signOut, requestPasswordReset, updatePassword, passwordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
