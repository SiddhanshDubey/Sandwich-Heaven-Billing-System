import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from '../lib/database';
import { verifyCredential } from '../lib/credentials';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const sessionKey = 'common-ground-active-user';
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const activeUserId = sessionStorage.getItem(sessionKey);
    if (!activeUserId) {
      setReady(true);
      return;
    }

    db.users.get(activeUserId).then((savedUser) => {
      if (cancelled) return;
      if (savedUser?.active) setUser(savedUser);
      else sessionStorage.removeItem(sessionKey);
      setReady(true);
    }).catch(() => {
      if (!cancelled) {
        sessionStorage.removeItem(sessionKey);
        setReady(true);
      }
    });

    return () => { cancelled = true; };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    ready,
    async login(username, password) {
      const normalizedUsername = username.trim().toLowerCase();
      const savedUser = await db.users.where('username').equals(normalizedUsername).first();
      if (!savedUser?.active || !await verifyCredential(password, savedUser.passwordSalt, savedUser.passwordHash)) {
        throw new Error('That username and password do not match an active account.');
      }
      sessionStorage.setItem(sessionKey, savedUser.id);
      setUser(savedUser);
    },
    logout() {
      sessionStorage.removeItem(sessionKey);
      setUser(null);
    }
  }), [user, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
