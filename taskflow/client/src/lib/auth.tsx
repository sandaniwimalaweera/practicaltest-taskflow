import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ErrorState, Loading } from '../components/ui';
import { api, ApiError, errorMessage, setUnauthorizedHandler, tokenStore, type User } from './api';

type Auth = {
  user: User | null;
  expired: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
};
const AuthContext = createContext<Auth | null>(null);
export const useAuth = () => useContext(AuthContext)!;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [expired, setExpired] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');

  // On page load, ask the server whether the saved token is still good.
  const check = useCallback(async () => {
    setError('');
    setChecking(true);
    try {
      if (tokenStore.get()) setUser((await api.me()).user);
    } catch (err) {
      // 401 is handled below. Anything else (server down) must not sign the user out.
      if (!(err instanceof ApiError && err.status === 401)) setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.clear();
      setUser(null);
      setExpired(true);
    });
    void check();
  }, [check]);

  const signIn = async (email: string, password: string) => {
    const res = await api.login(email, password);
    tokenStore.set(res.token);
    setExpired(false);
    setUser(res.user);
  };
  const signOut = () => {
    tokenStore.clear();
    setExpired(false);
    setUser(null);
  };

  if (checking) return <Loading label="Checking your session…" />;
  if (error) return <ErrorState message={error} onRetry={check} />;
  return <AuthContext value={{ user, expired, signIn, signOut }}>{children}</AuthContext>;
}
