import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { Player } from './types';

interface AuthState {
  session: Session | null;
  loading: boolean;
  /** Profil gracza zalogowanego użytkownika (null = nie należy do ligi) */
  me: Player | null;
  meLoading: boolean;
  isAdmin: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
      // Po powrocie z linku w mailu usuwamy ?code=… z adresu (hash z trasą zostaje).
      if (window.location.search.includes('code=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      qc.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const userId = session?.user.id;
  const meQuery = useQuery({
    queryKey: ['me', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('players').select('*').eq('user_id', userId!).maybeSingle();
      if (error) throw error;
      return data as Player | null;
    },
  });

  const value: AuthState = {
    session,
    loading,
    me: meQuery.data ?? null,
    meLoading: !!userId && meQuery.isLoading,
    isAdmin: meQuery.data?.role === 'admin',
    signOut: async () => {
      await supabase.auth.signOut();
      qc.clear();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth poza AuthProvider');
  return ctx;
}

/* Kod zaproszenia przechowujemy na czas logowania (link z maila wraca na stronę główną). */
const INVITE_KEY = 'typowanie-f1-invite';
export const rememberInvite = (code: string) => localStorage.setItem(INVITE_KEY, code);
export const pendingInvite = () => localStorage.getItem(INVITE_KEY);
export const clearInvite = () => localStorage.removeItem(INVITE_KEY);
