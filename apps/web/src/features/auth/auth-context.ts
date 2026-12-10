import type { Session, User } from '@supabase/supabase-js';
import { createContext } from 'react';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  /**
   * True only after following a password-reset email link, until the new
   * password is saved or the user signs out. Being signed in is not enough to
   * change a password: an unlocked device left signed in would be.
   */
  passwordRecovery: boolean;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
