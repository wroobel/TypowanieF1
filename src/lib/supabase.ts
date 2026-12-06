import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// Klucz anon jest publiczny z założenia – dostęp do danych ogranicza RLS w bazie.
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'brak-klucza', {
  auth: {
    // PKCE: kod logowania wraca w ?code=…, więc nie koliduje z HashRouterem (#/…).
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});

/** Adres, na który wraca link z maila (strona główna aplikacji). */
export const appUrl = () => `${window.location.origin}${import.meta.env.BASE_URL}`;
